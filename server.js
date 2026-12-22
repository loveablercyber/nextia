import { createHash, createHmac, pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { handleNotesApi, isNotesApiPath } from './notes-api.js';
import { handlePersonalFinanceApi, isPersonalFinanceApiPath } from './personal-finance-api.js';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, unlinkSync, cpSync, rmSync } from 'node:fs';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { extname, join, resolve, sep, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Client } from 'pg';
import { v2 as cloudinary } from 'cloudinary';
import { createSlidingWindowLimiter, fetchWithTimeout, requestIp, resolveRequestId } from './operational-guards.js';
import { STORE_PHOTOS } from './store-photos-data.js';
import { ensureAppSchema, handleAppApi, isAppApiPath } from './app-api.js';
import { handleCrmApi, isCrmApiPath } from './crm-api.js';
import { ensureAutomationSchema, handleAutomationApi, isAutomationApiPath } from './automation-api.js';
import { handleVisualAgentApi, isVisualAgentApiPath } from './visual-agent-api.js';
import { ensureAcquisitionSchema, handleAcquisitionApi, isAcquisitionApiPath } from './acquisition-api.js';
import { handleSitePlatformApi, isSitePlatformApiPath } from './site-platform-api.js';
import { handleLojaVirtualApi, handleVirtualStoreMpPaymentUpdate, isLojaVirtualApiPath, runStoreCartRecoverySweep } from './loja-virtual-api.js';
import { ensureMarketingPopupsSchema, forwardSupportTicketToWhatsApp, getActiveMarketingPopup, handleWhatsAppManagementApi, isWhatsAppManagementApiPath } from './whatsapp-management-api.js';
import { ensureSocialSchema, handleInstagramApi, isInstagramApiPath } from './instagram-api.js';
import { AutomationWorker } from './automation-engine.js';
import { AIService } from './ai-service.js';
import { AutomationError } from './automation-core.js';
import { buildSitemapXml, injectSeoIntoHtml, isKnownPublicSeoPath, isPrivateSeoPath, resolveSeoEntry, resolveSeoRedirect } from './seo-routing.js';
import { ensureContentSchema, getPublishedContentSeoEntries, getPublishedContentSeoEntry, handleContentApi, isContentApiPath } from './content-management.js';
import { PERMISSION_CATALOG, PERMISSION_KEYS, defaultPermissions, effectivePermissions, hasPermission } from './permissions.js';
import {
  ensureCustomerSuccessSchema,
  handleCustomerSuccessApi,
  isCustomerSuccessApiPath,
  syncProviderSubscription,
  syncRecurringPayment,
} from './customer-success.js';
import {
  annualMonthlyCents,
  buildPreapprovalPayload,
  mercadoPagoConfig,
  pickCheckoutUrl,
  reconciliationDecision,
  recurringTerms,
  shouldProcessOrderPayment,
  verifyMpSignature,
  mpApiBaseUrl,
} from './mp-payments.js';
import { confirmLegacyPayment } from './app-api.js';
import {
  ADDON_EFFECTS, AUTHORIZATION_GRACE_DAYS, addonEffectFor, availableSlots,
  clientSubdomainFromHost, createSiteBackup, deprovisionAddonRealEffect,
  ensureAddonServiceRequest, ensureBookingSettings, ensureClientSubdomain,
  normalizeBookingSettings, ownerSite, provisionAddonRealEffect,
  reactivateSiteForBilling, recomputeSiteModules, slugifySubdomain as slugifySiteSubdomain,
  siteOwnerUserId, suspendSiteForBilling, sweepBillingConsequences,
  sweepDemoAndDomainNotices,
} from './site-services.js';

const port = Number(process.env.PORT || 3000);
const distDir = join(process.cwd(), 'dist');
let seoManifestCache;
const configuredSessionSecret = process.env.JWT_SECRET || process.env.SESSION_SECRET;
if (process.env.NODE_ENV === 'production' && !configuredSessionSecret) {
  throw new Error('JWT_SECRET ou SESSION_SECRET é obrigatório em produção.');
}
const sessionSecret = configuredSessionSecret || 'nextia-local-dev-secret';
const authRateLimit = createSlidingWindowLimiter();
let supportSchemaPromise;
let serviceOrderSchemaPromise;
let commercialCatalogSchemaPromise;
let storeSchemaPromise;
const execFileAsync = promisify(execFile);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.xml': 'application/xml; charset=utf-8',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com https://api.mercadopago.com",
  "worker-src 'self' blob:",
  "frame-src https://www.googletagmanager.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self)',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    ...(process.env.NODE_ENV === 'production' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

function json(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function parseCookies(req) {
  return Object.fromEntries(
    (req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const eq = part.indexOf('=');
        return eq === -1 ? [part, ''] : [part.slice(0, eq), decodeURIComponent(part.slice(eq + 1))];
      }),
  );
}

async function readJson(req) {
  const chunks = [];
  let totalBytes = 0;
  const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
  // Pedidos da loja aceitam arte em base64 (até ~5 MB); limite maior só aqui.
  const maxBytes = pathname === '/api/app/project/file' ? 28 * 1024 * 1024
    : pathname === '/api/store/product-orders' ? 8 * 1024 * 1024
      : pathname === '/api/store/own-service-orders' ? 8 * 1024 * 1024
        : pathname.startsWith('/api/admin/store/own-service-orders/') ? 16 * 1024 * 1024
        : pathname.startsWith('/api/loja-virtual/my-store') ? 8 * 1024 * 1024
          : 1024 * 1024;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) throw httpError(413, 'Corpo da requisição excede o limite permitido.', 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function dbClient() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured');
  }
  return new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
    statement_timeout: 10_000,
  });
}

function featureEnabled(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function httpError(statusCode, message, code = 'VALIDATION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function normalizeDomainName(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  let hostname;
  try {
    hostname = new URL(raw.includes('://') ? raw : `https://${raw}`).hostname;
  } catch {
    throw httpError(400, 'Domínio inválido.', 'INVALID_DOMAIN');
  }
  hostname = hostname.replace(/\.$/, '');
  if (!hostname || hostname.length > 253 || !hostname.includes('.') || !/^[a-z0-9.-]+$/.test(hostname)) {
    throw httpError(400, 'Domínio inválido.', 'INVALID_DOMAIN');
  }
  return hostname;
}

function verifyMercadoPagoSignature(req, resourceId) {
  const config = mercadoPagoConfig();
  return verifyMpSignature({
    secrets: config.webhookSecrets,
    signatureHeader: req.headers['x-signature'],
    requestId: req.headers['x-request-id'],
    resourceId,
    nodeEnv: process.env.NODE_ENV,
  });
}

function mercadoPagoAccessToken() {
  const config = mercadoPagoConfig();
  return config.configured ? config.accessToken : '';
}

const WORKFLOW_MILESTONES = {
  website_v1: [
    ['Briefing', 'Informações institucionais recebidas.', 0, 2],
    ['Conteúdo e identidade', 'Materiais e identidade organizados.', 1, 4],
    ['Layout', 'Layout preparado para aprovação.', 2, 7],
    ['Desenvolvimento', 'Site em desenvolvimento.', 3, 10],
    ['Revisão', 'Validação final do cliente.', 4, 12],
    ['Publicação', 'Domínio e publicação concluídos.', 5, 14],
  ],
  landing_page_v1: [
    ['Objetivo e oferta', 'Campanha, público e oferta definidos.', 0, 2],
    ['Copy e design', 'Conteúdo e layout preparados.', 1, 5],
    ['Integrações', 'Formulários e métricas configurados.', 2, 7],
    ['Homologação', 'Eventos e conversão validados.', 3, 9],
    ['Publicação', 'Landing page publicada.', 4, 10],
  ],
  ecommerce_v1: [
    ['Briefing comercial', 'Operação e catálogo inicial recebidos.', 0, 2],
    ['Catálogo', 'Produtos, categorias e variações configurados.', 1, 4],
    ['Pagamento e frete', 'Checkout e logística configurados.', 2, 7],
    ['Layout e homologação', 'Identidade e fluxo de compra validados.', 3, 9],
    ['Treinamento e publicação', 'Equipe orientada e loja publicada.', 4, 10],
  ],
  automation_v1: [
    ['Descoberta', 'Processo atual e resultado desejado mapeados.', 0, 3],
    ['Integrações e regras', 'Sistemas, dados e exceções definidos.', 1, 7],
    ['Implementação', 'Automação construída.', 2, 12],
    ['Homologação', 'Casos de teste aprovados.', 3, 15],
    ['Ativação', 'Operação ativada e monitorada.', 4, 18],
  ],
  whatsapp_bot_v1: [
    ['Qualificação', 'Canal, objetivos e público definidos.', 0, 3],
    ['Fluxos e base', 'Fluxos e base de conhecimento preparados.', 1, 7],
    ['Integrações', 'CRM e webhooks integrados.', 2, 12],
    ['Homologação', 'Mensagens e transferências validadas.', 3, 15],
    ['Ativação', 'Bot ativado com acompanhamento.', 4, 18],
  ],
  custom_system_v1: [
    ['Descoberta', 'Objetivos e usuários mapeados.', 0, 4],
    ['Requisitos', 'Escopo funcional aprovado.', 1, 9],
    ['Protótipo', 'Fluxos e telas homologados.', 2, 15],
    ['Desenvolvimento', 'Sistema em construção.', 3, 25],
    ['Homologação e entrega', 'Aceite e publicação concluídos.', 4, 30],
  ],
};

function minioConfig() {
  const endpoint = process.env.MINIO_ENDPOINT;
  const bucket = process.env.MINIO_BUCKET;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const missing = [
    ['MINIO_ENDPOINT', endpoint],
    ['MINIO_BUCKET', bucket],
    ['MINIO_ACCESS_KEY', accessKey],
    ['MINIO_SECRET_KEY', secretKey],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(`MinIO não configurado. Variáveis ausentes: ${missing.join(', ')}.`);
  }

  const normalizedEndpoint = /^https?:\/\//i.test(endpoint)
    ? endpoint
    : `${process.env.MINIO_USE_SSL === 'true' ? 'https' : 'http'}://${endpoint}`;

  return {
    endpoint: new URL(normalizedEndpoint),
    bucket,
    accessKey,
    secretKey,
    region: process.env.MINIO_REGION || 'us-east-1',
  };
}

function minioSigningKey(secretKey, dateStamp, region) {
  const dateKey = createHmac('sha256', `AWS4${secretKey}`).update(dateStamp).digest();
  const regionKey = createHmac('sha256', dateKey).update(region).digest();
  const serviceKey = createHmac('sha256', regionKey).update('s3').digest();
  return createHmac('sha256', serviceKey).update('aws4_request').digest();
}

function minioUrl(config, objectKey = '') {
  const url = new URL(config.endpoint);
  const basePath = url.pathname.replace(/\/$/, '');
  const segments = [config.bucket, ...objectKey.split('/').filter(Boolean)]
    .map((segment) => encodeURIComponent(segment));
  url.pathname = `${basePath}/${segments.join('/')}`.replace(/\/+/g, '/');
  return url;
}

async function minioRequest(method, objectKey = '', body) {
  const config = minioConfig();
  const url = minioUrl(config, objectKey);
  const payload = body ? (Buffer.isBuffer(body) ? body : Buffer.from(body)) : Buffer.alloc(0);
  const payloadHash = createHash('sha256').update(payload).digest('hex');
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const canonicalHeaders = `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `${method}\n${url.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${createHash('sha256').update(canonicalRequest).digest('hex')}`;
  const signature = createHmac('sha256', minioSigningKey(config.secretKey, dateStamp, config.region))
    .update(stringToSign)
    .digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetchWithTimeout(url, {
    method,
    headers: {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      ...(body ? { 'Content-Type': 'application/gzip', 'Content-Length': String(payload.length) } : {}),
    },
    body: body ? payload : undefined,
  }, 120_000);

  if (!response.ok) {
    const details = (await response.text()).slice(0, 1000);
    throw new Error(`MinIO respondeu HTTP ${response.status}: ${details || response.statusText}`);
  }

  return response;
}

function parseCloudinaryUrl(value, index) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'cloudinary:') throw new Error('protocolo inválido');
    const cloudName = parsed.hostname;
    const apiKey = decodeURIComponent(parsed.username);
    const apiSecret = decodeURIComponent(parsed.password);
    if (!cloudName || !apiKey || !apiSecret) throw new Error('credenciais incompletas');
    return { index, cloudName, apiKey, apiSecret };
  } catch (error) {
    const variableName = index === 'materials' ? 'CLOUDINARY_MATERIALS_URL' : `CLOUDINARY_BACKUP_URL_${index}`;
    throw new Error(`${variableName} inválida: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function cloudinaryMaterialsAccount() {
  return process.env.CLOUDINARY_MATERIALS_URL
    ? parseCloudinaryUrl(process.env.CLOUDINARY_MATERIALS_URL, 'materials')
    : cloudinaryBackupAccounts()[0];
}

function formatByteSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(0.1, bytes / 1024).toFixed(1)} KB`;
}

async function uploadMarketingMaterial(fileData, fileName) {
  const match = String(fileData || '').match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) throw new Error('Arquivo inválido. Envie um arquivo codificado em base64.');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
    throw new Error('O material deve ter entre 1 byte e 25 MB.');
  }
  const safeName = basename(String(fileName || 'material.bin')).replace(/[^a-zA-Z0-9._-]/g, '-');
  const workspace = await mkdtemp(join(tmpdir(), 'nextia-material-'));
  const filePath = join(workspace, safeName);
  try {
    await writeFile(filePath, buffer);
    const account = cloudinaryMaterialsAccount();
    const result = await cloudinary.uploader.upload(filePath, {
      ...cloudinaryOptions(account),
      resource_type: 'auto',
      type: 'upload',
      folder: 'nextia-materials',
      use_filename: true,
      unique_filename: true,
      overwrite: false,
    });
    return {
      account,
      assetId: result.asset_id,
      publicId: result.public_id,
      resourceType: result.resource_type,
      format: result.format || safeName.split('.').pop() || 'bin',
      bytes: Number(result.bytes || buffer.length),
      secureUrl: result.secure_url,
    };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

function cloudinaryBackupAccounts() {
  let entries = Object.entries(process.env)
    .map(([name, value]) => {
      const match = name.match(/^CLOUDINARY_BACKUP_URL_(\d+)$/);
      return match && value ? { index: Number(match[1]), value } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.index - b.index);

  if (entries.length === 0 && process.env.CLOUDINARY_URLS) {
    const raw = process.env.CLOUDINARY_URLS.trim().replace(/^['"]|['"]$/g, '');
    let urls = [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) urls = parsed.filter((item) => typeof item === 'string');
    } catch {
      urls = raw.split(/[,;\n]+/).map((item) => item.trim()).filter(Boolean);
    }
    entries = urls.map((value, offset) => ({ index: offset + 1, value }));
  }

  if (entries.length < 2) {
    throw new Error('Configure pelo menos duas contas em CLOUDINARY_BACKUP_URL_1/CLOUDINARY_BACKUP_URL_2 ou na lista CLOUDINARY_URLS para ativar a rotação.');
  }
  const accounts = entries.map(({ index, value }) => parseCloudinaryUrl(value, index));
  if (new Set(accounts.map((account) => account.cloudName)).size !== accounts.length) {
    throw new Error('Cada CLOUDINARY_BACKUP_URL_n deve apontar para um cloud_name diferente.');
  }
  return accounts;
}

function cloudinaryOptions(account) {
  return {
    cloud_name: account.cloudName,
    api_key: account.apiKey,
    api_secret: account.apiSecret,
    secure: true,
    hide_sensitive: true,
  };
}

// The SDK configuration is process-global, so account rotations must not overlap.
let cloudinaryOperationQueue = Promise.resolve();

function withCloudinaryAccount(account, operation) {
  const run = cloudinaryOperationQueue.then(async () => {
    cloudinary.config(cloudinaryOptions(account));
    return operation();
  });
  cloudinaryOperationQueue = run.catch(() => undefined);
  return run;
}

async function selectCloudinaryBackupAccount(client) {
  const accounts = cloudinaryBackupAccounts();
  const sequence = await client.query(`SELECT nextval('public.backup_storage_rotation_seq') AS position`);
  const start = (Number(sequence.rows[0].position) - 1) % accounts.length;
  return accounts.map((_, offset) => accounts[(start + offset) % accounts.length]);
}

async function cloudinaryUploadFile(account, filePath, publicId, options = {}) {
  return withCloudinaryAccount(account, () => new Promise((resolve, reject) => {
    cloudinary.uploader.upload_large(filePath, {
      resource_type: 'raw',
      type: 'authenticated',
      public_id: publicId,
      overwrite: false,
      chunk_size: 6_000_000,
      ...options,
    }, (error, result) => {
      if (error) reject(error);
      else if (!result?.public_id) reject(new Error('Cloudinary não retornou o public_id após o upload.'));
      else resolve(result);
    });
  }));
}

async function cloudinaryDeleteAsset(account, publicId, options = {}) {
  const result = await withCloudinaryAccount(account, () => cloudinary.uploader.destroy(publicId, {
    resource_type: options.resourceType || 'raw',
    type: options.type || 'authenticated',
    invalidate: true,
  }));
  if (!['ok', 'not found'].includes(result.result)) {
    throw new Error(`Cloudinary não confirmou a exclusão do ativo ${publicId}.`);
  }
}

async function cloudinaryDownloadAsset(account, backup) {
  return withCloudinaryAccount(account, async () => {
    const publicId = backup.storage_public_id || backup.object_key;

    // If we have asset_id but the stored public_id might be stale, resolve via Admin API
    if (backup.storage_asset_id && !backup.storage_public_id) {
      try {
        const asset = await cloudinary.api.resource_by_asset_id(backup.storage_asset_id, { resource_type: 'raw' });
        if (asset && asset.public_id) {
          backup.storage_public_id = asset.public_id;
          backup.storage_version = asset.version;
        }
      } catch (resolveErr) {
        console.warn('[BACKUP] Não foi possível resolver ativo pelo asset_id:', resolveErr.message);
      }
    }

    const resolvedPublicId = backup.storage_public_id || publicId;

    // Primary: use private_download_url for authenticated raw assets
    try {
      const downloadUrl = cloudinary.utils.private_download_url(resolvedPublicId, '', {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + 900,
      });
      const response = await fetchWithTimeout(downloadUrl, { headers: { Accept: 'application/octet-stream' } }, 120_000);
      if (response.ok) {
        return Buffer.from(await response.arrayBuffer());
      }
      console.warn(`[BACKUP] private_download_url retornou HTTP ${response.status}, tentando fallback sign_url...`);
    } catch (pdErr) {
      console.warn('[BACKUP] private_download_url falhou:', pdErr.message, '— tentando fallback sign_url...');
    }

    // Fallback: signed URL via cloudinary.url
    const signedUrl = cloudinary.url(resolvedPublicId, {
      resource_type: 'raw',
      type: 'authenticated',
      sign_url: true,
      version: backup.storage_version || undefined,
    });
    const response = await fetchWithTimeout(signedUrl, { headers: { Accept: 'application/octet-stream' } }, 120_000);
    if (!response.ok) {
      throw new Error(`Cloudinary respondeu HTTP ${response.status} ao recuperar o backup (public_id: ${resolvedPublicId}).`);
    }
    return Buffer.from(await response.arrayBuffer());
  });
}

function cloudinaryAccountForBackup(backup) {
  const account = cloudinaryBackupAccounts().find((item) => item.cloudName === backup.storage_account);
  if (!account) throw new Error(`A conta Cloudinary "${backup.storage_account || 'não informada'}" não está configurada neste deploy.`);
  return account;
}

async function downloadBackupObject(backup) {
  if (backup.storage_provider === 'cloudinary') {
    return cloudinaryDownloadAsset(cloudinaryAccountForBackup(backup), backup);
  }
  const response = await minioRequest('GET', backup.object_key);
  return Buffer.from(await response.arrayBuffer());
}

async function deleteBackupObject(backup) {
  if (backup.storage_provider === 'cloudinary') {
    return cloudinaryDeleteAsset(
      cloudinaryAccountForBackup(backup),
      backup.storage_public_id || backup.object_key,
    );
  }
  return minioRequest('DELETE', backup.object_key);
}

function mapProfile(row) {
  const storedRole = ['admin', 'technician', 'financial', 'support'].includes(row.role) ? row.role : (row.is_partner ? 'partner' : 'client');
  return {
    id: row.id,
    email: row.email || '',
    name: row.name || '',
    company: row.company || '',
    phone: row.phone || '',
    avatarInitials: row.avatar_initials || 'NX',
    role: storedRole,
    permissions: effectivePermissions(storedRole, row.permission_overrides),
    createdAt: row.created_at || new Date().toISOString(),
    lastLogin: row.last_login_at || row.created_at || new Date().toISOString(),
    emailVerified: Boolean(row.email_verified_at),
    totpEnabled: Boolean(row.totp_enabled),
    mustChangePassword: row.must_change_password === true,
  };
}

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = pbkdf2Sync(password, salt, 210000, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256$210000$${salt}$${hash}`;
}

function verifyPassword(password, storedHash) {
  const [scheme, roundsRaw, salt, expected] = String(storedHash || '').split('$');
  if (scheme !== 'pbkdf2_sha256' || !roundsRaw || !salt || !expected) return false;
  const rounds = Number(roundsRaw);
  const actual = pbkdf2Sync(password, salt, rounds, 32, 'sha256');
  const expectedBuffer = Buffer.from(expected, 'hex');
  return expectedBuffer.length === actual.length && timingSafeEqual(actual, expectedBuffer);
}

function signToken(payload) {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', sessionSecret).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifyToken(token) {
  try {
    if (!token || !token.includes('.')) return null;
    const [encodedPayload, signature] = token.split('.');
    const expected = createHmac('sha256', sessionSecret).update(encodedPayload).digest('base64url');
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function sessionCookie(token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `nextia_session_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`;
}

const MIN_PASSWORD_LENGTH = 10;
const MIN_PASSWORD_ERROR = 'A senha deve ter pelo menos 10 caracteres.';

function hashTokenValue(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

let authSecuritySchemaPromise;
async function ensureAuthSecuritySchema(client) {
  if (!authSecuritySchemaPromise) {
    authSecuritySchemaPromise = (async () => {
      await client.query(`ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ`);
      await client.query(`ALTER TABLE public.local_auth_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0`);
      await client.query(`ALTER TABLE public.local_auth_users ADD COLUMN IF NOT EXISTS totp_secret TEXT`);
      await client.query(`ALTER TABLE public.local_auth_users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
      await client.query(`CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        token TEXT,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await client.query(`ALTER TABLE public.password_reset_tokens ADD COLUMN IF NOT EXISTS token_hash TEXT`);
      await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS password_reset_tokens_token_hash_idx ON public.password_reset_tokens(token_hash) WHERE token_hash IS NOT NULL`);
      await client.query(`CREATE TABLE IF NOT EXISTS public.email_verification_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        delivery_status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await client.query(`CREATE TABLE IF NOT EXISTS public.revoked_sessions (
        jti TEXT PRIMARY KEY,
        user_id UUID NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await client.query(`CREATE TABLE IF NOT EXISTS public.user_recovery_codes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await client.query(`CREATE TABLE IF NOT EXISTS public.app_data_fixes (key TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      const marker = await client.query(
        `INSERT INTO public.app_data_fixes(key) VALUES('security_hardening_2026_12_19') ON CONFLICT(key) DO NOTHING RETURNING key`,
      );
      if (marker.rows[0]) {
        // Contas existentes (inclui usuários de teste) nascem verificadas; tokens
        // de reset antigos em texto puro são invalidados de uma vez.
        await client.query(`UPDATE public.profiles SET email_verified_at = COALESCE(email_verified_at, created_at, NOW())`);
        await client.query(`DELETE FROM public.password_reset_tokens WHERE token_hash IS NULL`);
      }
    })();
  }
  try {
    await authSecuritySchemaPromise;
  } catch (error) {
    authSecuritySchemaPromise = undefined;
    throw error;
  }
}

async function issueSessionToken(client, userId) {
  await ensureAuthSecuritySchema(client);
  const result = await client.query(
    `SELECT COALESCE(session_version, 0) AS session_version FROM public.local_auth_users WHERE id = $1`,
    [userId],
  );
  const sessionVersion = Number(result.rows[0]?.session_version || 0);
  return signToken({
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
    sv: sessionVersion,
    jti: randomUUID(),
  });
}

async function sessionIsValid(client, payload) {
  if (!payload?.sub) return false;
  await ensureAuthSecuritySchema(client);
  const result = await client.query(
    `SELECT COALESCE(session_version, 0) AS session_version FROM public.local_auth_users WHERE id = $1`,
    [payload.sub],
  );
  if (!result.rows[0]) return false;
  if (Number(payload.sv || 0) !== Number(result.rows[0].session_version || 0)) return false;
  if (payload.jti) {
    const revoked = await client.query(
      `SELECT 1 FROM public.revoked_sessions WHERE jti = $1 AND expires_at > NOW()`,
      [payload.jti],
    );
    if (revoked.rows[0]) return false;
  }
  return true;
}

async function revokeSessionToken(client, payload) {
  if (!payload?.jti || !payload?.sub) return;
  await ensureAuthSecuritySchema(client);
  const expiresAt = payload.exp ? new Date(payload.exp * 1000) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await client.query(
    `INSERT INTO public.revoked_sessions (jti, user_id, expires_at) VALUES ($1, $2, $3) ON CONFLICT (jti) DO NOTHING`,
    [payload.jti, payload.sub, expiresAt.toISOString()],
  );
}

async function bumpSessionVersion(client, userId) {
  await ensureAuthSecuritySchema(client);
  await client.query(
    `UPDATE public.local_auth_users SET session_version = COALESCE(session_version, 0) + 1, updated_at = NOW() WHERE id = $1`,
    [userId],
  );
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(text) {
  const clean = String(text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpCode(secret, counter) {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', base32Decode(secret)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function verifyTotp(secret, code) {
  const cleanCode = String(code || '').replace(/\D/g, '');
  if (!secret || cleanCode.length !== 6) return false;
  const counter = Math.floor(Date.now() / 30000);
  return [-1, 0, 1].some((drift) => secureTextEqual(totpCode(secret, counter + drift), cleanCode));
}

function generateRecoveryCodes() {
  return Array.from({ length: 10 }, () => {
    const raw = randomBytes(5).toString('hex').toUpperCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

async function consumeRecoveryCode(client, userId, code) {
  const codeHash = hashTokenValue(String(code || '').trim().toUpperCase());
  const result = await client.query(
    `UPDATE public.user_recovery_codes SET used_at = NOW()
     WHERE id = (SELECT id FROM public.user_recovery_codes WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL LIMIT 1)
     RETURNING id`,
    [userId, codeHash],
  );
  return Boolean(result.rows[0]);
}

async function sendVerificationEmail({ email, name, verifyLink }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.warn('[AUTH] RESEND_API_KEY não configurada; e-mail de verificação não enviado.');
    return 'skipped_no_provider';
  }
  try {
    const response = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'Nextia <suporte@nextia.dev.br>',
        to: [email],
        subject: 'Nextia — Confirme seu e-mail',
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #5B4FE9;">Olá, ${escapeHtml(name || 'Cliente')}!</h2>
            <p>Confirme seu e-mail para concluir o cadastro na Nextia e liberar contratações e pagamentos.</p>
            <div style="margin: 30px 0;">
              <a href="${escapeHtml(verifyLink)}" style="background-color: #5B4FE9; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Confirmar meu e-mail</a>
            </div>
            <p style="color: #666; font-size: 12px;">Link válido por 24 horas. Se você não criou esta conta, ignore este e-mail.</p>
          </div>
        `,
      }),
    });
    if (!response.ok) {
      console.error(`[AUTH] Resend retornou HTTP ${response.status} no e-mail de verificação`);
      return 'failed';
    }
    return 'sent';
  } catch (error) {
    console.error('[AUTH] Falha ao enviar e-mail de verificação', error.message || error);
    return 'failed';
  }
}

async function issueEmailVerification(client, req, user) {
  await ensureAuthSecuritySchema(client);
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await client.query(`DELETE FROM public.email_verification_tokens WHERE user_id = $1`, [user.id]);
  const inserted = await client.query(
    `INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id`,
    [user.id, hashTokenValue(token), expiresAt.toISOString()],
  );
  const verifyLink = `${appBaseUrl(req)}/verificar-email?token=${token}`;
  const deliveryStatus = await sendVerificationEmail({ email: user.email, name: user.name, verifyLink });
  await client.query(
    `UPDATE public.email_verification_tokens SET delivery_status = $2 WHERE id = $1`,
    [inserted.rows[0].id, deliveryStatus],
  );
  return deliveryStatus;
}

async function getUserById(userId) {
  const client = dbClient();
  await client.connect();
  try {
    await client.query(`ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ DEFAULT NOW()`).catch(() => {});
    await client.query(`UPDATE public.profiles SET last_login_at = NOW() WHERE id = $1 AND (last_login_at IS NULL OR last_login_at < NOW() - INTERVAL '2 minutes')`, [userId]).catch(() => {});
    await ensureAuthSecuritySchema(client).catch(() => {});
    const result = await client.query(
      `SELECT p.id, p.email, p.name, p.company, p.phone, p.role, p.avatar_initials, p.created_at, p.last_login_at,
              p.email_verified_at, COALESCE(a.totp_enabled,FALSE) totp_enabled,
              COALESCE(a.must_change_password,FALSE) must_change_password,
              EXISTS(SELECT 1 FROM public.partner_profiles WHERE user_id = p.id) as is_partner,
              COALESCE((SELECT jsonb_object_agg(up.permission_key, up.granted)
                        FROM public.user_permissions up WHERE up.user_id = p.id), '{}'::jsonb) AS permission_overrides
       FROM public.profiles p
       LEFT JOIN public.local_auth_users a ON a.id=p.id
       WHERE p.id = $1`,
      [userId],
    );
    return result.rows[0] ? mapProfile(result.rows[0]) : null;
  } finally {
    await client.end();
  }
}

function requestToken(req) {
  const cookieToken = parseCookies(req).nextia_session_token;
  const authorization = String(req.headers.authorization || '');
  const bearerToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  return cookieToken || bearerToken;
}

async function getSessionProfile(req, client) {
  const payload = verifyToken(requestToken(req));
  if (!payload?.sub) return null;
  if (!(await sessionIsValid(client, payload))) return null;
  const result = await client.query(
    `SELECT p.id, p.email, p.name, p.phone, p.role, p.email_verified_at,
            COALESCE((SELECT jsonb_object_agg(up.permission_key, up.granted)
                      FROM public.user_permissions up WHERE up.user_id = p.id), '{}'::jsonb) AS permission_overrides
     FROM public.profiles p
     WHERE p.id = $1`,
    [payload.sub],
  );
  const profile = result.rows[0];
  if (!profile) return null;
  return {
    ...profile,
    emailVerified: Boolean(profile.email_verified_at),
    permissions: effectivePermissions(profile.role, profile.permission_overrides),
  };
}

function requireVerifiedEmail(res, sessionProfile) {
  if (sessionProfile?.emailVerified) return true;
  json(res, 403, {
    error: 'Confirme seu e-mail para continuar. Enviamos um link de verificação para a sua caixa de entrada.',
    code: 'EMAIL_NOT_VERIFIED',
  });
  return false;
}

async function ensureSupportSchema(client) {
  if (!supportSchemaPromise) {
    supportSchemaPromise = (async () => {
      const schema = await readFile(join(process.cwd(), 'database', 'local-support.sql'), 'utf8');
      await client.query(schema);
    })();
  }

  try {
    await supportSchemaPromise;
  } catch (error) {
    supportSchemaPromise = undefined;
    throw error;
  }
}

// Migration 0032: fluxo de OS (status IN_PROGRESS/PAUSED, marcos, materiais)
// e apontamento de tempo vinculado à OS. Aplicada uma vez, no padrão do CRM.
async function ensureServiceOrderSchema(client) {
  if (!serviceOrderSchemaPromise) {
    serviceOrderSchemaPromise = (async () => {
      const check = await client.query(
        `SELECT table_name, column_name FROM information_schema.columns
         WHERE table_schema = 'public'
           AND ((table_name = 'service_orders' AND column_name IN ('started_at','materials','total_minutes'))
             OR (table_name = 'ticket_time_entries' AND column_name IN ('service_order_id','source')))`,
      );
      if (check.rows.length === 5) return;
      const migrationSql = await readFile(join(process.cwd(), 'database', 'migrations', '0032_service_order_workflow.sql'), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(migrationSql);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    })();
  }
  try {
    await serviceOrderSchemaPromise;
  } catch (error) {
    serviceOrderSchemaPromise = undefined;
    throw error;
  }
  await ensureServiceOrderTotalsFix(client);
}

// Correção única (19/12/2026): OS concluídas antes da unificação do total
// gravaram total_minutes sem o cronômetro órfão (ex.: OS-0001 com 15 min
// em vez de 40). Vincula os órfãos às suas OS e recalcula o total gravado
// de todas as OS a partir dos apontamentos, uma única vez, com marcador.
let serviceOrderTotalsFixPromise;
async function ensureServiceOrderTotalsFix(client) {
  if (!serviceOrderTotalsFixPromise) {
    serviceOrderTotalsFixPromise = (async () => {
      await client.query(`CREATE TABLE IF NOT EXISTS public.app_data_fixes (key TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      const inserted = await client.query(
        `INSERT INTO public.app_data_fixes(key) VALUES('service_order_totals_2026_12_19') ON CONFLICT(key) DO NOTHING RETURNING key`,
      );
      if (inserted.rows[0]) {
        await client.query(
          `UPDATE public.ticket_time_entries te SET service_order_id = o.id
           FROM public.service_orders o
           WHERE te.service_order_id IS NULL AND te.ticket_id = o.ticket_id`,
        );
        await client.query(
          `UPDATE public.service_orders o
           SET total_minutes = (SELECT COALESCE(SUM(CASE WHEN te.ended_at IS NOT NULL THEN COALESCE(te.duration_minutes,0) ELSE GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (NOW()-te.started_at))/60))::int END),0)::int FROM public.ticket_time_entries te WHERE te.service_order_id = o.id),
               updated_at = NOW()`,
        );
      }
    })();
  }
  try {
    await serviceOrderTotalsFixPromise;
  } catch (error) {
    serviceOrderTotalsFixPromise = undefined;
    throw error;
  }
}

const SERVICE_ORDER_STATUSES = ['DRAFT','AWAITING_APPROVAL','APPROVED','IN_PROGRESS','PAUSED','COMPLETED','CANCELLED'];
const SERVICE_ORDER_OPEN_STATUSES = ['DRAFT','AWAITING_APPROVAL','APPROVED','IN_PROGRESS','PAUSED'];

function serviceOrderLabel(order) {
  return order?.order_number ? `OS-${String(order.order_number).padStart(4, '0')}` : 'OS';
}

async function closeOpenTimeEntries(client, { ticketId, technicianId }) {
  await client.query(
    `UPDATE public.ticket_time_entries
     SET ended_at = NOW(), duration_minutes = GREATEST(1, FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)) / 60))::int
     WHERE ticket_id = $1 AND technician_id = $2 AND ended_at IS NULL`,
    [ticketId, technicianId],
  );
}

// Fonte única do total de tempo da OS: soma dos apontamentos vinculados à
// OS mais os órfãos do chamado (cronômetro iniciado antes da OS existir,
// ainda sem service_order_id). Lista, detalhe e campo gravado usam esta
// mesma conta — sem ela, a lista ignorava o cronômetro órfão (15 min)
// enquanto o detalhe o vinculava ao ler (40 min).
const SERVICE_ORDER_TOTAL_EXPR = `(SELECT COALESCE(SUM(CASE WHEN te.ended_at IS NOT NULL THEN COALESCE(te.duration_minutes,0) ELSE GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (NOW()-te.started_at))/60))::int END),0)::int FROM public.ticket_time_entries te WHERE te.service_order_id=o.id OR (te.service_order_id IS NULL AND te.ticket_id=o.ticket_id))`;
const SERVICE_ORDER_TIMER_EXPR = `EXISTS(SELECT 1 FROM public.ticket_time_entries te WHERE (te.service_order_id=o.id OR (te.service_order_id IS NULL AND te.ticket_id=o.ticket_id)) AND te.ended_at IS NULL)`;

// Total em minutos: apontamentos fechados + tempo decorrido do cronômetro aberto.
async function serviceOrderTotalMinutes(client, order) {
  const result = await client.query(
    `SELECT COALESCE(SUM(CASE WHEN ended_at IS NOT NULL THEN COALESCE(duration_minutes, 0)
                               ELSE GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)) / 60))::int END), 0)::int AS total
     FROM public.ticket_time_entries
     WHERE service_order_id = $1 OR (service_order_id IS NULL AND ticket_id = $2)`,
    [order.id, order.ticket_id],
  );
  return result.rows[0]?.total || 0;
}

// Mantém o campo gravado total_minutes sincronizado com a fonte única em
// toda escrita de apontamento (manual, pausa, cancelamento, conclusão).
async function syncServiceOrderTotal(client, order) {
  if (!order) return 0;
  const totalMinutes = await serviceOrderTotalMinutes(client, order);
  await client.query(
    `UPDATE public.service_orders SET total_minutes = $1, updated_at = NOW() WHERE id = $2`,
    [totalMinutes, order.id],
  );
  return totalMinutes;
}

// Vincula à OS os apontamentos órfãos do chamado (cronômetro iniciado
// antes da OS existir).
async function linkOrphanTimeEntries(client, order) {
  await client.query(
    `UPDATE public.ticket_time_entries SET service_order_id = $1 WHERE ticket_id = $2 AND service_order_id IS NULL`,
    [order.id, order.ticket_id],
  );
}

async function loadServiceOrderBundle(client, order) {
  if (!order) return { order: null, parts: [], timeEntries: [], totalMinutes: 0, openEntry: null };
  // Cronômetro iniciado pelo dashboard antes da OS existir fica sem
  // service_order_id; vincula os apontamentos órfãos do chamado a esta OS
  // para o cronômetro aberto aparecer na tela da OS (e no total).
  await linkOrphanTimeEntries(client, order);
  const [parts, entries] = await Promise.all([
    client.query(`SELECT * FROM public.service_order_parts WHERE service_order_id = $1 ORDER BY created_at`, [order.id]),
    client.query(`SELECT * FROM public.ticket_time_entries WHERE service_order_id = $1 ORDER BY started_at`, [order.id]),
  ]);
  const totalMinutes = await serviceOrderTotalMinutes(client, order);
  const openEntry = entries.rows.find((entry) => !entry.ended_at) || null;
  return {
    order: { ...order, label: serviceOrderLabel(order), total_minutes: totalMinutes },
    parts: parts.rows,
    timeEntries: entries.rows,
    totalMinutes,
    openEntry,
  };
}

// Conclui a OS e o chamado vinculado (mesma transação do chamador).
async function completeServiceOrder(client, { order, ticket, technicianId, solution, via }) {
  // Vincula os órfãos antes de fechar e somar: sem isso, o cronômetro
  // iniciado antes da OS ficava fora do total gravado na conclusão.
  await linkOrphanTimeEntries(client, order);
  await closeOpenTimeEntries(client, { ticketId: ticket.id, technicianId });
  const totalMinutes = await serviceOrderTotalMinutes(client, order);
  const completed = await client.query(
    `UPDATE public.service_orders
     SET status = 'COMPLETED', service_performed = $1, finished_at = NOW(), completed_at = NOW(), total_minutes = $2, updated_at = NOW()
     WHERE id = $3 RETURNING *`,
    [solution, totalMinutes, order.id],
  );
  await client.query(
    `UPDATE public.support_tickets
     SET operational_status = 'FINISHED', status = 'fechado', resolved_at = NOW(), service_finished_at = NOW()
     WHERE id = $1`,
    [ticket.id],
  );
  await client.query(
    `INSERT INTO public.ticket_events(ticket_id, actor_id, event_type, details) VALUES($1,$2,'SERVICE_ORDER_COMPLETED',$3)`,
    [ticket.id, technicianId, JSON.stringify({ serviceOrderId: order.id, label: serviceOrderLabel(order), totalMinutes, via: via || 'SERVICE_ORDER' })],
  );
  return completed.rows[0];
}

// Interpreta data/hora de entrada: strings ISO com fuso são respeitadas;
// valores "naive" de datetime-local (sem fuso) são horário de parede de
// America/Sao_Paulo — nunca o fuso do servidor (UTC), que deslocava a
// agenda do técnico em -3h.
function parseDateTimeInput(value) {
  const text = String(value || '').trim();
  const naive = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!naive) return new Date(text);
  const [, y, mo, d, h, mi, s] = naive;
  const utcGuess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s || 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(utcGuess));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const wallAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return new Date(utcGuess - (wallAsUtc - utcGuess));
}

// Correção única (19/12/2026): compromissos gravados antes da correção de
// fuso tiveram o horário local gravado como UTC (instante 3h mais cedo).
// Reposiciona os registros existentes uma única vez, com marcador.
let calendarTimezoneFixPromise;
async function ensureCalendarTimezoneFix(client) {
  if (!calendarTimezoneFixPromise) {
    calendarTimezoneFixPromise = (async () => {
      await client.query(`CREATE TABLE IF NOT EXISTS public.app_data_fixes (key TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      const inserted = await client.query(
        `INSERT INTO public.app_data_fixes(key) VALUES('calendar_tz_naive_2026_12_19') ON CONFLICT(key) DO NOTHING RETURNING key`,
      );
      if (inserted.rows[0]) {
        await client.query(
          `UPDATE public.technician_calendar_events SET starts_at = starts_at + INTERVAL '3 hours', ends_at = ends_at + INTERVAL '3 hours'`,
        );
      }
    })();
  }
  try {
    await calendarTimezoneFixPromise;
  } catch (error) {
    calendarTimezoneFixPromise = undefined;
    throw error;
  }
}

const TECHNICIAN_ASSIGNMENT_WEIGHTS = Object.freeze({ specialty:30, sameCity:20, available:20, relativeLoad:15, schedule:10, level:5 });
const SERVICE_SPECIALTY_MAP = Object.freeze({ techcare:'hardware', 'suporte-ti':'windows', 'suporte-remoto':'windows', 'manutencao-computadores':'desktop', 'manutencao-notebooks':'notebook', 'redes-wifi':'wifi', cabeamento:'cabling', 'cameras-seguranca':'cameras', backup:'backup' });

async function rankTechnicians(client, request) {
  const result = await client.query(`SELECT p.id,p.name,tp.id AS profile_id,tp.technical_level,tp.employment_status,tp.availability_status,tp.accepts_remote,tp.accepts_onsite,tp.max_simultaneous_tickets,tp.home_city,tp.home_state,tp.service_cities,
    COALESCE((SELECT array_agg(s.specialty_id) FROM public.technician_profile_specialties s WHERE s.technician_profile_id=tp.id),'{}') specialties,
    COALESCE((SELECT array_agg(a.service_slug) FROM public.technician_authorized_services a WHERE a.technician_profile_id=tp.id),'{}') authorized_services,
    (SELECT COUNT(*)::int FROM public.support_tickets t WHERE t.assigned_technician_id=p.id AND t.status<>'fechado') active_tickets,
    EXISTS(SELECT 1 FROM public.technician_working_hours h WHERE h.technician_profile_id=tp.id AND h.weekday=EXTRACT(DOW FROM NOW() AT TIME ZONE 'America/Sao_Paulo')::int AND (NOW() AT TIME ZONE 'America/Sao_Paulo')::time BETWEEN h.start_time AND h.end_time) in_schedule,
    EXISTS(SELECT 1 FROM public.technician_time_off o WHERE o.technician_profile_id=tp.id AND NOW() BETWEEN o.starts_at AND o.ends_at) blocked
    FROM public.profiles p LEFT JOIN public.technician_profiles tp ON tp.user_id=p.id WHERE p.role='technician' ORDER BY p.name`);
  const requiredSpecialty=request.requiredSpecialty||SERVICE_SPECIALTY_MAP[request.serviceSlug]||null;
  return result.rows.map(t=>{const reasons=[];const failures=[];if(!t.profile_id)failures.push('Perfil profissional não configurado');if(t.employment_status!=='ACTIVE')failures.push('Vínculo não está ativo');if(['INACTIVE','ABSENT','OFFLINE'].includes(t.availability_status))failures.push(`Status ${t.availability_status||'não informado'}`);if(!t.authorized_services.includes(request.serviceSlug))failures.push('Serviço não autorizado');if(request.mode==='REMOTE'&&!t.accepts_remote)failures.push('Não aceita atendimento remoto');if(request.mode==='ONSITE'&&!t.accepts_onsite)failures.push('Não aceita atendimento presencial');if(!t.in_schedule)failures.push('Fora do horário configurado');if(t.blocked)failures.push('Possui bloqueio ativo');if(t.active_tickets>=t.max_simultaneous_tickets)failures.push('Capacidade máxima atingida');if(requiredSpecialty&&!t.specialties.includes(requiredSpecialty))failures.push(`Sem especialidade ${requiredSpecialty}`);if(request.mode==='ONSITE'&&request.city){const same=String(t.home_city||'').toLowerCase()===String(request.city).toLowerCase();const allowed=(t.service_cities||[]).some(c=>String(c).toLowerCase().includes(String(request.city).toLowerCase()));if(!same&&!allowed)failures.push('Cidade fora da área autorizada');}
    let score=0;if(requiredSpecialty&&t.specialties.includes(requiredSpecialty)){score+=TECHNICIAN_ASSIGNMENT_WEIGHTS.specialty;reasons.push('Especialidade compatível');}const sameCity=request.city&&String(t.home_city||'').toLowerCase()===String(request.city).toLowerCase();if(sameCity){score+=TECHNICIAN_ASSIGNMENT_WEIGHTS.sameCity;reasons.push('Mesma cidade');}if(t.availability_status==='AVAILABLE'){score+=TECHNICIAN_ASSIGNMENT_WEIGHTS.available;reasons.push('Disponível agora');}score+=Math.round(Math.max(0,1-(t.active_tickets/t.max_simultaneous_tickets))*TECHNICIAN_ASSIGNMENT_WEIGHTS.relativeLoad);if(t.in_schedule){score+=TECHNICIAN_ASSIGNMENT_WEIGHTS.schedule;reasons.push('Dentro do horário');}if(['SENIOR','SPECIALIST'].includes(t.technical_level))score+=TECHNICIAN_ASSIGNMENT_WEIGHTS.level;
    return {...t,eligible:failures.length===0,score,reasons,failures,required_specialty:requiredSpecialty};}).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||a.active_tickets-b.active_tickets);
}

async function ensureCommercialCatalogSchema(client) {
  if (!commercialCatalogSchemaPromise) {
    commercialCatalogSchemaPromise = readFile(join(process.cwd(), 'database', 'commercial-catalog.sql'), 'utf8')
      .then((schema) => client.query(schema));
  }
  try {
    await commercialCatalogSchemaPromise;
  } catch (error) {
    commercialCatalogSchemaPromise = undefined;
    throw error;
  }
}

// === LOJA (parceiros) — helpers puros (testados em test-loja.mjs) ===
const STORE_PRODUCT_CATEGORIES = ['grafica', 'personalizados', 'modelos'];
const STORE_PRODUCT_KINDS = ['produto', 'servico'];
const STORE_SUPPLIER_STATUSES = ['aguardando_pagamento', 'recebido', 'repassado', 'producao', 'enviado', 'entregue', 'cancelado'];
const STORE_SUPPLIER_TRANSITIONS = {
  aguardando_pagamento: ['cancelado'],
  recebido: ['repassado', 'cancelado'],
  repassado: ['producao', 'cancelado'],
  producao: ['enviado', 'cancelado'],
  enviado: ['entregue', 'cancelado'],
  entregue: [],
  cancelado: [],
};

function formatPublicCode(n) {
  const num = Number(n);
  if (!Number.isInteger(num) || num < 1) return null;
  return `LOJA-${String(num).padStart(4, '0')}`;
}

function marginCents(salePriceCents, costCents) {
  return Number(salePriceCents || 0) - Number(costCents || 0);
}

function storeOrderTotalCents(unitPriceCents, quantity) {
  return Number(unitPriceCents || 0) * Number(quantity || 0);
}

// Transições do pedido do fornecedor. "recebido" só entra via pagamento
// confirmado (viaPayment); o Admin avança recebido→repassado→producao→
// enviado→entregue e pode cancelar qualquer status exceto "entregue".
function validateSupplierTransition(from, to, viaPayment = false) {
  if (!STORE_SUPPLIER_STATUSES.includes(from) || !STORE_SUPPLIER_STATUSES.includes(to)) return false;
  if (from === to) return true;
  if (viaPayment && from === 'aguardando_pagamento' && to === 'recebido') return true;
  return (STORE_SUPPLIER_TRANSITIONS[from] || []).includes(to);
}

// === Frente A: licença premium, avaliação, estorno e troca de modelo ===
// Máquina de estados da licença (G2): só avança uma etapa por vez, só em
// pedido premium com pagamento confirmado e não cancelado. Voltar etapa ou
// pular etapa é recusado; repetir a mesma etapa é idempotente (editar
// referência/nota). Cliente nunca vê "licença comprada" sem ter pago.
const PREMIUM_LICENSE_STATUSES = ['pendente', 'conta_criada', 'comprada', 'entregue'];
const PREMIUM_LICENSE_TRANSITIONS = {
  pendente: ['conta_criada'],
  conta_criada: ['comprada'],
  comprada: ['entregue'],
  entregue: [],
};

function validateLicenseTransition({ from, to, paymentStatus, productSource, orderStatus } = {}) {
  if (!PREMIUM_LICENSE_STATUSES.includes(to)) {
    return 'Status da licença inválido (pendente, conta_criada, comprada ou entregue).';
  }
  if (!productSource) {
    return 'Este pedido não é de modelo premium: não há licença para registrar.';
  }
  if (orderStatus === 'cancelado') {
    return 'Pedido cancelado: a licença não pode avançar.';
  }
  if (paymentStatus !== 'pago') {
    return 'A licença só avança com o pagamento confirmado. Este pedido ainda não está pago.';
  }
  const current = PREMIUM_LICENSE_STATUSES.includes(from) ? from : 'pendente';
  if (current === to) return null;
  if (!(PREMIUM_LICENSE_TRANSITIONS[current] || []).includes(to)) {
    return `Transição de licença inválida: de "${current}" para "${to}". Siga a ordem pendente → conta_criada → comprada → entregue, sem pular nem voltar etapa.`;
  }
  return null;
}

// G4: avaliação 1–5, uma única vez, só em pedido entregue.
function validateSupplierRating({ status, rating, alreadyRated } = {}) {
  if (status !== 'entregue') {
    return 'Você poderá avaliar quando o pedido for entregue.';
  }
  if (alreadyRated) {
    return 'Este pedido já foi avaliado. Obrigado pela avaliação!';
  }
  const value = Number(rating);
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    return 'Avaliação inválida. Escolha de 1 a 5 estrelas.';
  }
  return null;
}

// M1: troca de modelo só antes da compra da licença (pendente/conta_criada)
// e em pedido premium não cancelado; a diferença de preço é declarada.
function validateModelChange({ productSource, licenseStatus, orderStatus, paymentStatus } = {}) {
  if (!productSource) return 'A troca de modelo vale só para pedidos de modelo premium.';
  if (orderStatus === 'cancelado') return 'Pedido cancelado não pode trocar de modelo.';
  if (['comprada', 'entregue'].includes(licenseStatus)) {
    return 'A licença deste modelo já foi comprada na sua conta: a troca não é mais possível. Fale com o suporte.';
  }
  return null;
}

function normalizeStoreAddress(address) {
  const source = address && typeof address === 'object' ? address : {};
  const cepDigits = String(source.cep || '').replace(/\D/g, '');
  const normalized = {
    cep: cepDigits.length === 8 ? `${cepDigits.slice(0, 5)}-${cepDigits.slice(5)}` : String(source.cep || '').trim().slice(0, 20),
    street: String(source.street || '').trim().slice(0, 200),
    number: String(source.number || '').trim().slice(0, 30),
    complement: String(source.complement || '').trim().slice(0, 120),
    neighborhood: String(source.neighborhood || '').trim().slice(0, 120),
    city: String(source.city || '').trim().slice(0, 120),
    state: String(source.state || '').trim().toUpperCase().slice(0, 2),
  };
  const missing = [];
  if (cepDigits.length !== 8) missing.push('CEP válido (8 dígitos)');
  if (!normalized.street) missing.push('rua');
  if (!normalized.number) missing.push('número');
  if (!normalized.city) missing.push('cidade');
  if (!/^[A-Z]{2}$/.test(normalized.state)) missing.push('UF (2 letras)');
  return { ok: missing.length === 0, address: normalized, missing };
}

function validateStoreProductFields(fields) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(fields.slug || ''))) return 'Slug inválido. Use letras minúsculas, números e hífens.';
  if (!String(fields.name || '').trim()) return 'Informe o nome do produto.';
  if (!STORE_PRODUCT_CATEGORIES.includes(fields.category)) return 'Categoria inválida. Use grafica, personalizados ou modelos.';
  if (!STORE_PRODUCT_KINDS.includes(fields.kind)) return 'Tipo inválido. Use produto ou servico.';
  if (!Number.isInteger(fields.salePriceCents) || fields.salePriceCents <= 0) return 'Preço de venda inválido. Informe um valor maior que zero.';
  if (!Number.isInteger(fields.costCents) || fields.costCents < 0) return 'Custo inválido. Informe um valor maior ou igual a zero.';
  if (!Number.isInteger(fields.deliveryDays) || fields.deliveryDays < 0) return 'Prazo de entrega inválido.';
  if (!Number.isInteger(fields.sortOrder)) return 'Ordem de exibição inválida.';
  // Campos da loja V2 (validados quando presentes; o Admin sempre os envia).
  if (fields.pricingMode !== undefined && !['fixed', 'per_unit', 'per_m2', 'matrix'].includes(fields.pricingMode)) return 'Modo de preço inválido. Use fixed, per_unit, per_m2 ou matrix.';
  if (fields.productionDays !== undefined && (!Number.isInteger(fields.productionDays) || fields.productionDays < 0)) return 'Prazo de produção inválido.';
  if (fields.costPending !== undefined && typeof fields.costPending !== 'boolean') return 'Indicador de custo pendente inválido.';
  if (fields.saleRounding !== undefined && !['none', '90'].includes(fields.saleRounding)) return 'Arredondamento de preço inválido. Use none ou 90.';
  if (fields.pricingMode === 'matrix') {
    let matrix = fields.costMatrix ?? fields.cost_matrix;
    if (typeof matrix === 'string') { try { matrix = JSON.parse(matrix); } catch { matrix = null; } }
    if (!matrix || Object.keys(matrix).length === 0) return 'Modo matriz exige a tabela de custos (variação × quantidade).';
    for (const [dimKey, row] of Object.entries(matrix)) {
      if (!row || typeof row !== 'object' || Object.keys(row).length === 0) return `Matriz de custos inválida na variação "${dimKey}".`;
      for (const [qtyKey, value] of Object.entries(row)) {
        if (!Number.isInteger(Number(value)) || Number(value) <= 0) return `Custo inválido na matriz (${dimKey} × ${qtyKey}). Informe centavos inteiros maiores que zero.`;
      }
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\+[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(String(fields.matrixGroupKey || ''))) return 'Informe o grupo dimensão da matriz (ex.: papel, tamanho ou tamanho+papel).';
  }
  if (fields.marginPercent !== undefined && (typeof fields.marginPercent !== 'number' || !Number.isFinite(fields.marginPercent) || fields.marginPercent < 0 || fields.marginPercent > 10000)) return 'Margem inválida. Informe um percentual maior ou igual a zero.';
  if (fields.minMarginPercent !== undefined && (typeof fields.minMarginPercent !== 'number' || !Number.isFinite(fields.minMarginPercent) || fields.minMarginPercent < 0 || fields.minMarginPercent > 10000)) return 'Margem mínima inválida. Informe um percentual maior ou igual a zero.';
  if (fields.baseQuantity !== undefined && (!Number.isInteger(fields.baseQuantity) || fields.baseQuantity < 1)) return 'Quantidade base inválida. Informe um inteiro maior ou igual a 1.';
  if (fields.supplierFeePercent !== undefined && (typeof fields.supplierFeePercent !== 'number' || !Number.isFinite(fields.supplierFeePercent) || fields.supplierFeePercent < 0 || fields.supplierFeePercent > 99)) return 'Taxa do fornecedor inválida. Informe um percentual entre 0 e 99.';
  if (fields.supplierFeeFixedCents !== undefined && (!Number.isInteger(fields.supplierFeeFixedCents) || fields.supplierFeeFixedCents < 0)) return 'Taxa fixa do fornecedor inválida. Informe centavos inteiros maiores ou iguais a zero.';
  if (fields.mpFeePercent !== undefined && (typeof fields.mpFeePercent !== 'number' || !Number.isFinite(fields.mpFeePercent) || fields.mpFeePercent < 0 || fields.mpFeePercent >= 90)) return 'Taxa do Mercado Pago inválida. Informe um percentual entre 0 e 90.';
  if (fields.taxReservePercent !== undefined && (typeof fields.taxReservePercent !== 'number' || !Number.isFinite(fields.taxReservePercent) || fields.taxReservePercent < 0 || fields.taxReservePercent >= 90)) return 'Reserva de imposto inválida. Informe um percentual entre 0 e 90.';
  if (fields.mpFeePercent !== undefined && fields.taxReservePercent !== undefined && fields.mpFeePercent + fields.taxReservePercent >= 90) return 'Taxa MP + reserva de imposto não podem somar 90% ou mais.';
  if (fields.fxMarketRate !== undefined && (typeof fields.fxMarketRate !== 'number' || !Number.isFinite(fields.fxMarketRate) || fields.fxMarketRate <= 0)) return 'Câmbio de mercado inválido. Informe um valor maior que zero.';
  if (fields.marginPercent !== undefined && fields.minMarginPercent !== undefined && fields.marginPercent < fields.minMarginPercent) {
    return 'Margin Guard: a margem deve ser maior ou igual à margem mínima.';
  }
  if (fields.minMarginPercent !== undefined && fields.costCents > 0) {
    // Com taxa de fornecedor sobre o lucro (Uma Penca: 18% + R$ 1/peça), o
    // piso é calculado sobre o lucro líquido de 1 peça.
    const feePercent = Math.min(99, Math.max(0, Number(fields.supplierFeePercent) || 0));
    const feeFixed = Math.max(0, Number(fields.supplierFeeFixedCents) || 0);
    const plainFloor = Math.ceil(fields.costCents * (1 + fields.minMarginPercent / 100));
    const feeFloor = feePercent > 0 || feeFixed > 0
      ? Math.ceil(fields.costCents + (fields.costCents * (fields.minMarginPercent / 100) + feeFixed) / (1 - feePercent / 100))
      : plainFloor;
    if (fields.salePriceCents < Math.max(plainFloor, feeFloor)) {
      return feePercent > 0 || feeFixed > 0
        ? 'Margin Guard: preço não cobre custo + taxa do fornecedor + margem mínima líquida. Aumente o preço de venda ou reduza o custo/margem mínima.'
        : 'Margin Guard: preço abaixo do custo + margem mínima. Aumente o preço de venda ou reduza o custo/margem mínima.';
    }
  }
  return null;
}

// Serialização pública nunca expõe custo/margem nem o fornecedor: na vitrine
// só aparecem os produtos catalogados (decisão do Antonio, 20/12/2026). O
// nome do fornecedor e a fonte do modelo são identificação interna do Admin.
// Para a vitrine, o servidor traduz o fornecedor em flags neutras de prazo e
// garantia (entrega conforme o CEP / troca por defeito), sem nomeá-lo.
function serializeStoreProduct(row, { includeCost = false } = {}) {
  const supplierName = String(row.supplier || '').trim().toLowerCase();
  const product = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    description: row.description || '',
    salePriceCents: Number(row.sale_price_cents),
    photoUrl: row.photo_url || '',
    deliveryDays: Number(row.delivery_days || 0),
    productionDays: Number(row.production_days || 0),
    deliveryByCep: supplierName === 'uma penca',
    defectExchangeDays: supplierName === 'uma penca' ? 30 : null,
    isPremiumModel: Boolean(row.source),
    kind: row.kind,
    recurring: Boolean(row.recurring),
    badge: row.badge || null,
    sortOrder: Number(row.sort_order || 0),
    pricingMode: row.pricing_mode || 'fixed',
    baseQuantity: Number(row.base_quantity || 1),
    segment: row.segment || null,
    installFeeCents: Number(row.install_fee_cents ?? 19900),
    installFeePercent: row.install_fee_percent === null || row.install_fee_percent === undefined ? 0 : Number(row.install_fee_percent),
  };
  if (row.source) product.premiumPrices = computePremiumPrices(row);
  if (includeCost) {
    product.supplier = row.supplier || '';
    product.source = row.source || null;
    product.costCents = Number(row.cost_cents || 0);
    product.costUsdCents = Number(row.cost_usd_cents || 0);
    product.usdBrlRate = row.usd_brl_rate === null || row.usd_brl_rate === undefined ? 6.05 : Number(row.usd_brl_rate);
    product.fxMarketRate = row.fx_market_rate === null || row.fx_market_rate === undefined ? 5.68 : Number(row.fx_market_rate);
    product.fxUpdatedAt = row.fx_updated_at || null;
    product.fxStale = Boolean(product.source) && (
      !product.fxUpdatedAt
      || (Date.now() - new Date(product.fxUpdatedAt).getTime() > 7 * 86400000)
      || product.fxMarketRate > product.usdBrlRate
    );
    product.mpFeePercent = row.mp_fee_percent === null || row.mp_fee_percent === undefined ? 4.99 : Number(row.mp_fee_percent);
    product.taxReservePercent = row.tax_reserve_percent === null || row.tax_reserve_percent === undefined ? 0 : Number(row.tax_reserve_percent);
    product.sourceProductRef = row.source_product_ref || null;
    product.sourceUrl = row.source_url || null;
    product.sourceImageUrl = row.source_image_url || null;
    product.marginCents = marginCents(product.salePriceCents, product.costCents);
    product.marginPercent = Number(row.margin_percent ?? 40);
    product.minMarginPercent = Number(row.min_margin_percent ?? 25);
    product.costPending = Boolean(row.cost_pending);
    product.supplierFeePercent = row.supplier_fee_percent === null || row.supplier_fee_percent === undefined ? 0 : Number(row.supplier_fee_percent);
    product.supplierFeeFixedCents = Number(row.supplier_fee_fixed_cents || 0);
    product.supplierFeeCents = Math.round((product.salePriceCents - product.costCents) * (product.supplierFeePercent / 100)) + product.supplierFeeFixedCents;
    product.netProfitCents = product.salePriceCents - product.costCents - product.supplierFeeCents;
    product.saleRounding = row.sale_rounding === '90' ? '90' : 'none';
    product.costMatrix = (() => {
      const raw = row.cost_matrix;
      if (!raw) return null;
      if (typeof raw === 'string') { try { return JSON.parse(raw); } catch { return null; } }
      return typeof raw === 'object' ? raw : null;
    })();
    product.matrixGroupKey = row.matrix_group_key || null;
    product.active = Boolean(row.active);
    product.createdAt = row.created_at || null;
    product.updatedAt = row.updated_at || null;
  }
  return product;
}

// Link do pedido no fornecedor (rastreabilidade interna do Admin):
// cada pedido guarda a URL direta do pedido no painel do fornecedor.
// Sem link colado, o atalho é a área de pedidos do fornecedor (mapa abaixo,
// espelhado na coluna suppliers.orders_area_url — migração 0051).
const SUPPLIER_ORDERS_AREA_URLS = {
  atualcard: 'https://www.atualcard.com.br/',
  umapenca: 'https://umapenca.com/painel/home',
  templatemonster: 'https://account.templatemonster.com/#/downloads',
};

function supplierKeyFromValue(value) {
  const normalized = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!normalized) return '';
  if (normalized.includes('atualcard')) return 'atualcard';
  if (normalized.includes('umapenca')) return 'umapenca';
  if (normalized.includes('templatemonster')) return 'templatemonster';
  if (normalized.includes('brasilarte')) return 'brasilarte';
  return normalized;
}

function supplierOrdersAreaUrl(supplierValue, storedUrl) {
  const stored = validateSupplierOrderUrl(storedUrl);
  if (stored.ok && stored.url) return stored.url;
  return SUPPLIER_ORDERS_AREA_URLS[supplierKeyFromValue(supplierValue)] || null;
}

// Valida o link do pedido no fornecedor: só https, até 1000 caracteres.
// undefined = campo não enviado (manter o atual); vazio = limpar o link.
function validateSupplierOrderUrl(value) {
  if (value === undefined) return { ok: true, url: undefined };
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: true, url: null };
  if (raw.length > 1000) return { ok: false, error: 'O link do pedido no fornecedor é longo demais (máximo de 1000 caracteres).' };
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'O link do pedido no fornecedor não é uma URL válida. Cole o endereço completo da página do pedido.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'O link do pedido no fornecedor precisa começar com https://.' };
  }
  return { ok: true, url: parsed.toString() };
}

// Linha do tempo interna do pedido (Admin): pedido Nextia → pagamento →
// compra no fornecedor (nº + link + data) → produção → envio → entrega.
// Nunca vai para o cliente: serializeSupplierOrder só a inclui no Admin.
function buildSupplierOrderTimeline(row) {
  const entries = [];
  const push = (entry) => {
    if (entry && entry.at) entries.push(entry);
  };
  push({ key: 'pedido', label: 'Pedido Nextia criado', at: row.created_at || null });
  push({ key: 'pagamento', label: 'Pagamento confirmado', at: row.paid_at || null });
  const areaUrl = supplierOrdersAreaUrl(row.product_source || row.supplier, row.orders_area_url);
  const directUrl = row.supplier_order_url || null;
  if (row.purchase_at || row.purchase_status === 'comprado' || row.purchase_status === 'entregue' || directUrl) {
    push({
      key: 'compra',
      label: 'Compra no fornecedor',
      at: row.purchase_at || row.license_purchased_at || null,
      ref: row.purchase_ref || row.license_order_ref || row.supplier_reference || null,
      url: directUrl || areaUrl,
      urlIsShortcut: !directUrl && Boolean(areaUrl),
    });
  }
  const history = Array.isArray(row.status_history) ? row.status_history : [];
  const labels = {
    recebido: 'Pedido recebido (pago)',
    repassado: 'Repassado ao fornecedor',
    producao: 'Em produção',
    enviado: 'Enviado',
    entregue: 'Entregue',
    cancelado: 'Cancelado',
  };
  for (const entry of history) {
    if (!entry || !labels[entry.status]) continue;
    push({
      key: entry.status,
      label: labels[entry.status],
      at: entry.at || entry.createdAt || null,
      trackingCode: entry.status === 'enviado' ? row.tracking_code || null : null,
    });
  }
  return entries.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

// Pedidos V1: sale_price_cents/cost_cents são snapshots unitários e o total é
// unitário × quantidade. Pedidos V2 (com quote): sale_price_cents/cost_cents
// já são os totais configurados e o total vem de quote.saleCents.
function serializeSupplierOrder(row, { admin = false } = {}) {
  const quantity = Number(row.quantity || 1);
  const salePriceCents = Number(row.sale_price_cents || 0);
  let quote = null;
  if (row.quote && typeof row.quote === 'object') quote = row.quote;
  else if (typeof row.quote === 'string') { try { quote = JSON.parse(row.quote); } catch { quote = null; } }
  const hasQuote = Boolean(quote && Number.isFinite(Number(quote.saleCents)));
  const order = {
    id: row.id,
    publicCode: row.public_code,
    productSlug: row.product_slug || null,
    productName: row.product_name_snapshot,
    photoUrl: row.photo_url || '',
    salePriceCents,
    quantity,
    totalCents: hasQuote ? Number(quote.saleCents) : storeOrderTotalCents(salePriceCents, quantity),
    selections: row.selections && typeof row.selections === 'object' ? row.selections : {},
    summary: hasQuote && Array.isArray(quote.summary) ? quote.summary : [],
    breakdown: hasQuote && Array.isArray(quote.breakdown) ? quote.breakdown : [],
    artMode: row.art_mode || null,
    artFilename: row.art_filename || null,
    artHasFile: Boolean(row.art_filename),
    artBriefing: row.art_briefing && typeof row.art_briefing === 'object'
      ? row.art_briefing
      : (typeof row.art_briefing === 'string' ? (() => { try { return JSON.parse(row.art_briefing); } catch { return null; } })() : null),
    areaM2: row.area_m2 === null || row.area_m2 === undefined ? null : Number(row.area_m2),
    status: row.status,
    paymentStatus: row.payment_status,
    licenseStatus: row.license_status || null,
    isPremiumModel: Boolean(row.product_source || row.license_status),
    purchaseMode: row.purchase_mode || null,
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    ratingComment: row.rating_comment || null,
    ratedAt: row.rated_at || null,
    refundStatus: row.refund_status || null,
    refundedAt: row.refunded_at || null,
    checkoutUrl: row.checkout_url || null,
    modelChange: row.model_change_status ? {
      status: row.model_change_status,
      productId: row.model_change_product_id || null,
      productName: row.model_change_product_name || null,
      note: row.model_change_note || null,
      priceDiffCents: row.model_change_price_diff_cents === null || row.model_change_price_diff_cents === undefined
        ? null : Number(row.model_change_price_diff_cents),
      requestedAt: row.model_change_requested_at || null,
      resolvedAt: row.model_change_resolved_at || null,
    } : null,
    purchaseStatus: row.purchase_status || null,
    trackingCode: row.tracking_code || null,
    deliveryDays: Number(row.delivery_days || 0),
    customerName: row.customer_name || '',
    deliveryAddress: row.delivery_address || {},
    notes: row.notes || null,
    statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    paidAt: row.paid_at || null,
  };
  if (admin) {
    order.costCents = hasQuote ? Number(quote.costCents || 0) : Number(row.cost_cents || 0);
    order.marginCents = hasQuote
      ? Number(quote.saleCents) - order.costCents
      : marginCents(salePriceCents, order.costCents) * quantity;
    order.supplier = row.supplier || '';
    order.supplierReference = row.supplier_reference || null;
    order.commercialOrderId = row.commercial_order_id;
    order.userId = row.user_id;
    order.customerProfileName = row.customer_profile_name || null;
    order.customerEmail = row.customer_email || null;
    order.licenseOrderRef = row.license_order_ref || null;
    order.licensePurchasedAt = row.license_purchased_at || null;
    order.licenseNote = row.license_note || null;
    order.tmConsent = Boolean(row.tm_consent);
    order.tmConsentAt = row.tm_consent_at || null;
    order.tmAccountEmail = row.tm_account_email || null;
    order.tmAccountStatus = row.tm_account_status || null;
    order.tmAccountCreatedAt = row.tm_account_created_at || null;
    order.licenseType = row.license_type || 'Personal';
    order.licenseCostUsdCents = row.license_cost_usd_cents === null || row.license_cost_usd_cents === undefined ? null : Number(row.license_cost_usd_cents);
    order.licenseCostBrlCents = row.license_cost_brl_cents === null || row.license_cost_brl_cents === undefined ? null : Number(row.license_cost_brl_cents);
    order.licenseProjectName = row.license_project_name || null;
    order.purchaseRef = row.purchase_ref || null;
    order.purchaseAt = row.purchase_at || null;
    order.purchaseNote = row.purchase_note || null;
    order.supplierOrderUrl = row.supplier_order_url || null;
    // Link direto do produto/modelo no fornecedor (migração 0052): botão
    // "Abrir produto/modelo no fornecedor" no Admin. Só no Admin — o
    // cliente final nunca vê link nem nome do fornecedor.
    order.productSourceUrl = row.product_source_url || null;
    order.supplierOrdersAreaUrl = supplierOrdersAreaUrl(row.product_source || row.supplier, row.orders_area_url);
    order.supplierOrderLink = order.supplierOrderUrl || order.supplierOrdersAreaUrl;
    order.supplierOrderLinkIsShortcut = !order.supplierOrderUrl && Boolean(order.supplierOrdersAreaUrl);
    order.ratingHidden = Boolean(row.rating_hidden);
    order.refundProviderId = row.refund_provider_id || null;
    order.refundRequestedAt = row.refund_requested_at || null;
    order.cancelledAt = row.cancelled_at || null;
    order.cancelReason = row.cancel_reason || null;
    order.licenseHistory = Array.isArray(row.license_history) ? row.license_history : [];
    order.timeline = buildSupplierOrderTimeline(row);
  }
  return order;
}
// === fim dos helpers puros da loja ===

// === helpers puros da loja v2 ===
// Motor de preço configurável, arte, add-ons de cliente, segmentos, modelos
// por segmento e relatórios. Sem dependência de banco: testados em
// test-loja-v2.mjs por extração entre estes marcadores.
const STORE_PRICING_MODES = ['fixed', 'per_unit', 'per_m2', 'matrix'];
const STORE_SALE_ROUNDINGS = ['none', '90'];
const STORE_OPTION_INPUT_TYPES = ['select', 'quantity', 'quantity_select', 'dimensions', 'art', 'toggle'];
const STORE_OPTION_COST_SCOPES = ['unit', 'total'];
const STORE_ART_MIME_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'application/pdf'];
const STORE_ART_MAX_BASE64_CHARS = 6700000; // ~5 MB de arquivo em base64
const STORE_EVENT_TYPES = ['visita', 'agendamento', 'pedido', 'contato', 'whatsapp_click'];
const SITE_TEMPLATE_CARD_LAYOUTS = ['grade', 'lista', 'destaque', 'mosaico'];
const SITE_TEMPLATE_ICON_SETS = ['classico', 'moderno', 'minimalista', 'premium'];
const SITE_TEMPLATE_HERO_STYLES = ['foto', 'gradiente', 'dividido', 'centralizado'];
const SITE_TEMPLATE_PALETTE_KEYS = ['primary', 'secondary', 'accent', 'background', 'surface', 'text'];
const STORE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STORE_HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function storeV2Number(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}
function storeV2GroupKey(group) { return group?.key || group?.groupKey || group?.group_key || ''; }
function storeV2GroupLabel(group) { return group?.label || storeV2GroupKey(group); }
function storeV2GroupType(group) { return group?.inputType || group?.input_type || 'select'; }
function storeV2GroupMin(group) { const v = group?.minValue ?? group?.min_value; return v === null || v === undefined ? null : Number(v); }
function storeV2GroupMax(group) { const v = group?.maxValue ?? group?.max_value; return v === null || v === undefined ? null : Number(v); }
function storeV2OptionKey(option) { return option?.key || option?.optionKey || option?.option_key || ''; }
function storeV2OptionDelta(option) { return Math.round(storeV2Number(option?.costDeltaCents ?? option?.cost_delta_cents, 0)); }
function storeV2OptionScope(option) { return (option?.costScope || option?.cost_scope) === 'total' ? 'total' : 'unit'; }
function storeV2OptionQuantityValue(option) { const v = option?.quantityValue ?? option?.quantity_value; return v === null || v === undefined ? null : Number(v); }
function storeV2OptionIsDefault(option) { return Boolean(option?.isDefault ?? option?.is_default); }
function storeV2OptionActive(option) { return option?.active !== false; }
function storeV2FormatMeasure(value) {
  const num = Math.round(storeV2Number(value) * 100) / 100;
  return String(num).replace('.', ',');
}

function saleDeltaCents(costDeltaCents, marginPercent) {
  return Math.round(storeV2Number(costDeltaCents) * (1 + storeV2Number(marginPercent) / 100));
}

// Margem específica da opção (sobrescreve a do produto quando presente).
function storeV2OptionMargin(option) {
  const v = option?.marginPercent ?? option?.margin_percent;
  if (v === null || v === undefined || v === '') return null;
  const num = Number(v);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

// Arredonda a venda para cima até o próximo valor terminado em ,90
// (ex.: 7215 -> 7290; 7290 -> 7290; 7295 -> 7390). Só aumenta o preço,
// portanto nunca fura o Margin Guard aplicado antes.
function roundSaleTo90(saleCents) {
  const cents = Math.round(storeV2Number(saleCents));
  const rest = ((cents % 100) + 100) % 100;
  if (rest === 90) return cents;
  return rest < 90 ? cents - rest + 90 : cents - rest + 190;
}

// Matriz de custo (modo 'matrix'): { <chave da opção dimensão>: { <chave da
// opção quantidade>: custoCentavos } }. Aceita objeto ou JSON (linha do banco).
function storeV2CostMatrix(source) {
  const raw = source?.costMatrix ?? source?.cost_matrix;
  if (!raw) return null;
  if (typeof raw === 'string') { try { return JSON.parse(raw); } catch { return null; } }
  return typeof raw === 'object' ? raw : null;
}

function storeV2MatrixCostCents(matrix, dimKey, qtyKey) {
  const row = matrix && typeof matrix === 'object' ? matrix[dimKey] : null;
  const value = row && typeof row === 'object' ? row[qtyKey] : null;
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

// Motor de preço da loja V2. product aceita camelCase ou snake_case (linha do
// banco). groups: [{key,label,inputType,required,minValue,maxValue,options}].
// selections: {groupKey: optionKey}. opts: {quantity, widthM, heightM}.
// Retorna {ok, errors, costCents, saleCents, marginPercent, units, quantity,
// areaM2, breakdown, summary}. O breakdown de venda soma exatamente saleCents
// (a linha base absorve o arredondamento).
function computeStoreQuote(product, groups, selections, opts = {}) {
  const errors = [];
  const source = product && typeof product === 'object' ? product : {};
  const baseCostCents = Math.round(storeV2Number(source.costCents ?? source.cost_cents, 0));
  const catalogSaleCents = Math.round(storeV2Number(source.salePriceCents ?? source.sale_price_cents, 0));
  const pricingMode = STORE_PRICING_MODES.includes(source.pricingMode || source.pricing_mode) ? (source.pricingMode || source.pricing_mode) : 'fixed';
  const marginPercent = storeV2Number(source.marginPercent ?? source.margin_percent, 40);
  const minMarginPercent = storeV2Number(source.minMarginPercent ?? source.min_margin_percent, 25);
  // Taxa do fornecedor sobre o lucro (ex.: Uma Penca cobra 18% do lucro +
  // R$ 1,00/peça). O Margin Guard passa a valer sobre o lucro LÍQUIDO:
  // líquido = venda − custo − taxa%×(venda − custo) − taxaFixa×peças
  //         ≥ custo × margem mínima.
  const supplierFeePercent = Math.min(99, Math.max(0, storeV2Number(source.supplierFeePercent ?? source.supplier_fee_percent, 0)));
  const supplierFeeFixedCents = Math.max(0, Math.round(storeV2Number(source.supplierFeeFixedCents ?? source.supplier_fee_fixed_cents, 0)));
  const supplierFeeFloorCents = (cost, pieces) => {
    const plainFloor = Math.ceil(cost * (1 + minMarginPercent / 100));
    if (supplierFeePercent <= 0 && supplierFeeFixedCents <= 0) return plainFloor;
    const keep = 1 - supplierFeePercent / 100;
    const feeFloor = Math.ceil(cost + (cost * (minMarginPercent / 100) + supplierFeeFixedCents * Math.max(1, pieces)) / keep);
    return Math.max(plainFloor, feeFloor);
  };
  const supplierFeeFor = (sale, cost, pieces) => Math.round((sale - cost) * (supplierFeePercent / 100)) + supplierFeeFixedCents * Math.max(1, pieces);
  const baseQuantity = Math.max(1, Math.round(storeV2Number(source.baseQuantity ?? source.base_quantity, 1)) || 1);
  const saleRounding = STORE_SALE_ROUNDINGS.includes(source.saleRounding || source.sale_rounding) ? (source.saleRounding || source.sale_rounding) : 'none';
  const costMatrix = pricingMode === 'matrix' ? storeV2CostMatrix(source) : null;
  const matrixGroupKey = String(source.matrixGroupKey || source.matrix_group_key || '').trim();
  // Dimensão da matriz pode ser composta (ex.: 'tamanho+papel'): a chave da
  // linha é a junção das opções escolhidas com '|' (ex.: 'mini|kraft-240-1x0').
  const matrixDimKeys = matrixGroupKey.split('+').map((key) => key.trim()).filter(Boolean);
  const productName = String(source.name || 'Produto');
  const groupList = (Array.isArray(groups) ? groups : [])
    .filter((group) => group && group.active !== false)
    .slice()
    .sort((a, b) => storeV2Number(a.sortOrder ?? a.sort_order) - storeV2Number(b.sortOrder ?? b.sort_order));
  const chosen = selections && typeof selections === 'object' ? selections : {};
  const options = opts && typeof opts === 'object' ? opts : {};

  const emptyResult = (extra = {}) => ({
    ok: errors.length === 0,
    errors,
    costCents: 0,
    saleCents: 0,
    supplierFeeCents: 0,
    netProfitCents: 0,
    marginPercent,
    units: 0,
    quantity: 0,
    areaM2: null,
    breakdown: [],
    summary: [],
    unavailable: false,
    ...extra,
  });

  // Produto sem grupos configuráveis: preço de catálogo × quantidade.
  if (groupList.length === 0) {
    const quantity = options.quantity === undefined || options.quantity === null ? 1 : Number(options.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      errors.push('Quantidade inválida. Informe um número inteiro a partir de 1.');
      return emptyResult();
    }
    const costCents = baseCostCents * quantity;
    // Margin Guard também sem grupos: nunca abaixo do piso (com taxa do
    // fornecedor, o piso garante o lucro líquido mínimo).
    const saleCents = Math.max(catalogSaleCents * quantity, supplierFeeFloorCents(costCents, quantity), 100);
    const supplierFeeCents = supplierFeeFor(saleCents, costCents, quantity);
    return {
      ok: true,
      errors: [],
      costCents,
      saleCents,
      supplierFeeCents,
      netProfitCents: saleCents - costCents - supplierFeeCents,
      marginPercent: costCents > 0 ? Math.round(((saleCents - costCents) / costCents) * 10000) / 100 : marginPercent,
      units: quantity,
      quantity,
      areaM2: null,
      breakdown: [{ label: productName, amountCents: saleCents }],
      summary: [],
    };
  }

  let quantity = null;
  let areaM2 = null;
  let unitDeltasCents = 0;
  let totalDeltasCents = 0;
  let quantityOptionKey = null;
  let matrixDimOptionKey = null;
  const matrixDimSelections = {};
  let marginOverride = null;
  const appliedOptions = []; // {group, option, appliedDeltaCents, scope}
  const summary = [];

  const resolveSelectOption = (group) => {
    const groupKey = storeV2GroupKey(group);
    const groupLabel = storeV2GroupLabel(group);
    const activeOptions = (Array.isArray(group.options) ? group.options : []).filter(storeV2OptionActive);
    let selectedKey = chosen[groupKey];
    if (typeof selectedKey === 'boolean') {
      selectedKey = selectedKey
        ? (activeOptions.find((o) => storeV2OptionKey(o) === 'sim') ? 'sim' : storeV2OptionKey(activeOptions.find(storeV2OptionIsDefault) || activeOptions[0] || {}))
        : (activeOptions.find((o) => storeV2OptionKey(o) === 'nao') ? 'nao' : null);
    }
    if (selectedKey === undefined || selectedKey === null || selectedKey === '') {
      const fallback = activeOptions.find(storeV2OptionIsDefault);
      if (fallback) return fallback;
      if (group.required !== false) errors.push(`Selecione uma opção em "${groupLabel}".`);
      return null;
    }
    const option = activeOptions.find((candidate) => storeV2OptionKey(candidate) === String(selectedKey));
    if (!option) {
      errors.push(`Opção inválida em "${groupLabel}". Atualize a página e tente de novo.`);
      return null;
    }
    return option;
  };

  for (const group of groupList) {
    const groupKey = storeV2GroupKey(group);
    const groupLabel = storeV2GroupLabel(group);
    const inputType = storeV2GroupType(group);
    const minValue = storeV2GroupMin(group);
    const maxValue = storeV2GroupMax(group);

    if (inputType === 'quantity') {
      const raw = options.quantity === undefined || options.quantity === null ? chosen[groupKey] : options.quantity;
      if (raw === undefined || raw === null || raw === '') {
        if (group.required !== false) errors.push(`Informe a quantidade em "${groupLabel}".`);
        quantity = quantity ?? Math.max(1, Math.round(minValue || 1));
      } else {
        const parsed = Number(raw);
        const min = minValue === null ? 1 : Math.round(minValue);
        const max = maxValue === null ? 10000 : Math.round(maxValue);
        if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
          errors.push(`Quantidade inválida em "${groupLabel}". Informe um número inteiro entre ${min} e ${max}.`);
        } else {
          quantity = parsed;
        }
      }
      if (quantity !== null) summary.push({ groupKey, groupLabel, optionKey: null, label: `${quantity} un.` });
      continue;
    }

    if (inputType === 'dimensions') {
      const widthM = Number(options.widthM ?? chosen.widthM);
      const heightM = Number(options.heightM ?? chosen.heightM);
      const maxSide = maxValue === null ? 10 : maxValue;
      const minSide = minValue === null ? 0 : minValue;
      if (!Number.isFinite(widthM) || !Number.isFinite(heightM) || widthM <= 0 || heightM <= 0) {
        errors.push('Informe a largura e a altura maiores que zero (em metros).');
      } else if (widthM > maxSide || heightM > maxSide) {
        errors.push(`Medida inválida: cada lado pode ter no máximo ${storeV2FormatMeasure(maxSide)} m.`);
      } else if (minSide > 0 && (widthM < minSide || heightM < minSide)) {
        errors.push(`Medida inválida: cada lado deve ter pelo menos ${storeV2FormatMeasure(minSide)} m.`);
      } else {
        areaM2 = Math.round(widthM * heightM * 100) / 100;
        if (areaM2 < 0.5) {
          errors.push('A área mínima é de 0,50 m². Aumente a largura ou a altura.');
          areaM2 = null;
        } else {
          summary.push({
            groupKey, groupLabel, optionKey: null,
            label: `${storeV2FormatMeasure(widthM)} × ${storeV2FormatMeasure(heightM)} m (${storeV2FormatMeasure(areaM2)} m²)`,
          });
        }
      }
      continue;
    }

    // select, quantity_select, art, toggle
    const option = resolveSelectOption(group);
    if (!option) continue;
    const optionKey = storeV2OptionKey(option);
    summary.push({ groupKey, groupLabel, optionKey, label: String(option.label || optionKey) });
    if (inputType === 'quantity_select') {
      const quantityValue = storeV2OptionQuantityValue(option);
      if (!Number.isInteger(quantityValue) || quantityValue < 1) {
        errors.push(`Quantidade inválida em "${groupLabel}".`);
        continue;
      }
      quantity = quantityValue;
      quantityOptionKey = optionKey;
    }
    if (pricingMode === 'matrix' && matrixDimKeys.includes(groupKey)) matrixDimSelections[groupKey] = optionKey;
    const optionMargin = storeV2OptionMargin(option);
    if (optionMargin !== null) marginOverride = optionMargin;
    appliedOptions.push({ group, option });
  }

  // Unidades de cobrança conforme o modo de preço.
  let units = null;
  let matrixCostCents = null;
  let matrixUnavailable = false;
  if (pricingMode === 'matrix') {
    // Custo exato da combinação dimensão × quantidade (tabela do fornecedor).
    matrixDimOptionKey = matrixDimKeys.length > 0 && matrixDimKeys.every((key) => matrixDimSelections[key])
      ? matrixDimKeys.map((key) => matrixDimSelections[key]).join('|')
      : null;
    matrixCostCents = storeV2MatrixCostCents(costMatrix, matrixDimOptionKey, quantityOptionKey);
    if (matrixCostCents === null) {
      // Combinação fora da tabela do fornecedor: sem preço, sem total —
      // o cliente é orientado a trocar tamanho/quantidade.
      matrixUnavailable = true;
      if (errors.length === 0) errors.push('Esta combinação não está disponível. Escolha outra quantidade ou variação.');
    } else {
      units = 1;
    }
  } else if (pricingMode === 'per_m2') {
    if (areaM2 === null && errors.length === 0) {
      const widthM = Number(options.widthM);
      const heightM = Number(options.heightM);
      if (!Number.isFinite(widthM) || !Number.isFinite(heightM) || widthM <= 0 || heightM <= 0) {
        errors.push('Informe a largura e a altura maiores que zero (em metros).');
      } else if (widthM > 10 || heightM > 10) {
        errors.push('Medida inválida: cada lado pode ter no máximo 10 m.');
      } else {
        areaM2 = Math.round(widthM * heightM * 100) / 100;
        if (areaM2 < 0.5) { errors.push('A área mínima é de 0,50 m². Aumente a largura ou a altura.'); areaM2 = null; }
      }
    }
    units = areaM2;
    if (quantity === null) quantity = 1;
  } else if (pricingMode === 'per_unit') {
    if (quantity === null) {
      const parsed = options.quantity === undefined || options.quantity === null ? 1 : Number(options.quantity);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10000) errors.push('Quantidade inválida. Informe um número inteiro a partir de 1.');
      else quantity = parsed;
    }
    units = quantity;
  } else {
    // fixed: quantity_select escala por blocos da quantidade base; sem ele,
    // quantity conta itens iguais.
    if (quantity === null) {
      const parsed = options.quantity === undefined || options.quantity === null ? 1 : Number(options.quantity);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10000) errors.push('Quantidade inválida. Informe um número inteiro a partir de 1.');
      else quantity = parsed;
    }
    const hasQuantitySelect = groupList.some((group) => storeV2GroupType(group) === 'quantity_select');
    units = quantity === null ? null : (hasQuantitySelect ? quantity / baseQuantity : quantity);
  }

  if (errors.length > 0 || units === null || !(units > 0)) {
    if (errors.length === 0) errors.push('Configuração inválida. Revise as opções escolhidas.');
    return emptyResult({ quantity: quantity || 0, areaM2, summary, unavailable: matrixUnavailable });
  }

  for (const { group, option } of appliedOptions) {
    // Na matriz, opções de dimensão/quantidade não têm delta: o custo é o
    // da combinação exata. Deltas legados gravados nessas opções (seed
    // antigo) são ignorados — senão o Margin Guard inflaria o preço acima
    // do preço público da combinação (defeito achado no staging 21/12/2026).
    if (pricingMode === 'matrix'
      && (matrixDimKeys.includes(storeV2GroupKey(group)) || storeV2GroupType(group) === 'quantity_select')) continue;
    const delta = storeV2OptionDelta(option);
    if (storeV2OptionScope(option) === 'total') totalDeltasCents += delta;
    else unitDeltasCents += delta;
  }

  // No modo matriz o custo base é o da combinação (dimensão × quantidade);
  // deltas de outros grupos (ex.: arte) somam normalmente.
  const effectiveBaseCostCents = pricingMode === 'matrix' ? matrixCostCents : baseCostCents;
  const costCents = Math.round((effectiveBaseCostCents + unitDeltasCents) * units + totalDeltasCents);
  if (costCents < 0) {
    errors.push('Configuração inválida: o custo calculado ficou negativo. Revise as opções.');
    return emptyResult({ quantity, areaM2, summary });
  }

  const effectiveMarginPercent = marginOverride !== null ? marginOverride : marginPercent;
  const marginFactor = 1 + effectiveMarginPercent / 100;
  // Margin Guard: nunca abaixo do custo + margem mínima, nem abaixo de R$ 1,00.
  // Com taxa de fornecedor sobre o lucro (Uma Penca), o piso sobe para que o
  // lucro LÍQUIDO (após 18% + R$ 1/peça) ainda cubra a margem mínima.
  const pieces = Math.max(1, Math.round(quantity || 1));
  const guardFloorCents = supplierFeeFloorCents(costCents, pieces);

  const breakdown = [];
  let saleCents;
  if (pricingMode === 'matrix') {
    // Matriz (Antonio, 21/12/2026): o preço é o da COMBINAÇÃO exata
    // (dimensão × quantidade) — nunca soma de deltas relativos a um padrão.
    // A parte da matriz usa a margem das opções de dimensão/quantidade
    // (última na ordem dos grupos); deltas de outros grupos (arte etc.)
    // somam com a mesma fórmula pública serializada, para o preço exibido
    // em cada opção ser idêntico ao total do servidor.
    let matrixMarginOverride = null;
    for (const { group, option } of appliedOptions) {
      const groupKey = storeV2GroupKey(group);
      if (!matrixDimKeys.includes(groupKey) && storeV2GroupType(group) !== 'quantity_select') continue;
      const optionMargin = storeV2OptionMargin(option);
      if (optionMargin !== null) matrixMarginOverride = optionMargin;
    }
    const matrixPartCents = matrixSaleCents(
      matrixCostCents,
      matrixMarginOverride !== null ? matrixMarginOverride : marginPercent,
      minMarginPercent,
      saleRounding,
    );
    const additiveLines = [];
    let additiveTotalCents = 0;
    for (const { group, option } of appliedOptions) {
      const groupKey = storeV2GroupKey(group);
      if (matrixDimKeys.includes(groupKey) || storeV2GroupType(group) === 'quantity_select') continue;
      const delta = storeV2OptionDelta(option);
      const appliedDeltaCents = storeV2OptionScope(option) === 'total' ? delta : delta * units;
      const deltaSaleCents = matrixAdditiveSaleCents(appliedDeltaCents, storeV2OptionMargin(option), marginPercent, minMarginPercent);
      additiveTotalCents += deltaSaleCents;
      if (deltaSaleCents !== 0) {
        additiveLines.push({
          label: `${storeV2GroupLabel(group)}: ${String(option.label || storeV2OptionKey(option))}`,
          amountCents: deltaSaleCents,
        });
      }
    }
    saleCents = Math.max(matrixPartCents + additiveTotalCents, guardFloorCents, 100);
    const matrixQtyGroup = groupList.find((g) => storeV2GroupType(g) === 'quantity_select');
    const matrixQtyGroupKey = matrixQtyGroup ? storeV2GroupKey(matrixQtyGroup) : null;
    const comboLabels = summary
      .filter((line) => matrixDimKeys.includes(line.groupKey) || line.groupKey === matrixQtyGroupKey)
      .map((line) => line.label);
    breakdown.push(
      { label: comboLabels.length > 0 ? `${productName} — ${comboLabels.join(' · ')}` : productName, amountCents: saleCents - additiveTotalCents },
      ...additiveLines,
    );
  } else {
    saleCents = Math.ceil(costCents * marginFactor);
    saleCents = Math.max(saleCents, guardFloorCents, 100);
    if (saleRounding === '90') saleCents = Math.max(roundSaleTo90(saleCents), guardFloorCents);
    let baseSaleCents = Math.round(effectiveBaseCostCents * units * marginFactor);
    const optionLines = [];
    for (const { group, option } of appliedOptions) {
      const delta = storeV2OptionDelta(option);
      const appliedDeltaCents = storeV2OptionScope(option) === 'total' ? delta : delta * units;
      const deltaSaleCents = Math.round(appliedDeltaCents * marginFactor);
      if (deltaSaleCents !== 0) {
        optionLines.push({
          label: `${storeV2GroupLabel(group)}: ${String(option.label || storeV2OptionKey(option))}`,
          amountCents: deltaSaleCents,
        });
      }
    }
    const linesTotal = optionLines.reduce((sum, line) => sum + line.amountCents, 0);
    baseSaleCents += saleCents - (baseSaleCents + linesTotal);
    breakdown.push({ label: `${productName} (base)`, amountCents: baseSaleCents }, ...optionLines);
  }
  const supplierFeeCents = supplierFeeFor(saleCents, costCents, pieces);

  return {
    ok: true,
    errors: [],
    costCents,
    saleCents,
    supplierFeeCents,
    netProfitCents: saleCents - costCents - supplierFeeCents,
    marginPercent: costCents > 0 ? Math.round(((saleCents - costCents) / costCents) * 10000) / 100 : marginPercent,
    units: Math.round(units * 100) / 100,
    quantity,
    areaM2,
    breakdown,
    summary,
    unavailable: false,
  };
}

// Valida a arte escolhida para um grupo 'art' (Antonio, 21/12/2026):
// - 'upload' (Enviar minha arte pronta): arquivo obrigatório e válido.
// - 'criar-com-minha-logo' (Criar a arte para mim): a equipe monta a arte;
//   a logo é OPCIONAL — vale enviar a logo OU informar nome do negócio,
//   cores e texto (briefing). Arquivo enviado é validado e gravado.
// - 'logo-do-site' (Usar a logo do meu site Nextia): só para cliente com
//   site Nextia e logo cadastrada (siteLogoEligible calculado no pedido).
// art: {mode, fileName, mime, dataBase64, businessName, colors, textInfo}.
function validateArtSelection(art, artGroup, { siteLogoEligible = true } = {}) {
  if (!artGroup) return { ok: true, error: null };
  const source = art && typeof art === 'object' ? art : {};
  const activeOptions = (Array.isArray(artGroup.options) ? artGroup.options : []).filter(storeV2OptionActive);
  const mode = normalizeArtMode(source.mode) || storeV2OptionKey(activeOptions.find(storeV2OptionIsDefault) || {});
  if (!mode) return { ok: false, error: 'Escolha como quer enviar a arte da personalização.' };
  if (activeOptions.length > 0 && !activeOptions.some((option) => storeV2OptionKey(option) === mode)) {
    return { ok: false, error: 'Opção de arte inválida. Atualize a página e tente de novo.' };
  }
  const validateFile = () => {
    const fileName = String(source.fileName || '').trim();
    const mime = String(source.mime || '').trim().toLowerCase();
    let dataBase64 = String(source.dataBase64 || '');
    if (dataBase64.startsWith('data:')) dataBase64 = dataBase64.slice(dataBase64.indexOf(',') + 1);
    dataBase64 = dataBase64.replace(/\s+/g, '');
    if (!fileName) return 'Envie o arquivo da sua arte (PNG, JPG, SVG ou PDF).';
    if (!STORE_ART_MIME_TYPES.includes(mime)) return 'Formato de arte não aceito. Envie PNG, JPG, SVG ou PDF.';
    if (!dataBase64) return 'Envie o arquivo da sua arte (PNG, JPG, SVG ou PDF).';
    if (dataBase64.length > STORE_ART_MAX_BASE64_CHARS) return 'A arte é muito grande. Envie um arquivo de até 5 MB.';
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64)) return 'Arquivo de arte inválido. Tente enviar novamente.';
    return null;
  };
  if (mode === 'upload') {
    const error = validateFile();
    return error ? { ok: false, error } : { ok: true, error: null };
  }
  if (mode === 'logo-do-site') {
    if (!siteLogoEligible) {
      return { ok: false, error: 'A opção "Usar a logo do meu site Nextia" é só para quem já tem site Nextia com logo cadastrada. Envie sua arte pronta ou peça para criarmos a arte para você.' };
    }
    return { ok: true, error: null };
  }
  if (mode === 'criar-com-minha-logo') {
    const hasFile = Boolean(String(source.fileName || '').trim() || String(source.dataBase64 || '').trim());
    if (hasFile) {
      const error = validateFile();
      return error ? { ok: false, error } : { ok: true, error: null };
    }
    const briefing = sanitizeArtBriefing(source);
    if (!briefing || (!briefing.businessName && !briefing.textInfo)) {
      return { ok: false, error: 'Para criarmos a arte para você, informe o nome do negócio e o texto que deve aparecer — ou envie a sua logo.' };
    }
    return { ok: true, error: null };
  }
  return { ok: true, error: null };
}

// Valor do período do contrato = base do plano + add-ons mensais ativos
// (no anual, os add-ons multiplicam por 12).
function recomputeContractMonthlyCents({ planPeriodAmountCents, billingCycle, activeMonthlyAddonsCents } = {}) {
  const base = Math.max(0, Math.round(storeV2Number(planPeriodAmountCents, 0)));
  const addons = Math.max(0, Math.round(storeV2Number(activeMonthlyAddonsCents, 0)));
  return base + addons * (billingCycle === 'annual' ? 12 : 1);
}

// Margin Guard de add-on: preço nunca abaixo do custo + 25%.
// Preço Nextia de um Modelo Premium: custo na fonte (US$) convertido pela
// taxa editável + margem, com Margin Guard (nunca abaixo do custo + margem
// mínima). Retorna custo em R$, preço de venda e margem efetiva.
// Fórmula permanente em dólar (Antonio, 20/12/2026): preço = custo Personal
// USD × câmbio efetivo × (1 + margem) ÷ (1 − taxa MP − reserva de imposto),
// arredondado ,90 para cima. Margin Guard: nunca abaixo do custo + margem
// mínima já líquida da taxa. O preço é recalculado do custo em dólar a cada
// edição de câmbio/margem/taxa no Admin — nunca vende abaixo do custo.
function computeLicenseSaleCents({ costUsdCents, usdBrlRate, marginPercent, minMarginPercent = 25, mpFeePercent = 4.99, taxReservePercent = 0, saleRounding = '90' } = {}) {
  const usd = Math.max(0, Math.round(Number(costUsdCents) || 0));
  const rate = Number(usdBrlRate) > 0 ? Number(usdBrlRate) : 6.05;
  const margin = Math.max(0, Number(marginPercent) || 0);
  const minMargin = Math.max(0, Number(minMarginPercent) || 0);
  const feePercent = Math.min(90, Math.max(0, (Number(mpFeePercent) || 0) + (Number(taxReservePercent) || 0)));
  const feeFactor = 1 - feePercent / 100;
  const costBrlCents = Math.round(usd * rate);
  const effectiveMargin = Math.max(margin, minMargin);
  const guardFloorCents = Math.ceil(costBrlCents * (1 + minMargin / 100) / feeFactor);
  let saleCents = Math.max(100, Math.ceil(costBrlCents * (1 + effectiveMargin / 100) / feeFactor), guardFloorCents);
  if (saleRounding === '90') saleCents = Math.max(roundSaleTo90(saleCents), guardFloorCents, 100);
  const feeCents = Math.round(saleCents * feePercent / 100);
  return {
    costBrlCents, saleCents, marginPercent: effectiveMargin, guardApplied: margin < minMargin,
    feePercent, feeCents, netProfitCents: saleCents - feeCents - costBrlCents, guardFloorCents,
  };
}

// Consentimento do modelo premium: a licença Personal é comprada na conta
// TemplateMonster do próprio cliente, então o pedido exige o consentimento
// de criação da conta com o e-mail dele (a senha é definida pelo cliente no
// link de ativação; a Nextia nunca a guarda).
function validatePremiumConsent(product = {}, body = {}) {
  if (!product.source) return null;
  if (body.tmConsent !== true) {
    return 'Para comprar um modelo premium, autorize a criação da sua conta na TemplateMonster com o seu e-mail: é nela que a licença do modelo fica em seu nome. Você define a sua senha pelo link de ativação.';
  }
  const email = String(body.tmAccountEmail || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Informe um e-mail válido para a sua conta TemplateMonster.';
  }
  return null;
}

// Modelo Premium em duas formas de compra (Antonio, 20/12/2026): a licença
// Personal é comprada na conta TemplateMonster do próprio cliente nos dois
// modos. "com-instalacao" = licença + taxa de instalação (tempo do Antonio,
// fixa ou percentual); "so-modelo" = só a licença na conta do cliente, que
// baixa o modelo e instala onde quiser. Margin Guard nos dois modos.
function computePremiumPrices(product = {}) {
  const license = computeLicenseSaleCents({
    costUsdCents: product.costUsdCents ?? product.cost_usd_cents,
    usdBrlRate: product.usdBrlRate ?? product.usd_brl_rate,
    marginPercent: product.marginPercent ?? product.margin_percent,
    minMarginPercent: product.minMarginPercent ?? product.min_margin_percent,
    mpFeePercent: product.mpFeePercent ?? product.mp_fee_percent ?? 4.99,
    taxReservePercent: product.taxReservePercent ?? product.tax_reserve_percent ?? 0,
    saleRounding: product.saleRounding ?? product.sale_rounding ?? '90',
  });
  const feePercent = Number(product.installFeePercent ?? product.install_fee_percent ?? 0) || 0;
  const feeFixed = Math.max(0, Math.round(Number(product.installFeeCents ?? product.install_fee_cents ?? 19900) || 0));
  const installFeeCents = feePercent > 0 ? Math.ceil(license.saleCents * feePercent / 100) : feeFixed;
  return {
    licenseSaleCents: license.saleCents,
    costBrlCents: license.costBrlCents,
    installFeeCents,
    withInstallCents: license.saleCents + installFeeCents,
    marginPercent: license.marginPercent,
    feeCents: license.feeCents,
    netProfitCents: license.netProfitCents,
    guardApplied: license.guardApplied,
  };
}

// M4: modo de compra premium inválido é erro (400), nunca vira
// "com-instalacao" cobrando instalação sem o cliente pedir. Sem modo
// informado vale o padrão histórico (com-instalacao).
const PREMIUM_PURCHASE_MODES = ['so-modelo', 'com-instalacao'];
function validatePremiumPurchaseMode(mode) {
  if (mode === undefined || mode === null || mode === '') return null;
  return PREMIUM_PURCHASE_MODES.includes(mode)
    ? null
    : 'Forma de compra inválida. Use "so-modelo" (só a licença na sua conta) ou "com-instalacao" (modelo + instalação Nextia).';
}

function computePremiumQuote(product = {}, purchaseMode = 'com-instalacao') {
  const modeError = validatePremiumPurchaseMode(purchaseMode);
  if (modeError) {
    return {
      ok: false, errors: [modeError], saleCents: 0, costCents: 0, marginPercent: 0,
      units: 1, quantity: 1, areaM2: null, purchaseMode: null, breakdown: [], summary: [],
      prices: computePremiumPrices(product),
    };
  }
  const prices = computePremiumPrices(product);
  const mode = purchaseMode === 'so-modelo' ? 'so-modelo' : 'com-instalacao';
  const breakdown = [{ label: 'Modelo premium — licença Personal na sua conta TemplateMonster', amountCents: prices.licenseSaleCents }];
  if (mode === 'com-instalacao') {
    breakdown.push({ label: 'Instalação e configuração Nextia', amountCents: prices.installFeeCents });
  }
  const saleCents = breakdown.reduce((sum, line) => sum + line.amountCents, 0);
  return {
    ok: true, errors: [], saleCents, costCents: prices.costBrlCents,
    marginPercent: prices.marginPercent, units: 1, quantity: 1, areaM2: null,
    purchaseMode: mode,
    breakdown,
    summary: [{ groupKey: 'modo-compra', groupLabel: 'Forma de compra', optionKey: mode, label: mode === 'com-instalacao' ? 'Modelo + instalação Nextia' : 'Só o modelo — na sua conta TemplateMonster' }],
    prices,
  };
}

function slugifySubdomain(value = '') {
  const slug = String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return slug || 'meu-site';
}

const DOMAIN_TLD_PRICES_CENTS = { 'com.br': 5990, com: 7990, 'net.br': 5990, net: 7990, org: 7990, loja: 8990, site: 6990 };

function validateDomainName(value = '') {
  const domain = String(value).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) {
    return { ok: false, error: 'Informe um domínio válido, como seunegocio.com.br.' };
  }
  const tld = domain.endsWith('.com.br') ? 'com.br' : domain.endsWith('.net.br') ? 'net.br' : domain.split('.').pop();
  const priceCents = DOMAIN_TLD_PRICES_CENTS[tld];
  if (!priceCents) return { ok: false, error: 'Esta extensão ainda não está disponível na Nextia. Use .com.br, .com, .net.br, .net, .org, .loja ou .site.' };
  return { ok: true, domain, tld, priceCents };
}

// Disponibilidade pública via RDAP (WHOIS moderno), sem chave e sem
// registrador automático: o Antonio registra manualmente em nome do cliente.
// .br consulta o RDAP oficial do Registro.br; as demais extensões usam o
// rdap.org, que redireciona para o RDAP do registro responsável.
function domainRdapUrl(domain = '') {
  const clean = String(domain).trim().toLowerCase();
  if (clean.endsWith('.br')) return `https://rdap.registro.br/domain/${clean}`;
  return `https://rdap.org/domain/${clean}`;
}

// RDAP: 404 = domínio não encontrado no registro (disponível);
// 200 = registro existe (registrado); qualquer outro resultado (erro,
// limite, timeout) = não foi possível verificar.
function interpretRdapResponse(httpStatus) {
  if (Number(httpStatus) === 404) return 'disponivel';
  if (Number(httpStatus) === 200) return 'registrado';
  return 'indefinido';
}

function resolveDomainAvailability({ whoisStatus, takenInternally } = {}) {
  if (takenInternally) return 'registrado';
  return ['disponivel', 'registrado'].includes(whoisStatus) ? whoisStatus : 'indefinido';
}

// Preço de referência do domínio: configuração do Admin (domain_settings)
// tem prioridade; sem configuração, vale a tabela padrão do código.
function resolveDomainPriceCents(settings, tld) {
  const configured = settings && settings.pricesCents ? Number(settings.pricesCents[tld]) : NaN;
  if (Number.isInteger(configured) && configured > 0) return configured;
  return DOMAIN_TLD_PRICES_CENTS[tld] || null;
}

function domainAvailabilityNote(availability, etaBusinessDays = 3) {
  const eta = Math.max(0, Math.round(Number(etaBusinessDays) || 0));
  if (availability === 'registrado') {
    return 'Este domínio já está registrado. Tente outra variação do nome (ex.: acrescente sua cidade ou o ramo do negócio).';
  }
  if (availability === 'indefinido') {
    return `Não foi possível confirmar a disponibilidade agora. Você pode solicitar mesmo assim: a equipe Nextia confere manualmente antes de registrar e, se estiver indisponível, devolvemos o valor ou registramos uma alternativa com você. Registro feito pela equipe Nextia em seu nome, em até ${eta} dia(s) útil(eis) após o pagamento.`;
  }
  return `Disponível na consulta pública (WHOIS/RDAP). O registro é feito pela equipe Nextia em seu nome, em até ${eta} dia(s) útil(eis) após o pagamento; se alguém registrar antes, devolvemos o valor ou registramos uma alternativa com você.`;
}

function validateAddonMargin(amountCents, costCents) {
  const amount = Number(amountCents);
  const cost = Number(costCents);
  if (!Number.isInteger(amount) || amount <= 0) return 'Preço do add-on inválido. Informe um valor maior que zero.';
  if (!Number.isInteger(cost) || cost < 0) return 'Custo do add-on inválido. Informe um valor maior ou igual a zero.';
  if (cost > 0 && amount < Math.ceil(cost * 1.25)) {
    return 'Margin Guard: o preço do add-on está abaixo do custo + margem mínima de 25%. Aumente o preço ou reduza o custo.';
  }
  return null;
}

// Base do plano (sem add-ons) a partir do período já somado com add-ons.
function computePlanPeriodBaseCents({ periodAmountCents, periodMonths, monthlyItems } = {}) {
  const months = periodMonths === 12 ? 12 : 1;
  const monthlyAddonsCents = (Array.isArray(monthlyItems) ? monthlyItems : [])
    .filter((item) => item && item.billingCycle === 'monthly' && !String(item.code || '').startsWith('plan-'))
    .reduce((sum, item) => sum + Math.round(storeV2Number(item.amountCents, 0)), 0);
  const baseCents = Math.max(0, Math.round(storeV2Number(periodAmountCents, 0)) - monthlyAddonsCents * months);
  return { baseCents, monthlyAddonsCents, periodMonths: months };
}

// Itens de add-on de uma seleção comercial (exclui plano, ativação e domínio).
function extractSelectionAddons(selection) {
  const items = [...(Array.isArray(selection?.monthlyItems) ? selection.monthlyItems : []),
    ...(Array.isArray(selection?.oneTimeItems) ? selection.oneTimeItems : [])];
  return items.filter((item) => {
    const code = String(item?.code || '');
    return code && !code.startsWith('plan-') && !code.startsWith('activation-') && !code.startsWith('domain');
  }).map((item) => ({
    code: String(item.code),
    name: String(item.name || item.code),
    amountCents: Math.round(storeV2Number(item.amountCents, 0)),
    billingCycle: item.billingCycle === 'monthly' ? 'monthly' : 'one_time',
  }));
}

function sanitizeStoreSelections(input) {
  const result = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
  for (const [key, value] of Object.entries(input)) {
    const cleanKey = String(key || '').trim().slice(0, 60);
    if (!cleanKey) continue;
    if (typeof value === 'string') result[cleanKey] = value.trim().slice(0, 100);
    else if (typeof value === 'number' || typeof value === 'boolean') result[cleanKey] = value;
  }
  return result;
}

function quoteSummaryShort(summary, maxLength = 120) {
  const labels = (Array.isArray(summary) ? summary : []).map((item) => String(item?.label || '').trim()).filter(Boolean);
  const joined = labels.join(' · ');
  return joined.length > maxLength ? `${joined.slice(0, maxLength - 1)}…` : joined;
}

// Venda de uma combinação da matriz (custo exato da combinação + margem).
function matrixSaleCents(costCents, marginPercent, minMarginPercent, saleRounding) {
  let sale = Math.ceil(costCents * (1 + storeV2Number(marginPercent) / 100));
  sale = Math.max(sale, Math.ceil(costCents * (1 + storeV2Number(minMarginPercent, 25) / 100)), 100);
  if (saleRounding === '90') sale = Math.max(roundSaleTo90(sale), Math.ceil(costCents * (1 + storeV2Number(minMarginPercent, 25) / 100)));
  return sale;
}

// Delta de venda de opção FORA da matriz em produto de matriz (ex.: criar
// arte). Usa a maior margem entre a da opção/produto e a mínima, com teto —
// a mesma fórmula no motor e na serialização pública, para o preço exibido
// na opção somar exatamente ao total do servidor.
function matrixAdditiveSaleCents(deltaCostCents, optionMargin, productMargin, minMarginPercent) {
  const margin = Math.max(optionMargin ?? storeV2Number(productMargin, 40), storeV2Number(minMarginPercent, 25));
  return Math.ceil(storeV2Number(deltaCostCents) * (1 + margin / 100));
}

// Preços públicos de TODAS as combinações da matriz (só venda, nunca custo):
// { prices: { 'dim|qtd': centavos }, dimGroupKeys, quantityGroupKey }.
// Combinação ausente = indisponível. O configurador exibe o preço final da
// combinação resultante em cada opção (Antonio, 21/12/2026) — sem deltas.
function buildMatrixSalePrices(groups, marginPercent, pricing = {}) {
  if (!pricing || pricing.pricingMode !== 'matrix') return null;
  const costMatrix = storeV2CostMatrix(pricing);
  if (!costMatrix) return null;
  const dimKeys = String(pricing.matrixGroupKey || '').split('+').map((key) => key.trim()).filter(Boolean);
  const saleRounding = pricing.saleRounding === '90' ? '90' : 'none';
  const minMarginPercent = storeV2Number(pricing.minMarginPercent, 25);
  const groupList = (Array.isArray(groups) ? groups : [])
    .filter((group) => group && group.active !== false)
    .slice()
    .sort((a, b) => storeV2Number(a.sortOrder ?? a.sort_order) - storeV2Number(b.sortOrder ?? b.sort_order));
  const dimGroups = dimKeys.map((key) => groupList.find((g) => storeV2GroupKey(g) === key)).filter(Boolean);
  const qtyGroup = groupList.find((g) => storeV2GroupType(g) === 'quantity_select');
  if (dimKeys.length === 0 || dimGroups.length !== dimKeys.length || !qtyGroup) return null;
  let dimCombos = [[]];
  for (const dimGroup of dimGroups) {
    const options = (Array.isArray(dimGroup.options) ? dimGroup.options : []).filter(storeV2OptionActive);
    const next = [];
    for (const combo of dimCombos) {
      for (const option of options) next.push([...combo, { group: dimGroup, option }]);
    }
    dimCombos = next;
  }
  const prices = {};
  for (const combo of dimCombos) {
    const dimKey = combo.map(({ option }) => storeV2OptionKey(option)).join('|');
    for (const qtyOption of (Array.isArray(qtyGroup.options) ? qtyGroup.options : []).filter(storeV2OptionActive)) {
      const qtyKey = storeV2OptionKey(qtyOption);
      const cost = storeV2MatrixCostCents(costMatrix, dimKey, qtyKey);
      if (cost === null) continue;
      // Mesma regra do motor: última margem (ordem dos grupos) entre as
      // opções de dimensão/quantidade da combinação.
      const comboByGroup = new Map(combo.map(({ group, option }) => [storeV2GroupKey(group), option]));
      comboByGroup.set(storeV2GroupKey(qtyGroup), qtyOption);
      let margin = null;
      for (const group of groupList) {
        const option = comboByGroup.get(storeV2GroupKey(group));
        if (!option) continue;
        const optionMargin = storeV2OptionMargin(option);
        if (optionMargin !== null) margin = optionMargin;
      }
      prices[`${dimKey}|${qtyKey}`] = matrixSaleCents(cost, margin ?? marginPercent, minMarginPercent, saleRounding);
    }
  }
  return { prices, dimGroupKeys: dimKeys, quantityGroupKey: storeV2GroupKey(qtyGroup) };
}

// Modos de arte canônicos (chaves do banco). Rascunhos antigos do cliente
// usavam 'site-logo'/'create-with-logo' — normaliza para as chaves reais.
const STORE_ART_MODE_ALIASES = { 'site-logo': 'logo-do-site', 'create-with-logo': 'criar-com-minha-logo' };
function normalizeArtMode(mode) {
  const key = String(mode || '').trim().slice(0, 100);
  return STORE_ART_MODE_ALIASES[key] || key;
}

// Briefing da arte criada pela equipe (modo 'criar-com-minha-logo'): nome do
// negócio, cores e texto — a logo é opcional nesse fluxo (Antonio,
// 21/12/2026). Retorna null quando nada foi informado.
function sanitizeArtBriefing(art) {
  const source = art && typeof art === 'object' ? art : {};
  const briefing = {
    businessName: storeV2CleanText(source.businessName, 120),
    colors: storeV2CleanText(source.colors, 120),
    textInfo: storeV2CleanText(source.textInfo, 500),
  };
  return (briefing.businessName || briefing.colors || briefing.textInfo) ? briefing : null;
}

// O resumo exibido ao cliente precisa ser idêntico às seleções gravadas no
// pedido (Antonio, 21/12/2026): cada linha do resumo com optionKey deve
// bater com a seleção do mesmo grupo.
function summaryMatchesSelections(summary, selections) {
  const chosen = selections && typeof selections === 'object' ? selections : {};
  return (Array.isArray(summary) ? summary : []).every((line) => {
    if (!line || line.optionKey === null || line.optionKey === undefined) return true;
    return String(chosen[line.groupKey] ?? '') === String(line.optionKey);
  });
}

// Seleções gravadas no pedido: derivadas do resumo da cotação do servidor
// (defaults já resolvidos), nunca do corpo cru do cliente — resumo, itens
// do pedido e preço nascem da mesma fonte.
function buildStoredSelections(quote, { widthM, heightM } = {}) {
  const stored = {};
  for (const line of (Array.isArray(quote?.summary) ? quote.summary : [])) {
    if (line && line.optionKey !== null && line.optionKey !== undefined) stored[line.groupKey] = String(line.optionKey);
  }
  if (quote?.purchaseMode) stored.modoCompra = quote.purchaseMode;
  stored.quantity = quote?.quantity || 1;
  if (widthM !== undefined && widthM !== null && Number.isFinite(Number(widthM))) stored.widthM = Number(widthM);
  if (heightM !== undefined && heightM !== null && Number.isFinite(Number(heightM))) stored.heightM = Number(heightM);
  return stored;
}

// Grupos/opções para a API. Público: só delta de VENDA (nunca custo).
// Admin (includeCost): custo, ativo, ordem e ids para edição.
// pricing: {pricingMode, costMatrix, matrixGroupKey, saleRounding,
// minMarginPercent} — no modo matriz, dimensão/quantidade NÃO têm delta:
// o preço de cada combinação vai em matrixPrices (buildMatrixSalePrices) e
// o configurador exibe o preço final da combinação (Antonio, 21/12/2026).
// Opções fora da matriz (arte etc.) mantêm delta pela fórmula aditiva do
// motor, para somarem exatamente ao total do servidor.
function serializeOptionGroups(groups, marginPercent, { includeCost = false, pricing = null } = {}) {
  const pricingMode = pricing?.pricingMode || 'fixed';
  const costMatrix = pricingMode === 'matrix' ? storeV2CostMatrix(pricing) : null;
  const matrixGroupKey = String(pricing?.matrixGroupKey || '');
  const minMarginPercent = storeV2Number(pricing?.minMarginPercent, 25);
  // Dimensão pode ser composta ('tamanho+papel'): a chave da linha junta as
  // opções com '|' na ordem declarada em matrixGroupKey.
  const matrixDimKeys = matrixGroupKey.split('+').map((key) => key.trim()).filter(Boolean);
  const matrixOptionSaleDelta = (group, option) => {
    if (!costMatrix) return null;
    const groupKey = storeV2GroupKey(group);
    const isDim = matrixDimKeys.includes(groupKey);
    const isQty = storeV2GroupType(group) === 'quantity_select';
    if (isDim || isQty) return 0;
    return matrixAdditiveSaleCents(storeV2OptionDelta(option), storeV2OptionMargin(option), marginPercent, minMarginPercent);
  };
  return (Array.isArray(groups) ? groups : [])
    .slice()
    .sort((a, b) => storeV2Number(a.sortOrder ?? a.sort_order) - storeV2Number(b.sortOrder ?? b.sort_order))
    .map((group) => {
      const serialized = {
        key: storeV2GroupKey(group),
        label: storeV2GroupLabel(group),
        inputType: storeV2GroupType(group),
        required: group.required !== false,
        minValue: storeV2GroupMin(group),
        maxValue: storeV2GroupMax(group),
        options: (Array.isArray(group.options) ? group.options : [])
          .slice()
          .sort((a, b) => storeV2Number(a.sortOrder ?? a.sort_order) - storeV2Number(b.sortOrder ?? b.sort_order))
          .filter((option) => includeCost || storeV2OptionActive(option))
          .map((option) => {
            const matrixDelta = matrixOptionSaleDelta(group, option);
            const serializedOption = {
              key: storeV2OptionKey(option),
              label: String(option.label || storeV2OptionKey(option)),
              saleDeltaCents: matrixDelta !== null
                ? matrixDelta
                : saleDeltaCents(storeV2OptionDelta(option), storeV2OptionMargin(option) ?? marginPercent),
              costScope: storeV2OptionScope(option),
              quantityValue: storeV2OptionQuantityValue(option),
              isDefault: storeV2OptionIsDefault(option),
            };
            if (includeCost) {
              serializedOption.id = option.id || null;
              serializedOption.costDeltaCents = storeV2OptionDelta(option);
              serializedOption.marginPercent = storeV2OptionMargin(option);
              serializedOption.active = storeV2OptionActive(option);
              serializedOption.sortOrder = Math.round(storeV2Number(option.sortOrder ?? option.sort_order, 0));
            }
            return serializedOption;
          }),
      };
      if (includeCost) {
        serialized.id = group.id || null;
        serialized.active = group.active !== false;
        serialized.sortOrder = Math.round(storeV2Number(group.sortOrder ?? group.sort_order, 0));
      }
      return serialized;
    })
    .filter((group) => includeCost || group.options.length > 0 || ['quantity', 'dimensions'].includes(group.inputType));
}

function validateOptionGroupFields(fields) {
  if (!STORE_SLUG_PATTERN.test(String(fields.groupKey || ''))) return 'Chave do grupo inválida. Use letras minúsculas, números e hífens.';
  if (!String(fields.label || '').trim()) return 'Informe o rótulo do grupo de opções.';
  if (!STORE_OPTION_INPUT_TYPES.includes(fields.inputType)) return 'Tipo de campo inválido. Use select, quantity, quantity_select, dimensions, art ou toggle.';
  if (!Number.isInteger(fields.sortOrder)) return 'Ordem de exibição inválida.';
  for (const [value, name] of [[fields.minValue, 'mínimo'], [fields.maxValue, 'máximo']]) {
    if (value !== null && value !== undefined && (!Number.isFinite(Number(value)) || Number(value) < 0)) return `Valor ${name} inválido.`;
  }
  if (fields.minValue !== null && fields.minValue !== undefined && fields.maxValue !== null && fields.maxValue !== undefined
    && Number(fields.minValue) > Number(fields.maxValue)) return 'O valor mínimo não pode ser maior que o máximo.';
  return null;
}

function validateOptionFields(fields, groupInputType) {
  if (!STORE_SLUG_PATTERN.test(String(fields.optionKey || '')) && !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(String(fields.optionKey || ''))) return 'Chave da opção inválida. Use letras, números e hífens.';
  if (!String(fields.label || '').trim()) return 'Informe o rótulo da opção.';
  if (!Number.isInteger(fields.costDeltaCents)) return 'Delta de custo inválido. Informe um valor inteiro em centavos (pode ser negativo).';
  if (!STORE_OPTION_COST_SCOPES.includes(fields.costScope)) return 'Escopo de custo inválido. Use unit ou total.';
  if (fields.quantityValue !== null && fields.quantityValue !== undefined
    && (!Number.isInteger(fields.quantityValue) || fields.quantityValue < 1)) return 'Quantidade da opção inválida. Informe um inteiro a partir de 1.';
  if (groupInputType === 'quantity_select' && (fields.quantityValue === null || fields.quantityValue === undefined)) {
    return 'Opções de quantidade precisam informar a quantidade (quantityValue).';
  }
  if (fields.marginPercent !== null && fields.marginPercent !== undefined
    && (!Number.isFinite(Number(fields.marginPercent)) || Number(fields.marginPercent) < 0 || Number(fields.marginPercent) > 10000)) {
    return 'Margem da opção inválida. Informe um percentual maior ou igual a zero, ou deixe vazio para usar a do produto.';
  }
  if (!Number.isInteger(fields.sortOrder)) return 'Ordem de exibição inválida.';
  return null;
}

function serializeStoreSegment(row, { admin = false } = {}) {
  const segment = {
    id: row.id,
    slug: row.slug,
    label: row.label,
    heroTitle: row.hero_title || '',
    heroSubtitle: row.hero_subtitle || '',
    accentColor: row.accent_color || '#7C3AED',
    iconName: row.icon_name || null,
    demoPath: row.demo_path || null,
    templateSlug: row.template_slug || null,
    offerMonthlyCents: row.offer_monthly_cents === null || row.offer_monthly_cents === undefined ? null : Number(row.offer_monthly_cents),
    offerActivationCents: row.offer_activation_cents === null || row.offer_activation_cents === undefined ? null : Number(row.offer_activation_cents),
    sortOrder: Number(row.sort_order || 0),
    texts: row.texts && typeof row.texts === 'object' ? row.texts : {},
  };
  if (admin) {
    segment.active = Boolean(row.active);
    segment.createdAt = row.created_at || null;
    segment.updatedAt = row.updated_at || null;
  }
  return segment;
}

function validateStoreSegmentFields(fields) {
  if (!STORE_SLUG_PATTERN.test(String(fields.slug || ''))) return 'Slug do segmento inválido. Use letras minúsculas, números e hífens.';
  if (!String(fields.label || '').trim()) return 'Informe o nome do segmento.';
  if (fields.accentColor && !STORE_HEX_COLOR_PATTERN.test(String(fields.accentColor))) return 'Cor de destaque inválida. Use o formato #RRGGBB.';
  if (fields.demoPath && !String(fields.demoPath).startsWith('/')) return 'Caminho da demonstração inválido. Deve começar com /.';
  if (fields.templateSlug && !STORE_SLUG_PATTERN.test(String(fields.templateSlug))) return 'Slug do modelo inválido.';
  for (const [value, name] of [[fields.offerMonthlyCents, 'mensalidade da oferta'], [fields.offerActivationCents, 'ativação da oferta']]) {
    if (value !== null && value !== undefined && (!Number.isInteger(value) || value < 0)) return `Valor inválido para ${name}.`;
  }
  if (!Number.isInteger(fields.sortOrder)) return 'Ordem de exibição inválida.';
  return null;
}

function serializeStoreAddon(row, { includeCost = false } = {}) {
  const addon = {
    code: row.code,
    name: row.name,
    description: row.description || '',
    amountCents: Number(row.amount_cents || 0),
    billingCycle: row.billing_cycle,
    iconName: row.icon_name || null,
    sortOrder: Number(row.sort_order || 0),
  };
  if (includeCost) {
    addon.costCents = Number(row.cost_cents || 0);
    addon.active = Boolean(row.active);
    addon.serviceSlug = row.service_slug || null;
    addon.eligibleSegments = Array.isArray(row.eligible_segments) ? row.eligible_segments : [];
  }
  return addon;
}

function validateStoreAddonFields(fields) {
  if (!STORE_SLUG_PATTERN.test(String(fields.code || ''))) return 'Código do add-on inválido. Use letras minúsculas, números e hífens.';
  if (!String(fields.name || '').trim()) return 'Informe o nome do add-on.';
  if (!['monthly', 'one_time'].includes(fields.billingCycle)) return 'Ciclo de cobrança inválido. Use monthly ou one_time.';
  if (!Number.isInteger(fields.sortOrder)) return 'Ordem de exibição inválida.';
  return validateAddonMargin(fields.amountCents, fields.costCents);
}

function serializeClientAddon(row, { admin = false } = {}) {
  const addon = {
    id: row.id,
    addonCode: row.addon_code,
    addonName: row.addon_name || '',
    billingCycle: row.billing_cycle,
    amountCents: Number(row.amount_cents || 0),
    status: row.status,
    orderId: row.order_id || null,
    contractId: row.contract_id || null,
    startedAt: row.started_at || null,
    pausedAt: row.paused_at || null,
    cancelledAt: row.cancelled_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    subscriptionCheckoutUrl: row.subscription_checkout_url || null,
    authorizedAt: row.authorized_at || null,
    currentPeriodEnd: row.current_period_end || null,
    nextBillingAt: row.next_billing_at || null,
    creditCents: Number(row.credit_cents || 0),
    refundStatus: row.refund_status || null,
    statusLabel: {
      pendente: 'Aguardando pagamento', aguardando_autorizacao: 'Aguardando autorização da mensalidade',
      active: 'Ativo', paused: 'Pausado', suspenso: 'Suspenso por mensalidade', cancelled: 'Cancelado',
    }[row.status] || row.status,
  };
  if (admin) {
    addon.costCents = Number(row.cost_cents || 0);
    addon.userId = row.user_id;
  }
  return addon;
}

// Monta o comparativo de planos: colunas + features com valores por plano.
function buildPlansDetail(columns, featureRows) {
  const safeColumns = (Array.isArray(columns) ? columns : []).map((column) => ({
    id: String(column.id),
    name: String(column.name || column.id),
    monthlyCents: Math.round(storeV2Number(column.monthlyCents, 0)),
    activationCents: Math.round(storeV2Number(column.activationCents, 0)),
    badge: column.badge || null,
  }));
  const byKey = new Map();
  for (const row of Array.isArray(featureRows) ? featureRows : []) {
    const key = String(row.feature_key || row.featureKey || '');
    if (!key) continue;
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        label: String(row.label || key),
        sortOrder: Math.round(storeV2Number(row.sort_order ?? row.sortOrder, 0)),
        values: {},
      });
    }
    const feature = byKey.get(key);
    feature.label = String(row.label || feature.label);
    feature.sortOrder = Math.min(feature.sortOrder, Math.round(storeV2Number(row.sort_order ?? row.sortOrder, feature.sortOrder)));
    feature.values[String(row.plan_id || row.planId)] = {
      included: Boolean(row.included),
      note: row.note || null,
    };
  }
  const features = [...byKey.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key))
    .map((feature) => {
      const values = {};
      for (const column of safeColumns) values[column.id] = feature.values[column.id] || { included: false, note: null };
      return { key: feature.key, label: feature.label, sortOrder: feature.sortOrder, values };
    });
  return { columns: safeColumns, features };
}

function validateTemplatePalette(palette) {
  if (!palette || typeof palette !== 'object' || Array.isArray(palette)) return 'Paleta inválida. Informe as cores do modelo.';
  for (const key of SITE_TEMPLATE_PALETTE_KEYS) {
    if (!STORE_HEX_COLOR_PATTERN.test(String(palette[key] || ''))) return `Paleta inválida: a cor "${key}" deve estar no formato #RRGGBB.`;
  }
  return null;
}

function serializeSiteTemplate(row, { admin = false } = {}) {
  const template = {
    id: row.id,
    slug: row.slug,
    segmentSlug: row.segment_slug,
    name: row.name,
    description: row.description || '',
    palette: row.palette && typeof row.palette === 'object' ? row.palette : {},
    cardLayout: row.card_layout,
    iconSet: row.icon_set,
    heroStyle: row.hero_style,
    coverPhotoUrl: row.cover_photo_url || '',
    sortOrder: Number(row.sort_order || 0),
  };
  if (admin) {
    template.active = Boolean(row.active);
    template.createdAt = row.created_at || null;
    template.updatedAt = row.updated_at || null;
  }
  return template;
}

function validateSiteTemplateFields(fields) {
  if (!STORE_SLUG_PATTERN.test(String(fields.slug || ''))) return 'Slug do modelo inválido. Use letras minúsculas, números e hífens.';
  if (!STORE_SLUG_PATTERN.test(String(fields.segmentSlug || ''))) return 'Segmento do modelo inválido.';
  if (!String(fields.name || '').trim()) return 'Informe o nome do modelo.';
  const paletteError = validateTemplatePalette(fields.palette);
  if (paletteError) return paletteError;
  if (!SITE_TEMPLATE_CARD_LAYOUTS.includes(fields.cardLayout)) return 'Layout de cards inválido. Use grade, lista, destaque ou mosaico.';
  if (!SITE_TEMPLATE_ICON_SETS.includes(fields.iconSet)) return 'Conjunto de ícones inválido. Use classico, moderno, minimalista ou premium.';
  if (!SITE_TEMPLATE_HERO_STYLES.includes(fields.heroStyle)) return 'Estilo de topo inválido. Use foto, gradiente, dividido ou centralizado.';
  if (!Number.isInteger(fields.sortOrder)) return 'Ordem de exibição inválida.';
  return null;
}

function validateTemplateForSegment(template, segmentSlug) {
  if (!template) return 'Modelo não encontrado.';
  if (template.active === false) return 'Este modelo não está disponível no momento.';
  const templateSegment = template.segmentSlug || template.segment_slug;
  if (templateSegment !== segmentSlug) return 'Este modelo pertence a outro segmento. Escolha um modelo do seu segmento ou troque o segmento junto.';
  return null;
}

// Fonte do site do cliente: site ativo vence; senão a demo (preview);
// site não ativo sem preview ainda conta como fonte.
function resolveSiteSource(siteInstance, preview) {
  const lifecycle = siteInstance?.lifecycle_status || siteInstance?.lifecycleStatus || null;
  if (siteInstance && lifecycle === 'active') return 'site';
  if (preview) return 'preview';
  if (siteInstance) return 'site';
  return null;
}

function storeV2CleanText(value, max) {
  return String(value || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Visão do conteúdo no formato do cliente (a partir do conteúdo gravado,
// que pode vir da prévia de aquisição ou do editor da loja).
function normalizeSiteContentView(content, theme) {
  const source = content && typeof content === 'object' ? content : {};
  const services = (Array.isArray(source.services) ? source.services : []).map((item) => ({
    name: storeV2CleanText(item?.name || item?.title, 80),
    price: item?.price === undefined || item?.price === null ? '' : String(item.price).slice(0, 40),
    description: storeV2CleanText(item?.description, 300),
  })).filter((item) => item.name);
  const hours = (Array.isArray(source.hours) ? source.hours : []).map((item) => ({
    day: storeV2CleanText(item?.day, 30),
    open: storeV2CleanText(item?.open, 10),
    close: storeV2CleanText(item?.close, 10),
  })).filter((item) => item.day);
  return {
    headline: storeV2CleanText(source.headline, 140),
    about: storeV2CleanText(source.about || source.aboutText, 1000),
    services,
    hours,
    phone: storeV2CleanText(source.phone, 30),
    whatsapp: String(source.whatsapp || '').replace(/\D/g, '').slice(0, 15),
    address: storeV2CleanText(source.address, 200),
    photos: (Array.isArray(source.photos) ? source.photos : []).map((url) => String(url || '').trim().slice(0, 500)).filter(Boolean).slice(0, 12),
    logoUrl: /^(https?:\/\/|\/)/.test(String(source.logoUrl || '').trim()) ? String(source.logoUrl).trim().slice(0, 500) : '',
    primaryColorOverride: STORE_HEX_COLOR_PATTERN.test(String(source.primaryColorOverride || ''))
      ? source.primaryColorOverride
      : (STORE_HEX_COLOR_PATTERN.test(String(theme?.primaryColor || '')) ? theme.primaryColor : null),
  };
}

// Valida o conteúdo enviado pelo cliente e devolve a versão normalizada.
function validateSiteContent(content) {
  const errors = [];
  const source = content && typeof content === 'object' && !Array.isArray(content) ? content : null;
  if (!source) return { ok: false, errors: ['Conteúdo do site inválido.'], content: null };
  if (source.headline !== undefined && String(source.headline).length > 140) errors.push('O título principal pode ter no máximo 140 caracteres.');
  if (source.about !== undefined && String(source.about).length > 1000) errors.push('O texto "sobre" pode ter no máximo 1.000 caracteres.');
  if (source.services !== undefined) {
    if (!Array.isArray(source.services)) errors.push('A lista de serviços é inválida.');
    else if (source.services.length > 20) errors.push('Informe no máximo 20 serviços.');
    else if (source.services.some((item) => !String(item?.name || item?.title || '').trim())) errors.push('Todo serviço precisa de um nome.');
  }
  if (source.hours !== undefined) {
    if (!Array.isArray(source.hours)) errors.push('Os horários são inválidos.');
    else if (source.hours.length > 7) errors.push('Informe no máximo 7 dias de horário.');
    else if (source.hours.some((item) => !String(item?.day || '').trim())) errors.push('Todo horário precisa do dia da semana.');
  }
  if (source.photos !== undefined) {
    if (!Array.isArray(source.photos)) errors.push('A lista de fotos é inválida.');
    else if (source.photos.length > 12) errors.push('Envie no máximo 12 fotos.');
    else if (source.photos.some((url) => !/^(https?:\/\/|\/)/.test(String(url || '').trim()))) errors.push('As fotos devem ser endereços http(s) ou caminhos do site.');
  }
  if (source.address !== undefined && String(source.address).length > 200) errors.push('O endereço pode ter no máximo 200 caracteres.');
  if (source.primaryColorOverride !== undefined && source.primaryColorOverride !== null && source.primaryColorOverride !== ''
    && !STORE_HEX_COLOR_PATTERN.test(String(source.primaryColorOverride))) errors.push('Cor principal inválida. Use o formato #RRGGBB.');
  if (source.logoUrl !== undefined && source.logoUrl !== null && String(source.logoUrl).trim() !== ''
    && !/^(https?:\/\/|\/)/.test(String(source.logoUrl).trim())) errors.push('A logo deve ser um endereço http(s) ou caminho do site.');
  if (errors.length > 0) return { ok: false, errors, content: null };
  return { ok: true, errors: [], content: normalizeSiteContentView(source, null) };
}

// Mescla o conteúdo do cliente no conteúdo gravado, preservando as chaves
// que a demonstração usa (aboutText, services[].title etc.).
function mergeSiteContent(existing, clientContent) {
  const base = existing && typeof existing === 'object' ? { ...existing } : {};
  const next = clientContent && typeof clientContent === 'object' ? clientContent : {};
  const merged = { ...base };
  if (next.headline) merged.headline = next.headline;
  if (next.about) { merged.about = next.about; merged.aboutText = next.about; }
  if (Array.isArray(next.services)) {
    merged.services = next.services.map((item) => ({
      title: item.name,
      name: item.name,
      price: item.price || '',
      description: item.description || '',
    }));
  }
  if (Array.isArray(next.hours)) merged.hours = next.hours;
  if (next.phone) merged.phone = next.phone;
  if (next.whatsapp) merged.whatsapp = next.whatsapp;
  if (next.address) merged.address = next.address;
  if (Array.isArray(next.photos)) merged.photos = next.photos;
  if (next.logoUrl !== undefined) merged.logoUrl = next.logoUrl;
  if (next.primaryColorOverride) merged.primaryColorOverride = next.primaryColorOverride;
  return merged;
}

// Série diária de relatório sem buracos: preenche os dias sem eventos com 0.
function aggregateReportSeries(dayRows, days, endDateISO) {
  const totalDays = Math.min(366, Math.max(1, Math.round(storeV2Number(days, 30)) || 30));
  const end = endDateISO ? new Date(`${String(endDateISO).slice(0, 10)}T00:00:00.000Z`) : new Date();
  const endUtc = Number.isNaN(end.getTime()) ? new Date() : end;
  const byDate = new Map();
  for (const row of Array.isArray(dayRows) ? dayRows : []) {
    const date = String(row?.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    byDate.set(date, {
      date,
      visitas: Math.round(storeV2Number(row.visitas, 0)),
      agendamentos: Math.round(storeV2Number(row.agendamentos, 0)),
      pedidos: Math.round(storeV2Number(row.pedidos, 0)),
      contatos: Math.round(storeV2Number(row.contatos, 0)),
    });
  }
  const series = [];
  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    const day = new Date(Date.UTC(endUtc.getUTCFullYear(), endUtc.getUTCMonth(), endUtc.getUTCDate() - offset));
    const date = day.toISOString().slice(0, 10);
    series.push(byDate.get(date) || { date, visitas: 0, agendamentos: 0, pedidos: 0, contatos: 0 });
  }
  return series;
}
// ===== Serviços próprios estilo Fiverr — helpers puros =====
// Serviços entregues pela equipe Nextia (custo = tempo do Antonio).
// Fluxo: briefing estruturado → pedido pago → fila de produção
// (briefing recebido → em produção → prévia para aprovação → ajustes →
// entregue) → aprovação da prévia no painel → entrega final → avaliação.
// Recorrentes: ciclo mensal de entregas com assinatura MP (preapproval).
const OWN_SERVICE_CATEGORIES = ['redes-sociais', 'whatsapp', 'design-marca', 'google-avaliacoes', 'sites-vendas', 'ia-automacao', 'gestao-organizacao'];
const OWN_SERVICE_STATUSES = ['aguardando_pagamento', 'briefing_recebido', 'em_producao', 'previa_pronta', 'ajuste_solicitado', 'previa_aprovada', 'entregue', 'cancelado'];
const OWN_SERVICE_CYCLE_STATUSES = ['aguardando_producao', 'em_producao', 'previa_pronta', 'ajuste_solicitado', 'entregue', 'cancelado'];
const OWN_SERVICE_TRANSITIONS = {
  aguardando_pagamento: ['cancelado'],
  briefing_recebido: ['em_producao', 'cancelado'],
  em_producao: ['previa_pronta', 'cancelado'],
  previa_pronta: ['ajuste_solicitado', 'previa_aprovada', 'entregue', 'cancelado'],
  ajuste_solicitado: ['em_producao', 'previa_pronta', 'cancelado'],
  previa_aprovada: ['entregue', 'cancelado'],
  entregue: [],
  cancelado: [],
};
const OWN_SERVICE_CYCLE_TRANSITIONS = {
  aguardando_producao: ['em_producao', 'cancelado'],
  em_producao: ['previa_pronta', 'cancelado'],
  previa_pronta: ['ajuste_solicitado', 'entregue', 'cancelado'],
  ajuste_solicitado: ['em_producao', 'previa_pronta', 'cancelado'],
  entregue: [],
  cancelado: [],
};
const OWN_SERVICE_DELIVERY_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/pdf', 'application/zip', 'video/mp4'];
const OWN_SERVICE_MAX_FILE_B64_CHARS = 11 * 1024 * 1024; // ~8 MB por arquivo
const OWN_SERVICE_MAX_FILES = 12;

// Líquido após a taxa do Mercado Pago (o que sobra para pagar o tempo).
function ownServiceNetCents(priceCents, mpFeePercent) {
  const fee = Math.min(30, Math.max(0, Number(mpFeePercent) || 0));
  return Math.floor((Number(priceCents) || 0) * (100 - fee) / 100);
}

// Margin Guard dos serviços próprios: o líquido (preço − taxa MP) precisa
// cobrir o custo de tempo + a margem mínima, na implantação e na mensalidade.
function ownServiceMarginCheck({ priceCents = 0, monthlyCents = 0, timeCostCents = 0, monthlyTimeCostCents = 0, oneTimePriceCents = 0, oneTimeTimeCostCents = 0, minMarginPercent = 25, mpFeePercent = 4.99 } = {}) {
  const minMargin = Math.max(0, Number(minMarginPercent) || 0);
  const fee = Math.min(30, Math.max(0, Number(mpFeePercent) || 0));
  const keepFactor = (100 - fee) / 100;
  const minPriceFor = (cost) => (cost > 0 ? Math.ceil((cost * (1 + minMargin / 100)) / keepFactor) : 0);
  const netSetupCents = ownServiceNetCents(priceCents, fee);
  const netMonthlyCents = ownServiceNetCents(monthlyCents, fee);
  const netOneTimeCents = ownServiceNetCents(oneTimePriceCents, fee);
  const errors = [];
  if (Number(timeCostCents) > 0 && netSetupCents < Math.ceil(Number(timeCostCents) * (1 + minMargin / 100))) {
    errors.push(`O preço não cobre o custo de tempo com a margem mínima de ${minMargin}%: o líquido após a taxa do Mercado Pago é ${netSetupCents} centavos e o mínimo é ${minPriceFor(Number(timeCostCents))} centavos de preço.`);
  }
  if (Number(monthlyTimeCostCents) > 0 && netMonthlyCents < Math.ceil(Number(monthlyTimeCostCents) * (1 + minMargin / 100))) {
    errors.push(`A mensalidade não cobre o custo de tempo mensal com a margem mínima de ${minMargin}%: o mínimo é ${minPriceFor(Number(monthlyTimeCostCents))} centavos/mês.`);
  }
  if (Number(oneTimePriceCents) > 0 && Number(oneTimeTimeCostCents) > 0 && netOneTimeCents < Math.ceil(Number(oneTimeTimeCostCents) * (1 + minMargin / 100))) {
    errors.push(`A opção avulsa não cobre o custo de tempo com a margem mínima de ${minMargin}%: o mínimo é ${minPriceFor(Number(oneTimeTimeCostCents))} centavos.`);
  }
  return {
    ok: errors.length === 0,
    errors,
    netSetupCents,
    netMonthlyCents,
    netOneTimeCents,
    profitSetupCents: netSetupCents - (Number(timeCostCents) || 0),
    profitMonthlyCents: netMonthlyCents - (Number(monthlyTimeCostCents) || 0),
    profitOneTimeCents: netOneTimeCents - (Number(oneTimeTimeCostCents) || 0),
    minPriceCents: minPriceFor(Number(timeCostCents) || 0),
    minMonthlyCents: minPriceFor(Number(monthlyTimeCostCents) || 0),
    minOneTimeCents: minPriceFor(Number(oneTimeTimeCostCents) || 0),
  };
}

function validateOwnServiceFields(fields) {
  if (!/^[a-z0-9-]{3,80}$/.test(fields.slug || '')) return 'Slug inválido: use letras minúsculas, números e hífens.';
  if (!fields.name || fields.name.length < 3) return 'Informe o nome do serviço.';
  if (!OWN_SERVICE_CATEGORIES.includes(fields.category)) return 'Categoria inválida para serviço próprio.';
  if (!['one_time', 'recurring'].includes(fields.billingType)) return 'Tipo de cobrança inválido (one_time ou recurring).';
  if (!Number.isInteger(fields.priceCents) || fields.priceCents < 0) return 'Preço inválido.';
  if (!Number.isInteger(fields.monthlyCents) || fields.monthlyCents < 0) return 'Mensalidade inválida.';
  if (fields.billingType === 'one_time' && fields.priceCents <= 0) return 'Serviço único precisa de preço maior que zero.';
  if (fields.billingType === 'recurring' && fields.monthlyCents <= 0) return 'Serviço recorrente precisa de mensalidade maior que zero.';
  if (!Number.isInteger(fields.timeCostCents) || fields.timeCostCents < 0) return 'Custo de tempo inválido.';
  if (!Number.isInteger(fields.monthlyTimeCostCents) || fields.monthlyTimeCostCents < 0) return 'Custo de tempo mensal inválido.';
  if (fields.oneTimePriceCents !== undefined && (!Number.isInteger(fields.oneTimePriceCents) || fields.oneTimePriceCents < 0)) return 'Preço avulso inválido.';
  if (fields.oneTimeTimeCostCents !== undefined && (!Number.isInteger(fields.oneTimeTimeCostCents) || fields.oneTimeTimeCostCents < 0)) return 'Custo de tempo avulso inválido.';
  if (Number(fields.oneTimePriceCents || 0) > 0 && fields.billingType !== 'recurring') return 'A opção avulsa só existe em serviço recorrente (mensal × avulso).';
  if (!Number.isInteger(fields.deliveryDays) || fields.deliveryDays < 0 || fields.deliveryDays > 90) return 'Prazo de entrega inválido (0 a 90 dias).';
  if (!Array.isArray(fields.briefingSchema)) return 'Briefing inválido.';
  for (const field of fields.briefingSchema) {
    if (!field || typeof field !== 'object' || !/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(String(field.key || ''))) return 'Briefing com campo sem chave válida.';
    if (!['text', 'textarea', 'select'].includes(field.type)) return 'Briefing com tipo de campo inválido.';
    if (field.type === 'select' && (!Array.isArray(field.options) || field.options.length === 0)) return 'Campo de seleção do briefing precisa de opções.';
  }
  const margin = ownServiceMarginCheck(fields);
  if (!margin.ok) return margin.errors[0];
  return null;
}

// Valida e limpa o briefing enviado pelo cliente contra o schema do serviço.
function sanitizeOwnServiceBriefing(schema, input) {
  const fields = Array.isArray(schema) ? schema : [];
  const source = input && typeof input === 'object' ? input : {};
  const briefing = {};
  const errors = [];
  for (const field of fields) {
    const key = String(field.key || '');
    if (!key) continue;
    const raw = source[key];
    const value = typeof raw === 'string' ? raw.trim().slice(0, field.type === 'textarea' ? 4000 : 500) : '';
    if (field.required && !value) {
      errors.push(`Responda: ${field.label || key}.`);
      continue;
    }
    if (value && field.type === 'select' && Array.isArray(field.options) && !field.options.includes(value)) {
      errors.push(`Escolha uma opção válida em: ${field.label || key}.`);
      continue;
    }
    if (value) briefing[key] = value;
  }
  return { ok: errors.length === 0, briefing, errors };
}

function ownServiceBriefingSummary(service, briefing) {
  const fields = Array.isArray(service?.briefing_schema || service?.briefingSchema) ? (service.briefing_schema || service.briefingSchema) : [];
  const parts = [`Serviço: ${service?.name || 'Serviço Nextia'}`];
  for (const field of fields) {
    const value = briefing?.[field.key];
    if (value) parts.push(`${field.label || field.key}: ${String(value).replace(/\s+/g, ' ').slice(0, 300)}`);
  }
  return parts.join(' · ').slice(0, 2000);
}

function ownServiceOrderTotal(service, purchaseMode = 'padrao') {
  const priceCents = Number(service?.price_cents ?? service?.priceCents ?? 0);
  const monthlyCents = Number(service?.monthly_cents ?? service?.monthlyCents ?? 0);
  const oneTimePriceCents = Number(service?.one_time_price_cents ?? service?.oneTimePriceCents ?? 0);
  const recurring = (service?.billing_type || service?.billingType) === 'recurring';
  // Dois modos de compra (ex.: vídeo avulso × pacote mensal; planilha só
  // montagem × montagem + atualização mensal).
  if (purchaseMode === 'avulso' && oneTimePriceCents > 0) {
    return { setupCents: oneTimePriceCents, monthlyCents: 0, totalCents: oneTimePriceCents, recurring: false, purchaseMode: 'avulso' };
  }
  if (recurring) {
    return { setupCents: priceCents, monthlyCents, totalCents: priceCents + monthlyCents, recurring: true, purchaseMode: oneTimePriceCents > 0 ? 'mensal' : 'padrao' };
  }
  return { setupCents: priceCents, monthlyCents: 0, totalCents: priceCents, recurring: false, purchaseMode: 'padrao' };
}

function validateOwnServiceTransition(from, to) {
  if (from === to) return true;
  return (OWN_SERVICE_TRANSITIONS[from] || []).includes(to);
}

function validateOwnServiceCycleTransition(from, to) {
  if (from === to) return true;
  return (OWN_SERVICE_CYCLE_TRANSITIONS[from] || []).includes(to);
}

// Prévia/entrega: { message, links: [{label,url}], files: [{name,mime,dataBase64}] }.
function validateOwnServiceDeliveryPayload(input, { required = true } = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const message = String(source.message || '').trim().slice(0, 2000);
  const links = Array.isArray(source.links) ? source.links.slice(0, 12).map((link) => ({
    label: String(link?.label || 'Abrir').trim().slice(0, 120) || 'Abrir',
    url: String(link?.url || '').trim().slice(0, 1000),
  })).filter((link) => link.url) : [];
  for (const link of links) {
    if (!/^https:\/\//i.test(link.url)) return { ok: false, error: 'Links de entrega precisam começar com https://.' };
  }
  const files = Array.isArray(source.files) ? source.files.slice(0, OWN_SERVICE_MAX_FILES) : [];
  const cleanFiles = [];
  for (const file of files) {
    const name = String(file?.name || '').trim().slice(0, 200);
    const mime = String(file?.mime || '').trim().toLowerCase();
    const dataBase64 = String(file?.dataBase64 || '').replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
    if (!name || !dataBase64) return { ok: false, error: 'Arquivo de entrega sem nome ou sem conteúdo.' };
    if (!OWN_SERVICE_DELIVERY_MIMES.includes(mime)) return { ok: false, error: `Tipo de arquivo não aceito na entrega: ${mime || 'desconhecido'}. Use PNG, JPG, SVG, PDF, ZIP ou MP4.` };
    if (dataBase64.length > OWN_SERVICE_MAX_FILE_B64_CHARS) return { ok: false, error: `Arquivo ${name} maior que o limite de 8 MB. Envie por link.` };
    cleanFiles.push({ name, mime, dataBase64 });
  }
  if (required && cleanFiles.length === 0 && links.length === 0 && !message) {
    return { ok: false, error: 'Informe ao menos um arquivo, um link ou uma mensagem de entrega.' };
  }
  return { ok: true, payload: { message, links, files: cleanFiles, at: new Date().toISOString() } };
}

function serializeOwnService(row, { includeCost = false } = {}) {
  const service = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    shortDescription: row.short_description || '',
    description: row.description || '',
    photoUrl: row.photo_url || '/loja/premium.jpg',
    icon: row.icon || 'package',
    badge: row.badge || null,
    billingType: row.billing_type,
    priceCents: Number(row.price_cents || 0),
    monthlyCents: Number(row.monthly_cents || 0),
    oneTimePriceCents: Number(row.one_time_price_cents || 0),
    oneTimeLabel: row.one_time_label || null,
    deliveryDays: Number(row.delivery_days || 0),
    adjustmentsIncluded: Number(row.adjustments_included ?? 2),
    previewKind: row.preview_kind || 'generic',
    benefits: Array.isArray(row.benefits) ? row.benefits : [],
    monthlyIncludes: Array.isArray(row.monthly_includes) ? row.monthly_includes : [],
    flowSteps: Array.isArray(row.flow_steps) ? row.flow_steps : [],
    briefingSchema: Array.isArray(row.briefing_schema) ? row.briefing_schema : [],
    addonCode: row.addon_code || null,
    requiresSite: row.requires_site === true,
    active: row.active !== false,
    sortOrder: Number(row.sort_order || 0),
  };
  if (includeCost) {
    const margin = ownServiceMarginCheck({
      priceCents: service.priceCents,
      monthlyCents: service.monthlyCents,
      timeCostCents: Number(row.time_cost_cents || 0),
      monthlyTimeCostCents: Number(row.monthly_time_cost_cents || 0),
      oneTimePriceCents: service.oneTimePriceCents,
      oneTimeTimeCostCents: Number(row.one_time_time_cost_cents || 0),
      minMarginPercent: Number(row.min_margin_percent ?? 25),
      mpFeePercent: Number(row.mp_fee_percent ?? 4.99),
    });
    service.timeCostCents = Number(row.time_cost_cents || 0);
    service.monthlyTimeCostCents = Number(row.monthly_time_cost_cents || 0);
    service.oneTimeTimeCostCents = Number(row.one_time_time_cost_cents || 0);
    service.profitOneTimeCents = margin.profitOneTimeCents;
    service.minMarginPercent = Number(row.min_margin_percent ?? 25);
    service.mpFeePercent = Number(row.mp_fee_percent ?? 4.99);
    service.netSetupCents = margin.netSetupCents;
    service.netMonthlyCents = margin.netMonthlyCents;
    service.profitSetupCents = margin.profitSetupCents;
    service.profitMonthlyCents = margin.profitMonthlyCents;
    service.marginOk = margin.ok;
  }
  return service;
}

function ownServiceTimeline(order) {
  const steps = [
    { key: 'pedido', label: 'Pedido e briefing' },
    { key: 'producao', label: 'Produção' },
    { key: 'previa', label: 'Prévia para aprovação' },
    { key: 'entrega', label: 'Entrega final' },
  ];
  const status = order?.status || '';
  const reached = {
    aguardando_pagamento: 0,
    briefing_recebido: 1,
    em_producao: 2,
    previa_pronta: 3,
    ajuste_solicitado: 2,
    previa_aprovada: 3,
    entregue: 4,
    cancelado: 0,
  }[status] ?? 0;
  return steps.map((step, index) => ({ ...step, reached: reached > index, done: reached > index, current: reached === index + 1 }));
}

function serializeOwnServiceOrder(row, { admin = false } = {}) {
  const order = {
    id: row.id,
    publicCode: row.public_code,
    serviceId: row.own_service_id,
    serviceSlug: row.service_slug || null,
    serviceName: row.service_name_snapshot,
    category: row.service_category || null,
    photoUrl: row.photo_url || null,
    billingType: row.billing_type,
    purchaseMode: row.purchase_mode || 'padrao',
    priceCents: Number(row.price_cents || 0),
    monthlyCents: Number(row.monthly_cents || 0),
    totalCents: Number(row.total_cents || 0),
    briefing: row.briefing && typeof row.briefing === 'object' ? row.briefing : {},
    briefingSummary: row.briefing_summary || '',
    status: row.status,
    paymentStatus: row.payment_status,
    statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
    preview: row.preview || null,
    delivery: row.delivery || null,
    adjustmentsUsed: Number(row.adjustments_used || 0),
    adjustmentsIncluded: Number(row.adjustments_included ?? 2),
    adjustmentNotes: Array.isArray(row.adjustment_notes) ? row.adjustment_notes.map((e) => ({ note: e?.note || e?.comment || '', comment: e?.comment || e?.note || '', at: e?.at || null })) : [],
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    ratingComment: row.rating_comment || null,
    timeline: ownServiceTimeline(row),
    checkoutUrl: row.checkout_url || row.commercial_checkout_url || null,
    refundStatus: row.refund_status || null,
    promisedDeliveryAt: row.promised_delivery_at || null,
    deliveryDays: row.delivery_days === undefined || row.delivery_days === null ? null : Number(row.delivery_days),
    paidAt: row.paid_at || null,
    deliveredAt: row.delivered_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (admin) {
    order.timeCostCents = Number(row.time_cost_cents || 0);
    order.adminNotes = row.admin_notes || null;
    order.customerName = row.customer_profile_name || null;
    order.customerEmail = row.customer_email || null;
    order.commercialOrderId = row.commercial_order_id || null;
  }
  return order;
}

function serializeOwnServiceCycle(row) {
  return {
    id: row.id,
    subscriptionId: row.subscription_id,
    orderId: row.order_id,
    cycleNumber: Number(row.cycle_number || 1),
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: row.status,
    preview: row.preview || null,
    delivery: row.delivery || null,
    adjustmentsUsed: Number(row.adjustments_used || 0),
    adjustmentNotes: Array.isArray(row.adjustment_notes) ? row.adjustment_notes.map((e) => ({ note: e?.note || e?.comment || '', comment: e?.comment || e?.note || '', at: e?.at || null })) : [],
    paymentStatus: row.payment_status,
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    ratingComment: row.rating_comment || null,
    promisedDeliveryAt: row.promised_delivery_at || null,
    deliveredAt: row.delivered_at || null,
    createdAt: row.created_at,
  };
}

function serializeOwnServiceSubscription(row) {
  return {
    id: row.id,
    orderId: row.order_id,
    serviceId: row.own_service_id,
    monthlyCents: Number(row.monthly_cents || 0),
    status: row.status,
    checkoutUrl: row.checkout_url || null,
    currentPeriodStart: row.current_period_start || null,
    currentPeriodEnd: row.current_period_end || null,
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    lastPaymentStatus: row.last_payment_status || null,
    lastPaymentFailedAt: row.last_payment_failed_at || null,
    nextBillingAt: row.next_billing_at || row.current_period_end || null,
    createdAt: row.created_at,
  };
}

// Janela do próximo ciclo mensal (30 dias corridos a partir do início).
function nextOwnServiceCycleWindow(periodStartIso) {
  const start = new Date(periodStartIso || Date.now());
  const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
  return { start: start.toISOString(), end: end.toISOString() };
}

// Efeito real de cada add-on no site do cliente: módulos do site que ligam
// (active=true) ou desligam (pausa/cancelamento) e o rótulo do efeito que o
// painel mostra. Add-on sem módulo vira solicitação registrada no site
// (site_addons.configuration.requestStatus) para a equipe executar.
function addonEffectStatus(code, clientStatus) {
  const effect = addonEffectFor(code);
  const active = clientStatus === 'active';
  return {
    modules: effect.modules,
    request: effect.request || null,
    label: active ? effect.activeLabel : effect.inactiveLabel,
    applied: active,
  };
}

// B-06: máquina de estados da assinatura de serviço próprio. Nada sai de
// 'cancelada'; retomar só de 'pausada' (nunca vira ativa sem autorização);
// pausar só de 'ativa'; cancelar de aguardando/ativa/pausada/falhou.
const OWN_SUBSCRIPTION_TRANSITIONS = {
  pause: { from: ['ativa'], to: 'pausada', error: 'Só é possível pausar uma assinatura ativa.' },
  resume: { from: ['pausada'], to: 'ativa', error: 'Só é possível retomar uma assinatura pausada e já autorizada no Mercado Pago.' },
  cancel: { from: ['aguardando_pagamento', 'aguardando_autorizacao', 'ativa', 'pausada', 'falhou'], to: 'cancelada', error: 'Esta assinatura já foi cancelada.' },
};
function ownSubscriptionTransition(status, action) {
  const transition = OWN_SUBSCRIPTION_TRANSITIONS[action];
  if (!transition) return { ok: false, error: 'Ação inválida para a assinatura.' };
  if (!transition.from.includes(status)) return { ok: false, error: transition.error };
  return { ok: true, to: transition.to };
}
// Webhook do MP respeita estado terminal: autorizar pelo link antigo não
// ressuscita assinatura cancelada; pausada só volta com authorized do MP.
function ownSubscriptionWebhookDecision(status, providerStatus) {
  if (status === 'cancelada') return { apply: false, reason: 'terminal_cancelada' };
  if (providerStatus === 'authorized') {
    return ['aguardando_autorizacao', 'pausada', 'ativa', 'falhou'].includes(status)
      ? { apply: true, to: 'ativa' } : { apply: false, reason: 'estado_incompativel' };
  }
  if (providerStatus === 'paused') return status === 'ativa' ? { apply: true, to: 'pausada' } : { apply: false, reason: 'estado_incompativel' };
  if (providerStatus === 'cancelled') return { apply: true, to: 'cancelada' };
  return { apply: false, reason: 'status_desconhecido' };
}
// B-11: receita honesta = só pedidos pagos (nunca cancelado/aguardando).
function ownServiceRevenueCents(ordersByStatus) {
  return Object.entries(ordersByStatus || {})
    .filter(([status]) => !['cancelado', 'aguardando_pagamento'].includes(status))
    .reduce((sum, [, entry]) => sum + Number(entry?.revenueCents || 0), 0);
}
// === fim dos helpers puros da loja v2 ===

// Loja (parceiros): tabelas, constraint de item_type e seeds idempotentes
// (0036 + loja completa 0037 + modelos/segmentos 0038), no mesmo padrão de
// auto-aplicação do catálogo comercial.
async function ensureStoreSchema(client) {
  if (!storeSchemaPromise) {
    storeSchemaPromise = (async () => {
      for (const migration of ['0036_loja_parceiros.sql', '0037_loja_completa.sql', '0038_modelos_segmentos.sql', '0040_modelos_premium_licencas.sql', '0041_premium_instalacao_dominios_fornecedores.sql', '0042_precos_reais_atualcard.sql', '0043_atualcard_logado_coberturas.sql', '0044_precos_reais_umapenca.sql', '0045_prazo_umapenca_6_dias.sql', '0046_umapenca_restantes.sql', '0047_templatemonster_catalogo_real.sql', '0049_dominios_whois_manual_montink_off.sql', '0050_brasilarte_fase2.sql', '0051_link_pedido_fornecedor.sql', '0052_link_produto_fornecedor.sql', '0053_servicos_proprios_fiverr.sql', '0054_configurador_arte_matriz.sql', '0055_demo_interna_loja.sql', '0056_matriz_deltas_legados.sql', '0057_modelos_segmentos_addons_efeito.sql', '0058_contrato_plano_salao.sql', '0059_imagens_proprias_itens.sql', '0060_instalacao_premium_199_299.sql', '0061_servicos_proprios_correcoes.sql', '0062_vitrine_premium_correcoes.sql', '0063_favoritos_vitrine.sql', '0064_commercial_orders_refunded.sql', '0065_frente_c_sites_addons.sql', '0066_frente_c_snapshot_meta.sql', '0067_frente_d_loja_virtual.sql', '0068_instagram_bot_oficial.sql', '0069_messenger_bot_oficial.sql']) {
        const schema = await readFile(join(process.cwd(), 'database', 'migrations', migration), 'utf8');
        await client.query(schema);
      }
    })();
  }
  try {
    await storeSchemaPromise;
  } catch (error) {
    storeSchemaPromise = undefined;
    throw error;
  }
}

// ===== Domínios: consulta pública RDAP (sem registrador automático) =====
// Cache curto em memória para não repetir consultas ao registro.
const domainWhoisCache = new Map();
const DOMAIN_WHOIS_CACHE_MS = 10 * 60 * 1000;

async function checkDomainWhois(domain) {
  const clean = String(domain || '').trim().toLowerCase();
  if (process.env.DOMAIN_WHOIS_DISABLED === '1') {
    return { status: 'indefinido', source: 'consulta desativada (DOMAIN_WHOIS_DISABLED)', checkedAt: new Date().toISOString() };
  }
  const cached = domainWhoisCache.get(clean);
  if (cached && Date.now() - cached.at < DOMAIN_WHOIS_CACHE_MS) return cached.result;
  const url = domainRdapUrl(clean);
  let result;
  try {
    const response = await fetchWithTimeout(url, {
      headers: { Accept: 'application/rdap+json, application/json' },
    }, 8_000);
    result = {
      status: interpretRdapResponse(response.status),
      source: clean.endsWith('.br') ? 'rdap.registro.br' : 'rdap.org',
      checkedAt: new Date().toISOString(),
    };
  } catch {
    result = { status: 'indefinido', source: clean.endsWith('.br') ? 'rdap.registro.br' : 'rdap.org', checkedAt: new Date().toISOString() };
  }
  domainWhoisCache.set(clean, { at: Date.now(), result });
  return result;
}

async function loadDomainSettings(client) {
  const fallback = { pricesCents: { ...DOMAIN_TLD_PRICES_CENTS }, etaBusinessDays: 3 };
  const result = await client.query('SELECT prices_cents, eta_business_days FROM public.domain_settings WHERE id = 1')
    .catch(() => ({ rows: [] }));
  const row = result.rows[0];
  if (!row) return fallback;
  const prices = row.prices_cents && typeof row.prices_cents === 'object' ? row.prices_cents : {};
  return {
    pricesCents: { ...DOMAIN_TLD_PRICES_CENTS, ...prices },
    etaBusinessDays: Math.max(0, Number(row.eta_business_days) || 0),
  };
}

// ===== Loja V2: helpers com banco (opções, add-ons, site do cliente) =====
const storeEventLimiter = createSlidingWindowLimiter({ windowMs: 60_000, maxEntries: 10_000 });
let siteInstanceContentColumnsPromise;

// Carrega grupos+opções de produtos e devolve Map productId -> grupos
// (cada grupo com .options), prontos para computeStoreQuote/serialização.
async function loadStoreOptionGroups(client, productIds) {
  const ids = [...new Set((Array.isArray(productIds) ? productIds : [productIds]).filter(Boolean))];
  const byProduct = new Map(ids.map((id) => [id, []]));
  if (ids.length === 0) return byProduct;
  const groupsResult = await client.query(
    `SELECT * FROM public.partner_product_option_groups WHERE product_id = ANY($1) ORDER BY sort_order, group_key`,
    [ids],
  );
  if (groupsResult.rows.length === 0) return byProduct;
  const groupIds = groupsResult.rows.map((group) => group.id);
  const optionsResult = await client.query(
    `SELECT * FROM public.partner_product_options WHERE group_id = ANY($1) ORDER BY sort_order, option_key`,
    [groupIds],
  );
  const optionsByGroup = new Map(groupIds.map((id) => [id, []]));
  for (const option of optionsResult.rows) optionsByGroup.get(option.group_id)?.push(option);
  for (const group of groupsResult.rows) {
    byProduct.get(group.product_id)?.push({ ...group, options: optionsByGroup.get(group.id) || [] });
  }
  return byProduct;
}

async function clientAddonsTableExists(client) {
  const result = await client.query("SELECT to_regclass('public.client_addons') AS reg");
  return Boolean(result.rows[0]?.reg);
}

let planPeriodColumnPromise;
async function planPeriodColumnExists(client) {
  if (!planPeriodColumnPromise) {
    planPeriodColumnPromise = client.query(
      `SELECT COUNT(*)::int AS total FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'commercial_plan_contracts'
         AND column_name = 'plan_period_amount_cents'`,
    ).then((result) => Number(result.rows[0]?.total || 0) > 0)
      .catch(() => false);
  }
  return planPeriodColumnPromise;
}

async function sumActiveMonthlyAddonsCents(client, contractId) {
  if (!contractId) return 0;
  const result = await client.query(
    `SELECT COALESCE(SUM(amount_cents), 0)::int AS total FROM public.client_addons
     WHERE contract_id = $1 AND status IN ('active','aguardando_autorizacao') AND billing_cycle = 'monthly'
       AND COALESCE(billing_source, 'contract') <> 'own_service'`,
    [contractId],
  );
  return Number(result.rows[0]?.total || 0);
}

// Recalcula monthly_amount_cents do contrato a partir da base do plano +
// add-ons mensais ativos. Contratos legados sem base gravada derivam a base
// do valor atual menos os add-ons ativos ANTES da mudança (previousActive),
// e a base derivada é persistida. Retorna {contract, monthlyCents, mpSync}.
async function recalcContractAddons(client, contractId, { previousActiveMonthlyCents = null } = {}) {
  if (!contractId) return { contract: null, monthlyCents: null, mpSync: 'sem_assinatura' };
  const contractResult = await client.query(
    'SELECT * FROM public.commercial_plan_contracts WHERE id = $1 FOR UPDATE',
    [contractId],
  );
  const contract = contractResult.rows[0];
  if (!contract) return { contract: null, monthlyCents: null, mpSync: 'sem_assinatura' };
  const billingCycle = contract.billing_cycle === 'annual' ? 'annual' : 'monthly';
  const activeMonthlyCents = await sumActiveMonthlyAddonsCents(client, contractId);
  let baseCents = contract.plan_period_amount_cents === null || contract.plan_period_amount_cents === undefined
    ? null
    : Number(contract.plan_period_amount_cents);
  if (baseCents === null) {
    const previous = previousActiveMonthlyCents === null ? activeMonthlyCents : previousActiveMonthlyCents;
    baseCents = Math.max(0, Number(contract.monthly_amount_cents || 0) - previous * (billingCycle === 'annual' ? 12 : 1));
    // Persiste a base derivada; se a coluna ainda não existir nesta
    // instalação, o recálculo segue com a base derivada em memória.
    await client.query(
      'UPDATE public.commercial_plan_contracts SET plan_period_amount_cents = $2, updated_at = NOW() WHERE id = $1',
      [contractId, baseCents],
    ).catch(() => undefined);
  }
  const monthlyCents = recomputeContractMonthlyCents({
    planPeriodAmountCents: baseCents,
    billingCycle,
    activeMonthlyAddonsCents: activeMonthlyCents,
  });
  await client.query(
    'UPDATE public.commercial_plan_contracts SET monthly_amount_cents = $2, updated_at = NOW() WHERE id = $1',
    [contractId, monthlyCents],
  );
  return { contract: { ...contract, monthly_amount_cents: monthlyCents, plan_period_amount_cents: baseCents }, monthlyCents, mpSync: null };
}

// Sincroniza o valor da assinatura no Mercado Pago (best-effort, fora de tx).
async function syncContractSubscriptionAmount(contract, monthlyCents, client = null) {
  if (!contract?.subscription_id) return 'sem_assinatura';
  const mpConfig = mercadoPagoConfig();
  if (!mpConfig.configured) return 'sem_assinatura';
  try {
    const response = await fetchWithTimeout(
      `${mpApiBaseUrl()}/preapproval/${encodeURIComponent(contract.subscription_id)}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${mpConfig.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ auto_recurring: { transaction_amount: monthlyCents / 100, currency_id: 'BRL' } }),
      },
    );
    const result = response.ok ? 'ok' : 'falhou';
    if (client && contract.id) {
      await client.query(
        `UPDATE public.commercial_plan_contracts SET mp_sync_status=$2,
           mp_sync_error=CASE WHEN $2='ok' THEN NULL ELSE 'MP HTTP ' || $3 END, mp_sync_at=NOW(), updated_at=NOW()
         WHERE id=$1`,
        [contract.id, result, String(response.status)],
      ).catch(() => undefined);
      if (result === 'falhou') {
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type)
           SELECT id,'Falha ao sincronizar valor no Mercado Pago',$1,'payment' FROM public.profiles WHERE role='admin'`,
          [`Contrato ${contract.id}: novo valor R$ ${(monthlyCents / 100).toFixed(2)} não sincronizou (HTTP ${response.status}). Corrija no Admin antes da próxima cobrança.`],
        ).catch(() => undefined);
      }
    }
    return result;
  } catch (err) {
    console.error('[Store Addons MP Sync]', err.message || err);
    if (client && contract.id) {
      await client.query(
        "UPDATE public.commercial_plan_contracts SET mp_sync_status='falhou',mp_sync_error=$2,mp_sync_at=NOW(),updated_at=NOW() WHERE id=$1",
        [contract.id, String(err.message || err).slice(0, 300)],
      ).catch(() => undefined);
    }
    return 'falhou';
  }
}

// Pausa/retoma/cancela um client_addon e recalcula o contrato (cliente e
// Admin usam a mesma lógica). Regras Frente C:
// - mensal só fica 'active' com cobrança recorrente autorizada (contrato
//   ativo ou assinatura própria autorizada); senão 'aguardando_autorizacao'
//   com efeito desligado e valor já somado no contrato a autorizar;
// - avulso (one_time) pausado/cancelado antes da entrega vira crédito
//   declarado (retomar consome o crédito, sem cobrar de novo); já entregue
//   não pausa/cancela sem suporte (409 com a política).
async function changeClientAddonStatus(client, addonId, action, { userId = null } = {}) {
  const addonResult = await client.query(
    `SELECT * FROM public.client_addons WHERE id = $1 ${userId ? 'AND user_id = $2' : ''} FOR UPDATE`,
    userId ? [addonId, userId] : [addonId],
  );
  const addon = addonResult.rows[0];
  if (!addon) throw httpError(404, 'Add-on não encontrado.', 'ADDON_NOT_FOUND');
  const transitions = {
    pause: { from: ['active', 'aguardando_autorizacao'], error: 'Só é possível pausar um add-on ativo ou aguardando autorização.' },
    resume: { from: ['paused', 'suspenso'], error: 'Só é possível retomar um add-on pausado ou suspenso.' },
    cancel: { from: ['pendente', 'aguardando_autorizacao', 'active', 'paused', 'suspenso'], error: 'Este add-on já foi cancelado.' },
  };
  const transition = transitions[action];
  if (!transition) throw httpError(400, 'Ação inválida para o add-on.', 'ADDON_ACTION_INVALID');
  if (!transition.from.includes(addon.status)) throw httpError(409, transition.error, 'ADDON_TRANSITION_INVALID');

  let contractId = addon.billing_source === 'own_service' ? null : (addon.contract_id || null);
  let contract = null;
  if (contractId) {
    contract = (await client.query('SELECT * FROM public.commercial_plan_contracts WHERE id=$1', [contractId])).rows[0] || null;
    if (!contract) contractId = null;
  }
  if (!contractId && addon.billing_source !== 'own_service' && !addon.subscription_id) {
    const contractResult = await client.query(
      `SELECT * FROM public.commercial_plan_contracts
       WHERE user_id = $1 AND status NOT IN ('failed', 'cancelled')
       ORDER BY created_at DESC LIMIT 1`,
      [addon.user_id],
    );
    contract = contractResult.rows[0] || null;
    contractId = contract?.id || null;
  }
  const previousActiveMonthlyCents = contractId ? await sumActiveMonthlyAddonsCents(client, contractId) : 0;

  // Avulso já entregue não volta atrás sozinho.
  let serviceRequest = null;
  if (addon.billing_cycle === 'one_time' && action !== 'resume') {
    serviceRequest = (await client.query(
      `SELECT * FROM public.addon_service_requests WHERE client_addon_id=$1 AND status<>'cancelado'
       ORDER BY created_at DESC LIMIT 1`,
      [addon.id],
    ).catch(() => ({ rows: [] }))).rows[0] || null;
    if (serviceRequest?.status === 'entregue') {
      throw httpError(409,
        'Este serviço avulso já foi entregue, por isso não pode ser pausado/cancelado pelo painel nem gera estorno automático. Fale com o suporte se algo ficou errado na entrega.',
        'ADDON_ALREADY_DELIVERED');
    }
  }

  let toStatus;
  let policy = null;
  let creditCents = Number(addon.credit_cents || 0);
  let refundStatus = addon.refund_status || null;
  if (action === 'pause') {
    toStatus = 'paused';
    if (addon.billing_cycle === 'one_time' && addon.status === 'active') {
      creditCents = Number(addon.amount_cents || 0);
      refundStatus = 'credito_disponivel';
      policy = 'Serviço avulso pausado antes da entrega: o valor pago virou crédito e retomar não cobra de novo.';
    } else if (addon.billing_cycle === 'monthly') {
      policy = 'Add-on mensal pausado: sai da próxima mensalidade; o período já pago não é estornado.';
    }
  } else if (action === 'cancel') {
    toStatus = 'cancelled';
    if (addon.billing_cycle === 'one_time' && addon.status === 'active') {
      creditCents = Number(addon.amount_cents || 0);
      refundStatus = 'credito_disponivel';
      policy = 'Serviço avulso cancelado antes da entrega: o valor pago ficou como crédito na conta (sem estorno automático no cartão/Pix).';
    } else if (addon.billing_cycle === 'monthly') {
      policy = 'Add-on mensal cancelado: sai da próxima mensalidade; o período já pago não é estornado.';
    }
  } else { // resume
    if (addon.billing_cycle === 'one_time') {
      toStatus = 'active';
      if (creditCents > 0) {
        creditCents = 0;
        refundStatus = 'credito_utilizado';
        policy = 'Retomado usando o crédito do valor já pago — nenhuma nova cobrança.';
      }
    } else if (contract) {
      toStatus = contract.status === 'active' ? 'active' : 'aguardando_autorizacao';
      if (toStatus === 'aguardando_autorizacao') {
        policy = 'Add-on aguardando autorização da mensalidade: o efeito liga assim que a assinatura for autorizada.';
      }
    } else if (addon.subscription_id && addon.authorized_at) {
      toStatus = 'active';
    } else if (addon.subscription_id) {
      toStatus = 'aguardando_autorizacao';
      policy = 'Add-on aguardando autorização da cobrança mensal no Mercado Pago.';
    } else {
      toStatus = 'aguardando_autorizacao';
      policy = 'Add-on aguardando uma assinatura ativa para cobrar a mensalidade.';
    }
  }

  const updatedResult = await client.query(
    `UPDATE public.client_addons
     SET status = $2,
         contract_id = CASE WHEN billing_source = 'own_service' THEN NULL ELSE COALESCE(contract_id, $3) END,
         credit_cents = $4, refund_status = $5,
         paused_at = CASE WHEN $2 = 'paused' THEN NOW() WHEN $2 IN ('active','aguardando_autorizacao') THEN NULL ELSE paused_at END,
         cancelled_at = CASE WHEN $2 = 'cancelled' THEN NOW() ELSE cancelled_at END,
         started_at = CASE WHEN $2 = 'active' THEN COALESCE(started_at, NOW()) ELSE started_at END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [addonId, toStatus, contractId, creditCents, refundStatus],
  );
  // Solicitação de serviço acompanha pausa/cancelamento/retomada.
  if (serviceRequest && action !== 'resume') {
    await client.query(
      `UPDATE public.addon_service_requests SET status='cancelado',updated_at=NOW(),
         history=history || $2::jsonb WHERE id=$1`,
      [serviceRequest.id, JSON.stringify([{ status: 'cancelado', at: new Date().toISOString(), by: 'cliente' }])],
    ).catch(() => undefined);
  }
  let recalc = { contract: null, monthlyCents: null, mpSync: 'sem_assinatura' };
  if (contractId) {
    recalc = await recalcContractAddons(client, contractId, { previousActiveMonthlyCents });
  }
  await applyAddonEffect(client, {
    userId: addon.user_id, addonCode: addon.addon_code,
    clientStatus: toStatus, clientAddonId: addon.id, addonName: addon.addon_name,
  });
  return { addon: updatedResult.rows[0], contract: recalc.contract, monthlyCents: recalc.monthlyCents, policy };
}

// Aplica o efeito real do add-on no site: site_addons + recomputo de módulos
// (plano + add-ons ativos — pausar add-on nunca desliga módulo do plano),
// fila Admin para serviço executado pela equipe e provisionamento real
// (loja virtual, agenda, backup). Sem site, fica registrado e aplica na
// ativação.
async function applyAddonEffect(client, { userId, addonCode, clientStatus, siteId = null, clientAddonId = null, addonName = '' }) {
  const effect = addonEffectFor(addonCode);
  const active = clientStatus === 'active';
  let site = null;
  if (siteId) {
    site = (await client.query('SELECT * FROM public.site_instances WHERE id=$1', [siteId]).catch(() => ({ rows: [] }))).rows[0] || null;
  }
  if (!site) site = await ownerSite(client, userId);
  if (!site) return { applied: false, reason: 'sem_site' };
  const siteAddonStatus = active ? 'active' : (clientStatus === 'cancelled' ? 'cancelled' : 'suspended');
  let request = null;
  if (active && effect.request) {
    request = await ensureAddonServiceRequest(client, {
      userId, siteId: site.id, clientAddonId, addonCode, addonName: addonName || addonCode,
    }).catch(() => null);
  }
  const configuration = {
    modules: effect.modules,
    request: effect.request || null,
    requestStatus: request?.status || (effect.request ? (active ? 'solicitado' : 'cancelado') : null),
    serviceRequestId: request?.id || null,
    label: active ? effect.activeLabel : effect.inactiveLabel,
    appliedAt: new Date().toISOString(),
  };
  await client.query(
    `INSERT INTO public.site_addons(site_id, addon_code, status, configuration)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (site_id, addon_code) DO UPDATE SET status=EXCLUDED.status, configuration=EXCLUDED.configuration, updated_at=NOW()`,
    [site.id, addonCode, siteAddonStatus, JSON.stringify(configuration)],
  );
  let provisioned = {};
  if (active) {
    provisioned = await provisionAddonRealEffect(client, { userId, site, addonCode }).catch(() => ({}));
  } else {
    await deprovisionAddonRealEffect(client, { userId, addonCode });
  }
  await recomputeSiteModules(client, site.id);
  return { applied: true, siteId: site.id, request, provisioned };
}

// ===== Serviços próprios: cascata assinatura → add-on (B-06/B-07/B-09) =====
// O add-on ligado a um serviço próprio (ex.: bot de WhatsApp) é cobrado
// só pela assinatura do serviço (billing_source='own_service', sem
// contract_id): pausar/cancelar a assinatura pausa/cancela o add-on e
// desliga os módulos do site na hora.
async function syncOwnServiceAddons(client, { commercialOrderId, userId, clientStatus }) {
  if (!commercialOrderId || !(await clientAddonsTableExists(client))) return [];
  const rowsResult = await client.query(
    `SELECT * FROM public.client_addons
     WHERE order_id = $1 AND status <> 'cancelled' FOR UPDATE`,
    [commercialOrderId],
  ).catch(() => ({ rows: [] }));
  const changed = [];
  for (const addon of rowsResult.rows) {
    const previousContractId = addon.contract_id || null;
    const previousActiveMonthlyCents = previousContractId
      ? await sumActiveMonthlyAddonsCents(client, previousContractId) : 0;
    const updated = await client.query(
      `UPDATE public.client_addons
       SET status = $2, billing_source = 'own_service', contract_id = NULL,
           paused_at = CASE WHEN $2 = 'paused' THEN NOW() WHEN $2 = 'active' THEN NULL ELSE paused_at END,
           cancelled_at = CASE WHEN $2 = 'cancelled' THEN NOW() ELSE cancelled_at END,
           started_at = CASE WHEN $2 = 'active' THEN COALESCE(started_at, NOW()) ELSE started_at END,
           updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [addon.id, clientStatus],
    );
    if (previousContractId) {
      await recalcContractAddons(client, previousContractId, { previousActiveMonthlyCents }).catch(() => undefined);
    }
    await applyAddonEffect(client, { userId: userId || addon.user_id, addonCode: addon.addon_code, clientStatus });
    changed.push(updated.rows[0]);
  }
  return changed;
}

async function ownServiceCommercialOrderId(client, ownOrderId) {
  const result = await client.query(
    'SELECT commercial_order_id FROM public.own_service_orders WHERE id = $1',
    [ownOrderId],
  ).catch(() => ({ rows: [] }));
  return result.rows[0]?.commercial_order_id || null;
}

// PUT de status no preapproval do MP. Retorna 'ok' | 'sem_assinatura' | 'falhou'.
async function mpSetPreapprovalStatus(mpSubscriptionId, status) {
  const config = mercadoPagoConfig();
  if (!mpSubscriptionId || !config.configured) return 'sem_assinatura';
  try {
    const response = await fetchWithTimeout(
      `${mpApiBaseUrl()}/preapproval/${encodeURIComponent(mpSubscriptionId)}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      },
    );
    return response.ok ? 'ok' : 'falhou';
  } catch (err) {
    console.error('[Own Service MP Status]', err.message || err);
    return 'falhou';
  }
}

// Estorno integral no MP do pagamento do pedido (B-09). Sem pagamento
// aprovado não há o que estornar; falha vira tarefa explícita no Admin
// (refund_status='pendente_manual'), nunca silêncio.
async function refundOwnServiceOrder(client, ownOrder) {
  const commercialOrderId = ownOrder.commercial_order_id || null;
  if (!commercialOrderId || ownOrder.payment_status !== 'pago') {
    return { refundStatus: 'sem_pagamento', refunded: false };
  }
  const config = mercadoPagoConfig();
  const commercialResult = await client.query(
    'SELECT provider_payment_id, status FROM public.commercial_orders WHERE id = $1',
    [commercialOrderId],
  ).catch(() => ({ rows: [] }));
  const paymentId = commercialResult.rows[0]?.provider_payment_id || null;
  let refundStatus = 'pendente_manual';
  let refundProviderId = null;
  if (paymentId && config.configured) {
    try {
      const response = await fetchWithTimeout(
        `${mpApiBaseUrl()}/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `own-service-refund-${ownOrder.id}`,
          },
          body: JSON.stringify({}),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        refundStatus = 'estornado';
        refundProviderId = data.id ? String(data.id) : null;
      } else {
        console.error('[Own Service Refund] MP recusou', ownOrder.id, response.status, data?.message || '');
      }
    } catch (err) {
      console.error('[Own Service Refund]', err.message || err);
    }
  }
  await client.query(
    `UPDATE public.own_service_orders
     SET refund_status = $2, refund_provider_id = $3, refund_requested_at = NOW(),
         payment_status = CASE WHEN $2 = 'estornado' THEN 'estornado' ELSE payment_status END,
         updated_at = NOW()
     WHERE id = $1`,
    [ownOrder.id, refundStatus, refundProviderId],
  ).catch(() => undefined);
  if (refundStatus === 'estornado') {
    await client.query(
      `UPDATE public.commercial_orders SET status = 'refunded', updated_at = NOW() WHERE id = $1`,
      [commercialOrderId],
    ).catch(() => undefined);
    await client.query(
      `UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`,
      [commercialOrderId],
    ).catch(() => undefined);
  }
  return { refundStatus, refunded: refundStatus === 'estornado' };
}

// Estorno integral no MP do pedido da loja (G3): Admin cancela pedido pago →
// refund na API do MP (mock no staging). Falha/sem pagamento identificável
// vira 'pendente_manual' visível no pedido, nunca silêncio.
async function attemptSupplierOrderRefund(client, supplierOrder) {
  if (!supplierOrder || supplierOrder.payment_status !== 'pago') {
    return { refundStatus: 'sem_pagamento', refundProviderId: null };
  }
  const config = mercadoPagoConfig();
  const commercialResult = await client.query(
    'SELECT provider_payment_id FROM public.commercial_orders WHERE id = $1',
    [supplierOrder.commercial_order_id],
  ).catch(() => ({ rows: [] }));
  const paymentId = commercialResult.rows[0]?.provider_payment_id || null;
  if (!paymentId || !config.configured) {
    return { refundStatus: 'pendente_manual', refundProviderId: null };
  }
  try {
    const response = await fetchWithTimeout(
      `${mpApiBaseUrl()}/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `supplier-order-refund-${supplierOrder.id}`,
        },
        body: JSON.stringify({}),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      return { refundStatus: 'estornado', refundProviderId: data.id ? String(data.id) : null };
    }
    console.error('[Supplier Order Refund] MP recusou', supplierOrder.id, response.status, data?.message || '');
  } catch (err) {
    console.error('[Supplier Order Refund]', err.message || err);
  }
  return { refundStatus: 'pendente_manual', refundProviderId: null };
}

// Estorno parcial (diferença da troca de modelo mais barato, M1).
async function attemptSupplierOrderPartialRefund(client, supplierOrder, amountCents) {
  const amount = Math.round(Number(amountCents) || 0);
  if (amount <= 0 || supplierOrder.payment_status !== 'pago') {
    return { refundStatus: 'sem_pagamento', refundProviderId: null };
  }
  const config = mercadoPagoConfig();
  const commercialResult = await client.query(
    'SELECT provider_payment_id FROM public.commercial_orders WHERE id = $1',
    [supplierOrder.commercial_order_id],
  ).catch(() => ({ rows: [] }));
  const paymentId = commercialResult.rows[0]?.provider_payment_id || null;
  if (!paymentId || !config.configured) return { refundStatus: 'pendente_manual', refundProviderId: null };
  try {
    const response = await fetchWithTimeout(
      `${mpApiBaseUrl()}/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `supplier-order-partial-refund-${supplierOrder.id}-${amount}`,
        },
        body: JSON.stringify({ amount: amount / 100 }),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (response.ok) return { refundStatus: 'estornado', refundProviderId: data.id ? String(data.id) : null };
    console.error('[Supplier Order Partial Refund] MP recusou', supplierOrder.id, response.status, data?.message || '');
  } catch (err) {
    console.error('[Supplier Order Partial Refund]', err.message || err);
  }
  return { refundStatus: 'pendente_manual', refundProviderId: null };
}

// Preferência de checkout reutilizável (troca de modelo: novo total do
// pedido não pago ou só a diferença do pedido pago).
async function createStoreCheckoutPreference({ commercialOrderId, title, totalCents, customerName, email, baseUrl, returnPath, idempotencyKey }) {
  const mpConfig = mercadoPagoConfig();
  if (!mpConfig.configured) return { checkoutUrl: null, preferenceId: null };
  try {
    const returnUrl = `${baseUrl}${returnPath}`;
    const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpConfig.accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        items: [{
          id: commercialOrderId,
          title: String(title || 'Nextia').slice(0, 120),
          quantity: 1,
          unit_price: totalCents / 100,
          currency_id: 'BRL',
        }],
        payer: { name: customerName || undefined, email },
        external_reference: `order:${commercialOrderId}`,
        back_urls: {
          success: `${returnUrl}&status=success`,
          failure: `${returnUrl}&status=failure`,
          pending: `${returnUrl}&status=pending`,
        },
        auto_return: 'approved',
        notification_url: `${baseUrl}/api/commerce/webhook`,
      }),
    });
    const providerData = await providerResponse.json().catch(() => ({}));
    if (providerResponse.ok && pickCheckoutUrl(providerData, mpConfig.sandbox)) {
      return { checkoutUrl: pickCheckoutUrl(providerData, mpConfig.sandbox), preferenceId: String(providerData.id) };
    }
    console.error('[Store Checkout Preference]', providerResponse.status, providerData?.message || '');
  } catch (err) {
    console.error('[Store Checkout Preference Error]', err.message || err);
  }
  return { checkoutUrl: null, preferenceId: null };
}

// Aplica o resultado do estorno nos três lados (pedido da loja, pedido
// comercial, fatura) e avisa o cliente. Usado pelo cancelamento do Admin,
// Query opcional dentro de transação: .catch() sozinho NÃO basta — uma
// falha aborta a transação inteira (25P02) e o COMMIT vira rollback
// silencioso (estorno "aplicado" na resposta, pedido intacto no banco).
// SAVEPOINT isola a falha opcional do restante da transação.
let txSavepointSeq = 0;
async function tryQueryTx(client, sql, params) {
  txSavepointSeq += 1;
  const sp = `sp_try_${txSavepointSeq}`;
  await client.query(`SAVEPOINT ${sp}`);
  try {
    const result = await client.query(sql, params);
    await client.query(`RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch {
    await client.query(`ROLLBACK TO SAVEPOINT ${sp}`).catch(() => undefined);
    await client.query(`RELEASE SAVEPOINT ${sp}`).catch(() => undefined);
    return { rows: [] };
  }
}

// pela rota de refund e pelo webhook refunded/chargeback.
async function applySupplierOrderRefund(client, { supplierOrder, refundStatus, refundProviderId = null, reason = null, notify = true }) {
  const paymentStatus = refundStatus === 'estornado' || refundStatus === 'chargeback' ? 'estornado' : 'pendente_manual';
  const updated = await client.query(
    `UPDATE public.supplier_orders
     SET payment_status = $2, refund_status = $3,
         refund_provider_id = COALESCE($4, refund_provider_id),
         refund_requested_at = COALESCE(refund_requested_at, NOW()),
         refunded_at = CASE WHEN $3 IN ('estornado', 'chargeback') THEN COALESCE(refunded_at, NOW()) ELSE refunded_at END,
         cancel_reason = COALESCE($5, cancel_reason),
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [supplierOrder.id, paymentStatus, refundStatus, refundProviderId, reason],
  );
  if (paymentStatus === 'estornado') {
    await tryQueryTx(client,
      `UPDATE public.commercial_orders SET status = 'refunded', updated_at = NOW() WHERE id = $1`,
      [supplierOrder.commercial_order_id],
    );
    await tryQueryTx(client,
      `UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`,
      [supplierOrder.commercial_order_id],
    );
  }
  if (notify && supplierOrder.user_id) {
    await tryQueryTx(client,
      `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,$2,$3,'payment')`,
      [supplierOrder.user_id,
        paymentStatus === 'estornado' ? 'Estorno confirmado' : 'Estorno em andamento',
        paymentStatus === 'estornado'
          ? `O valor do pedido ${supplierOrder.public_code} foi estornado para a forma de pagamento original.`
          : `O pedido ${supplierOrder.public_code} foi cancelado e o estorno está sendo processado pela equipe Nextia.`],
    );
  }
  return updated.rows[0] || supplierOrder;
}

// B-07: bot (requires_site) só vende para quem tem site Nextia, demonstração
// ativa ou contrato de plano — nunca "ativo sem efeito" para quem não tem.
async function userHasNextiaSiteOrContract(client, userId) {
  const site = await client.query(
    `SELECT si.id FROM public.site_instances si
     JOIN public.organization_members m
       ON m.organization_id = si.organization_id AND m.user_id = $1 AND m.status = 'active'
     LIMIT 1`,
    [userId],
  ).catch(() => ({ rows: [] }));
  if (site.rows[0]) return true;
  const preview = await client.query(
    `SELECT id FROM public.acquisition_preview_projects
     WHERE owner_user_id = $1 AND demo_status IN ('active', 'published')
       AND (expires_at IS NULL OR expires_at > NOW())
     LIMIT 1`,
    [userId],
  ).catch(() => ({ rows: [] }));
  if (preview.rows[0]) return true;
  const contract = await client.query(
    `SELECT id FROM public.commercial_plan_contracts
     WHERE user_id = $1 AND status NOT IN ('failed', 'cancelled') LIMIT 1`,
    [userId],
  ).catch(() => ({ rows: [] }));
  return Boolean(contract.rows[0]);
}

async function siteInstanceHasContentColumns(client) {
  if (!siteInstanceContentColumnsPromise) {
    siteInstanceContentColumnsPromise = client.query(
      `SELECT COUNT(*)::int AS total FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'site_instances'
         AND column_name IN ('template_slug', 'content')`,
    ).then((result) => Number(result.rows[0]?.total || 0) === 2)
      .catch(() => false);
  }
  return siteInstanceContentColumnsPromise;
}

// Resolve o site do cliente: prévia (demo) do dono + site_instances ligado.
// Retorna {preview, siteInstance, source} ou null quando não há demo/site.
async function resolveClientSite(client, userId) {
  const result = await client.query(
    `SELECT p.id AS preview_id, p.share_key, p.business_name AS preview_business_name,
            p.segment_slug AS preview_segment_slug, p.template_slug AS preview_template_slug, p.theme,
            p.content AS preview_content, p.revision, p.expires_at, p.demo_status,
            si.id AS site_id, si.lifecycle_status, si.content_revision,
            si.business_name AS site_business_name, si.segment_slug AS site_segment_slug,
            si.template_slug AS site_template_slug, si.selected_plan_id, si.demo_expires_at,
            si.theme AS site_theme, si.organization_id, si.public_key,
            sc.content AS canonical_content
     FROM public.acquisition_preview_projects p
     LEFT JOIN public.site_instances si ON si.acquisition_preview_id = p.id
     LEFT JOIN public.site_content sc ON sc.site_id = si.id
     WHERE p.owner_user_id = $1
     ORDER BY p.created_at DESC LIMIT 1`,
    [userId],
  ).catch(() => ({ rows: [] }));
  const row = result.rows[0];
  if (!row) return null;
  const preview = {
    id: row.preview_id,
    share_key: row.share_key,
    business_name: row.preview_business_name,
    segment_slug: row.preview_segment_slug,
    template_slug: row.preview_template_slug,
    theme: row.theme || {},
    content: row.preview_content || {},
    revision: row.revision,
    expires_at: row.expires_at,
    demo_status: row.demo_status,
  };
  let siteInstance = null;
  if (row.site_id) {
    siteInstance = {
      id: row.site_id,
      lifecycle_status: row.lifecycle_status,
      content_revision: row.content_revision,
      business_name: row.site_business_name,
      segment_slug: row.site_segment_slug,
      template_slug: row.site_template_slug,
      selected_plan_id: row.selected_plan_id,
      demo_expires_at: row.demo_expires_at,
      theme: row.site_theme || {},
      organization_id: row.organization_id,
      public_key: row.public_key,
      acquisition_preview_id: row.preview_id,
      // Fonte única: site_content (a que o público lê). Espelhos só fallback.
      content: (row.canonical_content && Object.keys(row.canonical_content).length > 0)
        ? row.canonical_content : null,
    };
  }
  return { preview, siteInstance, source: resolveSiteSource(siteInstance, preview) };
}

// Logo cadastrada no site Nextia do cliente (content.logoUrl).
function clientSiteLogoUrl(resolved) {
  if (!resolved) return '';
  const { preview, siteInstance } = resolved;
  const content = siteInstance?.content || preview?.content;
  return String(content?.logoUrl || '').trim();
}

async function serializeClientSite(client, resolved, { userId = null } = {}) {
  const { preview, siteInstance } = resolved;
  const lifecycle = siteInstance?.lifecycle_status || 'demo';
  const isActiveSite = lifecycle === 'active';
  const templateSlug = siteInstance?.template_slug || preview.template_slug || null;
  let template = null;
  if (templateSlug) {
    const templateResult = await client.query('SELECT * FROM public.site_templates WHERE slug = $1', [templateSlug]);
    if (templateResult.rows[0]) template = serializeSiteTemplate(templateResult.rows[0]);
  }
  const storedContent = siteInstance?.content || preview.content;
  let subdomain = null;
  let modules = [];
  if (siteInstance?.id) {
    const domain = (await client.query(
      'SELECT subdomain,custom_domain,domain_status AS status FROM public.client_domains WHERE site_id=$1 ORDER BY created_at LIMIT 1',
      [siteInstance.id],
    ).catch(() => ({ rows: [] }))).rows[0] || null;
    subdomain = domain?.subdomain || null;
    if (!subdomain && isActiveSite && userId) {
      const repaired = await ensureClientSubdomain(client, {
        userId,
        site: { id: siteInstance.id, business_name: siteInstance.business_name || preview.business_name },
      }).catch(() => null);
      subdomain = repaired?.subdomain || null;
    }
    modules = (await client.query(
      'SELECT module_code AS code, enabled, source FROM public.site_modules WHERE site_id=$1 ORDER BY module_code',
      [siteInstance.id],
    ).catch(() => ({ rows: [] }))).rows;
  }
  const expiresAt = isActiveSite ? null : (siteInstance?.demo_expires_at || preview.expires_at || null);
  const demoExpired = !isActiveSite && expiresAt ? new Date(expiresAt).getTime() <= Date.now() : false;
  return {
    segmentSlug: siteInstance?.segment_slug || preview.segment_slug,
    templateSlug,
    template,
    businessName: siteInstance?.business_name || preview.business_name || '',
    content: normalizeSiteContentView(storedContent, siteInstance?.theme || preview.theme),
    status: isActiveSite ? 'ativo' : (lifecycle === 'suspended' ? 'suspenso' : (demoExpired ? 'demo_expirada' : 'demo')),
    lifecycleStatus: lifecycle,
    planId: siteInstance?.selected_plan_id || null,
    demoUrl: preview.share_key ? `/demonstracao/${preview.share_key}` : null,
    publicUrl: subdomain ? `https://${subdomain}.nextia.dev.br` : (preview.share_key ? `/demonstracao/${preview.share_key}` : null),
    subdomain,
    subdomainUrl: subdomain ? `https://${subdomain}.nextia.dev.br` : null,
    modules,
    expiresAt,
    demoExpired,
    siteId: siteInstance?.id || null,
    shareKey: preview.share_key || null,
    publicKey: siteInstance?.public_key || preview.share_key || null,
  };
}

// Lista fechada e autoritativa dos opcionais exibidos pelos modelos comerciais.
// O fallback mantém o checkout funcional enquanto o catálogo administrativo é ampliado.
const OPTIONAL_PRICES = {
  'opt-checkout-integrado': { monthly: 7900, activation: 0 },
  'opt-calculo-frete': { monthly: 3900, activation: 0 },
  'opt-cupons-whatsapp': { monthly: 1900, activation: 0 },
  'opt-estoque-real': { monthly: 4900, activation: 0 },
  'opt-moedas-idiomas': { monthly: 0, activation: 19900 },
  'opt-chatbot': { monthly: 4900, activation: 0 },
  'opt-reservas': { monthly: 2900, activation: 0 },
  'opt-delivery': { monthly: 8900, activation: 0 },
  'opt-pdv': { monthly: 9900, activation: 0 },
  'opt-fidelidade': { monthly: 3900, activation: 0 },
  'opt-idiomas': { monthly: 0, activation: 19900 },
  'opt-fotos': { monthly: 0, activation: 29900 },
  'opt-agendamento-salao': { monthly: 2900, activation: 0 },
  'opt-lembrete-whatsapp': { monthly: 3900, activation: 0 },
  'opt-fidelidade-salao': { monthly: 3900, activation: 0 },
  'opt-galeria-trabalhos': { monthly: 1900, activation: 0 },
  'opt-fotos-salao': { monthly: 0, activation: 29900 },
  'opt-portal-cliente': { monthly: 5900, activation: 0 },
  'opt-consulta-processual': { monthly: 4900, activation: 0 },
  'opt-assinatura-digital': { monthly: 2900, activation: 0 },
  'opt-upload-seguro': { monthly: 1900, activation: 0 },
  'opt-agendamento-consultas': { monthly: 2900, activation: 0 },
  'opt-agendamento-clinica': { monthly: 2900, activation: 0 },
  'opt-prontuario-eletronico': { monthly: 4900, activation: 0 },
  'opt-teleconsulta': { monthly: 6900, activation: 0 },
  'opt-area-paciente': { monthly: 3900, activation: 0 },
  'opt-receitas-digitais': { monthly: 2900, activation: 0 },
  'opt-portal-contabil': { monthly: 5900, activation: 0 },
  'opt-armazenamento-xml': { monthly: 3900, activation: 0 },
  'opt-assinatura-contabil': { monthly: 2900, activation: 0 },
  'opt-upload-contabil': { monthly: 1900, activation: 0 },
  'opt-integracao-dominio': { monthly: 8900, activation: 0 },
  'opt-area-restrita-contabil': { monthly: 4900, activation: 0 },
  'opt-backup-nuvem': { monthly: 2900, activation: 0 },
  'opt-orcamento-whatsapp': { monthly: 1900, activation: 0 },
  'opt-acompanhamento-os': { monthly: 3900, activation: 0 },
  'opt-historico-veiculo': { monthly: 2900, activation: 0 },
  'opt-portal-corretor': { monthly: 6900, activation: 0 },
  'opt-crm-imobiliario': { monthly: 9900, activation: 0 },
  'opt-tour-360-premium': { monthly: 0, activation: 29900 },
  'opt-zap-vivareal': { monthly: 8900, activation: 0 },
  'opt-olx-imoveis': { monthly: 4900, activation: 0 },
  'opt-captacao-auto': { monthly: 5900, activation: 0 },
  'opt-avaliacao-online': { monthly: 3900, activation: 0 },
  'opt-simulador-avancado': { monthly: 2900, activation: 0 },
  'opt-assinatura-propostas': { monthly: 3900, activation: 0 },
  'opt-area-cliente-proprietario': { monthly: 6900, activation: 0 },
  'opt-comparador-favoritos': { monthly: 1900, activation: 0 },
  'opt-alertas-imoveis': { monthly: 2900, activation: 0 },
  'opt-rd-meta-google': { monthly: 7900, activation: 0 },
  'opt-chatbot-imobiliario': { monthly: 4900, activation: 0 },
  'bio-advanced-customization': { monthly: 0, activation: 14900 },
  'bio-expanded-catalog': { monthly: 3900, activation: 0 },
  'bio-assisted-setup': { monthly: 0, activation: 12900 },
  'bio-ai-whatsapp': { monthly: 19900, activation: 0 },
};

function addonDisplayName(code) {
  return code.replace(/^opt-/, '').split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

function isWithinSupportBusinessHours(settings, now = new Date()) {
  if (!settings.business_hours_only) return true;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: settings.timezone || 'America/Sao_Paulo',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  if (value.weekday === 'Sat' || value.weekday === 'Sun') return false;
  const current = `${value.hour}:${value.minute}`;
  const start = String(settings.business_hours_start || '08:00').slice(0, 5);
  const end = String(settings.business_hours_end || '18:00').slice(0, 5);
  return current >= start && current < end;
}

async function recordSupportAiDecision(client, ticketId, decision, metadata = {}) {
  await client.query(
    `UPDATE public.support_tickets SET ai_last_decision=$2,ai_last_decision_at=NOW() WHERE id=$1`,
    [ticketId, decision],
  );
  await client.query(
    `INSERT INTO public.audit_log(action,entity_type,entity_id,metadata)
     VALUES('support.ai_auto_reply.decision','support_ticket',$1,$2)`,
    [ticketId, JSON.stringify({ decision, ...metadata })],
  ).catch(() => undefined);
}

async function tryAutomaticSupportReply(client, ticketId) {
  try {
    const settings = (await client.query(`SELECT * FROM public.support_ai_settings WHERE singleton=TRUE`)).rows[0];
    if (!settings || settings.mode !== 'auto') {
      await recordSupportAiDecision(client, ticketId, 'mode_not_auto', { mode: settings?.mode || 'unset' });
      return { status: 'disabled' };
    }
    const ticket = (await client.query(
      `SELECT id,name,company,subject,message,status,priority,service_slug,service_category,service_mode,
              created_at,ai_paused,ai_auto_reply_count
       FROM public.support_tickets WHERE id=$1`,
      [ticketId],
    )).rows[0];
    if (!ticket) return { status: 'missing' };
    if (ticket.status === 'fechado' || ticket.ai_paused) {
      await recordSupportAiDecision(client, ticketId, 'paused', { status: ticket.status });
      return { status: 'paused' };
    }
    if (Number(ticket.ai_auto_reply_count) >= Number(settings.max_auto_replies)) {
      await recordSupportAiDecision(client, ticketId, 'max_replies_reached');
      return { status: 'max_replies_reached' };
    }
    if (!isWithinSupportBusinessHours(settings)) {
      await recordSupportAiDecision(client, ticketId, 'outside_business_hours');
      return { status: 'outside_business_hours' };
    }
    const messages = (await client.query(
      `SELECT sender_role,sender_name,message,created_at FROM public.ticket_messages
       WHERE ticket_id=$1 ORDER BY created_at DESC,id DESC LIMIT 20`,
      [ticketId],
    )).rows.reverse();
    if (messages.at(-1)?.sender_role !== 'client') {
      await recordSupportAiDecision(client, ticketId, 'not_client_message', { lastSender: messages.at(-1)?.sender_role || null });
      return { status: 'not_client_message' };
    }

    let replyText = '';
    let confidence = 0.9;
    let aiRunId = null;

    try {
      const generated = await new AIService(client).generate({
        purpose: 'support_reply_draft',
        contextOverride: {
          ticket: {
            customerName: ticket.name,
            company: ticket.company,
            subject: ticket.subject,
            initialMessage: ticket.message,
            status: ticket.status,
            priority: ticket.priority,
            service: ticket.service_slug,
            category: ticket.service_category,
            serviceMode: ticket.service_mode,
            createdAt: ticket.created_at,
          },
          conversation: messages,
          instruction: 'Responda diretamente ao cliente com cordialidade, acolhimento e clareza. Confirme o recebimento das informações e indique que a equipe técnica/comercial foi notificada.',
        },
        entityType: 'support_ticket',
        entityId: ticketId,
        maxTokens: 700,
      });
      const result = generated.result;
      confidence = Number(result.confidence || 0.85);
      aiRunId = generated.aiRunId;
      if (result.reply && typeof result.reply === 'string' && result.reply.trim().length > 10) {
        replyText = result.reply.trim();
      }
    } catch (aiGenError) {
      console.warn('[SUPPORT_AI_FALLBACK_TRIGGERED]', ticketId, String(aiGenError?.message || aiGenError));
    }

    if (!replyText) {
      const customerFirstName = String(ticket.name || '').split(' ')[0] || 'Cliente';
      replyText = `Olá, ${customerFirstName}! Recebemos sua mensagem sobre "${ticket.subject || 'suporte'}". Nossa equipe já foi notificada e estamos analisando as informações para te atender com agilidade. Se tiver novas observações, pode enviar por aqui.`;
    }

    await client.query('BEGIN');
    try {
      const locked = (await client.query(
        `SELECT status,ai_paused,ai_auto_reply_count FROM public.support_tickets WHERE id=$1 FOR UPDATE`,
        [ticketId],
      )).rows[0];
      const latest = (await client.query(
        `SELECT sender_role FROM public.ticket_messages WHERE ticket_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`,
        [ticketId],
      )).rows[0];
      if (!locked || locked.status === 'fechado' || locked.ai_paused || latest?.sender_role !== 'client'
          || Number(locked.ai_auto_reply_count) >= Number(settings.max_auto_replies)) {
        await client.query('ROLLBACK');
        return { status: 'state_changed' };
      }
      const message = (await client.query(
        `INSERT INTO public.ticket_messages(id,ticket_id,sender_role,message,sender_name)
         VALUES($1,$2,'admin',$3,'Nia · IA de Suporte')
         RETURNING id,sender_role,message,created_at,sender_name`,
        [randomUUID(), ticketId, replyText],
      )).rows[0];
      await client.query(
        `UPDATE public.support_tickets SET status='respondido',resolved_at=NULL,
         ai_auto_reply_count=ai_auto_reply_count+1,ai_last_decision='replied',ai_last_decision_at=NOW() WHERE id=$1`,
        [ticketId],
      );
      await client.query(
        `INSERT INTO public.audit_log(action,entity_type,entity_id,metadata)
         VALUES('support.ai_auto_reply.sent','support_ticket',$1,$2)`,
        [ticketId, JSON.stringify({ confidence, aiRunId })],
      );
      await client.query('COMMIT');
      return { status: 'replied', message };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } catch (error) {
    console.error('[SUPPORT_AI_AUTO_REPLY]', ticketId, error);
    await recordSupportAiDecision(client, ticketId, `error:${error.code || 'unknown'}`).catch(() => undefined);
    return { status: 'error' };
  }
}

async function processPendingSupportAutoReplies(client, limit = 10) {
  const settings = (await client.query(`SELECT mode FROM public.support_ai_settings WHERE singleton=TRUE`)).rows[0];
  if (settings?.mode !== 'auto') return { processed: 0, replied: 0, results: [] };
  const pending = await client.query(
    `SELECT t.id
     FROM public.support_tickets t
     JOIN LATERAL (
       SELECT sender_role FROM public.ticket_messages
       WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1
     ) latest ON TRUE
     WHERE t.status<>'fechado' AND t.ai_paused=FALSE
       AND latest.sender_role='client'
       AND t.ai_auto_reply_count < (SELECT max_auto_replies FROM public.support_ai_settings WHERE singleton=TRUE)
       AND (t.ai_last_decision IS NULL OR t.ai_last_decision='outside_business_hours' OR t.ai_last_decision='mode_not_auto' OR t.ai_last_decision LIKE 'error:%')
     ORDER BY t.ai_last_decision_at NULLS FIRST,t.created_at
     LIMIT $1`,
    [Math.max(1, Math.min(25, Number(limit) || 10))],
  );
  const results = [];
  for (const ticket of pending.rows) {
    results.push({ ticketId: ticket.id, ...(await tryAutomaticSupportReply(client, ticket.id)) });
  }
  return { processed: results.length, replied: results.filter((item) => item.status === 'replied').length, results };
}

async function calculateCommercialSelection(client, { serviceSlug, planId, templateId, addonCodes = [], domain, billingCycle = 'monthly' }) {
  const normalizedServiceSlug = String(serviceSlug || '').trim();
  if (!normalizedServiceSlug) throw httpError(400, 'Serviço obrigatório.', 'SERVICE_REQUIRED');
  const normalizedBillingCycle = String(billingCycle || 'monthly').toLowerCase() === 'annual' ? 'annual' : 'monthly';
  if (normalizedBillingCycle === 'annual' && normalizedServiceSlug !== 'nextia-bio') {
    throw httpError(400, 'O ciclo anual está disponível apenas para o Nextia Bio.', 'BILLING_CYCLE_NOT_AVAILABLE');
  }
  const sRes = await client.query(
    `SELECT slug, name, category, price_cents, recurring FROM public.commercial_services WHERE slug = $1 AND active = TRUE`,
    [normalizedServiceSlug]
  );
  const service = sRes.rows[0];
  if (!service) throw httpError(404, 'Serviço inexistente ou indisponível.', 'SERVICE_NOT_FOUND');

  let plan = null;
  if (planId) {
    const normalizedPlanId = String(planId).toLowerCase();
    if (normalizedPlanId === 'salao') {
      // Oferta do nicho salões (R$ 49/mês + R$ 197): não é plano do catálogo
      // comercial; é resolvida da oferta do segmento para a demonstração
      // interna da loja ativar no checkout existente.
      if (service.slug !== 'sites-prontos') throw httpError(400, 'Plano inexistente ou indisponível.', 'PLAN_NOT_FOUND');
      const salaoRes = await client.query(
        `SELECT id, name, monthly_amount_cents AS monthly, activation_amount_cents AS activation, annual_monthly_amount_cents FROM public.commercial_plans WHERE id = 'salao' AND active = TRUE`,
      );
      if (salaoRes.rows[0]) {
        plan = salaoRes.rows[0];
      } else {
        const offer = (await client.query("SELECT offer_monthly_cents, offer_activation_cents FROM public.store_segments WHERE slug='saloes' LIMIT 1").catch(() => ({ rows: [] }))).rows[0];
        plan = {
          id: 'salao',
          name: 'Site de Salão',
          monthly: Number(offer?.offer_monthly_cents) || 4900,
          activation: Number(offer?.offer_activation_cents) || 19700,
          annual_monthly_amount_cents: null,
        };
      }
    } else {
      const pRes = await client.query(
        `SELECT id, name, monthly_amount_cents AS monthly, activation_amount_cents AS activation, annual_monthly_amount_cents FROM public.commercial_plans WHERE id = $1 AND active = TRUE`,
        [normalizedPlanId]
      );
      plan = pRes.rows[0];
      if (!plan) throw httpError(400, 'Plano inexistente ou indisponível.', 'PLAN_NOT_FOUND');
    }
  }

  let template = null;
  if (templateId) {
    const tRes = await client.query(
      `SELECT id, slug, service_slug, name, price_cents, activation_fee_cents FROM public.commercial_store_templates WHERE (id = $1 OR slug = $1) AND active = TRUE`,
      [templateId]
    );
    template = tRes.rows[0];
    if (!template) {
      // Modelo da loja (site_templates): é o modelo visual escolhido na
      // vitrine/demonstração. Não tem preço próprio — quem precifica é o
      // plano; o slug fica registrado no pedido/ativação.
      const storeTemplateRes = await client.query(
        `SELECT slug, name, segment_slug FROM public.site_templates WHERE slug = $1 AND active = TRUE`,
        [templateId]
      ).catch(() => ({ rows: [] }));
      const storeTemplate = storeTemplateRes.rows[0];
      if (storeTemplate) {
        template = { id: storeTemplate.slug, slug: storeTemplate.slug, name: storeTemplate.name, service_slug: service.slug, price_cents: 0, activation_fee_cents: 0, storeTemplate: true, segmentSlug: storeTemplate.segment_slug };
      }
    }
    if (!template) throw httpError(400, 'Modelo inexistente ou indisponível.', 'TEMPLATE_NOT_FOUND');
    if (!['lojas-virtuais', 'sites-prontos', 'sites', 'landing-pages'].includes(service.slug)) {
      throw httpError(400, 'Este serviço não aceita modelo visual.', 'INCOMPATIBLE_TEMPLATE');
    }
    if (template.service_slug && template.service_slug !== service.slug) {
      throw httpError(400, 'O modelo selecionado não pertence a este serviço.', 'INCOMPATIBLE_TEMPLATE');
    }
  }

  const oneTimeItems = [];
  const monthlyItems = [];

  const useTemplatePricing = Boolean(template && !template.storeTemplate && (!plan || plan.id === 'pro'));
  const baseActivation = useTemplatePricing
    ? template.activation_fee_cents
    : plan
      ? plan.activation
      : (service.price_cents || 19700);
  const baseMonthly = useTemplatePricing
    ? template.price_cents
    : plan
      ? plan.monthly
      : 0;

  const serviceTitle = service.name || service.slug;
  const templateTitle = template?.name ? ` (${template.name})` : '';
  const planTitle = plan?.name ? ` — Plano ${plan.name}` : '';

  oneTimeItems.push({
    code: plan ? `activation-${plan.id}` : 'activation-base',
    name: `${serviceTitle}${templateTitle}${planTitle} — Ativação`,
    amountCents: baseActivation,
    billingCycle: 'one_time'
  });

  const recurring = recurringTerms({
    billingCycle: normalizedBillingCycle,
    monthlyCents: baseMonthly,
    annualMonthly: plan ? annualMonthlyCents(plan) : 0,
  });
  if (baseMonthly > 0 && (service.recurring || plan || template)) {
    if (recurring.billingCycle === 'annual') {
      monthlyItems.push({
        code: plan ? `plan-${plan.id}-annual` : 'plan-base-annual',
        name: `${serviceTitle}${templateTitle}${planTitle} — Plano anual (12 × ${formatBrlCents(recurring.monthlyEquivalentCents)})`,
        amountCents: recurring.periodAmountCents,
        billingCycle: 'annual'
      });
    } else {
      monthlyItems.push({
        code: plan ? `plan-${plan.id}` : 'plan-base',
        name: `${serviceTitle}${templateTitle}${planTitle} — Mensalidade`,
        amountCents: baseMonthly,
        billingCycle: 'monthly'
      });
    }
  }

  if (domain && domain.name && String(domain.name).trim()) {
    const dName = normalizeDomainName(domain.name);
    const domainMode = String(domain.mode || 'connect').toLowerCase();
    if (!['register', 'connect', 'transfer'].includes(domainMode)) {
      throw httpError(400, 'Modalidade de domínio inválida.', 'INVALID_DOMAIN_MODE');
    }
    const isRegister = domainMode === 'register';
    if (isRegister) {
      const domainAddon = (await client.query(
        `SELECT code, name, amount_cents, billing_cycle
         FROM public.commercial_addons
         WHERE code = 'domain-registration' AND active = TRUE
         LIMIT 1`,
      )).rows[0];
      if (!domainAddon) {
        throw httpError(409, 'O valor de registro de domínio não está configurado no catálogo comercial.', 'DOMAIN_PRICE_NOT_CONFIGURED');
      }
      oneTimeItems.push({
        code: domainAddon.code,
        name: `Registro de domínio (${dName}) — 1 ano`,
        amountCents: Number(domainAddon.amount_cents),
        billingCycle: domainAddon.billing_cycle
      });
    } else {
      oneTimeItems.push({
        code: 'domain-connect',
        name: `Apontamento de domínio existente (${dName})`,
        amountCents: 0,
        billingCycle: 'one_time'
      });
    }
  }

  const requestedAddonCodes = [...new Set(Array.isArray(addonCodes) ? addonCodes.map((code) => String(code).trim()).filter(Boolean) : [])]
    .filter((code) => code !== 'domain-registration');
  if (requestedAddonCodes.length > 0) {
    const aRes = await client.query(
      `SELECT code, name, amount_cents, billing_cycle FROM public.commercial_addons WHERE code = ANY($1) AND active = TRUE`,
      [requestedAddonCodes]
    );
    const addonsByCode = new Map(aRes.rows.map((addon) => [addon.code, addon]));
    for (const code of requestedAddonCodes) {
      const fallback = Object.hasOwn(OPTIONAL_PRICES, code) ? OPTIONAL_PRICES[code] : null;
      const addon = addonsByCode.get(code) || (fallback ? {
        code,
        name: addonDisplayName(code),
        amount_cents: fallback.monthly || fallback.activation,
        billing_cycle: fallback.monthly > 0 ? 'monthly' : 'one_time',
      } : null);
      if (!addon) throw httpError(400, 'Um ou mais opcionais são inválidos ou indisponíveis.', 'ADDON_NOT_FOUND');
      const item = {
        code: addon.code,
        name: addon.name,
        amountCents: addon.amount_cents,
        billingCycle: addon.billing_cycle
      };
      if (addon.billing_cycle === 'monthly') {
        monthlyItems.push(item);
      } else {
        oneTimeItems.push(item);
      }
    }
  }

  const oneTimeTotalCents = oneTimeItems.reduce((sum, item) => sum + item.amountCents, 0);
  const monthlyAddonsCents = monthlyItems
    .filter((item) => item.billingCycle === 'monthly' && !item.code.startsWith('plan-'))
    .reduce((sum, item) => sum + item.amountCents, 0);
  // monthlyTotalCents é o equivalente mensal (exibição/MRR); o valor cobrado
  // por período vai em recurring.periodAmountCents (anual = 12 × equivalente).
  const monthlyTotalCents = (recurring.periodAmountCents > 0 ? recurring.monthlyEquivalentCents : 0) + monthlyAddonsCents;
  const recurringFinal = {
    ...recurring,
    monthlyEquivalentCents: monthlyTotalCents,
    periodAmountCents: recurring.periodAmountCents > 0
      ? recurring.periodAmountCents + monthlyAddonsCents * recurring.periodMonths
      : 0,
  };

  return {
    service,
    plan,
    template,
    oneTimeItems,
    monthlyItems,
    oneTimeTotalCents,
    monthlyTotalCents,
    billingCycle: recurringFinal.billingCycle,
    recurring: recurringFinal
  };
}

function formatBrlCents(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Processa um pagamento de pedido comercial (webhook ou reconciliação).
// Idempotente: pedido já pago retorna already_processed sem efeitos novos.
async function processOrderPayment(client, { providerData, resourceId, eventType, externalReference }) {
const orderId = externalReference.slice(6);
const approved = eventType === 'payment' ? providerData.status === 'approved' : providerData.status === 'authorized';

// A loja (parceiros) usa este mesmo processamento; garante as tabelas dela
// sem derrubar o pagamento dos demais pedidos se algo falhar aqui.
await ensureStoreSchema(client).catch((schemaError) => console.error('[Store Schema]', schemaError.message || schemaError));

await client.query('BEGIN');
try {
  const orderResult = await client.query('SELECT * FROM public.commercial_orders WHERE id = $1 FOR UPDATE', [orderId]);
  const order = orderResult.rows[0];
  if (!order) {
    await client.query('COMMIT');
    return { status: 'ignored', reason: 'order_not_found' };
  }
  // Loja Virtual: estorno/chargeback de pedido já pago precisa
  // espelhar no ledger do lojista mesmo com o pedido "já processado".
  const isLojaVirtualOrder = String(order.item_id || '').startsWith('loja-virtual:');
  if (isLojaVirtualOrder && eventType === 'payment'
    && ['refunded', 'charged_back', 'partially_refunded', 'approved'].includes(providerData.status)
    && (providerData.status !== 'approved' || ['paid', 'refunded'].includes(order.status))) {
    // Aprovado com pedido já pago = disputa vencida (reversão do
    // chargeback) ou webhook repetido (idempotente no espelho).
    const mirror = await handleVirtualStoreMpPaymentUpdate(client, {
      commercialOrderId: order.id,
      providerData,
      paymentId: providerData.id ? String(providerData.id) : resourceId,
    });
    if (['refunded', 'charged_back'].includes(providerData.status) && order.status !== 'refunded') {
      await client.query(
        "UPDATE public.commercial_orders SET status = 'refunded', updated_at = NOW() WHERE id = $1",
        [order.id],
      );
      await tryQueryTx(client,
        "UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1",
        [order.id],
      );
    }
    await client.query('COMMIT');
    return { status: 'processed', engagementId: order.engagement_id || null, lojaVirtual: mirror };
  }
  // G3: estorno/chargeback de produto/premium (e serviço próprio) precisa
  // espelhar no pedido mesmo com o pedido comercial já "pago" — antes caía
  // em already_processed e o pedido seguia recebido/pago.
  if (eventType === 'payment' && ['refunded', 'charged_back'].includes(providerData.status)
    && !isLojaVirtualOrder) {
    const refundStatus = providerData.status === 'charged_back' ? 'chargeback' : 'estornado';
    let mirrored = false;
    if (order.item_type === 'partner_product') {
      const supplierResult = await tryQueryTx(client,
        'SELECT * FROM public.supplier_orders WHERE commercial_order_id = $1 FOR UPDATE',
        [order.id],
      );
      const supplierOrder = supplierResult.rows[0];
      if (supplierOrder && supplierOrder.payment_status !== 'estornado') {
        await client.query(
          `UPDATE public.supplier_orders
           SET status = CASE WHEN status = 'entregue' THEN status ELSE 'cancelado' END,
               cancelled_at = CASE WHEN status = 'entregue' THEN cancelled_at ELSE COALESCE(cancelled_at, NOW()) END,
               status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb,
               updated_at = NOW()
           WHERE id = $1`,
          [supplierOrder.id, JSON.stringify([{ status: 'cancelado', at: new Date().toISOString(), by: 'webhook', reason: refundStatus }])],
        );
        await applySupplierOrderRefund(client, {
          supplierOrder, refundStatus, reason: `webhook_${providerData.status}`,
        });
        mirrored = true;
      }
    } else if (order.item_type === 'own_service') {
      const ownUpdated = await tryQueryTx(client,
        `UPDATE public.own_service_orders
         SET payment_status = 'estornado', refund_status = 'estornado',
             refund_requested_at = COALESCE(refund_requested_at, NOW()), updated_at = NOW()
         WHERE commercial_order_id = $1 AND payment_status <> 'estornado'
         RETURNING id`,
        [order.id],
      );
      mirrored = ownUpdated.rows.length > 0;
    }
    if (order.status !== 'refunded') {
      await client.query(
        `UPDATE public.commercial_orders SET status = 'refunded', updated_at = NOW() WHERE id = $1`,
        [order.id],
      );
      await tryQueryTx(client,
        `UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`,
        [order.id],
      );
      mirrored = true;
    }
    await client.query('COMMIT');
    return {
      status: mirrored ? 'processed' : 'already_processed',
      engagementId: order.engagement_id || null,
      refunded: true,
      refundStatus,
    };
  }
  if (!shouldProcessOrderPayment(order.status)) {
    await client.query('COMMIT');
    return { status: 'already_processed', engagementId: order.engagement_id || null };
  }
  if (eventType === 'payment') {
    const amountCents = Math.round(Number(providerData.transaction_amount) * 100);
    if (providerData.currency_id !== (order.currency || 'BRL') || amountCents !== Number(order.total_cents ?? order.amount_cents)) {
      throw httpError(409, 'Valor ou moeda divergente no pedido comercial.', 'PAYMENT_AMOUNT_MISMATCH');
    }
  }

  await client.query(
    `UPDATE public.commercial_orders SET status = $2, provider_payment_id = $3,
       paid_at = CASE WHEN $2 IN ('paid','active') THEN COALESCE(paid_at, NOW()) ELSE paid_at END, updated_at = NOW()
     WHERE id = $1`,
    [orderId, approved ? 'paid' : 'payment_pending', resourceId],
  );

  const invoiceResult = await client.query('SELECT id FROM public.invoices WHERE order_id = $1 ORDER BY created_at LIMIT 1', [orderId]);
  const invoiceId = invoiceResult.rows[0]?.id || null;
  let paymentTransactionId = null;
  if (invoiceId) {
    await client.query(
      `UPDATE public.invoices SET status = $2, paid_at = CASE WHEN $2 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE paid_at END, updated_at = NOW()
       WHERE id = $1`,
      [invoiceId, approved ? 'paid' : 'pending'],
    );
    const paymentTransactionResult = await client.query(
      `INSERT INTO public.payment_transactions
        (invoice_id,user_id,provider,provider_transaction_id,amount_cents,currency,status,payment_method,metadata)
       VALUES ($1,$2,'mercadopago',$3,$4,$5,$6,$7,$8)
       ON CONFLICT (provider,provider_transaction_id) DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()
       RETURNING id`,
      [invoiceId, order.user_id, resourceId, Number(order.total_cents ?? order.amount_cents), order.currency || 'BRL', approved ? 'approved' : 'pending', providerData.payment_method_id || null, JSON.stringify({ providerStatus: providerData.status })],
    );
    paymentTransactionId = paymentTransactionResult.rows[0]?.id || null;
  }

  let engagementId = order.engagement_id;
  // Loja V2: add-ons pendentes ligados a este pedido (compra avulsa ou
  // add-ons de um pedido de plano). Pedido avulso de add-on não cria
  // engagement: ativa o add-on e recalcula o contrato do cliente.
  let pendingClientAddons = [];
  let addonStandaloneOrder = false;
  let addonRecalcInfo = null;
  if (order.item_type !== 'partner_product' && await clientAddonsTableExists(client)) {
    const pendingResult = await client.query(
      `SELECT * FROM public.client_addons WHERE order_id = $1 AND status = 'pendente' FOR UPDATE`,
      [orderId],
    );
    pendingClientAddons = pendingResult.rows;
    if (pendingClientAddons.length > 0) {
      const planContractResult = await client.query(
        'SELECT id FROM public.commercial_plan_contracts WHERE order_id = $1 LIMIT 1',
        [orderId],
      );
      addonStandaloneOrder = order.item_type !== 'own_service'
        && planContractResult.rows.length === 0
        && pendingClientAddons.some((addon) => addon.addon_code === order.item_id);
    }
  }
  if (order.item_type === 'partner_product') {
    // Loja (parceiros): pagamento confirmado libera o pedido para o
    // fornecedor; não cria engagement, projeto nem contrato de serviço.
    if (approved) {
      const supplierResult = await client.query(
        `UPDATE public.supplier_orders
         SET payment_status = 'pago', status = 'recebido', paid_at = COALESCE(paid_at, NOW()),
             status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
         WHERE commercial_order_id = $1 AND status = 'aguardando_pagamento'
         RETURNING id, public_code, product_name_snapshot, purchase_mode, customer_name`,
        [orderId, JSON.stringify([{ status: 'recebido', at: new Date().toISOString(), by: 'pagamento' }])],
      );
      const supplierOrder = supplierResult.rows[0];
      if (supplierOrder) {
        let subdomainNote = '';
        if (supplierOrder.purchase_mode === 'com-instalacao') {
          // A instalação nasce em subdomínio Nextia (seunegocio.nextia.dev.br)
          // reutilizando a plataforma de sites; o cliente já vê o site no ar.
          const base = slugifySubdomain(supplierOrder.customer_name);
          let subdomain = base;
          for (let attempt = 0; attempt < 5; attempt += 1) {
            const inserted = await client.query(
              `INSERT INTO public.client_domains (user_id, supplier_order_id, subdomain, domain_status, ssl_status)
               VALUES ($1,$2,$3,'subdominio_ativo','automatico')
               ON CONFLICT (subdomain) DO NOTHING
               RETURNING subdomain`,
              [order.user_id, supplierOrder.id, subdomain],
            ).catch(() => ({ rows: [] }));
            if (inserted.rows[0]) { subdomainNote = ` Seu site já nasce em ${subdomain}.nextia.dev.br.`; break; }
            subdomain = `${base}-${attempt + 2}`;
          }
        }
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type)
           VALUES ($1,'Pedido confirmado',$2,'payment')`,
          [order.user_id, `Pagamento confirmado! Seu pedido ${supplierOrder.public_code} (${supplierOrder.product_name_snapshot}) foi recebido e já entrou na fila de produção.${subdomainNote}`],
        );
      }
    } else {
      await client.query(
        `UPDATE public.supplier_orders SET payment_status = 'falhou', updated_at = NOW()
         WHERE commercial_order_id = $1 AND status = 'aguardando_pagamento'`,
        [orderId],
      );
    }
  } else if (order.item_type === 'own_service') {
    // Serviços próprios (Fiverr): pagamento confirmado libera a produção
    // (briefing já veio no pedido); recorrente cria a assinatura MP.
    if (approved) {
      const ownResult = await client.query(
        `UPDATE public.own_service_orders o
         SET payment_status = 'pago', status = 'briefing_recebido', paid_at = COALESCE(o.paid_at, NOW()),
             promised_delivery_at = COALESCE(o.promised_delivery_at, NOW() + (COALESCE(s.delivery_days, 5) || ' days')::interval),
             status_history = COALESCE(o.status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
         FROM public.own_services s
         WHERE s.id = o.own_service_id AND o.commercial_order_id = $1 AND o.status = 'aguardando_pagamento'
         RETURNING o.id, o.public_code, o.service_name_snapshot, o.billing_type, s.delivery_days`,
        [orderId, JSON.stringify([{ status: 'briefing_recebido', at: new Date().toISOString(), by: 'pagamento' }])],
      );
      const ownOrder = ownResult.rows[0];
      if (ownOrder) {
        // Bot de WhatsApp (B-07): ativa o add-on ligado ao pedido cobrado
        // só pela assinatura do serviço — sem somar no contrato do plano.
        if (pendingClientAddons.length > 0) {
          await syncOwnServiceAddons(client, {
            commercialOrderId: orderId, userId: order.user_id, clientStatus: 'active',
          });
        }
        if (ownOrder.billing_type === 'recurring') {
          const window = nextOwnServiceCycleWindow(new Date().toISOString());
          const subResult = await client.query(
            `UPDATE public.own_service_subscriptions
             SET status = 'aguardando_autorizacao', current_period_start = $2, current_period_end = $3,
                 next_billing_at = $3, updated_at = NOW()
             WHERE order_id = $1 AND status = 'aguardando_pagamento'
             RETURNING id`,
            [ownOrder.id, window.start, window.end],
          );
          const subscriptionId = subResult.rows[0]?.id;
          if (subscriptionId) {
            await client.query(
              `INSERT INTO public.own_service_cycles
                (subscription_id, order_id, user_id, cycle_number, period_start, period_end, status, payment_status, promised_delivery_at)
               VALUES ($1,$2,$3,1,$4,$5,'aguardando_producao','pago',$4::timestamptz + ($6 || ' days')::interval)
               ON CONFLICT (subscription_id, cycle_number) DO NOTHING`,
              [subscriptionId, ownOrder.id, order.user_id, window.start, window.end, String(Number(ownOrder.delivery_days || 5))],
            );
          }
        }
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type)
           VALUES ($1,'Serviço confirmado',$2,'payment')`,
          [order.user_id, ownOrder.billing_type === 'recurring'
            ? `Pagamento confirmado! Seu serviço ${ownOrder.public_code} (${ownOrder.service_name_snapshot}) entrou em produção. Autorize a mensalidade em Meus Serviços para manter o serviço ativo todo mês.`
            : `Pagamento confirmado! Seu serviço ${ownOrder.public_code} (${ownOrder.service_name_snapshot}) entrou em produção. Acompanhe a prévia em Meus Serviços.`],
        );
      }
    } else {
      await client.query(
        `UPDATE public.own_service_orders SET payment_status = 'falhou', updated_at = NOW()
         WHERE commercial_order_id = $1 AND status = 'aguardando_pagamento'`,
        [orderId],
      ).catch(() => undefined);
    }
  } else if (String(order.item_id || '').startsWith('loja-virtual:')) {
    // Loja Virtual: pagamento confirmado credita a carteira do dono (ledger
    // com taxa e liberação) e baixa estoque; não cria engagement.
    if (approved) {
      await handleVirtualStoreMpPaymentUpdate(client, {
        commercialOrderId: orderId,
        providerData,
        paymentId: resourceId,
      });
    } else {
      await client.query(
        `UPDATE public.virtual_store_orders SET payment_status = 'falhou', updated_at = NOW()
         WHERE commercial_order_id = $1 AND status = 'aguardando_pagamento'`,
        [orderId],
      ).catch(() => {});
    }
  } else if (String(order.item_id || '').startsWith('model-change:')) {
    // M1: diferença da troca de modelo paga → libera o avanço da licença.
    if (approved) {
      const supplierOrderId = String(order.item_id).slice('model-change:'.length);
      const updated = await client.query(
        `UPDATE public.supplier_orders
         SET model_change_status = 'aprovada', updated_at = NOW()
         WHERE id = $1 AND model_change_status = 'aguardando_diferenca'
         RETURNING public_code, product_name_snapshot`,
        [supplierOrderId],
      ).catch(() => ({ rows: [] }));
      if (updated.rows[0]) {
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type)
           VALUES ($1,'Diferença paga',$2,'payment')`,
          [order.user_id, `Diferença da troca de modelo paga! Seu pedido ${updated.rows[0].public_code} (${updated.rows[0].product_name_snapshot}) segue normalmente.`],
        ).catch(() => undefined);
      }
    }
  } else if (order.item_type === 'domain') {
    if (approved) {
      // Sem registrador automático: o pagamento confirmado cria a tarefa
      // manual do Antonio no Admin (registrar em nome do cliente → DNS → ativo).
      await client.query(
        `UPDATE public.client_domains
         SET domain_status = 'aguardando_registro', requested_at = COALESCE(requested_at, NOW()), updated_at = NOW()
         WHERE user_id = $1 AND custom_domain = $2`,
        [order.user_id, String(order.item_id || '').replace(/^domain:/, '')],
      ).catch(() => {});
      await client.query(
        `INSERT INTO public.notifications(user_id,title,message,type)
         VALUES ($1,'Domínio na fila de registro',$2,'payment')`,
        [order.user_id, 'Pagamento confirmado! Seu domínio entrou na fila de registro da equipe Nextia: registramos em seu nome, apontamos o DNS e ativamos o SSL. Acompanhe o status no painel Meu site.'],
      );
    }
  } else if (approved && addonStandaloneOrder) {
    // Compra avulsa de add-on: ativa, liga ao contrato vigente (se houver)
    // e recalcula o valor recorrente. Sem engagement/projeto.
    const targetContractResult = await client.query(
      `SELECT id FROM public.commercial_plan_contracts
       WHERE user_id = $1 AND status NOT IN ('failed', 'cancelled')
       ORDER BY created_at DESC LIMIT 1`,
      [order.user_id],
    );
    const targetContractId = targetContractResult.rows[0]?.id || null;
    const previousActiveMonthlyCents = targetContractId
      ? await sumActiveMonthlyAddonsCents(client, targetContractId)
      : 0;
    const activatedResult = await client.query(
      `UPDATE public.client_addons
       SET status = 'active', started_at = COALESCE(started_at, NOW()),
           current_period_end = CASE WHEN billing_cycle='monthly' THEN NOW() + INTERVAL '30 days' ELSE current_period_end END,
           next_billing_at = CASE WHEN billing_cycle='monthly' THEN NOW() + INTERVAL '30 days' ELSE next_billing_at END,
           contract_id = COALESCE(contract_id, $2), updated_at = NOW()
       WHERE order_id = $1 AND status = 'pendente'
       RETURNING *`,
      [orderId, targetContractId],
    );
    if (targetContractId && activatedResult.rows.some((addon) => addon.billing_cycle === 'monthly')) {
      addonRecalcInfo = await recalcContractAddons(client, targetContractId, { previousActiveMonthlyCents });
    }
    for (const activatedAddon of activatedResult.rows) {
      await applyAddonEffect(client, { userId: order.user_id, addonCode: activatedAddon.addon_code, clientStatus: 'active', clientAddonId: activatedAddon.id, addonName: activatedAddon.addon_name });
    }
    const activatedNames = activatedResult.rows.map((addon) => addon.addon_name || addon.addon_code).join(', ');
    if (activatedNames) {
      await client.query(
        `INSERT INTO public.notifications(user_id,title,message,type)
         VALUES ($1,'Add-on ativado',$2,'payment')`,
        [order.user_id, `Pagamento confirmado! O add-on ${activatedNames} já está ativo no seu site.`],
      );
    }
  } else if (approved) {
    const snapshot = order.store_snapshot || {};
    const serviceResult = await client.query('SELECT slug,name,category FROM public.commercial_services WHERE slug = $1', [order.item_id]);
    const service = serviceResult.rows[0] || { slug: order.item_id, name: snapshot.serviceName || order.item_name, category: 'digital' };
    const policyResult = await client.query(
      `SELECT * FROM public.service_workflow_policies WHERE service_slug = $1 ORDER BY version DESC LIMIT 1`,
      [service.slug],
    );
    const policy = policyResult.rows[0];
    if (!policy) throw httpError(409, `Workflow não configurado para ${service.slug}.`, 'WORKFLOW_NOT_CONFIGURED');

    const engagementResult = await client.query(
      `INSERT INTO public.service_engagements
        (public_code,user_id,service_slug,service_name_snapshot,service_category,segment_slug,segment_name_snapshot,
         template_id,template_slug_snapshot,template_name_snapshot,plan_id,plan_name_snapshot,workflow_key,workflow_version,
         execution_mode,status,source_kind,source_order_id,activation_amount_cents,monthly_amount_cents,currency,activated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'awaiting_onboarding','order',$16,$17,$18,$19,NOW())
       ON CONFLICT (source_order_id) WHERE source_order_id IS NOT NULL
       DO UPDATE SET status = 'awaiting_onboarding', activated_at = COALESCE(service_engagements.activated_at,NOW()), updated_at = NOW()
       RETURNING id`,
      [
        `ENG-${randomUUID().slice(0, 8).toUpperCase()}`,
        order.user_id,
        service.slug,
        snapshot.serviceName || service.name,
        service.category,
        snapshot.variantSlug || null,
        snapshot.variantName || null,
        snapshot.templateId || null,
        snapshot.templateSlug || null,
        snapshot.templateName || null,
        snapshot.planId || null,
        snapshot.planName || null,
        policy.workflow_key,
        policy.version,
        policy.execution_mode,
        order.id,
        Number(order.total_cents ?? order.amount_cents),
        Number(snapshot.monthlyTotalCents || 0),
        order.currency || 'BRL',
      ],
    );
    engagementId = engagementResult.rows[0].id;
    await client.query('UPDATE public.commercial_orders SET engagement_id = $2 WHERE id = $1', [orderId, engagementId]);
    if (invoiceId) await client.query('UPDATE public.invoices SET engagement_id = $2 WHERE id = $1', [invoiceId, engagementId]);

    if (snapshot.domain?.name) {
      const fqdn = normalizeDomainName(snapshot.domain.name);
      const domainMode = snapshot.domain.mode === 'register' ? 'register' : snapshot.domain.mode === 'transfer' ? 'transfer' : 'connect';
      await client.query(
        `INSERT INTO public.service_domains(engagement_id,fqdn,mode,registration_fee_cents,status)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (engagement_id) DO UPDATE SET fqdn=EXCLUDED.fqdn,mode=EXCLUDED.mode,registration_fee_cents=EXCLUDED.registration_fee_cents,updated_at=NOW()`,
        [engagementId, fqdn, domainMode, domainMode === 'register' ? 5000 : 0, domainMode === 'register' ? 'payment_pending' : 'awaiting_dns'],
      );
    }

    if (policy.requires_project) {
      const projectResult = await client.query(
        `INSERT INTO public.projects
          (user_id,engagement_id,name,template,segment,status,plan,monthly_fee,activation_fee,estimated_delivery,
           requests_remaining,requests_total,source_order_id,service_slug,workflow_key,workflow_version,store_model_id,store_details)
         VALUES ($1,$2,$3,$4,$5,'aguardando-briefing',$6,$7,$8,NOW()+INTERVAL '14 days',5,5,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (source_order_id) WHERE source_order_id IS NOT NULL DO UPDATE SET engagement_id = EXCLUDED.engagement_id
         RETURNING id`,
        [
          order.user_id,
          engagementId,
          `${snapshot.serviceName || service.name}${snapshot.templateName ? ` — ${snapshot.templateName}` : ''}`,
          snapshot.templateSlug || '',
          snapshot.variantName || snapshot.templateName || service.name,
          snapshot.planName || 'Personalizado',
          Number(snapshot.monthlyTotalCents || 0) / 100,
          Number(order.total_cents ?? order.amount_cents) / 100,
          order.id,
          service.slug,
          policy.workflow_key,
          policy.version,
          service.slug === 'lojas-virtuais' ? snapshot.templateId || null : null,
          JSON.stringify(snapshot),
        ],
      );
      if (projectResult.rows[0]) {
        const milestones = WORKFLOW_MILESTONES[policy.workflow_key] || [];
        for (const [title, description, position, days] of milestones) {
          await client.query(
            `INSERT INTO public.milestones(project_id,title,description,position,estimated_at)
             VALUES ($1,$2,$3,$4,NOW()+($5 || ' days')::interval)`,
            [projectResult.rows[0].id, title, description, position, days],
          );
        }
      }
    }

    if (order.crm_proposal_id) {
      const proposalResult = await client.query(
        `SELECT p.id, p.opportunity_id, o.stage_id, o.pipeline_id, o.lead_id
         FROM public.crm_proposals p JOIN public.crm_opportunities o ON o.id=p.opportunity_id
         WHERE p.id=$1 FOR UPDATE OF p, o`,
        [order.crm_proposal_id],
      );
      const proposal = proposalResult.rows[0];
      if (proposal) {
        const wonStage = await client.query(
          `SELECT id FROM public.crm_pipeline_stages
           WHERE pipeline_id=$1 AND is_won=TRUE AND is_active=TRUE ORDER BY position LIMIT 1`,
          [proposal.pipeline_id],
        );
        const wonStageId = wonStage.rows[0]?.id;
        await client.query(
          `UPDATE public.crm_proposals SET status='accepted', accepted_at=COALESCE(accepted_at,NOW()), updated_at=NOW() WHERE id=$1`,
          [proposal.id],
        );
        await client.query(
          `INSERT INTO public.crm_proposal_history(proposal_id,action,metadata)
           VALUES ($1,'payment_confirmed',$2)`,
          [proposal.id, JSON.stringify({ orderId, providerPaymentId: resourceId })],
        );
        if (wonStageId && proposal.stage_id !== wonStageId) {
          await client.query(
            `UPDATE public.crm_opportunities SET stage_id=$2,status='won',probability=100,won_at=COALESCE(won_at,NOW()),
               lost_at=NULL,lost_reason_id=NULL,lost_notes=NULL,stage_entered_at=NOW(),version=version+1,updated_at=NOW() WHERE id=$1`,
            [proposal.opportunity_id, wonStageId],
          );
          await client.query(
            `INSERT INTO public.crm_opportunity_stage_history(opportunity_id,from_stage_id,to_stage_id,metadata)
             VALUES ($1,$2,$3,$4)`,
            [proposal.opportunity_id, proposal.stage_id, wonStageId, JSON.stringify({ source: 'payment', orderId })],
          );
        }
        if (proposal.lead_id) {
          await client.query(
            `UPDATE public.crm_leads SET status='won',converted_at=COALESCE(converted_at,NOW()),updated_at=NOW() WHERE id=$1`,
            [proposal.lead_id],
          );
        }
      }
    }

    await client.query(
      `INSERT INTO public.outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key)
       VALUES ('engagement',$1,'engagement.activated',$2,$3)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [engagementId, JSON.stringify({ engagementId, orderId, serviceSlug: service.slug }), `engagement-activated:${engagementId}`],
    );
    if (paymentTransactionId) {
      await client.query(
        `INSERT INTO public.outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key)
         VALUES ('payment_transaction',$1,'payment.confirmed',$2,$3)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [paymentTransactionId, JSON.stringify({ transactionId: paymentTransactionId, invoiceId, orderId, engagementId, serviceSlug: service.slug }), `payment.confirmed:${paymentTransactionId}`],
      );
    }
    if (order.crm_proposal_id) {
      await client.query(
        `INSERT INTO public.outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key)
         VALUES ('crm_proposal',$1,'deal.won',$2,$3)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [order.crm_proposal_id, JSON.stringify({ orderId, transactionId: paymentTransactionId, source: 'payment' }), `deal.won:proposal:${order.crm_proposal_id}`],
      );
    }
    await client.query(
      `INSERT INTO public.notifications(user_id,title,message,type)
       VALUES ($1,'Serviço contratado',$2,'project')`,
      [order.user_id, `${snapshot.serviceName || service.name} foi confirmado. Complete o onboarding no painel.`],
    );
    if (snapshot.acquisitionFunnel?.sessionId) {
      const activatedSite = await client.query(
        `UPDATE public.site_instances si SET lifecycle_status='active',selected_plan_id=$2,engagement_id=$3,
           demo_expires_at=NULL,published_at=COALESCE(published_at,NOW()),suspended_at=NULL,updated_at=NOW()
         FROM public.acquisition_preview_projects p
         WHERE si.acquisition_preview_id=p.id AND p.session_id=$1
         RETURNING si.id`,
        [snapshot.acquisitionFunnel.sessionId, snapshot.planId || null, engagementId],
      );
      const activatedSiteId = activatedSite.rows[0]?.id || null;
      if (activatedSiteId) {
        // Add-ons da demonstração: avulso pago nasce ativo; mensal aguarda
        // a autorização da assinatura (efeito desligado até lá, valor já
        // somado no contrato). Módulos = plano + add-ons ativos.
        const activatedSiteAddons = await client.query(
          `UPDATE public.site_addons sa SET status=CASE WHEN a.billing_cycle='monthly' THEN 'suspended' ELSE 'active' END,
             updated_at=NOW()
           FROM public.commercial_addons a
           WHERE a.code=sa.addon_code AND sa.site_id=$1
           RETURNING sa.addon_code, a.billing_cycle, a.name`,
          [activatedSiteId],
        );
        for (const siteAddon of activatedSiteAddons.rows) {
          await applyAddonEffect(client, {
            userId: order.user_id, addonCode: siteAddon.addon_code,
            clientStatus: siteAddon.billing_cycle === 'monthly' ? 'aguardando_autorizacao' : 'active',
            siteId: activatedSiteId, addonName: siteAddon.name,
          });
        }
        await recomputeSiteModules(client, activatedSiteId);
        const activatedSiteRow = (await client.query(
          'SELECT * FROM public.site_instances WHERE id=$1', [activatedSiteId],
        )).rows[0];
        // Subdomínio próprio do site ativo + agenda padrão quando o plano
        // ou add-on inclui agendamento.
        const subdomainRow = await ensureClientSubdomain(client, { userId: order.user_id, site: activatedSiteRow })
          .catch((err) => { console.error('[Activation Subdomain]', err.message); return null; });
        console.log('[Activation Subdomain]', activatedSiteId, subdomainRow?.subdomain || null);
        const bookingModule = await client.query(
          "SELECT enabled FROM public.site_modules WHERE site_id=$1 AND module_code='booking'",
          [activatedSiteId],
        ).catch(() => ({ rows: [] }));
        if (bookingModule.rows[0]?.enabled) {
          await ensureBookingSettings(client, activatedSiteRow).catch(() => undefined);
        }
        if (subdomainRow?.subdomain) {
          await client.query(
            `INSERT INTO public.notifications(user_id,title,message,type)
             VALUES ($1,'Seu site está no ar',$2,'project')`,
            [order.user_id, `Seu site já abre em https://${subdomainRow.subdomain}.nextia.dev.br — o endereço também está em Meu site.`],
          ).catch(() => undefined);
        }
        // Engagement da demonstração encerrado (não fica órfão em demo_active).
        await client.query(
          `UPDATE public.service_engagements SET status='completed',completed_at=COALESCE(completed_at,NOW()),updated_at=NOW()
           WHERE id IN (SELECT engagement_id FROM public.acquisition_preview_projects WHERE session_id=$1)
             AND status IN ('demo_active','demo_expired')`,
          [snapshot.acquisitionFunnel.sessionId],
        ).catch(() => undefined);
        await client.query(
          `UPDATE public.acquisition_preview_projects SET demo_status='published',engagement_id=$2,updated_at=NOW()
           WHERE session_id=$1`,
          [snapshot.acquisitionFunnel.sessionId, engagementId],
        );
        await client.query(
          `INSERT INTO public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
           VALUES($1,'site.activated','site_instance',$2,$3)`,
          [order.user_id, activatedSiteId, JSON.stringify({ orderId, engagementId, planId: snapshot.planId || null, subdomain: subdomainRow?.subdomain || null })],
        );
      }
      await client.query(
        `INSERT INTO public.acquisition_provisioning_jobs(session_id,order_id,status,attempts,result,completed_at)
         VALUES($1,$2,'completed',1,$3,NOW())
         ON CONFLICT(session_id) DO UPDATE SET status='completed',attempts=acquisition_provisioning_jobs.attempts+1,
           result=EXCLUDED.result,last_error=NULL,completed_at=COALESCE(acquisition_provisioning_jobs.completed_at,NOW()),updated_at=NOW()`,
        [snapshot.acquisitionFunnel.sessionId, order.id, JSON.stringify({ engagementId, providerPaymentId: resourceId, siteId: activatedSiteId })],
      );
      await client.query(
        `UPDATE public.acquisition_funnel_sessions SET status='converted',current_step='complete',last_activity_at=NOW(),updated_at=NOW()
         WHERE id=$1 AND order_id=$2`,
        [snapshot.acquisitionFunnel.sessionId, order.id],
      );
      await client.query(
        `INSERT INTO public.acquisition_funnel_events(session_id,campaign_id,variant_id,event_name,event_key,properties)
         SELECT id,campaign_id,variant_id,'purchase_completed','payment:'||$2,jsonb_build_object('orderId',$3::text,'amountCents',$4::int)
         FROM public.acquisition_funnel_sessions WHERE id=$1
         ON CONFLICT(session_id,event_key) WHERE event_key IS NOT NULL DO NOTHING`,
        [snapshot.acquisitionFunnel.sessionId, resourceId, order.id, Number(order.total_cents ?? order.amount_cents)],
      );
    }
  }

  // Add-ons de pedido de plano/serviço: pagamento aprovado ativa os
  // pendentes (o contrato já nasceu com o valor somado); falha definitiva
  // cancela os pendentes. Pagamento apenas pendente mantém o estado.
  if (pendingClientAddons.length > 0 && !addonStandaloneOrder) {
    if (approved) {
      // Mensal ligado ao contrato do plano aguarda a autorização da
      // assinatura (efeito desligado); avulso pago e add-on de serviço
      // próprio (1º mês pago no checkout) nascem ativos.
      const activatedPlanAddons = await client.query(
        `UPDATE public.client_addons
         SET status = CASE WHEN billing_cycle='monthly' AND COALESCE(billing_source,'contract')<>'own_service'
                           THEN 'aguardando_autorizacao' ELSE 'active' END,
             started_at = CASE WHEN billing_cycle='monthly' AND COALESCE(billing_source,'contract')<>'own_service'
                               THEN started_at ELSE COALESCE(started_at, NOW()) END,
             contract_id = COALESCE(contract_id,
               (SELECT id FROM public.commercial_plan_contracts WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1)),
             updated_at = NOW()
         WHERE order_id = $1 AND status = 'pendente'
         RETURNING *`,
        [orderId],
      );
      for (const activatedAddon of activatedPlanAddons.rows) {
        await applyAddonEffect(client, {
          userId: order.user_id, addonCode: activatedAddon.addon_code,
          clientStatus: activatedAddon.status, clientAddonId: activatedAddon.id,
          addonName: activatedAddon.addon_name,
        });
      }
    } else if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(String(providerData.status || ''))) {
      await client.query(
        `UPDATE public.client_addons
         SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
         WHERE order_id = $1 AND status = 'pendente'`,
        [orderId],
      );
    }
  }

  await client.query('COMMIT');
  if (addonRecalcInfo?.contract) {
    await syncContractSubscriptionAmount(addonRecalcInfo.contract, addonRecalcInfo.monthlyCents)
      .catch((syncError) => console.error('[Store Addons MP Sync]', syncError.message || syncError));
  }
  return { status: approved ? 'confirmed' : 'pending', engagementId, approved, order, addonStandaloneOrder };
} catch (err) {
  await client.query('ROLLBACK');
  throw err;
}
}

// Cria a assinatura recorrente (preapproval) do contrato ligado ao pedido,
// depois que a ativação foi paga. Idempotente pela chave do MP e pelo status.
async function ensureOrderSubscription(client, { orderId, baseUrl }) {
  const config = mercadoPagoConfig();
  if (!config.configured) return { skipped: 'mp_not_configured' };
  await ensureCustomerSuccessSchema(client);
  const contractResult = await client.query(
    `SELECT c.*, p.email AS customer_email FROM public.commercial_plan_contracts c
     JOIN public.profiles p ON p.id = c.user_id
     WHERE c.order_id = $1 AND c.status = 'activation_pending' AND c.subscription_id IS NULL
     ORDER BY c.created_at DESC LIMIT 1`,
    [orderId],
  );
  const contract = contractResult.rows[0];
  if (!contract) return { skipped: 'no_pending_contract' };
  const terms = recurringTerms({
    billingCycle: contract.billing_cycle === 'annual' ? 'annual' : 'monthly',
    monthlyCents: contract.billing_cycle === 'annual'
      ? Math.round(Number(contract.monthly_amount_cents) / 12)
      : Number(contract.monthly_amount_cents),
    annualMonthly: contract.billing_cycle === 'annual' ? Math.round(Number(contract.monthly_amount_cents) / 12) : 0,
  });
  const response = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `nextia-subscription-${contract.id}` },
    body: JSON.stringify(buildPreapprovalPayload({
      reason: `${contract.plan_name}${terms.billingCycle === 'annual' ? ' — plano anual' : ''}`,
      externalReference: `contract:${contract.id}:subscription`,
      payerEmail: contract.customer_email,
      backUrl: `${baseUrl}/painel/pedidos`,
      notificationUrl: `${baseUrl}/api/commerce/webhook`,
      terms: { ...terms, periodAmountCents: Number(contract.monthly_amount_cents) },
    })),
  });
  const subscription = await response.json().catch(() => ({}));
  const checkoutUrl = pickCheckoutUrl(subscription, config.sandbox);
  if (!response.ok || !checkoutUrl) {
    console.error('[MP Subscription] Falha ao criar assinatura do contrato', contract.id, response.status, subscription?.message || '');
    return { failed: true, contractId: contract.id };
  }
  await client.query('BEGIN');
  try {
    await client.query(
      `UPDATE public.commercial_plan_contracts SET status = 'subscription_pending', subscription_id = $2,
         subscription_checkout_url = $3, grace_until = NOW() + ($4 || ' days')::interval,
         version = version + 1, updated_at = NOW()
       WHERE id = $1 AND status = 'activation_pending'`,
      [contract.id, String(subscription.id), checkoutUrl, String(AUTHORIZATION_GRACE_DAYS)],
    );
    await client.query(
      `INSERT INTO public.subscription_events(subscription_id,event_type,from_status,to_status,provider_resource_id,metadata)
       VALUES($1,'subscription.created','activation_pending','subscription_pending',$2,$3)`,
      [contract.id, String(subscription.id), JSON.stringify({ billingCycle: terms.billingCycle, periodAmountCents: Number(contract.monthly_amount_cents), source: 'order' })],
    );
    await client.query(
      `INSERT INTO public.notifications(user_id,title,message,type)
       VALUES ($1,'Autorize sua assinatura',$2,'payment')`,
      [contract.user_id, `A ativação foi confirmada. Autorize a cobrança ${terms.billingCycle === 'annual' ? 'anual' : 'mensal'} do ${contract.plan_name} em Meus Serviços em até ${AUTHORIZATION_GRACE_DAYS} dias — depois disso o site e os add-ons mensais são suspensos até a autorização.`],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  return { created: true, contractId: contract.id, checkoutUrl };
}

// Cria a assinatura recorrente (preapproval) de um serviço próprio
// recorrente depois que o primeiro pagamento foi confirmado. Idempotente.
async function ensureOwnServiceSubscription(client, { commercialOrderId, baseUrl }) {
  const config = mercadoPagoConfig();
  if (!config.configured) return { skipped: 'mp_not_configured' };
  await ensureStoreSchema(client).catch(() => undefined);
  const subResult = await client.query(
    `SELECT s.*, o.service_name_snapshot, p.email AS customer_email
     FROM public.own_service_subscriptions s
     JOIN public.own_service_orders o ON o.id = s.order_id
     JOIN public.profiles p ON p.id = s.user_id
     WHERE o.commercial_order_id = $1 AND s.status = 'aguardando_autorizacao' AND s.mp_subscription_id IS NULL
     ORDER BY s.created_at DESC LIMIT 1`,
    [commercialOrderId],
  ).catch(() => ({ rows: [] }));
  const subscription = subResult.rows[0];
  if (!subscription) return { skipped: 'no_pending_subscription' };
  const terms = recurringTerms({ billingCycle: 'monthly', monthlyCents: Number(subscription.monthly_cents) });
  const response = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `nextia-own-service-subscription-${subscription.id}` },
    body: JSON.stringify(buildPreapprovalPayload({
      reason: `Nextia — ${subscription.service_name_snapshot}`,
      externalReference: `ownservice:${subscription.id}:subscription`,
      payerEmail: subscription.customer_email,
      backUrl: `${baseUrl}/painel/meus-servicos`,
      notificationUrl: `${baseUrl}/api/commerce/webhook`,
      terms,
      // B-03: 1ª mensalidade já paga no checkout; recorrência só cobra
      // no fim do período do ciclo 1 (nunca duas vezes o 1º mês).
      startDate: subscription.current_period_end || null,
    })),
  });
  const providerData = await response.json().catch(() => ({}));
  const checkoutUrl = pickCheckoutUrl(providerData, config.sandbox);
  if (!response.ok || !checkoutUrl) {
    console.error('[Own Service MP Subscription] Falha ao criar assinatura', subscription.id, response.status, providerData?.message || '');
    return { failed: true, subscriptionId: subscription.id };
  }
  await client.query(
    `UPDATE public.own_service_subscriptions
     SET mp_subscription_id = $2, checkout_url = $3, updated_at = NOW()
     WHERE id = $1 AND status = 'aguardando_autorizacao'`,
    [subscription.id, String(providerData.id), checkoutUrl],
  );
  return { created: true, subscriptionId: subscription.id, checkoutUrl };
}

// Add-on mensal avulso (sem contrato de plano): 1º mês pago no checkout,
// preapproval própria cobra do mês 2 em diante (start_date no fim do
// período pago). Sem autorização até lá, a varredura suspende o add-on.
async function ensureAddonSubscription(client, { orderId, baseUrl }) {
  const config = mercadoPagoConfig();
  if (!config.configured) return { skipped: 'mp_not_configured' };
  await ensureStoreSchema(client).catch(() => undefined);
  const addonResult = await client.query(
    `SELECT ca.*, p.email AS customer_email FROM public.client_addons ca
     JOIN public.profiles p ON p.id = ca.user_id
     WHERE ca.order_id = $1 AND ca.status = 'active' AND ca.billing_cycle = 'monthly'
       AND ca.contract_id IS NULL AND ca.subscription_id IS NULL
       AND COALESCE(ca.billing_source,'contract') <> 'own_service'
     ORDER BY ca.created_at DESC LIMIT 1`,
    [orderId],
  ).catch(() => ({ rows: [] }));
  const addon = addonResult.rows[0];
  if (!addon) return { skipped: 'no_standalone_monthly_addon' };
  const terms = recurringTerms({ billingCycle: 'monthly', monthlyCents: Number(addon.amount_cents) });
  const response = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `nextia-addon-subscription-${addon.id}` },
    body: JSON.stringify(buildPreapprovalPayload({
      reason: `Nextia — ${addon.addon_name || addon.addon_code}`,
      externalReference: `addon:${addon.id}:subscription`,
      payerEmail: addon.customer_email,
      backUrl: `${baseUrl}/painel/meus-servicos`,
      notificationUrl: `${baseUrl}/api/commerce/webhook`,
      terms,
      startDate: addon.current_period_end || null,
    })),
  });
  const providerData = await response.json().catch(() => ({}));
  const checkoutUrl = pickCheckoutUrl(providerData, config.sandbox);
  if (!response.ok || !checkoutUrl) {
    console.error('[Addon MP Subscription] Falha ao criar assinatura', addon.id, response.status, providerData?.message || '');
    await client.query(
      "UPDATE public.client_addons SET mp_sync_status='falhou',updated_at=NOW() WHERE id=$1", [addon.id],
    ).catch(() => undefined);
    return { failed: true, addonId: addon.id };
  }
  await client.query(
    `UPDATE public.client_addons SET subscription_id=$2, subscription_checkout_url=$3,
       mp_sync_status='ok', updated_at=NOW() WHERE id=$1`,
    [addon.id, String(providerData.id), checkoutUrl],
  );
  await client.query(
    `INSERT INTO public.notifications(user_id,title,message,type)
     VALUES ($1,'Autorize a mensalidade do add-on',$2,'payment')`,
    [addon.user_id, `O primeiro mês de ${addon.addon_name || addon.addon_code} está pago. Autorize a cobrança mensal em Meus Serviços para o add-on continuar ativo do mês 2 em diante.`],
  ).catch(() => undefined);
  return { created: true, addonId: addon.id, checkoutUrl };
}

// Sincroniza o status de uma assinatura de serviço próprio a partir do MP
// (autorizada/pausada/cancelada) e abre o ciclo mensal quando cabível.
// B-06: estado terminal respeitado; B-07: add-on acompanha a assinatura;
// B-14: renovação recusada/divergente fica registrada e avisa o cliente.
async function syncOwnServiceSubscription(client, { subscriptionId, providerData, paymentId = null }) {
  const subResult = await client.query(
    'SELECT * FROM public.own_service_subscriptions WHERE id = $1 FOR UPDATE',
    [subscriptionId],
  );
  const subscription = subResult.rows[0];
  if (!subscription) return { ignored: true };
  const providerStatus = String(providerData?.status || '').toLowerCase();
  const commercialOrderId = await ownServiceCommercialOrderId(client, subscription.order_id);

  if (['authorized', 'paused', 'cancelled'].includes(providerStatus)) {
    const decision = ownSubscriptionWebhookDecision(subscription.status, providerStatus);
    if (!decision.apply) return { status: 'ignored', reason: decision.reason };
    await client.query(
      `UPDATE public.own_service_subscriptions
       SET status = $2, cancel_at_period_end = CASE WHEN $2 = 'cancelada' THEN TRUE ELSE cancel_at_period_end END,
           updated_at = NOW()
       WHERE id = $1`,
      [subscriptionId, decision.to],
    );
    if (decision.to === 'ativa') {
      await syncOwnServiceAddons(client, { commercialOrderId, userId: subscription.user_id, clientStatus: 'active' });
    } else if (decision.to === 'pausada') {
      await syncOwnServiceAddons(client, { commercialOrderId, userId: subscription.user_id, clientStatus: 'paused' });
    } else if (decision.to === 'cancelada') {
      await syncOwnServiceAddons(client, { commercialOrderId, userId: subscription.user_id, clientStatus: 'cancelled' });
    }
    return { status: decision.to };
  }

  // Pagamento de renovação (type payment ou subscription_authorized_payment
  // já resolvido para o pagamento): abre o próximo ciclo mensal.
  if (paymentId && ['approved', 'rejected', 'cancelled', 'refunded', 'charged_back'].includes(providerStatus)) {
    if (subscription.status === 'cancelada') return { status: 'ignored', reason: 'terminal_cancelada' };
    const amountCents = Math.round(Number(providerData.transaction_amount || 0) * 100);
    if (providerStatus !== 'approved' || amountCents !== Number(subscription.monthly_cents)) {
      // B-14: falha registrada + aviso (dunning), sem abrir ciclo.
      const reason = providerStatus !== 'approved' ? `pagamento_${providerStatus}` : 'valor_divergente';
      await client.query(
        `UPDATE public.own_service_subscriptions
         SET last_payment_status = $2, last_payment_failed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [subscriptionId, reason],
      ).catch(() => undefined);
      await client.query(
        `INSERT INTO public.notifications(user_id,title,message,type)
         VALUES ($1,'Mensalidade não confirmada',$2,'payment')`,
        [subscription.user_id, 'A cobrança da mensalidade do seu serviço não foi confirmada pelo Mercado Pago. Verifique o cartão na sua conta do Mercado Pago ou fale com a Nextia em Meus Serviços para não interromper o serviço.'],
      );
      return { status: 'payment_failed', reason };
    }
    const alreadyResult = await client.query(
      'SELECT id FROM public.own_service_cycles WHERE subscription_id = $1 AND provider_payment_id = $2 LIMIT 1',
      [subscriptionId, String(paymentId)],
    );
    if (alreadyResult.rows[0]) return { status: 'already_processed' };
    const lastCycleResult = await client.query(
      'SELECT * FROM public.own_service_cycles WHERE subscription_id = $1 ORDER BY cycle_number DESC LIMIT 1',
      [subscriptionId],
    );
    const lastCycle = lastCycleResult.rows[0];
    const nextNumber = (Number(lastCycle?.cycle_number || 0)) + 1;
    const window = nextOwnServiceCycleWindow(lastCycle?.period_end || new Date().toISOString());
    const serviceResult = await client.query(
      'SELECT delivery_days FROM public.own_services WHERE id = $1',
      [subscription.own_service_id],
    ).catch(() => ({ rows: [] }));
    const deliveryDays = Number(serviceResult.rows[0]?.delivery_days || 5);
    const inserted = await client.query(
      `INSERT INTO public.own_service_cycles
        (subscription_id, order_id, user_id, cycle_number, period_start, period_end, status, payment_status, provider_payment_id, promised_delivery_at)
       VALUES ($1,$2,$3,$4,$5,$6,'aguardando_producao','pago',$7,$5::timestamptz + ($8 || ' days')::interval)
       ON CONFLICT (subscription_id, cycle_number) DO NOTHING
       RETURNING id`,
      [subscriptionId, subscription.order_id, subscription.user_id, nextNumber, window.start, window.end, String(paymentId), String(deliveryDays)],
    );
    if (!inserted.rows[0]) return { status: 'already_processed' };
    await client.query(
      `UPDATE public.own_service_subscriptions
       SET status = 'ativa', current_period_start = $2, current_period_end = $3, next_billing_at = $3,
           last_payment_status = 'aprovado', updated_at = NOW()
       WHERE id = $1`,
      [subscriptionId, window.start, window.end],
    );
    await syncOwnServiceAddons(client, { commercialOrderId, userId: subscription.user_id, clientStatus: 'active' });
    await client.query(
      `INSERT INTO public.notifications(user_id,title,message,type)
       VALUES ($1,'Novo mês do seu serviço',$2,'payment')`,
      [subscription.user_id, 'A mensalidade foi confirmada e o novo ciclo do seu serviço já entrou na fila de produção. Acompanhe em Meus Serviços.'],
    );
    return { status: 'cycle_opened', cycleNumber: nextNumber };
  }
  return { ignored: true };
}

// Reconciliação: confere no Mercado Pago pedidos/contratos/cobranças parados
// (webhook perdido, falha transitória) e aplica o mesmo processamento do
// webhook. Nunca confirma sem pagamento aprovado de valor exato.
async function reconcilePendingPayments(client, { limit = 20, olderThanMinutes = 5 } = {}) {
  const config = mercadoPagoConfig();
  const summary = { ordersChecked: 0, ordersConfirmed: 0, ordersAlerted: 0, subscriptionsCreated: 0, subscriptionsSynced: 0, ownSubscriptionsCreated: 0, ownSubscriptionsSynced: 0, ownCyclesOpened: 0, legacyConfirmed: 0, billingSweep: null, errors: [] };
  await ensureStoreSchema(client).catch(() => undefined);
  summary.billingSweep = await sweepBillingConsequences(client).catch((err) => ({ error: err.message || String(err) }));
  summary.demoDomainSweep = await sweepDemoAndDomainNotices(client).catch((err) => ({ error: err.message || String(err) }));
  if (!config.configured) return { ...summary, skipped: 'mp_not_configured' };
  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || 'https://nextia.dev.br';
  const headers = { Authorization: `Bearer ${config.accessToken}` };

  const pendingOrders = await client.query(
    `SELECT id, status, total_cents, amount_cents, currency FROM public.commercial_orders
     WHERE status = 'payment_pending' AND provider_reference IS NOT NULL
       AND created_at < NOW() - ($1 || ' minutes')::interval
     ORDER BY created_at ASC LIMIT $2`,
    [String(olderThanMinutes), limit],
  );
  for (const order of pendingOrders.rows) {
    summary.ordersChecked += 1;
    try {
      const search = await fetchWithTimeout(
        `${mpApiBaseUrl()}/v1/payments/search?external_reference=${encodeURIComponent(`order:${order.id}`)}&sort=date_created&criteria=desc&limit=5`,
        { headers },
      );
      if (!search.ok) { summary.errors.push(`order ${order.id}: MP HTTP ${search.status}`); continue; }
      const data = await search.json();
      const payments = Array.isArray(data.results) ? data.results : [];
      const decision = reconciliationDecision({
        orderStatus: order.status,
        payments,
        totalCents: Number(order.total_cents ?? order.amount_cents),
        currency: order.currency || 'BRL',
      });
      if (decision.action === 'confirm') {
        const eventId = `reconcile:${decision.payment.id}`;
        const eventInsert = await client.query(
          `INSERT INTO public.provider_webhook_events(provider,event_id,event_type,resource_id,payload_hash,payload,status,attempts)
           VALUES ('mercado_pago',$1,'payment',$2,$3,$4,'processing',1)
           ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`,
          [eventId, String(decision.payment.id), createHash('sha256').update(JSON.stringify(decision.payment)).digest('hex'), JSON.stringify(decision.payment)],
        );
        if (!eventInsert.rows[0]) continue;
        try {
          const outcome = await processOrderPayment(client, {
            providerData: decision.payment,
            resourceId: String(decision.payment.id),
            eventType: 'payment',
            externalReference: `order:${order.id}`,
          });
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW() WHERE id=$1`, [eventInsert.rows[0].id]);
          if (outcome.approved) {
            summary.ordersConfirmed += 1;
            const sub = await ensureOrderSubscription(client, { orderId: order.id, baseUrl });
            if (sub.created) summary.subscriptionsCreated += 1;
            const ownSub = await ensureOwnServiceSubscription(client, { commercialOrderId: order.id, baseUrl })
              .catch(() => ({ failed: true }));
            if (ownSub.created) summary.ownSubscriptionsCreated += 1;
            await ensureAddonSubscription(client, { orderId: order.id, baseUrl }).catch(() => undefined);
          }
        } catch (error) {
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message=$2 WHERE id=$1`, [eventInsert.rows[0].id, String(error.message || error).slice(0, 1000)]).catch(() => undefined);
          summary.errors.push(`order ${order.id}: ${error.message || error}`);
        }
      } else if (decision.action === 'alert') {
        summary.ordersAlerted += 1;
        console.error('[MP Reconcile] Pagamento aprovado com valor divergente', order.id, decision.payment?.id);
      }
    } catch (error) {
      summary.errors.push(`order ${order.id}: ${error.message || error}`);
    }
  }

  // Contratos de pedidos pagos ainda sem assinatura (falha na criação).
  const pendingContracts = await client.query(
    `SELECT c.order_id FROM public.commercial_plan_contracts c
     JOIN public.commercial_orders o ON o.id = c.order_id
     WHERE c.status = 'activation_pending' AND c.subscription_id IS NULL AND o.status IN ('paid','active')
     ORDER BY c.created_at ASC LIMIT $1`,
    [limit],
  ).catch(() => ({ rows: [] }));
  for (const row of pendingContracts.rows) {
    try {
      const sub = await ensureOrderSubscription(client, { orderId: row.order_id, baseUrl });
      if (sub.created) summary.subscriptionsCreated += 1;
    } catch (error) {
      summary.errors.push(`contract order ${row.order_id}: ${error.message || error}`);
    }
  }

  // Assinaturas aguardando autorização: sincroniza o status real no MP.
  const pendingSubscriptions = await client.query(
    `SELECT id, subscription_id FROM public.commercial_plan_contracts
     WHERE status = 'subscription_pending' AND subscription_id IS NOT NULL
     ORDER BY updated_at ASC LIMIT $1`,
    [limit],
  ).catch(() => ({ rows: [] }));
  for (const contract of pendingSubscriptions.rows) {
    try {
      const lookup = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval/${encodeURIComponent(contract.subscription_id)}`, { headers });
      if (!lookup.ok) continue;
      const providerData = await lookup.json();
      if (providerData.status === 'authorized') {
        await client.query('BEGIN');
        try {
          await syncProviderSubscription(client, {
            contractId: contract.id,
            resourceId: String(contract.subscription_id),
            providerEventId: `reconcile:sub:${contract.subscription_id}:${providerData.date_modified || ''}`,
            providerData,
          });
          await client.query('COMMIT');
          summary.subscriptionsSynced += 1;
        } catch (error) {
          await client.query('ROLLBACK');
          summary.errors.push(`subscription ${contract.id}: ${error.message || error}`);
        }
      }
    } catch (error) {
      summary.errors.push(`subscription ${contract.id}: ${error.message || error}`);
    }
  }

  // B-02: assinaturas de serviços próprios na reconciliação — criação de
  // preapproval que falhou, autorização pendente e renovação com webhook
  // perdido (busca pagamentos pela referência externa da assinatura).
  await ensureStoreSchema(client).catch(() => undefined);
  const ownPendingCreation = await client.query(
    `SELECT o.commercial_order_id FROM public.own_service_subscriptions s
     JOIN public.own_service_orders o ON o.id = s.order_id
     WHERE s.status = 'aguardando_autorizacao' AND s.mp_subscription_id IS NULL
       AND o.commercial_order_id IS NOT NULL
     ORDER BY s.created_at ASC LIMIT $1`,
    [limit],
  ).catch(() => ({ rows: [] }));
  for (const row of ownPendingCreation.rows) {
    try {
      const created = await ensureOwnServiceSubscription(client, { commercialOrderId: row.commercial_order_id, baseUrl });
      if (created.created) summary.ownSubscriptionsCreated += 1;
    } catch (error) {
      summary.errors.push(`own subscription create ${row.commercial_order_id}: ${error.message || error}`);
    }
  }
  const ownSubscriptions = await client.query(
    `SELECT id, status, mp_subscription_id, monthly_cents, current_period_end
     FROM public.own_service_subscriptions
     WHERE status IN ('aguardando_autorizacao', 'ativa', 'pausada') AND mp_subscription_id IS NOT NULL
     ORDER BY updated_at ASC LIMIT $1`,
    [limit],
  ).catch(() => ({ rows: [] }));
  for (const ownSub of ownSubscriptions.rows) {
    try {
      const lookup = await fetchWithTimeout(
        `${mpApiBaseUrl()}/preapproval/${encodeURIComponent(ownSub.mp_subscription_id)}`,
        { headers },
      );
      if (lookup.ok) {
        const providerData = await lookup.json();
        if (providerData.status && providerData.status !== 'pending') {
          await client.query('BEGIN');
          try {
            const syncResult = await syncOwnServiceSubscription(client, {
              subscriptionId: ownSub.id, providerData,
            });
            await client.query('COMMIT');
            if (syncResult.status && syncResult.status !== 'ignored') summary.ownSubscriptionsSynced += 1;
          } catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            summary.errors.push(`own subscription sync ${ownSub.id}: ${error.message || error}`);
          }
        }
      }
      // Renovação: pagamento aprovado da assinatura ainda sem ciclo.
      if (ownSub.status === 'ativa') {
        const search = await fetchWithTimeout(
          `${mpApiBaseUrl()}/v1/payments/search?external_reference=${encodeURIComponent(`ownservice:${ownSub.id}:subscription`)}&sort=date_created&criteria=desc&limit=5`,
          { headers },
        );
        if (search.ok) {
          const data = await search.json();
          const payments = (Array.isArray(data.results) ? data.results : [])
            .filter((payment) => payment.status === 'approved'
              && Math.round(Number(payment.transaction_amount) * 100) === Number(ownSub.monthly_cents))
            .reverse();
          for (const payment of payments) {
            await client.query('BEGIN');
            try {
              const syncResult = await syncOwnServiceSubscription(client, {
                subscriptionId: ownSub.id, providerData: payment, paymentId: String(payment.id),
              });
              await client.query('COMMIT');
              if (syncResult.status === 'cycle_opened') summary.ownCyclesOpened += 1;
            } catch (error) {
              await client.query('ROLLBACK').catch(() => undefined);
              summary.errors.push(`own renewal ${ownSub.id}: ${error.message || error}`);
            }
          }
        }
      }
    } catch (error) {
      summary.errors.push(`own subscription ${ownSub.id}: ${error.message || error}`);
    }
  }

  // B-18: pedido aguardando pagamento há mais de 7 dias expira em cascata
  // (assinatura/add-on cancelados, sem cobrança).
  const expiredOwnOrders = await client.query(
    `SELECT id, user_id, commercial_order_id FROM public.own_service_orders
     WHERE status = 'aguardando_pagamento' AND created_at < NOW() - INTERVAL '7 days'
     ORDER BY created_at ASC LIMIT $1`,
    [limit],
  ).catch(() => ({ rows: [] }));
  for (const expired of expiredOwnOrders.rows) {
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE public.own_service_orders
         SET status = 'cancelado', cancelled_at = NOW(), cancel_reason = 'expirado_sem_pagamento',
             payment_status = 'falhou', updated_at = NOW()
         WHERE id = $1 AND status = 'aguardando_pagamento'`,
        [expired.id],
      );
      await client.query(
        `UPDATE public.own_service_subscriptions SET status = 'cancelada', updated_at = NOW()
         WHERE order_id = $1 AND status IN ('aguardando_pagamento', 'aguardando_autorizacao')`,
        [expired.id],
      ).catch(() => undefined);
      await syncOwnServiceAddons(client, {
        commercialOrderId: expired.commercial_order_id, userId: expired.user_id, clientStatus: 'cancelled',
      });
      if (expired.commercial_order_id) {
        await client.query(
          `UPDATE public.commercial_orders SET status = 'failed', updated_at = NOW()
           WHERE id = $1 AND status = 'payment_pending'`,
          [expired.commercial_order_id],
        ).catch(() => undefined);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      summary.errors.push(`own order expire ${expired.id}: ${error.message || error}`);
    }
  }

  // Cobranças avulsas (faturas de projeto) paradas sem webhook.
  const pendingLegacy = await client.query(
    `SELECT id, amount FROM public.payments
     WHERE status <> 'pago' AND provider_preference_id IS NOT NULL
       AND created_at < NOW() - ($1 || ' minutes')::interval
     ORDER BY created_at ASC LIMIT $2`,
    [String(olderThanMinutes), limit],
  ).catch(() => ({ rows: [] }));
  for (const payment of pendingLegacy.rows) {
    try {
      const search = await fetchWithTimeout(
        `${mpApiBaseUrl()}/v1/payments/search?external_reference=${encodeURIComponent(payment.id)}&sort=date_created&criteria=desc&limit=5`,
        { headers },
      );
      if (!search.ok) continue;
      const data = await search.json();
      const approved = (Array.isArray(data.results) ? data.results : []).find(
        (item) => item.status === 'approved' && item.currency_id === 'BRL' && Math.abs(Number(item.transaction_amount) - Number(payment.amount)) <= 0.001,
      );
      if (!approved) continue;
      const outcome = await confirmLegacyPayment(client, { providerPayment: approved, resourceId: String(approved.id), ensurePartnerSchema });
      if (outcome.status === 'success') summary.legacyConfirmed += 1;
    } catch (error) {
      summary.errors.push(`legacy payment ${payment.id}: ${error.message || error}`);
    }
  }

  return summary;
}

async function handleCatalogApi(req, res, url) {
  const client = dbClient();
  await client.connect();
  try {
    await ensureCommercialCatalogSchema(client);
    await ensureAppSchema(client);
    const isStoreRoute = url.pathname.startsWith('/api/store/') || url.pathname.startsWith('/api/admin/store/');
    if (isStoreRoute) await ensureStoreSchema(client);
    const sessionProfile = await getSessionProfile(req, client);
    const isAdminRoute = url.pathname.startsWith('/api/admin/');
    if (isAdminRoute && sessionProfile?.role !== 'admin') {
      return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
    }

    if ((url.pathname === '/api/catalog/services' || url.pathname === '/api/admin/catalog/services') && req.method === 'GET') {
      const result = await client.query(
        `SELECT slug, name, category, price_cents, price_label, recurring, active, sort_order, updated_at
         FROM public.commercial_services
         ${isAdminRoute ? '' : 'WHERE active = TRUE'}
         ORDER BY sort_order, name`,
      );
      return json(res, 200, { services: result.rows });
    }

    if ((url.pathname === '/api/catalog/store-templates' || url.pathname === '/api/admin/catalog/store-templates') && req.method === 'GET') {
      const result = await client.query(
        `SELECT id, slug, service_slug, name, category, description, cover_image, preview_url, features, featured, active, price_cents, activation_fee_cents, sort_order, created_at, updated_at
         FROM public.commercial_store_templates
         ${isAdminRoute ? '' : "WHERE active = TRUE AND service_slug = 'lojas-virtuais'"}
         ORDER BY sort_order, name`,
      );
      return json(res, 200, { templates: result.rows });
    }

    if (url.pathname === '/api/admin/catalog/store-templates' && req.method === 'POST') {
      const body = await readJson(req);
      const id = String(body.id || `tpl-${randomUUID().slice(0, 8)}`);
      const slug = String(body.slug || body.name || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      const name = String(body.name || '').trim();
      const category = String(body.category || 'Geral').trim();
      const description = String(body.description || '').trim();
      const coverImage = String(body.coverImage || '').trim();
      const previewUrl = String(body.previewUrl || '').trim();
      const features = Array.isArray(body.features) ? body.features : [];
      const featured = body.featured === true;
      const active = body.active !== false;
      const sortOrder = Number(body.sortOrder || 0);
      const serviceSlug = String(body.serviceSlug || 'lojas-virtuais');
      const priceCents = Math.max(0, Number(body.priceCents ?? 9900));
      const activationFeeCents = Math.max(0, Number(body.activationFeeCents ?? 19700));

      if (!slug || !name || !description) {
        return json(res, 400, { error: 'Nome, slug e descrição são obrigatórios.' });
      }

      const result = await client.query(
        `INSERT INTO public.commercial_store_templates
           (id, slug, service_slug, name, category, description, cover_image, preview_url, features, featured, active, price_cents, activation_fee_cents, sort_order, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug, service_slug = EXCLUDED.service_slug, name = EXCLUDED.name, category = EXCLUDED.category,
           description = EXCLUDED.description, cover_image = EXCLUDED.cover_image,
           preview_url = EXCLUDED.preview_url, features = EXCLUDED.features,
           featured = EXCLUDED.featured, active = EXCLUDED.active, price_cents = EXCLUDED.price_cents,
           activation_fee_cents = EXCLUDED.activation_fee_cents, sort_order = EXCLUDED.sort_order, updated_at = NOW()
         RETURNING *`,
        [id, slug, serviceSlug, name, category, description, coverImage, previewUrl, JSON.stringify(features), featured, active, priceCents, activationFeeCents, sortOrder],
      );
      return json(res, 200, { template: result.rows[0] });
    }

    if (url.pathname === '/api/commerce/store-drafts' && req.method === 'POST') {
      const body = await readJson(req);
      const modelId = String(body.modelId || '').trim();
      const planId = body.planId ? String(body.planId).toLowerCase() : null;
      const optionalItems = Array.isArray(body.optionalItems) ? body.optionalItems : [];

      const tplRes = await client.query('SELECT * FROM public.commercial_store_templates WHERE (id = $1 OR slug = $1) AND active = TRUE', [modelId]);
      const template = tplRes.rows[0];
      if (!template) return json(res, 400, { error: 'Modelo de loja inválido ou inativo.' });

      const serviceRes = await client.query("SELECT price_cents FROM public.commercial_services WHERE slug = 'lojas-virtuais' AND active = TRUE");
      const servicePriceCents = serviceRes.rows[0]?.price_cents || 149000;

      let planMonthlyCents = 0;
      let planActivationCents = servicePriceCents;

      if (planId) {
        const planRes = await client.query('SELECT monthly_amount_cents, activation_amount_cents FROM public.commercial_plans WHERE id = $1 AND active = TRUE', [planId]);
        if (planRes.rows[0]) {
          planMonthlyCents = planRes.rows[0].monthly_amount_cents;
          planActivationCents = planRes.rows[0].activation_amount_cents;
        }
      }

      let optionalMonthlyCents = 0;
      let optionalActivationCents = 0;
      for (const item of optionalItems) {
        const itemPrices = OPTIONAL_PRICES[item];
        if (itemPrices) {
          optionalMonthlyCents += itemPrices.monthly;
          optionalActivationCents += itemPrices.activation;
        }
      }

      const totalMonthlyCents = planMonthlyCents + optionalMonthlyCents;
      const totalActivationCents = planActivationCents + optionalActivationCents;

      const draftId = randomUUID();
      const result = await client.query(
        `INSERT INTO public.commercial_store_drafts
           (id, user_id, service_slug, model_id, offer_id, plan_id, store_info, needs, optional_items, snapshot_monthly_cents, snapshot_activation_cents)
         VALUES ($1, $2, 'lojas-virtuais', $3, 'lojas-virtuais', $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          draftId,
          sessionProfile?.id || null,
          template.id,
          planId,
          JSON.stringify(body.store || {}),
          JSON.stringify(body.needs || {}),
          JSON.stringify(optionalItems),
          totalMonthlyCents,
          totalActivationCents,
        ],
      );
      return json(res, 201, { draftId, draft: result.rows[0], template });
    }

    if (url.pathname.match(/^\/api\/commerce\/store-drafts\/[^/]+\/claim$/) && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para continuar a contratação.' });
      const draftId = url.pathname.split('/').at(-2);
      await client.query('BEGIN');
      try {
        const draftResult = await client.query(
          `SELECT id, user_id FROM public.commercial_store_drafts
           WHERE id = $1 AND (user_id IS NULL OR user_id = $2) FOR UPDATE`,
          [draftId, sessionProfile.id],
        );
        if (!draftResult.rows[0]) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Rascunho de contratação não encontrado.' });
        }
        await client.query('UPDATE public.commercial_store_drafts SET user_id = $2, updated_at = NOW() WHERE id = $1', [draftId, sessionProfile.id]);
        await client.query(
          `UPDATE public.commercial_pricing_quotes SET user_id = $2
           WHERE session_draft_id = $1 AND user_id IS NULL AND consumed = FALSE`,
          [draftId, sessionProfile.id],
        );
        await client.query('COMMIT');
        return json(res, 200, { draftId, claimed: true });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    if (url.pathname.startsWith('/api/commerce/store-drafts/') && req.method === 'GET') {
      const draftId = url.pathname.replace('/api/commerce/store-drafts/', '').trim();
      const result = await client.query(
        `SELECT d.*, t.name as model_name, t.cover_image as model_cover, t.preview_url as model_preview
         FROM public.commercial_store_drafts d
         LEFT JOIN public.commercial_store_templates t ON t.id = d.model_id
         WHERE d.id = $1 AND (d.user_id IS NULL OR d.user_id = $2)`,
        [draftId, sessionProfile?.id || null],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Rascunho de contratação não encontrado.' });
      return json(res, 200, { draft: result.rows[0] });
    }

    if (url.pathname === '/api/catalog/services' && req.method === 'GET') {
      const result = await client.query(
        `SELECT slug, name, category, price_cents, price_label, recurring, active, sort_order
         FROM public.commercial_services WHERE active = TRUE ORDER BY sort_order, name`
      );
      return json(res, 200, { services: result.rows });
    }

    if (url.pathname.startsWith('/api/catalog/services/') && req.method === 'GET') {
      const slug = url.pathname.replace('/api/catalog/services/', '').trim();
      const result = await client.query(
        `SELECT slug, name, category, price_cents, price_label, recurring, active, sort_order
         FROM public.commercial_services WHERE slug = $1 AND active = TRUE`,
        [slug]
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Serviço não encontrado.' });
      return json(res, 200, { service: result.rows[0] });
    }

    if (url.pathname === '/api/catalog/addons' && req.method === 'GET') {
      try {
        const serviceSlug = url.searchParams.get('service');
        const segmentSlug = url.searchParams.get('segment');
        const result = await client.query(
          `SELECT code, name, description, amount_cents, billing_cycle, service_slug
           FROM public.commercial_addons WHERE active = TRUE
             ${serviceSlug ? 'AND (service_slug IS NULL OR service_slug = $1)' : ''}
             ${segmentSlug ? `AND $${serviceSlug ? 2 : 1}=ANY(eligible_segments)` : ''}
           ORDER BY name`,
          [serviceSlug, segmentSlug].filter(Boolean)
        );
        return json(res, 200, { addons: result.rows || [] });
      } catch (err) {
        const incidentId = randomUUID();
        console.error(`[API CATALOG ADDONS ERROR ${incidentId}]`, {
          message: err.message,
          code: err.code,
          table: err.table,
          stack: err.stack,
        });
        return json(res, 500, { error: 'Não foi possível carregar os opcionais agora. Tente novamente em instantes.', incidentId });
      }
    }

    const pricingQuoteMatch = url.pathname.match(/^\/api\/commerce\/pricing-quotes\/([0-9a-f-]+)$/i);
    if (pricingQuoteMatch && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Entre na conta vinculada a proposta para continuar.' });
      const quoteResult = await client.query(
        `SELECT q.* FROM public.commercial_pricing_quotes q
         WHERE q.id=$1 AND q.user_id=$2 AND q.consumed=FALSE AND q.expires_at>NOW()`,
        [pricingQuoteMatch[1], sessionProfile.id],
      );
      const quote = quoteResult.rows[0];
      if (!quote) return json(res, 404, { error: 'Cotacao expirada, utilizada ou nao vinculada a esta conta.', code: 'INVALID_QUOTE' });
      const normalized = quote.normalized_selection || {};
      return json(res, 200, {
        quoteId: quote.id,
        expiresAt: quote.expires_at,
        serviceSlug: quote.service_slug,
        serviceName: normalized.serviceName || quote.service_slug,
        templateSlug: quote.template_slug,
        planId: quote.plan_id,
        oneTimeItems: quote.one_time_items || [],
        monthlyItems: quote.monthly_items || [],
        oneTimeTotalCents: Number(quote.one_time_total_cents),
        monthlyTotalCents: Number(quote.monthly_total_cents),
        proposalId: quote.crm_proposal_id || null,
      });
    }

    if (url.pathname === '/api/commerce/preview' && req.method === 'POST') {
      try {
        const body = await readJson(req);
        let draft = null;
        if (body.draftId) {
          const draftResult = await client.query(
            `SELECT * FROM public.commercial_store_drafts
             WHERE id = $1 AND (user_id IS NULL OR user_id = $2)`,
            [body.draftId, sessionProfile?.id || null],
          );
          draft = draftResult.rows[0];
          if (!draft) return json(res, 404, { error: 'Rascunho de contratação não encontrado.', code: 'DRAFT_NOT_FOUND' });
          if (sessionProfile && !draft.user_id) {
            await client.query('UPDATE public.commercial_store_drafts SET user_id = $2, updated_at = NOW() WHERE id = $1', [draft.id, sessionProfile.id]);
          }
        }
        const domain = body.domain?.name ? { ...body.domain, name: normalizeDomainName(body.domain.name) } : null;
        const selection = await calculateCommercialSelection(client, {
          serviceSlug: body.serviceSlug || draft?.service_slug,
          planId: body.planId || draft?.plan_id,
          templateId: body.templateId || draft?.model_id,
          addonCodes: draft ? [] : body.addonCodes || [],
          domain,
          billingCycle: body.billingCycle,
        });
        let acquisitionFunnel = null;
        if (body.demoProjectKey || body.funnelSessionKey || body.funnelAccessToken) {
          const ownedDemoCheckout = Boolean(body.demoProjectKey);
          const lookupKey = String(ownedDemoCheckout ? body.demoProjectKey : body.funnelSessionKey || '');
          if (!UUID_PATTERN.test(lookupKey)) {
            throw httpError(401, 'Sessão de campanha inválida.', 'INVALID_FUNNEL_SESSION');
          }
          if (ownedDemoCheckout && !sessionProfile) {
            throw httpError(401, 'Faça login para contratar sua demonstração.', 'AUTH_REQUIRED');
          }
          const funnelResult = await client.query(
            `SELECT s.id,s.public_key,s.user_id,s.access_token_hash,s.selected_amount_cents,s.selected_addons,s.expires_at,
                    c.service_slug,p.owner_user_id,p.share_key,p.demo_status,p.expires_at AS demo_expires_at,
                    p.segment_slug,p.template_slug,p.business_name
             FROM public.acquisition_funnel_sessions s
             JOIN public.acquisition_campaigns c ON c.id=s.campaign_id
             JOIN public.acquisition_preview_projects p ON p.session_id=s.id
             WHERE ${ownedDemoCheckout
               ? 'p.share_key=$1 AND p.owner_user_id=$2'
               : 's.public_key=$1'}`,
            ownedDemoCheckout ? [lookupKey, sessionProfile.id] : [lookupKey],
          );
          const funnel = funnelResult.rows[0];
          const presentedHash = body.funnelAccessToken ? createHash('sha256').update(String(body.funnelAccessToken)).digest('hex') : '';
          const ownsDemo = Boolean(funnel && sessionProfile?.id
            && (funnel.user_id === sessionProfile.id || funnel.owner_user_id === sessionProfile.id));
          const funnelActive = Boolean(funnel && new Date(funnel.expires_at).getTime() > Date.now());
          const tokenMatches = Boolean(funnelActive && presentedHash && secureTextEqual(funnel.access_token_hash, presentedHash));
          if (!funnel || (ownedDemoCheckout ? !ownsDemo : (!ownsDemo && !tokenMatches))) {
            throw httpError(401, 'Sessão de campanha inválida ou expirada.', 'INVALID_FUNNEL_SESSION');
          }
          if (ownsDemo && funnel.user_id !== sessionProfile.id) {
            await client.query(
              'UPDATE public.acquisition_funnel_sessions SET user_id=$2,updated_at=NOW() WHERE id=$1',
              [funnel.id, sessionProfile.id],
            );
          }
          if (funnel.service_slug !== selection.service.slug || !Number.isInteger(Number(funnel.selected_amount_cents))) {
            throw httpError(409, 'Finalize a escolha de investimento antes do checkout.', 'FUNNEL_PRICING_REQUIRED');
          }
          const chosenAmount = Number(funnel.selected_amount_cents);
          const baseItem = selection.oneTimeItems[0];
          if (!baseItem) throw httpError(409, 'A contratação não possui item de ativação.', 'ACTIVATION_ITEM_REQUIRED');
          selection.oneTimeTotalCents += chosenAmount - Number(baseItem.amountCents);
          baseItem.amountCents = chosenAmount;
          baseItem.name = `${selection.service.name} — Ativação personalizada`;
          const funnelAddonCodes = Array.isArray(funnel.selected_addons) ? funnel.selected_addons : [];
          if (funnelAddonCodes.length) {
            const funnelAddons = await client.query(
              `SELECT code,name,amount_cents,billing_cycle FROM public.commercial_addons
               WHERE active=TRUE AND code=ANY($1) AND (service_slug IS NULL OR service_slug=$2)`,
              [funnelAddonCodes, selection.service.slug],
            );
            const includedAddonCodes = new Set([
              ...selection.oneTimeItems.map((item) => item.code),
              ...selection.monthlyItems.map((item) => item.code),
            ]);
            for (const addon of funnelAddons.rows) {
              if (includedAddonCodes.has(addon.code)) continue;
              const item = { code: addon.code, name: addon.name, amountCents: Number(addon.amount_cents), billingCycle: addon.billing_cycle };
              if (addon.billing_cycle === 'monthly') {
                selection.monthlyItems.push(item);
                selection.monthlyTotalCents += item.amountCents;
              } else {
                selection.oneTimeItems.push(item);
                selection.oneTimeTotalCents += item.amountCents;
              }
            }
          }
          acquisitionFunnel = {
            sessionId: funnel.id,
            publicKey: funnel.public_key,
            segmentSlug: funnel.segment_slug,
            templateSlug: funnel.template_slug,
            businessName: funnel.business_name,
          };
        }
        if (draft) {
          const domainFee = selection.oneTimeItems.find((item) => item.code === 'domain-registration')?.amountCents || 0;
          const baseActivation = selection.oneTimeTotalCents - domainFee;
          const optionalActivation = Math.max(0, Number(draft.snapshot_activation_cents || 0) - baseActivation);
          const optionalMonthly = Math.max(0, Number(draft.snapshot_monthly_cents || 0) - selection.monthlyTotalCents);
          if (optionalActivation > 0) selection.oneTimeItems.push({ code: 'store-options-activation', name: 'Opcionais da loja — ativação', amountCents: optionalActivation, billingCycle: 'one_time' });
          if (optionalMonthly > 0) selection.monthlyItems.push({ code: 'store-options-monthly', name: 'Opcionais da loja — mensalidade', amountCents: optionalMonthly, billingCycle: 'monthly' });
          selection.oneTimeTotalCents += optionalActivation;
          selection.monthlyTotalCents += optionalMonthly;
        }

        const quoteId = randomUUID();
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

        await client.query(
          `INSERT INTO public.commercial_pricing_quotes
             (id, user_id, session_draft_id, service_slug, template_slug, plan_id, addon_codes, domain_name, domain_mode,
              one_time_items, monthly_items, one_time_total_cents, monthly_total_cents, pricing_version, expires_at, normalized_selection)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, '2026-08-15.1', $14, $15)`,
          [
            quoteId,
            sessionProfile?.id || null,
            body.draftId || null,
            selection.service.slug,
            selection.template?.slug || null,
            selection.plan?.id || null,
            JSON.stringify(body.addonCodes || []),
            domain?.name || null,
            domain?.mode || null,
            JSON.stringify(selection.oneTimeItems),
            JSON.stringify(selection.monthlyItems),
            selection.oneTimeTotalCents,
            selection.monthlyTotalCents,
            expiresAt,
            JSON.stringify({
              serviceSlug: selection.service.slug,
              serviceName: selection.service.name,
              planId: selection.plan?.id || null,
              planName: selection.plan?.name || null,
              templateId: selection.template?.id || null,
              templateSlug: selection.template?.slug || acquisitionFunnel?.templateSlug || null,
              templateName: selection.template?.name || (acquisitionFunnel ? `Site de ${acquisitionFunnel.businessName}` : null),
              variantSlug: acquisitionFunnel?.segmentSlug || null,
              variantName: acquisitionFunnel?.segmentSlug || null,
              addonCodes: body.addonCodes || [],
              domain,
              oneTimeTotalCents: selection.oneTimeTotalCents,
              monthlyTotalCents: selection.monthlyTotalCents,
              billingCycle: selection.billingCycle,
              recurring: selection.recurring,
              acquisitionFunnel,
            }),
          ],
        );

        return json(res, 200, {
          quoteId,
          expiresAt,
          pricingVersion: '2026-08-15.1',
          currency: 'BRL',
          serviceSlug: selection.service.slug,
          serviceName: selection.service.name,
          templateSlug: selection.template?.slug || null,
          planId: selection.plan?.id || null,
          domain: body.domain || null,
          oneTimeItems: selection.oneTimeItems,
          monthlyItems: selection.monthlyItems,
          oneTimeTotalCents: selection.oneTimeTotalCents,
          monthlyTotalCents: selection.monthlyTotalCents,
          billingCycle: selection.billingCycle,
          recurring: selection.recurring,
        });
      } catch (err) {
        if (err.statusCode) {
          return json(res, err.statusCode, { error: err.message, code: err.code || 'VALIDATION_ERROR' });
        }
        const incidentId = randomUUID();
        console.error(`[COMMERCE PREVIEW EXCEPTION ${incidentId}]`, {
          endpoint: '/api/commerce/preview',
          incidentId,
          userId: sessionProfile?.id || null,
          pgCode: err.code,
          constraint: err.constraint,
          table: err.table,
          message: err.message,
          stack: err.stack,
        });
        return json(res, 500, {
          error: 'Não foi possível calcular a contratação.',
          code: 'COMMERCE_PREVIEW_FAILED',
          incidentId,
        });
      }
    }

    if ((url.pathname === '/api/catalog/plans' || url.pathname === '/api/admin/catalog/plans') && req.method === 'GET') {
      const result = await client.query(
        `SELECT id, name, monthly_amount_cents, activation_amount_cents, annual_monthly_amount_cents, active, sort_order, updated_at
         FROM public.commercial_plans ${isAdminRoute ? '' : 'WHERE active = TRUE'} ORDER BY sort_order, name`,
      );
      return json(res, 200, { plans: result.rows });
    }

    if (url.pathname === '/api/admin/catalog/plans' && req.method === 'PATCH') {
      const body = await readJson(req);
      const monthly = Number(body.monthlyAmountCents);
      const activation = Number(body.activationAmountCents);
      const order = Number(body.sortOrder);
      if (!String(body.id || '') || !Number.isInteger(monthly) || monthly <= 0 || !Number.isInteger(activation) || activation <= 0 || !Number.isInteger(order)) {
        return json(res, 400, { error: 'Plano ou valores inválidos.' });
      }
      const result = await client.query(
        `UPDATE public.commercial_plans SET monthly_amount_cents = $1, activation_amount_cents = $2,
           active = $3, sort_order = $4, updated_at = NOW(), updated_by = $5 WHERE id = $6 RETURNING *`,
        [monthly, activation, body.active !== false, order, sessionProfile.id, body.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Plano não encontrado.' });
      return json(res, 200, { plan: result.rows[0] });
    }

    if ((url.pathname === '/api/catalog/plans' || url.pathname === '/api/admin/catalog/plans') && req.method === 'GET') {
      const result = await client.query(
        `SELECT id, name, monthly_amount_cents, activation_amount_cents, annual_monthly_amount_cents, active, sort_order, updated_at
         FROM public.commercial_plans ${isAdminRoute ? '' : 'WHERE active = TRUE'} ORDER BY sort_order, name`,
      );
      return json(res, 200, { plans: result.rows });
    }

    if (url.pathname === '/api/admin/catalog/plans' && req.method === 'PATCH') {
      const body = await readJson(req);
      const monthly = Number(body.monthlyAmountCents);
      const activation = Number(body.activationAmountCents);
      const order = Number(body.sortOrder);
      if (!String(body.id || '') || !Number.isInteger(monthly) || monthly <= 0 || !Number.isInteger(activation) || activation <= 0 || !Number.isInteger(order)) {
        return json(res, 400, { error: 'Plano ou valores inválidos.' });
      }
      const result = await client.query(
        `UPDATE public.commercial_plans SET monthly_amount_cents = $1, activation_amount_cents = $2,
           active = $3, sort_order = $4, updated_at = NOW(), updated_by = $5 WHERE id = $6 RETURNING *`,
        [monthly, activation, body.active !== false, order, sessionProfile.id, body.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Plano não encontrado.' });
      return json(res, 200, { plan: result.rows[0] });
    }

    if (url.pathname === '/api/admin/catalog/services' && req.method === 'PATCH') {
      const body = await readJson(req);
      const slug = String(body.slug || '').trim();
      const priceCents = body.priceCents === null || body.priceCents === '' ? null : Number(body.priceCents);
      const sortOrder = Number(body.sortOrder);
      if (!slug || (priceCents !== null && (!Number.isInteger(priceCents) || priceCents < 0))) {
        return json(res, 400, { error: 'Serviço ou preço inválido.' });
      }
      if (!Number.isInteger(sortOrder)) return json(res, 400, { error: 'Ordem inválida.' });
      const result = await client.query(
        `UPDATE public.commercial_services
         SET price_cents = $1, price_label = $2, recurring = $3, active = $4,
             sort_order = $5, updated_at = NOW(), updated_by = $6
         WHERE slug = $7
         RETURNING slug, name, category, price_cents, price_label, recurring, active, sort_order, updated_at`,
        [priceCents, String(body.priceLabel || '').trim() || 'sob orçamento', body.recurring === true,
          body.active !== false, sortOrder, sessionProfile.id, slug],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Serviço não encontrado.' });
      return json(res, 200, { service: result.rows[0] });
    }

    if (url.pathname === '/api/commerce/orders' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para consultar seus pedidos.' });
      try {
        await ensureCommercialCatalogSchema(client);
        await ensureAppSchema(client);
        const result = await client.query(
          `SELECT o.id, o.item_type, o.item_id, o.item_name, o.amount_cents, o.recurring, o.status,
                  o.checkout_url, o.created_at, o.updated_at, o.paid_at, o.subtotal_cents, o.total_cents,
                  o.currency, o.service_slug_snapshot, o.service_name_snapshot, o.plan_name_snapshot,
                  o.template_name_snapshot, o.domain_fqdn, o.engagement_id,
                  COALESCE(jsonb_agg(jsonb_build_object(
                    'kind', i.item_kind, 'code', i.item_code, 'name', i.name_snapshot,
                    'amountCents', i.total_amount_cents, 'billingCycle', i.billing_cycle,
                    'metadata', i.metadata
                  ) ORDER BY i.created_at) FILTER (WHERE i.id IS NOT NULL), '[]'::jsonb) AS items
           FROM public.commercial_orders o
           LEFT JOIN public.commercial_order_items i ON i.order_id=o.id
           WHERE o.user_id = $1
           GROUP BY o.id ORDER BY o.created_at DESC`,
          [sessionProfile.id],
        );
        return json(res, 200, { orders: result.rows });
      } catch (err) {
        const incidentId = randomUUID();
        console.error(`[Commerce Orders API Error ${incidentId}]`, err);
        return json(res, 500, { error: 'Não foi possível consultar seus pedidos agora. Tente novamente em instantes.', incidentId });
      }
    }

    if (url.pathname === '/api/commerce/orders' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para contratar.' });
      if (!requireVerifiedEmail(res, sessionProfile)) return;
      const body = await readJson(req);
      const idempotencyHeader = String(req.headers['idempotency-key'] || '').trim();
      const quoteId = body.quoteId ? String(body.quoteId).trim() : null;
      if (!quoteId) return json(res, 400, { error: 'Cotação obrigatória. Atualize o resumo da contratação.', code: 'QUOTE_REQUIRED' });
      if (idempotencyHeader.length < 8 || idempotencyHeader.length > 200) {
        return json(res, 400, { error: 'Chave de idempotência inválida.', code: 'IDEMPOTENCY_KEY_REQUIRED' });
      }

      const mpConfig = mercadoPagoConfig();
      const accessToken = mpConfig.accessToken;
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });

      const existingOrder = await client.query(
        `SELECT id, checkout_url, status, pricing_quote_id FROM public.commercial_orders
         WHERE user_id = $1 AND idempotency_key = $2`,
        [sessionProfile.id, idempotencyHeader],
      );
      if (existingOrder.rows[0]) {
        return json(res, 200, {
          orderId: existingOrder.rows[0].id,
          checkoutUrl: existingOrder.rows[0].checkout_url,
          status: existingOrder.rows[0].status,
          quoteId: existingOrder.rows[0].pricing_quote_id,
          idempotentReplay: true,
        });
      }

      let orderId;
      let selection;
      let finalAmountCents;
      let baseUrl;
      // Loja V2: garante client_addons/plan_period_amount_cents antes da tx.
      await ensureStoreSchema(client).catch((schemaError) => console.error('[Store Schema]', schemaError.message || schemaError));
      await client.query('BEGIN');
      try {
        const quoteResult = await client.query(
          `SELECT * FROM public.commercial_pricing_quotes
           WHERE id = $1 AND user_id = $2 AND consumed = FALSE AND expires_at > NOW()
           FOR UPDATE`,
          [quoteId, sessionProfile.id],
        );
        const quoteRecord = quoteResult.rows[0];
        if (!quoteRecord) {
          await client.query('ROLLBACK');
          return json(res, 400, { error: 'Cotação expirada, utilizada ou não pertencente a esta conta.', code: 'INVALID_QUOTE' });
        }

        const normalizedSelection = quoteRecord.normalized_selection || {};
        selection = {
          service: {
            slug: quoteRecord.service_slug,
            name: normalizedSelection.serviceName || quoteRecord.service_slug,
          },
          template: normalizedSelection.templateId ? {
            id: normalizedSelection.templateId,
            slug: normalizedSelection.templateSlug,
            name: normalizedSelection.templateName,
          } : null,
          plan: normalizedSelection.planId ? {
            id: normalizedSelection.planId,
            name: normalizedSelection.planName,
          } : null,
          domain: normalizedSelection.domain || null,
          oneTimeItems: Array.isArray(quoteRecord.one_time_items) ? quoteRecord.one_time_items : [],
          monthlyItems: Array.isArray(quoteRecord.monthly_items) ? quoteRecord.monthly_items : [],
          oneTimeTotalCents: Number(quoteRecord.one_time_total_cents),
          monthlyTotalCents: Number(quoteRecord.monthly_total_cents),
          billingCycle: normalizedSelection.billingCycle === 'annual' ? 'annual' : 'monthly',
          recurring: normalizedSelection.recurring || null,
        };
        finalAmountCents = selection.oneTimeTotalCents > 0 ? selection.oneTimeTotalCents : selection.monthlyTotalCents;
        if (!Number.isInteger(finalAmountCents) || finalAmountCents <= 0) {
          await client.query('ROLLBACK');
          return json(res, 409, { error: 'Esta contratação precisa de orçamento antes do pagamento.' });
        }

        orderId = randomUUID();
        let crmLeadId = null;
        if (quoteRecord.crm_proposal_id) {
          const crmRelation = await client.query(
            `SELECT o.lead_id FROM public.crm_proposals p
             JOIN public.crm_opportunities o ON o.id=p.opportunity_id WHERE p.id=$1`,
            [quoteRecord.crm_proposal_id],
          );
          crmLeadId = crmRelation.rows[0]?.lead_id || null;
        }
        const protocol = String(req.headers['x-forwarded-proto'] || (process.env.NODE_ENV === 'production' ? 'https' : 'http')).split(',')[0].trim();
        const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${protocol}://${host}`;

        const clearItemName = [
          selection.service.name || selection.service.slug,
          selection.template?.name ? `Modelo ${selection.template.name}` : null,
          selection.plan?.name ? `Plano ${selection.plan.name}` : null,
        ].filter(Boolean).join(' — ');

        await client.query(
          `INSERT INTO public.commercial_orders
            (id, user_id, item_id, item_name, amount_cents, subtotal_cents, total_cents, currency,
             recurring, customer_notes, draft_id, pricing_quote_id, idempotency_key, store_snapshot,
             service_slug_snapshot, service_name_snapshot, plan_name_snapshot, template_name_snapshot, domain_fqdn,
             crm_proposal_id, crm_lead_id, status)
           VALUES ($1,$2,$3,$4,$5,$5,$5,'BRL',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'payment_pending')`,
          [
            orderId,
            sessionProfile.id,
            selection.service.slug,
            clearItemName,
            finalAmountCents,
            true,
            String(body.notes || '').trim().slice(0, 2000) || null,
            quoteRecord.session_draft_id || null,
            quoteId,
            idempotencyHeader,
            JSON.stringify(normalizedSelection),
            selection.service.slug,
            selection.service.name || selection.service.slug,
            selection.plan?.name || null,
            selection.template?.name || null,
            selection.domain?.name || null,
            quoteRecord.crm_proposal_id || null,
            crmLeadId,
          ],
        );

        if (normalizedSelection.acquisitionFunnel?.sessionId) {
          await client.query(
            `UPDATE public.acquisition_funnel_sessions
             SET user_id=$2,order_id=$3,current_step='checkout',status='checkout',last_activity_at=NOW(),updated_at=NOW()
             WHERE id=$1 AND (user_id IS NULL OR user_id=$2)`,
            [normalizedSelection.acquisitionFunnel.sessionId, sessionProfile.id, orderId],
          );
          await client.query(
            `INSERT INTO public.acquisition_funnel_events(session_id,campaign_id,variant_id,event_name,event_key,properties)
             SELECT id,campaign_id,variant_id,'checkout_started','order:'||$2,jsonb_build_object('orderId',$2::text)
             FROM public.acquisition_funnel_sessions WHERE id=$1
             ON CONFLICT(session_id,event_key) WHERE event_key IS NOT NULL DO NOTHING`,
            [normalizedSelection.acquisitionFunnel.sessionId, orderId],
          );
        }

        await client.query(
          `INSERT INTO public.commercial_order_items
            (order_id, item_kind, item_code, name_snapshot, quantity, unit_amount_cents, total_amount_cents, billing_cycle, metadata)
           VALUES ($1, 'service', $2, $3, 1, 0, 0, 'one_time', $4)`,
          [orderId, selection.service.slug, selection.service.name, JSON.stringify({
            templateId: selection.template?.id || null,
            templateSlug: selection.template?.slug || null,
            templateName: selection.template?.name || null,
          })],
        );
        for (const item of [...selection.oneTimeItems, ...selection.monthlyItems]) {
          await client.query(
            `INSERT INTO public.commercial_order_items
              (order_id, item_kind, item_code, name_snapshot, quantity, unit_amount_cents, total_amount_cents, billing_cycle)
             VALUES ($1, $2, $3, $4, 1, $5, $6, $7)`,
            [
              orderId,
              item.code.startsWith('domain') ? 'domain' : item.code.startsWith('plan') || item.code.startsWith('activation') ? 'plan' : 'addon',
              item.code,
              item.name,
              item.amountCents,
              item.amountCents,
              item.billingCycle,
            ],
          );
        }

        const invoiceId = randomUUID();
        await client.query(
          `INSERT INTO public.invoices
            (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','ativacao',NOW() + INTERVAL '1 day')`,
          [invoiceId, sessionProfile.id, orderId, `FAT-${orderId.slice(0, 8).toUpperCase()}`, `Contratação — ${clearItemName}`, finalAmountCents],
        );
        for (const item of selection.oneTimeItems) {
          await client.query(
            `INSERT INTO public.invoice_items(invoice_id,item_code,description,amount_cents,billing_cycle)
             VALUES ($1,$2,$3,$4,$5)`,
            [invoiceId, item.code, item.name, item.amountCents, item.billingCycle],
          );
        }

        // Contrato recorrente do pedido: a ativação é cobrada agora; a
        // assinatura (preapproval) é criada quando o webhook confirmar.
        const recurringTermsForOrder = selection.recurring && Number(selection.recurring.periodAmountCents) > 0
          ? selection.recurring
          : (selection.monthlyTotalCents > 0
            ? recurringTerms({ billingCycle: selection.billingCycle, monthlyCents: selection.monthlyTotalCents })
            : null);
        let planContractId = null;
        if (selection.plan?.id && recurringTermsForOrder) {
          await ensureCustomerSuccessSchema(client);
          // Base do plano sem add-ons: o período já vem somado com os
          // add-ons mensais; a base permite recalcular ao pausar/cancelar.
          const periodBase = computePlanPeriodBaseCents({
            periodAmountCents: recurringTermsForOrder.periodAmountCents,
            periodMonths: recurringTermsForOrder.periodMonths,
            monthlyItems: selection.monthlyItems,
          });
          const hasPlanPeriodColumn = await planPeriodColumnExists(client);
          const contractResult = await client.query(
            hasPlanPeriodColumn
              ? `INSERT INTO public.commercial_plan_contracts
                  (user_id, plan_id, plan_name, monthly_amount_cents, activation_amount_cents,
                   status, service_slug, order_id, billing_cycle, currency, plan_period_amount_cents)
                 VALUES ($1,$2,$3,$4,$5,'activation_pending',$6,$7,$8,'BRL',$9)
                 RETURNING id`
              : `INSERT INTO public.commercial_plan_contracts
                  (user_id, plan_id, plan_name, monthly_amount_cents, activation_amount_cents,
                   status, service_slug, order_id, billing_cycle, currency)
                 VALUES ($1,$2,$3,$4,$5,'activation_pending',$6,$7,$8,'BRL')
                 RETURNING id`,
            [
              sessionProfile.id,
              selection.plan.id,
              selection.plan.name || selection.plan.id,
              recurringTermsForOrder.periodAmountCents,
              selection.oneTimeTotalCents > 0 ? selection.oneTimeTotalCents : recurringTermsForOrder.periodAmountCents,
              selection.service.slug,
              orderId,
              recurringTermsForOrder.billingCycle,
              ...(hasPlanPeriodColumn ? [periodBase.baseCents] : []),
            ],
          );
          planContractId = contractResult.rows[0]?.id || null;
          if (planContractId) {
            const activationPlanCents = (selection.oneTimeItems || [])
              .filter((item) => String(item.code || '').startsWith('activation-'))
              .reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
            await client.query(
              `UPDATE public.commercial_plan_contracts
               SET activation_plan_cents=$2, one_time_addons_cents=$3, updated_at=NOW() WHERE id=$1`,
              [planContractId, activationPlanCents,
                Math.max(0, Number(selection.oneTimeTotalCents || 0) - activationPlanCents)],
            ).catch(() => undefined);
          }
        }

        // Loja V2: add-ons da seleção nascem pendentes e ativam no pagamento.
        const selectionAddons = extractSelectionAddons(selection);
        if (selectionAddons.length > 0 && await clientAddonsTableExists(client)) {
          const addonSnapshots = await client.query(
            `SELECT code, name, amount_cents, billing_cycle, COALESCE(cost_cents, 0) AS cost_cents
             FROM public.commercial_addons WHERE code = ANY($1)`,
            [selectionAddons.map((addon) => addon.code)],
          );
          const snapshotByCode = new Map(addonSnapshots.rows.map((row) => [row.code, row]));
          for (const addon of selectionAddons) {
            const snapshot = snapshotByCode.get(addon.code);
            await client.query(
              `INSERT INTO public.client_addons
                (user_id, addon_code, addon_name, billing_cycle, amount_cents, cost_cents, status, order_id, contract_id)
               VALUES ($1,$2,$3,$4,$5,$6,'pendente',$7,$8)
               ON CONFLICT (user_id, addon_code) WHERE status IN ('pendente', 'active', 'paused', 'aguardando_autorizacao', 'suspenso') DO NOTHING`,
              [
                sessionProfile.id,
                addon.code,
                snapshot?.name || addon.name,
                snapshot?.billing_cycle || addon.billingCycle,
                snapshot ? Number(snapshot.amount_cents) : addon.amountCents,
                snapshot ? Number(snapshot.cost_cents || 0) : 0,
                orderId,
                planContractId,
              ],
            );
          }
        }

        await client.query(
          `UPDATE public.commercial_pricing_quotes
           SET consumed = TRUE, consumed_at = NOW(), consumed_order_id = $2
           WHERE id = $1`,
          [quoteId, orderId],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        if (String(err.code) === '23505') {
          const replay = await client.query(
            `SELECT id, checkout_url, status, pricing_quote_id FROM public.commercial_orders
             WHERE user_id = $1 AND idempotency_key = $2`,
            [sessionProfile.id, idempotencyHeader],
          );
          if (replay.rows[0]) return json(res, 200, { orderId: replay.rows[0].id, checkoutUrl: replay.rows[0].checkout_url, status: replay.rows[0].status, quoteId: replay.rows[0].pricing_quote_id, idempotentReplay: true });
        }
        if (err.statusCode) {
          return json(res, err.statusCode, { error: err.message, code: err.code || 'COMMERCE_ORDER_FAILED' });
        }
        const incidentId = randomUUID();
        console.error(`[COMMERCE ORDER EXCEPTION ${incidentId}]`, {
          endpoint: '/api/commerce/orders',
          incidentId,
          userId: sessionProfile?.id || null,
          pgCode: err.code,
          constraint: err.constraint,
          table: err.table,
          message: err.message,
          stack: err.stack,
        });
        return json(res, 500, {
          error: 'Falha ao criar o pedido. Tente novamente ou entre em contato com nosso suporte.',
          code: 'COMMERCE_ORDER_FAILED',
          incidentId,
        });
      }

      // Pre-initialize service engagement in background/after commit
      try {
        const policyResult = await client.query(
          `SELECT * FROM public.service_workflow_policies WHERE service_slug = $1 ORDER BY version DESC LIMIT 1`,
          [selection.service.slug],
        );
        const policy = policyResult.rows[0] || {
          workflow_key: `flow_${selection.service.slug.replace(/-/g, '_')}`,
          version: 1,
          execution_mode: 'client_admin',
          requires_project: ['sites', 'sites-prontos', 'landing-pages', 'lojas-virtuais', 'sistemas'].includes(selection.service.slug),
        };

        const engagementResult = await client.query(
          `INSERT INTO public.service_engagements
            (public_code, user_id, service_slug, service_name_snapshot, service_category,
             template_id, template_slug_snapshot, template_name_snapshot, plan_id, plan_name_snapshot,
             workflow_key, workflow_version, execution_mode, status, source_kind, source_order_id,
             activation_amount_cents, monthly_amount_cents, currency)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'awaiting_payment','order',$14,$15,$16,'BRL')
           RETURNING id`,
          [
            `ENG-${randomUUID().slice(0, 8).toUpperCase()}`,
            sessionProfile.id,
            selection.service.slug,
            selection.service.name || selection.service.slug,
            'digital',
            selection.template?.id || null,
            selection.template?.slug || null,
            selection.template?.name || null,
            selection.plan?.id || null,
            selection.plan?.name || null,
            policy.workflow_key,
            policy.version || 1,
            policy.execution_mode || 'client_admin',
            orderId,
            finalAmountCents,
            selection.monthlyTotalCents || 0,
          ],
        );
        const newEngagementId = engagementResult.rows[0]?.id;
        if (newEngagementId) {
          await client.query('UPDATE public.commercial_orders SET engagement_id = $2 WHERE id = $1', [orderId, newEngagementId]);
        }
      } catch (engErr) {
        console.warn('[Engagement Pre-create Warning]', engErr.message || engErr);
      }

      let checkoutUrl = null;
      if (accessToken) {
        try {
          const externalReference = `order:${orderId}`;
          const oneTimePayload = {
            items: (selection.oneTimeItems.length > 0 ? selection.oneTimeItems : selection.monthlyItems).map((i) => ({
              id: i.code,
              title: i.name,
              quantity: 1,
              unit_price: i.amountCents / 100,
              currency_id: 'BRL',
            })),
            payer: { name: sessionProfile.name, email: sessionProfile.email },
            external_reference: externalReference,
            back_urls: {
              success: `${baseUrl}/checkout?status=success&order=${orderId}`,
              failure: `${baseUrl}/checkout?status=failure&order=${orderId}`,
              pending: `${baseUrl}/checkout?status=pending&order=${orderId}`,
            },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/commerce/webhook`,
          };

          const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
              'X-Idempotency-Key': `order-${idempotencyHeader}`,
            },
            body: JSON.stringify(oneTimePayload),
          });

          const providerData = await providerResponse.json();
          if (providerResponse.ok && pickCheckoutUrl(providerData, mpConfig.sandbox)) {
            checkoutUrl = pickCheckoutUrl(providerData, mpConfig.sandbox);
            await client.query(
              `UPDATE public.commercial_orders SET status = 'payment_pending', provider_reference = $2,
                 checkout_url = $3, updated_at = NOW() WHERE id = $1`,
              [orderId, String(providerData.id), checkoutUrl],
            );
          } else {
            console.warn('[Mercado Pago Preference Warning]', providerData?.message || providerData);
          }
        } catch (err) {
          console.warn('[Mercado Pago Preference Error]', err.message || err);
        }
      }

      return json(res, 201, { orderId, checkoutUrl, quoteId, status: 'payment_pending' });
    }

    if (url.pathname === '/api/commerce/plan-contracts' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para consultar seus planos.' });
      const result = await client.query(
        `SELECT id, plan_id, plan_name, monthly_amount_cents, activation_amount_cents, status,
                activation_checkout_url, subscription_checkout_url, created_at, updated_at, activated_at,
                billing_cycle, order_id, next_billing_at
         FROM public.commercial_plan_contracts WHERE user_id = $1 ORDER BY created_at DESC`,
        [sessionProfile.id],
      );
      return json(res, 200, { contracts: result.rows });
    }

    if (url.pathname === '/api/commerce/plan-contracts' && req.method === 'POST') {
      if (!featureEnabled('ENABLE_LEGACY_CONTRACT_CREATION', false)) {
        return json(res, 410, {
          error: 'Fluxo legado desativado. Use a cotação e o pedido itemizado do checkout.',
          code: 'LEGACY_CONTRACT_FLOW_RETIRED',
        });
      }
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para assinar um plano.' });
      const body = await readJson(req);
      const planId = String(body.planId || '').toLowerCase();
      const planResult = await client.query(
        `SELECT id, name, monthly_amount_cents AS monthly, activation_amount_cents AS activation
         FROM public.commercial_plans WHERE id = $1 AND active = TRUE`, [planId],
      );
      const plan = planResult.rows[0];
      if (!plan) return json(res, 400, { error: 'Plano inválido.' });
      const mpConfig = mercadoPagoConfig();
      const accessToken = mpConfig.accessToken;
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const contractId = randomUUID();
      const protocol = String(req.headers['x-forwarded-proto'] || (process.env.NODE_ENV === 'production' ? 'https' : 'http')).split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${protocol}://${host}`;
      await client.query(
        `INSERT INTO public.commercial_plan_contracts
          (id, user_id, plan_id, plan_name, monthly_amount_cents, activation_amount_cents)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [contractId, sessionProfile.id, planId, plan.name, plan.monthly, plan.activation],
      );
      const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `nextia-contract-${contractId}` },
        body: JSON.stringify({
          items: [{ id: planId, title: `Ativação - ${plan.name}`, quantity: 1, unit_price: plan.activation / 100, currency_id: 'BRL' }],
          payer: { name: sessionProfile.name, email: sessionProfile.email },
          external_reference: `contract:${contractId}:activation`,
          back_urls: { success: `${baseUrl}/checkout?status=success&contract=${contractId}`, failure: `${baseUrl}/checkout?status=failure&contract=${contractId}`, pending: `${baseUrl}/checkout?status=pending&contract=${contractId}` },
          auto_return: 'approved', notification_url: `${baseUrl}/api/commerce/webhook`,
        }),
      });
      const providerData = await providerResponse.json();
      if (!providerResponse.ok || !pickCheckoutUrl(providerData, mpConfig.sandbox)) {
        await client.query(`UPDATE public.commercial_plan_contracts SET status = 'failed', updated_at = NOW() WHERE id = $1`, [contractId]);
        return json(res, 502, { error: 'Não foi possível iniciar o pagamento da ativação.' });
      }
      await client.query(
        `UPDATE public.commercial_plan_contracts SET activation_preference_id = $2,
           activation_checkout_url = $3, updated_at = NOW() WHERE id = $1`,
        [contractId, String(providerData.id), pickCheckoutUrl(providerData, mpConfig.sandbox)],
      );
      return json(res, 201, { contractId, checkoutUrl: pickCheckoutUrl(providerData, mpConfig.sandbox) });
    }

    if (url.pathname === '/api/admin/commerce/reconcile' && req.method === 'POST') {
      const body = await readJson(req).catch(() => ({}));
      const summary = await reconcilePendingPayments(client, {
        limit: Math.min(Math.max(Number(body.limit) || 20, 1), 100),
        olderThanMinutes: Math.max(Number(body.olderThanMinutes) || 0, 0),
      });
      return json(res, 200, { reconciliation: summary, sandbox: mercadoPagoConfig().sandbox });
    }

    if (url.pathname === '/api/admin/commerce/orders' && req.method === 'GET') {
      const [result, contracts] = await Promise.all([client.query(
        `SELECT o.id, o.item_name, o.amount_cents, o.recurring, o.status, o.provider,
                o.created_at, o.updated_at, o.paid_at, p.name AS customer_name, p.email AS customer_email
         FROM public.commercial_orders o JOIN public.profiles p ON p.id = o.user_id
         ORDER BY o.created_at DESC`,
      ), client.query(
        `SELECT c.id, c.plan_id, c.plan_name, c.monthly_amount_cents, c.activation_amount_cents,
                c.status, c.created_at, c.updated_at, c.activated_at,
                p.name AS customer_name, p.email AS customer_email
         FROM public.commercial_plan_contracts c JOIN public.profiles p ON p.id = c.user_id
         ORDER BY c.created_at DESC`,
      )]);
      return json(res, 200, { orders: result.rows, contracts: contracts.rows });
    }

    if (url.pathname === '/api/admin/commerce/orders' && req.method === 'PATCH') {
      return json(res, 410, { error: 'Status financeiro é sincronizado exclusivamente pelo gateway.', code: 'GATEWAY_IS_FINANCIAL_SOURCE' });
    }

    // ===== Frente C: contrato Admin, fila de serviços, agenda, blog/páginas,
    // backup e serving por host =====
    const adminContractActionMatch = url.pathname.match(/^\/api\/admin\/commerce\/contracts\/([^/]+)\/(cancel|pause|resume|suspend|reactivate)$/);
    if ((adminContractActionMatch && req.method === 'POST')
      || (url.pathname === '/api/admin/commerce/contracts' && req.method === 'PATCH')) {
      await ensureStoreSchema(client).catch(() => undefined);
      const body = await readJson(req).catch(() => ({}));
      const contractId = adminContractActionMatch ? adminContractActionMatch[1] : String(body.contractId || body.id || '');
      const action = adminContractActionMatch ? adminContractActionMatch[2] : String(body.action || '');
      if (!UUID_PATTERN.test(contractId)) return json(res, 400, { error: 'Informe o contrato.' });
      if (!['cancel', 'pause', 'resume', 'suspend', 'reactivate'].includes(action)) {
        return json(res, 400, { error: 'Ação inválida. Use cancel, pause, resume, suspend ou reactivate.' });
      }
      const contract = (await client.query(
        'SELECT * FROM public.commercial_plan_contracts WHERE id=$1', [contractId],
      )).rows[0];
      if (!contract) return json(res, 404, { error: 'Contrato não encontrado.' });
      const mpConfig = mercadoPagoConfig();
      const mpPreapproval = async (status) => {
        if (!contract.subscription_id) return 'sem_assinatura';
        if (!mpConfig.configured) return 'falhou';
        try {
          const response = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval/${encodeURIComponent(contract.subscription_id)}`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${mpConfig.accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          });
          return response.ok ? 'ok' : 'falhou';
        } catch { return 'falhou'; }
      };
      if (action === 'cancel') {
        if (contract.status === 'cancelled') return json(res, 200, { contract, message: 'Contrato já cancelado.' });
        const immediate = body.immediate === true
          || ['subscription_pending', 'activation_pending', 'past_due', 'paused'].includes(contract.status);
        const effectiveAt = immediate ? new Date()
          : (contract.current_period_end ? new Date(contract.current_period_end)
            : (contract.next_billing_at ? new Date(contract.next_billing_at) : new Date()));
        const mpSync = await mpPreapproval('cancelled');
        await client.query('BEGIN');
        try {
          const updated = await client.query(
            `UPDATE public.commercial_plan_contracts SET
               status=CASE WHEN $2 THEN 'cancelled' ELSE status END,
               cancelled_at=CASE WHEN $2 THEN NOW() ELSE cancelled_at END,
               cancellation_requested_at=COALESCE(cancellation_requested_at,NOW()),
               cancellation_executed_at=NOW(), cancellation_executed_by=$3,
               cancel_effective_at=$4, cancel_at=$4,
               mp_sync_status=$5, mp_sync_at=NOW(),
               mp_sync_error=CASE WHEN $5='falhou' THEN 'Falha ao cancelar preapproval no MP' ELSE NULL END,
               version=version+1, updated_at=NOW()
             WHERE id=$1 RETURNING *`,
            [contractId, immediate, sessionProfile.id, effectiveAt.toISOString(), mpSync],
          );
          if (immediate) {
            await suspendSiteForBilling(client, { userId: contract.user_id, reason: 'plano cancelado' });
          }
          await client.query(
            `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Cancelamento do plano executado',$2,'payment')`,
            [contract.user_id, immediate
              ? 'Seu plano foi cancelado e o site suspenso. Seu conteúdo continua guardado.'
              : `Seu plano foi cancelado no Mercado Pago e o site fica no ar até ${effectiveAt.toLocaleDateString('pt-BR')}.`],
          ).catch(() => undefined);
          await client.query(
            `INSERT INTO public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
             VALUES($1,'admin.contract_cancelled','commercial_plan_contract',$2,$3)`,
            [sessionProfile.id, contractId, JSON.stringify({ immediate, mpSync, effectiveAt: effectiveAt.toISOString() })],
          ).catch(() => undefined);
          await client.query('COMMIT');
          return json(res, 200, {
            contract: updated.rows[0], mpSync, immediate, cancelEffectiveAt: effectiveAt.toISOString(),
            message: mpSync === 'falhou'
              ? 'Cancelamento registrado, mas o Mercado Pago não confirmou o cancelamento da preapproval — tente de novo pelo Admin.'
              : (immediate ? 'Plano cancelado e site suspenso.' : 'Preapproval cancelada; site no ar até o fim do período pago.'),
          });
        } catch (err) { await client.query('ROLLBACK').catch(() => undefined); throw err; }
      }
      if (action === 'pause' || action === 'suspend') {
        const mpSync = action === 'pause' ? await mpPreapproval('paused') : 'sem_assinatura';
        await client.query('BEGIN');
        try {
          const updated = await client.query(
            `UPDATE public.commercial_plan_contracts SET status='paused',mp_sync_status=$2,mp_sync_at=NOW(),
               version=version+1,updated_at=NOW() WHERE id=$1 RETURNING *`,
            [contractId, mpSync],
          );
          await suspendSiteForBilling(client, {
            userId: contract.user_id,
            reason: action === 'pause' ? 'assinatura pausada pela equipe' : 'site suspenso pela equipe',
          });
          await client.query('COMMIT');
          return json(res, 200, { contract: updated.rows[0], mpSync, message: 'Contrato pausado e site suspenso.' });
        } catch (err) { await client.query('ROLLBACK').catch(() => undefined); throw err; }
      }
      // resume/reactivate
      const mpSync = await mpPreapproval('authorized');
      await client.query('BEGIN');
      try {
        const updated = await client.query(
          `UPDATE public.commercial_plan_contracts SET status='active',grace_until=NULL,suspended_at=NULL,
             mp_sync_status=$2,mp_sync_at=NOW(),version=version+1,updated_at=NOW() WHERE id=$1 RETURNING *`,
          [contractId, mpSync],
        );
        await reactivateSiteForBilling(client, { userId: contract.user_id });
        await client.query('COMMIT');
        return json(res, 200, { contract: updated.rows[0], mpSync, message: 'Contrato reativado e site no ar.' });
      } catch (err) { await client.query('ROLLBACK').catch(() => undefined); throw err; }
    }

    if (url.pathname === '/api/admin/store/service-requests' && req.method === 'GET') {
      await ensureStoreSchema(client).catch(() => undefined);
      const status = String(url.searchParams.get('status') || '').trim();
      const result = await client.query(
        `SELECT r.*, p.name AS customer_name, p.email AS customer_email,
                (r.due_at IS NOT NULL AND r.due_at < NOW() AND r.status NOT IN ('entregue','cancelado')) AS overdue
         FROM public.addon_service_requests r
         JOIN public.profiles p ON p.id = r.user_id
         WHERE ($1 = '' OR r.status = $1)
         ORDER BY (r.status IN ('entregue','cancelado')), r.due_at NULLS LAST, r.created_at
         LIMIT 200`,
        [status],
      ).catch(() => ({ rows: [] }));
      const summary = await client.query(
        `SELECT COUNT(*) FILTER(WHERE status NOT IN ('entregue','cancelado'))::int AS open,
                COUNT(*) FILTER(WHERE due_at < NOW() AND status NOT IN ('entregue','cancelado'))::int AS overdue,
                COUNT(*) FILTER(WHERE status='entregue')::int AS delivered
         FROM public.addon_service_requests`,
      ).catch(() => ({ rows: [{ open: 0, overdue: 0, delivered: 0 }] }));
      return json(res, 200, { requests: result.rows.map((row) => ({ ...row, addon_name: row.title })), summary: summary.rows[0] });
    }

    const adminServiceRequestMatch = url.pathname.match(/^\/api\/admin\/store\/service-requests\/([^/]+)$/);
    if (adminServiceRequestMatch && req.method === 'PATCH') {
      if (!UUID_PATTERN.test(adminServiceRequestMatch[1])) return json(res, 404, { error: 'Solicitação não encontrada.' });
      const body = await readJson(req);
      const nextStatus = String(body.status || '').trim();
      if (!['solicitado', 'em_producao', 'aguardando_cliente', 'entregue', 'cancelado'].includes(nextStatus)) {
        return json(res, 400, { error: 'Status inválido.' });
      }
      const existing = (await client.query(
        'SELECT * FROM public.addon_service_requests WHERE id=$1', [adminServiceRequestMatch[1]],
      ).catch(() => ({ rows: [] }))).rows[0];
      if (!existing) return json(res, 404, { error: 'Solicitação não encontrada.' });
      const deliveryNote = body.deliveryNote === undefined ? existing.delivery_note
        : String(body.deliveryNote || '').trim().slice(0, 2000) || null;
      const deliveryUrl = body.deliveryUrl === undefined ? existing.delivery_url
        : String(body.deliveryUrl || '').trim().slice(0, 500) || null;
      if (nextStatus === 'entregue' && !deliveryNote && !deliveryUrl) {
        return json(res, 400, { error: 'Registre a entrega (nota ou link) antes de concluir.' });
      }
      await client.query('BEGIN');
      try {
        const updated = await client.query(
          `UPDATE public.addon_service_requests SET status=$2, delivery_note=$3, delivery_url=$4,
             delivered_at=CASE WHEN $2='entregue' THEN NOW() ELSE delivered_at END,
             assigned_user_id=COALESCE($5, assigned_user_id),
             history=history || $6::jsonb, updated_at=NOW()
           WHERE id=$1 RETURNING *`,
          [existing.id, nextStatus, deliveryNote, deliveryUrl,
            body.assignToMe === true ? sessionProfile.id : null,
            JSON.stringify([{ status: nextStatus, at: new Date().toISOString(), by: 'admin' }])],
        );
        if (existing.site_id && existing.client_addon_id) {
          const addon = (await client.query(
            'SELECT addon_code FROM public.client_addons WHERE id=$1', [existing.client_addon_id],
          ).catch(() => ({ rows: [] }))).rows[0];
          if (addon) {
            await client.query(
              `UPDATE public.site_addons SET configuration = configuration || $3::jsonb, updated_at=NOW()
               WHERE site_id=$1 AND addon_code=$2`,
              [existing.site_id, addon.addon_code, JSON.stringify({ requestStatus: nextStatus })],
            ).catch(() => undefined);
          }
        }
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,$2,$3,'project')`,
          [existing.user_id,
            nextStatus === 'entregue' ? 'Serviço entregue' : 'Atualização do seu serviço',
            `${existing.title || existing.request_type}: ${{
              solicitado: 'solicitação registrada', em_producao: 'em produção',
              aguardando_cliente: 'aguardando você', entregue: deliveryNote || 'entregue', cancelado: 'cancelado',
            }[nextStatus]}.`],
        ).catch(() => undefined);
        await client.query('COMMIT');
        return json(res, 200, { request: updated.rows[0] });
      } catch (err) { await client.query('ROLLBACK').catch(() => undefined); throw err; }
    }

    if (url.pathname === '/api/store/my-service-requests' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver suas solicitações.' });
      const result = await client.query(
        `SELECT * FROM public.addon_service_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`,
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      return json(res, 200, { requests: result.rows.map((row) => ({ ...row, addon_name: row.title })) });
    }

    if (url.pathname === '/api/admin/store/metrics' && req.method === 'GET') {
      await ensureStoreSchema(client).catch(() => undefined);
      const [byPlan, byModel, byAddon, pending, demos, queue] = await Promise.all([
        client.query(`SELECT plan_id,plan_name,COUNT(*)::int contracts,
            COUNT(*) FILTER(WHERE status='active')::int active,
            COUNT(*) FILTER(WHERE status='subscription_pending')::int subscription_pending,
            COUNT(*) FILTER(WHERE status='past_due')::int past_due,
            COUNT(*) FILTER(WHERE status='cancelled')::int cancelled,
            COALESCE(SUM(CASE WHEN billing_cycle='annual' THEN ROUND(monthly_amount_cents/12.0) ELSE monthly_amount_cents END)
              FILTER(WHERE status='active'),0)::bigint mrr_cents,
            COALESCE(SUM(CASE WHEN billing_cycle='annual' THEN ROUND(monthly_amount_cents/12.0) ELSE monthly_amount_cents END)
              FILTER(WHERE status='subscription_pending'),0)::bigint pending_mrr_cents
          FROM public.commercial_plan_contracts GROUP BY plan_id,plan_name ORDER BY mrr_cents DESC`).catch(() => ({ rows: [] })),
        client.query(`SELECT template_slug,segment_slug,COUNT(*)::int sites,
            COUNT(*) FILTER(WHERE lifecycle_status='active')::int active,
            COUNT(*) FILTER(WHERE lifecycle_status='demo')::int demo,
            COUNT(*) FILTER(WHERE lifecycle_status='suspended')::int suspended
          FROM public.site_instances GROUP BY template_slug,segment_slug ORDER BY sites DESC LIMIT 50`).catch(() => ({ rows: [] })),
        client.query(`SELECT addon_code,addon_name,COUNT(*)::int total,
            COUNT(*) FILTER(WHERE status='active')::int active,
            COUNT(*) FILTER(WHERE status='aguardando_autorizacao')::int awaiting,
            COUNT(*) FILTER(WHERE status='suspenso')::int suspended,
            COALESCE(SUM(amount_cents) FILTER(WHERE status='active' AND billing_cycle='monthly'),0)::bigint mrr_cents
          FROM public.client_addons GROUP BY addon_code,addon_name ORDER BY active DESC,total DESC`).catch(() => ({ rows: [] })),
        client.query(`SELECT COUNT(*)::int total,
            COUNT(*) FILTER(WHERE created_at < NOW()-INTERVAL '3 days')::int over_3_days,
            COUNT(*) FILTER(WHERE cancellation_requested_at IS NOT NULL AND cancellation_executed_at IS NULL)::int cancellation_requested,
            COUNT(*) FILTER(WHERE mp_sync_status='falhou')::int mp_sync_failed,
            COALESCE(SUM(monthly_amount_cents),0)::bigint pending_cents
          FROM public.commercial_plan_contracts WHERE status='subscription_pending'`).catch(() => ({ rows: [{}] })),
        client.query(`SELECT COUNT(*)::int demos,
            COUNT(*) FILTER(WHERE demo_status='published')::int converted,
            COUNT(*) FILTER(WHERE demo_status='expired')::int expired
          FROM public.acquisition_preview_projects`).catch(() => ({ rows: [{}] })),
        client.query(`SELECT COUNT(*) FILTER(WHERE status NOT IN ('entregue','cancelado'))::int open,
            COUNT(*) FILTER(WHERE due_at < NOW() AND status NOT IN ('entregue','cancelado'))::int overdue
          FROM public.addon_service_requests`).catch(() => ({ rows: [{}] })),
      ]);
      const demoStats = demos.rows[0] || {};
      return json(res, 200, {
        byPlan: byPlan.rows, byModel: byModel.rows, byAddon: byAddon.rows,
        subscriptionPending: pending.rows[0] || {},
        demoConversion: {
          ...demoStats,
          rate: Number(demoStats.demos) > 0 ? Number(demoStats.converted || 0) / Number(demoStats.demos) : 0,
        },
        serviceQueue: queue.rows[0] || {},
        mrrCents: byPlan.rows.reduce((sum, row) => sum + Number(row.mrr_cents || 0), 0),
        pendingMrrCents: byPlan.rows.reduce((sum, row) => sum + Number(row.pending_mrr_cents || 0), 0),
      });
    }

    // Serving por host: resolve subdomínio/domínio próprio para o site.
    if (url.pathname === '/api/store/public/by-host' && req.method === 'GET') {
      const host = String(url.searchParams.get('host') || req.headers.host || '').toLowerCase().split(':')[0];
      const subdomain = clientSubdomainFromHost(host);
      const domain = (await client.query(
        `SELECT d.*, si.public_key, si.lifecycle_status, si.business_name
         FROM public.client_domains d
         JOIN public.site_instances si ON si.id = d.site_id
         WHERE ($1 <> '' AND d.subdomain = $1) OR d.custom_domain = $2
         ORDER BY d.created_at LIMIT 1`,
        [subdomain || '', host],
      ).catch(() => ({ rows: [] }))).rows[0];
      if (!domain) return json(res, 404, { error: 'Site não encontrado neste endereço.', code: 'HOST_NOT_FOUND' });
      return json(res, 200, {
        host, subdomain: domain.subdomain, publicKey: domain.public_key,
        lifecycleStatus: domain.lifecycle_status, businessName: domain.business_name,
        suspended: domain.lifecycle_status === 'suspended',
      });
    }

    // ===== Agenda real =====
    const publicBookingMatch = url.pathname.match(/^\/api\/store\/public\/booking\/([0-9a-f-]{36})\/(availability|appointments)$/i);
    if (publicBookingMatch) {
      await ensureStoreSchema(client).catch(() => undefined);
      const site = (await client.query(
        `SELECT si.* FROM public.site_instances si
         JOIN public.site_modules sm ON sm.site_id=si.id AND sm.module_code='booking' AND sm.enabled=TRUE
         WHERE si.public_key=$1 AND si.lifecycle_status='active'`,
        [publicBookingMatch[1]],
      ).catch(() => ({ rows: [] }))).rows[0];
      if (!site) return json(res, 404, { error: 'Agendamento indisponível neste site.', code: 'BOOKING_UNAVAILABLE' });
      const settings = await ensureBookingSettings(client, site);
      if (publicBookingMatch[2] === 'availability' && req.method === 'GET') {
        const date = String(url.searchParams.get('date') || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(res, 400, { error: 'Informe a data (AAAA-MM-DD).' });
        const serviceId = String(url.searchParams.get('serviceId') || '');
        const professionalId = String(url.searchParams.get('professionalId') || '');
        const service = settings.services.find((item) => item.id === serviceId) || settings.services[0] || null;
        const existing = (await client.query(
          `SELECT starts_at,ends_at,professional_name FROM public.site_appointments
           WHERE site_id=$1 AND status IN ('pending','confirmed')
             AND starts_at >= $2::date AND starts_at < ($2::date + INTERVAL '1 day')`,
          [site.id, date],
        ).catch(() => ({ rows: [] }))).rows;
        return json(res, 200, {
          businessName: site.business_name, date,
          services: settings.services, professionals: settings.professionals,
          slots: availableSlots(settings, date, existing, { service, professionalName: settings.professionals.find((item) => item.id === professionalId)?.name || '' }),
        });
      }
      if (publicBookingMatch[2] === 'appointments' && req.method === 'POST') {
        if (!storeEventLimiter.allow(`booking:${requestIp(req)}:${site.id}`, 20)) {
          return json(res, 429, { error: 'Muitas tentativas. Aguarde um minuto.', code: 'RATE_LIMITED' });
        }
        const body = await readJson(req);
        const customerName = String(body.customerName || '').trim().slice(0, 100);
        const customerPhone = String(body.customerPhone || '').trim().slice(0, 40);
        const customerEmail = String(body.customerEmail || '').trim().toLowerCase().slice(0, 180);
        const notes = String(body.notes || '').trim().slice(0, 1000);
        const startsAt = new Date(String(body.startsAt || ''));
        if (customerName.length < 2 || (!customerPhone && !customerEmail) || Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
          return json(res, 400, { error: 'Informe nome, telefone ou e-mail e um horário futuro.' });
        }
        const service = settings.services.find((item) => item.id === String(body.serviceId || '')) || settings.services[0] || null;
        if (!service) return json(res, 409, { error: 'Nenhum serviço disponível para agendar.' });
        const professional = settings.professionals.find((item) => item.id === String(body.professionalId || ''))
          || settings.professionals[0] || { id: 'equipe', name: 'Equipe' };
        const dateKey = startsAt.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        const existing = (await client.query(
          `SELECT starts_at,ends_at,professional_name FROM public.site_appointments
           WHERE site_id=$1 AND status IN ('pending','confirmed')
             AND starts_at >= $2::date AND starts_at < ($2::date + INTERVAL '1 day')`,
          [site.id, dateKey],
        ).catch(() => ({ rows: [] }))).rows;
        const slots = availableSlots(settings, dateKey, existing, { service, professionalName: professional.name });
        if (!slots.some((slot) => new Date(slot.startsAt).getTime() === startsAt.getTime())) {
          return json(res, 409, { error: 'Este horário não está mais disponível. Escolha outro.', code: 'SLOT_UNAVAILABLE' });
        }
        const endsAt = new Date(startsAt.getTime() + Number(service.durationMinutes || settings.slotMinutes) * 60_000);
        await client.query('BEGIN');
        try {
          const inserted = await client.query(
            `INSERT INTO public.site_appointments
              (site_id,public_code,service_name,professional_name,customer_name,
               customer_phone,customer_email,starts_at,ends_at,status,notes,source)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,'site') RETURNING *`,
            [site.id, `AG-${randomUUID().slice(0, 8).toUpperCase()}`, service.name, professional.name, customerName,
              customerPhone || null, customerEmail || null, startsAt.toISOString(), endsAt.toISOString(),
              notes || ''],
          );
          const ownerId = await siteOwnerUserId(client, site.id);
          if (ownerId) {
            await client.query(
              `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Novo agendamento pelo site',$2,'project')`,
              [ownerId, `${customerName} agendou ${service.name} com ${professional.name} para ${startsAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Confirme em Meu site → Agenda.`],
            ).catch(() => undefined);
            await client.query(
              `INSERT INTO public.site_events(site_key,user_id,event_type,metadata) VALUES ($1,$2,'agendamento',$3)`,
              [String(site.public_key), ownerId, JSON.stringify({ appointmentId: inserted.rows[0].id, service: service.name })],
            ).catch(() => undefined);
          }
          await client.query('COMMIT');
          return json(res, 201, {
            appointment: inserted.rows[0],
            message: 'Agendamento recebido. O negócio confirma em seguida.',
          });
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          if (String(err.code) === '23505') return json(res, 409, { error: 'Este horário acabou de ser reservado. Escolha outro.', code: 'SLOT_TAKEN' });
          throw err;
        }
      }
    }

    if (url.pathname === '/api/store/my-booking' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver sua agenda.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 200, { settings: null, appointments: [], bookingEnabled: false });
      const moduleRow = (await client.query(
        "SELECT enabled FROM public.site_modules WHERE site_id=$1 AND module_code='booking'", [site.id],
      ).catch(() => ({ rows: [] }))).rows[0];
      const settings = await ensureBookingSettings(client, site);
      const appointments = (await client.query(
        `SELECT * FROM public.site_appointments WHERE site_id=$1
         AND starts_at >= NOW() - INTERVAL '30 days' ORDER BY starts_at LIMIT 200`,
        [site.id],
      ).catch(() => ({ rows: [] }))).rows;
      return json(res, 200, { settings, appointments, bookingEnabled: Boolean(moduleRow?.enabled) });
    }

    if (url.pathname === '/api/store/my-booking/settings' && req.method === 'PUT') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para configurar a agenda.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 404, { error: 'Você ainda não tem site.' });
      const body = await readJson(req);
      const settings = normalizeBookingSettings(body.settings || body);
      await client.query(
        `INSERT INTO public.site_booking_settings(site_id,enabled,slot_minutes,buffer_minutes,advance_days,services,professionals,weekly_hours)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT(site_id) DO UPDATE SET enabled=EXCLUDED.enabled,slot_minutes=EXCLUDED.slot_minutes,
           buffer_minutes=EXCLUDED.buffer_minutes,advance_days=EXCLUDED.advance_days,
           services=EXCLUDED.services,professionals=EXCLUDED.professionals,
           weekly_hours=EXCLUDED.weekly_hours,updated_at=NOW()`,
        [site.id, settings.enabled, settings.slotMinutes, settings.bufferMinutes, settings.advanceDays,
          JSON.stringify(settings.services), JSON.stringify(settings.professionals), JSON.stringify(settings.weeklyHours)],
      );
      return json(res, 200, { settings });
    }

    const myAppointmentMatch = url.pathname.match(/^\/api\/store\/my-booking\/appointments\/([^/]+)$/);
    if (myAppointmentMatch && req.method === 'PATCH') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para gerenciar agendamentos.' });
      if (!UUID_PATTERN.test(myAppointmentMatch[1])) return json(res, 404, { error: 'Agendamento não encontrado.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 404, { error: 'Você ainda não tem site.' });
      const body = await readJson(req);
      const status = body.status === undefined ? null : String(body.status);
      if (status && !['pending', 'confirmed', 'cancelled', 'completed', 'no_show'].includes(status)) {
        return json(res, 400, { error: 'Status inválido.' });
      }
      let startsAt = null;
      let endsAt = null;
      if (body.startsAt) {
        startsAt = new Date(String(body.startsAt));
        if (Number.isNaN(startsAt.getTime())) return json(res, 400, { error: 'Horário inválido.' });
        const current = (await client.query(
          'SELECT starts_at,ends_at FROM public.site_appointments WHERE id=$1 AND site_id=$2',
          [myAppointmentMatch[1], site.id],
        ).catch(() => ({ rows: [] }))).rows[0];
        if (!current) return json(res, 404, { error: 'Agendamento não encontrado.' });
        const durationMs = new Date(current.ends_at).getTime() - new Date(current.starts_at).getTime();
        endsAt = new Date(startsAt.getTime() + durationMs);
      }
      try {
        const updated = await client.query(
          `UPDATE public.site_appointments SET
             status=COALESCE($3,status),
             starts_at=COALESCE($4::timestamptz,starts_at),
             ends_at=COALESCE($5::timestamptz,ends_at),
             notes=CASE WHEN $6::text IS NULL THEN notes ELSE $6 END,
             updated_at=NOW()
           WHERE id=$1 AND site_id=$2 RETURNING *`,
          [myAppointmentMatch[1], site.id, status,
            startsAt ? startsAt.toISOString() : null, endsAt ? endsAt.toISOString() : null,
            body.notes === undefined ? null : String(body.notes || '').slice(0, 1000)],
        );
        if (!updated.rows[0]) return json(res, 404, { error: 'Agendamento não encontrado.' });
        return json(res, 200, { appointment: updated.rows[0] });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe agendamento deste profissional neste horário.', code: 'SLOT_TAKEN' });
        throw err;
      }
    }

    // ===== Blog e páginas extras do dono =====
    if (url.pathname === '/api/store/my-blog' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver seu blog.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 200, { posts: [], blogEnabled: false });
      const moduleRow = (await client.query(
        "SELECT enabled FROM public.site_modules WHERE site_id=$1 AND module_code='blog'", [site.id],
      ).catch(() => ({ rows: [] }))).rows[0];
      const posts = (await client.query(
        'SELECT * FROM public.site_blog_posts WHERE site_id=$1 ORDER BY created_at DESC LIMIT 100', [site.id],
      ).catch(() => ({ rows: [] }))).rows;
      return json(res, 200, { posts, blogEnabled: Boolean(moduleRow?.enabled) });
    }

    if (url.pathname === '/api/store/my-blog' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para publicar no blog.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 404, { error: 'Você ainda não tem site.' });
      const moduleRow = (await client.query(
        "SELECT enabled FROM public.site_modules WHERE site_id=$1 AND module_code='blog'", [site.id],
      ).catch(() => ({ rows: [] }))).rows[0];
      if (!moduleRow?.enabled && site.lifecycle_status !== 'demo') {
        return json(res, 409, { error: 'O blog não está ativo no seu plano/add-on.', code: 'BLOG_NOT_ENTITLED' });
      }
      const body = await readJson(req);
      const title = String(body.title || '').trim().slice(0, 180);
      const postBody = String(body.body || '').trim().slice(0, 20000);
      if (title.length < 3 || postBody.length < 10) return json(res, 400, { error: 'Informe título e texto do post.' });
      const slug = `${slugifySubdomain(title) || 'post'}-${Date.now().toString(36)}`;
      const publish = body.publish !== false;
      const inserted = await client.query(
        `INSERT INTO public.site_blog_posts(site_id,slug,title,excerpt,body,cover_url,status,published_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='published' THEN NOW() ELSE NULL END) RETURNING *`,
        [site.id, slug, title, String(body.excerpt || '').trim().slice(0, 400), postBody,
          String(body.coverUrl || '').trim().slice(0, 500), publish ? 'published' : 'draft'],
      );
      return json(res, 201, { post: inserted.rows[0] });
    }

    const myBlogPostMatch = url.pathname.match(/^\/api\/store\/my-blog\/([^/]+)$/);
    if (myBlogPostMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para gerenciar o blog.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site || !UUID_PATTERN.test(myBlogPostMatch[1])) return json(res, 404, { error: 'Post não encontrado.' });
      if (req.method === 'DELETE') {
        await client.query('DELETE FROM public.site_blog_posts WHERE id=$1 AND site_id=$2', [myBlogPostMatch[1], site.id]);
        return json(res, 200, { deleted: true });
      }
      const body = await readJson(req);
      const status = body.status === undefined ? null : String(body.status);
      if (status && !['draft', 'published'].includes(status)) return json(res, 400, { error: 'Status inválido.' });
      const updated = await client.query(
        `UPDATE public.site_blog_posts SET
           title=COALESCE(NULLIF($3,''),title), body=COALESCE(NULLIF($4,''),body),
           excerpt=CASE WHEN $5::text IS NULL THEN excerpt ELSE $5 END,
           status=COALESCE($6,status),
           published_at=CASE WHEN $6='published' THEN COALESCE(published_at,NOW()) ELSE published_at END,
           updated_at=NOW()
         WHERE id=$1 AND site_id=$2 RETURNING *`,
        [myBlogPostMatch[1], site.id,
          body.title === undefined ? '' : String(body.title).trim().slice(0, 180),
          body.body === undefined ? '' : String(body.body).trim().slice(0, 20000),
          body.excerpt === undefined ? null : String(body.excerpt).trim().slice(0, 400),
          status],
      );
      if (!updated.rows[0]) return json(res, 404, { error: 'Post não encontrado.' });
      return json(res, 200, { post: updated.rows[0] });
    }

    if (url.pathname === '/api/store/my-pages' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver suas páginas.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 200, { pages: [] });
      const pages = (await client.query(
        'SELECT * FROM public.site_custom_pages WHERE site_id=$1 ORDER BY created_at LIMIT 50', [site.id],
      ).catch(() => ({ rows: [] }))).rows;
      return json(res, 200, { pages });
    }

    if (url.pathname === '/api/store/my-pages' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para criar páginas.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 404, { error: 'Você ainda não tem site.' });
      const body = await readJson(req);
      const title = String(body.title || '').trim().slice(0, 180);
      const pageBody = String(body.body || '').trim().slice(0, 20000);
      if (title.length < 3 || pageBody.length < 10) return json(res, 400, { error: 'Informe título e texto da página.' });
      const slug = slugifySubdomain(String(body.slug || title)) || `pagina-${Date.now().toString(36)}`;
      const publish = body.publish !== false;
      try {
        const inserted = await client.query(
          `INSERT INTO public.site_custom_pages(site_id,slug,title,body,status)
           VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [site.id, slug, title, pageBody, publish ? 'published' : 'draft'],
        );
        return json(res, 201, { page: inserted.rows[0] });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe página com este endereço.' });
        throw err;
      }
    }

    const myPageMatch = url.pathname.match(/^\/api\/store\/my-pages\/([^/]+)$/);
    if (myPageMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para gerenciar páginas.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site || !UUID_PATTERN.test(myPageMatch[1])) return json(res, 404, { error: 'Página não encontrada.' });
      if (req.method === 'DELETE') {
        await client.query('DELETE FROM public.site_custom_pages WHERE id=$1 AND site_id=$2', [myPageMatch[1], site.id]);
        return json(res, 200, { deleted: true });
      }
      const body = await readJson(req);
      const status = body.status === undefined ? null : String(body.status);
      if (status && !['draft', 'published'].includes(status)) return json(res, 400, { error: 'Status inválido.' });
      const updated = await client.query(
        `UPDATE public.site_custom_pages SET
           title=COALESCE(NULLIF($3,''),title), body=COALESCE(NULLIF($4,''),body),
           status=COALESCE($5,status),
           updated_at=NOW()
         WHERE id=$1 AND site_id=$2 RETURNING *`,
        [myPageMatch[1], site.id,
          body.title === undefined ? '' : String(body.title).trim().slice(0, 180),
          body.body === undefined ? '' : String(body.body).trim().slice(0, 20000),
          status],
      );
      if (!updated.rows[0]) return json(res, 404, { error: 'Página não encontrada.' });
      return json(res, 200, { page: updated.rows[0] });
    }

    // Backup manual (add-on segurança): gerar agora.
    if (url.pathname === '/api/store/my-site/backup' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para gerar backup.' });
      const site = await ownerSite(client, sessionProfile.id);
      if (!site) return json(res, 404, { error: 'Você ainda não tem site.' });
      const backup = await createSiteBackup(client, { userId: sessionProfile.id, site, reason: 'manual' });
      return json(res, 201, { backup, message: 'Backup gerado. Restaure em Versões quando precisar.' });
    }


    if (url.pathname.startsWith('/api/admin/commerce/orders/') && req.method === 'DELETE') {
      return json(res, 410, { error: 'Pedidos financeiros são preservados para auditoria.', code: 'FINANCIAL_HISTORY_IMMUTABLE' });
    }

    if (url.pathname.startsWith('/api/admin/commerce/contracts/') && req.method === 'DELETE') {
      return json(res, 410, { error: 'Assinaturas são preservadas para auditoria.', code: 'SUBSCRIPTION_HISTORY_IMMUTABLE' });
    }

    // ===== Loja Nextia (parceiros) =====
    if (url.pathname === '/api/store/products' && req.method === 'GET') {
      const searchTerm = String(url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
      const categoryFilter = String(url.searchParams.get('category') || '').trim().toLowerCase();
      const sortMode = String(url.searchParams.get('sort') || '').trim().toLowerCase();
      if (categoryFilter && !STORE_PRODUCT_CATEGORIES.includes(categoryFilter)) {
        return json(res, 400, { error: 'Categoria inválida. Use grafica, personalizados ou modelos.' });
      }
      if (sortMode && !['preco-asc', 'preco-desc', 'nome', 'avaliacao'].includes(sortMode)) {
        return json(res, 400, { error: 'Ordenação inválida. Use preco-asc, preco-desc, nome ou avaliacao.' });
      }
      const orderBy = {
        'preco-asc': 'sale_price_cents ASC, name',
        'preco-desc': 'sale_price_cents DESC, name',
        nome: 'name ASC',
        avaliacao: 'avg_rating DESC NULLS LAST, ratings DESC, sort_order, name',
      }[sortMode] || 'sort_order, name';
      const result = await client.query(
        `SELECT pp.id, pp.slug, pp.name, pp.category, pp.description, pp.sale_price_cents, pp.supplier, pp.photo_url,
                pp.delivery_days, pp.production_days, pp.kind, pp.recurring, pp.badge, pp.sort_order, pp.pricing_mode,
                pp.margin_percent, pp.min_margin_percent, pp.base_quantity, pp.sale_rounding, pp.cost_matrix, pp.matrix_group_key,
                pp.source, pp.segment, pp.install_fee_cents, pp.install_fee_percent, pp.cost_usd_cents, pp.usd_brl_rate,
                (SELECT AVG(so.rating)::float FROM public.supplier_orders so
                  WHERE so.partner_product_id = pp.id AND so.rating IS NOT NULL AND so.rating_hidden = FALSE) AS avg_rating,
                (SELECT COUNT(*)::int FROM public.supplier_orders so
                  WHERE so.partner_product_id = pp.id AND so.rating IS NOT NULL AND so.rating_hidden = FALSE) AS ratings
         FROM public.partner_products pp WHERE pp.active = TRUE
           AND NOT EXISTS (SELECT 1 FROM public.suppliers s WHERE lower(s.name) = lower(pp.supplier) AND s.active = FALSE)
           AND ($1 = '' OR pp.category = $1)
           AND ($2 = '' OR lower(pp.name) LIKE '%' || $2 || '%' OR lower(pp.description) LIKE '%' || $2 || '%')
         ORDER BY ${orderBy}`,
        [categoryFilter, searchTerm],
      );
      const groupsByProduct = await loadStoreOptionGroups(client, result.rows.map((row) => row.id));
      return json(res, 200, {
        products: result.rows.map((row) => {
          const groups = (groupsByProduct.get(row.id) || []).filter((group) => group.active !== false);
          const pricing = { pricingMode: row.pricing_mode, costMatrix: row.cost_matrix, matrixGroupKey: row.matrix_group_key, saleRounding: row.sale_rounding, minMarginPercent: row.min_margin_percent };
          return {
            ...serializeStoreProduct(row),
            avgRating: row.avg_rating === null || row.avg_rating === undefined ? null : Number(row.avg_rating),
            ratings: Number(row.ratings || 0),
            optionGroups: serializeOptionGroups(groups, Number(row.margin_percent ?? 40), { pricing }),
            matrixPrices: buildMatrixSalePrices(groups, Number(row.margin_percent ?? 40), pricing),
          };
        }),
      });
    }

    const storeProductMatch = url.pathname.match(/^\/api\/store\/products\/([^/]+)$/);
    if (storeProductMatch && req.method === 'GET') {
      const slug = decodeURIComponent(storeProductMatch[1]).trim().toLowerCase();
      const result = await client.query(
        `SELECT id, slug, name, category, description, sale_price_cents, supplier, photo_url,
                delivery_days, production_days, kind, recurring, badge, sort_order, pricing_mode,
                margin_percent, min_margin_percent, base_quantity, sale_rounding, cost_matrix, matrix_group_key,
                source, segment, install_fee_cents, install_fee_percent, cost_usd_cents, usd_brl_rate
         FROM public.partner_products WHERE slug = $1 AND active = TRUE
           AND NOT EXISTS (SELECT 1 FROM public.suppliers s WHERE lower(s.name) = lower(partner_products.supplier) AND s.active = FALSE)`,
        [slug],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Produto não encontrado.' });
      const productRow = result.rows[0];
      const reviewsResult = await client.query(
        `SELECT rating, rating_comment, rated_at FROM public.supplier_orders
         WHERE partner_product_id = $1 AND rating IS NOT NULL AND rating_hidden = FALSE
         ORDER BY rated_at DESC NULLS LAST LIMIT 12`,
        [productRow.id],
      ).catch(() => ({ rows: [] }));
      const ratingAggResult = await client.query(
        `SELECT AVG(rating)::float AS avg_rating, COUNT(*)::int AS ratings
         FROM public.supplier_orders
         WHERE partner_product_id = $1 AND rating IS NOT NULL AND rating_hidden = FALSE`,
        [productRow.id],
      ).catch(() => ({ rows: [] }));
      const groupsByProduct = await loadStoreOptionGroups(client, [productRow.id]);
      const productGroups = (groupsByProduct.get(productRow.id) || []).filter((group) => group.active !== false);
      const productPricing = { pricingMode: productRow.pricing_mode, costMatrix: productRow.cost_matrix, matrixGroupKey: productRow.matrix_group_key, saleRounding: productRow.sale_rounding, minMarginPercent: productRow.min_margin_percent };
      return json(res, 200, {
        product: {
          ...serializeStoreProduct(productRow),
          avgRating: ratingAggResult.rows[0]?.avg_rating ?? null,
          ratings: Number(ratingAggResult.rows[0]?.ratings || 0),
          reviews: reviewsResult.rows.map((row) => ({
            rating: Number(row.rating),
            comment: row.rating_comment || null,
            ratedAt: row.rated_at || null,
          })),
          optionGroups: serializeOptionGroups(productGroups, Number(productRow.margin_percent ?? 40), { pricing: productPricing }),
          matrixPrices: buildMatrixSalePrices(productGroups, Number(productRow.margin_percent ?? 40), productPricing),
        },
      });
    }

    // Cotação configurada (preço recalculado no servidor; custo só p/ Admin).
    if (url.pathname === '/api/store/quote' && req.method === 'POST') {
      const body = await readJson(req);
      const productSlug = String(body.productSlug || '').trim().toLowerCase();
      if (!productSlug) return json(res, 400, { error: 'Informe o produto desejado.' });
      const productResult = await client.query(
        `SELECT * FROM public.partner_products WHERE slug = $1 AND active = TRUE
           AND NOT EXISTS (SELECT 1 FROM public.suppliers s WHERE lower(s.name) = lower(partner_products.supplier) AND s.active = FALSE)`,

        [productSlug],
      );
      const product = productResult.rows[0];
      if (!product) return json(res, 404, { error: 'Produto não encontrado.' });
      const groupsByProduct = await loadStoreOptionGroups(client, [product.id]);
      const groups = (groupsByProduct.get(product.id) || []).filter((group) => group.active !== false);
      const selections = sanitizeStoreSelections(body.selections);
      if (product.source) {
        const premiumQuote = computePremiumQuote(product, selections.modoCompra || body.purchaseMode);
        if (!premiumQuote.ok) {
          return json(res, 400, { error: premiumQuote.errors[0], errors: premiumQuote.errors });
        }
        const publicQuote = {
          saleCents: premiumQuote.saleCents, marginPercent: premiumQuote.marginPercent,
          units: 1, quantity: 1, areaM2: null, breakdown: premiumQuote.breakdown,
          summary: premiumQuote.summary, purchaseMode: premiumQuote.purchaseMode, prices: premiumQuote.prices,
        };
        if (sessionProfile?.role === 'admin') publicQuote.costCents = premiumQuote.costCents;
        return json(res, 200, { ok: true, quote: publicQuote });
      }
      const artGroup = groups.find((group) => group.input_type === 'art');
      if (artGroup && body.art?.mode) selections[artGroup.group_key] = normalizeArtMode(body.art.mode);
      const quote = computeStoreQuote(product, groups, selections, {
        quantity: body.quantity,
        widthM: body.widthM,
        heightM: body.heightM,
      });
      const errors = [...quote.errors];
      if (artGroup && body.art) {
        const artCheck = validateArtSelection(body.art, artGroup);
        if (!artCheck.ok) errors.push(artCheck.error);
      }
      if (!quote.ok || errors.length > 0) {
        // Combinação indisponível: sem total nem linhas de preço — o cliente
        // recebe o aviso, a combinação escolhida e a orientação de troca.
        return json(res, 400, {
          error: errors[0] || 'Configuração inválida.',
          errors,
          unavailable: quote.unavailable === true,
          summary: quote.summary || [],
        });
      }
      const publicQuote = {
        saleCents: quote.saleCents,
        marginPercent: quote.marginPercent,
        units: quote.units,
        quantity: quote.quantity,
        areaM2: quote.areaM2,
        breakdown: quote.breakdown,
        summary: quote.summary,
      };
      if (sessionProfile?.role === 'admin') publicQuote.costCents = quote.costCents;
      return json(res, 200, { ok: true, quote: publicQuote });
    }

    if (url.pathname === '/api/store/product-orders' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para comprar na loja.' });
      if (!requireVerifiedEmail(res, sessionProfile)) return;
      const body = await readJson(req);
      const productSlug = String(body.productSlug || '').trim().toLowerCase();
      const customerName = String(body.customerName || sessionProfile.name || '').trim().slice(0, 200);
      const notes = String(body.notes || '').trim().slice(0, 2000) || null;
      if (!productSlug) return json(res, 400, { error: 'Informe o produto desejado.' });
      if (!customerName) return json(res, 400, { error: 'Informe o nome de quem vai receber o pedido.' });
      const addressCheck = normalizeStoreAddress(body.address);
      if (!addressCheck.ok) {
        return json(res, 400, { error: `Endereço de entrega incompleto: informe ${addressCheck.missing.join(', ')}.` });
      }
      const mpConfig = mercadoPagoConfig();
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });

      const productResult = await client.query(
        `SELECT * FROM public.partner_products WHERE slug = $1 AND active = TRUE
           AND NOT EXISTS (SELECT 1 FROM public.suppliers s WHERE lower(s.name) = lower(partner_products.supplier) AND s.active = FALSE)`,

        [productSlug],
      );
      const product = productResult.rows[0];
      if (!product) return json(res, 404, { error: 'Produto não encontrado.' });
      if (product.kind !== 'produto') {
        return json(res, 400, { error: 'Este item é um serviço e não é vendido pela entrega da loja.' });
      }

      // Preço sempre recalculado no servidor a partir das opções escolhidas.
      const groupsByProduct = await loadStoreOptionGroups(client, [product.id]);
      const groups = (groupsByProduct.get(product.id) || []).filter((group) => group.active !== false);
      const selections = sanitizeStoreSelections(body.selections);
      const artGroup = groups.find((group) => group.input_type === 'art');
      const art = body.art && typeof body.art === 'object' ? body.art : null;
      if (artGroup && art?.mode) selections[artGroup.group_key] = normalizeArtMode(art.mode);
      if (artGroup && selections[artGroup.group_key]) selections[artGroup.group_key] = normalizeArtMode(selections[artGroup.group_key]);
      if (groups.length === 0) {
        // Produto simples (sem configuração): mantém o limite clássico da V1.
        const quantity = body.quantity === undefined ? 1 : Number(body.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
          return json(res, 400, { error: 'Quantidade inválida. Informe um número entre 1 e 20.' });
        }
      }
      if (artGroup) {
        // "Usar a logo do meu site Nextia" só vale com site Nextia e logo
        // cadastrada — verificado no servidor, nunca só na tela.
        let siteLogoEligible = true;
        if ((selections[artGroup.group_key] || normalizeArtMode(art?.mode)) === 'logo-do-site') {
          const resolvedSite = await resolveClientSite(client, sessionProfile.id);
          siteLogoEligible = clientSiteLogoUrl(resolvedSite) !== '';
        }
        const artCheck = validateArtSelection(art || { mode: selections[artGroup.group_key] }, artGroup, { siteLogoEligible });
        if (!artCheck.ok) return json(res, 400, { error: artCheck.error, errors: [artCheck.error] });
      }
      const quote = product.source
        ? computePremiumQuote(product, selections.modoCompra || body.purchaseMode)
        : computeStoreQuote({
        name: product.name,
        costCents: Number(product.cost_cents || 0),
        salePriceCents: Number(product.sale_price_cents || 0),
        pricingMode: product.pricing_mode || 'fixed',
        marginPercent: Number(product.margin_percent ?? 40),
        minMarginPercent: Number(product.min_margin_percent ?? 25),
        baseQuantity: Number(product.base_quantity || 1),
        saleRounding: product.sale_rounding || 'none',
        costMatrix: product.cost_matrix || null,
        matrixGroupKey: product.matrix_group_key || '',
        supplierFeePercent: Number(product.supplier_fee_percent || 0),
        supplierFeeFixedCents: Number(product.supplier_fee_fixed_cents || 0),
      }, groups, selections, {
        quantity: body.quantity,
        widthM: body.widthM,
        heightM: body.heightM,
      });
      if (!quote.ok) return json(res, 400, { error: quote.errors[0] || 'Configuração inválida.', errors: quote.errors, unavailable: quote.unavailable === true });

      // Divergência resumo × pedido (Antonio, 21/12/2026): o servidor
      // recalcula tudo das seleções; se o total que o cliente viu difere do
      // recalculado, o pedido não nasce com preço divergente — o cliente
      // confere o resumo atualizado e tenta de novo.
      if (body.expectedTotalCents !== undefined && body.expectedTotalCents !== null
        && Number.isFinite(Number(body.expectedTotalCents)) && Number(body.expectedTotalCents) !== quote.saleCents) {
        return json(res, 409, {
          error: 'O preço foi atualizado pelo servidor. Confira o resumo do pedido e tente de novo.',
          errors: ['O preço foi atualizado pelo servidor. Confira o resumo do pedido e tente de novo.'],
          totalCents: quote.saleCents,
          summary: quote.summary,
          breakdown: quote.breakdown,
        });
      }

      // Modelo premium: a licença Personal fica na conta TemplateMonster do
      // cliente — o pedido exige o consentimento de criação da conta.
      const consentError = validatePremiumConsent(product, body);
      if (consentError) return json(res, 400, { error: consentError, errors: [consentError] });
      const tmAccountEmail = product.source
        ? (String(body.tmAccountEmail || '').trim().toLowerCase() || String(sessionProfile.email || '').trim().toLowerCase() || null)
        : null;

      const totalCents = quote.saleCents;
      const quantity = quote.quantity;
      const summaryShort = quoteSummaryShort(quote.summary);
      // Seleções gravadas = resumo da cotação do servidor (defaults
      // resolvidos): tamanho, quantidade, arte e acabamentos idênticos ao
      // que o cliente viu no resumo — item desmarcado nunca entra.
      const storedSelections = buildStoredSelections(quote, { widthM: body.widthM, heightM: body.heightM });
      if (!summaryMatchesSelections(quote.summary, storedSelections)) {
        const incidentId = randomUUID();
        console.error(`[STORE ORDER SUMMARY MISMATCH ${incidentId}]`, { endpoint: '/api/store/product-orders', incidentId, userId: sessionProfile?.id || null });
        return json(res, 500, { error: 'Falha ao conferir o resumo do pedido. Tente novamente em instantes.', code: 'STORE_ORDER_SUMMARY_MISMATCH', incidentId });
      }
      const storedQuote = {
        saleCents: quote.saleCents,
        costCents: quote.costCents,
        marginPercent: quote.marginPercent,
        units: quote.units,
        breakdown: quote.breakdown,
        summary: quote.summary,
      };
      const artMode = artGroup ? (storedSelections[artGroup.group_key] || normalizeArtMode(art?.mode) || null) : null;
      const artBriefing = artMode === 'criar-com-minha-logo' ? sanitizeArtBriefing(art) : null;
      // Arquivo da arte: gravado no upload E na criação com logo enviada
      // (antes, a logo do modo "criar" era descartada em silêncio).
      const artFileMode = artMode === 'upload' || artMode === 'criar-com-minha-logo';
      const artFileData = artFileMode && art?.dataBase64
        ? String(art.dataBase64).replace(/^data:[^,]+,/, '').replace(/\s+/g, '') || null
        : null;
      const commercialOrderId = randomUUID();
      const supplierOrderId = randomUUID();
      const baseUrl = appBaseUrl(req);
      let publicCode = null;

      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO public.commercial_orders
            (id, user_id, item_type, item_id, item_name, amount_cents, subtotal_cents, total_cents, currency,
             recurring, status, customer_notes)
           VALUES ($1,$2,'partner_product',$3,$4,$5,$5,$5,'BRL',FALSE,'payment_pending',$6)`,
          [commercialOrderId, sessionProfile.id, product.slug, product.name, totalCents, notes],
        );
        await client.query(
          `INSERT INTO public.commercial_order_items
            (order_id, item_kind, item_code, name_snapshot, quantity, unit_amount_cents, total_amount_cents, billing_cycle, metadata)
           VALUES ($1,'partner_product',$2,$3,$4,$5,$6,'one_time',$7)`,
          [commercialOrderId, product.slug, product.name, quantity, totalCents, totalCents,
            JSON.stringify({
              partnerProductId: product.id,
              supplier: product.supplier || null,
              selections: storedSelections,
              summary: quote.summary,
              breakdown: quote.breakdown,
              areaM2: quote.areaM2,
              artMode,
              artBriefing,
            })],
        );
        const invoiceId = randomUUID();
        await client.query(
          `INSERT INTO public.invoices
            (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','loja',NOW() + INTERVAL '1 day')`,
          [invoiceId, sessionProfile.id, commercialOrderId, `FAT-${commercialOrderId.slice(0, 8).toUpperCase()}`, `Loja Nextia — ${product.name}`, totalCents],
        );
        await client.query(
          `INSERT INTO public.invoice_items(invoice_id,item_code,description,amount_cents,billing_cycle)
           VALUES ($1,$2,$3,$4,'one_time')`,
          [invoiceId, product.slug, summaryShort ? `${product.name} — ${summaryShort}` : `${product.name} × ${quantity}`, totalCents],
        );
        const supplierResult = await client.query(
          `INSERT INTO public.supplier_orders
            (id, user_id, partner_product_id, commercial_order_id, product_name_snapshot,
             sale_price_cents, cost_cents, quantity, customer_name, delivery_address, notes,
             selections, quote, art_mode, art_filename, art_mime, art_data_base64, area_m2,
             status, payment_status, status_history, license_status, purchase_mode, purchase_status,
             tm_consent, tm_consent_at, tm_account_email, tm_account_status, license_project_name, art_briefing)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'aguardando_pagamento','aguardando',$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)
           RETURNING public_code`,
          [
            supplierOrderId, sessionProfile.id, product.id, commercialOrderId, product.name,
            quote.saleCents, quote.costCents, quantity, customerName,
            JSON.stringify(addressCheck.address), notes,
            JSON.stringify(storedSelections), JSON.stringify(storedQuote),
            artMode,
            artFileData ? String(art?.fileName || '').trim().slice(0, 200) || null : null,
            artFileData ? String(art?.mime || '').trim().toLowerCase() || null : null,
            artFileData,
            quote.areaM2,
            JSON.stringify([{ status: 'aguardando_pagamento', at: new Date().toISOString(), by: 'cliente' }]),
            product.source ? 'pendente' : null,
            product.source ? quote.purchaseMode : null,
            'pendente',
            Boolean(product.source),
            product.source ? new Date().toISOString() : null,
            tmAccountEmail,
            product.source ? 'pendente' : null,
            product.source ? customerName : null,
            artBriefing ? JSON.stringify(artBriefing) : null,
          ],
        );
        publicCode = supplierResult.rows[0].public_code;
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        const incidentId = randomUUID();
        console.error(`[STORE ORDER EXCEPTION ${incidentId}]`, {
          endpoint: '/api/store/product-orders',
          incidentId,
          userId: sessionProfile?.id || null,
          pgCode: err.code,
          constraint: err.constraint,
          table: err.table,
          message: err.message,
          stack: err.stack,
        });
        return json(res, 500, { error: 'Falha ao criar o pedido. Tente novamente em instantes.', code: 'STORE_ORDER_FAILED', incidentId });
      }

      // Preferência de pagamento: o mesmo webhook dos demais pedidos
      // confirma pelo external_reference order:<commercialOrderId>.
      let checkoutUrl = null;
      let preferenceId = null;
      try {
        const returnUrl = `${baseUrl}/painel/meus-servicos?pedido=${supplierOrderId}`;
        const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpConfig.accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `store-order-${supplierOrderId}`,
          },
          body: JSON.stringify({
            items: [{
              id: product.slug,
              title: (summaryShort ? `${product.name} — ${summaryShort}` : product.name).slice(0, 120),
              quantity: 1,
              unit_price: totalCents / 100,
              currency_id: 'BRL',
            }],
            payer: { name: customerName, email: sessionProfile.email },
            external_reference: `order:${commercialOrderId}`,
            back_urls: {
              success: `${returnUrl}&status=success`,
              failure: `${returnUrl}&status=failure`,
              pending: `${returnUrl}&status=pending`,
            },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/commerce/webhook`,
          }),
        });
        const providerData = await providerResponse.json().catch(() => ({}));
        if (providerResponse.ok && pickCheckoutUrl(providerData, mpConfig.sandbox)) {
          checkoutUrl = pickCheckoutUrl(providerData, mpConfig.sandbox);
          preferenceId = String(providerData.id);
        } else {
          console.error('[Store MP Preference]', providerResponse.status, providerData?.message || '');
        }
      } catch (err) {
        console.error('[Store MP Preference Error]', err.message || err);
      }

      if (!checkoutUrl) {
        // Sem checkout, o pedido não fica órfão: cancela dos dois lados.
        await client.query(
          `UPDATE public.supplier_orders SET payment_status = 'falhou', status = 'cancelado',
             status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
           WHERE id = $1`,
          [supplierOrderId, JSON.stringify([{ status: 'cancelado', at: new Date().toISOString(), by: 'sistema', reason: 'falha_ao_gerar_checkout' }])],
        );
        await client.query(`UPDATE public.commercial_orders SET status = 'failed', updated_at = NOW() WHERE id = $1`, [commercialOrderId]);
        await client.query(`UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`, [commercialOrderId]);
        return json(res, 502, {
          error: 'Não foi possível iniciar o pagamento agora. Tente novamente em instantes.',
          supplierOrderId, commercialOrderId, publicCode, status: 'cancelado',
        });
      }

      await client.query(
        `UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1`,
        [commercialOrderId, preferenceId, checkoutUrl],
      );
      return json(res, 201, {
        supplierOrderId, commercialOrderId, publicCode, checkoutUrl,
        status: 'aguardando_pagamento', quantity, salePriceCents: totalCents, totalCents,
        summary: quote.summary, breakdown: quote.breakdown, areaM2: quote.areaM2,
      });
    }

    if (url.pathname === '/api/store/my-orders' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para consultar seus pedidos da loja.' });
      const result = await client.query(
        `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days,
                pp.source AS product_source, co.checkout_url
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.commercial_orders co ON co.id = so.commercial_order_id
         WHERE so.user_id = $1
         ORDER BY so.created_at DESC`,
        [sessionProfile.id],
      );
      return json(res, 200, {
        orders: result.rows.map((row) => ({
          ...serializeSupplierOrder(row),
          // Retomar pagamento direto do painel (M2): link só enquanto aguarda.
          checkoutUrl: row.status === 'aguardando_pagamento' ? (row.checkout_url || null) : null,
        })),
      });
    }

    // ===== Pedidos da loja: ações do cliente (Frente A) =====
    const myOrderActionMatch = url.pathname.match(/^\/api\/store\/my-orders\/([^/]+)\/(cancel|rate|change-model)$/);
    if (myOrderActionMatch && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para gerenciar seus pedidos.' });
      const orderId = decodeURIComponent(myOrderActionMatch[1]);
      const action = myOrderActionMatch[2];
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query(
        `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days,
                pp.source AS product_source, co.checkout_url
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.commercial_orders co ON co.id = so.commercial_order_id
         WHERE so.id = $1 AND so.user_id = $2`,
        [orderId, sessionProfile.id],
      );
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Pedido não encontrado.' });

      if (action === 'cancel') {
        // Cliente cancela pedido não pago (M2). Pedido pago é cancelado pelo
        // Admin com estorno (G3) — nunca some sem dinheiro de volta.
        if (current.status === 'cancelado') {
          return json(res, 200, { order: serializeSupplierOrder(current), alreadyCancelled: true });
        }
        if (current.status !== 'aguardando_pagamento' || current.payment_status === 'pago') {
          return json(res, 409, {
            error: 'Este pedido já foi pago e está em andamento. Para cancelar com estorno, fale com o suporte — a equipe cancela e devolve o valor.',
          });
        }
        await client.query('BEGIN');
        try {
          const updated = await client.query(
            `UPDATE public.supplier_orders
             SET status = 'cancelado', payment_status = 'falhou', cancelled_at = NOW(),
                 cancel_reason = 'cliente',
                 status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb,
                 updated_at = NOW()
             WHERE id = $1 AND status = 'aguardando_pagamento'
             RETURNING *`,
            [orderId, JSON.stringify([{ status: 'cancelado', at: new Date().toISOString(), by: 'cliente' }])],
          );
          if (!updated.rows[0]) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Este pedido mudou de status e não pode mais ser cancelado por aqui.' });
          }
          await client.query(
            `UPDATE public.commercial_orders SET status = 'cancelled', updated_at = NOW()
             WHERE id = $1 AND status NOT IN ('paid', 'active', 'refunded')`,
            [current.commercial_order_id],
          );
          await client.query(
            `UPDATE public.invoices SET status = 'cancelled', updated_at = NOW()
             WHERE order_id = $1 AND status <> 'paid'`,
            [current.commercial_order_id],
          );
          await client.query('COMMIT');
          return json(res, 200, { order: serializeSupplierOrder({ ...current, ...updated.rows[0] }) });
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw err;
        }
      }

      if (action === 'rate') {
        // G4: avaliação de produto/premium, 1×, só após a entrega.
        const ratingError = validateSupplierRating({
          status: current.status,
          rating: body.rating,
          alreadyRated: current.rating !== null && current.rating !== undefined,
        });
        if (ratingError) return json(res, 400, { error: ratingError });
        const comment = String(body.comment || '').trim().slice(0, 1000) || null;
        const updated = await client.query(
          `UPDATE public.supplier_orders
           SET rating = $2, rating_comment = $3, rated_at = NOW(), rating_hidden = FALSE, updated_at = NOW()
           WHERE id = $1 AND rating IS NULL AND status = 'entregue'
           RETURNING *`,
          [orderId, Number(body.rating), comment],
        );
        if (!updated.rows[0]) {
          return json(res, 409, { error: 'Este pedido já foi avaliado. Obrigado pela avaliação!' });
        }
        return json(res, 200, { order: serializeSupplierOrder({ ...current, ...updated.rows[0] }) });
      }

      if (action === 'change-model') {
        // M1: cliente solicita a troca antes da compra da licença; o Admin
        // aprova mantendo o pagamento e tratando a diferença de preço.
        const changeError = validateModelChange({
          productSource: current.product_source,
          licenseStatus: current.license_status,
          orderStatus: current.status,
          paymentStatus: current.payment_status,
        });
        if (changeError) return json(res, 409, { error: changeError });
        if (current.model_change_status === 'solicitada') {
          return json(res, 409, { error: 'Já existe uma troca de modelo aguardando aprovação neste pedido.' });
        }
        const targetSlug = String(body.productSlug || '').trim().toLowerCase();
        if (!targetSlug) return json(res, 400, { error: 'Escolha o novo modelo premium.' });
        if (targetSlug === current.product_slug) {
          return json(res, 400, { error: 'Este já é o modelo do seu pedido. Escolha outro modelo.' });
        }
        const targetResult = await client.query(
          `SELECT * FROM public.partner_products
           WHERE slug = $1 AND active = TRUE AND source IS NOT NULL`,
          [targetSlug],
        );
        const target = targetResult.rows[0];
        if (!target) return json(res, 404, { error: 'Modelo premium não encontrado ou indisponível.' });
        const newQuote = computePremiumQuote(target, current.purchase_mode || 'com-instalacao');
        const currentTotal = serializeSupplierOrder(current).totalCents;
        const priceDiffCents = newQuote.saleCents - currentTotal;
        const note = String(body.note || '').trim().slice(0, 500) || null;
        const updated = await client.query(
          `UPDATE public.supplier_orders
           SET model_change_status = 'solicitada', model_change_product_id = $2,
               model_change_product_name = $3, model_change_note = $4,
               model_change_price_diff_cents = $5, model_change_requested_at = NOW(),
               model_change_resolved_at = NULL, updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [orderId, target.id, target.name, note, priceDiffCents],
        );
        return json(res, 200, {
          order: serializeSupplierOrder({ ...current, ...updated.rows[0] }),
          priceDiffCents,
          message: priceDiffCents === 0
            ? 'Troca solicitada sem diferença de preço. A equipe aprova e mantém seu pagamento.'
            : priceDiffCents > 0
              ? 'Troca solicitada. O novo modelo custa mais: após a aprovação, você recebe o link para pagar só a diferença.'
              : 'Troca solicitada. O novo modelo custa menos: após a aprovação, a diferença é estornada.',
        });
      }
    }

    // B1: favoritos persistidos do cliente logado (localStorage continua
    // valendo para visitante; logado, o favorito fica na conta).
    if (url.pathname === '/api/store/my-favorites' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver seus favoritos.' });
      const result = await client.query(
        `SELECT pp.slug, pp.name, pp.photo_url, pp.sale_price_cents, pp.category
         FROM public.partner_store_favorites f
         JOIN public.partner_products pp ON pp.id = f.partner_product_id
         WHERE f.user_id = $1 AND pp.active = TRUE
         ORDER BY f.created_at DESC`,
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      return json(res, 200, {
        favorites: result.rows.map((row) => row.slug),
        products: result.rows.map((row) => ({
          slug: row.slug, name: row.name, photoUrl: row.photo_url || '',
          salePriceCents: Number(row.sale_price_cents), category: row.category,
        })),
      });
    }

    if (url.pathname === '/api/store/my-favorites' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para favoritar.' });
      const body = await readJson(req);
      const productSlug = String(body.productSlug || '').trim().toLowerCase();
      if (!productSlug) return json(res, 400, { error: 'Informe o produto.' });
      const productResult = await client.query(
        'SELECT id, slug FROM public.partner_products WHERE slug = $1 AND active = TRUE',
        [productSlug],
      );
      const product = productResult.rows[0];
      if (!product) return json(res, 404, { error: 'Produto não encontrado.' });
      if (body.favorite === false) {
        await client.query(
          'DELETE FROM public.partner_store_favorites WHERE user_id = $1 AND partner_product_id = $2',
          [sessionProfile.id, product.id],
        );
        return json(res, 200, { slug: product.slug, favorite: false });
      }
      await client.query(
        `INSERT INTO public.partner_store_favorites (user_id, partner_product_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [sessionProfile.id, product.id],
      );
      return json(res, 200, { slug: product.slug, favorite: true });
    }

    // ===== Serviços próprios estilo Fiverr (cliente) =====
    if (url.pathname === '/api/store/own-services' && req.method === 'GET') {
      const result = await client.query(
        `SELECT s.*,
                (SELECT AVG(r.rating)::float FROM (
                   SELECT o.rating FROM public.own_service_orders o
                   WHERE o.own_service_id = s.id AND o.rating IS NOT NULL
                   UNION ALL
                   SELECT c.rating FROM public.own_service_cycles c
                   JOIN public.own_service_orders o2 ON o2.id = c.order_id
                   WHERE o2.own_service_id = s.id AND c.rating IS NOT NULL
                 ) r) AS avg_rating,
                (SELECT COUNT(*)::int FROM (
                   SELECT o.rating FROM public.own_service_orders o
                   WHERE o.own_service_id = s.id AND o.rating IS NOT NULL
                   UNION ALL
                   SELECT c.rating FROM public.own_service_cycles c
                   JOIN public.own_service_orders o2 ON o2.id = c.order_id
                   WHERE o2.own_service_id = s.id AND c.rating IS NOT NULL
                 ) r) AS ratings
         FROM public.own_services s WHERE s.active = TRUE ORDER BY s.sort_order, s.name`,
      );
      return json(res, 200, {
        services: result.rows.map((row) => ({
          ...serializeOwnService(row),
          avgRating: row.avg_rating ?? null,
          ratings: Number(row.ratings || 0),
        })),
      });
    }

    const ownServiceMatch = url.pathname.match(/^\/api\/store\/own-services\/([^/]+)$/);
    if (ownServiceMatch && req.method === 'GET') {
      const slug = decodeURIComponent(ownServiceMatch[1]).trim().toLowerCase();
      const result = await client.query(
        `SELECT s.*,
                (SELECT AVG(r.rating)::float FROM (
                   SELECT o.rating FROM public.own_service_orders o
                   WHERE o.own_service_id = s.id AND o.rating IS NOT NULL
                   UNION ALL
                   SELECT c.rating FROM public.own_service_cycles c
                   JOIN public.own_service_orders o2 ON o2.id = c.order_id
                   WHERE o2.own_service_id = s.id AND c.rating IS NOT NULL
                 ) r) AS avg_rating,
                (SELECT COUNT(*)::int FROM (
                   SELECT o.rating FROM public.own_service_orders o
                   WHERE o.own_service_id = s.id AND o.rating IS NOT NULL
                   UNION ALL
                   SELECT c.rating FROM public.own_service_cycles c
                   JOIN public.own_service_orders o2 ON o2.id = c.order_id
                   WHERE o2.own_service_id = s.id AND c.rating IS NOT NULL
                 ) r) AS ratings
         FROM public.own_services s WHERE s.slug = $1 AND s.active = TRUE`,
        [slug],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Serviço não encontrado.' });
      const reviewsResult = await client.query(
        `SELECT rating, rating_comment, rated_at FROM (
           SELECT o.rating, o.rating_comment, o.rated_at FROM public.own_service_orders o
           WHERE o.own_service_id = $1 AND o.rating IS NOT NULL
           UNION ALL
           SELECT c.rating, c.rating_comment, c.rated_at FROM public.own_service_cycles c
           JOIN public.own_service_orders o2 ON o2.id = c.order_id
           WHERE o2.own_service_id = $1 AND c.rating IS NOT NULL
         ) reviews ORDER BY rated_at DESC NULLS LAST LIMIT 6`,
        [result.rows[0].id],
      ).catch(() => ({ rows: [] }));
      return json(res, 200, {
        service: {
          ...serializeOwnService(result.rows[0]),
          avgRating: result.rows[0].avg_rating ?? null,
          ratings: Number(result.rows[0].ratings || 0),
          reviews: reviewsResult.rows.map((row) => ({
            rating: Number(row.rating),
            comment: row.rating_comment || null,
            ratedAt: row.rated_at || null,
          })),
        },
      });
    }

    if (url.pathname === '/api/store/own-service-orders' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para contratar o serviço.' });
      if (!requireVerifiedEmail(res, sessionProfile)) return;
      const body = await readJson(req);
      // B-01: a tela envia { slug }; a API também aceita { serviceSlug }.
      const serviceSlug = String(body.serviceSlug || body.slug || '').trim().toLowerCase();
      if (!serviceSlug) return json(res, 400, { error: 'Informe o serviço desejado.' });
      const mpConfig = mercadoPagoConfig();
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const serviceResult = await client.query(
        'SELECT * FROM public.own_services WHERE slug = $1 AND active = TRUE',
        [serviceSlug],
      );
      const service = serviceResult.rows[0];
      if (!service) return json(res, 404, { error: 'Serviço não encontrado.' });
      const margin = ownServiceMarginCheck({
        priceCents: Number(service.price_cents || 0),
        monthlyCents: Number(service.monthly_cents || 0),
        timeCostCents: Number(service.time_cost_cents || 0),
        monthlyTimeCostCents: Number(service.monthly_time_cost_cents || 0),
        oneTimePriceCents: Number(service.one_time_price_cents || 0),
        oneTimeTimeCostCents: Number(service.one_time_time_cost_cents || 0),
        minMarginPercent: Number(service.min_margin_percent ?? 25),
        mpFeePercent: Number(service.mp_fee_percent ?? 4.99),
      });
      if (!margin.ok) return json(res, 409, { error: 'Este serviço está temporariamente indisponível. Fale com a Nextia.' });
      // B-07: bot exige site/demonstração/contrato Nextia (sem venda vazia).
      if ((service.requires_site === true || service.addon_code === 'addon-bot-whatsapp')
        && !(await userHasNextiaSiteOrContract(client, sessionProfile.id))) {
        return json(res, 409, {
          error: 'O bot de WhatsApp funciona junto do seu site Nextia. Monte sua demonstração gratuita ou ative um plano e depois contrate o bot — assim ele já nasce ligado no seu número.',
          code: 'REQUIRES_NEXTIA_SITE',
          actionPath: '/loja/testar',
        });
      }
      // B-07: quem já tem o add-on aberto não compra de novo (cobrança dupla).
      if (service.addon_code && await clientAddonsTableExists(client)) {
        const existingAddon = await client.query(
          `SELECT id, status FROM public.client_addons
           WHERE user_id = $1 AND addon_code = $2 AND status IN ('pendente', 'active', 'paused', 'aguardando_autorizacao', 'suspenso') LIMIT 1`,
          [sessionProfile.id, service.addon_code],
        ).catch(() => ({ rows: [] }));
        if (existingAddon.rows[0]) {
          return json(res, 409, {
            error: 'Você já tem este recurso ativo ou aguardando pagamento. Gerencie em Meus Serviços — não cobramos duas vezes pelo mesmo bot.',
            code: 'ADDON_ALREADY_EXISTS',
          });
        }
      }
      // B-18: idempotência — repetir/voltar com a mesma chave devolve o
      // pedido já criado (com o checkout para retomar), sem duplicar.
      const idempotencyKey = String(body.idempotencyKey || req.headers['x-idempotency-key'] || '').trim().slice(0, 120) || null;
      if (idempotencyKey) {
        const existingOrder = await client.query(
          `SELECT o.id, o.public_code, o.status, o.total_cents, o.monthly_cents, o.price_cents,
                  o.purchase_mode, o.billing_type, COALESCE(o.checkout_url, co.checkout_url) AS checkout_url,
                  o.commercial_order_id
           FROM public.own_service_orders o
           LEFT JOIN public.commercial_orders co ON co.id = o.commercial_order_id
           WHERE o.user_id = $1 AND o.idempotency_key = $2 LIMIT 1`,
          [sessionProfile.id, idempotencyKey],
        ).catch(() => ({ rows: [] }));
        if (existingOrder.rows[0]) {
          const existing = existingOrder.rows[0];
          return json(res, 200, {
            ownOrderId: existing.id, commercialOrderId: existing.commercial_order_id,
            publicCode: existing.public_code, checkoutUrl: existing.checkout_url,
            status: existing.status, setupCents: Number(existing.price_cents || 0),
            monthlyCents: Number(existing.monthly_cents || 0), totalCents: Number(existing.total_cents || 0),
            purchaseMode: existing.purchase_mode, recurring: existing.billing_type === 'recurring',
            idempotent: true,
          });
        }
      }
      const briefingCheck = sanitizeOwnServiceBriefing(service.briefing_schema, body.briefing);
      if (!briefingCheck.ok) return json(res, 400, { error: briefingCheck.errors[0], errors: briefingCheck.errors });
      const briefing = briefingCheck.briefing;
      // B-13: arquivos do briefing (foto, vídeo, referências) validados e
      // registrados no pedido para a equipe produzir sem depender de WhatsApp.
      if (Array.isArray(body.briefingFiles) && body.briefingFiles.length > 0) {
        const filesCheck = validateOwnServiceDeliveryPayload(
          { files: body.briefingFiles.slice(0, 6) }, { required: false },
        );
        if (!filesCheck.ok) return json(res, 400, { error: filesCheck.error });
        const totalChars = filesCheck.payload.files.reduce((sum, file) => sum + file.dataBase64.length, 0);
        if (totalChars > 6 * 1024 * 1024) {
          return json(res, 400, { error: 'Arquivos do briefing muito grandes no total. Envie até 6 arquivos somando cerca de 4 MB, ou compartilhe um link nas observações.' });
        }
        if (filesCheck.payload.files.length > 0) briefing._files = filesCheck.payload.files;
      }
      const briefingSummary = ownServiceBriefingSummary(service, briefing)
        + (briefing._files ? ` · Arquivos enviados: ${briefing._files.map((file) => file.name).join(', ')}` : '');
      const requestedMode = String(body.purchaseMode || '').trim();
      if (requestedMode && !['avulso', 'mensal'].includes(requestedMode)) return json(res, 400, { error: 'Forma de compra inválida.' });
      if (requestedMode === 'avulso' && Number(service.one_time_price_cents || 0) <= 0) return json(res, 400, { error: 'Este serviço não tem opção avulsa.' });
      const totals = ownServiceOrderTotal(service, requestedMode || 'padrao');
      const commercialOrderId = randomUUID();
      const ownOrderId = randomUUID();
      const baseUrl = appBaseUrl(req);
      let publicCode = null;
      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO public.commercial_orders
            (id, user_id, item_type, item_id, item_name, amount_cents, subtotal_cents, total_cents, currency,
             recurring, status, customer_notes)
           VALUES ($1,$2,'own_service',$3,$4,$5,$5,$5,'BRL',$6,'payment_pending',$7)`,
          [commercialOrderId, sessionProfile.id, service.slug, service.name, totals.totalCents, totals.recurring, briefingSummary],
        );
        await client.query(
          `INSERT INTO public.commercial_order_items
            (order_id, item_kind, item_code, name_snapshot, quantity, unit_amount_cents, total_amount_cents, billing_cycle, metadata)
           VALUES ($1,'own_service',$2,$3,1,$4,$4,$5,$6)`,
          [commercialOrderId, service.slug, service.name, totals.totalCents,
            totals.recurring ? 'monthly' : 'one_time',
            JSON.stringify({ ownServiceId: service.id, briefing, setupCents: totals.setupCents, monthlyCents: totals.monthlyCents })],
        );
        const invoiceId = randomUUID();
        await client.query(
          `INSERT INTO public.invoices
            (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','loja',NOW() + INTERVAL '1 day')`,
          [invoiceId, sessionProfile.id, commercialOrderId, `FAT-${commercialOrderId.slice(0, 8).toUpperCase()}`, `Loja Nextia — ${service.name}`, totals.totalCents],
        );
        await client.query(
          `INSERT INTO public.invoice_items(invoice_id,item_code,description,amount_cents,billing_cycle)
           VALUES ($1,$2,$3,$4,$5)`,
          [invoiceId, service.slug,
            totals.recurring
              ? `${service.name} — implantação + 1ª mensalidade`
              : service.name,
            totals.totalCents, totals.recurring ? 'monthly' : 'one_time'],
        );
        const orderResult = await client.query(
          `INSERT INTO public.own_service_orders
            (id, user_id, own_service_id, commercial_order_id, service_name_snapshot, billing_type,
             price_cents, monthly_cents, total_cents, time_cost_cents, briefing, briefing_summary,
             purchase_mode, status, payment_status, status_history, idempotency_key)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'aguardando_pagamento','aguardando',$14,$15)
           RETURNING public_code`,
          [ownOrderId, sessionProfile.id, service.id, commercialOrderId, service.name, totals.recurring ? 'recurring' : 'one_time',
            totals.setupCents, totals.monthlyCents, totals.totalCents,
            totals.purchaseMode === 'avulso' ? Number(service.one_time_time_cost_cents || 0) : Number(service.time_cost_cents || 0) + Number(service.monthly_time_cost_cents || 0),
            JSON.stringify(briefing), briefingSummary, totals.purchaseMode,
            JSON.stringify([{ status: 'aguardando_pagamento', at: new Date().toISOString(), by: 'cliente' }]),
            idempotencyKey],
        );
        publicCode = orderResult.rows[0].public_code;
        if (totals.recurring) {
          await client.query(
            `INSERT INTO public.own_service_subscriptions
              (order_id, user_id, own_service_id, monthly_cents, status)
             VALUES ($1,$2,$3,$4,'aguardando_pagamento')`,
            [ownOrderId, sessionProfile.id, service.id, totals.monthlyCents],
          );
        }
        // Bot de WhatsApp: o serviço da vitrine é ligado ao add-on existente;
        // o add-on nasce pendente e ativa na confirmação do pagamento.
        if (service.addon_code && await clientAddonsTableExists(client)) {
          const addonResult = await client.query(
            'SELECT * FROM public.commercial_addons WHERE code = $1 AND active = TRUE',
            [service.addon_code],
          ).catch(() => ({ rows: [] }));
          const addon = addonResult.rows[0];
          if (addon) {
            await client.query(
              `INSERT INTO public.client_addons
                (user_id, addon_code, addon_name, amount_cents, billing_cycle, status, order_id, billing_source)
               VALUES ($1,$2,$3,$4,$5,'pendente',$6,'own_service')`,
              [sessionProfile.id, addon.code, addon.name, Number(addon.amount_cents || totals.monthlyCents), addon.billing_cycle || 'monthly', commercialOrderId],
            ).catch((addonError) => console.error('[Own Service Addon]', addonError.message || addonError));
          }
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        const incidentId = randomUUID();
        console.error(`[OWN SERVICE ORDER EXCEPTION ${incidentId}]`, { endpoint: '/api/store/own-service-orders', incidentId, userId: sessionProfile?.id || null, message: err.message, stack: err.stack });
        return json(res, 500, { error: 'Falha ao criar o pedido. Tente novamente em instantes.', code: 'OWN_SERVICE_ORDER_FAILED', incidentId });
      }

      let checkoutUrl = null;
      let preferenceId = null;
      try {
        const returnUrl = `${baseUrl}/painel/meus-servicos?servico=${ownOrderId}`;
        const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpConfig.accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `own-service-order-${ownOrderId}`,
          },
          body: JSON.stringify({
            items: [{
              id: service.slug,
              title: (totals.recurring ? `${service.name} — implantação + 1ª mensalidade` : service.name).slice(0, 120),
              quantity: 1,
              unit_price: totals.totalCents / 100,
              currency_id: 'BRL',
            }],
            payer: { name: sessionProfile.name || '', email: sessionProfile.email },
            external_reference: `order:${commercialOrderId}`,
            back_urls: {
              success: `${returnUrl}&status=success`,
              failure: `${returnUrl}&status=failure`,
              pending: `${returnUrl}&status=pending`,
            },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/commerce/webhook`,
          }),
        });
        const providerData = await providerResponse.json().catch(() => ({}));
        if (providerResponse.ok && pickCheckoutUrl(providerData, mpConfig.sandbox)) {
          checkoutUrl = pickCheckoutUrl(providerData, mpConfig.sandbox);
          preferenceId = String(providerData.id);
        } else {
          console.error('[Own Service MP Preference]', providerResponse.status, providerData?.message || '');
        }
      } catch (err) {
        console.error('[Own Service MP Preference Error]', err.message || err);
      }
      if (!checkoutUrl) {
        await client.query(
          `UPDATE public.own_service_orders SET payment_status = 'falhou', status = 'cancelado',
             status_history = COALESCE(status_history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
           WHERE id = $1`,
          [ownOrderId, JSON.stringify([{ status: 'cancelado', at: new Date().toISOString(), by: 'sistema', reason: 'falha_ao_gerar_checkout' }])],
        );
        await client.query(`UPDATE public.commercial_orders SET status = 'failed', updated_at = NOW() WHERE id = $1`, [commercialOrderId]);
        await client.query(`UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`, [commercialOrderId]);
        await client.query(`UPDATE public.own_service_subscriptions SET status = 'falhou', updated_at = NOW() WHERE order_id = $1`, [ownOrderId]).catch(() => undefined);
        await syncOwnServiceAddons(client, { commercialOrderId, userId: sessionProfile.id, clientStatus: 'cancelled' }).catch(() => undefined);
        return json(res, 502, { error: 'Não foi possível iniciar o pagamento agora. Tente novamente em instantes.', ownOrderId, publicCode, status: 'cancelado' });
      }
      await client.query(
        `UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1`,
        [commercialOrderId, preferenceId, checkoutUrl],
      );
      await client.query(
        `UPDATE public.own_service_orders SET checkout_url = $2, updated_at = NOW() WHERE id = $1`,
        [ownOrderId, checkoutUrl],
      ).catch(() => undefined);
      return json(res, 201, {
        ownOrderId, commercialOrderId, publicCode, checkoutUrl,
        status: 'aguardando_pagamento',
        setupCents: totals.setupCents, monthlyCents: totals.monthlyCents, totalCents: totals.totalCents, purchaseMode: totals.purchaseMode, recurring: totals.recurring,
      });
    }

    if (url.pathname === '/api/store/my-own-services' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para consultar seus serviços.' });
      const ordersResult = await client.query(
        `SELECT o.*, s.slug AS service_slug, s.category AS service_category, s.photo_url, s.adjustments_included, s.delivery_days,
                co.checkout_url AS commercial_checkout_url
         FROM public.own_service_orders o
         JOIN public.own_services s ON s.id = o.own_service_id
         LEFT JOIN public.commercial_orders co ON co.id = o.commercial_order_id
         WHERE o.user_id = $1
         ORDER BY o.created_at DESC`,
        [sessionProfile.id],
      );
      const subsResult = await client.query(
        'SELECT * FROM public.own_service_subscriptions WHERE user_id = $1 ORDER BY created_at DESC',
        [sessionProfile.id],
      );
      const cyclesResult = await client.query(
        'SELECT * FROM public.own_service_cycles WHERE user_id = $1 ORDER BY cycle_number DESC, created_at DESC',
        [sessionProfile.id],
      );
      return json(res, 200, {
        orders: ordersResult.rows.map((row) => serializeOwnServiceOrder(row)),
        subscriptions: subsResult.rows.map((row) => serializeOwnServiceSubscription(row)),
        cycles: cyclesResult.rows.map((row) => serializeOwnServiceCycle(row)),
      });
    }

    const ownServiceActionMatch = url.pathname.match(/^\/api\/store\/my-own-services\/([^/]+)\/(approve-preview|request-adjustment|rate)$/);
    if (ownServiceActionMatch && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para continuar.' });
      const orderId = ownServiceActionMatch[1];
      const action = ownServiceActionMatch[2];
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Serviço não encontrado.' });
      const body = await readJson(req);
      const cycleId = body.cycleId && UUID_PATTERN.test(String(body.cycleId)) ? String(body.cycleId) : null;
      await client.query('BEGIN');
      try {
        const orderResult = await client.query(
          'SELECT * FROM public.own_service_orders WHERE id = $1 AND user_id = $2 FOR UPDATE',
          [orderId, sessionProfile.id],
        );
        const order = orderResult.rows[0];
        if (!order) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Serviço não encontrado.' });
        }
        const serviceResult = await client.query('SELECT adjustments_included FROM public.own_services WHERE id = $1', [order.own_service_id]);
        const adjustmentsIncluded = Number(serviceResult.rows[0]?.adjustments_included ?? 2);

        if (action === 'rate') {
          const rating = Number(body.rating);
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: 'Escolha uma avaliação de 1 a 5 estrelas.' });
          }
          const comment = String(body.comment || '').trim().slice(0, 1000) || null;
          // B-10/B-15: recorrente avalia por ciclo entregue (não depende do
          // pedido guarda-chuva chegar a 'entregue'); uma avaliação por
          // ciclo/pedido, sem sobrescrever em silêncio.
          if (cycleId) {
            const cycleResult = await client.query(
              'SELECT * FROM public.own_service_cycles WHERE id = $1 AND order_id = $2 AND user_id = $3 FOR UPDATE',
              [cycleId, orderId, sessionProfile.id],
            );
            const cycle = cycleResult.rows[0];
            if (!cycle) {
              await client.query('ROLLBACK');
              return json(res, 404, { error: 'Ciclo não encontrado.' });
            }
            if (cycle.status !== 'entregue') {
              await client.query('ROLLBACK');
              return json(res, 409, { error: 'Você poderá avaliar este mês depois da entrega.' });
            }
            if (cycle.rating !== null && cycle.rating !== undefined) {
              await client.query('ROLLBACK');
              return json(res, 409, { error: 'Este mês já foi avaliado. Obrigado!' });
            }
            const updatedCycle = await client.query(
              `UPDATE public.own_service_cycles SET rating = $2, rating_comment = $3, rated_at = NOW(), updated_at = NOW()
               WHERE id = $1 RETURNING *`,
              [cycleId, rating, comment],
            );
            await client.query('COMMIT');
            return json(res, 200, { cycle: serializeOwnServiceCycle(updatedCycle.rows[0]) });
          }
          const deliveredCycle = await client.query(
            `SELECT id FROM public.own_service_cycles
             WHERE order_id = $1 AND user_id = $2 AND status = 'entregue' LIMIT 1`,
            [orderId, sessionProfile.id],
          ).catch(() => ({ rows: [] }));
          if (order.status !== 'entregue' && !deliveredCycle.rows[0]) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Você poderá avaliar depois que o serviço for entregue.' });
          }
          if (order.rating !== null && order.rating !== undefined) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Este serviço já foi avaliado. Obrigado!' });
          }
          const updated = await client.query(
            `UPDATE public.own_service_orders SET rating = $2, rating_comment = $3, rated_at = NOW(), updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [orderId, rating, comment],
          );
          await client.query('COMMIT');
          return json(res, 200, { order: serializeOwnServiceOrder(updated.rows[0]) });
        }

        // Aprovação/ajuste: no pedido (único) ou no ciclo mensal (recorrente).
        if (cycleId) {
          const cycleResult = await client.query(
            'SELECT * FROM public.own_service_cycles WHERE id = $1 AND order_id = $2 AND user_id = $3 FOR UPDATE',
            [cycleId, orderId, sessionProfile.id],
          );
          const cycle = cycleResult.rows[0];
          if (!cycle) {
            await client.query('ROLLBACK');
            return json(res, 404, { error: 'Ciclo não encontrado.' });
          }
          if (action === 'approve-preview') {
            if (cycle.status !== 'previa_pronta') {
              await client.query('ROLLBACK');
              return json(res, 409, { error: 'A prévia deste ciclo ainda não está pronta para aprovação.' });
            }
            const updated = await client.query(
              `UPDATE public.own_service_cycles SET status = 'entregue', delivery = COALESCE(delivery, preview), delivered_at = NOW(), updated_at = NOW()
               WHERE id = $1 RETURNING *`,
              [cycleId],
            );
            // B-10: pedido recorrente é guarda-chuva; 1ª entrega de ciclo
            // conclui a timeline e libera a avaliação no painel.
            await client.query(
              `UPDATE public.own_service_orders
               SET status = 'entregue', delivered_at = COALESCE(delivered_at, NOW()), updated_at = NOW()
               WHERE id = $1 AND status NOT IN ('entregue', 'cancelado')`,
              [orderId],
            );
            await client.query('COMMIT');
            return json(res, 200, { cycle: serializeOwnServiceCycle(updated.rows[0]) });
          }
          // request-adjustment no ciclo
          if (cycle.status !== 'previa_pronta') {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'Só é possível pedir ajuste com a prévia pronta.' });
          }
          if (Number(cycle.adjustments_used || 0) >= adjustmentsIncluded) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: `Você já usou os ${adjustmentsIncluded} ajustes incluídos neste ciclo. Fale com a Nextia para ajustes adicionais.` });
          }
          const comment = String(body.comment || body.note || '').trim().slice(0, 2000);
          if (!comment) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: 'Conte o que você quer ajustar.' });
          }
          const notes = [...(Array.isArray(cycle.adjustment_notes) ? cycle.adjustment_notes : []), { comment, at: new Date().toISOString(), by: 'cliente' }];
          const updated = await client.query(
            `UPDATE public.own_service_cycles SET status = 'ajuste_solicitado', adjustments_used = adjustments_used + 1, adjustment_notes = $2, updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [cycleId, JSON.stringify(notes)],
          );
          await client.query('COMMIT');
          return json(res, 200, { cycle: serializeOwnServiceCycle(updated.rows[0]) });
        }

        if (action === 'approve-preview') {
          if (order.status !== 'previa_pronta') {
            await client.query('ROLLBACK');
            return json(res, 409, { error: 'A prévia ainda não está pronta para aprovação.' });
          }
          const history = [...(Array.isArray(order.status_history) ? order.status_history : []), { status: 'previa_aprovada', at: new Date().toISOString(), by: 'cliente' }];
          const updated = await client.query(
            `UPDATE public.own_service_orders SET status = 'previa_aprovada', status_history = $2, updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [orderId, JSON.stringify(history)],
          );
          await client.query('COMMIT');
          return json(res, 200, { order: serializeOwnServiceOrder(updated.rows[0]) });
        }

        // request-adjustment no pedido
        if (order.status !== 'previa_pronta') {
          await client.query('ROLLBACK');
          return json(res, 409, { error: 'Só é possível pedir ajuste com a prévia pronta.' });
        }
        if (Number(order.adjustments_used || 0) >= adjustmentsIncluded) {
          await client.query('ROLLBACK');
          return json(res, 409, { error: `Você já usou os ${adjustmentsIncluded} ajustes incluídos. Fale com a Nextia para ajustes adicionais.` });
        }
        const comment = String(body.comment || body.note || '').trim().slice(0, 2000);
        if (!comment) {
          await client.query('ROLLBACK');
          return json(res, 400, { error: 'Conte o que você quer ajustar.' });
        }
        const notes = [...(Array.isArray(order.adjustment_notes) ? order.adjustment_notes : []), { comment, at: new Date().toISOString(), by: 'cliente' }];
        const history = [...(Array.isArray(order.status_history) ? order.status_history : []), { status: 'ajuste_solicitado', at: new Date().toISOString(), by: 'cliente' }];
        const updated = await client.query(
          `UPDATE public.own_service_orders SET status = 'ajuste_solicitado', adjustments_used = adjustments_used + 1, adjustment_notes = $2, status_history = $3, updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [orderId, JSON.stringify(notes), JSON.stringify(history)],
        );
        await client.query('COMMIT');
        return json(res, 200, { order: serializeOwnServiceOrder(updated.rows[0]) });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    // B-09: cliente cancela o pedido (cascata: assinatura + add-on +
    // estorno) e retoma pagamento de pedido aguardando ("pagar agora").
    const ownOrderCancelMatch = url.pathname.match(/^\/api\/store\/my-own-services\/([^/]+)\/(cancel-order|retry-payment)$/);
    if (ownOrderCancelMatch && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para continuar.' });
      const orderId = ownOrderCancelMatch[1];
      const action = ownOrderCancelMatch[2];
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Serviço não encontrado.' });
      const orderResult = await client.query(
        `SELECT o.*, co.checkout_url AS commercial_checkout_url
         FROM public.own_service_orders o
         LEFT JOIN public.commercial_orders co ON co.id = o.commercial_order_id
         WHERE o.id = $1 AND o.user_id = $2`,
        [orderId, sessionProfile.id],
      );
      const order = orderResult.rows[0];
      if (!order) return json(res, 404, { error: 'Serviço não encontrado.' });
      if (action === 'retry-payment') {
        if (order.status !== 'aguardando_pagamento') {
          return json(res, 409, { error: 'Este pedido não está aguardando pagamento.' });
        }
        const checkoutUrl = order.checkout_url || order.commercial_checkout_url || null;
        if (!checkoutUrl) return json(res, 409, { error: 'Checkout indisponível para este pedido. Fale com a Nextia pelo suporte.' });
        return json(res, 200, { checkoutUrl, status: order.status });
      }
      // cancel-order
      if (order.status === 'cancelado') return json(res, 409, { error: 'Este pedido já foi cancelado.' });
      if (order.status === 'entregue') return json(res, 409, { error: 'Serviço já entregue não pode ser cancelado pelo painel. Fale com a Nextia pelo suporte.' });
      const subsResult = await client.query(
        'SELECT * FROM public.own_service_subscriptions WHERE order_id = $1',
        [orderId],
      ).catch(() => ({ rows: [] }));
      for (const sub of subsResult.rows) {
        if (sub.status !== 'cancelada' && sub.mp_subscription_id) {
          const mpResult = await mpSetPreapprovalStatus(sub.mp_subscription_id, 'cancelled');
          if (mpResult === 'falhou') {
            return json(res, 502, { error: 'O Mercado Pago não confirmou o cancelamento da assinatura agora. Tente novamente em instantes.' });
          }
        }
      }
      await client.query('BEGIN');
      try {
        const history = [...(Array.isArray(order.status_history) ? order.status_history : []),
          { status: 'cancelado', at: new Date().toISOString(), by: 'cliente' }];
        const updated = await client.query(
          `UPDATE public.own_service_orders
           SET status = 'cancelado', cancelled_at = NOW(), cancel_reason = 'cliente', status_history = $2, updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [orderId, JSON.stringify(history)],
        );
        await client.query(
          `UPDATE public.own_service_subscriptions
           SET status = 'cancelada', cancel_at_period_end = TRUE, updated_at = NOW()
           WHERE order_id = $1 AND status <> 'cancelada'`,
          [orderId],
        ).catch(() => undefined);
        await client.query(
          `UPDATE public.own_service_cycles SET status = 'cancelado', updated_at = NOW()
           WHERE order_id = $1 AND status IN ('aguardando_producao', 'em_producao', 'previa_pronta', 'ajuste_solicitado')`,
          [orderId],
        ).catch(() => undefined);
        await syncOwnServiceAddons(client, {
          commercialOrderId: order.commercial_order_id, userId: sessionProfile.id, clientStatus: 'cancelled',
        });
        await client.query('COMMIT');
        const refund = await refundOwnServiceOrder(client, order);
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Pedido cancelado',$2,'service')`,
          [sessionProfile.id, refund.refunded
            ? `Seu pedido ${order.public_code} (${order.service_name_snapshot}) foi cancelado e o valor pago foi estornado pelo Mercado Pago.`
            : refund.refundStatus === 'pendente_manual'
              ? `Seu pedido ${order.public_code} (${order.service_name_snapshot}) foi cancelado. O estorno foi solicitado e nossa equipe conclui pelo Mercado Pago — você recebe a confirmação por aqui.`
              : `Seu pedido ${order.public_code} (${order.service_name_snapshot}) foi cancelado. Nenhuma cobrança será feita.`],
        ).catch(() => undefined);
        return json(res, 200, {
          order: serializeOwnServiceOrder(updated.rows[0]),
          refundStatus: refund.refundStatus,
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    const ownSubscriptionActionMatch = url.pathname.match(/^\/api\/store\/my-own-services\/subscriptions\/([^/]+)\/(cancel|pause|resume|authorize)$/);
    if (ownSubscriptionActionMatch && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para continuar.' });
      const subscriptionId = ownSubscriptionActionMatch[1];
      const action = ownSubscriptionActionMatch[2];
      if (!UUID_PATTERN.test(subscriptionId)) return json(res, 404, { error: 'Assinatura não encontrada.' });
      const subResult = await client.query(
        'SELECT * FROM public.own_service_subscriptions WHERE id = $1 AND user_id = $2',
        [subscriptionId, sessionProfile.id],
      );
      const subscription = subResult.rows[0];
      if (!subscription) return json(res, 404, { error: 'Assinatura não encontrada.' });
      if (action === 'authorize') {
        // Retomar autorização: devolve o checkout existente ou cria o
        // preapproval que faltou (com start_date após o ciclo já pago).
        if (subscription.status !== 'aguardando_autorizacao') {
          return json(res, 409, { error: 'Esta assinatura não está aguardando autorização.' });
        }
        if (subscription.checkout_url) {
          return json(res, 200, { checkoutUrl: subscription.checkout_url, subscription: serializeOwnServiceSubscription(subscription) });
        }
        const commercialOrderId = await ownServiceCommercialOrderId(client, subscription.order_id);
        const created = commercialOrderId
          ? await ensureOwnServiceSubscription(client, { commercialOrderId, baseUrl: appBaseUrl(req) })
          : { failed: true };
        if (!created.checkoutUrl) {
          return json(res, 502, { error: 'Não foi possível preparar a autorização agora. Tente novamente em instantes.' });
        }
        return json(res, 200, { checkoutUrl: created.checkoutUrl });
      }
      // B-06: guarda de estado — retomar sem autorização nunca vira ativa,
      // pausar antes de autorizar não existe, cancelada é terminal.
      const transition = ownSubscriptionTransition(subscription.status, action);
      if (!transition.ok) return json(res, 409, { error: transition.error, code: 'SUBSCRIPTION_TRANSITION_INVALID' });
      if (action === 'resume' && !subscription.mp_subscription_id) {
        return json(res, 409, { error: 'Autorize a mensalidade no Mercado Pago antes de retomar a assinatura.', code: 'SUBSCRIPTION_NOT_AUTHORIZED' });
      }
      const mpStatus = action === 'cancel' ? 'cancelled' : action === 'pause' ? 'paused' : 'authorized';
      if (subscription.mp_subscription_id && !mercadoPagoConfig().configured) {
        return json(res, 503, { error: 'Mercado Pago indisponível agora. Tente novamente em instantes.' });
      }
      if (subscription.mp_subscription_id) {
        const mpResult = await mpSetPreapprovalStatus(subscription.mp_subscription_id, mpStatus);
        if (mpResult === 'falhou') return json(res, 502, { error: 'O Mercado Pago não confirmou a alteração agora. Tente novamente em instantes.' });
      }
      await client.query('BEGIN');
      try {
        const updated = await client.query(
          `UPDATE public.own_service_subscriptions SET status = $2, cancel_at_period_end = $3, updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [subscriptionId, transition.to, action === 'cancel'],
        );
        // B-07: add-on (bot) acompanha pausa/retomada/cancelamento.
        const commercialOrderId = await ownServiceCommercialOrderId(client, subscription.order_id);
        const addonStatus = transition.to === 'ativa' ? 'active' : transition.to === 'pausada' ? 'paused' : 'cancelled';
        await syncOwnServiceAddons(client, { commercialOrderId, userId: sessionProfile.id, clientStatus: addonStatus });
        await client.query('COMMIT');
        return json(res, 200, { subscription: serializeOwnServiceSubscription(updated.rows[0]) });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    // ===== Loja V2: segmentos, add-ons, planos e modelos =====
    if (url.pathname === '/api/store/segments' && req.method === 'GET') {
      const result = await client.query(
        'SELECT * FROM public.store_segments WHERE active = TRUE ORDER BY sort_order, label',
      );
      return json(res, 200, { segments: result.rows.map((row) => serializeStoreSegment(row)) });
    }

    if (url.pathname === '/api/store/addons' && req.method === 'GET') {
      const result = await client.query(
        `SELECT * FROM public.commercial_addons
         WHERE active = TRUE AND code LIKE 'addon-%'
         ORDER BY sort_order, name`,
      );
      return json(res, 200, { addons: result.rows.map((row) => serializeStoreAddon(row)) });
    }

    if (url.pathname === '/api/store/plans-detail' && req.method === 'GET') {
      const plansResult = await client.query(
        `SELECT id, name, monthly_amount_cents, activation_amount_cents
         FROM public.commercial_plans WHERE active = TRUE ORDER BY sort_order, name`,
      );
      const salaoRow = plansResult.rows.find((plan) => plan.id === 'salao');
      const columns = [
        {
          id: 'salao',
          name: salaoRow?.name || 'Site de Salão',
          monthlyCents: Number(salaoRow?.monthly_amount_cents) || 4900,
          activationCents: Number(salaoRow?.activation_amount_cents) || 19700,
          badge: 'Oferta do segmento',
        },
        ...plansResult.rows.filter((plan) => plan.id !== 'salao').map((plan) => ({
          id: plan.id,
          name: plan.name,
          monthlyCents: Number(plan.monthly_amount_cents),
          activationCents: Number(plan.activation_amount_cents),
          badge: plan.id === 'pro' ? 'Mais popular' : null,
        })),
      ];
      const featuresResult = await client.query(
        'SELECT * FROM public.plan_features ORDER BY sort_order, feature_key, plan_id',
      );
      return json(res, 200, buildPlansDetail(columns, featuresResult.rows));
    }

    if (url.pathname === '/api/store/templates' && req.method === 'GET') {
      const segment = String(url.searchParams.get('segment') || '').trim().toLowerCase();
      const result = await client.query(
        `SELECT * FROM public.site_templates
         WHERE active = TRUE ${segment ? 'AND segment_slug = $1' : ''}
         ORDER BY segment_slug, sort_order, name`,
        segment ? [segment] : [],
      );
      return json(res, 200, { templates: result.rows.map((row) => serializeSiteTemplate(row)) });
    }

    const storeTemplateMatch = url.pathname.match(/^\/api\/store\/templates\/([^/]+)$/);
    if (storeTemplateMatch && req.method === 'GET') {
      const slug = decodeURIComponent(storeTemplateMatch[1]).trim().toLowerCase();
      const result = await client.query(
        'SELECT * FROM public.site_templates WHERE slug = $1 AND active = TRUE',
        [slug],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Modelo não encontrado.' });
      return json(res, 200, { template: serializeSiteTemplate(result.rows[0]) });
    }

    // ===== Loja V2: add-ons do cliente =====
    if (url.pathname === '/api/store/my-addons' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para consultar seus add-ons.' });
      const result = await client.query(
        'SELECT * FROM public.client_addons WHERE user_id = $1 ORDER BY created_at DESC',
        [sessionProfile.id],
      );
      // Efeito real aplicado no site (módulo ligado / solicitação registrada).
      const siteEffects = await client.query(
        `SELECT sa.addon_code, sa.status, sa.configuration FROM public.site_addons sa
         JOIN public.site_instances si ON si.id = sa.site_id
         JOIN public.organization_members m ON m.organization_id = si.organization_id AND m.user_id = $1 AND m.status = 'active'`,
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      const effectByCode = new Map(siteEffects.rows.map((row) => [row.addon_code, row]));
      const serviceRequests = await client.query(
        `SELECT * FROM public.addon_service_requests WHERE user_id=$1 AND status<>'cancelado'
         ORDER BY created_at DESC`,
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      const requestByAddon = new Map(serviceRequests.rows.map((row) => [row.client_addon_id, row]));
      return json(res, 200, {
        addons: result.rows.map((row) => {
          const base = serializeClientAddon(row);
          const effect = addonEffectStatus(row.addon_code, row.status);
          const siteEffect = effectByCode.get(row.addon_code);
          return {
            ...base,
            effect: {
              ...effect,
              appliedOnSite: Boolean(siteEffect),
              siteStatus: siteEffect?.status || null,
              requestStatus: requestByAddon.get(row.id)?.status || siteEffect?.configuration?.requestStatus || null,
              serviceRequest: requestByAddon.get(row.id) ? {
                id: requestByAddon.get(row.id).id,
                status: requestByAddon.get(row.id).status,
                dueAt: requestByAddon.get(row.id).due_at,
                deliveryNote: requestByAddon.get(row.id).delivery_note,
                deliveryUrl: requestByAddon.get(row.id).delivery_url,
                deliveredAt: requestByAddon.get(row.id).delivered_at,
              } : null,
            },
          };
        }),
      });
    }

    const myAddonActionMatch = url.pathname.match(/^\/api\/store\/my-addons\/([^/]+)\/(pause|resume|cancel)$/);
    if (myAddonActionMatch && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para gerenciar seus add-ons.' });
      const addonId = myAddonActionMatch[1];
      if (!UUID_PATTERN.test(addonId)) return json(res, 404, { error: 'Add-on não encontrado.' });
      await client.query('BEGIN');
      try {
        const changed = await changeClientAddonStatus(client, addonId, myAddonActionMatch[2], { userId: sessionProfile.id });
        await client.query('COMMIT');
        const mpSync = changed.contract
          ? await syncContractSubscriptionAmount(changed.contract, changed.monthlyCents, client)
          : 'sem_assinatura';
        return json(res, 200, {
          addon: serializeClientAddon(changed.addon),
          contractMonthlyCents: changed.monthlyCents,
          mpSync,
          policy: changed.policy || null,
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (err.statusCode) return json(res, err.statusCode, { error: err.message, code: err.code || 'ADDON_ACTION_FAILED' });
        throw err;
      }
    }

    if (url.pathname === '/api/store/addons/activate' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ativar add-ons.' });
      if (!requireVerifiedEmail(res, sessionProfile)) return;
      const body = await readJson(req);
      const addonCode = String(body.addonCode || '').trim().toLowerCase();
      if (!addonCode) return json(res, 400, { error: 'Informe o add-on desejado.' });
      const addonResult = await client.query(
        'SELECT * FROM public.commercial_addons WHERE code = $1 AND active = TRUE',
        [addonCode],
      );
      const addon = addonResult.rows[0];
      if (!addon) return json(res, 404, { error: 'Add-on não encontrado.' });
      const existingResult = await client.query(
        `SELECT id, status FROM public.client_addons
         WHERE user_id = $1 AND addon_code = $2 AND status IN ('pendente', 'active', 'paused') LIMIT 1`,
        [sessionProfile.id, addonCode],
      );
      if (existingResult.rows[0]) {
        return json(res, 409, { error: 'Você já tem este add-on ativo, pausado ou aguardando pagamento.', code: 'ADDON_ALREADY_EXISTS' });
      }

      // Mensal com contrato: só ativa de verdade com cobrança recorrente
      // autorizada. Contrato ativo -> sincroniza o novo valor no MP e, se
      // ok, ativa; contrato pendente/atrasado ou sync falho -> nasce
      // 'aguardando_autorizacao' com efeito desligado e valor já somado.
      const contractResult = await client.query(
        `SELECT * FROM public.commercial_plan_contracts
         WHERE user_id = $1 AND status NOT IN ('failed', 'cancelled')
         ORDER BY created_at DESC LIMIT 1`,
        [sessionProfile.id],
      );
      const contract = contractResult.rows[0] || null;
      if (addon.billing_cycle === 'monthly' && contract) {
        await client.query('BEGIN');
        try {
          const previousActiveMonthlyCents = await sumActiveMonthlyAddonsCents(client, contract.id);
          const inserted = await client.query(
            `INSERT INTO public.client_addons
              (user_id, addon_code, addon_name, billing_cycle, amount_cents, cost_cents, status, contract_id)
             VALUES ($1,$2,$3,$4,$5,$6,'aguardando_autorizacao',$7)
             RETURNING *`,
            [sessionProfile.id, addon.code, addon.name, addon.billing_cycle, Number(addon.amount_cents), Number(addon.cost_cents || 0), contract.id],
          );
          const recalc = await recalcContractAddons(client, contract.id, { previousActiveMonthlyCents });
          await applyAddonEffect(client, {
            userId: sessionProfile.id, addonCode: addon.code,
            clientStatus: 'aguardando_autorizacao', clientAddonId: inserted.rows[0].id, addonName: addon.name,
          });
          await client.query('COMMIT');
          let finalAddon = inserted.rows[0];
          let mpSync = 'sem_assinatura';
          if (contract.status === 'active') {
            mpSync = await syncContractSubscriptionAmount(recalc.contract, recalc.monthlyCents, client);
            if (mpSync === 'ok' || mpSync === 'sem_assinatura') {
              await client.query('BEGIN');
              try {
                const activated = await client.query(
                  `UPDATE public.client_addons SET status='active',started_at=COALESCE(started_at,NOW()),updated_at=NOW()
                   WHERE id=$1 RETURNING *`,
                  [inserted.rows[0].id],
                );
                finalAddon = activated.rows[0];
                await applyAddonEffect(client, {
                  userId: sessionProfile.id, addonCode: addon.code, clientStatus: 'active',
                  clientAddonId: finalAddon.id, addonName: addon.name,
                });
                await client.query('COMMIT');
              } catch (err) { await client.query('ROLLBACK').catch(() => undefined); throw err; }
            }
          }
          const activatedNow = finalAddon.status === 'active';
          return json(res, 201, {
            activated: activatedNow,
            awaitingAuthorization: !activatedNow,
            addon: serializeClientAddon(finalAddon),
            contractMonthlyCents: recalc.monthlyCents,
            subscriptionCheckoutUrl: contract.subscription_checkout_url || null,
            mpSync,
            message: activatedNow
              ? 'Add-on ativo e somado na sua mensalidade.'
              : 'Add-on aguardando autorização da mensalidade: o valor já entrou no total a autorizar e o efeito liga assim que a assinatura for autorizada.',
          });
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          if (String(err.code) === '23505') return json(res, 409, { error: 'Você já tem este add-on ativo, pausado ou aguardando autorização.', code: 'ADDON_ALREADY_EXISTS' });
          throw err;
        }
      }

      // Sem contrato (ou add-on avulso): cobra a 1ª mensalidade/valor único
      // pelo checkout; o webhook ativa o add-on ao confirmar o pagamento.
      const mpConfig = mercadoPagoConfig();
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const totalCents = Number(addon.amount_cents);
      const commercialOrderId = randomUUID();
      let clientAddonId = null;
      const baseUrl = appBaseUrl(req);
      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO public.commercial_orders
            (id, user_id, item_type, item_id, item_name, amount_cents, subtotal_cents, total_cents, currency,
             recurring, status, customer_notes)
           VALUES ($1,$2,'service',$3,$4,$5,$5,$5,'BRL',$6,'payment_pending',$7)`,
          [commercialOrderId, sessionProfile.id, addon.code, addon.name, totalCents,
            addon.billing_cycle === 'monthly', `Add-on da loja: ${addon.name}`],
        );
        await client.query(
          `INSERT INTO public.commercial_order_items
            (order_id, item_kind, item_code, name_snapshot, quantity, unit_amount_cents, total_amount_cents, billing_cycle, metadata)
           VALUES ($1,'addon',$2,$3,1,$4,$4,$5,$6)`,
          [commercialOrderId, addon.code, addon.name, totalCents, addon.billing_cycle,
            JSON.stringify({ storeAddon: true })],
        );
        const invoiceId = randomUUID();
        await client.query(
          `INSERT INTO public.invoices
            (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','loja',NOW() + INTERVAL '1 day')`,
          [invoiceId, sessionProfile.id, commercialOrderId, `FAT-${commercialOrderId.slice(0, 8).toUpperCase()}`, `Add-on — ${addon.name}`, totalCents],
        );
        await client.query(
          `INSERT INTO public.invoice_items(invoice_id,item_code,description,amount_cents,billing_cycle)
           VALUES ($1,$2,$3,$4,$5)`,
          [invoiceId, addon.code, addon.name, totalCents, addon.billing_cycle],
        );
        const insertedAddon = await client.query(
          `INSERT INTO public.client_addons
            (user_id, addon_code, addon_name, billing_cycle, amount_cents, cost_cents, status, order_id)
           VALUES ($1,$2,$3,$4,$5,$6,'pendente',$7)
           RETURNING id`,
          [sessionProfile.id, addon.code, addon.name, addon.billing_cycle, totalCents, Number(addon.cost_cents || 0), commercialOrderId],
        );
        clientAddonId = insertedAddon.rows[0].id;
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (String(err.code) === '23505') return json(res, 409, { error: 'Você já tem este add-on ativo, pausado ou aguardando pagamento.', code: 'ADDON_ALREADY_EXISTS' });
        const incidentId = randomUUID();
        console.error(`[STORE ADDON ORDER EXCEPTION ${incidentId}]`, { message: err.message, pgCode: err.code, stack: err.stack });
        return json(res, 500, { error: 'Falha ao iniciar a ativação do add-on. Tente novamente em instantes.', code: 'ADDON_ORDER_FAILED', incidentId });
      }

      let checkoutUrl = null;
      let preferenceId = null;
      try {
        const returnUrl = `${baseUrl}/painel/meus-servicos?addon=${encodeURIComponent(addon.code)}`;
        const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpConfig.accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `store-addon-${clientAddonId}`,
          },
          body: JSON.stringify({
            items: [{ id: addon.code, title: addon.name, quantity: 1, unit_price: totalCents / 100, currency_id: 'BRL' }],
            payer: { name: sessionProfile.name, email: sessionProfile.email },
            external_reference: `order:${commercialOrderId}`,
            back_urls: {
              success: `${returnUrl}&status=success`,
              failure: `${returnUrl}&status=failure`,
              pending: `${returnUrl}&status=pending`,
            },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/commerce/webhook`,
          }),
        });
        const providerData = await providerResponse.json().catch(() => ({}));
        if (providerResponse.ok && pickCheckoutUrl(providerData, mpConfig.sandbox)) {
          checkoutUrl = pickCheckoutUrl(providerData, mpConfig.sandbox);
          preferenceId = String(providerData.id);
        } else {
          console.error('[Store Addon MP Preference]', providerResponse.status, providerData?.message || '');
        }
      } catch (err) {
        console.error('[Store Addon MP Preference Error]', err.message || err);
      }

      if (!checkoutUrl) {
        await client.query(`UPDATE public.commercial_orders SET status = 'failed', updated_at = NOW() WHERE id = $1`, [commercialOrderId]);
        await client.query(`UPDATE public.invoices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`, [commercialOrderId]);
        await client.query(
          `UPDATE public.client_addons SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [clientAddonId],
        );
        return json(res, 502, { error: 'Não foi possível iniciar o pagamento agora. Tente novamente em instantes.', orderId: commercialOrderId });
      }

      await client.query(
        `UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1`,
        [commercialOrderId, preferenceId, checkoutUrl],
      );
      return json(res, 201, { activated: false, checkoutUrl, orderId: commercialOrderId, addonCode: addon.code });
    }

    // ===== Loja V2: site do cliente =====
    if (url.pathname === '/api/store/my-site' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver seu site.' });
      const resolved = await resolveClientSite(client, sessionProfile.id).catch(() => null);
      if (!resolved) {
        return json(res, 200, {
          site: {
            segmentSlug: null, templateSlug: null, template: null, businessName: null,
            content: {}, status: 'sem_site', demoUrl: null, expiresAt: null,
          },
        });
      }
      return json(res, 200, { site: await serializeClientSite(client, resolved, { userId: sessionProfile.id }) });
    }

    if (url.pathname === '/api/store/my-site' && req.method === 'PUT') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para editar seu site.' });
      const body = await readJson(req);
      const resolved = await resolveClientSite(client, sessionProfile.id).catch(() => null);
      if (!resolved) return json(res, 404, { error: 'Você ainda não tem uma demonstração ou site para editar.', code: 'NO_SITE' });
      const { preview, siteInstance } = resolved;
      const currentSegment = siteInstance?.segment_slug || preview.segment_slug;
      const requestedSegment = body.content?.segmentSlug ? String(body.content.segmentSlug).trim().toLowerCase() : null;
      const effectiveSegment = requestedSegment || currentSegment;
      const templateSlug = body.templateSlug ? String(body.templateSlug).trim().toLowerCase() : null;
      let template = null;
      if (templateSlug) {
        const templateResult = await client.query('SELECT * FROM public.site_templates WHERE slug = $1', [templateSlug]);
        template = templateResult.rows[0] || null;
        const templateError = validateTemplateForSegment(template, effectiveSegment);
        if (templateError) return json(res, 400, { error: templateError });
      } else if (requestedSegment && requestedSegment !== currentSegment) {
        return json(res, 400, { error: 'Para trocar de segmento, escolha um modelo do novo segmento junto.' });
      }
      let normalizedContent = null;
      if (body.content !== undefined) {
        const contentCheck = validateSiteContent(body.content);
        if (!contentCheck.ok) return json(res, 400, { error: contentCheck.errors[0], errors: contentCheck.errors });
        normalizedContent = contentCheck.content;
      }
      const businessName = body.businessName === undefined ? null : String(body.businessName || '').trim().slice(0, 100);
      if (businessName !== null && businessName.length < 2) return json(res, 400, { error: 'Informe o nome do negócio (mínimo de 2 caracteres).' });

      const canonicalContent = siteInstance?.content || preview.content || {};
      const mergedContent = normalizedContent ? mergeSiteContent(canonicalContent, normalizedContent) : canonicalContent;
      const nextTheme = { ...(preview.theme || {}) };
      if (template) {
        nextTheme.primaryColor = normalizedContent?.primaryColorOverride || template.palette?.primary || nextTheme.primaryColor;
        nextTheme.templateSlug = template.slug;
      } else if (normalizedContent?.primaryColorOverride) {
        nextTheme.primaryColor = normalizedContent.primaryColorOverride;
      }

      await client.query('BEGIN');
      try {
        // Backup da versão anterior (restaurar reflete no público).
        await client.query(
          `INSERT INTO public.site_content_snapshots (user_id, source_type, source_id, content, reason, template_slug, segment_slug)
           VALUES ($1,$2,$3,$4,'antes_de_salvar',$5,$6)`,
          [sessionProfile.id, siteInstance ? 'site_instance' : 'preview', String(siteInstance?.id || preview.id || ''),
            JSON.stringify(canonicalContent), siteInstance?.template_slug || preview.template_slug || null, currentSegment],
        ).catch(() => {});
        // Fonte única: site_content + espelhos (preview e site_instances).
        await client.query(
          `UPDATE public.acquisition_preview_projects
           SET segment_slug = $2, template_slug = COALESCE($3, template_slug), business_name = COALESCE($4, business_name),
               theme = $5, content = $6, revision = revision + 1, updated_at = NOW()
           WHERE id = $1`,
          [preview.id, effectiveSegment, template ? template.slug : null, businessName,
            JSON.stringify(nextTheme), JSON.stringify(mergedContent)],
        );
        if (siteInstance) {
          await client.query(
            `INSERT INTO public.site_content(site_id,content,updated_by) VALUES($1,$2,$3)
             ON CONFLICT(site_id) DO UPDATE SET content=EXCLUDED.content,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
            [siteInstance.id, JSON.stringify(mergedContent), sessionProfile.id],
          );
          await client.query(
            `UPDATE public.site_instances
             SET segment_slug = $2, template_slug = COALESCE($3, template_slug), content = $4, theme = $5,
                 business_name = COALESCE($6, business_name),
                 content_revision = COALESCE(content_revision, 0) + 1, updated_at = NOW()
             WHERE id = $1`,
            [siteInstance.id, effectiveSegment, template ? template.slug : null,
              JSON.stringify(mergedContent), JSON.stringify(nextTheme), businessName],
          );
          // Trocar modelo/segmento não religa módulo não contratado.
          await recomputeSiteModules(client, siteInstance.id);
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
      const refreshed = await resolveClientSite(client, sessionProfile.id);
      return json(res, 200, { site: await serializeClientSite(client, refreshed, { userId: sessionProfile.id }) });
    }

    // ===== Loja V2: eventos e relatórios =====
    if (url.pathname === '/api/store/site-events' && req.method === 'POST') {
      const body = await readJson(req);
      const siteKey = String(body.siteKey || '').trim().slice(0, 80);
      const eventType = String(body.eventType || '').trim();
      if (!STORE_EVENT_TYPES.includes(eventType)) return json(res, 400, { error: 'Tipo de evento inválido.' });
      if (!siteKey) return json(res, 400, { error: 'Informe a chave do site.' });
      if (!storeEventLimiter.allow(`site-event:${requestIp(req)}:${siteKey}`, 120)) {
        return json(res, 429, { error: 'Muitas tentativas. Aguarde um minuto e tente novamente.', code: 'RATE_LIMITED' });
      }
      let ownerUserId = null;
      const previewResult = await client.query(
        'SELECT owner_user_id FROM public.acquisition_preview_projects WHERE share_key = $1 LIMIT 1',
        [siteKey],
      ).catch(() => ({ rows: [] }));
      ownerUserId = previewResult.rows[0]?.owner_user_id || null;
      if (!ownerUserId && UUID_PATTERN.test(siteKey)) {
        const siteResult = await client.query(
          `SELECT COALESCE(p.owner_user_id, o.owner_user_id) AS owner_user_id
           FROM public.site_instances si
           LEFT JOIN public.acquisition_preview_projects p ON p.id = si.acquisition_preview_id
           LEFT JOIN public.organizations o ON o.id = si.organization_id
           WHERE si.id = $1 LIMIT 1`,
          [siteKey],
        ).catch(() => ({ rows: [] }));
        ownerUserId = siteResult.rows[0]?.owner_user_id || null;
      }
      if (!ownerUserId) {
        const byKey = await client.query(
          `SELECT COALESCE(p.owner_user_id, o.owner_user_id) AS owner_user_id
           FROM public.site_instances si
           LEFT JOIN public.acquisition_preview_projects p ON p.id = si.acquisition_preview_id
           LEFT JOIN public.organizations o ON o.id = si.organization_id
           LEFT JOIN public.client_domains d ON d.site_id = si.id
           WHERE si.public_key::text = $1 OR d.subdomain = $1 OR d.custom_domain = $1 LIMIT 1`,
          [siteKey],
        ).catch(() => ({ rows: [] }));
        ownerUserId = byKey.rows[0]?.owner_user_id || null;
      }
      if (!ownerUserId) return json(res, 404, { error: 'Site não encontrado.' });
      const metadata = body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata) ? body.metadata : {};
      await client.query(
        'INSERT INTO public.site_events (site_key, user_id, event_type, metadata) VALUES ($1,$2,$3,$4)',
        [siteKey, ownerUserId, eventType, JSON.stringify(metadata)],
      );
      return json(res, 201, { recorded: true });
    }

    if (url.pathname === '/api/store/my-reports' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver seus relatórios.' });
      const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 30));
      const totalsResult = await client.query(
        `SELECT event_type, COUNT(*)::int AS total FROM public.site_events
         WHERE user_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval
         GROUP BY event_type`,
        [sessionProfile.id, days],
      );
      const totalsByType = Object.fromEntries(totalsResult.rows.map((row) => [row.event_type, Number(row.total)]));
      const seriesResult = await client.query(
        `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS date,
                COUNT(*) FILTER (WHERE event_type = 'visita')::int AS visitas,
                COUNT(*) FILTER (WHERE event_type = 'agendamento')::int AS agendamentos,
                COUNT(*) FILTER (WHERE event_type = 'pedido')::int AS pedidos,
                COUNT(*) FILTER (WHERE event_type = 'contato')::int AS contatos
         FROM public.site_events
         WHERE user_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval
         GROUP BY created_at::date`,
        [sessionProfile.id, days],
      );
      const ordersResult = await client.query(
        `SELECT COUNT(*)::int AS total,
                COALESCE(SUM(CASE WHEN payment_status = 'pago'
                  THEN CASE WHEN quote IS NOT NULL THEN (quote->>'saleCents')::int ELSE sale_price_cents * quantity END
                  ELSE 0 END), 0)::int AS paid_cents
         FROM public.supplier_orders
         WHERE user_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval`,
        [sessionProfile.id, days],
      );
      // Totais reais: maior entre eventos e registros (contatos/agendamentos/
      // pedidos da loja) — histórico anterior aos eventos não fica zerado.
      const realTotals = await client.query(
        `SELECT
           (SELECT COUNT(*)::int FROM public.site_conversations c
             JOIN public.site_instances si ON si.id=c.site_id
             JOIN public.organizations o ON o.id=si.organization_id
             WHERE o.owner_user_id=$1 AND c.created_at >= NOW() - ($2 || ' days')::interval) AS contatos,
           (SELECT COUNT(*)::int FROM public.site_appointments a
             JOIN public.site_instances si ON si.id=a.site_id
             JOIN public.organizations o ON o.id=si.organization_id
             WHERE o.owner_user_id=$1 AND a.created_at >= NOW() - ($2 || ' days')::interval) AS agendamentos,
           (SELECT COUNT(*)::int FROM public.virtual_store_orders vo
             JOIN public.virtual_stores vs ON vs.id=vo.store_id
             WHERE vs.owner_user_id=$1 AND vo.created_at >= NOW() - ($2 || ' days')::interval) AS pedidos`,
        [sessionProfile.id, days],
      ).catch(() => ({ rows: [{ contatos: 0, agendamentos: 0, pedidos: 0 }] }));
      const real = realTotals.rows[0] || {};
      let recentContacts = [];
      let contactsNote = null;
      try {
        const contactsResult = await client.query(
          `SELECT ct.id, ct.name, ct.email, ct.phone, c.subject, c.channel, c.updated_at AS last_at
           FROM public.site_conversations c
           JOIN public.site_contacts ct ON ct.id = c.contact_id
           JOIN public.site_instances si ON si.id = c.site_id
           JOIN public.organizations o ON o.id = si.organization_id
           WHERE o.owner_user_id = $1
           ORDER BY c.updated_at DESC LIMIT 10`,
          [sessionProfile.id],
        );
        recentContacts = contactsResult.rows.map((row) => ({
          id: row.id,
          name: row.name || '',
          email: row.email || null,
          phone: row.phone || null,
          subject: row.subject || null,
          channel: row.channel || null,
          lastAt: row.last_at || null,
        }));
      } catch (err) {
        contactsNote = 'Contatos do site indisponíveis nesta instalação.';
      }
      return json(res, 200, {
        periodDays: days,
        totals: {
          visitas: totalsByType.visita || 0,
          agendamentos: Math.max(totalsByType.agendamento || 0, Number(real.agendamentos || 0)),
          pedidos: Math.max(totalsByType.pedido || 0, Number(real.pedidos || 0)),
          contatos: Math.max(totalsByType.contato || 0, Number(real.contatos || 0)),
          whatsappClicks: totalsByType.whatsapp_click || 0,
        },
        series: aggregateReportSeries(seriesResult.rows, days),
        recentContacts,
        ...(contactsNote ? { contactsNote } : {}),
        orders: {
          total: Number(ordersResult.rows[0]?.total || 0),
          paidCents: Number(ordersResult.rows[0]?.paid_cents || 0),
        },
      });
    }

    if (url.pathname === '/api/admin/store/products' && req.method === 'GET') {
      const result = await client.query(
        'SELECT * FROM public.partner_products ORDER BY sort_order, name',
      );
      const groupsByProduct = await loadStoreOptionGroups(client, result.rows.map((row) => row.id));
      return json(res, 200, {
        products: result.rows.map((row) => ({
          ...serializeStoreProduct(row, { includeCost: true }),
          optionGroups: serializeOptionGroups(groupsByProduct.get(row.id) || [], Number(row.margin_percent ?? 40), { includeCost: true }),
        })),
      });
    }

    if (url.pathname === '/api/admin/store/products' && req.method === 'POST') {
      const body = await readJson(req);
      const fields = {
        slug: String(body.slug || '').trim().toLowerCase(),
        name: String(body.name || '').trim(),
        category: String(body.category || '').trim(),
        description: String(body.description || '').trim(),
        salePriceCents: Number(body.salePriceCents),
        costCents: body.costCents === undefined ? 0 : Number(body.costCents),
        supplier: String(body.supplier || '').trim(),
        photoUrl: String(body.photoUrl || '').trim(),
        deliveryDays: body.deliveryDays === undefined ? 0 : Number(body.deliveryDays),
        kind: String(body.kind || 'produto').trim(),
        recurring: body.recurring === true,
        badge: String(body.badge || '').trim() || null,
        active: body.active !== false,
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
        pricingMode: String(body.pricingMode || 'fixed').trim(),
        marginPercent: body.marginPercent === undefined ? 40 : Number(body.marginPercent),
        minMarginPercent: body.minMarginPercent === undefined ? 25 : Number(body.minMarginPercent),
        baseQuantity: body.baseQuantity === undefined ? 1 : Number(body.baseQuantity),
        productionDays: body.productionDays === undefined ? 0 : Number(body.productionDays),
        costPending: body.costPending === true,
        supplierFeePercent: body.supplierFeePercent === undefined ? 0 : Number(body.supplierFeePercent),
        supplierFeeFixedCents: body.supplierFeeFixedCents === undefined ? 0 : Number(body.supplierFeeFixedCents),
        saleRounding: String(body.saleRounding || 'none').trim(),
        costMatrix: body.costMatrix === undefined ? null : body.costMatrix,
        matrixGroupKey: body.matrixGroupKey ? String(body.matrixGroupKey).trim() : null,
        source: body.source ? String(body.source).trim() : null,
        costUsdCents: body.costUsdCents === undefined ? 0 : Number(body.costUsdCents),
        usdBrlRate: body.usdBrlRate === undefined ? 6.05 : Number(body.usdBrlRate),
        installFeeCents: body.installFeeCents === undefined ? 19900 : Number(body.installFeeCents),
        installFeePercent: body.installFeePercent === undefined ? 0 : Number(body.installFeePercent),
        segment: body.segment ? String(body.segment).trim().slice(0, 60) : null,
        sourceProductRef: body.sourceProductRef ? String(body.sourceProductRef).trim().slice(0, 60) : null,
        sourceUrl: body.sourceUrl ? String(body.sourceUrl).trim().slice(0, 500) : null,
        sourceImageUrl: body.sourceImageUrl ? String(body.sourceImageUrl).trim().slice(0, 500) : null,
        fxMarketRate: body.fxMarketRate === undefined ? 5.68 : Number(body.fxMarketRate),
        mpFeePercent: body.mpFeePercent === undefined ? 4.99 : Number(body.mpFeePercent),
        taxReservePercent: body.taxReservePercent === undefined ? 0 : Number(body.taxReservePercent),
      };
      if (fields.source) {
        if (!['templatemonster', 'codecanyon', 'themeforest'].includes(fields.source)) {
          return json(res, 400, { error: 'Fonte inválida (templatemonster, codecanyon ou themeforest).' });
        }
        const license = computeLicenseSaleCents(fields);
        fields.costCents = license.costBrlCents;
        fields.salePriceCents = license.saleCents;
      }
      const validationError = validateStoreProductFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const existing = await client.query('SELECT id FROM public.partner_products WHERE slug = $1', [fields.slug]);
      if (existing.rows[0]) return json(res, 409, { error: 'Já existe um produto com este slug.' });
      try {
        const result = await client.query(
          `INSERT INTO public.partner_products
            (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url, delivery_days, kind, recurring, badge, active, sort_order, pricing_mode, margin_percent, min_margin_percent, base_quantity, source, cost_usd_cents, usd_brl_rate, install_fee_cents, install_fee_percent, production_days, cost_pending, sale_rounding, cost_matrix, matrix_group_key, supplier_fee_percent, supplier_fee_fixed_cents, segment, source_product_ref, source_url, source_image_url, fx_market_rate, fx_updated_at, mp_fee_percent, tax_reserve_percent)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,NOW(),$36,$37)
           RETURNING *`,
          [fields.slug, fields.name, fields.category, fields.description, fields.salePriceCents, fields.costCents,
            fields.supplier, fields.photoUrl, fields.deliveryDays, fields.kind, fields.recurring,
            fields.badge, fields.active, fields.sortOrder, fields.pricingMode, fields.marginPercent,
            fields.minMarginPercent, fields.baseQuantity, fields.source, fields.costUsdCents, fields.usdBrlRate, fields.installFeeCents, fields.installFeePercent,
            fields.productionDays, fields.costPending, fields.saleRounding,
            fields.costMatrix === null ? null : JSON.stringify(fields.costMatrix), fields.matrixGroupKey,
            fields.supplierFeePercent, fields.supplierFeeFixedCents, fields.segment, fields.sourceProductRef,
            fields.sourceUrl, fields.sourceImageUrl, fields.fxMarketRate, fields.mpFeePercent, fields.taxReservePercent],
        );
        return json(res, 201, { product: serializeStoreProduct(result.rows[0], { includeCost: true }) });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe um produto com este slug.' });
        throw err;
      }
    }

    const adminStoreProductMatch = url.pathname.match(/^\/api\/admin\/store\/products\/([^/]+)$/);
    if (adminStoreProductMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const productId = adminStoreProductMatch[1];
      if (!UUID_PATTERN.test(productId)) return json(res, 404, { error: 'Produto não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.partner_products WHERE id = $1', [productId]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Produto não encontrado.' });
      const fields = {
        slug: body.slug === undefined ? current.slug : String(body.slug || '').trim().toLowerCase(),
        name: body.name === undefined ? current.name : String(body.name || '').trim(),
        category: body.category === undefined ? current.category : String(body.category || '').trim(),
        description: body.description === undefined ? current.description : String(body.description || '').trim(),
        salePriceCents: body.salePriceCents === undefined ? Number(current.sale_price_cents) : Number(body.salePriceCents),
        costCents: body.costCents === undefined ? Number(current.cost_cents) : Number(body.costCents),
        supplier: body.supplier === undefined ? current.supplier : String(body.supplier || '').trim(),
        photoUrl: body.photoUrl === undefined ? current.photo_url : String(body.photoUrl || '').trim(),
        deliveryDays: body.deliveryDays === undefined ? Number(current.delivery_days) : Number(body.deliveryDays),
        kind: body.kind === undefined ? current.kind : String(body.kind || '').trim(),
        recurring: body.recurring === undefined ? Boolean(current.recurring) : body.recurring === true,
        badge: body.badge === undefined ? current.badge : (String(body.badge || '').trim() || null),
        active: body.active === undefined ? Boolean(current.active) : body.active === true,
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder),
        pricingMode: body.pricingMode === undefined ? (current.pricing_mode || 'fixed') : String(body.pricingMode || '').trim(),
        marginPercent: body.marginPercent === undefined ? Number(current.margin_percent ?? 40) : Number(body.marginPercent),
        minMarginPercent: body.minMarginPercent === undefined ? Number(current.min_margin_percent ?? 25) : Number(body.minMarginPercent),
        baseQuantity: body.baseQuantity === undefined ? Number(current.base_quantity || 1) : Number(body.baseQuantity),
        productionDays: body.productionDays === undefined ? Number(current.production_days || 0) : Number(body.productionDays),
        costPending: body.costPending === undefined ? Boolean(current.cost_pending) : body.costPending === true,
        supplierFeePercent: body.supplierFeePercent === undefined ? Number(current.supplier_fee_percent || 0) : Number(body.supplierFeePercent),
        supplierFeeFixedCents: body.supplierFeeFixedCents === undefined ? Number(current.supplier_fee_fixed_cents || 0) : Number(body.supplierFeeFixedCents),
        saleRounding: body.saleRounding === undefined ? (current.sale_rounding || 'none') : String(body.saleRounding || '').trim(),
        costMatrix: body.costMatrix === undefined ? (current.cost_matrix || null) : body.costMatrix,
        matrixGroupKey: body.matrixGroupKey === undefined ? (current.matrix_group_key || null) : (body.matrixGroupKey ? String(body.matrixGroupKey).trim() : null),
        source: body.source === undefined ? (current.source || null) : (body.source ? String(body.source).trim() : null),
        costUsdCents: body.costUsdCents === undefined ? Number(current.cost_usd_cents || 0) : Number(body.costUsdCents),
        usdBrlRate: body.usdBrlRate === undefined ? Number(current.usd_brl_rate || 6.05) : Number(body.usdBrlRate),
        installFeeCents: body.installFeeCents === undefined ? Number(current.install_fee_cents ?? 19900) : Number(body.installFeeCents),
        installFeePercent: body.installFeePercent === undefined ? Number(current.install_fee_percent ?? 0) : Number(body.installFeePercent),
        segment: body.segment === undefined ? (current.segment || null) : (body.segment ? String(body.segment).trim().slice(0, 60) : null),
        sourceProductRef: body.sourceProductRef === undefined ? (current.source_product_ref || null) : (body.sourceProductRef ? String(body.sourceProductRef).trim().slice(0, 60) : null),
        sourceUrl: body.sourceUrl === undefined ? (current.source_url || null) : (body.sourceUrl ? String(body.sourceUrl).trim().slice(0, 500) : null),
        sourceImageUrl: body.sourceImageUrl === undefined ? (current.source_image_url || null) : (body.sourceImageUrl ? String(body.sourceImageUrl).trim().slice(0, 500) : null),
        fxMarketRate: body.fxMarketRate === undefined ? Number(current.fx_market_rate || 5.68) : Number(body.fxMarketRate),
        mpFeePercent: body.mpFeePercent === undefined ? Number(current.mp_fee_percent ?? 4.99) : Number(body.mpFeePercent),
        taxReservePercent: body.taxReservePercent === undefined ? Number(current.tax_reserve_percent ?? 0) : Number(body.taxReservePercent),
      };
      if (fields.source) {
        if (!['templatemonster', 'codecanyon', 'themeforest'].includes(fields.source)) {
          return json(res, 400, { error: 'Fonte inválida (templatemonster, codecanyon ou themeforest).' });
        }
        const license = computeLicenseSaleCents(fields);
        fields.costCents = license.costBrlCents;
        fields.salePriceCents = license.saleCents;
      }
      const validationError = validateStoreProductFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      if (fields.slug !== current.slug) {
        const existing = await client.query('SELECT id FROM public.partner_products WHERE slug = $1 AND id <> $2', [fields.slug, productId]);
        if (existing.rows[0]) return json(res, 409, { error: 'Já existe um produto com este slug.' });
      }
      try {
        const result = await client.query(
          `UPDATE public.partner_products
           SET slug = $2, name = $3, category = $4, description = $5, sale_price_cents = $6, cost_cents = $7,
               supplier = $8, photo_url = $9, delivery_days = $10, kind = $11, recurring = $12, badge = $13,
               active = $14, sort_order = $15, pricing_mode = $16, margin_percent = $17,
               min_margin_percent = $18, base_quantity = $19, source = $20, cost_usd_cents = $21,
               usd_brl_rate = $22, install_fee_cents = $23, install_fee_percent = $24,
               production_days = $25, cost_pending = $26, sale_rounding = $27, cost_matrix = $28,
               matrix_group_key = $29, supplier_fee_percent = $30, supplier_fee_fixed_cents = $31,
               segment = $32, source_product_ref = $33, source_url = $34, source_image_url = $35,
               fx_market_rate = $36, mp_fee_percent = $37, tax_reserve_percent = $38,
               fx_updated_at = CASE WHEN $20::text IS NOT NULL THEN NOW() ELSE fx_updated_at END,
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [productId, fields.slug, fields.name, fields.category, fields.description, fields.salePriceCents,
            fields.costCents, fields.supplier, fields.photoUrl, fields.deliveryDays, fields.kind,
            fields.recurring, fields.badge, fields.active, fields.sortOrder, fields.pricingMode,
            fields.marginPercent, fields.minMarginPercent, fields.baseQuantity, fields.source,
            fields.costUsdCents, fields.usdBrlRate, fields.installFeeCents, fields.installFeePercent,
            fields.productionDays, fields.costPending, fields.saleRounding,
            fields.costMatrix === null || fields.costMatrix === undefined ? null : JSON.stringify(fields.costMatrix),
            fields.matrixGroupKey, fields.supplierFeePercent, fields.supplierFeeFixedCents,
            fields.segment, fields.sourceProductRef, fields.sourceUrl, fields.sourceImageUrl,
            fields.fxMarketRate, fields.mpFeePercent, fields.taxReservePercent],
        );
        return json(res, 200, { product: serializeStoreProduct(result.rows[0], { includeCost: true }) });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe um produto com este slug.' });
        throw err;
      }
    }

    if (url.pathname === '/api/admin/store/supplier-orders' && req.method === 'GET') {
      const status = String(url.searchParams.get('status') || '').trim();
      if (status && !STORE_SUPPLIER_STATUSES.includes(status)) {
        return json(res, 400, { error: 'Status de pedido inválido.' });
      }
      const premiumOnly = ['1', 'true'].includes(String(url.searchParams.get('premium') || '').toLowerCase());
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 500));
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const conditions = [];
      const params = [];
      if (status) { params.push(status); conditions.push(`so.status = $${params.length}`); }
      if (premiumOnly) conditions.push('pp.source IS NOT NULL');
      params.push(limit, offset);
      const result = await client.query(
        `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days, pp.supplier,
                pp.source AS product_source, pp.source_url AS product_source_url, s.orders_area_url,
                p.name AS customer_profile_name, p.email AS customer_email, co.checkout_url
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.suppliers s ON s.source = pp.source
         JOIN public.profiles p ON p.id = so.user_id
         LEFT JOIN public.commercial_orders co ON co.id = so.commercial_order_id
         ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY so.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      return json(res, 200, { orders: result.rows.map((row) => serializeSupplierOrder(row, { admin: true })) });
    }

    const adminSupplierOrderMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)$/);
    if (adminSupplierOrderMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const orderId = adminSupplierOrderMatch[1];
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const body = await readJson(req);
      // G3: cancelar pedido pago dispara o estorno no MP antes da transação
      // (sem segurar lock durante a chamada externa); o resultado é aplicado
      // junto com o cancelamento, visível como estornado/pendente_manual.
      let cancelRefund = null;
      if (String(body.status || '').trim() === 'cancelado') {
        const peekResult = await client.query(
          'SELECT * FROM public.supplier_orders WHERE id = $1',
          [orderId],
        ).catch(() => ({ rows: [] }));
        const peek = peekResult.rows[0];
        if (peek && peek.status !== 'cancelado' && peek.status !== 'entregue' && peek.payment_status === 'pago') {
          cancelRefund = await attemptSupplierOrderRefund(client, peek);
        }
      }
      await client.query('BEGIN');
      try {
        const currentResult = await client.query(
          `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days, pp.supplier,
                  pp.source AS product_source, pp.source_url AS product_source_url, s.orders_area_url,
                  p.name AS customer_profile_name, p.email AS customer_email
           FROM public.supplier_orders so
           JOIN public.partner_products pp ON pp.id = so.partner_product_id
           LEFT JOIN public.suppliers s ON s.source = pp.source
           JOIN public.profiles p ON p.id = so.user_id
           WHERE so.id = $1 FOR UPDATE OF so`,
          [orderId],
        );
        const current = currentResult.rows[0];
        if (!current) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Pedido não encontrado.' });
        }
        const nextStatus = body.status === undefined ? current.status : String(body.status || '').trim();
        if (!STORE_SUPPLIER_STATUSES.includes(nextStatus)) {
          await client.query('ROLLBACK');
          return json(res, 400, { error: 'Status de pedido inválido.' });
        }
        const statusChanged = nextStatus !== current.status;
        if (statusChanged && !validateSupplierTransition(current.status, nextStatus)) {
          await client.query('ROLLBACK');
          const message = current.status === 'aguardando_pagamento' && nextStatus === 'recebido'
            ? 'O status "recebido" só é aplicado após a confirmação do pagamento.'
            : `Transição de status inválida: de "${current.status}" para "${nextStatus}".`;
          return json(res, 409, { error: message });
        }
        const trackingCode = body.trackingCode === undefined ? current.tracking_code : (String(body.trackingCode || '').trim().slice(0, 200) || null);
        const supplierReference = body.supplierReference === undefined ? current.supplier_reference : (String(body.supplierReference || '').trim().slice(0, 200) || null);
        const notes = body.notes === undefined ? current.notes : (String(body.notes || '').trim().slice(0, 2000) || null);
        const urlValidation = validateSupplierOrderUrl(body.supplierOrderUrl);
        if (!urlValidation.ok) {
          await client.query('ROLLBACK');
          return json(res, 400, { error: urlValidation.error });
        }
        const supplierOrderUrl = urlValidation.url === undefined ? current.supplier_order_url : urlValidation.url;
        const history = Array.isArray(current.status_history) ? current.status_history : [];
        const nextHistory = statusChanged ? [...history, { status: nextStatus, at: new Date().toISOString(), by: 'admin' }] : history;
        const cancelling = statusChanged && nextStatus === 'cancelado';
        const result = await client.query(
          `UPDATE public.supplier_orders
           SET status = $2, tracking_code = $3, supplier_reference = $4, notes = $5, status_history = $6,
               supplier_order_url = $7,
               cancelled_at = CASE WHEN $8 THEN COALESCE(cancelled_at, NOW()) ELSE cancelled_at END,
               cancel_reason = CASE WHEN $8 THEN COALESCE(cancel_reason, 'admin') ELSE cancel_reason END,
               payment_status = CASE WHEN $8 AND payment_status = 'aguardando' THEN 'falhou' ELSE payment_status END,
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [orderId, nextStatus, trackingCode, supplierReference, notes, JSON.stringify(nextHistory), supplierOrderUrl, cancelling],
        );
        let finalRow = result.rows[0];
        if (cancelling && cancelRefund && cancelRefund.refundStatus !== 'sem_pagamento') {
          finalRow = await applySupplierOrderRefund(client, {
            supplierOrder: { ...current, ...finalRow },
            refundStatus: cancelRefund.refundStatus,
            refundProviderId: cancelRefund.refundProviderId,
            reason: 'admin_cancelamento',
          });
        } else if (cancelling && current.payment_status !== 'pago') {
          await tryQueryTx(client,
            `UPDATE public.commercial_orders SET status = 'cancelled', updated_at = NOW()
             WHERE id = $1 AND status NOT IN ('paid', 'active', 'refunded')`,
            [current.commercial_order_id],
          );
          await tryQueryTx(client,
            `UPDATE public.invoices SET status = 'cancelled', updated_at = NOW()
             WHERE order_id = $1 AND status <> 'paid'`,
            [current.commercial_order_id],
          );
        }
        await client.query('COMMIT');
        return json(res, 200, {
          order: serializeSupplierOrder({ ...current, ...finalRow }, { admin: true }),
          ...(cancelRefund ? { refundStatus: cancelRefund.refundStatus } : {}),
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    // ===== Serviços próprios estilo Fiverr (Admin) =====
    if (url.pathname === '/api/admin/store/own-services' && req.method === 'GET') {
      const result = await client.query('SELECT * FROM public.own_services ORDER BY sort_order, name');
      const metricsResult = await client.query(
        `SELECT status, COUNT(*)::int AS total, COALESCE(SUM(total_cents),0)::int AS revenue_cents
         FROM public.own_service_orders GROUP BY status`,
      ).catch(() => ({ rows: [] }));
      const subsResult = await client.query(
        `SELECT status, COUNT(*)::int AS total, COALESCE(SUM(monthly_cents),0)::int AS monthly_cents
         FROM public.own_service_subscriptions GROUP BY status`,
      ).catch(() => ({ rows: [] }));
      const paidRevenueResult = await client.query(
        `SELECT COALESCE(SUM(total_cents),0)::int AS revenue_cents, COUNT(*)::int AS total
         FROM public.own_service_orders
         WHERE payment_status = 'pago' AND status <> 'cancelado'`,
      ).catch(() => ({ rows: [] }));
      const cyclesResult = await client.query(
        `SELECT status, COUNT(*)::int AS total FROM public.own_service_cycles GROUP BY status`,
      ).catch(() => ({ rows: [] }));
      const overdueResult = await client.query(
        `SELECT COUNT(*)::int AS total FROM public.own_service_orders
         WHERE promised_delivery_at IS NOT NULL AND promised_delivery_at < NOW()
           AND status IN ('briefing_recebido', 'em_producao', 'ajuste_solicitado')`,
      ).catch(() => ({ rows: [] }));
      const ratingResult = await client.query(
        `SELECT own_service_id, AVG(rating)::float AS avg_rating, COUNT(rating)::int AS ratings
         FROM (
           SELECT own_service_id, rating FROM public.own_service_orders WHERE rating IS NOT NULL
           UNION ALL
           SELECT o.own_service_id, c.rating FROM public.own_service_cycles c
           JOIN public.own_service_orders o ON o.id = c.order_id WHERE c.rating IS NOT NULL
         ) ratings GROUP BY own_service_id`,
      ).catch(() => ({ rows: [] }));
      const ratingByService = new Map(ratingResult.rows.map((row) => [row.own_service_id, row]));
      return json(res, 200, {
        services: result.rows.map((row) => ({
          ...serializeOwnService(row, { includeCost: true }),
          avgRating: ratingByService.get(row.id)?.avg_rating ?? null,
          ratings: Number(ratingByService.get(row.id)?.ratings || 0),
        })),
        metrics: {
          ordersByStatus: Object.fromEntries(metricsResult.rows.map((row) => [row.status, { total: Number(row.total), revenueCents: Number(row.revenue_cents) }])),
          subscriptionsByStatus: Object.fromEntries(subsResult.rows.map((row) => [row.status, Number(row.total)])),
          paidRevenueCents: Number(paidRevenueResult.rows[0]?.revenue_cents || 0),
          paidOrders: Number(paidRevenueResult.rows[0]?.total || 0),
          mrrCents: Number(subsResult.rows.find((row) => row.status === 'ativa')?.monthly_cents || 0),
          cyclesByStatus: Object.fromEntries(cyclesResult.rows.map((row) => [row.status, Number(row.total)])),
          overdueOrders: Number(overdueResult.rows[0]?.total || 0),
        },
      });
    }

    if (url.pathname === '/api/admin/store/own-services' && req.method === 'POST') {
      const body = await readJson(req);
      const fields = {
        slug: String(body.slug || '').trim().toLowerCase(),
        name: String(body.name || '').trim().slice(0, 200),
        category: String(body.category || '').trim(),
        shortDescription: String(body.shortDescription || '').trim().slice(0, 300),
        description: String(body.description || '').trim().slice(0, 4000),
        photoUrl: String(body.photoUrl || '/loja/premium.jpg').trim().slice(0, 500),
        icon: String(body.icon || 'package').trim().slice(0, 40),
        badge: String(body.badge || '').trim().slice(0, 120) || null,
        billingType: String(body.billingType || 'one_time').trim(),
        priceCents: Number(body.priceCents),
        monthlyCents: body.monthlyCents === undefined ? 0 : Number(body.monthlyCents),
        oneTimePriceCents: body.oneTimePriceCents === undefined ? 0 : Number(body.oneTimePriceCents),
        timeCostCents: body.timeCostCents === undefined ? 0 : Number(body.timeCostCents),
        monthlyTimeCostCents: body.monthlyTimeCostCents === undefined ? 0 : Number(body.monthlyTimeCostCents),
        oneTimeTimeCostCents: body.oneTimeTimeCostCents === undefined ? 0 : Number(body.oneTimeTimeCostCents),
        oneTimeLabel: String(body.oneTimeLabel || '').trim().slice(0, 120) || null,
        minMarginPercent: body.minMarginPercent === undefined ? 25 : Number(body.minMarginPercent),
        mpFeePercent: body.mpFeePercent === undefined ? 4.99 : Number(body.mpFeePercent),
        deliveryDays: body.deliveryDays === undefined ? 5 : Number(body.deliveryDays),
        adjustmentsIncluded: body.adjustmentsIncluded === undefined ? 2 : Number(body.adjustmentsIncluded),
        previewKind: String(body.previewKind || 'generic').trim().slice(0, 60),
        benefits: Array.isArray(body.benefits) ? body.benefits.map((entry) => String(entry).slice(0, 300)).slice(0, 12) : [],
        monthlyIncludes: Array.isArray(body.monthlyIncludes) ? body.monthlyIncludes.map((entry) => String(entry).slice(0, 300)).slice(0, 12) : [],
        flowSteps: Array.isArray(body.flowSteps) ? body.flowSteps.map((entry) => String(entry).slice(0, 300)).slice(0, 10) : [],
        briefingSchema: Array.isArray(body.briefingSchema) ? body.briefingSchema : [],
        addonCode: String(body.addonCode || '').trim().slice(0, 80) || null,
        requiresSite: body.requiresSite === true,
        active: body.active !== false,
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
      };
      const validationError = validateOwnServiceFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const existing = await client.query('SELECT id FROM public.own_services WHERE slug = $1', [fields.slug]);
      if (existing.rows[0]) return json(res, 409, { error: 'Já existe um serviço com este slug.' });
      const inserted = await client.query(
        `INSERT INTO public.own_services
          (slug, name, category, short_description, description, photo_url, icon, badge, billing_type,
           price_cents, monthly_cents, one_time_price_cents, one_time_time_cost_cents, one_time_label,
           time_cost_cents, monthly_time_cost_cents, min_margin_percent, mp_fee_percent,
           delivery_days, adjustments_included, preview_kind, benefits, monthly_includes, flow_steps,
           briefing_schema, addon_code, active, sort_order, requires_site)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
         RETURNING *`,
        [fields.slug, fields.name, fields.category, fields.shortDescription, fields.description, fields.photoUrl, fields.icon, fields.badge, fields.billingType,
          fields.priceCents, fields.monthlyCents, fields.oneTimePriceCents, fields.oneTimeTimeCostCents, fields.oneTimeLabel,
          fields.timeCostCents, fields.monthlyTimeCostCents, fields.minMarginPercent, fields.mpFeePercent,
          fields.deliveryDays, fields.adjustmentsIncluded, fields.previewKind, JSON.stringify(fields.benefits), JSON.stringify(fields.monthlyIncludes), JSON.stringify(fields.flowSteps),
          JSON.stringify(fields.briefingSchema), fields.addonCode, fields.active, fields.sortOrder, fields.requiresSite],
      );
      return json(res, 201, { service: serializeOwnService(inserted.rows[0], { includeCost: true }) });
    }

    const adminOwnServiceMatch = url.pathname.match(/^\/api\/admin\/store\/own-services\/([^/]+)$/);
    if (adminOwnServiceMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const serviceId = adminOwnServiceMatch[1];
      if (!UUID_PATTERN.test(serviceId)) return json(res, 404, { error: 'Serviço não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.own_services WHERE id = $1', [serviceId]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Serviço não encontrado.' });
      const fields = {
        slug: body.slug === undefined ? current.slug : String(body.slug || '').trim().toLowerCase(),
        name: body.name === undefined ? current.name : String(body.name || '').trim().slice(0, 200),
        category: body.category === undefined ? current.category : String(body.category || '').trim(),
        shortDescription: body.shortDescription === undefined ? current.short_description : String(body.shortDescription || '').trim().slice(0, 300),
        description: body.description === undefined ? current.description : String(body.description || '').trim().slice(0, 4000),
        photoUrl: body.photoUrl === undefined ? current.photo_url : String(body.photoUrl || '').trim().slice(0, 500),
        icon: body.icon === undefined ? current.icon : String(body.icon || '').trim().slice(0, 40),
        badge: body.badge === undefined ? current.badge : (String(body.badge || '').trim().slice(0, 120) || null),
        billingType: body.billingType === undefined ? current.billing_type : String(body.billingType || '').trim(),
        priceCents: body.priceCents === undefined ? Number(current.price_cents) : Number(body.priceCents),
        monthlyCents: body.monthlyCents === undefined ? Number(current.monthly_cents) : Number(body.monthlyCents),
        oneTimePriceCents: body.oneTimePriceCents === undefined ? Number(current.one_time_price_cents || 0) : Number(body.oneTimePriceCents),
        timeCostCents: body.timeCostCents === undefined ? Number(current.time_cost_cents) : Number(body.timeCostCents),
        monthlyTimeCostCents: body.monthlyTimeCostCents === undefined ? Number(current.monthly_time_cost_cents) : Number(body.monthlyTimeCostCents),
        oneTimeTimeCostCents: body.oneTimeTimeCostCents === undefined ? Number(current.one_time_time_cost_cents || 0) : Number(body.oneTimeTimeCostCents),
        oneTimeLabel: body.oneTimeLabel === undefined ? current.one_time_label : (String(body.oneTimeLabel || '').trim().slice(0, 120) || null),
        minMarginPercent: body.minMarginPercent === undefined ? Number(current.min_margin_percent) : Number(body.minMarginPercent),
        mpFeePercent: body.mpFeePercent === undefined ? Number(current.mp_fee_percent) : Number(body.mpFeePercent),
        deliveryDays: body.deliveryDays === undefined ? Number(current.delivery_days) : Number(body.deliveryDays),
        adjustmentsIncluded: body.adjustmentsIncluded === undefined ? Number(current.adjustments_included) : Number(body.adjustmentsIncluded),
        previewKind: body.previewKind === undefined ? current.preview_kind : String(body.previewKind || '').trim().slice(0, 60),
        benefits: body.benefits === undefined ? current.benefits : (Array.isArray(body.benefits) ? body.benefits.map((entry) => String(entry).slice(0, 300)).slice(0, 12) : []),
        monthlyIncludes: body.monthlyIncludes === undefined ? current.monthly_includes : (Array.isArray(body.monthlyIncludes) ? body.monthlyIncludes.map((entry) => String(entry).slice(0, 300)).slice(0, 12) : []),
        flowSteps: body.flowSteps === undefined ? current.flow_steps : (Array.isArray(body.flowSteps) ? body.flowSteps.map((entry) => String(entry).slice(0, 300)).slice(0, 10) : []),
        briefingSchema: body.briefingSchema === undefined ? current.briefing_schema : (Array.isArray(body.briefingSchema) ? body.briefingSchema : []),
        addonCode: body.addonCode === undefined ? current.addon_code : (String(body.addonCode || '').trim().slice(0, 80) || null),
        requiresSite: body.requiresSite === undefined ? current.requires_site === true : body.requiresSite === true,
        active: body.active === undefined ? current.active : body.active === true,
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder),
      };
      const validationError = validateOwnServiceFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      if (fields.slug !== current.slug) {
        const existing = await client.query('SELECT id FROM public.own_services WHERE slug = $1 AND id <> $2', [fields.slug, serviceId]);
        if (existing.rows[0]) return json(res, 409, { error: 'Já existe um serviço com este slug.' });
      }
      const updated = await client.query(
        `UPDATE public.own_services SET
           slug=$2, name=$3, category=$4, short_description=$5, description=$6, photo_url=$7, icon=$8, badge=$9,
           billing_type=$10, price_cents=$11, monthly_cents=$12, one_time_price_cents=$13, one_time_time_cost_cents=$14,
           one_time_label=$15, time_cost_cents=$16, monthly_time_cost_cents=$17, min_margin_percent=$18, mp_fee_percent=$19,
           delivery_days=$20, adjustments_included=$21, preview_kind=$22, benefits=$23, monthly_includes=$24,
           flow_steps=$25, briefing_schema=$26, addon_code=$27, active=$28, sort_order=$29, requires_site=$30, updated_at=NOW()
         WHERE id=$1 RETURNING *`,
        [serviceId, fields.slug, fields.name, fields.category, fields.shortDescription, fields.description, fields.photoUrl, fields.icon, fields.badge,
          fields.billingType, fields.priceCents, fields.monthlyCents, fields.oneTimePriceCents, fields.oneTimeTimeCostCents,
          fields.oneTimeLabel, fields.timeCostCents, fields.monthlyTimeCostCents, fields.minMarginPercent, fields.mpFeePercent,
          fields.deliveryDays, fields.adjustmentsIncluded, fields.previewKind, JSON.stringify(fields.benefits), JSON.stringify(fields.monthlyIncludes),
          JSON.stringify(fields.flowSteps), JSON.stringify(fields.briefingSchema), fields.addonCode, fields.active, fields.sortOrder, fields.requiresSite],
      );
      return json(res, 200, { service: serializeOwnService(updated.rows[0], { includeCost: true }) });
    }

    if (url.pathname === '/api/admin/store/own-service-orders' && req.method === 'GET') {
      const status = String(url.searchParams.get('status') || '').trim();
      if (status && !OWN_SERVICE_STATUSES.includes(status)) return json(res, 400, { error: 'Status inválido.' });
      const cycleStatus = String(url.searchParams.get('cycleStatus') || '').trim();
      if (cycleStatus && !OWN_SERVICE_CYCLE_STATUSES.includes(cycleStatus)) return json(res, 400, { error: 'Status de ciclo inválido.' });
      const search = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100) || 100));
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0) || 0);
      const conditions = [];
      const params = [];
      if (status) { params.push(status); conditions.push(`o.status = $${params.length}`); }
      if (search) {
        params.push(`%${search}%`);
        conditions.push(`(o.public_code ILIKE $${params.length} OR o.service_name_snapshot ILIKE $${params.length} OR p.name ILIKE $${params.length} OR p.email ILIKE $${params.length})`);
      }
      if (cycleStatus) {
        params.push(cycleStatus);
        conditions.push(`EXISTS (SELECT 1 FROM public.own_service_cycles cyc WHERE cyc.order_id = o.id AND cyc.status = $${params.length})`);
      }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await client.query(
        `SELECT o.*, s.slug AS service_slug, s.category AS service_category, s.photo_url, s.adjustments_included, s.delivery_days,
                p.name AS customer_profile_name, p.email AS customer_email,
                co.checkout_url AS commercial_checkout_url, COUNT(*) OVER()::int AS total_count
         FROM public.own_service_orders o
         JOIN public.own_services s ON s.id = o.own_service_id
         JOIN public.profiles p ON p.id = o.user_id
         LEFT JOIN public.commercial_orders co ON co.id = o.commercial_order_id
         ${where}
         ORDER BY (o.status IN ('entregue', 'cancelado')) ASC,
                  o.promised_delivery_at ASC NULLS LAST, o.created_at ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );
      const orderIds = result.rows.map((row) => row.id);
      const cyclesResult = orderIds.length ? await client.query(
        `SELECT c.* FROM public.own_service_cycles c
         WHERE c.order_id = ANY($1)
         ORDER BY c.cycle_number DESC, c.created_at DESC`,
        [orderIds],
      ).catch(() => ({ rows: [] })) : { rows: [] };
      const subsResult = orderIds.length ? await client.query(
        'SELECT * FROM public.own_service_subscriptions WHERE order_id = ANY($1) ORDER BY created_at DESC',
        [orderIds],
      ).catch(() => ({ rows: [] })) : { rows: [] };
      return json(res, 200, {
        orders: result.rows.map((row) => serializeOwnServiceOrder(row, { admin: true })),
        cycles: cyclesResult.rows.map((row) => serializeOwnServiceCycle(row)),
        subscriptions: subsResult.rows.map((row) => serializeOwnServiceSubscription(row)),
        total: Number(result.rows[0]?.total_count || 0),
        limit,
        offset,
      });
    }

    const adminOwnOrderMatch = url.pathname.match(/^\/api\/admin\/store\/own-service-orders\/([^/]+)$/);
    if (adminOwnOrderMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const orderId = adminOwnOrderMatch[1];
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const body = await readJson(req);
      const action = String(body.action || '').trim();
      const cycleId = body.cycleId && UUID_PATTERN.test(String(body.cycleId)) ? String(body.cycleId) : null;
      // B-09: cancelar pedido cancela a assinatura no MP antes de mexer no
      // banco — se o MP recusar, nada muda e o Admin tenta de novo.
      if (action === 'cancelar' && !cycleId) {
        const subsPre = await client.query(
          `SELECT s.* FROM public.own_service_subscriptions s
           JOIN public.own_service_orders o ON o.id = s.order_id
           WHERE s.order_id = $1 AND s.status <> 'cancelada' AND s.mp_subscription_id IS NOT NULL`,
          [orderId],
        ).catch(() => ({ rows: [] }));
        for (const sub of subsPre.rows) {
          const mpResult = await mpSetPreapprovalStatus(sub.mp_subscription_id, 'cancelled');
          if (mpResult === 'falhou') {
            return json(res, 502, { error: 'O Mercado Pago não confirmou o cancelamento da assinatura agora. Tente novamente em instantes.' });
          }
        }
      }
      await client.query('BEGIN');
      try {
        const orderResult = await client.query(
          `SELECT o.*, s.slug AS service_slug, s.category AS service_category, s.photo_url, s.adjustments_included, s.delivery_days,
                  p.name AS customer_profile_name, p.email AS customer_email
           FROM public.own_service_orders o
           JOIN public.own_services s ON s.id = o.own_service_id
           JOIN public.profiles p ON p.id = o.user_id
           WHERE o.id = $1 FOR UPDATE OF o`,
          [orderId],
        );
        const order = orderResult.rows[0];
        if (!order) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Pedido não encontrado.' });
        }
        const adminNotes = body.adminNotes === undefined ? order.admin_notes : (String(body.adminNotes || '').trim().slice(0, 2000) || null);

        // B-12: nota interna salva sozinha, sem precisar de outra ação.
        if (!cycleId && (action === 'salvar_nota' || (action === '' && body.adminNotes !== undefined))) {
          const updatedNote = await client.query(
            'UPDATE public.own_service_orders SET admin_notes = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
            [orderId, adminNotes],
          );
          await client.query('COMMIT');
          return json(res, 200, { order: serializeOwnServiceOrder({ ...order, ...updatedNote.rows[0] }, { admin: true }) });
        }

        // Ações sobre um ciclo mensal (serviços recorrentes).
        if (cycleId) {
          const cycleResult = await client.query(
            'SELECT * FROM public.own_service_cycles WHERE id = $1 AND order_id = $2 FOR UPDATE',
            [cycleId, orderId],
          );
          const cycle = cycleResult.rows[0];
          if (!cycle) {
            await client.query('ROLLBACK');
            return json(res, 404, { error: 'Ciclo não encontrado.' });
          }
          const cycleTarget = { iniciar_producao: 'em_producao', enviar_previa: 'previa_pronta', entregar: 'entregue', cancelar: 'cancelado' }[action];
          if (!cycleTarget) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: 'Ação inválida para o ciclo.' });
          }
          if (!validateOwnServiceCycleTransition(cycle.status, cycleTarget)) {
            await client.query('ROLLBACK');
            return json(res, 409, { error: `Transição inválida no ciclo: de "${cycle.status}" para "${cycleTarget}".` });
          }
          let preview = cycle.preview;
          let delivery = cycle.delivery;
          if (action === 'enviar_previa') {
            const check = validateOwnServiceDeliveryPayload(body.preview);
            if (!check.ok) {
              await client.query('ROLLBACK');
              return json(res, 400, { error: check.error });
            }
            preview = check.payload;
          }
          if (action === 'entregar') {
            const check = validateOwnServiceDeliveryPayload(body.delivery || cycle.preview, { required: false });
            if (!check.ok) {
              await client.query('ROLLBACK');
              return json(res, 400, { error: check.error });
            }
            delivery = check.payload.files.length || check.payload.links.length || check.payload.message ? check.payload : cycle.preview;
          }
          const updatedCycle = await client.query(
            `UPDATE public.own_service_cycles
             SET status = $2, preview = $3, delivery = $4, delivered_at = CASE WHEN $2 = 'entregue' THEN NOW() ELSE delivered_at END, updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [cycleId, cycleTarget, preview ? JSON.stringify(preview) : null, delivery ? JSON.stringify(delivery) : null],
          );
          if (adminNotes !== order.admin_notes) {
            await client.query('UPDATE public.own_service_orders SET admin_notes = $2, updated_at = NOW() WHERE id = $1', [orderId, adminNotes]);
          }
          if (action === 'enviar_previa') {
            await client.query(
              `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Prévia pronta para aprovar',$2,'service')`,
              [order.user_id, `A prévia do mês ${cycle.cycle_number} do seu serviço ${order.service_name_snapshot} está pronta. Veja e aprove em Meus Serviços.`],
            );
          }
          if (action === 'entregar') {
            // B-10: entrega de ciclo conclui a timeline do pedido guarda-chuva.
            await client.query(
              `UPDATE public.own_service_orders
               SET status = 'entregue', delivered_at = COALESCE(delivered_at, NOW()), updated_at = NOW()
               WHERE id = $1 AND status NOT IN ('entregue', 'cancelado')`,
              [orderId],
            );
            await client.query(
              `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Entrega do mês pronta',$2,'service')`,
              [order.user_id, `A entrega do mês ${cycle.cycle_number} do seu serviço ${order.service_name_snapshot} está disponível em Meus Serviços.`],
            );
          }
          await client.query('COMMIT');
          return json(res, 200, { cycle: serializeOwnServiceCycle(updatedCycle.rows[0]), order: serializeOwnServiceOrder({ ...order, admin_notes: adminNotes }, { admin: true }) });
        }

        const target = { iniciar_producao: 'em_producao', enviar_previa: 'previa_pronta', entregar: 'entregue', cancelar: 'cancelado' }[action];
        if (!target) {
          await client.query('ROLLBACK');
          return json(res, 400, { error: 'Ação inválida. Use iniciar_producao, enviar_previa, entregar, cancelar ou salvar_nota.' });
        }
        if (!validateOwnServiceTransition(order.status, target)) {
          await client.query('ROLLBACK');
          const message = order.status === 'aguardando_pagamento'
            ? 'O pedido só entra em produção após a confirmação do pagamento.'
            : `Transição inválida: de "${order.status}" para "${target}".`;
          return json(res, 409, { error: message });
        }
        let preview = order.preview;
        let delivery = order.delivery;
        if (action === 'enviar_previa') {
          const check = validateOwnServiceDeliveryPayload(body.preview);
          if (!check.ok) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: check.error });
          }
          preview = check.payload;
        }
        if (action === 'entregar') {
          const check = validateOwnServiceDeliveryPayload(body.delivery || order.preview, { required: false });
          if (!check.ok) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: check.error });
          }
          delivery = check.payload.files.length || check.payload.links.length || check.payload.message ? check.payload : order.preview;
        }
        const history = [...(Array.isArray(order.status_history) ? order.status_history : []), { status: target, at: new Date().toISOString(), by: 'admin' }];
        const updated = await client.query(
          `UPDATE public.own_service_orders
           SET status = $2, preview = $3, delivery = $4, admin_notes = $5, status_history = $6,
               delivered_at = CASE WHEN $2 = 'entregue' THEN NOW() ELSE delivered_at END,
               cancelled_at = CASE WHEN $2 = 'cancelado' THEN NOW() ELSE cancelled_at END,
               cancel_reason = CASE WHEN $2 = 'cancelado' THEN 'admin' ELSE cancel_reason END,
               updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [orderId, target, preview ? JSON.stringify(preview) : null, delivery ? JSON.stringify(delivery) : null, adminNotes, JSON.stringify(history)],
        );
        if (action === 'cancelar') {
          // B-09: cascata completa — assinatura, ciclos abertos e add-on.
          await client.query(
            `UPDATE public.own_service_subscriptions
             SET status = 'cancelada', cancel_at_period_end = TRUE, updated_at = NOW()
             WHERE order_id = $1 AND status <> 'cancelada'`,
            [orderId],
          ).catch(() => undefined);
          await client.query(
            `UPDATE public.own_service_cycles SET status = 'cancelado', updated_at = NOW()
             WHERE order_id = $1 AND status IN ('aguardando_producao', 'em_producao', 'previa_pronta', 'ajuste_solicitado')`,
            [orderId],
          ).catch(() => undefined);
          await syncOwnServiceAddons(client, {
            commercialOrderId: order.commercial_order_id, userId: order.user_id, clientStatus: 'cancelled',
          });
        }
        if (action === 'enviar_previa') {
          await client.query(
            `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Prévia pronta para aprovar',$2,'service')`,
            [order.user_id, `A prévia do seu serviço ${order.public_code} (${order.service_name_snapshot}) está pronta. Veja e aprove em Meus Serviços.`],
          );
        }
        if (action === 'entregar') {
          await client.query(
            `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Serviço entregue',$2,'service')`,
            [order.user_id, `Seu serviço ${order.public_code} (${order.service_name_snapshot}) foi entregue. Veja os arquivos em Meus Serviços e avalie o serviço.`],
          );
        }
        await client.query('COMMIT');
        if (action === 'cancelar') {
          const refund = await refundOwnServiceOrder(client, order);
          await client.query(
            `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Pedido cancelado',$2,'service')`,
            [order.user_id, refund.refunded
              ? `Seu pedido ${order.public_code} (${order.service_name_snapshot}) foi cancelado pela Nextia e o valor pago foi estornado pelo Mercado Pago.`
              : refund.refundStatus === 'pendente_manual'
                ? `Seu pedido ${order.public_code} (${order.service_name_snapshot}) foi cancelado pela Nextia. O estorno foi solicitado e nossa equipe conclui pelo Mercado Pago.`
                : `Seu pedido ${order.public_code} (${order.service_name_snapshot}) foi cancelado pela Nextia. Nenhuma cobrança será feita.`],
          ).catch(() => undefined);
          const refreshed = await client.query('SELECT * FROM public.own_service_orders WHERE id = $1', [orderId])
            .catch(() => ({ rows: [] }));
          return json(res, 200, {
            order: serializeOwnServiceOrder({ ...order, ...(refreshed.rows[0] || updated.rows[0]) }, { admin: true }),
            refundStatus: refund.refundStatus,
          });
        }
        return json(res, 200, { order: serializeOwnServiceOrder({ ...order, ...updated.rows[0] }, { admin: true }) });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    // ===== Loja V2 (Admin): opções configuráveis =====
    const adminProductOptionsMatch = url.pathname.match(/^\/api\/admin\/store\/products\/([^/]+)\/options$/);
    if (adminProductOptionsMatch && req.method === 'GET') {
      const productId = adminProductOptionsMatch[1];
      if (!UUID_PATTERN.test(productId)) return json(res, 404, { error: 'Produto não encontrado.' });
      const productResult = await client.query('SELECT * FROM public.partner_products WHERE id = $1', [productId]);
      const product = productResult.rows[0];
      if (!product) return json(res, 404, { error: 'Produto não encontrado.' });
      const groupsByProduct = await loadStoreOptionGroups(client, [productId]);
      return json(res, 200, {
        product: serializeStoreProduct(product, { includeCost: true }),
        groups: serializeOptionGroups(groupsByProduct.get(productId) || [], Number(product.margin_percent ?? 40), { includeCost: true }),
      });
    }

    const adminOptionGroupsMatch = url.pathname.match(/^\/api\/admin\/store\/products\/([^/]+)\/option-groups$/);
    if (adminOptionGroupsMatch && req.method === 'POST') {
      const productId = adminOptionGroupsMatch[1];
      if (!UUID_PATTERN.test(productId)) return json(res, 404, { error: 'Produto não encontrado.' });
      const body = await readJson(req);
      const fields = {
        groupKey: String(body.groupKey || '').trim().toLowerCase(),
        label: String(body.label || '').trim(),
        inputType: String(body.inputType || 'select').trim(),
        required: body.required !== false,
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
        minValue: body.minValue === undefined || body.minValue === null ? null : Number(body.minValue),
        maxValue: body.maxValue === undefined || body.maxValue === null ? null : Number(body.maxValue),
      };
      const validationError = validateOptionGroupFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const productResult = await client.query('SELECT id FROM public.partner_products WHERE id = $1', [productId]);
      if (!productResult.rows[0]) return json(res, 404, { error: 'Produto não encontrado.' });
      try {
        const result = await client.query(
          `INSERT INTO public.partner_product_option_groups
            (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           RETURNING *`,
          [productId, fields.groupKey, fields.label, fields.inputType, fields.required, fields.sortOrder, fields.minValue, fields.maxValue],
        );
        const group = result.rows[0];
        const marginResult = await client.query('SELECT margin_percent FROM public.partner_products WHERE id = $1', [productId]);
        return json(res, 201, { group: serializeOptionGroups([{ ...group, options: [] }], Number(marginResult.rows[0]?.margin_percent ?? 40), { includeCost: true })[0] });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe um grupo com esta chave neste produto.' });
        throw err;
      }
    }

    const adminOptionGroupMatch = url.pathname.match(/^\/api\/admin\/store\/option-groups\/([^/]+)$/);
    if (adminOptionGroupMatch && req.method === 'PUT') {
      const groupId = adminOptionGroupMatch[1];
      if (!UUID_PATTERN.test(groupId)) return json(res, 404, { error: 'Grupo de opções não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.partner_product_option_groups WHERE id = $1', [groupId]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Grupo de opções não encontrado.' });
      const fields = {
        groupKey: current.group_key,
        label: body.label === undefined ? current.label : String(body.label || '').trim(),
        inputType: body.inputType === undefined ? current.input_type : String(body.inputType || '').trim(),
        required: body.required === undefined ? Boolean(current.required) : body.required === true,
        active: body.active === undefined ? Boolean(current.active) : body.active === true,
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder),
        minValue: body.minValue === undefined ? (current.min_value === null ? null : Number(current.min_value)) : (body.minValue === null ? null : Number(body.minValue)),
        maxValue: body.maxValue === undefined ? (current.max_value === null ? null : Number(current.max_value)) : (body.maxValue === null ? null : Number(body.maxValue)),
      };
      const validationError = validateOptionGroupFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const result = await client.query(
        `UPDATE public.partner_product_option_groups
         SET label = $2, input_type = $3, required = $4, active = $5, sort_order = $6, min_value = $7, max_value = $8, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [groupId, fields.label, fields.inputType, fields.required, fields.active, fields.sortOrder, fields.minValue, fields.maxValue],
      );
      const groupsByProduct = await loadStoreOptionGroups(client, [current.product_id]);
      const marginResult = await client.query('SELECT margin_percent FROM public.partner_products WHERE id = $1', [current.product_id]);
      const groups = serializeOptionGroups(groupsByProduct.get(current.product_id) || [], Number(marginResult.rows[0]?.margin_percent ?? 40), { includeCost: true });
      return json(res, 200, { group: groups.find((group) => group.id === groupId) || null });
    }

    const adminGroupOptionsMatch = url.pathname.match(/^\/api\/admin\/store\/option-groups\/([^/]+)\/options$/);
    if (adminGroupOptionsMatch && req.method === 'POST') {
      const groupId = adminGroupOptionsMatch[1];
      if (!UUID_PATTERN.test(groupId)) return json(res, 404, { error: 'Grupo de opções não encontrado.' });
      const body = await readJson(req);
      const groupResult = await client.query('SELECT * FROM public.partner_product_option_groups WHERE id = $1', [groupId]);
      const group = groupResult.rows[0];
      if (!group) return json(res, 404, { error: 'Grupo de opções não encontrado.' });
      const fields = {
        optionKey: String(body.optionKey || '').trim(),
        label: String(body.label || '').trim(),
        costDeltaCents: body.costDeltaCents === undefined ? 0 : Number(body.costDeltaCents),
        costScope: String(body.costScope || 'unit').trim(),
        quantityValue: body.quantityValue === undefined || body.quantityValue === null ? null : Number(body.quantityValue),
        marginPercent: body.marginPercent === undefined || body.marginPercent === null || body.marginPercent === '' ? null : Number(body.marginPercent),
        isDefault: body.isDefault === true,
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
      };
      const validationError = validateOptionFields(fields, group.input_type);
      if (validationError) return json(res, 400, { error: validationError });
      await client.query('BEGIN');
      try {
        if (fields.isDefault) {
          await client.query('UPDATE public.partner_product_options SET is_default = FALSE, updated_at = NOW() WHERE group_id = $1', [groupId]);
        }
        const result = await client.query(
          `INSERT INTO public.partner_product_options
            (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           RETURNING *`,
          [groupId, fields.optionKey, fields.label, fields.costDeltaCents, fields.costScope, fields.quantityValue, fields.marginPercent, fields.isDefault, fields.sortOrder],
        );
        await client.query('COMMIT');
        const option = result.rows[0];
        return json(res, 201, {
          option: {
            id: option.id, key: option.option_key, label: option.label,
            costDeltaCents: Number(option.cost_delta_cents), costScope: option.cost_scope,
            quantityValue: option.quantity_value === null ? null : Number(option.quantity_value),
            marginPercent: option.margin_percent === null || option.margin_percent === undefined ? null : Number(option.margin_percent),
            isDefault: Boolean(option.is_default), active: Boolean(option.active), sortOrder: Number(option.sort_order),
          },
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe uma opção com esta chave neste grupo.' });
        throw err;
      }
    }

    const adminOptionMatch = url.pathname.match(/^\/api\/admin\/store\/options\/([^/]+)$/);
    if (adminOptionMatch && req.method === 'PUT') {
      const optionId = adminOptionMatch[1];
      if (!UUID_PATTERN.test(optionId)) return json(res, 404, { error: 'Opção não encontrada.' });
      const body = await readJson(req);
      const currentResult = await client.query(
        `SELECT o.*, g.input_type AS group_input_type FROM public.partner_product_options o
         JOIN public.partner_product_option_groups g ON g.id = o.group_id WHERE o.id = $1`,
        [optionId],
      );
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Opção não encontrada.' });
      const fields = {
        optionKey: current.option_key,
        label: body.label === undefined ? current.label : String(body.label || '').trim(),
        costDeltaCents: body.costDeltaCents === undefined ? Number(current.cost_delta_cents) : Number(body.costDeltaCents),
        costScope: body.costScope === undefined ? current.cost_scope : String(body.costScope || '').trim(),
        quantityValue: body.quantityValue === undefined
          ? (current.quantity_value === null ? null : Number(current.quantity_value))
          : (body.quantityValue === null ? null : Number(body.quantityValue)),
        marginPercent: body.marginPercent === undefined
          ? (current.margin_percent === null || current.margin_percent === undefined ? null : Number(current.margin_percent))
          : (body.marginPercent === null || body.marginPercent === '' ? null : Number(body.marginPercent)),
        isDefault: body.isDefault === undefined ? Boolean(current.is_default) : body.isDefault === true,
        active: body.active === undefined ? Boolean(current.active) : body.active === true,
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder),
      };
      const validationError = validateOptionFields(fields, current.group_input_type);
      if (validationError) return json(res, 400, { error: validationError });
      await client.query('BEGIN');
      try {
        if (fields.isDefault) {
          await client.query('UPDATE public.partner_product_options SET is_default = FALSE, updated_at = NOW() WHERE group_id = $1 AND id <> $2', [current.group_id, optionId]);
        }
        const result = await client.query(
          `UPDATE public.partner_product_options
           SET label = $2, cost_delta_cents = $3, cost_scope = $4, quantity_value = $5, margin_percent = $9, is_default = $6, active = $7, sort_order = $8, updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [optionId, fields.label, fields.costDeltaCents, fields.costScope, fields.quantityValue, fields.isDefault, fields.active, fields.sortOrder, fields.marginPercent],
        );
        await client.query('COMMIT');
        const option = result.rows[0];
        return json(res, 200, {
          option: {
            id: option.id, key: option.option_key, label: option.label,
            costDeltaCents: Number(option.cost_delta_cents), costScope: option.cost_scope,
            quantityValue: option.quantity_value === null ? null : Number(option.quantity_value),
            marginPercent: option.margin_percent === null || option.margin_percent === undefined ? null : Number(option.margin_percent),
            isDefault: Boolean(option.is_default), active: Boolean(option.active), sortOrder: Number(option.sort_order),
          },
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    if (adminOptionMatch && req.method === 'DELETE') {
      const optionId = adminOptionMatch[1];
      if (!UUID_PATTERN.test(optionId)) return json(res, 404, { error: 'Opção não encontrada.' });
      const result = await client.query('DELETE FROM public.partner_product_options WHERE id = $1 RETURNING id', [optionId]);
      if (!result.rows[0]) return json(res, 404, { error: 'Opção não encontrada.' });
      return json(res, 200, { deleted: true });
    }

    // ===== Loja V2 (Admin): segmentos =====
    if (url.pathname === '/api/admin/store/segments' && req.method === 'GET') {
      const result = await client.query('SELECT * FROM public.store_segments ORDER BY sort_order, label');
      return json(res, 200, { segments: result.rows.map((row) => serializeStoreSegment(row, { admin: true })) });
    }

    if (url.pathname === '/api/admin/store/segments' && req.method === 'POST') {
      const body = await readJson(req);
      const fields = {
        slug: String(body.slug || '').trim().toLowerCase(),
        label: String(body.label || '').trim(),
        heroTitle: String(body.heroTitle || '').trim(),
        heroSubtitle: String(body.heroSubtitle || '').trim(),
        accentColor: String(body.accentColor || '#7C3AED').trim(),
        iconName: String(body.iconName || '').trim() || null,
        demoPath: String(body.demoPath || '').trim() || null,
        templateSlug: String(body.templateSlug || '').trim().toLowerCase() || null,
        offerMonthlyCents: body.offerMonthlyCents === undefined || body.offerMonthlyCents === null ? null : Number(body.offerMonthlyCents),
        offerActivationCents: body.offerActivationCents === undefined || body.offerActivationCents === null ? null : Number(body.offerActivationCents),
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
        active: body.active !== false,
        texts: body.texts && typeof body.texts === 'object' && !Array.isArray(body.texts) ? body.texts : {},
      };
      const validationError = validateStoreSegmentFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      try {
        const result = await client.query(
          `INSERT INTO public.store_segments
            (slug, label, hero_title, hero_subtitle, accent_color, icon_name, demo_path, template_slug, offer_monthly_cents, offer_activation_cents, sort_order, active, texts)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING *`,
          [fields.slug, fields.label, fields.heroTitle, fields.heroSubtitle, fields.accentColor, fields.iconName,
            fields.demoPath, fields.templateSlug, fields.offerMonthlyCents, fields.offerActivationCents,
            fields.sortOrder, fields.active, JSON.stringify(fields.texts)],
        );
        return json(res, 201, { segment: serializeStoreSegment(result.rows[0], { admin: true }) });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe um segmento com este slug.' });
        throw err;
      }
    }

    const adminSegmentMatch = url.pathname.match(/^\/api\/admin\/store\/segments\/([^/]+)$/);
    if (adminSegmentMatch && req.method === 'PUT') {
      const segmentId = adminSegmentMatch[1];
      if (!UUID_PATTERN.test(segmentId)) return json(res, 404, { error: 'Segmento não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.store_segments WHERE id = $1', [segmentId]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Segmento não encontrado.' });
      const fields = {
        slug: current.slug,
        label: body.label === undefined ? current.label : String(body.label || '').trim(),
        heroTitle: body.heroTitle === undefined ? current.hero_title : String(body.heroTitle || '').trim(),
        heroSubtitle: body.heroSubtitle === undefined ? current.hero_subtitle : String(body.heroSubtitle || '').trim(),
        accentColor: body.accentColor === undefined ? current.accent_color : String(body.accentColor || '').trim(),
        iconName: body.iconName === undefined ? current.icon_name : (String(body.iconName || '').trim() || null),
        demoPath: body.demoPath === undefined ? current.demo_path : (String(body.demoPath || '').trim() || null),
        templateSlug: body.templateSlug === undefined ? current.template_slug : (String(body.templateSlug || '').trim().toLowerCase() || null),
        offerMonthlyCents: body.offerMonthlyCents === undefined
          ? (current.offer_monthly_cents === null ? null : Number(current.offer_monthly_cents))
          : (body.offerMonthlyCents === null ? null : Number(body.offerMonthlyCents)),
        offerActivationCents: body.offerActivationCents === undefined
          ? (current.offer_activation_cents === null ? null : Number(current.offer_activation_cents))
          : (body.offerActivationCents === null ? null : Number(body.offerActivationCents)),
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder),
        active: body.active === undefined ? Boolean(current.active) : body.active === true,
        texts: body.texts === undefined ? current.texts : (body.texts && typeof body.texts === 'object' && !Array.isArray(body.texts) ? body.texts : {}),
      };
      const validationError = validateStoreSegmentFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const result = await client.query(
        `UPDATE public.store_segments
         SET label = $2, hero_title = $3, hero_subtitle = $4, accent_color = $5, icon_name = $6, demo_path = $7,
             template_slug = $8, offer_monthly_cents = $9, offer_activation_cents = $10, sort_order = $11,
             active = $12, texts = $13, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [segmentId, fields.label, fields.heroTitle, fields.heroSubtitle, fields.accentColor, fields.iconName,
          fields.demoPath, fields.templateSlug, fields.offerMonthlyCents, fields.offerActivationCents,
          fields.sortOrder, fields.active, JSON.stringify(fields.texts)],
      );
      return json(res, 200, { segment: serializeStoreSegment(result.rows[0], { admin: true }) });
    }

    // ===== Loja V2 (Admin): add-ons =====
    if (url.pathname === '/api/admin/store/addons' && req.method === 'GET') {
      const result = await client.query(
        `SELECT * FROM public.commercial_addons WHERE code LIKE 'addon-%' ORDER BY sort_order, name`,
      );
      return json(res, 200, { addons: result.rows.map((row) => serializeStoreAddon(row, { includeCost: true })) });
    }

    if (url.pathname === '/api/admin/store/addons' && req.method === 'POST') {
      const body = await readJson(req);
      const fields = {
        code: String(body.code || '').trim().toLowerCase(),
        name: String(body.name || '').trim(),
        description: String(body.description || '').trim(),
        amountCents: Number(body.amountCents),
        costCents: body.costCents === undefined ? 0 : Number(body.costCents),
        billingCycle: String(body.billingCycle || 'monthly').trim(),
        iconName: String(body.iconName || '').trim() || null,
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
        active: body.active !== false,
      };
      const validationError = validateStoreAddonFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      try {
        const segmentsResult = await client.query('SELECT slug FROM public.store_segments WHERE active = TRUE');
        const result = await client.query(
          `INSERT INTO public.commercial_addons
            (code, name, description, amount_cents, billing_cycle, service_slug, active, cost_cents, icon_name, sort_order, eligible_segments)
           VALUES ($1,$2,$3,$4,$5,'sites-prontos',$6,$7,$8,$9,$10)
           RETURNING *`,
          [fields.code, fields.name, fields.description, fields.amountCents, fields.billingCycle, fields.active,
            fields.costCents, fields.iconName, fields.sortOrder, segmentsResult.rows.map((row) => row.slug)],
        );
        return json(res, 201, { addon: serializeStoreAddon(result.rows[0], { includeCost: true }) });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe um add-on com este código.' });
        throw err;
      }
    }

    const adminAddonMatch = url.pathname.match(/^\/api\/admin\/store\/addons\/([^/]+)$/);
    if (adminAddonMatch && req.method === 'PUT') {
      const code = decodeURIComponent(adminAddonMatch[1]).trim().toLowerCase();
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.commercial_addons WHERE code = $1', [code]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Add-on não encontrado.' });
      const fields = {
        code: current.code,
        name: body.name === undefined ? current.name : String(body.name || '').trim(),
        description: body.description === undefined ? (current.description || '') : String(body.description || '').trim(),
        amountCents: body.amountCents === undefined ? Number(current.amount_cents) : Number(body.amountCents),
        costCents: body.costCents === undefined ? Number(current.cost_cents || 0) : Number(body.costCents),
        billingCycle: body.billingCycle === undefined ? current.billing_cycle : String(body.billingCycle || '').trim(),
        iconName: body.iconName === undefined ? current.icon_name : (String(body.iconName || '').trim() || null),
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order || 0) : Number(body.sortOrder),
        active: body.active === undefined ? Boolean(current.active) : body.active === true,
      };
      const validationError = validateStoreAddonFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const result = await client.query(
        `UPDATE public.commercial_addons
         SET name = $2, description = $3, amount_cents = $4, cost_cents = $5, billing_cycle = $6,
             icon_name = $7, sort_order = $8, active = $9
         WHERE code = $1
         RETURNING *`,
        [code, fields.name, fields.description, fields.amountCents, fields.costCents, fields.billingCycle,
          fields.iconName, fields.sortOrder, fields.active],
      );
      return json(res, 200, { addon: serializeStoreAddon(result.rows[0], { includeCost: true }) });
    }

    // ===== Loja V2 (Admin): features dos planos =====
    if (url.pathname === '/api/admin/store/plan-features' && req.method === 'GET') {
      const result = await client.query('SELECT * FROM public.plan_features ORDER BY sort_order, feature_key, plan_id');
      return json(res, 200, {
        features: result.rows.map((row) => ({
          id: row.id, planId: row.plan_id, featureKey: row.feature_key, label: row.label,
          included: Boolean(row.included), note: row.note || null, sortOrder: Number(row.sort_order || 0),
        })),
      });
    }

    const adminPlanFeatureMatch = url.pathname.match(/^\/api\/admin\/store\/plan-features\/([^/]+)$/);
    if (adminPlanFeatureMatch && req.method === 'PUT') {
      const featureId = adminPlanFeatureMatch[1];
      if (!UUID_PATTERN.test(featureId)) return json(res, 404, { error: 'Item do comparativo não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.plan_features WHERE id = $1', [featureId]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Item do comparativo não encontrado.' });
      const label = body.label === undefined ? current.label : String(body.label || '').trim();
      if (!label) return json(res, 400, { error: 'Informe o rótulo do item.' });
      const sortOrder = body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder);
      if (!Number.isInteger(sortOrder)) return json(res, 400, { error: 'Ordem de exibição inválida.' });
      const result = await client.query(
        `UPDATE public.plan_features
         SET included = $2, note = $3, label = $4, sort_order = $5, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          featureId,
          body.included === undefined ? Boolean(current.included) : body.included === true,
          body.note === undefined ? current.note : (String(body.note || '').trim() || null),
          label,
          sortOrder,
        ],
      );
      const row = result.rows[0];
      return json(res, 200, {
        feature: {
          id: row.id, planId: row.plan_id, featureKey: row.feature_key, label: row.label,
          included: Boolean(row.included), note: row.note || null, sortOrder: Number(row.sort_order || 0),
        },
      });
    }

    // ===== Loja V2 (Admin): modelos por segmento =====
    if (url.pathname === '/api/admin/store/templates' && req.method === 'GET') {
      const segment = String(url.searchParams.get('segment') || '').trim().toLowerCase();
      const result = await client.query(
        `SELECT * FROM public.site_templates
         ${segment ? 'WHERE segment_slug = $1' : ''}
         ORDER BY segment_slug, sort_order, name`,
        segment ? [segment] : [],
      );
      return json(res, 200, { templates: result.rows.map((row) => serializeSiteTemplate(row, { admin: true })) });
    }

    if (url.pathname === '/api/admin/store/templates' && req.method === 'POST') {
      const body = await readJson(req);
      const fields = {
        slug: String(body.slug || '').trim().toLowerCase(),
        segmentSlug: String(body.segmentSlug || '').trim().toLowerCase(),
        name: String(body.name || '').trim(),
        description: String(body.description || '').trim(),
        palette: body.palette && typeof body.palette === 'object' ? body.palette : {},
        cardLayout: String(body.cardLayout || 'grade').trim(),
        iconSet: String(body.iconSet || 'moderno').trim(),
        heroStyle: String(body.heroStyle || 'foto').trim(),
        coverPhotoUrl: String(body.coverPhotoUrl || '').trim(),
        sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder),
        active: body.active !== false,
      };
      const validationError = validateSiteTemplateFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      try {
        const result = await client.query(
          `INSERT INTO public.site_templates
            (slug, segment_slug, name, description, palette, card_layout, icon_set, hero_style, cover_photo_url, sort_order, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           RETURNING *`,
          [fields.slug, fields.segmentSlug, fields.name, fields.description, JSON.stringify(fields.palette),
            fields.cardLayout, fields.iconSet, fields.heroStyle, fields.coverPhotoUrl, fields.sortOrder, fields.active],
        );
        return json(res, 201, { template: serializeSiteTemplate(result.rows[0], { admin: true }) });
      } catch (err) {
        if (String(err.code) === '23505') return json(res, 409, { error: 'Já existe um modelo com este slug.' });
        throw err;
      }
    }

    const adminTemplateMatch = url.pathname.match(/^\/api\/admin\/store\/templates\/([^/]+)$/);
    if (adminTemplateMatch && req.method === 'PUT') {
      const templateId = adminTemplateMatch[1];
      if (!UUID_PATTERN.test(templateId)) return json(res, 404, { error: 'Modelo não encontrado.' });
      const body = await readJson(req);
      const currentResult = await client.query('SELECT * FROM public.site_templates WHERE id = $1', [templateId]);
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Modelo não encontrado.' });
      const fields = {
        slug: current.slug,
        segmentSlug: body.segmentSlug === undefined ? current.segment_slug : String(body.segmentSlug || '').trim().toLowerCase(),
        name: body.name === undefined ? current.name : String(body.name || '').trim(),
        description: body.description === undefined ? current.description : String(body.description || '').trim(),
        palette: body.palette === undefined ? current.palette : body.palette,
        cardLayout: body.cardLayout === undefined ? current.card_layout : String(body.cardLayout || '').trim(),
        iconSet: body.iconSet === undefined ? current.icon_set : String(body.iconSet || '').trim(),
        heroStyle: body.heroStyle === undefined ? current.hero_style : String(body.heroStyle || '').trim(),
        coverPhotoUrl: body.coverPhotoUrl === undefined ? current.cover_photo_url : String(body.coverPhotoUrl || '').trim(),
        sortOrder: body.sortOrder === undefined ? Number(current.sort_order) : Number(body.sortOrder),
        active: body.active === undefined ? Boolean(current.active) : body.active === true,
      };
      const validationError = validateSiteTemplateFields(fields);
      if (validationError) return json(res, 400, { error: validationError });
      const result = await client.query(
        `UPDATE public.site_templates
         SET segment_slug = $2, name = $3, description = $4, palette = $5, card_layout = $6, icon_set = $7,
             hero_style = $8, cover_photo_url = $9, sort_order = $10, active = $11, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [templateId, fields.segmentSlug, fields.name, fields.description, JSON.stringify(fields.palette),
          fields.cardLayout, fields.iconSet, fields.heroStyle, fields.coverPhotoUrl, fields.sortOrder, fields.active],
      );
      return json(res, 200, { template: serializeSiteTemplate(result.rows[0], { admin: true }) });
    }

    // ===== Modelos Premium: licença Personal na conta do cliente =====
    // Fluxo pós-venda (Antonio, 20/12/2026): pagamento confirmado → criar a
    // conta TemplateMonster com o e-mail do cliente (consentimento registrado
    // no checkout) → cliente ativa e define a própria senha → comprar a
    // licença Personal na conta dele (nº do pedido, data, custo real) →
    // entregar o acesso (só o modelo) ou instalar e entregar (instalação).
    // Nada é comprado antes da venda; a Nextia nunca guarda a senha do cliente.
    const adminSupplierLicenseMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)\/license$/);
    if (adminSupplierLicenseMatch && req.method === 'PUT') {
      const orderId = decodeURIComponent(adminSupplierLicenseMatch[1]);
      const body = await readJson(req);
      const status = String(body.licenseStatus || '').trim();
      if (!['pendente', 'conta_criada', 'comprada', 'entregue'].includes(status)) {
        return json(res, 400, { error: 'Status da licença inválido (pendente, conta_criada, comprada ou entregue).' });
      }
      const orderRef = String(body.licenseOrderRef || '').trim().slice(0, 120);
      const note = String(body.licenseNote || '').trim().slice(0, 500);
      const tmAccountEmail = String(body.tmAccountEmail || '').trim().toLowerCase().slice(0, 200);
      const licenseCostUsdCents = body.licenseCostUsdCents === undefined || body.licenseCostUsdCents === null ? null : Number(body.licenseCostUsdCents);
      const licenseCostBrlCents = body.licenseCostBrlCents === undefined || body.licenseCostBrlCents === null ? null : Number(body.licenseCostBrlCents);
      const licenseProjectName = String(body.licenseProjectName || '').trim().slice(0, 200);
      if (tmAccountEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tmAccountEmail)) {
        return json(res, 400, { error: 'E-mail da conta TemplateMonster inválido.' });
      }
      if (licenseCostUsdCents !== null && (!Number.isInteger(licenseCostUsdCents) || licenseCostUsdCents < 0)) {
        return json(res, 400, { error: 'Custo real da licença (US$) inválido.' });
      }
      if (licenseCostBrlCents !== null && (!Number.isInteger(licenseCostBrlCents) || licenseCostBrlCents < 0)) {
        return json(res, 400, { error: 'Custo real da licença (R$) inválido.' });
      }
      const urlValidation = validateSupplierOrderUrl(body.supplierOrderUrl);
      if (!urlValidation.ok) return json(res, 400, { error: urlValidation.error });
      const currentResult = await client.query(
        `SELECT so.*, pp.source AS product_source, pp.source_url AS product_source_url, pp.supplier, s.orders_area_url
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.suppliers s ON s.source = pp.source
         WHERE so.id = $1`,
        [orderId],
      );
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Pedido ao fornecedor não encontrado.' });
      // G2: máquina de estados — só premium, só pago, sem pular/voltar etapa.
      const licenseError = validateLicenseTransition({
        from: current.license_status,
        to: status,
        paymentStatus: current.payment_status,
        productSource: current.product_source,
        orderStatus: current.status,
      });
      if (licenseError) return json(res, 409, { error: licenseError });
      if (current.model_change_status === 'aguardando_diferenca' && status !== current.license_status) {
        return json(res, 409, {
          error: 'Troca de modelo aprovada aguardando o pagamento da diferença pelo cliente: a licença avança depois que a diferença for paga.',
        });
      }
      if (status === 'conta_criada' && !tmAccountEmail && !current.tm_account_email) {
        return json(res, 400, { error: 'Informe o e-mail usado na conta TemplateMonster do cliente.' });
      }
      if (status === 'comprada') {
        if (!orderRef && !current.license_order_ref) {
          return json(res, 400, { error: 'Informe o nº do pedido TemplateMonster para registrar a compra da licença.' });
        }
        if (!(licenseCostBrlCents > 0) && !(Number(current.license_cost_brl_cents) > 0)) {
          return json(res, 400, { error: 'Informe o custo real pago pela licença (R$) para registrar a compra.' });
        }
      }
      const supplierOrderUrl = urlValidation.url === undefined ? current.supplier_order_url : urlValidation.url;
      const licenseHistory = Array.isArray(current.license_history) ? current.license_history : [];
      const nextLicenseHistory = status !== current.license_status
        ? [...licenseHistory, { from: current.license_status || 'pendente', to: status, at: new Date().toISOString(), by: 'admin' }]
        : licenseHistory;
      const statusHistory = Array.isArray(current.status_history) ? current.status_history : [];
      const nextStatusHistory = status === 'entregue' && current.status !== 'entregue'
        ? [...statusHistory, { status: 'entregue', at: new Date().toISOString(), by: 'licenca_entregue' }]
        : statusHistory;
      const result = await client.query(
        `UPDATE public.supplier_orders
         SET license_status = $2,
             license_history = $10::jsonb,
             status = CASE WHEN $2 = 'entregue' THEN 'entregue' ELSE status END,
             status_history = $11::jsonb,
             license_order_ref = COALESCE(NULLIF($3, ''), license_order_ref),
             license_note = NULLIF($4, ''),
             license_purchased_at = CASE WHEN $2 = 'comprada' THEN COALESCE(license_purchased_at, NOW()) ELSE license_purchased_at END,
             tm_account_email = COALESCE(NULLIF($5, ''), tm_account_email),
             tm_account_status = CASE $2 WHEN 'conta_criada' THEN 'criada' WHEN 'comprada' THEN 'ativada' WHEN 'entregue' THEN 'ativada' ELSE tm_account_status END,
             tm_account_created_at = CASE WHEN $2 = 'conta_criada' THEN COALESCE(tm_account_created_at, NOW()) ELSE tm_account_created_at END,
             license_cost_usd_cents = COALESCE($6, license_cost_usd_cents),
             license_cost_brl_cents = COALESCE($7, license_cost_brl_cents),
             license_project_name = COALESCE(NULLIF($8, ''), license_project_name),
             purchase_status = CASE $2 WHEN 'comprada' THEN 'comprado' WHEN 'entregue' THEN 'entregue' ELSE purchase_status END,
             purchase_ref = COALESCE(NULLIF($3, ''), purchase_ref),
             purchase_at = CASE WHEN $2 = 'comprada' THEN COALESCE(purchase_at, NOW()) ELSE purchase_at END,
             supplier_order_url = $9,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [orderId, status, orderRef, note, tmAccountEmail, licenseCostUsdCents, licenseCostBrlCents, licenseProjectName, supplierOrderUrl,
          JSON.stringify(nextLicenseHistory), JSON.stringify(nextStatusHistory)],
      );
      if (status !== current.license_status && current.user_id) {
        const messages = {
          conta_criada: 'Sua conta TemplateMonster foi criada: ative pelo link enviado ao seu e-mail e defina a sua senha.',
          comprada: 'A licença do seu modelo premium foi comprada na sua conta TemplateMonster.',
          entregue: current.purchase_mode === 'so-modelo'
            ? 'Licença entregue na sua conta TemplateMonster. Obrigado pela compra!'
            : 'Seu site com o modelo premium foi entregue e publicado. Obrigado pela compra!',
        };
        if (messages[status]) {
          await client.query(
            `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Modelo premium',$2,'order')`,
            [current.user_id, messages[status]],
          ).catch(() => undefined);
        }
      }
      return json(res, 200, { order: serializeSupplierOrder({ ...current, ...result.rows[0] }, { admin: true }) });
    }

    // ===== Frente A (Admin): estorno, avaliação e troca de modelo =====
    const adminSupplierRefundMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)\/refund$/);
    if (adminSupplierRefundMatch && req.method === 'POST') {
      const orderId = decodeURIComponent(adminSupplierRefundMatch[1]);
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const body = await readJson(req).catch(() => ({}));
      const currentResult = await client.query(
        `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days, pp.supplier,
                pp.source AS product_source, pp.source_url AS product_source_url, s.orders_area_url,
                p.name AS customer_profile_name, p.email AS customer_email
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.suppliers s ON s.source = pp.source
         JOIN public.profiles p ON p.id = so.user_id
         WHERE so.id = $1`,
        [orderId],
      );
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Pedido não encontrado.' });
      if (current.payment_status === 'estornado') {
        return json(res, 200, { order: serializeSupplierOrder(current, { admin: true }), refundStatus: 'estornado', alreadyRefunded: true });
      }
      if (current.payment_status !== 'pago' && current.payment_status !== 'pendente_manual') {
        return json(res, 409, { error: 'Este pedido não tem pagamento confirmado para estornar.' });
      }
      const refund = current.payment_status === 'pago'
        ? await attemptSupplierOrderRefund(client, current)
        : await attemptSupplierOrderRefund(client, { ...current, payment_status: 'pago' });
      await client.query('BEGIN');
      try {
        let row = current;
        if (current.status !== 'entregue' && current.status !== 'cancelado') {
          const history = Array.isArray(current.status_history) ? current.status_history : [];
          const cancelled = await client.query(
            `UPDATE public.supplier_orders
             SET status = 'cancelado', cancelled_at = COALESCE(cancelled_at, NOW()),
                 cancel_reason = COALESCE(cancel_reason, 'admin_refund'),
                 status_history = $2::jsonb, updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [orderId, JSON.stringify([...history, { status: 'cancelado', at: new Date().toISOString(), by: 'admin', reason: 'refund' }])],
          );
          row = { ...current, ...cancelled.rows[0] };
        }
        const finalRow = await applySupplierOrderRefund(client, {
          supplierOrder: row,
          refundStatus: refund.refundStatus,
          refundProviderId: refund.refundProviderId,
          reason: String(body.reason || 'admin_refund').slice(0, 120),
        });
        await client.query('COMMIT');
        return json(res, 200, {
          order: serializeSupplierOrder({ ...current, ...finalRow }, { admin: true }),
          refundStatus: refund.refundStatus,
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    const adminSupplierRatingMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)\/rating$/);
    if (adminSupplierRatingMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const orderId = decodeURIComponent(adminSupplierRatingMatch[1]);
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const body = await readJson(req);
      if (typeof body.hidden !== 'boolean') {
        return json(res, 400, { error: 'Informe hidden=true para ocultar ou hidden=false para exibir a avaliação.' });
      }
      const updated = await client.query(
        `UPDATE public.supplier_orders SET rating_hidden = $2, updated_at = NOW()
         WHERE id = $1 AND rating IS NOT NULL RETURNING *`,
        [orderId, body.hidden],
      ).catch(() => ({ rows: [] }));
      if (!updated.rows[0]) return json(res, 404, { error: 'Pedido sem avaliação.' });
      return json(res, 200, { order: serializeSupplierOrder(updated.rows[0], { admin: true }) });
    }

    if (url.pathname === '/api/admin/store/reviews' && req.method === 'GET') {
      const result = await client.query(
        `SELECT so.id, so.public_code, so.product_name_snapshot, so.rating, so.rating_comment,
                so.rated_at, so.rating_hidden, pp.slug AS product_slug, p.name AS customer_name, p.email AS customer_email
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         JOIN public.profiles p ON p.id = so.user_id
         WHERE so.rating IS NOT NULL
         ORDER BY so.rated_at DESC NULLS LAST LIMIT 200`,
      ).catch(() => ({ rows: [] }));
      const visible = result.rows.filter((row) => !row.rating_hidden);
      return json(res, 200, {
        reviews: result.rows.map((row) => ({
          orderId: row.id, publicCode: row.public_code, productName: row.product_name_snapshot,
          productSlug: row.product_slug, rating: Number(row.rating), comment: row.rating_comment || null,
          ratedAt: row.rated_at || null, hidden: Boolean(row.rating_hidden),
          customerName: row.customer_name || null, customerEmail: row.customer_email || null,
        })),
        avgRating: visible.length
          ? visible.reduce((sum, row) => sum + Number(row.rating), 0) / visible.length
          : null,
        ratings: visible.length,
      });
    }

    const adminModelChangeMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)\/model-change$/);
    if (adminModelChangeMatch && req.method === 'POST') {
      const orderId = decodeURIComponent(adminModelChangeMatch[1]);
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const body = await readJson(req);
      const action = String(body.action || '').trim();
      if (!['approve', 'reject'].includes(action)) {
        return json(res, 400, { error: 'Ação inválida. Use approve ou reject.' });
      }
      const currentResult = await client.query(
        `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days, pp.supplier,
                pp.source AS product_source, pp.source_url AS product_source_url, s.orders_area_url,
                p.name AS customer_profile_name, p.email AS customer_email
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.suppliers s ON s.source = pp.source
         JOIN public.profiles p ON p.id = so.user_id
         WHERE so.id = $1`,
        [orderId],
      );
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Pedido não encontrado.' });
      if (current.model_change_status !== 'solicitada' || !current.model_change_product_id) {
        return json(res, 409, { error: 'Não há troca de modelo aguardando aprovação neste pedido.' });
      }
      if (action === 'reject') {
        const updated = await client.query(
          `UPDATE public.supplier_orders
           SET model_change_status = 'recusada', model_change_resolved_at = NOW(),
               model_change_note = COALESCE($2, model_change_note), updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [orderId, String(body.note || '').trim().slice(0, 500) || null],
        );
        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type)
           VALUES ($1,'Troca de modelo','A troca de modelo do seu pedido não foi aprovada. O modelo original segue valendo.','order')`,
          [current.user_id],
        ).catch(() => undefined);
        return json(res, 200, { order: serializeSupplierOrder({ ...current, ...updated.rows[0] }, { admin: true }) });
      }
      const changeError = validateModelChange({
        productSource: current.product_source,
        licenseStatus: current.license_status,
        orderStatus: current.status,
        paymentStatus: current.payment_status,
      });
      if (changeError) return json(res, 409, { error: changeError });
      const targetResult = await client.query(
        'SELECT * FROM public.partner_products WHERE id = $1 AND active = TRUE AND source IS NOT NULL',
        [current.model_change_product_id],
      );
      const target = targetResult.rows[0];
      if (!target) return json(res, 409, { error: 'O modelo solicitado não está mais disponível.' });
      const newQuote = computePremiumQuote(target, current.purchase_mode || 'com-instalacao');
      const currentTotal = serializeSupplierOrder(current).totalCents;
      const priceDiffCents = newQuote.saleCents - currentTotal;
      const storedQuote = {
        saleCents: newQuote.saleCents, costCents: newQuote.costCents,
        marginPercent: newQuote.marginPercent, units: 1,
        breakdown: newQuote.breakdown, summary: newQuote.summary,
      };
      const storedSelections = buildStoredSelections(newQuote, {});
      const paid = current.payment_status === 'pago';
      let differenceCheckoutUrl = null;
      let differenceNote = null;

      await client.query('BEGIN');
      try {
        const updated = await client.query(
          `UPDATE public.supplier_orders
           SET partner_product_id = $2, product_name_snapshot = $3,
               sale_price_cents = $4, cost_cents = $5, quote = $6::jsonb, selections = $7::jsonb,
               model_change_status = $8, model_change_price_diff_cents = $9,
               model_change_resolved_at = NOW(), updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [orderId, target.id, target.name, newQuote.saleCents, newQuote.costCents,
            JSON.stringify(storedQuote), JSON.stringify(storedSelections),
            paid && priceDiffCents > 0 ? 'aguardando_diferenca' : 'aprovada', priceDiffCents],
        );
        let finalRow = { ...current, ...updated.rows[0], product_slug: target.slug };

        if (!paid) {
          // Pedido não pago: novo total no comercial/fatura + checkout novo.
          await client.query(
            `UPDATE public.commercial_orders
             SET item_id = $2, item_name = $3, amount_cents = $4, subtotal_cents = $4, total_cents = $4, updated_at = NOW()
             WHERE id = $1`,
            [current.commercial_order_id, target.slug, target.name, newQuote.saleCents],
          );
          await client.query(
            `UPDATE public.invoices SET subtotal_cents = $2, total_cents = $2, updated_at = NOW()
             WHERE order_id = $1 AND status <> 'paid'`,
            [current.commercial_order_id, newQuote.saleCents],
          );
          await client.query('COMMIT');
          const checkout = await createStoreCheckoutPreference({
            commercialOrderId: current.commercial_order_id,
            title: target.name,
            totalCents: newQuote.saleCents,
            customerName: current.customer_name,
            email: current.customer_email,
            baseUrl: appBaseUrl(req),
            returnPath: `/painel/meus-servicos?pedido=${orderId}`,
            idempotencyKey: `store-order-model-change-${orderId}-${target.id}`,
          });
          differenceCheckoutUrl = checkout.checkoutUrl;
          if (checkout.checkoutUrl) {
            await client.query(
              `UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1`,
              [current.commercial_order_id, checkout.preferenceId, checkout.checkoutUrl],
            ).catch(() => undefined);
          }
          differenceNote = 'Modelo trocado antes do pagamento: o cliente paga o novo total pelo link atualizado em Meus Serviços.';
        } else if (priceDiffCents > 0) {
          // Pago e novo modelo mais caro: cobra só a diferença; a licença
          // só avança depois que a diferença for paga (webhook libera).
          const differenceOrderId = randomUUID();
          const differenceInvoiceId = randomUUID();
          await client.query(
            `INSERT INTO public.commercial_orders
              (id, user_id, item_type, item_id, item_name, amount_cents, subtotal_cents, total_cents, currency, recurring, status, customer_notes)
             VALUES ($1,$2,'service',$3,$4,$5,$5,$5,'BRL',FALSE,'payment_pending',$6)`,
            [differenceOrderId, current.user_id, `model-change:${orderId}`,
              `Diferença da troca de modelo — ${target.name}`, priceDiffCents,
              `Diferença da troca de modelo do pedido ${current.public_code}`],
          );
          await client.query(
            `INSERT INTO public.invoices
              (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
             VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','loja',NOW() + INTERVAL '3 days')`,
            [differenceInvoiceId, current.user_id, differenceOrderId,
              `FAT-${differenceOrderId.slice(0, 8).toUpperCase()}`,
              `Diferença da troca de modelo — ${target.name}`, priceDiffCents],
          );
          await client.query('COMMIT');
          const checkout = await createStoreCheckoutPreference({
            commercialOrderId: differenceOrderId,
            title: `Diferença da troca de modelo — ${target.name}`,
            totalCents: priceDiffCents,
            customerName: current.customer_name,
            email: current.customer_email,
            baseUrl: appBaseUrl(req),
            returnPath: `/painel/meus-servicos?pedido=${orderId}`,
            idempotencyKey: `model-change-difference-${orderId}-${target.id}`,
          });
          differenceCheckoutUrl = checkout.checkoutUrl;
          if (checkout.checkoutUrl) {
            await client.query(
              `UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1`,
              [differenceOrderId, checkout.preferenceId, checkout.checkoutUrl],
            ).catch(() => undefined);
          }
          differenceNote = 'Modelo trocado mantendo o pagamento original; o cliente paga só a diferença pelo link enviado. A licença avança após o pagamento da diferença.';
        } else {
          await client.query('COMMIT');
          if (priceDiffCents < 0) {
            const partial = await attemptSupplierOrderPartialRefund(client, finalRow, -priceDiffCents);
            differenceNote = partial.refundStatus === 'estornado'
              ? 'Modelo trocado mantendo o pagamento; a diferença foi estornada para o cliente.'
              : 'Modelo trocado mantendo o pagamento; a diferença ficou como estorno manual pendente para a equipe.';
            await client.query(
              `UPDATE public.supplier_orders SET model_change_note = $2, updated_at = NOW() WHERE id = $1`,
              [orderId, differenceNote],
            ).catch(() => undefined);
            finalRow = { ...finalRow, model_change_note: differenceNote };
          } else {
            differenceNote = 'Modelo trocado sem diferença de preço, mantendo o pagamento.';
          }
        }

        await client.query(
          `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Troca de modelo aprovada',$2,'order')`,
          [current.user_id, differenceCheckoutUrl
            ? `Seu modelo foi trocado para ${target.name}. Conclua o pagamento pelo link em Meus Serviços: ${differenceCheckoutUrl}`
            : `Seu modelo foi trocado para ${target.name}. ${differenceNote || ''}`],
        ).catch(() => undefined);

        const refreshed = await client.query(
          `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days, pp.supplier,
                  pp.source AS product_source, pp.source_url AS product_source_url, s.orders_area_url,
                  p.name AS customer_profile_name, p.email AS customer_email, co.checkout_url
           FROM public.supplier_orders so
           JOIN public.partner_products pp ON pp.id = so.partner_product_id
           LEFT JOIN public.suppliers s ON s.source = pp.source
           JOIN public.profiles p ON p.id = so.user_id
           LEFT JOIN public.commercial_orders co ON co.id = so.commercial_order_id
           WHERE so.id = $1`,
          [orderId],
        ).catch(() => ({ rows: [finalRow] }));
        return json(res, 200, {
          order: serializeSupplierOrder(refreshed.rows[0] || finalRow, { admin: true }),
          priceDiffCents,
          differenceCheckoutUrl,
          message: differenceNote,
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    }

    // ===== Domínios, fornecedores, versões do site e exportação =====
    const serializeClientDomain = (row) => {
      const expiresAt = row.expires_at || null;
      const daysToExpire = expiresAt ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000) : null;
      return {
        id: row.id, subdomain: row.subdomain, subdomainUrl: `https://${row.subdomain}.nextia.dev.br`,
        customDomain: row.custom_domain || null, domainStatus: row.domain_status, sslStatus: row.ssl_status,
        registrarRef: row.registrar_ref || null, priceCents: Number(row.price_cents || 0),
        whoisStatus: row.whois_status || null, whoisCheckedAt: row.whois_checked_at || null,
        whoisSource: row.whois_source || null, requestedAt: row.requested_at || null,
        manualNotes: row.manual_notes || null,
        manualTask: row.domain_status === 'aguardando_registro',
        expiresAt, daysToExpire, renewalDue: daysToExpire !== null && daysToExpire <= 30,
        dnsInstructions: row.custom_domain ? [
          { type: 'CNAME', name: 'www', value: `${row.subdomain}.nextia.dev.br` },
          { type: 'A', name: '@', value: 'Apontar para o servidor Nextia (instrução enviada após o registro)' },
        ] : [],
        createdAt: row.created_at, updatedAt: row.updated_at,
      };
    };

    if (url.pathname === '/api/store/my-domain' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver seu domínio.' });
      let result = await client.query(
        'SELECT * FROM public.client_domains WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      if (!result.rows[0]) {
        const site = await ownerSite(client, sessionProfile.id);
        if (site && site.lifecycle_status === 'active') {
          const repaired = await ensureClientSubdomain(client, { userId: sessionProfile.id, site }).catch(() => null);
          if (repaired) result = { rows: [repaired] };
        }
      }
      const domainRow = result.rows[0] || null;
      return json(res, 200, {
        domain: domainRow ? {
          ...serializeClientDomain(domainRow),
          subdomainUrl: domainRow.subdomain ? `https://${domainRow.subdomain}.nextia.dev.br` : null,
        } : null,
      });
    }

    if (url.pathname === '/api/store/my-domain/check' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para consultar domínios.' });
      const body = await readJson(req);
      const check = validateDomainName(body.domain);
      if (!check.ok) return json(res, 400, { error: check.error });
      const settings = await loadDomainSettings(client);
      const priceCents = resolveDomainPriceCents(settings, check.tld) || check.priceCents;
      const taken = await client.query(
        'SELECT id FROM public.client_domains WHERE custom_domain = $1',
        [check.domain],
      ).catch(() => ({ rows: [] }));
      const whois = await checkDomainWhois(check.domain);
      const availability = resolveDomainAvailability({ whoisStatus: whois.status, takenInternally: Boolean(taken.rows[0]) });
      return json(res, 200, {
        domain: check.domain, tld: check.tld, priceCents,
        availability,
        available: availability === 'disponivel',
        whoisStatus: whois.status, whoisSource: taken.rows[0] ? 'nextia' : whois.source,
        whoisCheckedAt: whois.checkedAt,
        etaBusinessDays: settings.etaBusinessDays,
        note: domainAvailabilityNote(availability, settings.etaBusinessDays),
      });
    }

    if (url.pathname === '/api/store/my-domain/order' && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para registrar seu domínio.' });
      if (!requireVerifiedEmail(res, sessionProfile)) return;
      const body = await readJson(req);
      const check = validateDomainName(body.domain);
      if (!check.ok) return json(res, 400, { error: check.error });
      const mpConfig = mercadoPagoConfig();
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const settings = await loadDomainSettings(client);
      check.priceCents = resolveDomainPriceCents(settings, check.tld) || check.priceCents;
      const taken = await client.query('SELECT id FROM public.client_domains WHERE custom_domain = $1', [check.domain]).catch(() => ({ rows: [] }));
      if (taken.rows[0]) return json(res, 409, { error: 'Este domínio já está em uso na Nextia.' });
      // Sem registrador automático: a consulta RDAP barra o que já está
      // registrado; o registro em si é manual, feito pelo Antonio após o
      // pagamento. "Indefinido" não barra — a conferência manual decide.
      const whois = await checkDomainWhois(check.domain);
      if (whois.status === 'registrado') {
        return json(res, 409, { error: 'Este domínio já está registrado (consulta WHOIS/RDAP). Tente outra variação do nome.' });
      }
      let domainRow = (await client.query(
        'SELECT * FROM public.client_domains WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [sessionProfile.id],
      ).catch(() => ({ rows: [] }))).rows[0];
      if (!domainRow) {
        const base = slugifySubdomain(sessionProfile.businessName || sessionProfile.name || check.domain.split('.')[0]);
        let subdomain = base;
        for (let attempt = 0; attempt < 8 && !domainRow; attempt += 1) {
          const inserted = await client.query(
            `INSERT INTO public.client_domains (user_id, subdomain, domain_status, ssl_status)
             VALUES ($1,$2,'subdominio_ativo','automatico') ON CONFLICT (subdomain) DO NOTHING RETURNING *`,
            [sessionProfile.id, subdomain],
          ).catch(() => ({ rows: [] }));
          domainRow = inserted.rows[0] || null;
          // Nome de negócio repetido não pode travar o pedido: depois das
          // variações numeradas, sufixo único garante a reserva.
          subdomain = attempt < 4 ? `${base}-${attempt + 2}` : `${base}-${Date.now().toString(36)}${attempt}`;
        }
        if (!domainRow) return json(res, 500, { error: 'Não foi possível reservar seu subdomínio agora.' });
      }
      const commercialOrderId = randomUUID();
      const invoiceId = randomUUID();
      const isRenewal = domainRow.custom_domain === check.domain;
      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO public.commercial_orders
            (id, user_id, item_type, item_id, item_name, amount_cents, subtotal_cents, total_cents, currency, recurring, status, customer_notes)
           VALUES ($1,$2,'domain',$3,$4,$5,$5,$5,'BRL',FALSE,'payment_pending',$6)`,
          [commercialOrderId, sessionProfile.id, `domain:${check.domain}`,
            isRenewal ? `Renovação de domínio — ${check.domain}` : `Registro de domínio — ${check.domain}`,
            check.priceCents, isRenewal ? 'Renovação anual de domínio' : 'Registro anual de domínio (manual, em nome do cliente)'],
        );
        await client.query(
          `INSERT INTO public.invoices
            (id, user_id, order_id, invoice_number, description, subtotal_cents, total_cents, currency, status, type, due_date)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'BRL','pending','dominio',NOW() + INTERVAL '1 day')`,
          [invoiceId, sessionProfile.id, commercialOrderId, `FAT-${commercialOrderId.slice(0, 8).toUpperCase()}`,
            `Domínio ${check.domain} (1 ano)`, check.priceCents],
        );
        await client.query(
          `UPDATE public.client_domains
           SET custom_domain = $2, price_cents = $3, whois_status = $4, whois_checked_at = $5,
               whois_source = $6, requested_at = NOW(), updated_at = NOW()
           WHERE id = $1`,
          [domainRow.id, check.domain, check.priceCents, whois.status, whois.checkedAt, whois.source],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
      let checkoutUrl = null;
      let preferenceId = null;
      try {
        const baseUrl = appBaseUrl(req);
        const returnUrl = `${baseUrl}/painel/meu-site`;
        const providerResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/checkout/preferences`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpConfig.accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `domain-order-${commercialOrderId}`,
          },
          body: JSON.stringify({
            items: [{ id: `domain:${check.domain}`, title: `Nextia — Domínio ${check.domain} (1 ano)`.slice(0, 120), quantity: 1, unit_price: check.priceCents / 100, currency_id: 'BRL' }],
            payer: { email: sessionProfile.email },
            external_reference: `order:${commercialOrderId}`,
            back_urls: { success: `${returnUrl}?status=success`, failure: `${returnUrl}?status=failure`, pending: `${returnUrl}?status=pending` },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/commerce/webhook`,
          }),
        });
        const providerData = await providerResponse.json().catch(() => ({}));
        if (providerResponse.ok && pickCheckoutUrl(providerData, mpConfig.sandbox)) {
          checkoutUrl = pickCheckoutUrl(providerData, mpConfig.sandbox);
          preferenceId = String(providerData.id);
        }
      } catch (err) {
        console.error('[Domain MP Preference Error]', err.message || err);
      }
      if (!checkoutUrl) {
        await client.query(`UPDATE public.commercial_orders SET status = 'failed', updated_at = NOW() WHERE id = $1`, [commercialOrderId]).catch(() => {});
        return json(res, 502, { error: 'Não foi possível iniciar o pagamento agora. Tente novamente em instantes.' });
      }
      await client.query(
        `UPDATE public.commercial_orders SET provider_reference = $2, checkout_url = $3, updated_at = NOW() WHERE id = $1`,
        [commercialOrderId, preferenceId, checkoutUrl],
      ).catch(() => {});
      return json(res, 201, { checkoutUrl, orderId: commercialOrderId, domain: check.domain, priceCents: check.priceCents, renewal: isRenewal, etaBusinessDays: settings.etaBusinessDays, whoisStatus: whois.status, note: `Após o pagamento, o registro é feito pela equipe Nextia em seu nome, em até ${settings.etaBusinessDays} dia(s) útil(eis).` });
    }

    if (url.pathname === '/api/admin/store/domains' && req.method === 'GET') {
      const result = await client.query(
        `SELECT cd.*, p.name AS user_name, p.email AS user_email
         FROM public.client_domains cd
         LEFT JOIN public.profiles p ON p.id = cd.user_id
         ORDER BY cd.updated_at DESC LIMIT 200`,
      ).catch(() => ({ rows: [] }));
      return json(res, 200, {
        domains: result.rows.map((row) => ({
          ...serializeClientDomain(row),
          userId: row.user_id, userName: row.user_name || null, userEmail: row.user_email || null,
          renewalNoticeSentAt: row.renewal_notice_sent_at || null,
        })),
      });
    }

    const adminDomainMatch = url.pathname.match(/^\/api\/admin\/store\/domains\/([^/]+)$/);
    if (adminDomainMatch && req.method === 'PUT') {
      const body = await readJson(req);
      const status = String(body.domainStatus || '').trim();
      if (!['subdominio_ativo', 'aguardando_registro', 'registrando', 'dns_propagando', 'ativo', 'erro'].includes(status)) {
        return json(res, 400, { error: 'Status de domínio inválido.' });
      }
      const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
      if (body.expiresAt && Number.isNaN(expiresAt.getTime())) return json(res, 400, { error: 'Data de vencimento inválida.' });
      const result = await client.query(
        `UPDATE public.client_domains
         SET domain_status = $2, registrar_ref = COALESCE(NULLIF($3, ''), registrar_ref),
             ssl_status = COALESCE(NULLIF($4, ''), ssl_status),
             expires_at = COALESCE($5, expires_at),
             manual_notes = COALESCE(NULLIF($6, ''), manual_notes), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [adminDomainMatch[1], status, String(body.registrarRef || '').trim(), String(body.sslStatus || '').trim(), expiresAt, String(body.manualNotes || '').trim().slice(0, 1000)],
      ).catch(() => ({ rows: [] }));
      if (!result.rows[0]) return json(res, 404, { error: 'Domínio não encontrado.' });
      return json(res, 200, { domain: serializeClientDomain(result.rows[0]) });
    }

    // Preços de referência e prazo do registro manual de domínios.
    if (url.pathname === '/api/admin/store/domain-settings' && req.method === 'GET') {
      const settings = await loadDomainSettings(client);
      return json(res, 200, { settings });
    }

    if (url.pathname === '/api/admin/store/domain-settings' && req.method === 'PUT') {
      const body = await readJson(req);
      const current = await loadDomainSettings(client);
      const prices = { ...current.pricesCents };
      if (body.pricesCents && typeof body.pricesCents === 'object') {
        for (const [tld, value] of Object.entries(body.pricesCents)) {
          if (!(tld in DOMAIN_TLD_PRICES_CENTS)) return json(res, 400, { error: `Extensão não suportada: ${tld}.` });
          const cents = Math.round(Number(value));
          if (!Number.isInteger(cents) || cents <= 0) return json(res, 400, { error: `Preço inválido para .${tld}. Informe um valor maior que zero.` });
          prices[tld] = cents;
        }
      }
      const etaBusinessDays = body.etaBusinessDays === undefined
        ? current.etaBusinessDays
        : Math.round(Number(body.etaBusinessDays));
      if (!Number.isInteger(etaBusinessDays) || etaBusinessDays < 0 || etaBusinessDays > 60) {
        return json(res, 400, { error: 'Prazo estimado inválido (0 a 60 dias úteis).' });
      }
      const result = await client.query(
        `INSERT INTO public.domain_settings (id, prices_cents, eta_business_days)
         VALUES (1, $1::jsonb, $2)
         ON CONFLICT (id) DO UPDATE SET prices_cents = EXCLUDED.prices_cents,
           eta_business_days = EXCLUDED.eta_business_days, updated_at = NOW()
         RETURNING prices_cents, eta_business_days`,
        [JSON.stringify(prices), etaBusinessDays],
      ).catch(() => ({ rows: [] }));
      if (!result.rows[0]) return json(res, 500, { error: 'Não foi possível salvar a configuração de domínios.' });
      return json(res, 200, { settings: { pricesCents: prices, etaBusinessDays } });
    }

    if (url.pathname === '/api/admin/store/suppliers' && req.method === 'GET') {
      const result = await client.query('SELECT * FROM public.suppliers ORDER BY active DESC, name').catch(() => ({ rows: [] }));
      return json(res, 200, { suppliers: result.rows.map((row) => ({ id: row.id, name: row.name, source: row.source, currency: row.currency, avgLeadDays: Number(row.avg_lead_days || 0), active: Boolean(row.active), notes: row.notes || '', ordersAreaUrl: supplierOrdersAreaUrl(row.source, row.orders_area_url) })) });
    }

    if (url.pathname === '/api/admin/store/suppliers' && req.method === 'POST') {
      const body = await readJson(req);
      const name = String(body.name || '').trim().slice(0, 120);
      const source = String(body.source || '').trim().toLowerCase().slice(0, 60);
      const currency = String(body.currency || 'BRL').trim().toUpperCase();
      if (!name || !source) return json(res, 400, { error: 'Informe nome e fonte do fornecedor.' });
      if (!['BRL', 'USD'].includes(currency)) return json(res, 400, { error: 'Moeda inválida (BRL ou USD).' });
      const result = await client.query(
        `INSERT INTO public.suppliers (name, source, currency, avg_lead_days, active, notes)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [name, source, currency, Math.max(0, Number(body.avgLeadDays) || 0), body.active !== false, String(body.notes || '').trim().slice(0, 500) || null],
      ).catch((err) => { if (String(err.code) === '23505') return { duplicate: true }; throw err; });
      if (result.duplicate) return json(res, 409, { error: 'Já existe um fornecedor com esta fonte.' });
      const row = result.rows[0];
      return json(res, 201, { supplier: { id: row.id, name: row.name, source: row.source, currency: row.currency, avgLeadDays: Number(row.avg_lead_days || 0), active: Boolean(row.active), notes: row.notes || '' } });
    }

    const adminSupplierMatch = url.pathname.match(/^\/api\/admin\/store\/suppliers\/([^/]+)$/);
    if (adminSupplierMatch && req.method === 'PUT') {
      const body = await readJson(req);
      const currency = body.currency === undefined ? null : String(body.currency).trim().toUpperCase();
      if (currency && !['BRL', 'USD'].includes(currency)) return json(res, 400, { error: 'Moeda inválida (BRL ou USD).' });
      const areaValidation = validateSupplierOrderUrl(body.ordersAreaUrl);
      if (!areaValidation.ok) return json(res, 400, { error: areaValidation.error.replace('do pedido no fornecedor', 'da área de pedidos do fornecedor') });
      const result = await client.query(
        `UPDATE public.suppliers
         SET name = COALESCE(NULLIF($2, ''), name), currency = COALESCE($3, currency),
             avg_lead_days = COALESCE($4, avg_lead_days), active = COALESCE($5, active),
             notes = COALESCE($6, notes),
             orders_area_url = CASE WHEN $7::boolean THEN $8 ELSE orders_area_url END,
             updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [adminSupplierMatch[1], String(body.name || '').trim(), currency,
          body.avgLeadDays === undefined ? null : Math.max(0, Number(body.avgLeadDays) || 0),
          body.active === undefined ? null : body.active === true,
          body.notes === undefined ? null : String(body.notes || '').trim().slice(0, 500),
          areaValidation.url !== undefined, areaValidation.url ?? null],
      ).catch(() => ({ rows: [] }));
      if (!result.rows[0]) return json(res, 404, { error: 'Fornecedor não encontrado.' });
      const row = result.rows[0];
      return json(res, 200, { supplier: { id: row.id, name: row.name, source: row.source, currency: row.currency, avgLeadDays: Number(row.avg_lead_days || 0), active: Boolean(row.active), notes: row.notes || '', ordersAreaUrl: supplierOrdersAreaUrl(row.source, row.orders_area_url) } });
    }

    // Etapa de compra no fornecedor (todos os fornecedores, método unificado):
    // após a venda, o Admin compra sob demanda e registra referência/data.
    const adminPurchaseMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)\/purchase$/);
    if (adminPurchaseMatch && req.method === 'PUT') {
      const body = await readJson(req);
      const status = String(body.purchaseStatus || '').trim();
      if (!['pendente', 'comprado', 'entregue'].includes(status)) {
        return json(res, 400, { error: 'Status de compra inválido (pendente, comprado ou entregue).' });
      }
      const ref = String(body.purchaseRef || '').trim().slice(0, 120);
      const note = String(body.purchaseNote || '').trim().slice(0, 500);
      if (status === 'comprado' && !ref) return json(res, 400, { error: 'Informe a referência do pedido no fornecedor.' });
      const urlValidation = validateSupplierOrderUrl(body.supplierOrderUrl);
      if (!urlValidation.ok) return json(res, 400, { error: urlValidation.error });
      const currentResult = await client.query(
        `SELECT so.*, pp.source AS product_source, pp.source_url AS product_source_url, pp.supplier, s.orders_area_url
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         LEFT JOIN public.suppliers s ON s.source = pp.source
         WHERE so.id = $1`,
        [adminPurchaseMatch[1]],
      ).catch(() => ({ rows: [] }));
      const current = currentResult.rows[0];
      if (!current) return json(res, 404, { error: 'Pedido ao fornecedor não encontrado.' });
      // G2: em pedido premium, a etapa de compra espelha a licença e obedece
      // à mesma máquina de estados (pago, sequencial, sem voltar).
      if (current.license_status) {
        const mappedLicense = { pendente: 'pendente', comprado: 'comprada', entregue: 'entregue' }[status];
        if (mappedLicense === 'pendente' && current.license_status !== 'pendente') {
          return json(res, 409, { error: 'A licença já avançou e não pode voltar para pendente.' });
        }
        if (mappedLicense !== 'pendente') {
          const licenseError = validateLicenseTransition({
            from: current.license_status,
            to: mappedLicense,
            paymentStatus: current.payment_status,
            productSource: current.product_source,
            orderStatus: current.status,
          });
          if (licenseError) return json(res, 409, { error: licenseError });
          if (mappedLicense === 'comprada' && !(Number(current.license_cost_brl_cents) > 0)) {
            return json(res, 400, { error: 'Registre a compra da licença na fila Premium com o custo real (R$) antes de marcar como comprado.' });
          }
        }
      } else if (status !== 'pendente' && current.payment_status !== 'pago') {
        return json(res, 409, { error: 'A compra no fornecedor só é registrada com o pagamento confirmado.' });
      }
      const supplierOrderUrl = urlValidation.url === undefined ? current.supplier_order_url : urlValidation.url;
      const purchaseStatusHistory = Array.isArray(current.status_history) ? current.status_history : [];
      const nextPurchaseStatusHistory = status === 'entregue' && current.license_status && current.status !== 'entregue'
        ? [...purchaseStatusHistory, { status: 'entregue', at: new Date().toISOString(), by: 'licenca_entregue' }]
        : purchaseStatusHistory;
      const result = await client.query(
        `UPDATE public.supplier_orders
         SET purchase_status = $2, purchase_ref = NULLIF($3, ''), purchase_note = NULLIF($4, ''),
             status = CASE WHEN $2 = 'entregue' AND license_status IS NOT NULL THEN 'entregue' ELSE status END,
             status_history = $6::jsonb,
             purchase_at = CASE WHEN $2 = 'comprado' THEN COALESCE(purchase_at, NOW()) ELSE purchase_at END,
             supplier_order_url = $5,
             license_status = CASE WHEN license_status IS NOT NULL THEN (CASE $2 WHEN 'comprado' THEN 'comprada' ELSE $2 END) ELSE license_status END,
             license_order_ref = CASE WHEN license_status IS NOT NULL THEN NULLIF($3, '') ELSE license_order_ref END,
             license_purchased_at = CASE WHEN license_status IS NOT NULL AND $2 = 'comprado' THEN COALESCE(license_purchased_at, NOW()) ELSE license_purchased_at END,
             license_note = CASE WHEN license_status IS NOT NULL THEN NULLIF($4, '') ELSE license_note END,
             updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [adminPurchaseMatch[1], status, ref, note, supplierOrderUrl, JSON.stringify(nextPurchaseStatusHistory)],
      ).catch(() => ({ rows: [] }));
      if (!result.rows[0]) return json(res, 404, { error: 'Pedido ao fornecedor não encontrado.' });
      return json(res, 200, { order: serializeSupplierOrder({ ...current, ...result.rows[0] }, { admin: true }) });
    }

    if (url.pathname === '/api/store/my-site/versions' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para ver as versões do seu site.' });
      const result = await client.query(
        'SELECT id, source_type, created_at, reason, template_slug, segment_slug FROM public.site_content_snapshots WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20',
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      return json(res, 200, { versions: result.rows.map((row) => ({ id: row.id, sourceType: row.source_type, createdAt: row.created_at, reason: row.reason || null, templateSlug: row.template_slug || null, segmentSlug: row.segment_slug || null })) });
    }

    const restoreMatch = url.pathname.match(/^\/api\/store\/my-site\/versions\/([^/]+)\/restore$/);
    if (restoreMatch && req.method === 'POST') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para restaurar uma versão.' });
      const snapshotResult = await client.query(
        'SELECT * FROM public.site_content_snapshots WHERE id = $1 AND user_id = $2',
        [restoreMatch[1], sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      const snapshot = snapshotResult.rows[0];
      if (!snapshot) return json(res, 404, { error: 'Versão não encontrada.' });
      const resolved = await resolveClientSite(client, sessionProfile.id).catch(() => null);
      if (!resolved) return json(res, 404, { error: 'Você ainda não tem um site para restaurar.', code: 'NO_SITE' });
      await client.query('BEGIN');
      try {
        await createSiteBackup(client, {
          userId: sessionProfile.id,
          site: resolved.siteInstance || { id: null, business_name: resolved.preview.business_name },
          reason: 'antes_de_restaurar',
        }).catch(() => undefined);
        const restoredContent = snapshot.content || {};
        await client.query(
          `UPDATE public.acquisition_preview_projects
           SET content = $2, template_slug = COALESCE($3, template_slug),
               segment_slug = COALESCE($4, segment_slug), revision = revision + 1, updated_at = NOW()
           WHERE id = $1`,
          [resolved.preview.id, JSON.stringify(restoredContent), snapshot.template_slug || null, snapshot.segment_slug || null],
        );
        if (resolved.siteInstance) {
          // Restore reflete no público: grava na fonte canônica + espelho.
          await client.query(
            `INSERT INTO public.site_content(site_id,content,updated_by) VALUES($1,$2,$3)
             ON CONFLICT(site_id) DO UPDATE SET content=EXCLUDED.content,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
            [resolved.siteInstance.id, JSON.stringify(restoredContent), sessionProfile.id],
          );
          await client.query(
            `UPDATE public.site_instances SET content=$2,
               template_slug=COALESCE($3,template_slug), segment_slug=COALESCE($4,segment_slug),
               content_revision=COALESCE(content_revision,0)+1, updated_at=NOW() WHERE id=$1`,
            [resolved.siteInstance.id, JSON.stringify(restoredContent), snapshot.template_slug || null, snapshot.segment_slug || null],
          );
          await recomputeSiteModules(client, resolved.siteInstance.id);
        }
        await client.query('COMMIT');
      } catch (err) { await client.query('ROLLBACK').catch(() => undefined); throw err; }
      const refreshed = await resolveClientSite(client, sessionProfile.id).catch(() => resolved);
      return json(res, 200, { site: await serializeClientSite(client, refreshed, { userId: sessionProfile.id }) });
    }

    if (url.pathname === '/api/store/my-site/export' && req.method === 'GET') {
      if (!sessionProfile) return json(res, 401, { error: 'Faça login para exportar seus dados.' });
      const resolved = await resolveClientSite(client, sessionProfile.id).catch(() => null);
      const ordersResult = await client.query(
        `SELECT so.public_code, so.product_name_snapshot, so.status, so.payment_status, so.created_at
         FROM public.supplier_orders so WHERE so.user_id = $1 ORDER BY so.created_at DESC LIMIT 100`,
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      const domainResult = await client.query(
        'SELECT subdomain, custom_domain, domain_status, expires_at FROM public.client_domains WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
        [sessionProfile.id],
      ).catch(() => ({ rows: [] }));
      const [exportContacts, exportAddons, exportContract, exportAppointments] = await Promise.all([
        client.query(
          `SELECT ct.name,ct.email,ct.phone,c.subject,c.channel,c.status,c.created_at,
                  (SELECT json_agg(json_build_object('direction',m.direction,'body',m.body,'createdAt',m.created_at) ORDER BY m.created_at)
                   FROM public.site_messages m WHERE m.conversation_id=c.id) AS messages
           FROM public.site_conversations c
           JOIN public.site_contacts ct ON ct.id=c.contact_id
           JOIN public.site_instances si ON si.id=c.site_id
           JOIN public.organizations o ON o.id=si.organization_id
           WHERE o.owner_user_id=$1 ORDER BY c.created_at DESC LIMIT 200`,
          [sessionProfile.id],
        ).catch(() => ({ rows: [] })),
        client.query('SELECT addon_code,addon_name,billing_cycle,amount_cents,status,created_at FROM public.client_addons WHERE user_id=$1 ORDER BY created_at', [sessionProfile.id]).catch(() => ({ rows: [] })),
        client.query('SELECT plan_id,plan_name,status,billing_cycle,monthly_amount_cents,activation_amount_cents,created_at,cancelled_at FROM public.commercial_plan_contracts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5', [sessionProfile.id]).catch(() => ({ rows: [] })),
        client.query(
          `SELECT a.service_name,a.professional_name,a.customer_name,a.customer_phone,a.starts_at,a.status
           FROM public.site_appointments a JOIN public.site_instances si ON si.id=a.site_id
           JOIN public.organizations o ON o.id=si.organization_id
           WHERE o.owner_user_id=$1 ORDER BY a.starts_at DESC LIMIT 200`,
          [sessionProfile.id],
        ).catch(() => ({ rows: [] })),
      ]);
      return json(res, 200, {
        export: {
          exportedAt: new Date().toISOString(),
          site: resolved ? await serializeClientSite(client, resolved, { userId: sessionProfile.id }) : null,
          contacts: exportContacts.rows,
          addons: exportAddons.rows,
          contracts: exportContract.rows,
          appointments: exportAppointments.rows,
          orders: ordersResult.rows.map((row) => ({ code: row.public_code, product: row.product_name_snapshot, status: row.status, paymentStatus: row.payment_status, createdAt: row.created_at })),
          domain: domainResult.rows[0] ? serializeClientDomain(domainResult.rows[0]) : null,
          note: 'Exportação dos seus dados da Nextia (conteúdo do site, contatos/mensagens, agendamentos, add-ons, contrato, pedidos e domínio). Guarde este arquivo: ele é a sua cópia em caso de cancelamento.',
        },
      });
    }

    const adminSupplierArtMatch = url.pathname.match(/^\/api\/admin\/store\/supplier-orders\/([^/]+)\/art$/);
    if (adminSupplierArtMatch && req.method === 'GET') {
      const orderId = adminSupplierArtMatch[1];
      if (!UUID_PATTERN.test(orderId)) return json(res, 404, { error: 'Pedido não encontrado.' });
      const result = await client.query(
        'SELECT art_filename, art_mime, art_data_base64 FROM public.supplier_orders WHERE id = $1',
        [orderId],
      );
      const order = result.rows[0];
      if (!order) return json(res, 404, { error: 'Pedido não encontrado.' });
      if (!order.art_data_base64) return json(res, 404, { error: 'Este pedido não tem arte enviada pelo cliente.' });
      const fileBuffer = Buffer.from(String(order.art_data_base64), 'base64');
      const safeFilename = String(order.art_filename || 'arte').replace(/["\r\n]/g, '').slice(0, 200) || 'arte';
      res.writeHead(200, {
        ...securityHeaders(),
        'Content-Type': STORE_ART_MIME_TYPES.includes(order.art_mime) ? order.art_mime : 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Content-Length': fileBuffer.length,
        'Cache-Control': 'no-store',
      });
      return res.end(fileBuffer);
    }

    if (url.pathname === '/api/admin/store/reports' && req.method === 'GET') {
      const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 30));
      const segmentFilter = String(url.searchParams.get('segment') || '').trim().toLowerCase();
      const segmentByUser = new Map();
      const previewsResult = await client.query(
        `SELECT DISTINCT ON (owner_user_id) owner_user_id, segment_slug
         FROM public.acquisition_preview_projects
         WHERE owner_user_id IS NOT NULL
         ORDER BY owner_user_id, created_at DESC`,
      ).catch(() => ({ rows: [] }));
      for (const row of previewsResult.rows) segmentByUser.set(row.owner_user_id, row.segment_slug);

      const eventsResult = await client.query(
        `SELECT user_id, event_type, COUNT(*)::int AS total FROM public.site_events
         WHERE user_id IS NOT NULL AND created_at >= NOW() - ($1 || ' days')::interval
         GROUP BY user_id, event_type`,
        [days],
      );
      const revenueResult = await client.query(
        `SELECT user_id, COALESCE(SUM(total_cents), 0)::int AS revenue_cents, COUNT(*)::int AS orders
         FROM public.commercial_orders
         WHERE status IN ('paid', 'active') AND created_at >= NOW() - ($1 || ' days')::interval
         GROUP BY user_id`,
        [days],
      );
      const profilesResult = await client.query(
        `SELECT id, name, email FROM public.profiles
         WHERE id = ANY($1)`,
        [[...new Set([...eventsResult.rows.map((row) => row.user_id), ...revenueResult.rows.map((row) => row.user_id)])]],
      ).catch(() => ({ rows: [] }));
      const profileById = new Map(profilesResult.rows.map((row) => [row.id, row]));
      const addonsResult = await client.query(
        `SELECT user_id, COUNT(*)::int AS total FROM public.client_addons WHERE status = 'active' GROUP BY user_id`,
      ).catch(() => ({ rows: [] }));
      const addonsByUser = new Map(addonsResult.rows.map((row) => [row.user_id, Number(row.total)]));
      const contractsResult = await client.query(
        `SELECT DISTINCT ON (user_id) user_id, monthly_amount_cents
         FROM public.commercial_plan_contracts
         WHERE status NOT IN ('failed', 'cancelled')
         ORDER BY user_id, created_at DESC`,
      ).catch(() => ({ rows: [] }));
      const monthlyByUser = new Map(contractsResult.rows.map((row) => [row.user_id, Number(row.monthly_amount_cents)]));

      const emptyCounts = () => ({ visitas: 0, agendamentos: 0, pedidos: 0, contatos: 0, whatsappClicks: 0, revenueCents: 0 });
      const byUser = new Map();
      const ensureUser = (userId) => {
        if (!byUser.has(userId)) byUser.set(userId, emptyCounts());
        return byUser.get(userId);
      };
      const eventField = { visita: 'visitas', agendamento: 'agendamentos', pedido: 'pedidos', contato: 'contatos', whatsapp_click: 'whatsappClicks' };
      for (const row of eventsResult.rows) {
        const field = eventField[row.event_type];
        if (field) ensureUser(row.user_id)[field] += Number(row.total);
      }
      for (const row of revenueResult.rows) ensureUser(row.user_id).revenueCents += Number(row.revenue_cents);

      const totals = emptyCounts();
      const bySegmentMap = new Map();
      const byClient = [];
      for (const [userId, counts] of byUser.entries()) {
        const segmentSlug = segmentByUser.get(userId) || null;
        if (segmentFilter && segmentSlug !== segmentFilter) continue;
        for (const key of Object.keys(totals)) totals[key] += counts[key];
        const segmentKey = segmentSlug || 'sem-segmento';
        if (!bySegmentMap.has(segmentKey)) bySegmentMap.set(segmentKey, { segmentSlug: segmentKey, clients: 0, ...emptyCounts() });
        const segmentTotals = bySegmentMap.get(segmentKey);
        segmentTotals.clients += 1;
        for (const key of Object.keys(emptyCounts())) segmentTotals[key] += counts[key];
        const profile = profileById.get(userId) || {};
        byClient.push({
          userId,
          name: profile.name || '',
          email: profile.email || null,
          segmentSlug,
          visitas: counts.visitas,
          agendamentos: counts.agendamentos,
          pedidos: counts.pedidos,
          contatos: counts.contatos,
          addonsActive: addonsByUser.get(userId) || 0,
          monthlyCents: monthlyByUser.get(userId) || 0,
          revenueCents: counts.revenueCents,
        });
      }
      byClient.sort((a, b) => b.revenueCents - a.revenueCents);

      // M5: a loja mede a loja — pedidos do fornecedor, premium/licenças,
      // cancelamentos, estornos e avaliações no período (antes "pedidos"
      // era site_events e a receita misturava todos os pedidos comerciais).
      const storeTotalExpr = "COALESCE((so.quote->>'saleCents')::int, so.sale_price_cents * so.quantity)";
      const storeByStatusResult = await client.query(
        `SELECT so.status, COUNT(*)::int AS total,
                COALESCE(SUM(${storeTotalExpr}), 0)::int AS total_cents
         FROM public.supplier_orders so
         WHERE so.created_at >= NOW() - ($1 || ' days')::interval
         GROUP BY so.status`,
        [days],
      ).catch(() => ({ rows: [] }));
      const storeAggResult = await client.query(
        `SELECT
           COUNT(*)::int AS orders,
           COUNT(*) FILTER (WHERE so.payment_status = 'pago' AND so.status <> 'cancelado')::int AS paid_orders,
           COALESCE(SUM(${storeTotalExpr}) FILTER (WHERE so.payment_status = 'pago' AND so.status <> 'cancelado'), 0)::int AS revenue_cents,
           COUNT(*) FILTER (WHERE so.status = 'cancelado')::int AS cancellations,
           COUNT(*) FILTER (WHERE so.payment_status = 'estornado')::int AS refunds,
           COUNT(*) FILTER (WHERE so.payment_status = 'pendente_manual')::int AS refunds_pending_manual,
           COUNT(*) FILTER (WHERE pp.source IS NOT NULL)::int AS premium_orders,
           COUNT(*) FILTER (WHERE pp.source IS NOT NULL AND so.payment_status = 'pago')::int AS premium_paid_orders,
           COALESCE(SUM(${storeTotalExpr}) FILTER (WHERE pp.source IS NOT NULL AND so.payment_status = 'pago' AND so.status <> 'cancelado'), 0)::int AS premium_revenue_cents,
           AVG(so.rating) FILTER (WHERE so.rating IS NOT NULL AND so.rating_hidden = FALSE)::float AS avg_rating,
           COUNT(so.rating) FILTER (WHERE so.rating IS NOT NULL AND so.rating_hidden = FALSE)::int AS ratings
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         WHERE so.created_at >= NOW() - ($1 || ' days')::interval`,
        [days],
      ).catch(() => ({ rows: [] }));
      const licenseByStatusResult = await client.query(
        `SELECT license_status, COUNT(*)::int AS total
         FROM public.supplier_orders
         WHERE license_status IS NOT NULL AND created_at >= NOW() - ($1 || ' days')::interval
         GROUP BY license_status`,
        [days],
      ).catch(() => ({ rows: [] }));
      const storeByCategoryResult = await client.query(
        `SELECT pp.category, COUNT(*)::int AS total,
                COALESCE(SUM(${storeTotalExpr}) FILTER (WHERE so.payment_status = 'pago' AND so.status <> 'cancelado'), 0)::int AS revenue_cents
         FROM public.supplier_orders so
         JOIN public.partner_products pp ON pp.id = so.partner_product_id
         WHERE so.created_at >= NOW() - ($1 || ' days')::interval
         GROUP BY pp.category`,
        [days],
      ).catch(() => ({ rows: [] }));
      const favoritesResult = await client.query(
        'SELECT COUNT(*)::int AS total FROM public.partner_store_favorites',
      ).catch(() => ({ rows: [] }));
      const storeAgg = storeAggResult.rows[0] || {};
      const store = {
        orders: Number(storeAgg.orders || 0),
        paidOrders: Number(storeAgg.paid_orders || 0),
        revenueCents: Number(storeAgg.revenue_cents || 0),
        cancellations: Number(storeAgg.cancellations || 0),
        refunds: Number(storeAgg.refunds || 0),
        refundsPendingManual: Number(storeAgg.refunds_pending_manual || 0),
        premiumOrders: Number(storeAgg.premium_orders || 0),
        premiumPaidOrders: Number(storeAgg.premium_paid_orders || 0),
        premiumRevenueCents: Number(storeAgg.premium_revenue_cents || 0),
        avgRating: storeAgg.avg_rating === null || storeAgg.avg_rating === undefined ? null : Number(storeAgg.avg_rating),
        ratings: Number(storeAgg.ratings || 0),
        favorites: Number(favoritesResult.rows[0]?.total || 0),
        byStatus: Object.fromEntries(storeByStatusResult.rows.map((row) => [row.status, {
          total: Number(row.total), totalCents: Number(row.total_cents),
        }])),
        licensesByStatus: Object.fromEntries(licenseByStatusResult.rows.map((row) => [row.license_status, Number(row.total)])),
        byCategory: storeByCategoryResult.rows.map((row) => ({
          category: row.category, total: Number(row.total), revenueCents: Number(row.revenue_cents),
        })),
      };
      // Totais principais passam a medir a loja de verdade.
      totals.pedidos = store.orders;
      totals.revenueCents = store.revenueCents;
      return json(res, 200, {
        periodDays: days,
        totals,
        store,
        bySegment: [...bySegmentMap.values()].sort((a, b) => b.revenueCents - a.revenueCents),
        byClient: byClient.slice(0, 50),
      });
    }

    if (url.pathname === '/api/admin/store/client-addons' && req.method === 'GET') {
      const userId = String(url.searchParams.get('userId') || '').trim();
      const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
      if (!userId && !email) return json(res, 400, { error: 'Informe userId ou email do cliente.' });
      const profileResult = userId
        ? await client.query('SELECT id, name, email FROM public.profiles WHERE id = $1', [userId])
        : await client.query('SELECT id, name, email FROM public.profiles WHERE lower(email) = $1', [email]);
      const profile = profileResult.rows[0];
      if (!profile) return json(res, 404, { error: 'Cliente não encontrado.' });
      const addonsResult = await client.query(
        'SELECT * FROM public.client_addons WHERE user_id = $1 ORDER BY created_at DESC',
        [profile.id],
      );
      const contractResult = await client.query(
        `SELECT * FROM public.commercial_plan_contracts
         WHERE user_id = $1 AND status NOT IN ('failed', 'cancelled')
         ORDER BY created_at DESC LIMIT 1`,
        [profile.id],
      );
      const contract = contractResult.rows[0] || null;
      return json(res, 200, {
        client: { id: profile.id, name: profile.name || '', email: profile.email || null },
        addons: addonsResult.rows.map((row) => serializeClientAddon(row, { admin: true })),
        contract: contract ? {
          id: contract.id,
          planId: contract.plan_id,
          planName: contract.plan_name,
          monthlyAmountCents: Number(contract.monthly_amount_cents),
          planPeriodAmountCents: contract.plan_period_amount_cents === null ? null : Number(contract.plan_period_amount_cents),
          billingCycle: contract.billing_cycle,
          status: contract.status,
          subscriptionId: contract.subscription_id || null,
        } : null,
      });
    }

    const adminClientAddonActionMatch = url.pathname.match(/^\/api\/admin\/store\/client-addons\/([^/]+)\/(pause|resume|cancel)$/);
    if (adminClientAddonActionMatch && req.method === 'POST') {
      const addonId = adminClientAddonActionMatch[1];
      if (!UUID_PATTERN.test(addonId)) return json(res, 404, { error: 'Add-on não encontrado.' });
      await client.query('BEGIN');
      try {
        const changed = await changeClientAddonStatus(client, addonId, adminClientAddonActionMatch[2]);
        await client.query('COMMIT');
        const mpSync = changed.contract
          ? await syncContractSubscriptionAmount(changed.contract, changed.monthlyCents)
          : 'sem_assinatura';
        return json(res, 200, {
          addon: serializeClientAddon(changed.addon, { admin: true }),
          contractMonthlyCents: changed.monthlyCents,
          mpSync,
        });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (err.statusCode) return json(res, err.statusCode, { error: err.message, code: err.code || 'ADDON_ACTION_FAILED' });
        throw err;
      }
    }

    if (url.pathname === '/api/commerce/webhook' && req.method === 'POST') {
      const mpConfig = mercadoPagoConfig();
      const accessToken = mpConfig.accessToken;
      if (!mpConfig.configured) return json(res, 503, { error: mpConfig.configError });
      const body = await readJson(req);
      const resourceId = String(body.data?.id || url.searchParams.get('data.id') || '');
      const eventType = String(body.type || url.searchParams.get('type') || '');
      if (!resourceId || !['payment', 'subscription_preapproval', 'subscription_authorized_payment'].includes(eventType)) return json(res, 200, { status: 'ignored' });
      if (!verifyMercadoPagoSignature(req, resourceId)) {
        return json(res, 401, { error: 'Assinatura do webhook inválida.' });
      }
      const providerEventId = String(body.id || `${eventType}:${resourceId}:${req.headers['x-request-id'] || ''}`);
      const payloadHash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
      const eventInsert = await client.query(
        `INSERT INTO public.provider_webhook_events
          (provider, event_id, event_type, resource_id, payload_hash, payload, status, attempts)
         VALUES ('mercado_pago',$1,$2,$3,$4,$5,'processing',1)
         ON CONFLICT (provider, event_id) DO UPDATE SET
           resource_id=EXCLUDED.resource_id,payload_hash=EXCLUDED.payload_hash,payload=EXCLUDED.payload,
           status='processing',attempts=provider_webhook_events.attempts+1,error_message=NULL
         WHERE provider_webhook_events.status='failed'
         RETURNING id`,
        [providerEventId, eventType, resourceId, payloadHash, JSON.stringify(body)],
      );
      if (!eventInsert.rows[0]) return json(res, 200, { status: 'already_processed' });
      const webhookEventId = eventInsert.rows[0].id;
      // B-02: cobrança recorrente do MP chega como
      // subscription_authorized_payment: busca o authorized_payment,
      // resolve o payment_id e segue com o pagamento real (valor/status).
      let providerData;
      let paymentResourceId = eventType === 'payment' ? resourceId : null;
      let authorizedPreapprovalId = null;
      if (eventType === 'subscription_authorized_payment') {
        const authorizedResponse = await fetchWithTimeout(
          `${mpApiBaseUrl()}/authorized_payments/${encodeURIComponent(resourceId)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!authorizedResponse.ok) {
          await client.query(
            `UPDATE public.provider_webhook_events SET status = 'failed', error_message = $2 WHERE id = $1`,
            [webhookEventId, `Mercado Pago respondeu HTTP ${authorizedResponse.status} em authorized_payments`],
          );
          return json(res, 502, { error: 'Não foi possível validar o evento.' });
        }
        const authorizedData = await authorizedResponse.json();
        authorizedPreapprovalId = authorizedData.preapproval_id ? String(authorizedData.preapproval_id) : null;
        const authorizedPaymentId = authorizedData.payment_id || authorizedData.payment?.id || null;
        if (!authorizedPaymentId) {
          await client.query(`UPDATE public.provider_webhook_events SET status='ignored',processed_at=NOW(),error_message='authorized_payment sem payment_id' WHERE id=$1`, [webhookEventId]);
          return json(res, 200, { status: 'ignored' });
        }
        paymentResourceId = String(authorizedPaymentId);
        const paymentResponse = await fetchWithTimeout(
          `${mpApiBaseUrl()}/v1/payments/${encodeURIComponent(paymentResourceId)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!paymentResponse.ok) {
          await client.query(
            `UPDATE public.provider_webhook_events SET status = 'failed', error_message = $2 WHERE id = $1`,
            [webhookEventId, `Mercado Pago respondeu HTTP ${paymentResponse.status} em payments`],
          );
          return json(res, 502, { error: 'Não foi possível validar o evento.' });
        }
        providerData = await paymentResponse.json();
        if (!providerData.external_reference && authorizedData.external_reference) {
          providerData = { ...providerData, external_reference: authorizedData.external_reference };
        }
      } else {
        const lookupUrl = eventType === 'payment'
          ? `${mpApiBaseUrl()}/v1/payments/${encodeURIComponent(resourceId)}`
          : `${mpApiBaseUrl()}/preapproval/${encodeURIComponent(resourceId)}`;
        const providerResponse = await fetchWithTimeout(lookupUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
        if (!providerResponse.ok) {
          await client.query(
            `UPDATE public.provider_webhook_events SET status = 'failed', error_message = $2 WHERE id = $1`,
            [webhookEventId, `Mercado Pago respondeu HTTP ${providerResponse.status}`],
          );
          return json(res, 502, { error: 'Não foi possível validar o evento.' });
        }
        providerData = await providerResponse.json();
      }
      let externalReference = String(providerData.external_reference || '');
      if (!externalReference && authorizedPreapprovalId) {
        const ownSubLookup = await client.query(
          'SELECT id FROM public.own_service_subscriptions WHERE mp_subscription_id = $1 LIMIT 1',
          [authorizedPreapprovalId],
        ).catch(() => ({ rows: [] }));
        if (ownSubLookup.rows[0]) {
          externalReference = `ownservice:${ownSubLookup.rows[0].id}:subscription`;
        } else {
          const contractLookup = await client.query(
            'SELECT id FROM public.commercial_plan_contracts WHERE subscription_id = $1 LIMIT 1',
            [authorizedPreapprovalId],
          ).catch(() => ({ rows: [] }));
          if (contractLookup.rows[0]) externalReference = `contract:${contractLookup.rows[0].id}:subscription`;
        }
      }
      if (externalReference.startsWith('contract:') && (eventType === 'payment' || eventType === 'subscription_authorized_payment')) {
        const [, contractId, phase] = externalReference.split(':');
        if (phase === 'subscription') {
          const contractLookup = await client.query('SELECT subscription_id FROM public.commercial_plan_contracts WHERE id=$1', [contractId]);
          if (!contractLookup.rows[0]) {
            await client.query(`UPDATE public.provider_webhook_events SET status='ignored',processed_at=NOW(),error_message='Assinatura não encontrada' WHERE id=$1`, [webhookEventId]);
            return json(res, 200, { status: 'ignored' });
          }
          let nextBillingAt = null;
          if (contractLookup.rows[0].subscription_id) {
            const subscriptionLookup = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval/${encodeURIComponent(contractLookup.rows[0].subscription_id)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
            if (subscriptionLookup.ok) nextBillingAt = (await subscriptionLookup.json()).next_payment_date || null;
          }
          await client.query('BEGIN');
          try {
            const outcome = await syncRecurringPayment(client, { contractId, resourceId: paymentResourceId || resourceId, providerEventId, providerData, nextBillingAt });
            await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW(),error_message=NULL WHERE id=$1`, [webhookEventId]);
            await client.query('COMMIT');
            return json(res, 200, { status: outcome.duplicate ? 'already_processed' : outcome.renewed ? 'renewed' : 'payment_failed' });
          } catch (error) {
            await client.query('ROLLBACK');
            await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message=$2 WHERE id=$1`, [webhookEventId, String(error.message || error).slice(0, 1000)]).catch(() => undefined);
            throw error;
          }
        }
        if (phase !== 'activation') {
          await client.query(`UPDATE public.provider_webhook_events SET status='ignored',processed_at=NOW() WHERE id=$1`, [webhookEventId]);
          return json(res, 200, { status: 'ignored' });
        }
        if (providerData.status !== 'approved') {
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW() WHERE id=$1`, [webhookEventId]);
          return json(res, 200, { status: 'pending' });
        }
        const contractResult = await client.query(
          `SELECT c.*, p.email AS customer_email FROM public.commercial_plan_contracts c
           JOIN public.profiles p ON p.id = c.user_id WHERE c.id = $1`, [contractId],
        );
        const contract = contractResult.rows[0];
        if (!contract) {
          await client.query(`UPDATE public.provider_webhook_events SET status='ignored',processed_at=NOW(),error_message='Contrato não encontrado' WHERE id=$1`, [webhookEventId]);
          return json(res, 200, { status: 'ignored' });
        }
        if (providerData.currency_id !== 'BRL' || Math.round(Number(providerData.transaction_amount) * 100) !== contract.activation_amount_cents) {
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message='Valor de ativação divergente' WHERE id=$1`, [webhookEventId]);
          throw new Error('Valor de ativação divergente.');
        }
        if (contract.status !== 'activation_pending') {
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW() WHERE id=$1`, [webhookEventId]);
          return json(res, 200, { status: 'already_processed' });
        }
        const protocol = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
        const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${protocol}://${host}`;
        const subscriptionResponse = await fetchWithTimeout(`${mpApiBaseUrl()}/preapproval`, {
          method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `nextia-subscription-${contractId}` },
          body: JSON.stringify({ reason: contract.plan_name, external_reference: `contract:${contractId}:subscription`, payer_email: contract.customer_email, back_url: `${baseUrl}/checkout?status=subscription&contract=${contractId}`, notification_url: `${baseUrl}/api/commerce/webhook`, auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: contract.monthly_amount_cents / 100, currency_id: 'BRL' } }),
        });
        const subscription = await subscriptionResponse.json();
        if (!subscriptionResponse.ok || !pickCheckoutUrl(subscription, mpConfig.sandbox)) {
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message='Falha ao criar assinatura após ativação' WHERE id=$1`, [webhookEventId]);
          throw new Error('Falha ao criar assinatura após ativação.');
        }
        await client.query('BEGIN');
        try {
          await client.query(
            `UPDATE public.commercial_plan_contracts SET status = 'subscription_pending', activation_payment_id = $2,
               subscription_id = $3, subscription_checkout_url = $4, version=version+1,updated_at = NOW() WHERE id = $1`,
            [contractId, resourceId, String(subscription.id), pickCheckoutUrl(subscription, mpConfig.sandbox)],
          );
          await client.query(
            `INSERT INTO public.subscription_events(subscription_id,event_type,from_status,to_status,provider_event_id,provider_resource_id,metadata)
             VALUES($1,'subscription.activation_paid',$2,'subscription_pending',$3,$4,$5)
             ON CONFLICT(subscription_id,provider_event_id,event_type) WHERE provider_event_id IS NOT NULL DO NOTHING`,
            [contractId, contract.status, providerEventId, resourceId, JSON.stringify({ amountCents: contract.activation_amount_cents, currency: 'BRL' })],
          );
          await client.query(
            `INSERT INTO public.outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key)
             VALUES('subscription',$1,'subscription.activation_paid',$2,$3) ON CONFLICT(idempotency_key) DO NOTHING`,
            [contractId, JSON.stringify({ subscriptionId: contractId, customerId: contract.user_id }), `subscription.activation_paid:${providerEventId}`],
          );
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW(),error_message=NULL WHERE id=$1`, [webhookEventId]);
          await client.query('COMMIT');
          return json(res, 200, { status: 'activation_confirmed' });
        } catch (error) {
          await client.query('ROLLBACK');
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message=$2 WHERE id=$1`, [webhookEventId, String(error.message || error).slice(0, 1000)]).catch(() => undefined);
          throw error;
        }
      }
      if (externalReference.startsWith('contract:') && eventType === 'subscription_preapproval') {
        const [, contractId, phase] = externalReference.split(':');
        if (phase !== 'subscription') {
          await client.query(`UPDATE public.provider_webhook_events SET status='ignored',processed_at=NOW() WHERE id=$1`, [webhookEventId]);
          return json(res, 200, { status: 'ignored' });
        }
        const active = providerData.status === 'authorized';
        await client.query('BEGIN');
        try {
          const syncResult = await syncProviderSubscription(client, { contractId, resourceId, providerEventId, providerData });
          const contract = syncResult.contract;
          if (active && contract) {
            const quotaMap = { start: 1, pro: 2, business: 4 };
            const quota = quotaMap[contract.plan_id] || 1;
            const projectResult = await client.query(
              `INSERT INTO public.projects
                (user_id, name, segment, status, plan, monthly_fee, activation_fee,
                 estimated_delivery, requests_remaining, requests_total, source_contract_id)
               VALUES ($1,$2,'Geral','aguardando-briefing',$3,$4,$5,NOW() + INTERVAL '14 days',$6,$6,$7)
               ON CONFLICT (source_contract_id) WHERE source_contract_id IS NOT NULL DO NOTHING
               RETURNING id`,
              [contract.user_id, `Projeto ${contract.plan_name}`, contract.plan_name.replace(/^Nextia\s+/i, ''),
                contract.monthly_amount_cents / 100, contract.activation_amount_cents / 100, quota, contract.id],
            );
            if (projectResult.rows[0]) {
              const projectId = projectResult.rows[0].id;
              const milestones = [
                ['Briefing recebido', 'Formulário e materiais recebidos.', 0, 2],
                ['Design aprovado', 'Estrutura visual aprovada.', 1, 5],
                ['Desenvolvimento', 'Construção e integrações.', 2, 10],
                ['Revisão do cliente', 'Validação antes da publicação.', 3, 12],
                ['Publicação', 'Publicação no domínio contratado.', 4, 14],
              ];
              for (const [title, description, position, days] of milestones) {
                await client.query(
                  `INSERT INTO public.milestones(project_id,title,description,position,estimated_at)
                   VALUES ($1,$2,$3,$4,NOW() + ($5 || ' days')::interval)`,
                  [projectId, title, description, position, days],
                );
              }
              await client.query(
                `INSERT INTO public.notifications(user_id,title,message,type)
                 VALUES ($1,'Plano ativado',$2,'project')`,
                [contract.user_id, `${contract.plan_name} foi ativado. Preencha o briefing para iniciar o projeto.`],
              );
            }
          }
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW(),error_message=NULL WHERE id=$1`, [webhookEventId]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message=$2 WHERE id=$1`, [webhookEventId, String(error.message || error).slice(0, 1000)]).catch(() => undefined);
          throw error;
        }
        return json(res, 200, { status: active ? 'active' : 'pending' });
      }
      if (externalReference.startsWith('addon:')) {
        // Assinatura própria de add-on mensal avulso.
        const [, addonId] = externalReference.split(':');
        try {
          await client.query('BEGIN');
          const addon = (await client.query(
            'SELECT * FROM public.client_addons WHERE id=$1 FOR UPDATE', [addonId],
          ).catch(() => ({ rows: [] }))).rows[0];
          if (!addon) {
            await client.query(`UPDATE public.provider_webhook_events SET status='ignored',processed_at=NOW() WHERE id=$1`, [webhookEventId]);
            await client.query('COMMIT');
            return json(res, 200, { status: 'ignored' });
          }
          const providerStatus = String(providerData.status || '').toLowerCase();
          let outcome = 'processed';
          if (eventType === 'subscription_preapproval') {
            if (providerStatus === 'authorized' && addon.status !== 'cancelled') {
              await client.query(
                `UPDATE public.client_addons SET authorized_at=COALESCE(authorized_at,NOW()),
                   status=CASE WHEN status IN ('suspenso','aguardando_autorizacao') THEN 'active' ELSE status END,
                   next_billing_at=COALESCE($2::timestamptz,next_billing_at), updated_at=NOW() WHERE id=$1`,
                [addon.id, providerData.next_payment_date || null],
              );
              const refreshed = (await client.query('SELECT * FROM public.client_addons WHERE id=$1', [addon.id])).rows[0];
              await applyAddonEffect(client, { userId: addon.user_id, addonCode: addon.addon_code, clientStatus: refreshed.status, clientAddonId: addon.id, addonName: addon.addon_name });
              outcome = 'authorized';
            } else if (['paused', 'cancelled'].includes(providerStatus)) {
              const toStatus = providerStatus === 'cancelled' ? 'cancelled' : 'suspenso';
              await client.query(
                `UPDATE public.client_addons SET status=$2,
                   cancelled_at=CASE WHEN $2='cancelled' THEN NOW() ELSE cancelled_at END, updated_at=NOW()
                 WHERE id=$1 AND status<>'cancelled'`,
                [addon.id, toStatus],
              );
              await applyAddonEffect(client, { userId: addon.user_id, addonCode: addon.addon_code, clientStatus: toStatus, clientAddonId: addon.id, addonName: addon.addon_name });
              outcome = toStatus;
            }
          } else if (paymentResourceId) {
            const amountCents = Math.round(Number(providerData.transaction_amount || 0) * 100);
            if (providerStatus === 'approved' && amountCents === Number(addon.amount_cents)) {
              await client.query(
                `UPDATE public.client_addons SET status='active', authorized_at=COALESCE(authorized_at,NOW()),
                   current_period_end=NOW()+INTERVAL '30 days', next_billing_at=NOW()+INTERVAL '30 days', updated_at=NOW()
                 WHERE id=$1`,
                [addon.id],
              );
              await applyAddonEffect(client, { userId: addon.user_id, addonCode: addon.addon_code, clientStatus: 'active', clientAddonId: addon.id, addonName: addon.addon_name });
              outcome = 'renewed';
            } else {
              await client.query(
                `UPDATE public.client_addons SET status='suspenso',updated_at=NOW() WHERE id=$1 AND status='active'`,
                [addon.id],
              );
              await applyAddonEffect(client, { userId: addon.user_id, addonCode: addon.addon_code, clientStatus: 'suspenso', clientAddonId: addon.id, addonName: addon.addon_name });
              await client.query(
                `INSERT INTO public.notifications(user_id,title,message,type) VALUES ($1,'Mensalidade do add-on não confirmada',$2,'payment')`,
                [addon.user_id, `A cobrança de ${addon.addon_name || addon.addon_code} não foi confirmada e o add-on foi suspenso. Verifique o pagamento no Mercado Pago.`],
              ).catch(() => undefined);
              outcome = 'payment_failed';
            }
          }
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW(),error_message=NULL WHERE id=$1`, [webhookEventId]);
          await client.query('COMMIT');
          return json(res, 200, { status: outcome });
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message=$2 WHERE id=$1`, [webhookEventId, String(error.message || error).slice(0, 1000)]).catch(() => undefined);
          throw error;
        }
      }
      if (externalReference.startsWith('ownservice:')) {
        // Assinatura de serviço próprio recorrente: autorização/pausa/
        // cancelamento do preapproval e pagamentos de renovação.
        const [, ownSubscriptionId] = externalReference.split(':');
        try {
          await client.query('BEGIN');
          const syncResult = await syncOwnServiceSubscription(client, {
            subscriptionId: ownSubscriptionId,
            providerData,
            paymentId: paymentResourceId,
          });
          await client.query(`UPDATE public.provider_webhook_events SET status='processed',processed_at=NOW(),error_message=NULL WHERE id=$1`, [webhookEventId]);
          await client.query('COMMIT');
          return json(res, 200, { status: syncResult.status || 'processed' });
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          await client.query(`UPDATE public.provider_webhook_events SET status='failed',error_message=$2 WHERE id=$1`, [webhookEventId, String(error.message || error).slice(0, 1000)]).catch(() => undefined);
          throw error;
        }
      }
      if (!externalReference.startsWith('order:')) {
        await client.query(`UPDATE public.provider_webhook_events SET status = 'ignored', processed_at = NOW() WHERE id = $1`, [webhookEventId]);
        return json(res, 200, { status: 'ignored' });
      }
      try {
        const outcome = await processOrderPayment(client, { providerData, resourceId: paymentResourceId || resourceId, eventType: 'payment', externalReference });
        await client.query(
          `UPDATE public.provider_webhook_events SET status = $2, processed_at = NOW(), error_message = $3 WHERE id = $1`,
          [webhookEventId, outcome.status === 'ignored' ? 'ignored' : 'processed', outcome.reason === 'order_not_found' ? 'Pedido não encontrado' : null],
        );
        if (outcome.approved) {
          const protocol = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
          const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
          const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${protocol}://${host}`;
          await ensureOrderSubscription(client, { orderId: externalReference.slice(6), baseUrl })
            .catch((subError) => console.error('[MP Subscription] ensureOrderSubscription falhou (reconciliação tentará de novo):', subError.message || subError));
          await ensureOwnServiceSubscription(client, { commercialOrderId: externalReference.slice(6), baseUrl })
            .catch((subError) => console.error('[Own Service MP Subscription] falhou (reconciliação tentará de novo):', subError.message || subError));
          await ensureAddonSubscription(client, { orderId: externalReference.slice(6), baseUrl })
            .catch((subError) => console.error('[Addon MP Subscription] falhou (reconciliação tentará de novo):', subError.message || subError));
        }
        return json(res, 200, { status: outcome.status === 'already_processed' ? 'already_processed' : outcome.status, engagementId: outcome.engagementId || null, ...(outcome.refunded ? { refunded: true, refundStatus: outcome.refundStatus || null } : {}) });
      } catch (err) {
        await client.query(
          `UPDATE public.provider_webhook_events SET status = 'failed', error_message = $2 WHERE id = $1`,
          [webhookEventId, String(err.message || err).slice(0, 1000)],
        ).catch(() => undefined);
        throw err;
      }
    }
    return json(res, 405, { error: 'Método não permitido.' });
  } catch (error) {
    if (error?.statusCode) {
      return json(res, error.statusCode, { error: error.message, code: error.code || 'REQUEST_ERROR' });
    }
    throw error;
  } finally {
    await client.end();
  }
}

function secureTextEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''));
  const rightBuffer = Buffer.from(String(right || ''));
  return leftBuffer.length > 0
    && leftBuffer.length === rightBuffer.length
    && timingSafeEqual(leftBuffer, rightBuffer);
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function appBaseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
  const host = forwardedHost || req.headers.host || 'localhost:3000';
  return `${protocol}://${host}`;
}

async function sendSupportTicketEmail({ email, message, name, subject, trackingLink, ticketId }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) return;

  const response = await fetchWithTimeout('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || 'Nextia Suporte <suporte@nextia.dev.br>',
      to: [email],
      subject: `Suporte Nextia: Chamado criado (#${ticketId.slice(0, 8)})`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #5B4FE9;">Ola, ${escapeHtml(name)}!</h2>
          <p>Recebemos sua solicitacao de suporte.</p>
          <div style="background: #f9fafb; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Assunto:</strong> ${escapeHtml(subject)}</p>
            <p><strong>Mensagem:</strong> ${escapeHtml(message)}</p>
          </div>
          <p><a href="${escapeHtml(trackingLink)}">Acompanhar chamado</a></p>
        </div>
      `,
    }),
  });

  if (!response.ok) {
    console.error(`Resend returned HTTP ${response.status} while creating support ticket`);
  }
}

async function sendPasswordResetEmail({ email, name, resetLink }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) return;

  const response = await fetchWithTimeout('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || 'Nextia Suporte <suporte@nextia.dev.br>',
      to: [email],
      subject: 'Nextia — Redefinição de Senha',
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #5B4FE9;">Olá, ${escapeHtml(name || 'Cliente')}!</h2>
          <p>Recebemos uma solicitação para redefinir a senha da sua conta no Nextia.</p>
          <p>Clique no botão abaixo para cadastrar uma nova senha (link válido por 1 hora):</p>
          <div style="margin: 30px 0;">
            <a href="${escapeHtml(resetLink)}" style="background-color: #5B4FE9; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Redefinir Minha Senha</a>
          </div>
          <p style="color: #666; font-size: 12px;">Se você não solicitou a alteração, por favor ignore este e-mail.</p>
        </div>
      `,
    }),
  });

  if (!response.ok) {
    console.error(`Resend returned HTTP ${response.status} while sending password reset email`);
  }
}

const supportApiMethods = new Map([
  ['/api/admin/technicians', 'GET'],
  ['/api/admin/technicians/detail', 'GET'],
  ['/api/admin/technicians/save', 'POST'],
  ['/api/admin/users/create', 'POST'],
  ['/api/admin/technical-services/create', 'POST'],
  ['/api/admin/technical-tickets/create', 'POST'],
  ['/api/admin/support-ticket/delete', 'POST'],
  ['/api/technician/profile', 'GET'],
  ['/api/technician/availability', 'POST'],
  ['/api/technician/operations', 'GET'],
  ['/api/technician/ticket-action', 'POST'],
  ['/api/technician/calendar', 'POST'],
  ['/api/technician/service-order', 'POST'],
  ['/api/technician/service-orders', 'GET'],
  ['/api/technician/service-order/detail', 'GET'],
  ['/api/technician/service-order/action', 'POST'],
  ['/api/technician/time-entry', 'POST'],
  ['/api/technician/notifications/read', 'POST'],
  ['/api/client/technical-overview', 'GET'],
  ['/api/client/service-order', 'GET'],
  ['/api/client/ticket-review', 'POST'],
  ['/api/client/part-approval', 'POST'],
  ['/api/admin/service-orders', 'GET'],
  ['/api/admin/service-order/detail', 'GET'],
  ['/api/admin/technical-analytics', 'GET'],
  ['/api/admin/technician-governance', 'POST'],
  ['/api/admin/technician-governance-data', 'GET'],
  ['/api/service-requests', 'POST'],
  ['/api/support/create-ticket', 'POST'],
  ['/api/support/list-tickets', 'GET'],
  ['/api/support/get-ticket', 'GET'],
  ['/api/support/reply-ticket', 'POST'],
  ['/api/admin/list-support-tickets', 'GET'],
  ['/api/admin/support-ai/settings', 'GET'],
  ['/api/admin/support-ai/settings/update', 'POST'],
  ['/api/admin/support-ticket/ai-pause', 'POST'],
  ['/api/admin/support-ticket/ai-suggestion', 'POST'],
  ['/api/admin/update-ticket-status', 'POST'],
  ['/api/admin/assign-support-ticket', 'POST'],
  ['/api/admin/ticket-assignment-options', 'GET'],
  ['/api/technician/tickets', 'GET'],
  ['/api/technician/update-ticket', 'POST'],
  ['/api/technician/resources', 'GET'],
  ['/api/technician/equipment', 'GET'],
  ['/api/admin/technical-resources', 'GET'],
  ['/api/admin/technical-resources/save', 'POST'],
  ['/api/admin/technical-resources/delete', 'POST'],
  ['/api/admin/equipment', 'GET'],
  ['/api/admin/equipment/save', 'POST'],
  ['/api/admin/equipment/delete', 'POST'],
  ['/api/client/equipment', 'GET'],
  ['/api/admin/backup/create', 'POST'],
  ['/api/admin/backup/export', 'POST'],
  ['/api/admin/backup/list', 'GET'],
  ['/api/admin/backup/download', 'GET'],
  ['/api/admin/backup/download-file', 'GET'],
  ['/api/admin/backup/restore', 'POST'],
  ['/api/admin/backup/rollback', 'POST'],
  ['/api/admin/backup/delete', 'POST'],
  ['/api/admin/backup/logs', 'GET'],
  ['/api/admin/users', 'GET'],
  ['/api/admin/permissions/users', 'GET'],
  ['/api/admin/permissions/users/update', 'POST'],
  ['/api/admin/update-user', 'POST'],
  ['/api/admin/update-user-password', 'POST'],
  ['/api/admin/delete-item', 'POST'],
]);

async function handleSupportApi(req, res, url) {
  const expectedMethod = supportApiMethods.get(url.pathname);
  if (!expectedMethod) return json(res, 404, { error: 'API route not found' });
  if (req.method !== expectedMethod) return json(res, 405, { error: 'Method not allowed' });

  const client = dbClient();
  await client.connect();
  try {
    await ensureCommercialCatalogSchema(client);
    await ensureSupportSchema(client);

    if (url.pathname === '/api/admin/technicians') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const [technicians, specialties, services] = await Promise.all([
        client.query(`SELECT p.id AS user_id,p.name,p.email,p.phone,p.company,
          tp.id AS profile_id,tp.phone_secondary,tp.avatar,tp.professional_title,tp.bio,tp.technical_level,tp.employment_status,tp.availability_status,
          tp.accepts_remote,tp.accepts_onsite,tp.max_simultaneous_tickets,tp.home_city,tp.home_state,tp.service_radius_km,tp.service_cities,tp.notes,tp.created_at,tp.updated_at,
          COALESCE((SELECT json_agg(s.specialty_id) FROM public.technician_profile_specialties s WHERE s.technician_profile_id=tp.id),'[]') AS specialties,
          COALESCE((SELECT json_agg(a.service_slug) FROM public.technician_authorized_services a WHERE a.technician_profile_id=tp.id),'[]') AS authorized_services,
          COALESCE((SELECT json_agg(json_build_object('id',h.id,'weekday',h.weekday,'start_time',h.start_time,'end_time',h.end_time) ORDER BY h.weekday,h.start_time) FROM public.technician_working_hours h WHERE h.technician_profile_id=tp.id),'[]') AS working_hours,
          COALESCE((SELECT json_agg(json_build_object('id',o.id,'starts_at',o.starts_at,'ends_at',o.ends_at,'reason',o.reason) ORDER BY o.starts_at) FROM public.technician_time_off o WHERE o.technician_profile_id=tp.id AND o.ends_at>=NOW()),'[]') AS time_off,
          (SELECT COUNT(*)::int FROM public.support_tickets t WHERE t.assigned_technician_id=p.id AND t.status<>'fechado') AS active_tickets
          FROM public.profiles p LEFT JOIN public.technician_profiles tp ON tp.user_id=p.id WHERE p.role='technician' ORDER BY p.name`),
        client.query(`SELECT id,name FROM public.technician_specialties WHERE active=TRUE ORDER BY sort_order,name`),
        client.query(`SELECT slug,name,category FROM public.commercial_services WHERE active=TRUE ORDER BY sort_order,name`),
      ]);
      return json(res,200,{technicians:technicians.rows,specialties:specialties.rows,services:services.rows});
    }

    if (url.pathname === '/api/admin/technicians/detail') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const userId = String(url.searchParams.get('userId') || '');
      if (!UUID_PATTERN.test(userId)) return json(res, 400, { error: 'Usuário técnico inválido.' });
      const [technician, specialties, services, tickets] = await Promise.all([
        client.query(`SELECT p.id AS user_id,p.name,p.email,p.phone,p.company,
          tp.id AS profile_id,tp.phone_secondary,tp.avatar,tp.professional_title,tp.bio,tp.technical_level,tp.employment_status,tp.availability_status,
          tp.accepts_remote,tp.accepts_onsite,tp.max_simultaneous_tickets,tp.home_city,tp.home_state,tp.service_radius_km,tp.service_cities,tp.notes,tp.created_at,tp.updated_at,
          COALESCE((SELECT json_agg(s.specialty_id) FROM public.technician_profile_specialties s WHERE s.technician_profile_id=tp.id),'[]') AS specialties,
          COALESCE((SELECT json_agg(a.service_slug) FROM public.technician_authorized_services a WHERE a.technician_profile_id=tp.id),'[]') AS authorized_services,
          COALESCE((SELECT json_agg(json_build_object('id',h.id,'weekday',h.weekday,'start_time',h.start_time,'end_time',h.end_time) ORDER BY h.weekday,h.start_time) FROM public.technician_working_hours h WHERE h.technician_profile_id=tp.id),'[]') AS working_hours,
          COALESCE((SELECT json_agg(json_build_object('id',o.id,'starts_at',o.starts_at,'ends_at',o.ends_at,'reason',o.reason) ORDER BY o.starts_at) FROM public.technician_time_off o WHERE o.technician_profile_id=tp.id AND o.ends_at>=NOW()),'[]') AS time_off,
          (SELECT COUNT(*)::int FROM public.support_tickets t WHERE t.assigned_technician_id=p.id AND t.status<>'fechado') AS active_tickets
          FROM public.profiles p LEFT JOIN public.technician_profiles tp ON tp.user_id=p.id WHERE p.id=$1 AND p.role='technician'`,[userId]),
        client.query(`SELECT id,name FROM public.technician_specialties WHERE active=TRUE ORDER BY sort_order,name`),
        client.query(`SELECT slug,name,category FROM public.commercial_services WHERE active=TRUE ORDER BY sort_order,name`),
        client.query(`SELECT id,subject,name,company,priority,status,created_at,started_at,resolved_at FROM public.support_tickets WHERE assigned_technician_id=$1 ORDER BY created_at DESC LIMIT 100`,[userId]),
      ]);
      if(!technician.rows[0]) return json(res,404,{error:'Técnico não encontrado.'});
      return json(res,200,{technician:technician.rows[0],specialties:specialties.rows,services:services.rows,tickets:tickets.rows});
    }

    if (url.pathname === '/api/admin/technicians/save') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const body=await readJson(req); const userId=String(body.userId||'');
      if(!UUID_PATTERN.test(userId)) return json(res,400,{error:'Usuário técnico inválido.'});
      const levels=['JUNIOR','PLENO','SENIOR','SPECIALIST']; const employment=['ACTIVE','INACTIVE','ON_LEAVE'];
      const availability=['AVAILABLE','BUSY','ON_ROUTE','IN_SERVICE','BREAK','ABSENT','OFFLINE','INACTIVE'];
      const maxTickets=Number(body.maxSimultaneousTickets||4);
      if(!Number.isInteger(maxTickets)||maxTickets<1||maxTickets>100) return json(res,400,{error:'Capacidade de chamados inválida.'});
      let transactionStarted=false;
      try {
        const user=await client.query(`SELECT id FROM public.profiles WHERE id=$1 AND role='technician'`,[userId]);
        if(!user.rows[0]) return json(res,400,{error:'Usuário técnico inválido.'});
        await client.query('BEGIN');transactionStarted=true;
        const saved=await client.query(`INSERT INTO public.technician_profiles(user_id,phone_secondary,avatar,professional_title,bio,technical_level,employment_status,availability_status,accepts_remote,accepts_onsite,max_simultaneous_tickets,home_city,home_state,service_radius_km,service_cities,notes)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
          ON CONFLICT(user_id) DO UPDATE SET phone_secondary=EXCLUDED.phone_secondary,avatar=EXCLUDED.avatar,professional_title=EXCLUDED.professional_title,bio=EXCLUDED.bio,technical_level=EXCLUDED.technical_level,employment_status=EXCLUDED.employment_status,availability_status=EXCLUDED.availability_status,accepts_remote=EXCLUDED.accepts_remote,accepts_onsite=EXCLUDED.accepts_onsite,max_simultaneous_tickets=EXCLUDED.max_simultaneous_tickets,home_city=EXCLUDED.home_city,home_state=EXCLUDED.home_state,service_radius_km=EXCLUDED.service_radius_km,service_cities=EXCLUDED.service_cities,notes=EXCLUDED.notes,updated_at=NOW() RETURNING *`,
          [userId,String(body.phoneSecondary||'').trim()||null,String(body.avatar||'').trim()||null,String(body.professionalTitle||'').trim()||null,String(body.bio||'').trim()||null,levels.includes(body.technicalLevel)?body.technicalLevel:'JUNIOR',employment.includes(body.employmentStatus)?body.employmentStatus:'ACTIVE',availability.includes(body.availabilityStatus)?body.availabilityStatus:'OFFLINE',body.acceptsRemote!==false,body.acceptsOnsite===true,maxTickets,String(body.homeCity||'').trim()||null,String(body.homeState||'').trim().toUpperCase().slice(0,2)||null,body.serviceRadiusKm===''||body.serviceRadiusKm==null?null:Number(body.serviceRadiusKm),(Array.isArray(body.serviceCities)?body.serviceCities:[]).map(String),String(body.notes||'').trim()||null]);
        const profileId=saved.rows[0].id;
        await Promise.all([client.query('DELETE FROM public.technician_profile_specialties WHERE technician_profile_id=$1',[profileId]),client.query('DELETE FROM public.technician_authorized_services WHERE technician_profile_id=$1',[profileId]),client.query('DELETE FROM public.technician_working_hours WHERE technician_profile_id=$1',[profileId]),client.query('DELETE FROM public.technician_time_off WHERE technician_profile_id=$1',[profileId])]);
        for(const id of Array.isArray(body.specialties)?body.specialties:[]) await client.query('INSERT INTO public.technician_profile_specialties(technician_profile_id,specialty_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[profileId,id]);
        for(const slug of Array.isArray(body.authorizedServices)?body.authorizedServices:[]) await client.query('INSERT INTO public.technician_authorized_services(technician_profile_id,service_slug) VALUES($1,$2) ON CONFLICT DO NOTHING',[profileId,slug]);
        for(const h of Array.isArray(body.workingHours)?body.workingHours:[]) if(Number.isInteger(Number(h.weekday))&&h.startTime&&h.endTime) await client.query('INSERT INTO public.technician_working_hours(technician_profile_id,weekday,start_time,end_time) VALUES($1,$2,$3,$4)',[profileId,Number(h.weekday),h.startTime,h.endTime]);
        for(const o of Array.isArray(body.timeOff)?body.timeOff:[]) if(o.startsAt&&o.endsAt) await client.query('INSERT INTO public.technician_time_off(technician_profile_id,starts_at,ends_at,reason) VALUES($1,$2,$3,$4)',[profileId,o.startsAt,o.endsAt,String(o.reason||'').trim()||null]);
        await client.query('COMMIT');transactionStarted=false; return json(res,200,{profile:saved.rows[0]});
      } catch(error){const incidentId=randomUUID();if(transactionStarted){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('[ADMIN_TECHNICIAN_SAVE_ROLLBACK]',incidentId,rollbackError);}}console.error('[ADMIN_TECHNICIAN_SAVE]',incidentId,error);return json(res,500,{error:`Não foi possível salvar o técnico. Código: ${incidentId}`,incidentId});}
    }

    if (url.pathname === '/api/admin/users/create') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});const body=await readJson(req);
      const name=String(body.name||'').trim(),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||''),role=String(body.role||'client');
      if(!name||!/^\S+@\S+\.\S+$/.test(email)||password.length<MIN_PASSWORD_LENGTH||!['client','partner','technician','admin','financial','support'].includes(role))return json(res,400,{error:`Informe nome, e-mail válido, perfil e senha com ao menos ${MIN_PASSWORD_LENGTH} caracteres.`});
      const id=randomUUID(),initials=name.split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase();await client.query('BEGIN');try{
        await client.query(`INSERT INTO public.profiles(id,email,name,company,phone,role,avatar_initials,email_verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW())`,[id,email,name,String(body.company||'').trim(),String(body.phone||'').trim(),role==='partner'?'client':role,initials]);
        await client.query(`INSERT INTO public.local_auth_users(id,password_hash) VALUES($1,$2)`,[id,hashPassword(password)]);
        if(role==='financial'||role==='support'){
          const requested=Array.isArray(body.permissions)?body.permissions.filter((key)=>PERMISSION_KEYS.includes(key)):defaultPermissions(role);
          for(const key of PERMISSION_KEYS) await client.query(`INSERT INTO public.user_permissions(user_id,permission_key,granted,updated_by) VALUES($1,$2,$3,$4)`,[id,key,requested.includes(key),sessionProfile.id]);
        }
        if(role==='partner'){await ensurePartnerSchema(client);const referral=`${name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,20)||'partner'}-${Math.random().toString(36).slice(2,6)}`;await client.query(`INSERT INTO public.partner_profiles(user_id,referral_code,cpf_cnpj,status) VALUES($1,$2,$3,$4)`,[id,referral,String(body.cpfCnpj||''),body.partnerStatus==='ativo'?'ativo':'pendente']);}
        await client.query('COMMIT');return json(res,201,{status:'success',user:{id,name,email,role}});
      }catch(error){await client.query('ROLLBACK');if(String(error.message||'').includes('duplicate'))return json(res,409,{error:'Este e-mail já está cadastrado.'});throw error;}
    }

    if (url.pathname === '/api/admin/technical-services/create') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});const body=await readJson(req);const slug=String(body.slug||'').trim().toLowerCase().replace(/[^a-z0-9-]/g,'');const categories=['digital','automation','techcare','infrastructure','security'];
      if(!slug||!String(body.name||'').trim()||!categories.includes(body.category))return json(res,400,{error:'Nome, identificador e categoria são obrigatórios.'});const result=await client.query(`INSERT INTO public.commercial_services(slug,name,category,price_cents,price_label,recurring,active,sort_order,updated_by) VALUES($1,$2,$3,$4,$5,$6,TRUE,$7,$8) ON CONFLICT(slug) DO UPDATE SET name=EXCLUDED.name,category=EXCLUDED.category,price_cents=EXCLUDED.price_cents,price_label=EXCLUDED.price_label,recurring=EXCLUDED.recurring,active=TRUE,updated_at=NOW(),updated_by=EXCLUDED.updated_by RETURNING *`,[slug,String(body.name).trim(),body.category,body.priceCents===''||body.priceCents==null?null:Number(body.priceCents),String(body.priceLabel||'sob orçamento'),body.recurring===true,Number(body.sortOrder||0),sessionProfile.id]);return json(res,201,{service:result.rows[0]});
    }

    if (url.pathname === '/api/admin/technical-tickets/create') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});const body=await readJson(req);const customer=(await client.query(`SELECT * FROM public.profiles WHERE id=$1`,[body.customerId])).rows[0];const service=(await client.query(`SELECT * FROM public.commercial_services WHERE slug=$1`,[body.serviceSlug])).rows[0];
      if(!customer||!service||!String(body.details||'').trim())return json(res,400,{error:'Cliente, serviço e descrição são obrigatórios.'});if(body.technicianId){const valid=(await client.query(`SELECT 1 FROM public.profiles WHERE id=$1 AND role='technician'`,[body.technicianId])).rows[0];if(!valid)return json(res,400,{error:'Técnico inválido.'});}
      const id=randomUUID(),assigned=body.technicianId||null;const result=await client.query(`INSERT INTO public.support_tickets(id,name,email,phone,company,subject,message,user_id,guest_token,service_slug,service_category,service_mode,service_city,service_state,assigned_technician_id,priority,assignment_status,assignment_source,assignment_reason,operational_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,[id,customer.name,customer.email,customer.phone,customer.company,String(body.subject||service.name).trim(),String(body.details).trim(),customer.id,randomUUID(),service.slug,service.category,body.serviceMode||'FLEXIBLE',String(body.city||'').trim()||null,String(body.state||'').trim().toUpperCase().slice(0,2)||null,assigned,['baixa','normal','alta','urgente'].includes(body.priority)?body.priority:'normal',assigned?'ASSIGNED':'AWAITING_MANUAL',assigned?'MANUAL':null,'Cadastro manual pelo administrador',assigned?'ASSIGNED':'REQUESTED']);if(assigned){await client.query(`INSERT INTO public.ticket_assignment_history(ticket_id,new_technician_id,source,reason,changed_by) VALUES($1,$2,'MANUAL',$3,$4)`,[id,assigned,'Cadastro manual pelo administrador',sessionProfile.id]);await client.query(`INSERT INTO public.technician_notifications(technician_id,ticket_id,type,title,message) VALUES($1,$2,'NEW_TICKET','Novo atendimento',$3)`,[assigned,id,result.rows[0].subject]);}return json(res,201,{ticket:result.rows[0]});
    }

    if (url.pathname === '/api/admin/support-ticket/delete') {
      const sessionProfile=await getSessionProfile(req,client);if(!hasPermission(sessionProfile,'support.manage'))return json(res,sessionProfile?403:401,{error:'Permissão para gerenciar suporte necessária.'});const body=await readJson(req);const result=await client.query(`DELETE FROM public.support_tickets WHERE id=$1 RETURNING id`,[body.ticketId]);if(!result.rows[0])return json(res,404,{error:'Ticket não encontrado.'});return json(res,200,{status:'success'});
    }

    if (url.pathname === '/api/technician/profile') {
      const sessionProfile=await getSessionProfile(req,client); if(sessionProfile?.role!=='technician') return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});
      const result=await client.query('SELECT * FROM public.technician_profiles WHERE user_id=$1',[sessionProfile.id]); return json(res,200,{profile:result.rows[0]||null});
    }

    if (url.pathname === '/api/technician/availability') {
      const sessionProfile=await getSessionProfile(req,client); if(sessionProfile?.role!=='technician') return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});
      const body=await readJson(req); const allowed=['AVAILABLE','BUSY','ON_ROUTE','IN_SERVICE','BREAK','ABSENT','OFFLINE'];
      if(!allowed.includes(body.status)) return json(res,400,{error:'Status inválido.'});
      const result=await client.query(`UPDATE public.technician_profiles SET availability_status=$1,updated_at=NOW() WHERE user_id=$2 AND employment_status='ACTIVE' RETURNING *`,[body.status,sessionProfile.id]);
      if(!result.rows[0]) return json(res,409,{error:'Perfil profissional ativo ainda não configurado pelo administrador.'}); return json(res,200,{profile:result.rows[0]});
    }

    if (url.pathname === '/api/technician/operations') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureCalendarTimezoneFix(client);
      const [calendar,notifications,metrics]=await Promise.all([
        client.query(`SELECT * FROM public.technician_calendar_events WHERE technician_id=$1 AND ends_at>=NOW()-INTERVAL '1 day' ORDER BY starts_at LIMIT 100`,[sessionProfile.id]),
        client.query(`SELECT * FROM public.technician_notifications WHERE technician_id=$1 ORDER BY created_at DESC LIMIT 100`,[sessionProfile.id]),
        // awaiting_acceptance usa assignment_status='ASSIGNED': é a mesma
        // fonte que faz o cartão oferecer "Aceitar chamado" (operational_status
        // nem sempre é preenchido nas atribuições manuais/automáticas).
        client.query(`SELECT COUNT(*) FILTER(WHERE status<>'fechado')::int active,COUNT(*) FILTER(WHERE assignment_status='ASSIGNED' AND status<>'fechado')::int awaiting_acceptance,COUNT(*) FILTER(WHERE operational_status='IN_SERVICE')::int in_service,COUNT(*) FILTER(WHERE service_mode='ONSITE' AND status<>'fechado')::int onsite,COUNT(*) FILTER(WHERE service_mode='REMOTE' AND status<>'fechado')::int remote FROM public.support_tickets WHERE assigned_technician_id=$1`,[sessionProfile.id])]);
      return json(res,200,{calendar:calendar.rows,notifications:notifications.rows,metrics:metrics.rows[0]});
    }

    if (url.pathname === '/api/technician/notifications/read') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});const body=await readJson(req);
      await client.query(`UPDATE public.technician_notifications SET read_at=NOW() WHERE technician_id=$1 AND ($2::uuid IS NULL OR id=$2)`,[sessionProfile.id,body.id||null]);return json(res,200,{status:'success'});
    }

    if (url.pathname === '/api/technician/ticket-action') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureServiceOrderSchema(client);const body=await readJson(req);const action=String(body.action||'').toUpperCase();
      const ticket=(await client.query(`SELECT * FROM public.support_tickets WHERE id=$1 AND assigned_technician_id=$2`,[body.ticketId,sessionProfile.id])).rows[0];if(!ticket)return json(res,404,{error:'Chamado não encontrado ou não atribuído a você.'});
      await client.query('BEGIN');try{
        if(action==='ACCEPT'){await client.query(`UPDATE public.support_tickets SET assignment_status='ACCEPTED',operational_status='ACCEPTED',accepted_at=NOW() WHERE id=$1`,[ticket.id]);}
        else if(action==='REJECT'){const reason=String(body.reason||'').trim();if(!reason){await client.query('ROLLBACK');return json(res,400,{error:'Informe o motivo da recusa.'});}const ranked=await rankTechnicians(client,{serviceSlug:ticket.service_slug,mode:ticket.service_mode||'FLEXIBLE',city:ticket.service_city,state:ticket.service_state,requiredSpecialty:ticket.required_specialty});const next=ranked.find(c=>c.eligible&&c.id!==sessionProfile.id)||null;await client.query(`UPDATE public.support_tickets SET assigned_technician_id=$1,assignment_status=$2,assignment_source=$3,assignment_score=$4,assignment_reason=$5,rejected_at=NOW(),rejection_reason=$6,operational_status=$7 WHERE id=$8`,[next?.id||null,next?'ASSIGNED':'AWAITING_MANUAL',next?'REASSIGNMENT':null,next?.score||null,next?next.reasons.join(', '):'Nenhum técnico elegível após recusa',reason,next?'ASSIGNED':'REQUESTED',ticket.id]);await client.query(`INSERT INTO public.ticket_assignment_history(ticket_id,previous_technician_id,new_technician_id,source,score,reason,changed_by) VALUES($1,$2,$3,'REASSIGNMENT',$4,$5,$6)`,[ticket.id,sessionProfile.id,next?.id||null,next?.score||null,reason,sessionProfile.id]);if(next)await client.query(`INSERT INTO public.technician_notifications(technician_id,ticket_id,type,title,message) VALUES($1,$2,'NEW_TICKET','Novo atendimento',$3)`,[next.id,ticket.id,ticket.subject]);}
        else if(['START','RESUME'].includes(action)){const open=await client.query(`SELECT 1 FROM public.ticket_time_entries WHERE ticket_id=$1 AND technician_id=$2 AND ended_at IS NULL`,[ticket.id,sessionProfile.id]);const order=(await client.query(`SELECT id FROM public.service_orders WHERE ticket_id=$1`,[ticket.id])).rows[0];if(!open.rows[0]){await client.query(`INSERT INTO public.ticket_time_entries(ticket_id,technician_id,started_at,billable,entry_type,notes,service_order_id,source) VALUES($1,$2,NOW(),$3,'SERVICE',$4,$5,'TIMER')`,[ticket.id,sessionProfile.id,body.billable!==false,String(body.notes||'').slice(0,1000)||null,order?.id||null]);}else if(order){await client.query(`UPDATE public.ticket_time_entries SET service_order_id=$1 WHERE ticket_id=$2 AND technician_id=$3 AND ended_at IS NULL AND service_order_id IS NULL`,[order.id,ticket.id,sessionProfile.id]);}if(order){await client.query(`UPDATE public.service_orders SET status='IN_PROGRESS',started_at=COALESCE(started_at,NOW()),opened_at=COALESCE(opened_at,NOW()),updated_at=NOW() WHERE id=$1 AND status IN ('DRAFT','APPROVED','PAUSED','AWAITING_APPROVAL')`,[order.id]);await syncServiceOrderTotal(client,(await client.query(`SELECT * FROM public.service_orders WHERE id=$1`,[order.id])).rows[0]);}await client.query(`UPDATE public.support_tickets SET operational_status='IN_SERVICE',status='respondido',started_at=COALESCE(started_at,NOW()) WHERE id=$1`,[ticket.id]);}
        else if(action==='PAUSE'){await closeOpenTimeEntries(client,{ticketId:ticket.id,technicianId:sessionProfile.id});const pausedOrder=(await client.query(`UPDATE public.service_orders SET status='PAUSED',updated_at=NOW() WHERE ticket_id=$1 AND status='IN_PROGRESS' RETURNING *`,[ticket.id])).rows[0];if(pausedOrder)await syncServiceOrderTotal(client,pausedOrder);await client.query(`UPDATE public.support_tickets SET operational_status='PAUSED' WHERE id=$1`,[ticket.id]);}
        else if(action==='ON_ROUTE'){await client.query(`UPDATE public.support_tickets SET operational_status='ON_ROUTE',departure_at=NOW() WHERE id=$1`,[ticket.id]);}
        else if(action==='ON_SITE'){await client.query(`UPDATE public.support_tickets SET operational_status='ON_SITE',arrival_at=NOW() WHERE id=$1`,[ticket.id]);}
        else if(action==='FINISH'){const order=(await client.query(`SELECT * FROM public.service_orders WHERE ticket_id=$1`,[ticket.id])).rows[0];if(order&&SERVICE_ORDER_OPEN_STATUSES.includes(order.status)){const solution=String(order.service_performed||'').trim()||String(ticket.technical_notes||'').trim();if(!solution){await client.query('ROLLBACK');return json(res,409,{error:`Existe uma OS aberta neste chamado (${serviceOrderLabel(order)}). Preencha a solução na OS para concluir os dois juntos, ou conclua a OS antes de finalizar o atendimento.`,code:'SERVICE_ORDER_OPEN',serviceOrderId:order.id});}await completeServiceOrder(client,{order,ticket,technicianId:sessionProfile.id,solution,via:'FINISH'});}else{await closeOpenTimeEntries(client,{ticketId:ticket.id,technicianId:sessionProfile.id});if(order)await syncServiceOrderTotal(client,order);await client.query(`UPDATE public.support_tickets SET operational_status='FINISHED',status='fechado',resolved_at=NOW(),service_finished_at=NOW() WHERE id=$1`,[ticket.id]);}}
        else{await client.query('ROLLBACK');return json(res,400,{error:'Ação inválida.'});}
        await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,$3,$4)`,[ticket.id,sessionProfile.id,action,JSON.stringify({reason:body.reason||null})]);await client.query('COMMIT');return json(res,200,{status:'success'});
      }catch(error){await client.query('ROLLBACK');throw error;}
    }

    if (url.pathname === '/api/technician/calendar') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});const body=await readJson(req);
      if(!body.title||!body.startsAt||!body.endsAt||!['ONSITE','REMOTE','MAINTENANCE','BLOCK'].includes(body.eventType))return json(res,400,{error:'Preencha título, tipo, início e fim do agendamento.'});
      await ensureCalendarTimezoneFix(client);
      const startsAt=parseDateTimeInput(body.startsAt);const endsAt=parseDateTimeInput(body.endsAt);
      if(Number.isNaN(startsAt.getTime())||Number.isNaN(endsAt.getTime()))return json(res,400,{error:'Data ou horário inválido.'});
      if(endsAt<=startsAt)return json(res,400,{error:'O término deve ser posterior ao início.'});
      try{const overlap=await client.query(`SELECT id,title FROM public.technician_calendar_events WHERE technician_id=$1 AND starts_at<$3 AND ends_at>$2 LIMIT 1`,[sessionProfile.id,startsAt.toISOString(),endsAt.toISOString()]);if(overlap.rows[0])return json(res,409,{error:`Já existe um compromisso nesse período: ${overlap.rows[0].title}.`});const result=await client.query(`INSERT INTO public.technician_calendar_events(technician_id,ticket_id,event_type,title,starts_at,ends_at,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$1) RETURNING *`,[sessionProfile.id,body.ticketId||null,body.eventType,String(body.title).trim().slice(0,300),startsAt.toISOString(),endsAt.toISOString(),String(body.notes||'').trim().slice(0,2000)||null]);return json(res,201,{event:result.rows[0]});}catch(error){const incidentId=randomUUID();console.error('[TECH_CALENDAR_CREATE]',incidentId,error);return json(res,500,{error:'Não foi possível salvar o agendamento. Informe o código ao suporte.',incidentId});}
    }

    if (url.pathname === '/api/technician/service-order') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureServiceOrderSchema(client);const body=await readJson(req);const ticket=(await client.query(`SELECT * FROM public.support_tickets WHERE id=$1 AND assigned_technician_id=$2`,[body.ticketId,sessionProfile.id])).rows[0];if(!ticket)return json(res,404,{error:'Chamado inválido.'});
      if(body.status==='WAITING_APPROVAL')body.status='AWAITING_APPROVAL';const requestedStatus=body.status||'DRAFT';if(!SERVICE_ORDER_STATUSES.includes(requestedStatus))return json(res,400,{error:'Status da ordem de serviço inválido.'});
      const existing=(await client.query(`SELECT * FROM public.service_orders WHERE ticket_id=$1`,[ticket.id])).rows[0];
      if(existing&&['COMPLETED','CANCELLED'].includes(existing.status)){
        if(requestedStatus!==existing.status)return json(res,409,{error:`A ${serviceOrderLabel(existing)} já está ${existing.status==='COMPLETED'?'concluída':'cancelada'} e não pode ser reaberta.`});
        return json(res,200,await loadServiceOrderBundle(client,existing));
      }
      const solution=String(body.servicePerformed??existing?.service_performed??'').trim();
      if(requestedStatus==='COMPLETED'&&!solution)return json(res,400,{error:'Preencha a solução (serviço realizado) para concluir a OS.'});
      await client.query('BEGIN');
      try{
        const order=await client.query(`INSERT INTO public.service_orders(ticket_id,customer_id,technician_id,equipment_id,problem,diagnosis,service_performed,materials,travel_km,travel_cost_cents,notes,status,opened_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW()) ON CONFLICT(ticket_id) DO UPDATE SET equipment_id=EXCLUDED.equipment_id,problem=EXCLUDED.problem,diagnosis=EXCLUDED.diagnosis,service_performed=EXCLUDED.service_performed,materials=EXCLUDED.materials,travel_km=EXCLUDED.travel_km,travel_cost_cents=EXCLUDED.travel_cost_cents,notes=EXCLUDED.notes,status=EXCLUDED.status,opened_at=COALESCE(public.service_orders.opened_at,NOW()),updated_at=NOW() RETURNING *`,[ticket.id,ticket.user_id,sessionProfile.id,body.equipmentId||null,String(body.problem??existing?.problem??ticket.message),String(body.diagnosis??existing?.diagnosis??''),solution,String(body.materials??existing?.materials??''),body.travelKm??existing?.travel_km??null,body.travelCostCents??existing?.travel_cost_cents??null,String(body.notes??existing?.notes??''),requestedStatus]);
        const saved=order.rows[0];
        if(Array.isArray(body.parts)){
          const keepIds=[];
          for(const part of body.parts){
            if(!String(part.name||'').trim())continue;
            if(part.id&&UUID_PATTERN.test(String(part.id))){
              const updated=await client.query(`UPDATE public.service_order_parts SET name=$1,description=$2,quantity=$3,estimated_price_cents=$4 WHERE id=$5 AND service_order_id=$6 RETURNING id`,[String(part.name).trim(),String(part.description||''),Number(part.quantity||1),Number(part.estimatedPriceCents||0),part.id,saved.id]);
              if(updated.rows[0])keepIds.push(updated.rows[0].id);
            }else{
              const inserted=await client.query(`INSERT INTO public.service_order_parts(service_order_id,name,description,quantity,estimated_price_cents,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[saved.id,String(part.name).trim(),String(part.description||''),Number(part.quantity||1),Number(part.estimatedPriceCents||0),sessionProfile.id]);
              keepIds.push(inserted.rows[0].id);
            }
          }
          await client.query(`DELETE FROM public.service_order_parts WHERE service_order_id=$1 AND approval_status='PENDING' AND NOT (id = ANY($2::uuid[]))`,[saved.id,keepIds]);
        }
        let finalOrder=saved;
        if(requestedStatus==='COMPLETED'){
          finalOrder=await completeServiceOrder(client,{order:saved,ticket,technicianId:sessionProfile.id,solution,via:'SERVICE_ORDER_SAVE'});
        }else if(!existing){
          await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,'SERVICE_ORDER_CREATED',$3)`,[ticket.id,sessionProfile.id,JSON.stringify({serviceOrderId:saved.id,label:serviceOrderLabel(saved)})]);
        }
        await client.query('COMMIT');
        return json(res,200,await loadServiceOrderBundle(client,finalOrder));
      }catch(error){await client.query('ROLLBACK');throw error;}
    }

    if (url.pathname === '/api/technician/service-orders') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureServiceOrderSchema(client);
      const result=await client.query(
        `SELECT o.*, t.subject AS ticket_subject, t.status AS ticket_status, t.operational_status AS ticket_operational_status,
                COALESCE(cp.name, t.name) AS customer_name, COALESCE(cp.company, t.company) AS customer_company,
                ${SERVICE_ORDER_TOTAL_EXPR} AS total_minutes,
                ${SERVICE_ORDER_TIMER_EXPR} AS timer_running
         FROM public.service_orders o
         JOIN public.support_tickets t ON t.id=o.ticket_id
         LEFT JOIN public.profiles cp ON cp.id=o.customer_id
         WHERE o.technician_id=$1
         ORDER BY CASE WHEN o.status IN ('IN_PROGRESS','PAUSED') THEN 0 WHEN o.status IN ('DRAFT','AWAITING_APPROVAL','APPROVED') THEN 1 ELSE 2 END, o.created_at DESC
         LIMIT 200`,[sessionProfile.id]);
      return json(res,200,{orders:result.rows.map(o=>({...o,label:serviceOrderLabel(o)}))});
    }

    if (url.pathname === '/api/technician/service-order/detail') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureServiceOrderSchema(client);
      const ticketId=url.searchParams.get('ticketId');const orderId=url.searchParams.get('id');
      const ticket=ticketId?(await client.query(`SELECT * FROM public.support_tickets WHERE id=$1 AND assigned_technician_id=$2`,[ticketId,sessionProfile.id])).rows[0]:null;
      if(ticketId&&!ticket)return json(res,404,{error:'Chamado não encontrado ou não atribuído a você.'});
      const order=orderId
        ? (await client.query(`SELECT * FROM public.service_orders WHERE id=$1 AND technician_id=$2`,[orderId,sessionProfile.id])).rows[0]
        : (await client.query(`SELECT * FROM public.service_orders WHERE ticket_id=$1`,[ticket.id])).rows[0];
      if(orderId&&!order)return json(res,404,{error:'Ordem de serviço não encontrada.'});
      const bundle=await loadServiceOrderBundle(client,order||null);
      return json(res,200,{ticket:ticket?{id:ticket.id,subject:ticket.subject,message:ticket.message,name:ticket.name,company:ticket.company,status:ticket.status,operational_status:ticket.operational_status,assignment_status:ticket.assignment_status,technical_notes:ticket.technical_notes,created_at:ticket.created_at}:null,...bundle});
    }

    if (url.pathname === '/api/technician/service-order/action') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureServiceOrderSchema(client);const body=await readJson(req);const action=String(body.action||'').toUpperCase();
      const ticket=(await client.query(`SELECT * FROM public.support_tickets WHERE id=$1 AND assigned_technician_id=$2`,[body.ticketId,sessionProfile.id])).rows[0];if(!ticket)return json(res,404,{error:'Chamado não encontrado ou não atribuído a você.'});
      await client.query('BEGIN');
      try{
        let order=(await client.query(`SELECT * FROM public.service_orders WHERE ticket_id=$1 FOR UPDATE`,[ticket.id])).rows[0];
        if(action==='START'||action==='RESUME'){
          if(order&&['COMPLETED','CANCELLED'].includes(order.status)){await client.query('ROLLBACK');return json(res,409,{error:`A ${serviceOrderLabel(order)} já está ${order.status==='COMPLETED'?'concluída':'cancelada'}.`});}
          const openElsewhere=(await client.query(`SELECT te.ticket_id, t.subject, o.order_number FROM public.ticket_time_entries te JOIN public.support_tickets t ON t.id=te.ticket_id LEFT JOIN public.service_orders o ON o.id=te.service_order_id WHERE te.technician_id=$1 AND te.ended_at IS NULL AND te.ticket_id<>$2 LIMIT 1`,[sessionProfile.id,ticket.id])).rows[0];
          if(openElsewhere){await client.query('ROLLBACK');return json(res,409,{error:`Você já tem um cronômetro aberto em outro atendimento (${openElsewhere.order_number?serviceOrderLabel(openElsewhere):openElsewhere.subject}). Pause ou conclua aquele antes de iniciar este.`});}
          if(!order){
            order=(await client.query(`INSERT INTO public.service_orders(ticket_id,customer_id,technician_id,problem,status,opened_at) VALUES($1,$2,$3,$4,'IN_PROGRESS',NOW()) RETURNING *`,[ticket.id,ticket.user_id,sessionProfile.id,String(ticket.message||'')])).rows[0];
            await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,'SERVICE_ORDER_CREATED',$3)`,[ticket.id,sessionProfile.id,JSON.stringify({serviceOrderId:order.id,label:serviceOrderLabel(order)})]);
          }
          const openHere=(await client.query(`SELECT 1 FROM public.ticket_time_entries WHERE ticket_id=$1 AND technician_id=$2 AND ended_at IS NULL`,[ticket.id,sessionProfile.id])).rows[0];
          if(!openHere)await client.query(`INSERT INTO public.ticket_time_entries(ticket_id,technician_id,started_at,billable,entry_type,notes,service_order_id,source) VALUES($1,$2,NOW(),TRUE,'SERVICE',$3,$4,'TIMER')`,[ticket.id,sessionProfile.id,String(body.notes||'').slice(0,1000)||null,order.id]);
          else await client.query(`UPDATE public.ticket_time_entries SET service_order_id=$1 WHERE ticket_id=$2 AND technician_id=$3 AND ended_at IS NULL AND service_order_id IS NULL`,[order.id,ticket.id,sessionProfile.id]);
          order=(await client.query(`UPDATE public.service_orders SET status='IN_PROGRESS',started_at=COALESCE(started_at,NOW()),opened_at=COALESCE(opened_at,NOW()),updated_at=NOW() WHERE id=$1 RETURNING *`,[order.id])).rows[0];
          await client.query(`UPDATE public.support_tickets SET operational_status='IN_SERVICE',status='respondido',started_at=COALESCE(started_at,NOW()),assignment_status=CASE WHEN assignment_status='ASSIGNED' THEN 'ACCEPTED' ELSE assignment_status END,accepted_at=COALESCE(accepted_at,NOW()) WHERE id=$1`,[ticket.id]);
          await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,$3,$4)`,[ticket.id,sessionProfile.id,action==='RESUME'?'SERVICE_ORDER_RESUMED':'SERVICE_ORDER_STARTED',JSON.stringify({serviceOrderId:order.id,label:serviceOrderLabel(order)})]);
        }else if(action==='PAUSE'){
          if(!order){await client.query('ROLLBACK');return json(res,404,{error:'Nenhuma OS aberta neste chamado.'});}
          await closeOpenTimeEntries(client,{ticketId:ticket.id,technicianId:sessionProfile.id});
          order=(await client.query(`UPDATE public.service_orders SET status='PAUSED',updated_at=NOW() WHERE id=$1 AND status='IN_PROGRESS' RETURNING *`,[order.id])).rows[0]||order;await syncServiceOrderTotal(client,order);
          await client.query(`UPDATE public.support_tickets SET operational_status='PAUSED' WHERE id=$1 AND operational_status='IN_SERVICE'`,[ticket.id]);
          await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,'SERVICE_ORDER_PAUSED',$3)`,[ticket.id,sessionProfile.id,JSON.stringify({serviceOrderId:order.id,label:serviceOrderLabel(order)})]);
        }else if(action==='COMPLETE'){
          if(!order){await client.query('ROLLBACK');return json(res,404,{error:'Nenhuma OS aberta neste chamado. Gere a OS antes de concluir.'});}
          if(order.status==='COMPLETED'){await client.query('ROLLBACK');return json(res,409,{error:`A ${serviceOrderLabel(order)} já está concluída.`});}
          if(order.status==='CANCELLED'){await client.query('ROLLBACK');return json(res,409,{error:`A ${serviceOrderLabel(order)} está cancelada.`});}
          const solution=String(body.solution??order.service_performed??'').trim();
          if(!solution){await client.query('ROLLBACK');return json(res,400,{error:'Preencha a solução (serviço realizado) para concluir a OS.'});}
          if(body.diagnosis!==undefined||body.materials!==undefined||body.notes!==undefined){
            order=(await client.query(`UPDATE public.service_orders SET diagnosis=$1,materials=$2,notes=$3,updated_at=NOW() WHERE id=$4 RETURNING *`,[String(body.diagnosis??order.diagnosis??''),String(body.materials??order.materials??''),String(body.notes??order.notes??''),order.id])).rows[0];
          }
          order=await completeServiceOrder(client,{order,ticket,technicianId:sessionProfile.id,solution,via:'SERVICE_ORDER_ACTION'});
        }else if(action==='CANCEL'){
          if(!order){await client.query('ROLLBACK');return json(res,404,{error:'Nenhuma OS aberta neste chamado.'});}
          if(order.status==='COMPLETED'){await client.query('ROLLBACK');return json(res,409,{error:`A ${serviceOrderLabel(order)} já está concluída e não pode ser cancelada.`});}
          await closeOpenTimeEntries(client,{ticketId:ticket.id,technicianId:sessionProfile.id});
          order=(await client.query(`UPDATE public.service_orders SET status='CANCELLED',finished_at=NOW(),updated_at=NOW() WHERE id=$1 RETURNING *`,[order.id])).rows[0];await syncServiceOrderTotal(client,order);
          await client.query(`UPDATE public.support_tickets SET operational_status='PAUSED' WHERE id=$1 AND operational_status='IN_SERVICE'`,[ticket.id]);
          await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,'SERVICE_ORDER_CANCELLED',$3)`,[ticket.id,sessionProfile.id,JSON.stringify({serviceOrderId:order.id,label:serviceOrderLabel(order),reason:String(body.reason||'').slice(0,500)||null})]);
        }else{await client.query('ROLLBACK');return json(res,400,{error:'Ação inválida.'});}
        await client.query('COMMIT');
        return json(res,200,await loadServiceOrderBundle(client,order));
      }catch(error){await client.query('ROLLBACK');throw error;}
    }

    if (url.pathname === '/api/technician/time-entry') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='technician')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para técnicos.'});await ensureServiceOrderSchema(client);const body=await readJson(req);const action=String(body.action||'').toUpperCase();
      if(action==='DELETE'){
        const removed=await client.query(`DELETE FROM public.ticket_time_entries WHERE id=$1 AND technician_id=$2 AND source='MANUAL' RETURNING *`,[body.entryId,sessionProfile.id]);
        if(!removed.rows[0])return json(res,404,{error:'Apontamento manual não encontrado.'});
        const order=removed.rows[0].service_order_id?(await client.query(`SELECT * FROM public.service_orders WHERE id=$1`,[removed.rows[0].service_order_id])).rows[0]:null;
        if(order)await syncServiceOrderTotal(client,order);
        return json(res,200,{status:'success'});
      }
      const ticket=(await client.query(`SELECT * FROM public.support_tickets WHERE id=$1 AND assigned_technician_id=$2`,[body.ticketId,sessionProfile.id])).rows[0];if(!ticket)return json(res,404,{error:'Chamado não encontrado ou não atribuído a você.'});
      if(action==='MANUAL'){
        const startedAt=parseDateTimeInput(body.startedAt);const endedAt=parseDateTimeInput(body.endedAt);
        if(Number.isNaN(startedAt.getTime())||Number.isNaN(endedAt.getTime()))return json(res,400,{error:'Informe início e fim válidos do apontamento.'});
        if(endedAt<=startedAt)return json(res,400,{error:'O fim deve ser posterior ao início.'});
        const minutes=Math.floor((endedAt-startedAt)/60000);
        if(minutes<1)return json(res,400,{error:'O apontamento precisa ter ao menos 1 minuto.'});
        if(minutes>1440)return json(res,400,{error:'O apontamento não pode passar de 24 horas. Divida em lançamentos menores.'});
        const overlap=(await client.query(`SELECT te.id,t.subject,o.order_number FROM public.ticket_time_entries te JOIN public.support_tickets t ON t.id=te.ticket_id LEFT JOIN public.service_orders o ON o.id=te.service_order_id WHERE te.technician_id=$1 AND te.started_at<$3 AND COALESCE(te.ended_at,NOW())>$2 LIMIT 1`,[sessionProfile.id,startedAt.toISOString(),endedAt.toISOString()])).rows[0];
        if(overlap)return json(res,409,{error:`Esse período se sobrepõe a um apontamento existente (${overlap.order_number?serviceOrderLabel(overlap):overlap.subject}). Ajuste os horários.`});
        await client.query('BEGIN');
        try{
          let order=(await client.query(`SELECT * FROM public.service_orders WHERE ticket_id=$1`,[ticket.id])).rows[0];
          if(!order){
            order=(await client.query(`INSERT INTO public.service_orders(ticket_id,customer_id,technician_id,problem,status,opened_at) VALUES($1,$2,$3,$4,'DRAFT',NOW()) RETURNING *`,[ticket.id,ticket.user_id,sessionProfile.id,String(ticket.message||'')])).rows[0];
            await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,'SERVICE_ORDER_CREATED',$3)`,[ticket.id,sessionProfile.id,JSON.stringify({serviceOrderId:order.id,label:serviceOrderLabel(order)})]);
          }
          const entry=(await client.query(`INSERT INTO public.ticket_time_entries(ticket_id,technician_id,started_at,ended_at,duration_minutes,billable,entry_type,notes,service_order_id,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'MANUAL') RETURNING *`,[ticket.id,sessionProfile.id,startedAt.toISOString(),endedAt.toISOString(),minutes,body.billable!==false,['SERVICE','TRAVEL','ADMIN'].includes(body.entryType)?body.entryType:'SERVICE',String(body.notes||'').slice(0,1000)||null,order.id])).rows[0];
          await syncServiceOrderTotal(client,order);await client.query(`INSERT INTO public.ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,'TIME_ENTRY_MANUAL',$3)`,[ticket.id,sessionProfile.id,JSON.stringify({serviceOrderId:order.id,entryId:entry.id,minutes})]);
          await client.query('COMMIT');
          return json(res,201,{entry,...(await loadServiceOrderBundle(client,order))});
        }catch(error){await client.query('ROLLBACK');throw error;}
      }
      return json(res,400,{error:'Ação inválida. Use o cronômetro da OS para iniciar/pausar.'});
    }

    if (url.pathname === '/api/admin/service-orders') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});await ensureServiceOrderSchema(client);
      const status=url.searchParams.get('status');const technicianId=url.searchParams.get('technicianId');const from=url.searchParams.get('from');const to=url.searchParams.get('to');
      if(status&&!SERVICE_ORDER_STATUSES.includes(status))return json(res,400,{error:'Status inválido.'});
      const [orders,technicians]=await Promise.all([
        client.query(
          `SELECT o.*, t.subject AS ticket_subject, t.status AS ticket_status,
                  COALESCE(cp.name,t.name) AS customer_name, COALESCE(cp.company,t.company) AS customer_company, COALESCE(cp.email,t.email) AS customer_email,
                  tp.name AS technician_name,
                  ${SERVICE_ORDER_TOTAL_EXPR} AS total_minutes,
                  ${SERVICE_ORDER_TIMER_EXPR} AS timer_running,
                  (SELECT COUNT(*)::int FROM public.service_order_parts p WHERE p.service_order_id=o.id) AS parts_count
           FROM public.service_orders o
           JOIN public.support_tickets t ON t.id=o.ticket_id
           LEFT JOIN public.profiles cp ON cp.id=o.customer_id
           LEFT JOIN public.profiles tp ON tp.id=o.technician_id
           WHERE ($1::text IS NULL OR o.status=$1)
             AND ($2::uuid IS NULL OR o.technician_id=$2)
             AND ($3::date IS NULL OR o.created_at::date>=$3)
             AND ($4::date IS NULL OR o.created_at::date<=$4)
           ORDER BY o.created_at DESC LIMIT 300`,
          [status||null,technicianId&&UUID_PATTERN.test(technicianId)?technicianId:null,from||null,to||null]),
        client.query(`SELECT id,name FROM public.profiles WHERE role='technician' ORDER BY name`),
      ]);
      return json(res,200,{orders:orders.rows.map(o=>({...o,label:serviceOrderLabel(o)})),technicians:technicians.rows});
    }

    if (url.pathname === '/api/admin/service-order/detail') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});await ensureServiceOrderSchema(client);
      const order=(await client.query(
        `SELECT o.*, t.subject AS ticket_subject, t.message AS ticket_message, t.status AS ticket_status, t.operational_status AS ticket_operational_status, t.priority AS ticket_priority,
                COALESCE(cp.name,t.name) AS customer_name, COALESCE(cp.company,t.company) AS customer_company, COALESCE(cp.email,t.email) AS customer_email, COALESCE(cp.phone,t.phone) AS customer_phone,
                tp.name AS technician_name, tp.email AS technician_email
         FROM public.service_orders o
         JOIN public.support_tickets t ON t.id=o.ticket_id
         LEFT JOIN public.profiles cp ON cp.id=o.customer_id
         LEFT JOIN public.profiles tp ON tp.id=o.technician_id
         WHERE o.id=$1`,[url.searchParams.get('id')])).rows[0];
      if(!order)return json(res,404,{error:'Ordem de serviço não encontrada.'});
      const bundle=await loadServiceOrderBundle(client,order);
      const review=(await client.query(`SELECT rating,comment,created_at FROM public.ticket_reviews WHERE ticket_id=$1`,[order.ticket_id])).rows[0]||null;
      return json(res,200,{...bundle,order:{...bundle.order,...order,label:serviceOrderLabel(order),total_minutes:bundle.totalMinutes},review});
    }

    if (url.pathname === '/api/client/service-order') {
      const sessionProfile=await getSessionProfile(req,client);if(!sessionProfile||sessionProfile.role!=='client')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para clientes.'});await ensureServiceOrderSchema(client);
      const ticket=(await client.query(`SELECT id,status FROM public.support_tickets WHERE id=$1 AND user_id=$2`,[url.searchParams.get('ticketId'),sessionProfile.id])).rows[0];
      if(!ticket)return json(res,404,{error:'Chamado não encontrado.'});
      const order=(await client.query(
        `SELECT o.*, tp.name AS technician_name
         FROM public.service_orders o LEFT JOIN public.profiles tp ON tp.id=o.technician_id
         WHERE o.ticket_id=$1`,[ticket.id])).rows[0];
      if(!order)return json(res,200,{order:null,parts:[],totalMinutes:0,review:null});
      const bundle=await loadServiceOrderBundle(client,order);
      const review=(await client.query(`SELECT rating,comment,created_at FROM public.ticket_reviews WHERE ticket_id=$1`,[ticket.id])).rows[0]||null;
      return json(res,200,{
        order:{
          id:order.id,label:serviceOrderLabel(order),status:order.status,technician_name:order.technician_name,
          problem:order.problem,diagnosis:order.diagnosis,
          solution:order.status==='COMPLETED'?order.service_performed:null,
          materials:order.status==='COMPLETED'?order.materials:null,
          opened_at:order.opened_at,started_at:order.started_at,finished_at:order.finished_at,
          total_minutes:bundle.totalMinutes,timer_running:Boolean(bundle.openEntry),
        },
        parts:bundle.parts,totalMinutes:bundle.totalMinutes,review,
      });
    }

    if (url.pathname === '/api/client/technical-overview') {
      const sessionProfile=await getSessionProfile(req,client);if(!sessionProfile||sessionProfile.role!=='client')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para clientes.'});await ensureServiceOrderSchema(client);
      const [tickets,orders,equipment,balances]=await Promise.all([
        client.query(`SELECT t.id,t.subject,t.status,t.operational_status,t.priority,t.service_mode,t.created_at,t.accepted_at,t.started_at,t.resolved_at,t.assignment_status,p.name technician_name,(SELECT COALESCE(json_agg(json_build_object('type',e.event_type,'at',e.created_at,'details',e.details) ORDER BY e.created_at),'[]') FROM public.ticket_events e WHERE e.ticket_id=t.id) timeline FROM public.support_tickets t LEFT JOIN public.profiles p ON p.id=t.assigned_technician_id WHERE t.user_id=$1 ORDER BY t.created_at DESC`,[sessionProfile.id]),
        client.query(`SELECT o.*,tp.name AS technician_name,${SERVICE_ORDER_TOTAL_EXPR} AS total_minutes,COALESCE((SELECT json_agg(x.*) FROM public.service_order_parts x WHERE x.service_order_id=o.id),'[]') parts FROM public.service_orders o LEFT JOIN public.profiles tp ON tp.id=o.technician_id WHERE o.customer_id=$1 ORDER BY o.created_at DESC`,[sessionProfile.id]),
        client.query(`SELECT * FROM public.customer_equipment WHERE user_id=$1 ORDER BY name`,[sessionProfile.id]),
        client.query(`SELECT b.*,(SELECT COALESCE(SUM(te.duration_minutes),0)::int FROM public.ticket_time_entries te JOIN public.support_tickets t ON t.id=te.ticket_id WHERE t.user_id=b.user_id AND te.billable=TRUE AND te.entry_type='SERVICE' AND te.started_at::date BETWEEN b.period_start AND b.period_end) used_minutes FROM public.techcare_balances b WHERE b.user_id=$1 ORDER BY period_start DESC`,[sessionProfile.id])]);
      return json(res,200,{tickets:tickets.rows,orders:orders.rows,equipment:equipment.rows,balances:balances.rows});
    }
    if (url.pathname === '/api/client/ticket-review') {
      const sessionProfile=await getSessionProfile(req,client);if(!sessionProfile||sessionProfile.role!=='client')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para clientes.'});const body=await readJson(req);const rating=Number(body.rating);if(!Number.isInteger(rating)||rating<1||rating>5)return json(res,400,{error:'Avaliação inválida.'});
      const ticket=(await client.query(`SELECT assigned_technician_id FROM public.support_tickets WHERE id=$1 AND user_id=$2 AND status='fechado'`,[body.ticketId,sessionProfile.id])).rows[0];if(!ticket)return json(res,404,{error:'Chamado concluído não encontrado.'});const result=await client.query(`INSERT INTO public.ticket_reviews(ticket_id,technician_id,customer_id,rating,comment) VALUES($1,$2,$3,$4,$5) ON CONFLICT(ticket_id) DO UPDATE SET rating=EXCLUDED.rating,comment=EXCLUDED.comment RETURNING *`,[body.ticketId,ticket.assigned_technician_id,sessionProfile.id,rating,String(body.comment||'').slice(0,2000)||null]);return json(res,200,{review:result.rows[0]});
    }
    if (url.pathname === '/api/client/part-approval') {
      const sessionProfile=await getSessionProfile(req,client);if(!sessionProfile||sessionProfile.role!=='client')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para clientes.'});const body=await readJson(req);const value=body.approved===true?'APPROVED':'REJECTED';const result=await client.query(`UPDATE public.service_order_parts x SET approval_status=$1,approved_by=$2,approved_at=NOW() FROM public.service_orders o WHERE x.id=$3 AND o.id=x.service_order_id AND o.customer_id=$2 RETURNING x.*`,[value,sessionProfile.id,body.partId]);if(!result.rows[0])return json(res,404,{error:'Peça não encontrada.'});return json(res,200,{part:result.rows[0]});
    }
    if (url.pathname === '/api/admin/technical-analytics') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});
      const result=await client.query(`SELECT p.id,p.name,COUNT(t.id)::int received,COUNT(t.id) FILTER(WHERE t.accepted_at IS NOT NULL)::int accepted,COUNT(t.id) FILTER(WHERE t.rejected_at IS NOT NULL)::int rejected,COUNT(t.id) FILTER(WHERE t.status='fechado')::int completed,ROUND(AVG(EXTRACT(EPOCH FROM(t.accepted_at-t.created_at))/60) FILTER(WHERE t.accepted_at IS NOT NULL)) acceptance_minutes,ROUND(AVG(EXTRACT(EPOCH FROM(t.resolved_at-t.started_at))/60) FILTER(WHERE t.resolved_at IS NOT NULL AND t.started_at IS NOT NULL)) service_minutes,ROUND(AVG(r.rating),2) rating FROM public.profiles p LEFT JOIN public.support_tickets t ON t.assigned_technician_id=p.id LEFT JOIN public.ticket_reviews r ON r.ticket_id=t.id WHERE p.role='technician' GROUP BY p.id,p.name ORDER BY p.name`);return json(res,200,{analytics:result.rows});
    }
    if (url.pathname === '/api/admin/technician-governance') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});const body=await readJson(req);
      if(body.kind==='permission'){if(body.enabled)await client.query(`INSERT INTO public.technician_permissions(technician_id,permission,granted_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[body.technicianId,body.permission,sessionProfile.id]);else await client.query(`DELETE FROM public.technician_permissions WHERE technician_id=$1 AND permission=$2`,[body.technicianId,body.permission]);}
      else if(body.kind==='compensation')await client.query(`INSERT INTO public.technician_compensation_rules(technician_id,service_slug,category,compensation_type,value) VALUES($1,$2,$3,$4,$5)`,[body.technicianId,body.serviceSlug||null,body.category||null,body.compensationType,Number(body.value||0)]);
      else return json(res,400,{error:'Operação inválida.'});return json(res,200,{status:'success'});
    }
    if (url.pathname === '/api/admin/technician-governance-data') {
      const sessionProfile=await getSessionProfile(req,client);if(sessionProfile?.role!=='admin')return json(res,sessionProfile?403:401,{error:'Acesso exclusivo para administradores.'});
      const userId=String(url.searchParams.get('userId')||'');
      const [permissions,compensation]=await Promise.all([client.query('SELECT * FROM public.technician_permissions WHERE technician_id=$1 ORDER BY permission',[userId]),client.query('SELECT * FROM public.technician_compensation_rules WHERE technician_id=$1 ORDER BY created_at DESC',[userId])]);
      return json(res,200,{permissions:permissions.rows,compensation:compensation.rows});
    }

    if (url.pathname === '/api/service-requests') {
      const body = await readJson(req);
      const serviceSlug = String(body.serviceSlug || '').trim();
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim();
      const phone = String(body.phone || '').trim();
      const company = String(body.company || '').trim();
      const city = String(body.city || '').trim();
      const state = String(body.state || '').trim().toUpperCase().slice(0,2);
      const serviceMode = ['REMOTE','ONSITE','FLEXIBLE'].includes(body.serviceMode) ? body.serviceMode : 'FLEXIBLE';
      const details = String(body.details || '').trim();
      const requestedItem = String(body.requestedItem || '').trim();
      if (!serviceSlug || !name || !email || !phone || !details) return json(res, 400, { error: 'Preencha nome, e-mail, telefone e detalhes da solicitação.' });
      const serviceResult = await client.query('SELECT slug, name, category FROM public.commercial_services WHERE slug = $1 AND active = TRUE', [serviceSlug]);
      const service = serviceResult.rows[0];
      if (!service) return json(res, 404, { error: 'Serviço não encontrado ou indisponível.' });
      const technicalCategories = new Set(['techcare', 'infrastructure', 'security']);
      let technicianId = null;
      let assignment = null;
      if (technicalCategories.has(service.category)) {
        const ranked = await rankTechnicians(client,{serviceSlug:service.slug,mode:serviceMode,city,state});
        assignment = ranked.find(item=>item.eligible) || null;
        technicianId = assignment?.id || null;
      }
      const sessionProfile = await getSessionProfile(req, client);
      const linkedProfile = sessionProfile || (await client.query('SELECT id FROM public.profiles WHERE LOWER(email) = LOWER($1) LIMIT 1', [email])).rows[0];
      const ticketId = randomUUID(); const messageId = randomUUID(); const guestToken = randomBytes(32).toString('hex');
      const subject = `Solicitação de serviço: ${requestedItem || service.name}`.slice(0, 300);
      const message = [`Serviço: ${service.name}`, requestedItem && requestedItem !== service.name ? `Item solicitado: ${requestedItem}` : '', city ? `Cidade: ${city}` : '', '', details].filter(Boolean).join('\n').slice(0, 10000);
      await client.query('BEGIN');
      try {
        await client.query(`INSERT INTO public.support_tickets (id,name,email,phone,company,subject,message,user_id,guest_token,assigned_technician_id,priority,service_slug,service_category,service_mode,service_city,service_state,required_specialty,assignment_status,assignment_score,assignment_reason,assignment_source,operational_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'normal',$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`, [ticketId,name,email,phone,company || null,subject,message,linkedProfile?.id || null,guestToken,technicianId,service.slug,service.category,serviceMode,city||null,state||null,SERVICE_SPECIALTY_MAP[service.slug]||null,technicianId?'ASSIGNED':'AWAITING_MANUAL',assignment?.score||null,assignment?assignment.reasons.join(', '):'Nenhum técnico elegível',technicianId?'AUTOMATIC':null,technicianId?'ASSIGNED':'REQUESTED']);
        await client.query(`INSERT INTO public.ticket_messages (id,ticket_id,sender_role,message,sender_name) VALUES ($1,$2,'client',$3,$4)`, [messageId,ticketId,message,name]);
        const sla=(await client.query(`SELECT * FROM public.sla_rules WHERE active=TRUE AND priority='normal' AND (service_slug=$1 OR service_slug IS NULL) ORDER BY service_slug NULLS LAST LIMIT 1`,[service.slug])).rows[0];if(sla)await client.query(`UPDATE public.support_tickets SET sla_accept_by=NOW()+($2||' minutes')::interval,sla_response_by=NOW()+($3||' minutes')::interval WHERE id=$1`,[ticketId,sla.acceptance_minutes,sla.first_response_minutes]);
        if(technicianId){await client.query(`INSERT INTO public.ticket_assignment_history(ticket_id,new_technician_id,source,score,reason) VALUES($1,$2,'AUTOMATIC',$3,$4)`,[ticketId,technicianId,assignment.score,assignment.reasons.join(', ')]);await client.query(`INSERT INTO public.technician_notifications(technician_id,ticket_id,type,title,message) VALUES($1,$2,'NEW_TICKET','Novo atendimento',$3)`,[technicianId,ticketId,subject]);}
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      const trackingLink = `${appBaseUrl(req)}/suporte/ticket/${ticketId}?token=${guestToken}`;
      let whatsappNotice = { sent: false, reason: 'not_attempted' };
      try {
        whatsappNotice = await forwardSupportTicketToWhatsApp(client, { ticketId, name, email, phone, subject, message, trackingLink });
      } catch (whatsappError) {
        console.error('[SUPPORT] Falha ao encaminhar chamado para o WhatsApp:', whatsappError);
        whatsappNotice = { sent: false, reason: 'exception' };
      }
      if (!whatsappNotice.sent) console.warn('[SUPPORT_WHATSAPP_FORWARD] Chamado não notificado no WhatsApp:', { ticketId, reason: whatsappNotice.reason });
      const autoReply = await tryAutomaticSupportReply(client, ticketId);
      return json(res, 201, { ticketId, trackingLink, routedToTechnician: Boolean(technicianId), routing: technicalCategories.has(service.category) ? 'client-admin-technician' : 'client-admin', autoReplyStatus: autoReply.status });
    }

    if (url.pathname === '/api/support/create-ticket') {
      const body = await readJson(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim();
      const phone = String(body.phone || '').trim();
      const company = String(body.company || '').trim();
      const subject = String(body.subject || '').trim();
      const message = String(body.message || '').trim();

      if (!name || !email || !subject || !message) {
        return json(res, 400, { error: 'Preencha nome, e-mail, assunto e mensagem.' });
      }
      if (name.length > 200 || email.length > 320 || subject.length > 300 || message.length > 10000) {
        return json(res, 400, { error: 'Um ou mais campos excedem o tamanho permitido.' });
      }

      const sessionProfile = await getSessionProfile(req, client);
      const ticketId = randomUUID();
      const messageId = randomUUID();
      const guestToken = randomBytes(32).toString('hex');

      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO public.support_tickets
             (id, name, email, phone, company, subject, message, user_id, guest_token)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            ticketId,
            name,
            email,
            phone || null,
            company || null,
            subject,
            message,
            sessionProfile?.id || null,
            guestToken,
          ],
        );
        await client.query(
          `INSERT INTO public.ticket_messages
             (id, ticket_id, sender_role, message, sender_name)
           VALUES ($1, $2, 'client', $3, $4)`,
          [messageId, ticketId, message, name],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }

      const trackingLink = `${appBaseUrl(req)}/suporte/ticket/${ticketId}?token=${guestToken}`;
      try {
        await sendSupportTicketEmail({ email, message, name, subject, trackingLink, ticketId });
      } catch (emailError) {
        console.error('Failed to send support ticket email:', emailError);
      }
      let whatsappNotice = { sent: false, reason: 'not_attempted' };
      try {
        whatsappNotice = await forwardSupportTicketToWhatsApp(client, { ticketId, name, email, phone, subject, message, trackingLink });
      } catch (whatsappError) {
        console.error('Failed to forward support ticket to WhatsApp:', whatsappError);
        whatsappNotice = { sent: false, reason: 'exception' };
      }
      if (!whatsappNotice.sent) console.warn('[SUPPORT_WHATSAPP_FORWARD] Chamado não notificado no WhatsApp:', { ticketId, reason: whatsappNotice.reason });

      const autoReply = await tryAutomaticSupportReply(client, ticketId);
      return json(res, 200, { status: 'success', ticketId, guestToken, trackingLink, autoReplyStatus: autoReply.status });
    }

    if (url.pathname === '/api/support/list-tickets') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuario nao autenticado.' });

      await client.query('BEGIN');
      try {
        await client.query(
          `UPDATE public.support_tickets
           SET user_id = $1
           WHERE user_id IS NULL AND LOWER(email) = LOWER($2)`,
          [sessionProfile.id, sessionProfile.email],
        );
        const result = await client.query(
          `SELECT t.id,t.subject,t.status,t.created_at,t.resolved_at,t.client_last_read_at,
                  latest.latest_message_at,latest.latest_sender_role,
                  COALESCE(latest.unread_messages,0)::int AS unread_messages
           FROM public.support_tickets t
           LEFT JOIN LATERAL (
             SELECT MAX(m.created_at) AS latest_message_at,
                    (ARRAY_AGG(m.sender_role ORDER BY m.created_at DESC))[1] AS latest_sender_role,
                    COUNT(*) FILTER (
                      WHERE m.sender_role IN ('admin','technician')
                        AND m.created_at > COALESCE(t.client_last_read_at,t.created_at)
                    ) AS unread_messages
             FROM public.ticket_messages m WHERE m.ticket_id=t.id
           ) latest ON TRUE
           WHERE t.user_id = $1
           ORDER BY COALESCE(latest.latest_message_at,t.created_at) DESC`,
          [sessionProfile.id],
        );
        await client.query('COMMIT');
        return json(res, 200, { tickets: result.rows });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    if (url.pathname === '/api/admin/support-ai/settings') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!hasPermission(sessionProfile, 'support.view')) return json(res, sessionProfile ? 403 : 401, { error: 'Permissão de suporte necessária.' });
      const [settings, globalAi] = await Promise.all([
        client.query(`SELECT mode,confidence_threshold,max_auto_replies,business_hours_only,
          business_hours_start,business_hours_end,timezone,updated_at FROM public.support_ai_settings WHERE singleton=TRUE`),
        client.query(`SELECT value FROM public.automation_settings WHERE key='ai.enabled'`),
      ]);
      return json(res, 200, { settings: settings.rows[0], globalAiEnabled: globalAi.rows[0]?.value === true });
    }

    if (url.pathname === '/api/admin/support-ai/settings/update') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!hasPermission(sessionProfile, 'support.manage')) return json(res, sessionProfile ? 403 : 401, { error: 'Permissão para gerenciar suporte necessária.' });
      const body = await readJson(req);
      const mode = String(body.mode || 'draft');
      const confidence = Number(body.confidenceThreshold);
      const maxReplies = Number(body.maxAutoReplies);
      const start = String(body.businessHoursStart || '08:00');
      const end = String(body.businessHoursEnd || '18:00');
      if (!['off','draft','auto'].includes(mode)) return json(res, 400, { error: 'Modo de IA inválido.' });
      if (!Number.isFinite(confidence) || confidence < 0.5 || confidence > 1) return json(res, 400, { error: 'A confiança mínima deve ficar entre 50% e 100%.' });
      if (!Number.isInteger(maxReplies) || maxReplies < 1 || maxReplies > 20) return json(res, 400, { error: 'O limite deve ficar entre 1 e 20 respostas.' });
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end) || start >= end) return json(res, 400, { error: 'Horário de atendimento inválido.' });
      const result = await client.query(
        `UPDATE public.support_ai_settings SET mode=$1,confidence_threshold=$2,max_auto_replies=$3,
         business_hours_only=$4,business_hours_start=$5,business_hours_end=$6,timezone='America/Sao_Paulo',
         updated_by=$7,updated_at=NOW() WHERE singleton=TRUE RETURNING *`,
        [mode, confidence, maxReplies, body.businessHoursOnly === true, start, end, sessionProfile.id],
      );
      await client.query(
        `INSERT INTO public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
         VALUES($1,'support.ai_settings.updated','support_ai_settings','singleton',$2)`,
        [sessionProfile.id, JSON.stringify({ mode, confidence, maxReplies, businessHoursOnly: body.businessHoursOnly === true, start, end })],
      );
      const pending = mode === 'auto' ? await processPendingSupportAutoReplies(client, 1) : null;
      return json(res, 200, { settings: result.rows[0], pending });
    }

    if (url.pathname === '/api/admin/support-ticket/ai-pause') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!hasPermission(sessionProfile, 'support.manage')) return json(res, sessionProfile ? 403 : 401, { error: 'Permissão para gerenciar suporte necessária.' });
      const body = await readJson(req);
      const ticketId = String(body.ticketId || '');
      if (!UUID_PATTERN.test(ticketId)) return json(res, 400, { error: 'Chamado inválido.' });
      const result = await client.query(
        `UPDATE public.support_tickets SET ai_paused=$2,ai_last_decision=$3,ai_last_decision_at=NOW()
         WHERE id=$1 RETURNING id,ai_paused,ai_auto_reply_count,ai_last_decision`,
        [ticketId, body.paused === true, body.paused === true ? 'manually_paused' : 'manually_resumed'],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Chamado não encontrado.' });
      await client.query(
        `INSERT INTO public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
         VALUES($1,'support.ai_ticket_pause.changed','support_ticket',$2,$3)`,
        [sessionProfile.id, ticketId, JSON.stringify({ paused: body.paused === true })],
      );
      const autoReply = body.paused === true ? null : await tryAutomaticSupportReply(client, ticketId);
      return json(res, 200, { ticket: result.rows[0], autoReplyStatus: autoReply?.status || null });
    }

    if (url.pathname === '/api/admin/list-support-tickets') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuario nao autenticado.' });
      if (!hasPermission(sessionProfile, 'support.view')) return json(res, 403, { error: 'Permissão de suporte necessária.' });

      const [result, technicians] = await Promise.all([client.query(
        `SELECT id, name, email, phone, company, subject, message, status,
                created_at, resolved_at, user_id, assigned_technician_id, priority,
                technical_notes, started_at,service_slug,service_category,service_mode,service_city,service_state,
                assignment_status,assignment_score,assignment_reason,assignment_source,
                ai_paused,ai_auto_reply_count,ai_last_decision,ai_last_decision_at
         FROM public.support_tickets
         ORDER BY created_at DESC`,
      ), client.query(`SELECT id, name, email FROM public.profiles WHERE role = 'technician' ORDER BY name`)]);
      return json(res, 200, { tickets: result.rows, technicians: technicians.rows });
    }

    if (url.pathname === '/api/admin/support-ticket/ai-suggestion') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuário não autenticado.' });
      if (!hasPermission(sessionProfile, 'support.manage')) return json(res, 403, { error: 'Permissão para gerenciar suporte necessária.' });
      const supportAi = (await client.query(`SELECT mode FROM public.support_ai_settings WHERE singleton=TRUE`)).rows[0];
      if (!supportAi || supportAi.mode === 'off') return json(res, 409, { error: 'A IA do suporte está desativada nas configurações de suporte.' });

      const body = await readJson(req);
      const ticketId = String(body.ticketId || '');
      if (!UUID_PATTERN.test(ticketId)) return json(res, 400, { error: 'Chamado inválido.' });

      const ticket = (await client.query(
        `SELECT id, name, company, subject, message, status, priority, service_slug,
                service_category, service_mode, created_at
         FROM public.support_tickets WHERE id = $1`,
        [ticketId],
      )).rows[0];
      if (!ticket) return json(res, 404, { error: 'Chamado não encontrado.' });

      const messages = (await client.query(
        `SELECT sender_role, sender_name, message, created_at
         FROM public.ticket_messages
         WHERE ticket_id = $1
         ORDER BY created_at DESC
         LIMIT 20`,
        [ticketId],
      )).rows.reverse();

      const generated = await new AIService(client).generate({
        purpose: 'support_reply_draft',
        contextOverride: {
          ticket: {
            customerName: ticket.name,
            company: ticket.company,
            subject: ticket.subject,
            initialMessage: ticket.message,
            status: ticket.status,
            priority: ticket.priority,
            service: ticket.service_slug,
            category: ticket.service_category,
            serviceMode: ticket.service_mode,
            createdAt: ticket.created_at,
          },
          conversation: messages,
          instruction: 'Prepare uma resposta de suporte para revisão humana. Não afirme que uma ação foi executada.',
        },
        entityType: 'support_ticket',
        entityId: ticketId,
        maxTokens: 700,
      });

      await client.query(
        `INSERT INTO public.audit_log(actor_user_id, action, entity_type, entity_id, metadata)
         VALUES($1, 'support.ai_suggestion.generated', 'support_ticket', $2, $3)`,
        [sessionProfile.id, ticketId, JSON.stringify({ aiRunId: generated.aiRunId })],
      );
      return json(res, 200, { suggestion: generated.result, aiRunId: generated.aiRunId });
    }

    if (url.pathname === '/api/admin/update-ticket-status') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuario nao autenticado.' });
      if (!hasPermission(sessionProfile, 'support.manage')) return json(res, 403, { error: 'Permissão para gerenciar suporte necessária.' });

      const body = await readJson(req);
      const validStatuses = new Set(['aberto', 'respondido', 'fechado']);
      if (!body.ticketId || !validStatuses.has(body.status)) {
        return json(res, 400, { error: 'Chamado ou status invalido.' });
      }
      const result = await client.query(
        `UPDATE public.support_tickets
         SET status = $1,
             resolved_at = CASE WHEN $1 = 'fechado' THEN NOW() ELSE NULL END
         WHERE id = $2
         RETURNING id, status, resolved_at`,
        [body.status, body.ticketId],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Chamado nao encontrado.' });
      return json(res, 200, { status: 'success', ticket: result.rows[0] });
    }

    if (url.pathname === '/api/admin/assign-support-ticket') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!hasPermission(sessionProfile, 'support.manage')) return json(res, sessionProfile ? 403 : 401, { error: 'Permissão para gerenciar suporte necessária.' });
      const body = await readJson(req);
      const technicianId = body.technicianId || null;
      if (technicianId) {
        const technician = await client.query(`SELECT 1 FROM public.profiles WHERE id = $1 AND role = 'technician'`, [technicianId]);
        if (!technician.rows[0]) return json(res, 400, { error: 'Técnico inválido.' });
      }
      const previous=await client.query('SELECT assigned_technician_id FROM public.support_tickets WHERE id=$1',[body.ticketId]);
      const result = await client.query(
        `UPDATE public.support_tickets SET assigned_technician_id = $1, priority = $2, assignment_status=$3,assignment_source='MANUAL',assignment_reason=$4,
           operational_status=$6,
           accepted_at=CASE WHEN assigned_technician_id IS DISTINCT FROM $1 THEN NULL ELSE accepted_at END
         WHERE id = $5 RETURNING id, assigned_technician_id, priority, assignment_status, operational_status`,
        [technicianId, ['baixa','normal','alta','urgente'].includes(body.priority) ? body.priority : 'normal',technicianId?'ASSIGNED':'AWAITING_MANUAL',String(body.reason||'Atribuição manual pelo administrador').slice(0,1000),body.ticketId,technicianId?'ASSIGNED':'REQUESTED'],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Chamado não encontrado.' });
      await client.query(`INSERT INTO public.ticket_assignment_history(ticket_id,previous_technician_id,new_technician_id,source,reason,changed_by) VALUES($1,$2,$3,'MANUAL',$4,$5)`,[body.ticketId,previous.rows[0]?.assigned_technician_id||null,technicianId,String(body.reason||'Atribuição manual pelo administrador').slice(0,1000),sessionProfile.id]);
      return json(res, 200, { ticket: result.rows[0] });
    }

    if (url.pathname === '/api/admin/ticket-assignment-options') {
      const sessionProfile=await getSessionProfile(req,client);if(!hasPermission(sessionProfile,'support.view'))return json(res,sessionProfile?403:401,{error:'Permissão de suporte necessária.'});
      const ticket=(await client.query(`SELECT id,service_slug,service_mode,service_city,service_state,required_specialty FROM public.support_tickets WHERE id=$1`,[url.searchParams.get('ticketId')])).rows[0];
      if(!ticket)return json(res,404,{error:'Chamado não encontrado.'});
      const candidates=await rankTechnicians(client,{serviceSlug:ticket.service_slug,mode:ticket.service_mode||'FLEXIBLE',city:ticket.service_city,state:ticket.service_state,requiredSpecialty:ticket.required_specialty});
      return json(res,200,{candidates:candidates.map(c=>({id:c.id,name:c.name,eligible:c.eligible,score:c.score,reasons:c.reasons,failures:c.failures,availability_status:c.availability_status,active_tickets:c.active_tickets,max_simultaneous_tickets:c.max_simultaneous_tickets,home_city:c.home_city,technical_level:c.technical_level}))});
    }

    if (url.pathname === '/api/technician/tickets') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'technician') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para técnicos.' });
      await ensureServiceOrderSchema(client);
      const result = await client.query(
        `SELECT t.id, t.name, t.company, t.phone, t.subject, t.message, t.status, t.priority, t.technical_notes,
                t.created_at, t.started_at, t.resolved_at,t.assignment_status,t.operational_status,t.service_mode,t.service_city,t.service_state,t.sla_accept_by,t.sla_response_by,
                o.id AS service_order_id, o.order_number AS service_order_number, o.status AS service_order_status,
                EXISTS(SELECT 1 FROM public.ticket_time_entries te WHERE te.ticket_id=t.id AND te.ended_at IS NULL) AS timer_running
         FROM public.support_tickets t
         LEFT JOIN public.service_orders o ON o.ticket_id=t.id
         WHERE t.assigned_technician_id = $1 ORDER BY
           CASE t.priority WHEN 'urgente' THEN 1 WHEN 'alta' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END, t.created_at`,
        [sessionProfile.id],
      );
      return json(res, 200, { tickets: result.rows });
    }

    if (url.pathname === '/api/technician/update-ticket') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'technician') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para técnicos.' });
      const body = await readJson(req);
      if (!['aberto','respondido','fechado'].includes(body.status)) return json(res, 400, { error: 'Status inválido.' });
      const result = await client.query(
        `UPDATE public.support_tickets SET status = $1, technical_notes = $2,
           resolved_at = CASE WHEN $1 = 'fechado' THEN NOW() ELSE NULL END,
           started_at = COALESCE(started_at, NOW())
         WHERE id = $3 AND assigned_technician_id = $4
         RETURNING id, status, technical_notes, resolved_at, started_at`,
        [body.status, String(body.technicalNotes || '').trim().slice(0, 10000) || null, body.ticketId, sessionProfile.id],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Chamado não encontrado ou não atribuído a você.' });
      return json(res, 200, { ticket: result.rows[0] });
    }

    if (url.pathname === '/api/technician/resources') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'technician') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para técnicos.' });
      const result = await client.query(
        `SELECT id, name, description, category, platform, version, url
         FROM public.technical_resources WHERE active = TRUE ORDER BY category, sort_order, name`,
      );
      return json(res, 200, { resources: result.rows });
    }

    if (url.pathname === '/api/technician/equipment') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'technician') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para técnicos.' });
      const result = await client.query(
        `SELECT DISTINCT e.*, p.name AS customer_name, p.company AS customer_company
         FROM public.customer_equipment e
         JOIN public.profiles p ON p.id = e.user_id
         JOIN public.support_tickets t ON t.user_id = e.user_id
         WHERE t.assigned_technician_id = $1
         ORDER BY p.name, e.name`, [sessionProfile.id],
      );
      return json(res, 200, { equipment: result.rows });
    }

    if (url.pathname === '/api/admin/technical-resources') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const result = await client.query('SELECT * FROM public.technical_resources ORDER BY category, sort_order, name');
      return json(res, 200, { resources: result.rows });
    }

    if (url.pathname === '/api/admin/technical-resources/save') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const body = await readJson(req);
      if (!String(body.name || '').trim() || !['tool','driver','document','script','knowledge'].includes(body.category) || !/^https?:\/\//i.test(String(body.url || ''))) {
        return json(res, 400, { error: 'Nome, categoria e URL HTTP(S) válida são obrigatórios.' });
      }
      const result = body.id
        ? await client.query(
            `UPDATE public.technical_resources SET name=$1,description=$2,category=$3,platform=$4,version=$5,url=$6,active=$7,sort_order=$8,manufacturer=$9,model=$10,official=$11,last_verified_at=$12,updated_at=NOW()
             WHERE id=$13 RETURNING *`, [body.name.trim(), String(body.description || '').trim(), body.category, String(body.platform || 'Todos').trim(), String(body.version || '').trim() || null, body.url.trim(), body.active !== false, Number(body.sortOrder || 0),String(body.manufacturer||'').trim()||null,String(body.model||'').trim()||null,body.official===true,body.lastVerifiedAt||null,body.id])
        : await client.query(
            `INSERT INTO public.technical_resources(name,description,category,platform,version,url,active,sort_order,manufacturer,model,official,last_verified_at,created_by)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`, [body.name.trim(), String(body.description || '').trim(), body.category, String(body.platform || 'Todos').trim(), String(body.version || '').trim() || null, body.url.trim(), body.active !== false, Number(body.sortOrder || 0),String(body.manufacturer||'').trim()||null,String(body.model||'').trim()||null,body.official===true,body.lastVerifiedAt||null,sessionProfile.id]);
      if (!result.rows[0]) return json(res, 404, { error: 'Recurso não encontrado.' });
      return json(res, 200, { resource: result.rows[0] });
    }

    if (url.pathname === '/api/admin/technical-resources/delete') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      await client.query('DELETE FROM public.technical_resources WHERE id = $1', [(await readJson(req)).id]);
      return json(res, 200, { status: 'success' });
    }

    if (url.pathname === '/api/admin/equipment') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const result = await client.query(`SELECT e.*, p.name AS customer_name, p.email AS customer_email FROM public.customer_equipment e JOIN public.profiles p ON p.id=e.user_id ORDER BY p.name,e.name`);
      const customers = await client.query(`SELECT id,name,email,company FROM public.profiles WHERE role='client' ORDER BY name`);
      return json(res, 200, { equipment: result.rows, customers: customers.rows });
    }

    if (url.pathname === '/api/admin/equipment/save') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const body = await readJson(req);
      if (!body.userId || !String(body.name || '').trim() || !String(body.equipmentType || '').trim()) return json(res, 400, { error: 'Cliente, nome e tipo são obrigatórios.' });
      const values = [body.userId, body.name.trim(), body.equipmentType.trim(), String(body.manufacturer || '').trim() || null, String(body.model || '').trim() || null, String(body.serialNumber || '').trim() || null, String(body.operatingSystem || '').trim() || null, String(body.notes || '').trim() || null, ['active','maintenance','retired'].includes(body.status) ? body.status : 'active'];
      const result = body.id
        ? await client.query(`UPDATE public.customer_equipment SET user_id=$1,name=$2,equipment_type=$3,manufacturer=$4,model=$5,serial_number=$6,operating_system=$7,notes=$8,status=$9,updated_at=NOW() WHERE id=$10 RETURNING *`, [...values, body.id])
        : await client.query(`INSERT INTO public.customer_equipment(user_id,name,equipment_type,manufacturer,model,serial_number,operating_system,notes,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, values);
      if (!result.rows[0]) return json(res, 404, { error: 'Equipamento não encontrado.' });
      return json(res, 200, { equipment: result.rows[0] });
    }

    if (url.pathname === '/api/admin/equipment/delete') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      await client.query('DELETE FROM public.customer_equipment WHERE id = $1', [(await readJson(req)).id]);
      return json(res, 200, { status: 'success' });
    }

    if (url.pathname === '/api/client/equipment') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile || sessionProfile.role !== 'client') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para clientes.' });
      const result = await client.query(
        `SELECT id,name,equipment_type,manufacturer,model,serial_number,operating_system,status,notes,updated_at
         FROM public.customer_equipment WHERE user_id=$1 ORDER BY name`, [sessionProfile.id],
      );
      return json(res, 200, { equipment: result.rows });
    }

    if (url.pathname === '/api/support/get-ticket') {
      const ticketId = url.searchParams.get('id');
      const guestToken = url.searchParams.get('token');
      if (!ticketId) return json(res, 400, { error: 'Informe o chamado.' });

      const ticketResult = await client.query(
        `SELECT id, name, email, phone, company, subject, message, status,
                created_at, resolved_at, user_id, guest_token
         FROM public.support_tickets
         WHERE id = $1`,
        [ticketId],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) return json(res, 404, { error: 'Chamado nao encontrado.' });

      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile && !ticket.user_id && sessionProfile.email.toLowerCase() === ticket.email.toLowerCase()) {
        await client.query('UPDATE public.support_tickets SET user_id = $1 WHERE id = $2', [sessionProfile.id, ticket.id]);
        ticket.user_id = sessionProfile.id;
      }
      const guestAuthorized = guestToken && secureTextEqual(guestToken, ticket.guest_token);
      const sessionAuthorized = sessionProfile
        && (hasPermission(sessionProfile, 'support.view') || sessionProfile.id === ticket.user_id);
      if (!guestAuthorized && !sessionAuthorized) {
        return json(res, 403, { error: 'Acesso negado a este chamado.' });
      }
      if (!hasPermission(sessionProfile, 'support.manage')) {
        await client.query('UPDATE public.support_tickets SET client_last_read_at=NOW() WHERE id=$1', [ticket.id]);
      }

      const messagesResult = await client.query(
        `SELECT id, sender_role, message, created_at, sender_name
         FROM public.ticket_messages
         WHERE ticket_id = $1
         ORDER BY created_at ASC`,
        [ticket.id],
      );
      const clientTicket = { ...ticket };
      delete clientTicket.guest_token;
      return json(res, 200, { ticket: clientTicket, messages: messagesResult.rows });
    }

    if (url.pathname === '/api/support/reply-ticket') {
      const body = await readJson(req);
      const ticketId = String(body.ticketId || '');
      const message = String(body.message || '').trim();
      if (!ticketId || !message) return json(res, 400, { error: 'Informe o chamado e a mensagem.' });
      if (message.length > 10000) return json(res, 400, { error: 'Mensagem muito longa.' });

      const ticketResult = await client.query(
        `SELECT id, user_id, guest_token, name, email, subject, status
         FROM public.support_tickets
         WHERE id = $1`,
        [ticketId],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) return json(res, 404, { error: 'Chamado nao encontrado.' });
      if (ticket.status === 'fechado') return json(res, 409, { error: 'Este chamado esta fechado.' });

      const sessionProfile = await getSessionProfile(req, client);
      const guestAuthorized = body.token && secureTextEqual(body.token, ticket.guest_token);
      let senderRole = 'client';
      let senderName = ticket.name;
      let linkUserId = null;

      if (!guestAuthorized && hasPermission(sessionProfile, 'support.manage')) {
        senderRole = 'admin';
        senderName = sessionProfile.name || sessionProfile.email;
      } else if (!guestAuthorized && sessionProfile
        && (sessionProfile.id === ticket.user_id
          || (!ticket.user_id && sessionProfile.email.toLowerCase() === ticket.email.toLowerCase()))) {
        senderName = sessionProfile.name || ticket.name;
        linkUserId = ticket.user_id ? null : sessionProfile.id;
      } else if (!guestAuthorized) {
        return json(res, 403, { error: 'Acesso negado a este chamado.' });
      }

      const newStatus = senderRole === 'admin' ? 'respondido' : 'aberto';
      let savedMessage;
      await client.query('BEGIN');
      try {
        if (linkUserId) {
          await client.query('UPDATE public.support_tickets SET user_id = $1 WHERE id = $2', [linkUserId, ticket.id]);
        }
        const messageResult = await client.query(
          `INSERT INTO public.ticket_messages
             (id, ticket_id, sender_role, message, sender_name)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, sender_role, message, created_at, sender_name`,
          [randomUUID(), ticket.id, senderRole, message, senderName],
        );
        savedMessage = messageResult.rows[0];
        await client.query(
          `UPDATE public.support_tickets
           SET status = $1, resolved_at = NULL,
               client_last_read_at = CASE WHEN $3='client' THEN NOW() ELSE client_last_read_at END
           WHERE id = $2`,
          [newStatus, ticket.id, senderRole],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      if (senderRole === 'client') {
        let replyNotice = { sent: false, reason: 'not_attempted' };
        try {
          replyNotice = await forwardSupportTicketToWhatsApp(client, {
            kind: 'reply',
            ticketId: ticket.id,
            name: senderName,
            subject: ticket.subject,
            message,
            trackingLink: `${appBaseUrl(req)}/suporte/ticket/${ticket.id}?token=${ticket.guest_token}`,
          });
        } catch (whatsappError) {
          console.error('[SUPPORT] Falha ao encaminhar resposta para o WhatsApp:', whatsappError);
          replyNotice = { sent: false, reason: 'exception' };
        }
        if (!replyNotice.sent) console.warn('[SUPPORT_WHATSAPP_FORWARD] Resposta do cliente não notificada no WhatsApp:', { ticketId: ticket.id, reason: replyNotice.reason });
      }
      const autoReply = senderRole === 'client'
        ? await tryAutomaticSupportReply(client, ticket.id)
        : { status: 'not_client_message' };
      return json(res, 200, {
        status: 'success',
        message: savedMessage,
        autoReply: autoReply.message || null,
        autoReplyStatus: autoReply.status,
      });
    }

    if (url.pathname === '/api/admin/permissions/users') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const result = await client.query(`
        SELECT p.id, p.name, p.email, p.role,
               COALESCE((SELECT jsonb_object_agg(up.permission_key, up.granted)
                         FROM public.user_permissions up WHERE up.user_id = p.id), '{}'::jsonb) AS permission_overrides
        FROM public.profiles p
        WHERE p.role IN ('admin', 'financial', 'support')
        ORDER BY CASE p.role WHEN 'admin' THEN 1 WHEN 'financial' THEN 2 ELSE 3 END, p.name, p.email
      `);
      return json(res, 200, {
        catalog: PERMISSION_CATALOG,
        users: result.rows.map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          permissions: effectivePermissions(row.role, row.permission_overrides),
        })),
      });
    }

    if (url.pathname === '/api/admin/permissions/users/update') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') return json(res, sessionProfile ? 403 : 401, { error: 'Acesso exclusivo para administradores.' });
      const body = await readJson(req);
      const userId = String(body.userId || '');
      const permissions = Array.isArray(body.permissions) ? [...new Set(body.permissions.map(String))] : [];
      if (!UUID_PATTERN.test(userId) || permissions.some((key) => !PERMISSION_KEYS.includes(key))) {
        return json(res, 400, { error: 'Usuário ou permissões inválidos.' });
      }
      const target = (await client.query(`SELECT id, role FROM public.profiles WHERE id=$1`, [userId])).rows[0];
      if (!target) return json(res, 404, { error: 'Usuário não encontrado.' });
      if (!['financial', 'support'].includes(target.role)) return json(res, 409, { error: 'Somente usuários Financeiro ou Suporte possuem permissões editáveis.' });
      await client.query('BEGIN');
      try {
        for (const key of PERMISSION_KEYS) {
          await client.query(
            `INSERT INTO public.user_permissions(user_id,permission_key,granted,updated_by,updated_at)
             VALUES($1,$2,$3,$4,NOW())
             ON CONFLICT(user_id,permission_key) DO UPDATE SET granted=EXCLUDED.granted,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
            [userId, key, permissions.includes(key), sessionProfile.id],
          );
        }
        await client.query(
          `INSERT INTO public.audit_log(actor_user_id,action,entity_type,entity_id,metadata)
           VALUES($1,'user.permissions.updated','profile',$2,$3)`,
          [sessionProfile.id, userId, JSON.stringify({ permissions })],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      return json(res, 200, { status: 'success', permissions });
    }

    if (url.pathname === '/api/admin/users') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuário não autenticado.' });
      if (sessionProfile.role !== 'admin' && !hasPermission(sessionProfile, 'finance.view')) return json(res, 403, { error: 'Permissão insuficiente.' });
      if (sessionProfile.role !== 'admin') return json(res, 200, { users: [] });

      await ensurePartnerSchema(client);
      const result = await client.query(`
        SELECT p.id, p.email, p.name, p.company, p.phone, p.avatar_initials, p.created_at,
               CASE
                 WHEN p.role IN ('admin', 'technician', 'financial', 'support') THEN p.role
                 WHEN pp.id IS NOT NULL THEN 'partner'
                 ELSE 'client'
               END AS role,
               pp.status AS partner_status,
               pp.decision_reason AS partner_decision_reason
        FROM public.profiles p
        LEFT JOIN public.partner_profiles pp ON pp.user_id = p.id
        ORDER BY p.name NULLS LAST, p.email
      `);
      return json(res, 200, { users: result.rows });
    }

    if (url.pathname === '/api/admin/update-user') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuário não autenticado.' });
      if (sessionProfile.role !== 'admin') return json(res, 403, { error: 'Acesso exclusivo para administradores.' });

      const body = await readJson(req);
      const targetUserId = String(body.targetUserId || '');
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const role = String(body.role || 'client');
      const password = String(body.password || '');
      if (!targetUserId || !name || !email) {
        return json(res, 400, { error: 'Usuário, nome e e-mail são obrigatórios.' });
      }
      if (!['client', 'admin', 'partner', 'technician', 'financial', 'support'].includes(role)) {
        return json(res, 400, { error: 'Perfil de acesso inválido.' });
      }
      if (password && password.length < MIN_PASSWORD_LENGTH) {
        return json(res, 400, { error: MIN_PASSWORD_ERROR });
      }
      const existingUser = (await client.query('SELECT role FROM public.profiles WHERE id=$1', [targetUserId])).rows[0];
      if (!existingUser) return json(res, 404, { error: 'Usuário não encontrado.' });

      await client.query('BEGIN');
      try {
        const result = await client.query(
          `UPDATE public.profiles
           SET name = $1, email = $2, company = $3, phone = $4,
               role = CASE WHEN $5 IN ('admin', 'technician', 'financial', 'support') THEN $5 ELSE 'client' END
           WHERE id = $6
           RETURNING id, email, name, company, phone, role, avatar_initials, created_at`,
          [name, email, String(body.company || '').trim(), String(body.phone || '').trim(), role, targetUserId],
        );
        if (!result.rows[0]) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Usuário não encontrado.' });
        }
        if (existingUser.role !== result.rows[0].role) {
          await client.query('DELETE FROM public.user_permissions WHERE user_id=$1', [targetUserId]);
          if (role === 'financial' || role === 'support') {
            const defaults = defaultPermissions(role);
            for (const key of PERMISSION_KEYS) {
              await client.query(
                `INSERT INTO public.user_permissions(user_id,permission_key,granted,updated_by) VALUES($1,$2,$3,$4)`,
                [targetUserId, key, defaults.includes(key), sessionProfile.id],
              );
            }
          }
        }
        if (password) {
          await client.query(
            `UPDATE public.local_auth_users
             SET password_hash = $1, must_change_password = FALSE,
                 temporary_password_expires_at = NULL, updated_at = NOW()
             WHERE id = $2`,
            [hashPassword(password), targetUserId],
          );
        }
        await client.query('COMMIT');
        if (password) await bumpSessionVersion(client, targetUserId);
        return json(res, 200, { status: 'success', user: result.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK');
        if (String(error.message || '').includes('duplicate')) {
          return json(res, 409, { error: 'Este e-mail já está em uso.' });
        }
        throw error;
      }
    }

    if (url.pathname === '/api/admin/update-user-password') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuário não autenticado.' });
      if (sessionProfile.role !== 'admin') return json(res, 403, { error: 'Acesso exclusivo para administradores.' });

      const body = await readJson(req);
      const targetUserId = String(body.targetUserId || '');
      const password = String(body.password || '');
      if (!UUID_PATTERN.test(targetUserId)) return json(res, 400, { error: 'Usuário inválido.' });
      if (password.length < MIN_PASSWORD_LENGTH) return json(res, 400, { error: MIN_PASSWORD_ERROR });
      if (password.length > 128) return json(res, 400, { error: 'A nova senha deve conter no máximo 128 caracteres.' });

      const result = await client.query(
        `UPDATE public.local_auth_users
         SET password_hash = $1, must_change_password = FALSE,
             temporary_password_expires_at = NULL, updated_at = NOW()
         WHERE id = $2
         RETURNING id`,
        [hashPassword(password), targetUserId],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Usuário não encontrado ou sem acesso por senha local.' });
      await bumpSessionVersion(client, targetUserId);
      return json(res, 200, { status: 'success' });
    }

    if (url.pathname === '/api/admin/delete-item') {
      const sessionProfile = await getSessionProfile(req, client);
      if (!sessionProfile) return json(res, 401, { error: 'Usuário não autenticado.' });
      if (sessionProfile.role !== 'admin') return json(res, 403, { error: 'Acesso exclusivo para administradores.' });

      const body = await readJson(req);
      const { type, id } = body;
      if (!type || !id) return json(res, 400, { error: 'Faltam parâmetros obrigatórios: type e id.' });

      await client.query('BEGIN');
      try {
        let deleteQuery = '';
        if (type === 'client') {
          deleteQuery = 'DELETE FROM public.profiles WHERE id = $1';
        } else if (type === 'project') {
          deleteQuery = 'DELETE FROM public.projects WHERE id = $1';
        } else if (type === 'quote') {
          deleteQuery = 'DELETE FROM public.quotes WHERE id = $1';
        } else if (type === 'payment') {
          deleteQuery = 'DELETE FROM public.payments WHERE id = $1';
        } else {
          await client.query('ROLLBACK');
          return json(res, 400, { error: `Tipo de item inválido: ${type}` });
        }

        const dbRes = await client.query(deleteQuery, [id]);
        await client.query('COMMIT');
        return json(res, 200, { status: 'success', message: `${type} removido com sucesso`, rowsAffected: dbRes.rowCount });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    // =========================================================
    // SISTEMA DE BACKUP EMPRESARIAL CORPORATIVO (NEXTIA 2.0)
    // =========================================================

    // Garante tabelas relacionais de backups e auditoria
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.backups (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        filename TEXT NOT NULL,
        object_key TEXT NOT NULL,
        size NUMERIC DEFAULT 0,
        checksum TEXT,
        error_message TEXT,
        error_details TEXT,
        backup_type TEXT DEFAULT 'full',
        storage_provider TEXT NOT NULL DEFAULT 'minio',
        storage_account TEXT,
        storage_asset_id TEXT,
        storage_public_id TEXT,
        storage_version BIGINT,
        status TEXT DEFAULT 'PENDING',
        created_by TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS error_message TEXT;
      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS error_details TEXT;
      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'minio';
      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS storage_account TEXT;
      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS storage_asset_id TEXT;
      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS storage_public_id TEXT;
      ALTER TABLE public.backups ADD COLUMN IF NOT EXISTS storage_version BIGINT;
      CREATE SEQUENCE IF NOT EXISTS public.backup_storage_rotation_seq;

      CREATE TABLE IF NOT EXISTS public.backup_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        backup_id UUID REFERENCES public.backups(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        user_id TEXT,
        details TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Helper: Registra log de auditoria corporativa
    const logAuditAction = async (backupId, action, userId, details) => {
      console.info(`[BACKUP] ${action}`, { backupId, details });
      try {
        await client.query(
          `INSERT INTO public.backup_logs (backup_id, action, user_id, details) VALUES ($1, $2, $3, $4)`,
          [backupId, action, userId || 'system', details || '']
        );
      } catch (e) {
        console.error('[BACKUP AUDIT LOG ERR]', e.message);
      }
    };

    // Helper: POSIX USTAR TAR + GZIP builder
    const buildTarGzArchive = (fileList) => {
      const blocks = [];
      for (const file of fileList) {
        const filePath = file.path.replace(/\\/g, '/').replace(/^\//, '');
        const dataBuf = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data, 'utf-8');

        const header = Buffer.alloc(512);
        header.write(filePath.substring(0, 100), 0, 100, 'utf-8');
        header.write('0000644\0', 100, 8, 'utf-8'); // mode
        header.write('0000000\0', 108, 8, 'utf-8'); // uid
        header.write('0000000\0', 116, 8, 'utf-8'); // gid
        header.write(dataBuf.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'utf-8'); // size
        header.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 12, 'utf-8'); // mtime
        header.write('        ', 148, 8, 'utf-8'); // chksum spaces
        header.write('0', 156, 1, 'utf-8'); // typeflag
        header.write('ustar\0', 257, 6, 'utf-8');
        header.write('00', 263, 2, 'utf-8');

        let chksum = 0;
        for (let i = 0; i < 512; i++) chksum += header[i];
        header.write(chksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'utf-8');

        blocks.push(header);
        blocks.push(dataBuf);
        const padding = (512 - (dataBuf.length % 512)) % 512;
        if (padding > 0) blocks.push(Buffer.alloc(padding));
      }
      blocks.push(Buffer.alloc(1024)); // 2 zero blocks end of tar
      return gzipSync(Buffer.concat(blocks));
    };

    // Helper: Descompactador de arquivo TAR.GZ
    const extractTarGzArchive = (tarGzBuffer) => {
      const tarBuf = gunzipSync(tarGzBuffer);
      const extractedFiles = [];
      let offset = 0;
      while (offset + 512 <= tarBuf.length) {
        const header = tarBuf.subarray(offset, offset + 512);
        if (header.every(b => b === 0)) break;

        const pathStr = header.toString('utf-8', 0, 100).replace(/\0/g, '').trim();
        const sizeStr = header.toString('utf-8', 124, 136).replace(/\0/g, '').trim();
        const size = parseInt(sizeStr, 8) || 0;

        offset += 512;
        if (pathStr) {
          const fileData = tarBuf.subarray(offset, offset + size);
          extractedFiles.push({ path: pathStr, data: fileData });
        }
        offset += Math.ceil(size / 512) * 512;
      }
      return extractedFiles;
    };

    const createBackupWorkspace = () => mkdtemp(join(tmpdir(), 'nextia-backup-'));

    const generateNodePostgresDump = async (dbClient) => {
      const lines = [
        '-- Nextia 2.0 Autonomous SQL Backup',
        `-- Generated at: ${new Date().toISOString()}`,
        '-- Database Engine: PostgreSQL Node Dump Generator',
        'SET statement_timeout = 0;',
        'SET client_encoding = \'UTF8\';',
        'SET standard_conforming_strings = on;',
        'SET check_function_bodies = false;',
        'SET xmloption = content;',
        'SET client_min_messages = warning;',
        'SET row_security = off;',
        '',
      ];

      // 1. Sequences
      try {
        const seqRes = await dbClient.query(`
          SELECT sequence_name
          FROM information_schema.sequences
          WHERE sequence_schema = 'public'
        `);
        for (const seq of seqRes.rows) {
          lines.push(`CREATE SEQUENCE IF NOT EXISTS public."${seq.sequence_name}";`);
        }
        if (seqRes.rows.length > 0) lines.push('');
      } catch (seqErr) {
        console.warn('[BACKUP DUMP] Warning reading sequences:', seqErr.message);
      }

      // 2. Tables
      const tablesRes = await dbClient.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name;
      `);
      const tableNames = tablesRes.rows.map((r) => r.table_name);

      for (const tableName of tableNames) {
        lines.push(`-- ------------------------------------------------------------`);
        lines.push(`-- Table structure & data for public."${tableName}"`);
        lines.push(`-- ------------------------------------------------------------`);

        const colRes = await dbClient.query(`
          SELECT column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1
          ORDER BY ordinal_position;
        `, [tableName]);

        const colDefs = colRes.rows.map((col) => {
          let typeDef = col.data_type.toUpperCase();
          if (typeDef === 'USER-DEFINED') typeDef = col.udt_name;
          else if (typeDef === 'ARRAY') typeDef = `${col.udt_name.replace(/^_/, '')}[]`;
          else if (col.character_maximum_length) typeDef += `(${col.character_maximum_length})`;

          let def = `"${col.column_name}" ${typeDef}`;
          if (col.column_default) def += ` DEFAULT ${col.column_default}`;
          if (col.is_nullable === 'NO') def += ' NOT NULL';
          return def;
        });

        lines.push(`CREATE TABLE IF NOT EXISTS public."${tableName}" (\n  ${colDefs.join(',\n  ')}\n);`);
        lines.push('');

        // Export table data
        try {
          const rowsRes = await dbClient.query(`SELECT * FROM public."${tableName}"`);
          if (rowsRes.rows.length > 0) {
            const cols = colRes.rows.map((c) => c.column_name);
            const colList = cols.map((c) => `"${c}"`).join(', ');

            for (const row of rowsRes.rows) {
              const values = cols.map((c) => {
                const val = row[c];
                if (val === null || val === undefined) return 'NULL';
                if (typeof val === 'boolean' || typeof val === 'number') return String(val);
                if (val instanceof Date) return `'${val.toISOString()}'::timestamptz`;
                if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
                return `'${String(val).replace(/'/g, "''")}'`;
              });
              lines.push(`INSERT INTO public."${tableName}" (${colList}) VALUES (${values.join(', ')}) ON CONFLICT DO NOTHING;`);
            }
            lines.push('');
          }
        } catch (dataErr) {
          console.warn(`[BACKUP DUMP] Warning exporting table ${tableName}:`, dataErr.message);
        }
      }

      // 3. Indexes
      try {
        const indexRes = await dbClient.query(`
          SELECT indexdef
          FROM pg_indexes
          WHERE schemaname = 'public' AND indexname NOT LIKE '%_pkey';
        `);
        for (const idx of indexRes.rows) {
          lines.push(`${idx.indexdef};`);
        }
        lines.push('');
      } catch (idxErr) {
        console.warn('[BACKUP DUMP] Warning reading indexes:', idxErr.message);
      }

      return Buffer.from(lines.join('\n'), 'utf8');
    };

    const validateBackupPreflight = async () => {
      const workspace = await createBackupWorkspace();
      try {
        // Validate DB connectivity
        await client.query('SELECT 1');

        const writeProbe = join(workspace, '.write-check');
        await writeFile(writeProbe, 'ok');
        await access(writeProbe);

        const archiveProbe = buildTarGzArchive([{ path: 'healthcheck.txt', data: 'nextia backup preflight' }]);
        if (archiveProbe.length === 0) throw new Error('A geração de TAR.GZ produziu um arquivo vazio.');
        const checksumProbe = createHash('sha256').update(archiveProbe).digest('hex');
        if (!/^[a-f0-9]{64}$/.test(checksumProbe)) throw new Error('Não foi possível calcular SHA256 do arquivo de teste.');

        const accounts = await selectCloudinaryBackupAccount(client);
        const failures = [];
        for (const account of accounts) {
          const probePath = join(workspace, `cloudinary-probe-${account.index}.txt`);
          const probePublicId = `nextia-backups/healthchecks/${randomUUID()}.txt`;
          const probePayload = Buffer.from(`nextia-backup-preflight:${new Date().toISOString()}`);
          let uploaded;
          try {
            await writeFile(probePath, probePayload);
            uploaded = await cloudinaryUploadFile(account, probePath, probePublicId);
            const downloaded = await cloudinaryDownloadAsset(account, {
              storage_public_id: uploaded.public_id || probePublicId,
              storage_version: uploaded.version,
            });
            if (!downloaded.equals(probePayload)) throw new Error('O arquivo de teste retornou com conteúdo divergente.');
            await cloudinaryDeleteAsset(account, uploaded.public_id || probePublicId);
            return account;
          } catch (error) {
            if (uploaded) {
              await cloudinaryDeleteAsset(account, uploaded.public_id || probePublicId).catch(() => undefined);
            }
            failures.push(`${account.cloudName}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        throw new Error(`Nenhuma conta Cloudinary passou na validação de upload: ${failures.join(' | ')}`);
      } finally {
        await rm(workspace, { recursive: true, force: true });
      }
    };

    const generatePostgresDump = async (workspace) => {
      const dumpPath = join(workspace, 'database.sql');
      try {
        await execFileAsync('pg_dump', [
          '--no-owner',
          '--no-privileges',
          '--clean',
          '--if-exists',
          '--format=plain',
          '--file', dumpPath,
          process.env.DATABASE_URL,
        ]);
        const dump = await readFile(dumpPath);
        if (dump.length > 0) return dump;
      } catch (dumpErr) {
        console.warn('[BACKUP] pg_dump indisponível ou versão incompatível. Utilizando gerador SQL nativo:', dumpErr.message || dumpErr);
      }

      // Fallback autônomo nativo em Node.js
      const fallbackDump = await generateNodePostgresDump(client);
      await writeFile(dumpPath, fallbackDump);
      return fallbackDump;
    };

    // Auto-Descoberta de caminhos protegidos
    const discoverPersistentFiles = () => {
      const fileList = [];
      const rootDir = process.cwd();
      const protectedDirs = ['storage', 'uploads', 'public/uploads', 'assets'];
      const protectedConfigs = ['.env', 'package.json', 'package-lock.json', 'docker-compose.yml', 'docker-compose.override.yml'];

      for (const cfg of protectedConfigs) {
        const p = join(rootDir, cfg);
        if (existsSync(p)) {
          try {
            fileList.push({ path: `config/${cfg}`, data: readFileSync(p) });
          } catch (e) {}
        }
      }

      const scanDir = (dirRelative) => {
        const fullP = join(rootDir, dirRelative);
        if (!existsSync(fullP)) return;
        const items = readdirSync(fullP);
        for (const item of items) {
          if (['node_modules', 'dist', '.cache', 'tmp', 'logs', '.git', 'coverage', 'build-cache'].includes(item)) continue;
          const subRel = `${dirRelative}/${item}`;
          const subFull = join(rootDir, subRel);
          const st = statSync(subFull);
          if (st.isDirectory()) {
            scanDir(subRel);
          } else if (st.isFile()) {
            try {
              fileList.push({ path: `files/${subRel}`, data: readFileSync(subFull) });
            } catch (e) {}
          }
        }
      };

      for (const d of protectedDirs) {
        scanDir(d);
      }
      return fileList;
    };

    // Endpoint 1: Criar backup com execução durável na requisição.
    if (url.pathname === '/api/admin/backup/create' || url.pathname === '/api/admin/backup/export') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') {
        return json(res, 403, { error: 'Acesso restrito a administradores.' });
      }

      let selectedStorageAccount;
      try {
        selectedStorageAccount = await validateBackupPreflight();
      } catch (error) {
        const details = error instanceof Error ? error.stack || error.message : String(error);
        console.error('[BACKUP] PRECHECK_FAILED', details);
        return json(res, 503, {
          error: 'Pré-validação do backup falhou. Nenhum registro foi criado.',
          details,
        });
      }

      const timestampStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      const filename = `nextia-fullbackup-${timestampStr}.tar.gz`;
      const objectKey = `nextia-backups/${randomUUID()}/${filename}`;

      // Insere registro no banco com status PENDING
      const insertRes = await client.query(
        `INSERT INTO public.backups
           (filename, object_key, size, backup_type, storage_provider, storage_account, status, created_by)
         VALUES ($1, $2, $3, $4, 'cloudinary', $5, $6, $7) RETURNING id`,
        [filename, objectKey, 0, 'full', selectedStorageAccount.cloudName, 'PENDING', sessionProfile.email]
      );
      const backupId = insertRes.rows[0].id;
      await logAuditAction(backupId, 'BACKUP_STARTED', sessionProfile.email, 'Início do backup após pré-validação completa.');

      let workspace;
      let uploadedCloudinaryAsset;
      let currentStage = 'PROCESSING';
      try {
        workspace = await createBackupWorkspace();
        await client.query(`UPDATE public.backups SET status = 'PROCESSING', updated_at = NOW() WHERE id = $1`, [backupId]);
        await logAuditAction(backupId, 'BACKUP_PROCESSING', sessionProfile.email, 'Processamento iniciado.');

        currentStage = 'GENERATING_DATABASE';
        await client.query(`UPDATE public.backups SET status = $1, updated_at = NOW() WHERE id = $2`, [currentStage, backupId]);
        await logAuditAction(backupId, 'DATABASE_GENERATION_STARTED', sessionProfile.email, 'Gerando dump com pg_dump.');
        const sqlDump = await generatePostgresDump(workspace);

        currentStage = 'GENERATING_ARCHIVE';
        await client.query(`UPDATE public.backups SET status = $1, updated_at = NOW() WHERE id = $2`, [currentStage, backupId]);
        await logAuditAction(backupId, 'ARCHIVE_GENERATION_STARTED', sessionProfile.email, 'Gerando arquivo TAR.GZ.');
        const metadataObj = {
          backup_type: 'full', version: '2.0', created_at: new Date().toISOString(),
          database: true, files: true, application_version: '2.0.0', created_by: sessionProfile.email,
        };
        const tarGzBuffer = buildTarGzArchive([
          { path: 'database.sql', data: sqlDump },
          { path: 'metadata.json', data: JSON.stringify(metadataObj, null, 2) },
          ...discoverPersistentFiles(),
        ]);
        if (tarGzBuffer.length === 0) throw new Error('A geração de TAR.GZ produziu arquivo vazio.');
        await client.query(`UPDATE public.backups SET size = $1, updated_at = NOW() WHERE id = $2`, [tarGzBuffer.length, backupId]);

        currentStage = 'CALCULATING_CHECKSUM';
        await client.query(`UPDATE public.backups SET status = $1, updated_at = NOW() WHERE id = $2`, [currentStage, backupId]);
        await logAuditAction(backupId, 'CHECKSUM_STARTED', sessionProfile.email, 'Calculando SHA256 do TAR.GZ.');
        const checksum = createHash('sha256').update(tarGzBuffer).digest('hex');
        if (!/^[a-f0-9]{64}$/.test(checksum)) throw new Error('SHA256 inválido para o TAR.GZ gerado.');
        await client.query(`UPDATE public.backups SET checksum = $1, updated_at = NOW() WHERE id = $2`, [checksum, backupId]);

        currentStage = 'UPLOADING_TO_CLOUDINARY';
        await client.query(`UPDATE public.backups SET status = $1, updated_at = NOW() WHERE id = $2`, [currentStage, backupId]);
        await logAuditAction(
          backupId,
          'CLOUDINARY_UPLOAD_STARTED',
          sessionProfile.email,
          `Enviando ${objectKey} para a conta ${selectedStorageAccount.cloudName}.`,
        );
        const archivePath = join(workspace, filename);
        await writeFile(archivePath, tarGzBuffer);
        uploadedCloudinaryAsset = await cloudinaryUploadFile(selectedStorageAccount, archivePath, objectKey);

        // Validate that Cloudinary returned essential metadata
        if (!uploadedCloudinaryAsset.public_id || !uploadedCloudinaryAsset.asset_id || !uploadedCloudinaryAsset.version) {
          console.error('[BACKUP] Cloudinary retornou metadados incompletos:', JSON.stringify({
            public_id: uploadedCloudinaryAsset.public_id,
            asset_id: uploadedCloudinaryAsset.asset_id,
            version: uploadedCloudinaryAsset.version,
          }));
          throw new Error('Cloudinary não retornou public_id, asset_id ou version após o upload.');
        }

        await client.query(
          `UPDATE public.backups
           SET status = 'COMPLETED', storage_asset_id = $2, storage_public_id = $3,
               storage_version = $4, error_message = NULL, error_details = NULL, updated_at = NOW()
           WHERE id = $1`,
          [backupId, uploadedCloudinaryAsset.asset_id, uploadedCloudinaryAsset.public_id, uploadedCloudinaryAsset.version],
        );
        await logAuditAction(
          backupId,
          'BACKUP_COMPLETED',
          sessionProfile.email,
          `Fim backup na conta ${selectedStorageAccount.cloudName}. Tamanho: ${tarGzBuffer.length} bytes; SHA256: ${checksum}`,
        );

        try {
          const activeBackups = (await client.query(
            `SELECT * FROM public.backups WHERE status = 'COMPLETED' ORDER BY created_at ASC`,
          )).rows;
          for (const oldBackup of activeBackups.slice(0, Math.max(0, activeBackups.length - 30))) {
            await deleteBackupObject(oldBackup);
            await client.query(`UPDATE public.backups SET status = 'DELETED', updated_at = NOW() WHERE id = $1`, [oldBackup.id]);
            await logAuditAction(oldBackup.id, 'BACKUP_DELETED', 'system', 'Exclusão por retenção automática (limite de 30 backups).');
          }
        } catch (retentionError) {
          const details = retentionError instanceof Error ? retentionError.message : String(retentionError);
          console.error('[BACKUP] RETENTION_FAILED', details);
          await logAuditAction(backupId, 'RETENTION_FAILED', sessionProfile.email, details);
        }

        return json(res, 201, { ok: true, backupId, filename, status: 'COMPLETED' });
      } catch (error) {
        if (uploadedCloudinaryAsset) {
          await cloudinaryDeleteAsset(
            selectedStorageAccount,
            uploadedCloudinaryAsset.public_id || objectKey,
          ).catch((cleanupError) => console.error('[BACKUP] CLOUDINARY_ORPHAN_CLEANUP_FAILED', cleanupError));
        }
        const details = error instanceof Error ? error.stack || error.message : String(error);
        const stageLabels = {
          GENERATING_DATABASE: 'Falha pg_dump',
          GENERATING_ARCHIVE: 'Falha TAR.GZ',
          CALCULATING_CHECKSUM: 'Falha SHA256',
          UPLOADING_TO_CLOUDINARY: 'Falha Upload Cloudinary',
        };
        const message = stageLabels[currentStage] || 'Falha no processamento do backup';
        console.error(`[BACKUP] ${message}`, details);
        await client.query(
          `UPDATE public.backups
           SET status = 'FAILED', error_message = $1, error_details = $2, updated_at = NOW()
           WHERE id = $3`,
          [message, details, backupId],
        );
        await logAuditAction(backupId, 'BACKUP_FAILED', sessionProfile.email, `${message}: ${error instanceof Error ? error.message : String(error)}`);
        return json(res, 500, { error: message, backupId });
      } finally {
        if (workspace) await rm(workspace, { recursive: true, force: true });
      }
    }

    // Endpoint 2: Listar Backups e Logs de Auditoria
    if (url.pathname === '/api/admin/backup/list') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') {
        return json(res, 403, { error: 'Acesso restrito a administradores.' });
      }

      const backupsRes = await client.query(`SELECT * FROM public.backups ORDER BY created_at DESC`);
      const logsRes = await client.query(`SELECT * FROM public.backup_logs ORDER BY created_at DESC LIMIT 50`);

      const backupsList = backupsRes.rows.map(b => {
        const sizeNum = Number(b.size) || 0;
        const sizeFormatted = sizeNum >= 1024 * 1024
          ? (sizeNum / (1024 * 1024)).toFixed(2) + ' MB'
          : (sizeNum / 1024).toFixed(1) + ' KB';

        return {
          id: b.id,
          filename: b.filename,
          object_key: b.object_key,
          size: sizeNum,
          sizeFormatted,
          checksum: b.checksum || null,
          backup_type: b.backup_type,
          storage_provider: b.storage_provider,
          storage_account: b.storage_account,
          status: b.status,
          error_message: b.error_message,
          error_details: b.error_details,
          created_by: b.created_by,
          created_at: b.created_at,
          updated_at: b.updated_at,
        };
      });

      return json(res, 200, { backups: backupsList, logs: logsRes.rows });
    }

    // Endpoint 3: Gerar Presigned Download URL (Validade 15 Minutos)
    if (url.pathname === '/api/admin/backup/download') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') {
        return json(res, 403, { error: 'Acesso restrito a administradores.' });
      }

      const searchParams = new URLSearchParams(url.search);
      const backupId = searchParams.get('id');
      if (!backupId) return json(res, 400, { error: 'ID do backup não informado.' });

      const bRes = await client.query(`SELECT * FROM public.backups WHERE id = $1`, [backupId]);
      if (bRes.rows.length === 0) return json(res, 404, { error: 'Backup não encontrado.' });
      const b = bRes.rows[0];
      if (b.status !== 'COMPLETED' || !b.checksum || Number(b.size) <= 0) {
        return json(res, 409, { error: 'Download disponível apenas para backup concluído e validado.' });
      }

      // Token temporário assinado válido por 15 minutos (900 segundos)
      const expiresAt = Date.now() + 15 * 60 * 1000;
      const downloadToken = createHmac('sha256', sessionSecret)
        .update(`${b.id}:${expiresAt}`)
        .digest('hex');

      const downloadUrl = `/api/admin/backup/download-file?id=${b.id}&expires=${expiresAt}&token=${downloadToken}`;

      await logAuditAction(b.id, 'BACKUP_DOWNLOADED', sessionProfile.email, 'Presigned URL de 15 min gerada');

      return json(res, 200, {
        ok: true,
        downloadUrl,
        filename: b.filename,
        expiresAt: new Date(expiresAt).toISOString(),
      });
    }

    // Endpoint 4: Streaming seguro de download via token presigned (15 Minutos)
    if (url.pathname === '/api/admin/backup/download-file') {
      const searchParams = new URLSearchParams(url.search);
      const backupId = searchParams.get('id');
      const expires = Number(searchParams.get('expires') || 0);
      const token = searchParams.get('token');

      if (!backupId || !expires || !token) {
        return json(res, 400, { error: 'Link de download inválido ou incompleto.' });
      }

      if (Date.now() > expires) {
        return json(res, 403, { error: 'Link de download expirado (validade de 15 minutos excedida).' });
      }

      const expectedToken = createHmac('sha256', sessionSecret)
        .update(`${backupId}:${expires}`)
        .digest('hex');

      if (token !== expectedToken) {
        return json(res, 403, { error: 'Assinatura do token de download inválida.' });
      }

      const bRes = await client.query(`SELECT * FROM public.backups WHERE id = $1`, [backupId]);
      if (bRes.rows.length === 0) return json(res, 404, { error: 'Arquivo não encontrado.' });
      const b = bRes.rows[0];
      if (b.status !== 'COMPLETED' || !b.checksum || Number(b.size) <= 0) {
        return json(res, 409, { error: 'Download disponível apenas para backup concluído e validado.' });
      }

      let fileBuffer;
      try {
        fileBuffer = await downloadBackupObject(b);
      } catch (error) {
        console.error('[BACKUP] STORAGE_DOWNLOAD_FAILED', error);
        return json(res, 502, { error: 'Não foi possível recuperar o arquivo no armazenamento configurado.' });
      }
      const computedChecksum = createHash('sha256').update(fileBuffer).digest('hex');
      if (computedChecksum !== b.checksum) {
        return json(res, 409, { error: 'Falha de integridade: SHA256 do arquivo armazenado não confere.' });
      }
      res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${b.filename}"`,
        'Content-Length': fileBuffer.length,
        'Cache-Control': 'no-store',
      });
      return res.end(fileBuffer);
    }

    // Endpoint 5: Restauração com Validação Checksum SHA256 & Rollback Atômico
    if (url.pathname === '/api/admin/backup/restore' || url.pathname === '/api/admin/backup/rollback') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') {
        return json(res, 403, { error: 'Acesso restrito a administradores.' });
      }

      const body = await readJson(req);
      if (body.confirmation !== 'RESTAURAR') {
        return json(res, 400, { error: 'Confirmação inválida. Digite exatamente RESTAURAR para autorizar.' });
      }

      const backupId = body.backupId;
      if (!backupId) return json(res, 400, { error: 'ID do backup não especificado.' });

      const bRes = await client.query(`SELECT * FROM public.backups WHERE id = $1`, [backupId]);
      if (bRes.rows.length === 0) return json(res, 404, { error: 'Registro de backup não encontrado.' });
      const b = bRes.rows[0];
      if (b.status !== 'COMPLETED' || !b.checksum || Number(b.size) <= 0) {
        return json(res, 409, { error: 'Restauração disponível apenas para backup concluído e validado.' });
      }

      await client.query(`UPDATE public.backups SET status = 'RESTORING', updated_at = NOW() WHERE id = $1`, [backupId]);
      await logAuditAction(backupId, 'RESTORE_STARTED', sessionProfile.email, 'Restauração com Rollback atômico iniciada');

      let restoreWorkspace;
      try {
          restoreWorkspace = await createBackupWorkspace();
          const fileBuf = await downloadBackupObject(b);
          const computedChecksum = createHash('sha256').update(fileBuf).digest('hex');

          // Valida Checksum SHA256
          if (b.checksum !== computedChecksum) {
            throw new Error(`Falha de integridade! Checksum SHA256 diverge (${computedChecksum} vs ${b.checksum}).`);
          }

          const extractedFiles = extractTarGzArchive(fileBuf);
          const sqlDumpEntry = extractedFiles.find(f => f.path === 'database.sql');

          if (!sqlDumpEntry) {
            throw new Error('Dump SQL (database.sql) não encontrado dentro do pacote TAR.GZ.');
          }

          // O psql interpreta corretamente funções, COPY e demais comandos do pg_dump com fallback direto via client.
          const restoreSqlPath = join(restoreWorkspace, 'database.sql');
          await writeFile(restoreSqlPath, sqlDumpEntry.data);
          try {
            await execFileAsync('psql', [
              '--single-transaction',
              '--set', 'ON_ERROR_STOP=on',
              '--file', restoreSqlPath,
              process.env.DATABASE_URL,
            ]);
          } catch (psqlErr) {
            console.warn('[RESTORE] psql binário falhou, executando SQL diretamente via cliente PostgreSQL:', psqlErr.message || psqlErr);
            const sqlContent = sqlDumpEntry.data.toString('utf8');
            await client.query(sqlContent);
          }

          // Restaura Arquivos Persistentes
          for (const file of extractedFiles) {
            if (file.path.startsWith('files/')) {
              const relativeTarget = file.path.replace(/^files\//, '');
              const restoreRoot = normalize(`${process.cwd()}/`);
              const fullTarget = normalize(join(restoreRoot, relativeTarget));
              if (!fullTarget.startsWith(restoreRoot)) {
                throw new Error(`Caminho inválido dentro do backup: ${file.path}`);
              }
              const parentDir = join(fullTarget, '..');
              if (!existsSync(parentDir)) mkdirSync(parentDir, { recursive: true });
              writeFileSync(fullTarget, file.data);
            }
          }

          await client.query(`UPDATE public.backups SET status = 'COMPLETED', updated_at = NOW() WHERE id = $1`, [backupId]);
          await logAuditAction(backupId, 'RESTORE_COMPLETED', sessionProfile.email, 'Restauração concluída com sucesso!');
          return json(res, 200, {
            ok: true,
            message: 'Restauração concluída e validada.',
            status: 'COMPLETED',
          });
        } catch (err) {
          console.error('[RESTORE ROLLBACK TRIGGERED]', err);
          const details = err instanceof Error ? err.stack || err.message : String(err);
          await client.query(
            `UPDATE public.backups
             SET status = 'FAILED', error_message = 'Falha na restauração', error_details = $2, updated_at = NOW()
             WHERE id = $1`,
            [backupId, details],
          );
          await logAuditAction(backupId, 'RESTORE_FAILED', sessionProfile.email, `Rollback ativado: ${err instanceof Error ? err.message : String(err)}`);
          return json(res, 500, { error: 'Falha na restauração do backup.', backupId });
        } finally {
          if (restoreWorkspace) await rm(restoreWorkspace, { recursive: true, force: true });
        }
    }

    // Endpoint 6: Excluir Backup no provedor original + atualizar banco e logs
    if (url.pathname === '/api/admin/backup/delete') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') {
        return json(res, 403, { error: 'Acesso restrito a administradores.' });
      }

      const body = await readJson(req);
      const backupId = body.backupId;
      if (!backupId) return json(res, 400, { error: 'ID do backup não informado.' });

      const bRes = await client.query(`SELECT * FROM public.backups WHERE id = $1`, [backupId]);
      if (bRes.rows.length === 0) return json(res, 404, { error: 'Backup não encontrado.' });
      const b = bRes.rows[0];

      if (b.status === 'COMPLETED') await deleteBackupObject(b);

      // Delete backup record from database permanently
      await client.query(`DELETE FROM public.backups WHERE id = $1`, [backupId]);

      await logAuditAction(backupId, 'BACKUP_DELETED', sessionProfile.email, 'Backup removido permanentemente pelo admin');

      return json(res, 200, { ok: true, message: 'Backup excluído permanentemente.' });
    }

    // Endpoint 7: Logs de Auditoria
    if (url.pathname === '/api/admin/backup/logs') {
      const sessionProfile = await getSessionProfile(req, client);
      if (sessionProfile?.role !== 'admin') {
        return json(res, 403, { error: 'Acesso restrito a administradores.' });
      }

      const logsRes = await client.query(`SELECT * FROM public.backup_logs ORDER BY created_at DESC LIMIT 100`);
      return json(res, 200, { logs: logsRes.rows });
    }

    return json(res, 404, { error: 'API route not found' });
  } catch (error) {
    if (error instanceof AutomationError) {
      return json(res, error.status || 400, { error: error.message, code: error.code });
    }
    throw error;
  } finally {
    await client.end();
  }
}

let partnerSchemaPromise;
async function ensurePartnerSchema(client) {
  if (!partnerSchemaPromise) {
    partnerSchemaPromise = (async () => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS public.partner_profiles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          cpf_cnpj TEXT,
          pix_key TEXT,
          referral_code TEXT UNIQUE,
          status TEXT DEFAULT 'ativo',
          level TEXT DEFAULT 'bronze',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          UNIQUE(user_id)
        );
        CREATE TABLE IF NOT EXISTS public.partner_referrals (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          partner_id UUID NOT NULL REFERENCES public.partner_profiles(id) ON DELETE CASCADE,
          client_name TEXT NOT NULL,
          client_company TEXT,
          plan TEXT,
          monthly_fee NUMERIC DEFAULT 0,
          status TEXT DEFAULT 'pendente',
          commission_rate NUMERIC DEFAULT 0.25,
          commission_generated NUMERIC DEFAULT 0,
          start_date TIMESTAMPTZ,
          last_payment_date TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS public.partner_commissions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          partner_id UUID NOT NULL REFERENCES public.partner_profiles(id) ON DELETE CASCADE,
          referral_id UUID REFERENCES public.partner_referrals(id) ON DELETE SET NULL,
          client_name TEXT,
          plan TEXT,
          monthly_fee NUMERIC DEFAULT 0,
          commission_value NUMERIC DEFAULT 0,
          status TEXT DEFAULT 'pendente',
          period TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS public.partner_withdrawals (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          partner_id UUID NOT NULL REFERENCES public.partner_profiles(id) ON DELETE CASCADE,
          amount NUMERIC NOT NULL,
          pix_key TEXT NOT NULL,
          status TEXT DEFAULT 'pendente',
          requested_at TIMESTAMPTZ DEFAULT NOW(),
          processed_at TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS public.partner_materials (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          cloudinary_account TEXT NOT NULL,
          cloudinary_asset_id TEXT,
          cloudinary_public_id TEXT NOT NULL,
          resource_type TEXT NOT NULL DEFAULT 'raw',
          format TEXT NOT NULL DEFAULT 'bin',
          bytes BIGINT NOT NULL DEFAULT 0,
          secure_url TEXT NOT NULL,
          thumbnail_url TEXT,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS partner_materials_active_order_idx
          ON public.partner_materials(active, sort_order, created_at DESC);
        ALTER TABLE public.partner_profiles ADD COLUMN IF NOT EXISTS decision_reason TEXT;
        ALTER TABLE public.partner_profiles ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
        ALTER TABLE public.partner_profiles ADD COLUMN IF NOT EXISTS reviewed_by UUID;
        ALTER TABLE public.partner_referrals ADD COLUMN IF NOT EXISTS referred_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;
        ALTER TABLE public.partner_commissions ADD COLUMN IF NOT EXISTS payment_id UUID;
        CREATE UNIQUE INDEX IF NOT EXISTS partner_referrals_referred_user_uidx
          ON public.partner_referrals (referred_user_id)
          WHERE referred_user_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS partner_commissions_payment_uidx
          ON public.partner_commissions (payment_id)
          WHERE payment_id IS NOT NULL;
      `);
    })();
  }
  try {
    await partnerSchemaPromise;
  } catch (error) {
    partnerSchemaPromise = undefined;
    throw error;
  }
}

const partnerApiMethods = new Map([
  ['/api/partners/public-stats', 'GET'],
  ['/api/partner/me', 'GET'],
  ['/api/partner/ranking', 'GET'],
  ['/api/partner/materials', 'GET'],
  ['/api/partner/update-profile', 'POST'],
  ['/api/partner/request-withdrawal', 'POST'],
  ['/api/admin/partners', 'GET'],
  ['/api/admin/partner-commissions', 'GET'],
  ['/api/admin/partner-withdrawals', 'GET'],
  ['/api/admin/update-withdrawal', 'POST'],
  ['/api/admin/update-partner', 'POST'],
  ['/api/admin/partner-materials', 'GET'],
  ['/api/admin/partner-materials/save', 'POST'],
  ['/api/admin/partner-materials/delete', 'POST'],
]);

async function handlePartnerApi(req, res, url) {
  const expectedMethod = partnerApiMethods.get(url.pathname);
  if (!expectedMethod) return json(res, 404, { error: 'API route not found' });
  if (req.method !== expectedMethod) return json(res, 405, { error: 'Method not allowed' });

  const client = dbClient();
  await client.connect();
  try {
    await ensurePartnerSchema(client);

    if (url.pathname === '/api/partners/public-stats') {
      const [partnerCount, commissionSum] = await Promise.all([
        client.query(`SELECT COUNT(*) FROM public.partner_profiles WHERE status = 'ativo'`),
        client.query(`SELECT COALESCE(SUM(commission_value), 0) AS total FROM public.partner_commissions WHERE status = 'confirmado'`),
      ]);

      const activePartners = Math.max(1, Number(partnerCount.rows[0]?.count || 0));
      const totalCommissionsCents = Math.round(Number(commissionSum.rows[0]?.total || 0) * 100);

      return json(res, 200, {
        activePartners,
        totalCommissionsFormatted: totalCommissionsCents > 0
          ? `R$ ${(totalCommissionsCents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
          : 'R$ 0,00',
        recurringPercentage: 25,
      });
    }

    const sessionProfile = await getSessionProfile(req, client);
    if (!sessionProfile) return json(res, 401, { error: 'Não autorizado.' });

    if (url.pathname.startsWith('/api/admin/')) {
      if (sessionProfile.role !== 'admin') return json(res, 403, { error: 'Acesso restrito.' });
      
      if (url.pathname === '/api/admin/partners') {
        // Backfill partner profiles for accounts registered as partners (company = Parceiro)
        // that never got a partner_profiles row (e.g. failed post-register init).
        await client.query(`
          INSERT INTO public.partner_profiles (user_id, referral_code, status)
          SELECT p.id,
                 lower(regexp_replace(coalesce(nullif(trim(p.name), ''), 'partner'), '[^a-zA-Z0-9]+', '-', 'g'))
                   || '-' || substr(replace(p.id::text, '-', ''), 1, 6),
                 'pendente'
          FROM public.profiles p
          WHERE lower(coalesce(p.company, '')) = 'parceiro'
            AND NOT EXISTS (SELECT 1 FROM public.partner_profiles pp WHERE pp.user_id = p.id)
          ON CONFLICT (user_id) DO NOTHING
        `);
        await client.query(`
          WITH referral_counts AS (
            SELECT pp.id,
                   COUNT(referral.id) FILTER (WHERE referral.status = 'ativo') AS active_count
            FROM public.partner_profiles pp
            LEFT JOIN public.partner_referrals referral ON referral.partner_id = pp.id
            GROUP BY pp.id
          )
          UPDATE public.partner_profiles profile
          SET level = CASE
            WHEN counts.active_count >= 51 THEN 'elite'
            WHEN counts.active_count >= 31 THEN 'diamante'
            WHEN counts.active_count >= 16 THEN 'ouro'
            WHEN counts.active_count >= 6 THEN 'prata'
            ELSE 'bronze'
          END,
          updated_at = NOW()
          FROM referral_counts counts
          WHERE counts.id = profile.id
        `);

        const result = await client.query(`
          SELECT pp.id, pp.user_id as "userId", pr.name, pr.email, pr.phone as whatsapp, 
                 pp.cpf_cnpj as "cpfCnpj", pp.pix_key as "pixKey", pp.referral_code as "referralCode", 
                 pp.level, pp.status, pp.decision_reason as "decisionReason",
                 pp.reviewed_at as "reviewedAt", pp.created_at as "createdAt",
                 (SELECT COUNT(*) FROM public.partner_referrals r WHERE r.partner_id = pp.id) as "totalReferrals",
                 (SELECT COUNT(*) FROM public.partner_referrals r WHERE r.partner_id = pp.id AND r.status = 'ativo') as "activeReferrals",
                 (SELECT COALESCE(SUM(c.commission_value), 0) FROM public.partner_commissions c WHERE c.partner_id = pp.id) as "totalCommission",
                 (SELECT COALESCE(SUM(c.commission_value), 0) FROM public.partner_commissions c WHERE c.partner_id = pp.id AND c.status = 'pendente') as "pendingBalance",
                 (SELECT COALESCE(SUM(c.commission_value), 0) FROM public.partner_commissions c WHERE c.partner_id = pp.id AND c.status = 'confirmado') - 
                 (SELECT COALESCE(SUM(w.amount), 0) FROM public.partner_withdrawals w WHERE w.partner_id = pp.id AND w.status IN ('pendente', 'pago')) as "availableBalance",
                 (SELECT COALESCE(SUM(w.amount), 0) FROM public.partner_withdrawals w WHERE w.partner_id = pp.id AND w.status = 'pago') as "paidWithdrawals",
                 COALESCE((
                   SELECT json_agg(json_build_object(
                     'id', referral.id,
                     'partnerId', referral.partner_id,
                     'clientName', referral.client_name,
                     'clientCompany', referral.client_company,
                     'plan', referral.plan,
                     'monthlyFee', referral.monthly_fee,
                     'status', referral.status,
                     'commissionRate', referral.commission_rate,
                     'commissionGenerated', referral.commission_generated,
                     'startDate', referral.start_date,
                     'lastPaymentDate', referral.last_payment_date
                   ) ORDER BY referral.start_date DESC)
                   FROM public.partner_referrals referral WHERE referral.partner_id = pp.id
                 ), '[]'::json) as referrals
          FROM public.partner_profiles pp
          JOIN public.profiles pr ON pr.id = pp.user_id
          ORDER BY "totalCommission" DESC
        `);
        return json(res, 200, { partners: result.rows });
      }

      if (url.pathname === '/api/admin/partner-commissions') {
        const result = await client.query(`
          SELECT c.id, c.partner_id as "partnerId", pr.name as "partnerName", c.referral_id as "referralId", 
                 c.client_name as "clientName", c.plan, c.monthly_fee as "monthlyFee", 
                 c.commission_value as "commissionValue", c.status, c.period, c.created_at as "createdAt"
          FROM public.partner_commissions c
          JOIN public.partner_profiles pp ON pp.id = c.partner_id
          JOIN public.profiles pr ON pr.id = pp.user_id
          ORDER BY c.created_at DESC
        `);
        return json(res, 200, { commissions: result.rows });
      }

      if (url.pathname === '/api/admin/partner-withdrawals') {
        const result = await client.query(`
          SELECT w.id, w.partner_id as "partnerId", pr.name as "partnerName", w.amount, w.pix_key as "pixKey", 
                 w.status, w.requested_at as "requestedAt", w.processed_at as "processedAt"
          FROM public.partner_withdrawals w
          JOIN public.partner_profiles pp ON pp.id = w.partner_id
          JOIN public.profiles pr ON pr.id = pp.user_id
          ORDER BY w.requested_at DESC
        `);
        return json(res, 200, { withdrawals: result.rows });
      }

      if (url.pathname === '/api/admin/update-withdrawal') {
        const body = await readJson(req);
        const { id, status } = body;
        if (!['pago', 'rejeitado'].includes(status)) return json(res, 400, { error: 'Status inválido' });
        
        await client.query(`UPDATE public.partner_withdrawals SET status = $1, processed_at = NOW() WHERE id = $2`, [status, id]);
        return json(res, 200, { status: 'success' });
      }

      if (url.pathname === '/api/admin/update-partner') {
        const body = await readJson(req);
        const id = String(body.id || '');
        const status = String(body.status || '');
        const reason = String(body.reason || '').trim();
        if (!id || !['ativo', 'pendente', 'suspenso', 'recusado'].includes(status)) {
          return json(res, 400, { error: 'Parceiro ou status inválido.' });
        }
        if (status === 'recusado' && reason.length < 3) {
          return json(res, 400, { error: 'Informe o motivo da recusa.' });
        }

        const result = await client.query(
          `UPDATE public.partner_profiles
           SET status = $1, decision_reason = $2, reviewed_at = NOW(), reviewed_by = $3, updated_at = NOW()
           WHERE id = $4
           RETURNING id, status, decision_reason as "decisionReason", reviewed_at as "reviewedAt"`,
          [status, reason || null, sessionProfile.id, id],
        );
        if (!result.rows[0]) return json(res, 404, { error: 'Parceiro não encontrado.' });
        return json(res, 200, { status: 'success', partner: result.rows[0] });
      }

      if (url.pathname === '/api/admin/partner-materials') {
        const result = await client.query(`
          SELECT id, title, description, category, format as "fileType", bytes,
                 secure_url as "downloadUrl", thumbnail_url as thumbnail,
                 active, sort_order as "sortOrder", created_at as "createdAt",
                 cloudinary_account as "storageAccount"
          FROM public.partner_materials
          ORDER BY sort_order, created_at DESC
        `);
        return json(res, 200, {
          materials: result.rows.map((item) => ({ ...item, fileSize: formatByteSize(Number(item.bytes)) })),
        });
      }

      if (url.pathname === '/api/admin/partner-materials/save') {
        const body = await readJson(req);
        const id = String(body.id || '');
        const title = String(body.title || '').trim();
        const description = String(body.description || '').trim();
        const category = String(body.category || '');
        const allowedCategories = ['instagram', 'facebook', 'stories', 'reels', 'whatsapp', 'video', 'pdf', 'logo'];
        if (!title || !allowedCategories.includes(category)) {
          return json(res, 400, { error: 'Título e categoria válida são obrigatórios.' });
        }

        if (id) {
          const result = await client.query(
            `UPDATE public.partner_materials
             SET title = $1, description = $2, category = $3, active = $4,
                 sort_order = $5, updated_at = NOW()
             WHERE id = $6 RETURNING id`,
            [title, description, category, body.active !== false, Number(body.sortOrder || 0), id],
          );
          if (!result.rows[0]) return json(res, 404, { error: 'Material não encontrado.' });
          return json(res, 200, { status: 'success', id });
        }

        if (!body.fileData || !body.fileName) {
          return json(res, 400, { error: 'Selecione o arquivo do material.' });
        }
        const uploaded = await uploadMarketingMaterial(body.fileData, body.fileName);
        const thumbnail = uploaded.resourceType === 'image' ? uploaded.secureUrl : null;
        try {
          const result = await client.query(
            `INSERT INTO public.partner_materials
               (title, description, category, cloudinary_account, cloudinary_asset_id,
                cloudinary_public_id, resource_type, format, bytes, secure_url,
                thumbnail_url, active, sort_order, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             RETURNING id`,
            [title, description, category, uploaded.account.cloudName, uploaded.assetId,
              uploaded.publicId, uploaded.resourceType, uploaded.format, uploaded.bytes,
              uploaded.secureUrl, thumbnail, body.active !== false, Number(body.sortOrder || 0), sessionProfile.id],
          );
          return json(res, 201, { status: 'success', id: result.rows[0].id });
        } catch (error) {
          await cloudinaryDeleteAsset(uploaded.account, uploaded.publicId, {
            resourceType: uploaded.resourceType,
            type: 'upload',
          }).catch(() => undefined);
          throw error;
        }
      }

      if (url.pathname === '/api/admin/partner-materials/delete') {
        const body = await readJson(req);
        const result = await client.query('SELECT * FROM public.partner_materials WHERE id = $1', [body.id]);
        const material = result.rows[0];
        if (!material) return json(res, 404, { error: 'Material não encontrado.' });
        const account = material.cloudinary_account === cloudinaryMaterialsAccount().cloudName
          ? cloudinaryMaterialsAccount()
          : cloudinaryBackupAccounts().find((item) => item.cloudName === material.cloudinary_account);
        if (!account) return json(res, 409, { error: 'A conta Cloudinary deste material não está configurada.' });
        await cloudinaryDeleteAsset(account, material.cloudinary_public_id, {
          resourceType: material.resource_type,
          type: 'upload',
        });
        await client.query('DELETE FROM public.partner_materials WHERE id = $1', [material.id]);
        return json(res, 200, { status: 'success' });
      }
    }

    if (url.pathname.startsWith('/api/partner/')) {
      const profileRes = await client.query(`SELECT * FROM public.partner_profiles WHERE user_id = $1`, [sessionProfile.id]);
      if (profileRes.rows.length === 0) {
        return json(res, 403, { error: 'Esta conta não está cadastrada como parceira.' });
      }
      const partnerProfile = profileRes.rows[0];

      if (!['/api/partner/me', '/api/partner/update-profile'].includes(url.pathname) && partnerProfile.status !== 'ativo') {
        return json(res, 403, { error: 'A conta precisa estar aprovada para acessar este recurso.' });
      }

      if (url.pathname === '/api/partner/me') {
        const profile = {
          id: partnerProfile.id,
          userId: sessionProfile.id,
          name: sessionProfile.name,
          email: sessionProfile.email,
          whatsapp: sessionProfile.phone || '',
          cpfCnpj: partnerProfile.cpf_cnpj || '',
          pixKey: partnerProfile.pix_key || '',
          referralCode: partnerProfile.referral_code,
          level: partnerProfile.level,
          status: partnerProfile.status,
          decisionReason: partnerProfile.decision_reason || '',
          reviewedAt: partnerProfile.reviewed_at || null,
          createdAt: partnerProfile.created_at
        };

        const referralsRes = await client.query(`
          SELECT id, partner_id as "partnerId", client_name as "clientName", client_company as "clientCompany", 
                 plan, monthly_fee as "monthlyFee", status, commission_rate as "commissionRate", 
                 commission_generated as "commissionGenerated", start_date as "startDate", last_payment_date as "lastPaymentDate"
          FROM public.partner_referrals WHERE partner_id = $1 ORDER BY start_date DESC
        `, [partnerProfile.id]);

        const commissionsRes = await client.query(`
          SELECT id, partner_id as "partnerId", referral_id as "referralId", client_name as "clientName", 
                 plan, monthly_fee as "monthlyFee", commission_value as "commissionValue", status, period, created_at as "createdAt"
          FROM public.partner_commissions WHERE partner_id = $1 ORDER BY created_at DESC
        `, [partnerProfile.id]);

        const withdrawalsRes = await client.query(`
          SELECT id, partner_id as "partnerId", amount, pix_key as "pixKey", status, requested_at as "requestedAt", processed_at as "processedAt"
          FROM public.partner_withdrawals WHERE partner_id = $1 ORDER BY requested_at DESC
        `, [partnerProfile.id]);

        // Calculate balances
        profile.totalReferrals = referralsRes.rows.length;
        profile.activeReferrals = referralsRes.rows.filter(r => r.status === 'ativo').length;
        profile.level = profile.activeReferrals >= 51 ? 'elite'
          : profile.activeReferrals >= 31 ? 'diamante'
          : profile.activeReferrals >= 16 ? 'ouro'
          : profile.activeReferrals >= 6 ? 'prata'
          : 'bronze';
        if (profile.level !== partnerProfile.level) {
          await client.query('UPDATE public.partner_profiles SET level = $1, updated_at = NOW() WHERE id = $2', [profile.level, partnerProfile.id]);
        }
        profile.totalCommission = commissionsRes.rows.reduce((sum, c) => sum + Number(c.commissionValue), 0);
        
        const confirmedCommissions = commissionsRes.rows.filter(c => c.status === 'confirmado').reduce((sum, c) => sum + Number(c.commissionValue), 0);
        const withdrawnAmount = withdrawalsRes.rows.filter(w => w.status === 'pendente' || w.status === 'pago').reduce((sum, w) => sum + Number(w.amount), 0);
        
        profile.availableBalance = Math.max(0, confirmedCommissions - withdrawnAmount);
        profile.pendingBalance = commissionsRes.rows.filter(c => c.status === 'pendente').reduce((sum, c) => sum + Number(c.commissionValue), 0);
        const rankingRes = await client.query(`
          WITH partner_totals AS (
            SELECT candidate.id,
                   COALESCE(SUM(commission.commission_value), 0) AS total
            FROM public.partner_profiles candidate
            LEFT JOIN public.partner_commissions commission ON commission.partner_id = candidate.id
            WHERE candidate.status = 'ativo'
            GROUP BY candidate.id
          ), ranked AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY total DESC, id) AS position
            FROM partner_totals
          )
          SELECT position FROM ranked WHERE id = $1
        `, [partnerProfile.id]);
        profile.rankingPosition = Number(rankingRes.rows[0]?.position || 0);

        return json(res, 200, { 
          profile, 
          referrals: referralsRes.rows, 
          commissions: commissionsRes.rows, 
          withdrawals: withdrawalsRes.rows 
        });
      }

      if (url.pathname === '/api/partner/materials') {
        const result = await client.query(`
          SELECT id, title, description, category, format as "fileType", bytes,
                 secure_url as "downloadUrl", thumbnail_url as thumbnail,
                 sort_order as "sortOrder", created_at as "createdAt"
          FROM public.partner_materials
          WHERE active = TRUE
          ORDER BY sort_order, created_at DESC
        `);
        return json(res, 200, {
          materials: result.rows.map((item) => ({ ...item, fileSize: formatByteSize(Number(item.bytes)) })),
        });
      }

      if (url.pathname === '/api/partner/update-profile') {
        const body = await readJson(req);
        await client.query(`
          UPDATE public.partner_profiles 
          SET pix_key = $1, cpf_cnpj = $2, updated_at = NOW() 
          WHERE id = $3
        `, [body.pixKey, body.cpfCnpj, partnerProfile.id]);
        return json(res, 200, { status: 'success' });
      }

      if (url.pathname === '/api/partner/request-withdrawal') {
        const body = await readJson(req);
        const amount = Number(body.amount);
        if (!Number.isFinite(amount) || amount < 50) {
          return json(res, 400, { error: 'O valor mínimo para saque é R$ 50,00.' });
        }
        const pixKey = String(partnerProfile.pix_key || body.pixKey || '').trim();
        if (!pixKey) return json(res, 400, { error: 'Cadastre uma chave PIX antes de solicitar o saque.' });

        await client.query('BEGIN');
        try {
          await client.query('SELECT id FROM public.partner_profiles WHERE id = $1 FOR UPDATE', [partnerProfile.id]);
          const commissionsRes = await client.query(`SELECT COALESCE(SUM(commission_value), 0) as total FROM public.partner_commissions WHERE partner_id = $1 AND status = 'confirmado'`, [partnerProfile.id]);
          const withdrawalsRes = await client.query(`SELECT COALESCE(SUM(amount), 0) as total FROM public.partner_withdrawals WHERE partner_id = $1 AND status IN ('pendente', 'pago')`, [partnerProfile.id]);
          const available = Number(commissionsRes.rows[0].total) - Number(withdrawalsRes.rows[0].total);
          if (amount > available) {
            await client.query('ROLLBACK');
            return json(res, 400, { error: 'Saldo insuficiente' });
          }
          await client.query(`
            INSERT INTO public.partner_withdrawals (partner_id, amount, pix_key)
            VALUES ($1, $2, $3)
          `, [partnerProfile.id, amount, pixKey]);
          await client.query('COMMIT');
          return json(res, 200, { status: 'success' });
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }

      if (url.pathname === '/api/partner/ranking') {
        const rankRes = await client.query(`
          SELECT pp.id, pr.name, pp.level, pp.status,
                 (SELECT COUNT(*) FROM public.partner_referrals r WHERE r.partner_id = pp.id) as "totalReferrals",
                 (SELECT COUNT(*) FROM public.partner_referrals r WHERE r.partner_id = pp.id AND r.status = 'ativo') as "activeReferrals",
                 (SELECT COALESCE(SUM(c.commission_value), 0) FROM public.partner_commissions c WHERE c.partner_id = pp.id) as "totalCommission"
          FROM public.partner_profiles pp
          JOIN public.profiles pr ON pr.id = pp.user_id
          WHERE pp.status = 'ativo'
          ORDER BY "totalCommission" DESC
          LIMIT 50
        `);
        return json(res, 200, { ranking: rankRes.rows });
      }
    }
  } finally {
    await client.end();
  }
}

async function handleAuth(req, res, pathname) {
  if (req.method === 'POST' && ['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/auth/resend-verification', '/api/auth/2fa/confirm', '/api/auth/2fa/disable'].includes(pathname)) {
    const limits = { '/api/auth/login': 10, '/api/auth/register': 5, '/api/auth/forgot-password': 5, '/api/auth/reset-password': 10, '/api/auth/resend-verification': 5, '/api/auth/2fa/confirm': 10, '/api/auth/2fa/disable': 10 };
    if (!authRateLimit.allow(`${pathname}:${requestIp(req)}`, limits[pathname])) {
      return json(res, 429, { error: 'Muitas tentativas. Aguarde um minuto antes de tentar novamente.' });
    }
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const token = parseCookies(req).nextia_session_token || req.headers.authorization?.replace('Bearer ', '');
    const payload = verifyToken(token);
    if (!payload) return json(res, 200, { user: null });
    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 200, { user: null });
    } finally {
      await client.end();
    }
    const user = await getUserById(payload.sub);
    return json(res, 200, { user });
  }

  if (pathname === '/api/auth/verify-email' && req.method === 'POST') {
    const { token } = await readJson(req);
    if (!token) return json(res, 400, { error: 'Token não informado.' });
    const client = dbClient();
    await client.connect();
    try {
      await ensureAuthSecuritySchema(client);
      const tokenRes = await client.query(
        `SELECT id, user_id, expires_at FROM public.email_verification_tokens WHERE token_hash = $1`,
        [hashTokenValue(token)],
      );
      const row = tokenRes.rows[0];
      if (!row || new Date(row.expires_at) < new Date()) {
        return json(res, 400, { error: 'Link de verificação inválido ou expirado. Solicite um novo link.' });
      }
      await client.query('BEGIN');
      await client.query(`UPDATE public.profiles SET email_verified_at = NOW() WHERE id = $1`, [row.user_id]);
      await client.query(`DELETE FROM public.email_verification_tokens WHERE user_id = $1`, [row.user_id]);
      await client.query('COMMIT');
      return json(res, 200, { ok: true, message: 'E-mail confirmado com sucesso!' });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/resend-verification' && req.method === 'POST') {
    const payload = verifyToken(requestToken(req));
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      const userRes = await client.query(
        `SELECT id, name, email, email_verified_at FROM public.profiles WHERE id = $1`,
        [payload.sub],
      );
      const user = userRes.rows[0];
      if (!user) return json(res, 404, { error: 'Usuário não encontrado.' });
      if (user.email_verified_at) return json(res, 200, { ok: true, message: 'Seu e-mail já está confirmado.' });
      const deliveryStatus = await issueEmailVerification(client, req, user);
      return json(res, 200, {
        ok: true,
        deliveryStatus,
        message: deliveryStatus === 'sent'
          ? 'Enviamos um novo link de verificação para o seu e-mail.'
          : 'O link de verificação foi gerado, mas o envio de e-mail não está configurado neste ambiente.',
      });
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/2fa/status' && req.method === 'GET') {
    const payload = verifyToken(requestToken(req));
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      await ensureAuthSecuritySchema(client);
      const result = await client.query(
        `SELECT COALESCE(totp_enabled, FALSE) AS totp_enabled,
                (SELECT COUNT(*)::int FROM public.user_recovery_codes WHERE user_id = $1 AND used_at IS NULL) AS recovery_codes_left
         FROM public.local_auth_users WHERE id = $1`,
        [payload.sub],
      );
      return json(res, 200, {
        totpEnabled: Boolean(result.rows[0]?.totp_enabled),
        recoveryCodesLeft: Number(result.rows[0]?.recovery_codes_left || 0),
      });
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/2fa/setup' && req.method === 'POST') {
    const payload = verifyToken(requestToken(req));
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      const userRes = await client.query(
        `SELECT p.email, p.role, COALESCE(a.totp_enabled, FALSE) AS totp_enabled
         FROM public.profiles p JOIN public.local_auth_users a ON a.id = p.id WHERE p.id = $1`,
        [payload.sub],
      );
      const user = userRes.rows[0];
      if (!user) return json(res, 404, { error: 'Usuário não encontrado.' });
      if (!['admin', 'technician', 'financial', 'support'].includes(user.role)) {
        return json(res, 403, { error: 'A verificação em duas etapas está disponível para contas administrativas e técnicas.' });
      }
      if (user.totp_enabled) return json(res, 409, { error: 'A verificação em duas etapas já está ativa nesta conta.' });
      const secret = base32Encode(randomBytes(20));
      await client.query(`UPDATE public.local_auth_users SET totp_secret = $1, totp_enabled = FALSE, updated_at = NOW() WHERE id = $2`, [secret, payload.sub]);
      const otpauthUrl = `otpauth://totp/${encodeURIComponent(`Nextia:${user.email}`)}?secret=${secret}&issuer=Nextia&digits=6&period=30`;
      return json(res, 200, { secret, otpauthUrl });
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/2fa/confirm' && req.method === 'POST') {
    const payload = verifyToken(requestToken(req));
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
    const { code } = await readJson(req);
    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      const userRes = await client.query(
        `SELECT totp_secret, COALESCE(totp_enabled, FALSE) AS totp_enabled FROM public.local_auth_users WHERE id = $1`,
        [payload.sub],
      );
      const row = userRes.rows[0];
      if (!row?.totp_secret) return json(res, 400, { error: 'Inicie a configuração da verificação em duas etapas antes de confirmar.' });
      if (row.totp_enabled) return json(res, 409, { error: 'A verificação em duas etapas já está ativa nesta conta.' });
      if (!verifyTotp(row.totp_secret, code)) {
        return json(res, 400, { error: 'Código inválido. Confira o código do aplicativo autenticador e tente novamente.' });
      }
      const recoveryCodes = generateRecoveryCodes();
      await client.query('BEGIN');
      await client.query(`UPDATE public.local_auth_users SET totp_enabled = TRUE, updated_at = NOW() WHERE id = $1`, [payload.sub]);
      await client.query(`DELETE FROM public.user_recovery_codes WHERE user_id = $1`, [payload.sub]);
      for (const recoveryCode of recoveryCodes) {
        await client.query(
          `INSERT INTO public.user_recovery_codes (user_id, code_hash) VALUES ($1, $2)`,
          [payload.sub, hashTokenValue(recoveryCode)],
        );
      }
      await client.query('COMMIT');
      return json(res, 200, { ok: true, recoveryCodes, message: 'Verificação em duas etapas ativada. Guarde os códigos de recuperação em local seguro.' });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/2fa/disable' && req.method === 'POST') {
    const payload = verifyToken(requestToken(req));
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
    const { password, code } = await readJson(req);
    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      const userRes = await client.query(
        `SELECT password_hash, totp_secret, COALESCE(totp_enabled, FALSE) AS totp_enabled FROM public.local_auth_users WHERE id = $1`,
        [payload.sub],
      );
      const row = userRes.rows[0];
      if (!row?.totp_enabled) return json(res, 400, { error: 'A verificação em duas etapas não está ativa nesta conta.' });
      let validPassword = false;
      if (row.password_hash?.startsWith('pbkdf2_sha256$')) {
        validPassword = verifyPassword(password || '', row.password_hash);
      } else if (row.password_hash) {
        const cryptCheck = await client.query('SELECT $1 = crypt($2, $1) AS ok', [row.password_hash, password || '']);
        validPassword = cryptCheck.rows[0]?.ok === true;
      }
      const validCode = verifyTotp(row.totp_secret, code) || (await consumeRecoveryCode(client, payload.sub, code));
      if (!validPassword || !validCode) {
        return json(res, 400, { error: 'Senha ou código de verificação incorretos.' });
      }
      await client.query('BEGIN');
      await client.query(`UPDATE public.local_auth_users SET totp_enabled = FALSE, totp_secret = NULL, updated_at = NOW() WHERE id = $1`, [payload.sub]);
      await client.query(`DELETE FROM public.user_recovery_codes WHERE user_id = $1`, [payload.sub]);
      await client.query('COMMIT');
      await bumpSessionVersion(client, payload.sub);
      const token = await issueSessionToken(client, payload.sub);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': sessionCookie(token),
        'Cache-Control': 'no-store',
      });
      return res.end(JSON.stringify({ ok: true, message: 'Verificação em duas etapas desativada.' }));
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      await client.end();
    }
  }

  if ((pathname === '/api/auth/update-profile' || pathname === '/api/auth/profile') && (req.method === 'PUT' || req.method === 'POST')) {
    const token = requestToken(req);
    const payload = verifyToken(token);
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });

    const body = await readJson(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const company = String(body.company || '').trim();
    const avatarInitials = String(body.avatarInitials || '').trim() || 'NX';

    if (!name || !email) {
      return json(res, 400, { error: 'Nome e e-mail são obrigatórios.' });
    }

    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      const currentRes = await client.query(`SELECT email FROM public.profiles WHERE id = $1`, [payload.sub]);
      const emailChanged = currentRes.rows[0] && String(currentRes.rows[0].email).toLowerCase() !== email;
      const result = await client.query(
        `UPDATE public.profiles
         SET name = $1, email = $2, phone = $3, company = $4, avatar_initials = $5,
             email_verified_at = CASE WHEN $7 THEN NULL ELSE email_verified_at END
         WHERE id = $6
         RETURNING id, email, name, company, phone, role, avatar_initials, created_at, email_verified_at,
                   EXISTS(SELECT 1 FROM public.partner_profiles WHERE user_id = public.profiles.id) as is_partner,
                   COALESCE((SELECT jsonb_object_agg(up.permission_key,up.granted)
                             FROM public.user_permissions up WHERE up.user_id=public.profiles.id),'{}'::jsonb) AS permission_overrides`,
        [name, email, phone, company, avatarInitials, payload.sub, emailChanged],
      );

      if (result.rows.length === 0) {
        return json(res, 404, { error: 'Perfil não encontrado.' });
      }

      const user = mapProfile(result.rows[0]);
      if (emailChanged) {
        await issueEmailVerification(client, req, user);
        return json(res, 200, { ok: true, user, message: 'Perfil atualizado. Confirme o novo e-mail pelo link que enviamos.' });
      }
      return json(res, 200, { ok: true, user });
    } catch (err) {
      if (String(err.message || '').includes('duplicate')) {
        return json(res, 409, { error: 'Este e-mail já está sendo utilizado por outro usuário.' });
      }
      throw err;
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/change-password' && (req.method === 'POST' || req.method === 'PUT')) {
    const token = requestToken(req);
    const payload = verifyToken(token);
    if (!payload?.sub) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });

    const { currentPassword, newPassword } = await readJson(req);
    if (!currentPassword || !newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
      return json(res, 400, { error: `Preencha a senha atual e a nova senha (mínimo de ${MIN_PASSWORD_LENGTH} caracteres).` });
    }

    const client = dbClient();
    await client.connect();
    try {
      if (!(await sessionIsValid(client, payload))) return json(res, 401, { error: 'Não autorizado. Sessão expirada.' });
      const userRes = await client.query(
        `SELECT password_hash FROM public.local_auth_users WHERE id = $1`,
        [payload.sub],
      );

      const row = userRes.rows[0];
      let validPassword = false;
      if (row?.password_hash?.startsWith('pbkdf2_sha256$')) {
        validPassword = verifyPassword(currentPassword, row.password_hash);
      } else if (row?.password_hash) {
        const cryptCheck = await client.query('SELECT $1 = crypt($2, $1) AS ok', [row.password_hash, currentPassword]);
        validPassword = cryptCheck.rows[0]?.ok === true;
      }

      if (!row || !validPassword) {
        return json(res, 400, { error: 'A senha atual está incorreta.' });
      }

      const newHash = hashPassword(newPassword);
      await client.query(
        `UPDATE public.local_auth_users SET password_hash = $1, must_change_password=FALSE, temporary_password_expires_at=NULL, updated_at = NOW() WHERE id = $2`,
        [newHash, payload.sub],
      );
      await bumpSessionVersion(client, payload.sub);
      const token = await issueSessionToken(client, payload.sub);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': sessionCookie(token),
        'Cache-Control': 'no-store',
      });
      return res.end(JSON.stringify({ ok: true, message: 'Senha alterada com sucesso! Outras sessões foram encerradas por segurança.' }));
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const payload = verifyToken(requestToken(req));
    if (payload?.jti) {
      const client = dbClient();
      await client.connect();
      try {
        await revokeSessionToken(client, payload);
      } catch (error) {
        console.error('[AUTH] Falha ao revogar sessão no logout', error.message || error);
      } finally {
        await client.end();
      }
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': 'nextia_session_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      'Cache-Control': 'no-store',
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const { email, password, totpCode, recoveryCode } = await readJson(req);
    const client = dbClient();
    await client.connect();
    try {
      await ensureAuthSecuritySchema(client);
      const result = await client.query(
        `SELECT p.id, p.email, p.name, p.company, p.phone, p.role, p.avatar_initials, p.created_at, p.email_verified_at, a.password_hash,
                a.must_change_password,a.temporary_password_expires_at, a.totp_secret, COALESCE(a.totp_enabled,FALSE) totp_enabled,
                EXISTS(SELECT 1 FROM public.partner_profiles WHERE user_id = p.id) as is_partner,
                COALESCE((SELECT jsonb_object_agg(up.permission_key,up.granted)
                          FROM public.user_permissions up WHERE up.user_id=p.id),'{}'::jsonb) AS permission_overrides
         FROM public.local_auth_users a
         JOIN public.profiles p ON p.id = a.id
         WHERE lower(p.email) = lower($1)`,
        [email],
      );
      const row = result.rows[0];
      let validPassword = false;
      if (row?.password_hash?.startsWith('pbkdf2_sha256$')) {
        validPassword = verifyPassword(password, row.password_hash);
      } else if (row?.password_hash) {
        const cryptCheck = await client.query('SELECT $1 = crypt($2, $1) AS ok', [row.password_hash, password]);
        validPassword = cryptCheck.rows[0]?.ok === true;
      }

      if (!row || !validPassword) {
        return json(res, 401, { error: 'E-mail ou senha incorretos.' });
      }
      if (row.must_change_password && row.temporary_password_expires_at && new Date(row.temporary_password_expires_at).getTime() <= Date.now()) {
        return json(res, 401, { error: 'A senha temporária expirou. Use a recuperação de senha para criar uma nova.' });
      }
      if (row.totp_enabled) {
        if (!totpCode && !recoveryCode) {
          return json(res, 200, { requiresTotp: true, message: 'Informe o código de verificação em duas etapas.' });
        }
        const totpOk = verifyTotp(row.totp_secret, totpCode);
        const recoveryOk = !totpOk && recoveryCode ? await consumeRecoveryCode(client, row.id, recoveryCode) : false;
        if (!totpOk && !recoveryOk) {
          return json(res, 401, { error: 'Código de verificação inválido.', requiresTotp: true });
        }
      }
      const user = mapProfile(row);
      const token = await issueSessionToken(client, user.id);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': sessionCookie(token),
        'Cache-Control': 'no-store',
      });
      return res.end(JSON.stringify({ user }));
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const body = await readJson(req);
    const trackedReferralCode = String(parseCookies(req).nextia_ref || '').trim();
    const id = randomUUID();
    const initials = String(body.name || 'NX')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'NX';
    const isPartner = String(body.role || '').toLowerCase() === 'partner';
    if (!String(body.name || '').trim() || !/^\S+@\S+\.\S+$/.test(String(body.email || '').trim())) {
      return json(res, 400, { error: 'Informe nome e e-mail válido.' });
    }
    if (!body.password || String(body.password).length < MIN_PASSWORD_LENGTH) {
      return json(res, 400, { error: MIN_PASSWORD_ERROR });
    }
    const client = dbClient();
    await client.connect();
    try {
      await ensureAuthSecuritySchema(client);
      if (isPartner || trackedReferralCode) {
        await ensurePartnerSchema(client);
      }
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO public.profiles (id, email, name, company, phone, role, avatar_initials)
         VALUES ($1, lower($2), $3, $4, $5, 'client', $6)`,
        [id, body.email, body.name, body.company || '', body.phone || '', initials],
      );
      await client.query(
        `INSERT INTO public.local_auth_users (id, password_hash) VALUES ($1, $2)`,
        [id, hashPassword(body.password)],
      );

      if (isPartner) {
        const nameSlug = String(body.name || 'partner')
          .toLowerCase()
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9-]/g, '')
          .slice(0, 24) || 'partner';
        const referralCode = `${nameSlug}-${Math.random().toString(36).substring(2, 6)}`;
        await client.query(
          `INSERT INTO public.partner_profiles (user_id, referral_code, cpf_cnpj, status)
           VALUES ($1, $2, $3, 'pendente')
           ON CONFLICT (user_id) DO NOTHING`,
          [id, referralCode, body.cpfCnpj || body.cpf_cnpj || ''],
        );
      }
      if (trackedReferralCode) {
        await client.query(
          `INSERT INTO public.partner_referrals
             (partner_id, referred_user_id, client_name, client_company, plan, status, start_date)
           SELECT pp.id, $2, $3, $4, $5, 'pendente', NOW()
           FROM public.partner_profiles pp
           WHERE pp.referral_code = $1 AND pp.status = 'ativo'
           ON CONFLICT (referred_user_id) WHERE referred_user_id IS NOT NULL DO NOTHING`,
          [trackedReferralCode, id, body.name, body.company || '', body.plan || ''],
        );
      }
      await client.query('COMMIT');
      const userProfile = {
        id,
        email: String(body.email).toLowerCase().trim(),
        name: body.name,
        company: body.company || '',
        phone: body.phone || '',
        role: 'client',
        avatarInitials: initials,
        isPartner,
        emailVerified: false,
        totpEnabled: false,
      };
      const deliveryStatus = await issueEmailVerification(client, req, userProfile);
      const token = await issueSessionToken(client, id);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': sessionCookie(token),
        'Cache-Control': 'no-store',
      });
      return res.end(JSON.stringify({
        ok: true,
        user: userProfile,
        emailVerificationRequired: true,
        deliveryStatus,
        message: deliveryStatus === 'sent'
          ? 'Conta criada. Enviamos um link de confirmação para o seu e-mail.'
          : 'Conta criada. Confirme seu e-mail pelo painel para liberar contratações e pagamentos.',
      }));
    } catch (err) {
      await client.query('ROLLBACK');
      if (String(err.message || '').includes('duplicate')) {
        return json(res, 409, { error: 'Este e-mail já está cadastrado.' });
      }
      throw err;
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
    const { email } = await readJson(req);
    if (!email) return json(res, 400, { error: 'E-mail é obrigatório.' });

    const client = dbClient();
    await client.connect();
    try {
      await ensureAuthSecuritySchema(client);

      const userRes = await client.query(
        `SELECT id, name, email FROM public.profiles WHERE lower(email) = lower($1)`,
        [email.trim()],
      );

      if (userRes.rows.length > 0) {
        const user = userRes.rows[0];
        const resetToken = randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

        await client.query(`DELETE FROM public.password_reset_tokens WHERE user_id = $1`, [user.id]);
        await client.query(
          `INSERT INTO public.password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
          [user.id, hashTokenValue(resetToken), expiresAt.toISOString()],
        );

        const resetLink = `${appBaseUrl(req)}/redefinir-senha?token=${resetToken}`;
        await sendPasswordResetEmail({ email: user.email, name: user.name, resetLink });
      }

      return json(res, 200, {
        ok: true,
        message: 'Se o e-mail estiver cadastrado, você receberá instruções para redefinir sua senha.',
      });
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/verify-reset-token' && req.method === 'GET') {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token');
    if (!token) return json(res, 400, { valid: false, error: 'Token não informado.' });

    const client = dbClient();
    await client.connect();
    try {
      await ensureAuthSecuritySchema(client);

      const tokenRes = await client.query(
        `SELECT id, expires_at FROM public.password_reset_tokens WHERE token_hash = $1`,
        [hashTokenValue(token)],
      );

      if (tokenRes.rows.length === 0) {
        return json(res, 200, { valid: false, error: 'Link de redefinição inválido.' });
      }

      const row = tokenRes.rows[0];
      if (new Date(row.expires_at) < new Date()) {
        return json(res, 200, { valid: false, error: 'Este link de redefinição já expirou.' });
      }

      return json(res, 200, { valid: true });
    } finally {
      await client.end();
    }
  }

  if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
    const { token, password } = await readJson(req);
    if (!token || !password || password.length < MIN_PASSWORD_LENGTH) {
      return json(res, 400, { error: `Token e nova senha (mínimo ${MIN_PASSWORD_LENGTH} caracteres) são obrigatórios.` });
    }

    const client = dbClient();
    await client.connect();
    try {
      await ensureAuthSecuritySchema(client);

      const tokenRes = await client.query(
        `SELECT user_id, expires_at FROM public.password_reset_tokens WHERE token_hash = $1`,
        [hashTokenValue(token)],
      );

      if (tokenRes.rows.length === 0 || new Date(tokenRes.rows[0].expires_at) < new Date()) {
        return json(res, 400, { error: 'Link de redefinição inválido ou expirado.' });
      }

      const userId = tokenRes.rows[0].user_id;
      const newHash = hashPassword(password);

      await client.query('BEGIN');
      await client.query(
        `UPDATE public.local_auth_users
         SET password_hash = $1, must_change_password = FALSE,
             temporary_password_expires_at = NULL, updated_at = NOW()
         WHERE id = $2`,
        [newHash, userId],
      );
      await client.query(`DELETE FROM public.password_reset_tokens WHERE token_hash = $1`, [hashTokenValue(token)]);
      await client.query('COMMIT');
      await bumpSessionVersion(client, userId);

      return json(res, 200, { ok: true, message: 'Senha redefinida com sucesso!' });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      await client.end();
    }
  }

  return json(res, 404, { error: 'Not found' });
}

async function serveStatic(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let requestedPath = decodeURIComponent(url.pathname);
  const manifest = loadSeoManifest();
  if (url.pathname === '/sitemap.xml') {
    let client;
    let contentEntries = [];
    try {
      client = dbClient();
      await client.connect();
      contentEntries = await getPublishedContentSeoEntries(client);
    } catch { /* mantém sitemap estático válido se o banco estiver temporariamente indisponível */ }
    finally { try { await client?.end(); } catch { /* conexão não chegou a abrir */ } }
    const xml = buildSitemapXml([...manifest.entries, ...contentEntries], appBaseUrl(req));
    res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' });
    return res.end(xml);
  }
  const redirect = resolveSeoRedirect(requestedPath, manifest.redirects);
  if (redirect) {
    res.writeHead(redirect.status, { ...securityHeaders(), Location: redirect.location, 'Cache-Control': 'public, max-age=3600' });
    return res.end();
  }
  if (requestedPath === '/') requestedPath = '/index.html';
  const distRoot = resolve(distDir);
  let filePath = resolve(distRoot, `.${requestedPath}`);
  if (filePath !== distRoot && !filePath.startsWith(`${distRoot}${sep}`)) {
    return json(res, 403, { error: 'Caminho inválido.' });
  }
  const requestedFileExists = existsSync(filePath);
  const isNavigation = !extname(requestedPath);
  let seoEntry = resolveSeoEntry(url.pathname, manifest.entries);
  let knownRoute = isKnownPublicSeoPath(url.pathname, manifest);
  // B-04: link direto de serviço próprio abre com título/preço reais.
  const ownServicePathMatch = url.pathname.match(/^\/loja\/([a-z0-9-]+)$/);
  if (ownServicePathMatch && !seoEntry) {
    let client;
    try {
      client = dbClient();
      await client.connect();
      await ensureStoreSchema(client).catch(() => undefined);
      const ownResult = await client.query(
        'SELECT name, short_description, photo_url, billing_type, price_cents, monthly_cents FROM public.own_services WHERE slug = $1 AND active = TRUE',
        [ownServicePathMatch[1]],
      );
      const own = ownResult.rows[0];
      if (own) {
        const price = own.billing_type === 'recurring'
          ? `R$ ${(Number(own.monthly_cents) / 100).toFixed(2).replace('.', ',')}/mês`
          : `R$ ${(Number(own.price_cents) / 100).toFixed(2).replace('.', ',')}`;
        seoEntry = {
          path: url.pathname,
          title: `${own.name} — ${price} | Nextia`,
          description: own.short_description || `${own.name} feito pela equipe Nextia, com prévia para aprovar.`,
          image: own.photo_url || undefined,
          indexable: true,
        };
        knownRoute = true;
      }
    } catch { /* mantém rota dinâmica conhecida da SPA */ }
    finally { try { await client?.end(); } catch { /* conexão não chegou a abrir */ } }
  }
  const contentMatch = url.pathname.match(/^\/conteudos\/([a-z0-9-]+)$/);
  if (contentMatch && !seoEntry) {
    let client;
    try {
      client = dbClient();
      await client.connect();
      seoEntry = await getPublishedContentSeoEntry(client, contentMatch[1]);
      knownRoute = Boolean(seoEntry);
    } catch { knownRoute = false; }
    finally { try { await client?.end(); } catch { /* conexão não chegou a abrir */ } }
  }
  // Fotos da loja embutidas: os binários de public/loja não sobem no push
  // (texto apenas), então /loja/*.jpg é servido dos dados embutidos.
  if (!requestedFileExists && STORE_PHOTOS[requestedPath]) {
    const base64 = STORE_PHOTOS[requestedPath].split(',')[1] || '';
    res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
    return res.end(Buffer.from(base64, 'base64'));
  }
  if (!requestedFileExists && !isNavigation) return json(res, 404, { error: 'Arquivo não encontrado.' });
  if (!requestedFileExists) filePath = join(distDir, 'index.html');
  const ext = extname(filePath);
  const isPrivateRoute = isPrivateSeoPath(url.pathname) || seoEntry?.indexable === false;
  const cacheControl = filePath.endsWith('sw.js') || filePath.endsWith('index.html') ? 'no-cache' : /\.[a-f0-9_-]{8,}\.(?:js|css)$/i.test(filePath) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  const status = !requestedFileExists && !knownRoute ? 404 : 200;
  const headers = {
    ...securityHeaders(),
    'Content-Type': contentTypes[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
    ...((isPrivateRoute || status === 404) ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
  };
  if (filePath.endsWith('index.html')) {
    const fallbackEntry = status === 404 ? { path: url.pathname, title: 'Página não encontrada | Nextia', description: 'A página solicitada não foi encontrada.', indexable: false } : seoEntry;
    const html = injectSeoIntoHtml(readFileSync(filePath, 'utf8'), fallbackEntry, appBaseUrl(req));
    res.writeHead(status, headers);
    return res.end(html);
  }
  res.writeHead(status, headers);
  return createReadStream(filePath).pipe(res);
}

function loadSeoManifest() {
  if (seoManifestCache) return seoManifestCache;
  const candidates = [join(distDir, 'seo-manifest.json'), join(process.cwd(), 'public', 'seo-manifest.json')];
  for (const path of candidates) {
    try {
      seoManifestCache = JSON.parse(readFileSync(path, 'utf8'));
      return seoManifestCache;
    } catch { /* tenta a próxima fonte gerada */ }
  }
  return { entries: [], redirects: [] };
}

async function handleOperationsHealth(req, res) {
  const client = dbClient();
  const startedAt = Date.now();
  await client.connect();
  try {
    const session = await getSessionProfile(req, client);
    if (!session) return json(res, 401, { error: 'Não autenticado.' });
    if (session.role !== 'admin') return json(res, 403, { error: 'Acesso exclusivo para administradores.' });
    const [database, queue, webhooks] = await Promise.all([
      client.query('SELECT 1 AS ok'),
      client.query(`SELECT COUNT(*) FILTER(WHERE status IN ('pending','retry','processing'))::int AS pending, COUNT(*) FILTER(WHERE status='dead_letter')::int AS dead_letter FROM public.outbox_events`),
      client.query(`SELECT COUNT(*) FILTER(WHERE status='failed')::int AS failed, COUNT(*) FILTER(WHERE status='failed' AND created_at>=NOW()-INTERVAL '24 hours')::int AS failed_24h FROM public.provider_webhook_events`),
    ]);
    const memory = process.memoryUsage();
    const snapshot = {
      status: Number(queue.rows[0].dead_letter) > 0 || Number(webhooks.rows[0].failed_24h) > 0 ? 'attention' : 'healthy',
      database: { status: database.rows[0]?.ok === 1 ? 'connected' : 'unknown', latency_ms: Date.now() - startedAt },
      queue: queue.rows[0],
      webhooks: webhooks.rows[0],
      process: { uptime_seconds: Math.round(process.uptime()), rss_bytes: memory.rss, heap_used_bytes: memory.heapUsed },
      checked_at: new Date().toISOString(),
    };
    return json(res, 200, snapshot);
  } finally {
    await client.end();
  }
}

createServer(async (req, res) => {
  const startedAt = Date.now();
  const requestId = resolveRequestId(req.headers['x-request-id']);
  res.setHeader('X-Request-ID', requestId);
  res.once('finish', () => {
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      service: 'nextia-http',
      event: 'http.request.completed',
      request_id: requestId,
      method: req.method,
      path: String(req.url || '/').split('?')[0],
      duration_ms: Date.now() - startedAt,
      status: res.statusCode,
    }));
  });
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/health') {
      return json(res, 200, { status: 'ok', service: 'nextia-http', timestamp: new Date().toISOString() });
    }
    if (url.pathname === '/healthz' || url.pathname === '/api/health') {
      if (!process.env.DATABASE_URL) return json(res, 503, { status: 'not_ready', database: 'not_configured' });
      const healthClient = dbClient();
      try {
        await healthClient.connect();
        await healthClient.query('SELECT 1');
        return json(res, 200, { status: 'ready', database: 'connected', timestamp: new Date().toISOString() });
      } catch {
        return json(res, 503, { status: 'not_ready', database: 'unavailable' });
      } finally {
        try { await healthClient.end(); } catch { /* conexão não abriu */ }
      }
    }
    if (url.pathname === '/api/admin/operations/health' && req.method === 'GET') {
      return await handleOperationsHealth(req, res);
    }
    if (url.pathname.startsWith('/api/auth/')) {
      return await handleAuth(req, res, url.pathname);
    }
    if (isNotesApiPath(url.pathname)) {
      return await handleNotesApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (isPersonalFinanceApiPath(url.pathname)) {
      return await handlePersonalFinanceApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (isAppApiPath(url.pathname)) {
      return await handleAppApi(req, res, url, { dbClient, ensurePartnerSchema, ensureSupportSchema, getSessionProfile, json, readJson, appBaseUrl, sendSupportTicketEmail, tryAutomaticSupportReply, verifyMercadoPagoSignature, requireVerifiedEmail });
    }
    if (isCrmApiPath(url.pathname)) {
      return await handleCrmApi(req, res, url, { dbClient, getSessionProfile, json, readJson, calculateCommercialSelection });
    }
    if (isAutomationApiPath(url.pathname)) {
      return await handleAutomationApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (isVisualAgentApiPath(url.pathname)) {
      return await handleVisualAgentApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (isSitePlatformApiPath(url.pathname)) {
      return await handleSitePlatformApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (isLojaVirtualApiPath(url.pathname)) {
      return await handleLojaVirtualApi(req, res, url, { dbClient, getSessionProfile, json, readJson, mercadoPagoConfig, fetchWithTimeout, appBaseUrl, pickCheckoutUrl });
    }
    if (isWhatsAppManagementApiPath(url.pathname)) {
      return await handleWhatsAppManagementApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (isInstagramApiPath(url.pathname)) {
      return await handleInstagramApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (url.pathname === '/api/marketing/popups' && req.method === 'GET') {
      const popupClient = dbClient();
      await popupClient.connect();
      try {
        await ensureMarketingPopupsSchema(popupClient);
        const popup = await getActiveMarketingPopup(popupClient, url.searchParams.get('path') || '/');
        return json(res, 200, { popup });
      } catch (error) {
        console.error('[MARKETING_POPUPS] Falha ao consultar pop-up público:', error);
        return json(res, 200, { popup: null });
      } finally {
        await popupClient.end();
      }
    }
    if (isAcquisitionApiPath(url.pathname)) {
      return await handleAcquisitionApi(req, res, url, { dbClient, getSessionProfile, json, readJson, hashPassword, signToken, sessionCookie, issueSessionToken, issueEmailVerification });
    }
    if (isCustomerSuccessApiPath(url.pathname)) {
      return await handleCustomerSuccessApi(req, res, url, {
        dbClient,
        ensureCommercialSchema: ensureCommercialCatalogSchema,
        ensureAutomation: ensureAutomationSchema,
        getSessionProfile,
        json,
        readJson,
      });
    }
    if (isContentApiPath(url.pathname)) {
      return await handleContentApi(req, res, url, { dbClient, getSessionProfile, json, readJson });
    }
    if (url.pathname.startsWith('/api/catalog/') || url.pathname.startsWith('/api/admin/catalog') || url.pathname.startsWith('/api/admin/commerce') || url.pathname.startsWith('/api/commerce/') || url.pathname.startsWith('/api/store/') || url.pathname.startsWith('/api/admin/store')) {
      return await handleCatalogApi(req, res, url);
    }
    if (
      url.pathname.startsWith('/api/partner/') ||
      url.pathname.startsWith('/api/admin/partner') ||
      url.pathname === '/api/admin/update-partner' ||
      url.pathname === '/api/admin/update-withdrawal'
    ) {
      return await handlePartnerApi(req, res, url);
    }
    if (url.pathname === '/api/service-requests' || url.pathname.startsWith('/api/support/') || url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/technician/') || url.pathname.startsWith('/api/client/')) {
      return await handleSupportApi(req, res, url);
    }
    if (url.pathname.startsWith('/api/')) {
      return json(res, 404, { error: 'API route not found' });
    }
    // G2: Referral link tracking — /ref/:code
    if (url.pathname.startsWith('/ref/')) {
      const code = url.pathname.replace('/ref/', '').trim();
      if (code) {
        const client = dbClient();
        await client.connect();
        let validReferral = false;
        try {
          await ensurePartnerSchema(client);
          const result = await client.query(
            `SELECT 1 FROM public.partner_profiles WHERE referral_code = $1 AND status = 'ativo'`,
            [code],
          );
          validReferral = result.rowCount > 0;
        } finally {
          await client.end();
        }
        if (!validReferral) {
          res.writeHead(302, { 'Location': '/?ref=invalid' });
          return res.end();
        }
        const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
        res.writeHead(302, {
          'Location': '/?ref=' + encodeURIComponent(code),
          'Set-Cookie': `nextia_ref=${encodeURIComponent(code)}; Path=/; HttpOnly; Max-Age=2592000; SameSite=Lax${secure}`,
        });
        return res.end();
      }
    }
    return await serveStatic(req, res);
  } catch (err) {
    const incidentId = randomUUID();
    console.error(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      service: 'nextia-http',
      event: 'http.request.failed',
      request_id: requestId,
      incidentId,
      url: req.url,
      method: req.method,
      pgCode: err.code,
      constraint: err.constraint,
      table: err.table,
      detail: err.detail,
      message: err.message,
      stack: err.stack,
    }));
    return json(res, 500, { error: 'Internal server error', incidentId });
  }
}).listen(port, () => {
  console.log(`Nextia server listening on port ${port}`);
  if (process.env.DATABASE_URL) {
    if (process.env.AUTOMATION_WORKER_ENABLED !== 'false') {
      const worker = new AutomationWorker(dbClient, {
        intervalMs: process.env.AUTOMATION_POLL_INTERVAL_MS,
        batchSize: process.env.AUTOMATION_BATCH_SIZE,
        maxAttempts: process.env.AUTOMATION_MAX_ATTEMPTS,
      });
      worker.start();
      const stopWorker = () => worker.stop();
      process.once('SIGTERM', stopWorker);
      process.once('SIGINT', stopWorker);
      console.log('[Automation] Worker PostgreSQL iniciado.');
    }
    const reconcileMinutes = Number(process.env.MERCADO_PAGO_RECONCILE_MINUTES ?? 15);
    if (reconcileMinutes > 0 && mercadoPagoConfig().configured) {
      const reconcileTimer = setInterval(async () => {
        const client = dbClient();
        try {
          await client.connect();
          const summary = await reconcilePendingPayments(client, { limit: 20, olderThanMinutes: 5 });
          if (summary.ordersConfirmed || summary.subscriptionsCreated || summary.subscriptionsSynced || summary.legacyConfirmed || summary.errors.length) {
            console.log('[MP Reconcile]', summary);
          }
        } catch (err) {
          console.error('[MP Reconcile Warning]', err.message || err);
        } finally {
          await client.end().catch(() => undefined);
        }
      }, reconcileMinutes * 60 * 1000);
      reconcileTimer.unref();
      console.log(`[MP Reconcile] Reconciliação automática a cada ${reconcileMinutes} min${mercadoPagoConfig().sandbox ? ' (sandbox)' : ''}.`);
    }
    const cartRecoveryTimer = setInterval(async () => {
      const client = dbClient();
      try {
        await client.connect();
        const summary = await runStoreCartRecoverySweep(client);
        if (summary.reminded) console.log('[LojaVirtual Carrinho]', summary);
      } catch (err) {
        console.error('[LojaVirtual Carrinho Warning]', err.message || err);
      } finally {
        await client.end().catch(() => undefined);
      }
    }, 30 * 60 * 1000);
    cartRecoveryTimer.unref();
    (async () => {
      try {
        const client = dbClient();
        await client.connect();
        await ensureAppSchema(client);
        await ensureCommercialCatalogSchema(client);
        await ensureStoreSchema(client);
        await ensureAutomationSchema(client);
        await ensureCustomerSuccessSchema(client);
        await ensureContentSchema(client);
        await ensureAcquisitionSchema(client);
        await ensureSocialSchema(client);
        const supportAutoReplySweep = await processPendingSupportAutoReplies(client, 10);
        await client.end();
        console.log('[Startup Schema] Auto-migração e verificação de tabelas canônicas concluídas.');
        if (supportAutoReplySweep.processed > 0) console.log('[Support AI] Chamados pendentes processados.', {
          processed: supportAutoReplySweep.processed,
          replied: supportAutoReplySweep.replied,
        });
      } catch (err) {
        console.error('[Startup Schema Warning]', err.message || err);
      }
    })();
  }
});
