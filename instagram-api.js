// Bot oficial de Instagram + Messenger da Nextia (API da Meta, grátis).
// Aprovado pelo Antonio em 22/12/2026. Caixa única no Admin, Nia com
// preços somente do catálogo real, modo teste simulado por padrão e
// segredos criptografados no servidor (nunca devolvidos ao frontend).
// Nada de login/senha de rede social e nada de script não oficial.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AutomationError, sanitizeForLog } from './automation-core.js';
import { AIService } from './ai-service.js';
import { commercialKnowledge } from './visual-agent-api.js';

export const SOCIAL_CHANNELS = ['instagram', 'messenger'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const WINDOW_MS = 24 * 60 * 60 * 1000;
const HUMAN_TAG_MS = 7 * 24 * 60 * 60 * 1000;

export function isInstagramApiPath(pathname) {
  return pathname.startsWith('/api/admin/instagram')
    || pathname === '/api/instagram/webhook'
    || pathname === '/api/messenger/webhook';
}

function fail(message, status = 400, code = 'SOCIAL_VALIDATION_ERROR') {
  throw new AutomationError(message, { status, code, retryable: false });
}
function clean(value, max = 500) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function uuid(value, label = 'Identificador') {
  if (!UUID.test(String(value || ''))) fail(`${label} inválido.`);
  return String(value);
}
export function normalizeText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// ---------- segredos: criptografados no servidor, nunca expostos ----------
function secretKey() {
  const material = process.env.SOCIAL_SECRET_KEY || process.env.JWT_SECRET || process.env.SESSION_SECRET || 'nextia-local-dev-secret';
  return createHash('sha256').update(String(material)).digest();
}
export function encryptSecret(value) {
  if (!value) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}
export function decryptSecret(value) {
  if (!value) return '';
  try {
    const [version, iv, tag, data] = String(value).split(':');
    if (version !== 'v1' || !iv || !tag || !data) return '';
    const decipher = createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

const ENV_KEYS = {
  instagram: {
    appId: 'META_IG_APP_ID', appSecret: 'META_IG_APP_SECRET',
    accessToken: 'META_IG_ACCESS_TOKEN', verifyToken: 'META_IG_VERIFY_TOKEN',
    externalAccountId: 'META_IG_USER_ID',
  },
  messenger: {
    appId: 'META_MESSENGER_APP_ID', appSecret: 'META_MESSENGER_APP_SECRET',
    accessToken: 'META_PAGE_ACCESS_TOKEN', verifyToken: 'META_MESSENGER_VERIFY_TOKEN',
    externalAccountId: 'META_PAGE_ID',
  },
};

export function resolveConfig(row, env = process.env) {
  const channel = row.channel;
  const keys = ENV_KEYS[channel] || ENV_KEYS.instagram;
  const appSecret = env[keys.appSecret] || env.META_APP_SECRET || decryptSecret(row.app_secret_enc);
  const accessToken = env[keys.accessToken] || decryptSecret(row.access_token_enc);
  const verifyToken = env[keys.verifyToken] || decryptSecret(row.verify_token_enc);
  const externalAccountId = env[keys.externalAccountId] || row.external_account_id || '';
  const connected = Boolean(accessToken && (externalAccountId || (channel === 'instagram' && row.api_host === 'instagram')));
  return {
    channel,
    botEnabled: row.bot_enabled === true,
    testMode: row.test_mode !== false,
    appId: env[keys.appId] || row.app_id || '',
    appSecret,
    accessToken,
    verifyToken,
    externalAccountId,
    username: row.username || '',
    apiHost: row.api_host || (channel === 'messenger' ? 'facebook' : 'instagram'),
    graphVersion: row.graph_version || 'v21.0',
    tokenExpiresAt: row.token_expires_at || null,
    welcomeMessage: row.welcome_message || '',
    handoffMessage: row.handoff_message || '',
    fallbackMessage: row.fallback_message || '',
    storeUrl: row.store_url || 'https://nextia.dev.br/loja',
    whatsappUrl: row.whatsapp_url || '',
    testRecipientIds: Array.isArray(row.test_recipient_ids) ? row.test_recipient_ids.map(String) : [],
    lastWebhookAt: row.last_webhook_at || null,
    lastError: row.last_error || null,
    connected,
  };
}

export function publicConfig(config, origin = '') {
  const expires = config.tokenExpiresAt ? new Date(config.tokenExpiresAt).getTime() : null;
  const tokenAlert = expires === null ? null
    : expires <= Date.now() ? 'expirado'
      : expires - Date.now() <= 7 * 24 * 60 * 60 * 1000 ? 'expirando' : null;
  return {
    channel: config.channel,
    botEnabled: config.botEnabled,
    testMode: config.testMode,
    connected: config.connected,
    appId: config.appId,
    externalAccountId: config.externalAccountId,
    username: config.username,
    apiHost: config.apiHost,
    graphVersion: config.graphVersion,
    hasAppSecret: Boolean(config.appSecret),
    hasAccessToken: Boolean(config.accessToken),
    hasVerifyToken: Boolean(config.verifyToken),
    tokenExpiresAt: config.tokenExpiresAt,
    tokenAlert,
    welcomeMessage: config.welcomeMessage,
    handoffMessage: config.handoffMessage,
    fallbackMessage: config.fallbackMessage,
    storeUrl: config.storeUrl,
    whatsappUrl: config.whatsappUrl,
    testRecipientIds: config.testRecipientIds,
    lastWebhookAt: config.lastWebhookAt,
    lastError: config.lastError,
    webhookUrl: `${origin}/api/${config.channel}/webhook`,
  };
}

// ---------- assinatura e janela ----------
export function verifyMetaSignature(rawBody, header, appSecret) {
  if (!appSecret || !header) return false;
  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const given = String(header).trim();
  if (given.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  } catch {
    return false;
  }
}

export function windowState(lastInboundAt, now = Date.now()) {
  if (!lastInboundAt) return { open: false, humanTag: false, expiresAt: null };
  const last = new Date(lastInboundAt).getTime();
  if (!Number.isFinite(last)) return { open: false, humanTag: false, expiresAt: null };
  return {
    open: now - last <= WINDOW_MS,
    humanTag: now - last <= HUMAN_TAG_MS,
    expiresAt: new Date(last + WINDOW_MS).toISOString(),
  };
}

export function matchKeyword(text, rule) {
  const haystack = normalizeText(text);
  const keyword = normalizeText(rule.keyword);
  if (!haystack || !keyword) return false;
  if (rule.match_type === 'exact' || rule.matchType === 'exact') return haystack === keyword;
  if (rule.match_type === 'starts' || rule.matchType === 'starts') return haystack.startsWith(keyword);
  return haystack.includes(keyword);
}

export function extractContact(text) {
  const value = String(text || '');
  const email = value.match(/[^\s@]+@[^\s@]+\.[^\s@]{2,}/)?.[0]?.toLowerCase() || null;
  const phoneMatch = value.match(/(?:\+?55[\s-]?)?(?:\(?\d{2}\)?[\s-]?)?9?\d{4}[\s-]?\d{4}/);
  let phone = phoneMatch ? phoneMatch[0].replace(/\D/g, '') : null;
  if (phone && (phone.length < 10 || phone.length > 13)) phone = null;
  return { email, phone };
}

const HANDOFF_PATTERN = /\b(atendente|humano|pessoa de verdade|falar com alguem|reclamacao|reclamar|cancelar meu|problema com meu pedido)\b/;
const GREETING_PATTERN = /^(oi|ola|bom dia|boa tarde|boa noite|e ai|hey|hello)\b/;
const INTENT_PATTERN = /\b(preco|valor|custa|quero|contratar|comprar|site|loja|agendamento|agenda|orcamento|plano|mensalidade|teste|testar)\b/;

export function classifyIntent(text) {
  const normalized = normalizeText(text);
  if (HANDOFF_PATTERN.test(normalized)) return 'handoff';
  if (INTENT_PATTERN.test(normalized)) return 'compra';
  if (GREETING_PATTERN.test(normalized)) return 'saudacao';
  return 'geral';
}

// ---------- resposta determinística a partir do catálogo real ----------
function moneyValuesIn(value, found = new Set()) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(/R\$\s?[\d.]+,\d{2}/g)) found.add(match[0].replace(/\s/g, ''));
  } else if (Array.isArray(value)) {
    value.forEach((item) => moneyValuesIn(item, found));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => moneyValuesIn(item, found));
  }
  return found;
}
export function replyPricesAreFromCatalog(reply, knowledge) {
  const allowed = moneyValuesIn(knowledge);
  for (const match of String(reply || '').matchAll(/R\$\s?[\d.]+,\d{2}/g)) {
    if (!allowed.has(match[0].replace(/\s/g, ''))) return false;
  }
  return true;
}

export function deterministicReply({ message, knowledge, config, isFirst = false }) {
  const normalized = normalizeText(message);
  const storeUrl = config.storeUrl || 'https://nextia.dev.br/loja';
  const items = [];
  for (const service of knowledge?.ownServices || []) {
    const price = service.oneTime || service.monthly || service.setup;
    if (price) items.push(`${service.name}: ${price}${service.monthly && price === service.monthly ? '/mês' : ''} — ${storeUrl.replace(/\/loja$/, '')}${service.path || ''}`);
  }
  for (const plan of knowledge?.plans || []) {
    if (plan.monthly) items.push(`Plano ${plan.name}: ${plan.monthly}/mês${plan.activation ? ` + ${plan.activation} de ativação` : ''}`);
  }
  for (const service of knowledge?.services || []) {
    if (service.price) items.push(`${service.name}: ${service.price}${service.recurring ? '/mês' : ''}`);
  }
  const asksPrice = /\b(preco|valor|custa|plano|mensalidade)\b/.test(normalized);
  if (items.length && (asksPrice || INTENT_PATTERN.test(normalized))) {
    return {
      reply: `${isFirst ? 'Olá! Sou a Nia, da Nextia. ' : ''}Pelos preços oficiais da loja: ${items.slice(0, 3).join(' · ')}. Você pode testar grátis por 7 dias e contratar em ${storeUrl}. Qual é o ramo do seu negócio?`,
      intent: 'compra', handoff: false,
    };
  }
  if (GREETING_PATTERN.test(normalized) || isFirst) {
    return { reply: config.welcomeMessage, intent: 'saudacao', handoff: false };
  }
  return { reply: config.fallbackMessage, intent: 'geral', handoff: true };
}

export function messengerQuickReplies(config) {
  const replies = [
    { content_type: 'text', title: 'Ver planos', payload: 'NEXTIA_PLANOS' },
    { content_type: 'text', title: 'Testar grátis', payload: 'NEXTIA_TESTAR' },
  ];
  if (config.whatsappUrl) replies.push({ content_type: 'text', title: 'Falar no WhatsApp', payload: 'NEXTIA_WHATSAPP' });
  replies.push({ content_type: 'text', title: 'Falar com humano', payload: 'NEXTIA_HUMANO' });
  return replies;
}

export function postbackReply(payload, config) {
  const storeUrl = config.storeUrl || 'https://nextia.dev.br/loja';
  switch (String(payload || '')) {
    case 'NEXTIA_INICIO':
      return { reply: config.welcomeMessage, intent: 'saudacao', handoff: false };
    case 'NEXTIA_PLANOS':
      return { reply: `Os planos e preços oficiais ficam na loja Nextia: ${storeUrl} — me conta o ramo do seu negócio que eu te indico o melhor plano por aqui.`, intent: 'compra', handoff: false, askCatalog: true };
    case 'NEXTIA_TESTAR':
      return { reply: `Você testa seu site grátis por 7 dias, sem cartão: ${storeUrl.replace(/\/$/, '')}/testar — depois decide se ativa. Quer ajuda para escolher o modelo do seu ramo?`, intent: 'compra', handoff: false };
    case 'NEXTIA_WHATSAPP':
      return { reply: config.whatsappUrl ? `Claro! Fala com a gente no WhatsApp: ${config.whatsappUrl}` : 'Me passa seu WhatsApp com DDD que a equipe te chama.', intent: 'compra', handoff: false };
    case 'NEXTIA_HUMANO':
      return { reply: config.handoffMessage, intent: 'handoff', handoff: true };
    default:
      return null;
  }
}

// ---------- normalização dos webhooks da Meta ----------
export function parseWebhookEvents(channel, payload) {
  const events = [];
  for (const entry of payload?.entry || []) {
    for (const item of entry.messaging || []) {
      const senderId = String(item.sender?.id || '');
      if (!senderId) continue;
      const timestamp = item.timestamp ? new Date(Number(item.timestamp)) : new Date();
      if (item.message?.is_echo) continue;
      if (item.message && (item.message.text || item.message.quick_reply)) {
        events.push({
          kind: 'message', channel, externalUserId: senderId,
          text: clean(item.message.text || item.message.quick_reply?.payload || '', 2000),
          payload: item.message.quick_reply?.payload || null,
          externalMessageId: item.message.mid || null, timestamp,
        });
      } else if (item.postback) {
        events.push({
          kind: 'postback', channel, externalUserId: senderId,
          text: clean(item.postback.title || '', 500),
          payload: item.postback.payload || null,
          externalMessageId: item.postback.mid || `postback:${senderId}:${item.timestamp || ''}`,
          timestamp,
        });
      }
    }
    for (const change of entry.changes || []) {
      const value = change.value || {};
      if (channel === 'instagram' && (change.field === 'comments' || change.field === 'mentions')) {
        const commentId = String(value.id || value.comment_id || '');
        const authorId = String(value.from?.id || '');
        if (!commentId || !authorId) continue;
        events.push({
          kind: 'comment', channel, externalUserId: authorId,
          username: clean(value.from?.username || '', 120),
          text: clean(value.text || '', 2000), commentId,
          externalMessageId: `comment:${commentId}`,
          timestamp: value.created_time ? new Date(Number(value.created_time) * 1000) : new Date(),
        });
      }
      if (channel === 'messenger' && change.field === 'feed'
        && value.item === 'comment' && value.verb === 'add') {
        const commentId = String(value.comment_id || '');
        const authorId = String(value.from?.id || '');
        if (!commentId || !authorId) continue;
        events.push({
          kind: 'comment', channel, externalUserId: authorId,
          username: clean(value.from?.name || '', 120),
          text: clean(value.message || '', 2000), commentId,
          externalMessageId: `comment:${commentId}`,
          timestamp: value.created_time ? new Date(Number(value.created_time) * 1000) : new Date(),
        });
      }
    }
  }
  return events;
}

// ---------- banco ----------
let schemaPromise;
export async function ensureSocialSchema(client) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      for (const migration of ['0068_instagram_bot_oficial.sql', '0069_messenger_bot_oficial.sql']) {
        const schema = await readFile(join(process.cwd(), 'database', 'migrations', migration), 'utf8');
        await client.query(schema);
      }
    })();
  }
  try {
    await schemaPromise;
  } catch (error) {
    schemaPromise = undefined;
    throw error;
  }
}

async function loadConfigRow(client, channel) {
  const result = await client.query('SELECT * FROM public.social_channel_config WHERE channel=$1', [channel]);
  if (!result.rows[0]) fail(`Canal ${channel} não configurado.`, 404, 'SOCIAL_CHANNEL_NOT_FOUND');
  return result.rows[0];
}
async function loadConfig(client, channel) {
  return resolveConfig(await loadConfigRow(client, channel));
}

async function audit(client, actorId, action, entityId, metadata = {}) {
  try {
    await client.query(
      'INSERT INTO public.audit_log(actor_user_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5)',
      [actorId, action, 'social_channel', String(entityId), JSON.stringify(sanitizeForLog(metadata))],
    );
  } catch { /* auditoria não bloqueia o atendimento */ }
}

async function upsertConversation(client, channel, externalUserId, { username = '', displayName = '', source = 'direct' } = {}) {
  const result = await client.query(
    `INSERT INTO public.social_conversations(channel,external_user_id,username,display_name,source)
     VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(channel,external_user_id) DO UPDATE SET
       username=CASE WHEN EXCLUDED.username<>'' THEN EXCLUDED.username ELSE public.social_conversations.username END,
       display_name=CASE WHEN EXCLUDED.display_name<>'' THEN EXCLUDED.display_name ELSE public.social_conversations.display_name END,
       status=CASE WHEN public.social_conversations.status='closed' THEN 'bot' ELSE public.social_conversations.status END,
       updated_at=NOW()
     RETURNING *, (xmax=0) AS is_new`,
    [channel, String(externalUserId), clean(username, 120), clean(displayName, 160), source],
  );
  return result.rows[0];
}

async function recordMessage(client, conversation, { direction, senderType, body, messageType = 'text', status, error = null, externalMessageId = null, raw = {} }) {
  const result = await client.query(
    `INSERT INTO public.social_messages(conversation_id,channel,external_message_id,direction,sender_type,body,message_type,status,error,raw)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT(channel,external_message_id) WHERE external_message_id IS NOT NULL DO NOTHING
     RETURNING *`,
    [conversation.id, conversation.channel, externalMessageId, direction, senderType,
      clean(body, 4000), messageType, status, error ? clean(error, 500) : null,
      JSON.stringify(sanitizeForLog(raw))],
  );
  const message = result.rows[0] || null;
  if (message) {
    await client.query(
      `UPDATE public.social_conversations
          SET last_message_at=NOW(), last_message_preview=$2, updated_at=NOW()
        WHERE id=$1`,
      [conversation.id, clean(body, 160)],
    );
  }
  return message;
}

async function linkLead(client, conversation, contact) {
  if (conversation.lead_id || (!contact.email && !contact.phone)) return conversation.lead_id || null;
  const existing = await client.query(
    `SELECT id FROM public.crm_leads
      WHERE archived_at IS NULL
        AND (($1::text IS NOT NULL AND email_normalized=$1)
          OR ($2::text IS NOT NULL AND phone_normalized=$2))
      ORDER BY created_at LIMIT 1`,
    [contact.email, contact.phone],
  ).catch(() => ({ rows: [] }));
  let leadId = existing.rows[0]?.id || null;
  if (!leadId) {
    const name = conversation.display_name || (conversation.username ? `@${conversation.username}` : `Lead ${conversation.channel}`);
    const created = await client.query(
      `INSERT INTO public.crm_leads
        (id,public_code,name,email,phone,whatsapp,source,source_detail,status,score,notes,metadata,
         first_touch_source,first_touch_at,last_touch_source,last_touch_at,last_contact_at)
       VALUES($1,$2,$3,$4,$5,$5,$6,$7,'qualified',60,$8,$9,$6,NOW(),$6,NOW(),NOW())
       RETURNING id`,
      [randomUUID(), `LEAD-${randomUUID().slice(0, 8).toUpperCase()}`, clean(name, 160),
        contact.email, contact.phone, conversation.channel,
        conversation.username ? `@${conversation.username}` : conversation.external_user_id,
        `Contato informado no ${conversation.channel === 'messenger' ? 'Messenger' : 'Instagram'} durante atendimento da Nia.`,
        JSON.stringify({ channel: conversation.channel, externalUserId: conversation.external_user_id, conversationId: conversation.id })],
    ).catch(() => ({ rows: [] }));
    leadId = created.rows[0]?.id || null;
  }
  if (leadId) {
    await client.query('UPDATE public.social_conversations SET lead_id=$2,updated_at=NOW() WHERE id=$1', [conversation.id, leadId]);
  }
  return leadId;
}

// ---------- envio (oficial Meta) ----------
async function graphSend(config, body, fetchImpl) {
  const version = config.graphVersion || 'v21.0';
  let url;
  const headers = { 'Content-Type': 'application/json' };
  if (config.channel === 'instagram' && config.apiHost === 'instagram') {
    url = `https://graph.instagram.com/${version}/me/messages`;
    headers.Authorization = `Bearer ${config.accessToken}`;
  } else {
    const accountId = config.externalAccountId || 'me';
    url = `https://graph.facebook.com/${version}/${encodeURIComponent(accountId)}/messages`;
    headers.Authorization = `Bearer ${config.accessToken}`;
  }
  const response = await fetchImpl(url, {
    method: 'POST', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `Meta respondeu ${response.status}`;
    throw new Error(clean(message, 500));
  }
  return data.message_id || data.id || null;
}

export async function sendSocialMessage(client, config, conversation, {
  text, senderType = 'bot', commentId = null, commentAt = null,
  quickReplies = null, fetchImpl = globalThis.fetch, now = Date.now(),
} = {}) {
  const body = clean(text, 1000);
  const state = windowState(conversation.last_inbound_at, now);
  let blockedReason = null;
  let useHumanTag = false;
  if (commentId) {
    const commentTime = commentAt ? new Date(commentAt).getTime() : now;
    if (now - commentTime > HUMAN_TAG_MS) blockedReason = 'Comentário com mais de 7 dias: a Meta não permite mais a resposta privada.';
  } else if (!state.open) {
    if (senderType === 'human' && state.humanTag) {
      useHumanTag = true;
    } else {
      blockedReason = senderType === 'bot'
        ? 'Fora da janela de 24h: o bot não pode enviar. Aguarde a pessoa chamar de novo ou assuma como humano (tag até 7 dias).'
        : 'Fora do prazo de 7 dias da tag de atendimento humano: a Meta não permite enviar.';
    }
  }
  if (blockedReason) {
    const message = await recordMessage(client, conversation, {
      direction: 'out', senderType, body, status: 'blocked_window', error: blockedReason,
      raw: { commentId, blocked: true },
    });
    return { status: 'blocked_window', blocked: true, simulated: false, error: blockedReason, message };
  }
  if (config.testMode || !config.connected) {
    const reason = config.testMode ? 'Modo teste: envio simulado, nada foi enviado de verdade.' : 'Canal não conectado: envio simulado.';
    const message = await recordMessage(client, conversation, {
      direction: 'out', senderType, body, status: 'simulated', error: reason,
      raw: { commentId, simulated: true, humanTag: useHumanTag, quickReplies: quickReplies?.map((item) => item.title) || [] },
    });
    return { status: 'simulated', blocked: false, simulated: true, error: reason, message };
  }
  const payload = {
    recipient: commentId ? { comment_id: commentId } : { id: conversation.external_user_id },
    message: { text: body, ...(quickReplies?.length ? { quick_replies: quickReplies } : {}) },
  };
  if (config.channel === 'messenger' || config.apiHost === 'facebook') {
    payload.messaging_type = useHumanTag ? 'MESSAGE_TAG' : 'RESPONSE';
    if (useHumanTag) payload.tag = 'HUMAN_AGENT';
  } else if (useHumanTag) {
    payload.messaging_type = 'MESSAGE_TAG';
    payload.tag = 'HUMAN_AGENT';
  }
  try {
    const externalId = await graphSend(config, payload, fetchImpl);
    const message = await recordMessage(client, conversation, {
      direction: 'out', senderType, body, status: 'sent', externalMessageId: externalId,
      raw: { commentId, humanTag: useHumanTag },
    });
    return { status: 'sent', blocked: false, simulated: false, error: null, message };
  } catch (error) {
    const message = await recordMessage(client, conversation, {
      direction: 'out', senderType, body, status: 'failed', error: error.message,
      raw: { commentId, humanTag: useHumanTag },
    });
    await client.query('UPDATE public.social_channel_config SET last_error=$2,updated_at=NOW() WHERE channel=$1',
      [config.channel, clean(error.message, 500)]).catch(() => {});
    return { status: 'failed', blocked: false, simulated: false, error: error.message, message };
  }
}

// ---------- fluxo do bot (Nia + catálogo real) ----------
async function botReply(client, config, conversation, message, { payload = null, isFirst = false, fetchImpl } = {}) {
  const postback = payload ? postbackReply(payload, config) : null;
  let outcome = postback;
  if (!outcome || outcome.askCatalog) {
    let knowledge = null;
    try {
      knowledge = await commercialKnowledge(client, message);
    } catch { knowledge = null; }
    if (outcome?.askCatalog && knowledge) {
      const catalog = deterministicReply({ message: 'quais planos e preços?', knowledge, config });
      if (catalog.intent === 'compra') outcome = catalog;
    }
    if (!outcome) {
      try {
        const history = await client.query(
          `SELECT direction,sender_type,body FROM public.social_messages
            WHERE conversation_id=$1 ORDER BY created_at DESC LIMIT 6`,
          [conversation.id],
        );
        const generated = await new AIService(client, { fetchImpl }).generate({
          purpose: 'instagram_sales_reply', source: {},
          contextOverride: {
            channel: config.channel, message,
            history: history.rows.reverse(),
            knowledge, storeUrl: config.storeUrl, whatsappUrl: config.whatsappUrl || null,
          },
          enabledSetting: 'instagram.ai_enabled', maxTokens: 350,
          entityType: 'social_conversation', entityId: conversation.id,
        });
        const result = generated.result || {};
        const reply = clean(result.reply, 1000);
        if (!reply || !replyPricesAreFromCatalog(reply, knowledge) || Number(result.confidence ?? 1) < 0.35) {
          outcome = deterministicReply({ message, knowledge, config, isFirst });
        } else {
          outcome = {
            reply, intent: clean(result.intent, 40) || classifyIntent(message),
            handoff: result.handoff === true,
          };
        }
      } catch {
        outcome = deterministicReply({ message, knowledge, config, isFirst });
      }
    }
  }
  const quickReplies = config.channel === 'messenger' && !outcome.handoff
    ? messengerQuickReplies(config) : null;
  const sent = await sendSocialMessage(client, config, conversation, {
    text: outcome.reply, senderType: 'bot', quickReplies, fetchImpl,
  });
  await client.query(
    `UPDATE public.social_conversations
        SET intent=$2,
            status=CASE WHEN $3 THEN 'waiting' ELSE status END,
            bot_paused=CASE WHEN $3 THEN TRUE ELSE bot_paused END,
            updated_at=NOW()
      WHERE id=$1`,
    [conversation.id, outcome.intent || '', outcome.handoff === true],
  );
  return { ...outcome, sent };
}

export async function processInbound(client, channel, event, { fetchImpl } = {}) {
  const config = await loadConfig(client, channel);
  const conversation = await upsertConversation(client, channel, event.externalUserId, {
    username: event.username || '', displayName: event.displayName || '',
    source: event.source || 'direct',
  });
  const inboundAt = event.timestamp ? new Date(event.timestamp) : new Date();
  const updated = await client.query(
    `UPDATE public.social_conversations
        SET last_inbound_at=GREATEST(COALESCE(last_inbound_at,$2),$2),
            window_expires_at=GREATEST(COALESCE(last_inbound_at,$2),$2) + INTERVAL '24 hours',
            unread_count=unread_count+1, updated_at=NOW()
      WHERE id=$1 RETURNING *`,
    [conversation.id, inboundAt.toISOString()],
  );
  const current = updated.rows[0];
  const inbound = await recordMessage(client, current, {
    direction: 'in', senderType: 'customer', body: event.text,
    messageType: event.kind === 'postback' ? 'postback' : 'text',
    status: 'received', externalMessageId: event.externalMessageId || null,
    raw: { payload: event.payload || null, simulated: event.simulated === true },
  });
  if (!inbound && event.externalMessageId) return { duplicate: true, conversation: current };
  const contact = extractContact(event.text);
  await linkLead(client, current, contact).catch(() => null);
  if (!config.botEnabled || current.bot_paused || current.status === 'human' || current.status === 'waiting') {
    return { duplicate: false, conversation: current, replied: false, reason: 'bot_pausado_ou_humano' };
  }
  const intent = classifyIntent(event.text);
  if (intent === 'handoff' && !event.payload) {
    const sent = await sendSocialMessage(client, config, current, {
      text: config.handoffMessage, senderType: 'bot', fetchImpl,
    });
    await client.query(
      `UPDATE public.social_conversations SET status='waiting',bot_paused=TRUE,intent='handoff',updated_at=NOW() WHERE id=$1`,
      [current.id],
    );
    return { duplicate: false, conversation: current, replied: true, reply: config.handoffMessage, sent };
  }
  const outcome = await botReply(client, config, current, event.text, {
    payload: event.payload || null, isFirst: conversation.is_new === true, fetchImpl,
  });
  return { duplicate: false, conversation: current, replied: true, reply: outcome.reply, sent: outcome.sent };
}

export async function processComment(client, channel, event, { fetchImpl } = {}) {
  const config = await loadConfig(client, channel);
  const rules = await client.query(
    `SELECT * FROM public.social_keyword_rules
      WHERE active=TRUE AND channel IN ($1,'all') ORDER BY priority,created_at`,
    [channel],
  );
  const rule = rules.rows.find((item) => matchKeyword(event.text, item));
  const conversation = await upsertConversation(client, channel, event.externalUserId, {
    username: event.username || '', source: event.simulated ? 'test' : 'comment',
  });
  await recordMessage(client, conversation, {
    direction: 'in', senderType: 'customer', body: event.text,
    messageType: 'comment', status: 'received',
    externalMessageId: event.externalMessageId || null,
    raw: { commentId: event.commentId, simulated: event.simulated === true },
  });
  if (!rule) return { matched: false, conversation };
  if (!config.botEnabled) return { matched: true, replied: false, reason: 'bot_desligado', conversation };
  const sent = await sendSocialMessage(client, config, conversation, {
    text: rule.reply_text, senderType: 'bot',
    commentId: event.commentId, commentAt: event.timestamp, fetchImpl,
  });
  if (sent.message) {
    await client.query(
      `UPDATE public.social_messages SET raw=raw||$2::jsonb WHERE id=$1`,
      [sent.message.id, JSON.stringify({ keyword: rule.keyword, keywordReply: true })],
    ).catch(() => {});
  }
  return { matched: true, replied: true, reply: rule.reply_text, sent, conversation };
}

async function recordEvent(client, channel, eventKey, eventType, status, error, payload) {
  const result = await client.query(
    `INSERT INTO public.social_events(channel,event_key,event_type,status,error,payload,processed_at)
     VALUES($1,$2,$3,$4,$5,$6,NOW())
     ON CONFLICT(channel,event_key) DO NOTHING RETURNING id`,
    [channel, eventKey, eventType, status, error ? clean(error, 500) : null,
      JSON.stringify(sanitizeForLog(payload || {}))],
  );
  return result.rows.length > 0;
}

// ---------- webhook oficial ----------
async function readRawBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) fail('Corpo do webhook excede o limite.', 413, 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function handleWebhook(req, res, url, channel, deps) {
  const { dbClient, json } = deps;
  const client = dbClient();
  await client.connect();
  try {
    await ensureSocialSchema(client);
    const config = await loadConfig(client, channel);
    if (req.method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && config.verifyToken && token === config.verifyToken && challenge) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(challenge);
      }
      return json(res, 403, { error: 'Verificação do webhook recusada.' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });
    const raw = await readRawBody(req);
    if (config.appSecret && !verifyMetaSignature(raw, req.headers['x-hub-signature-256'], config.appSecret)) {
      await recordEvent(client, channel, `bad-signature:${Date.now()}`, 'webhook', 'failed', 'Assinatura inválida.', {});
      return json(res, 401, { error: 'Assinatura inválida.' });
    }
    if (!config.appSecret) {
      return json(res, 503, { error: 'Canal ainda não configurado (app secret ausente).' });
    }
    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8') || '{}');
    } catch {
      return json(res, 400, { error: 'JSON inválido.' });
    }
    await client.query('UPDATE public.social_channel_config SET last_webhook_at=NOW(),updated_at=NOW() WHERE channel=$1', [channel]);
    const events = parseWebhookEvents(channel, payload);
    let processed = 0;
    let duplicates = 0;
    for (const event of events) {
      const eventKey = event.externalMessageId || `${event.kind}:${event.externalUserId}:${event.timestamp?.getTime?.() || ''}`;
      const fresh = await recordEvent(client, channel, eventKey, event.kind, 'processed', null, { text: event.text });
      if (!fresh) { duplicates += 1; continue; }
      try {
        if (event.kind === 'comment') await processComment(client, channel, event);
        else await processInbound(client, channel, event);
        processed += 1;
      } catch (error) {
        await client.query(
          `UPDATE public.social_events SET status='failed',error=$3 WHERE channel=$1 AND event_key=$2`,
          [channel, eventKey, clean(error.message, 500)],
        ).catch(() => {});
      }
    }
    return json(res, 200, { ok: true, processed, duplicates });
  } finally {
    await client.end().catch(() => {});
  }
}

// ---------- Admin ----------
function publicConversation(row) {
  const state = windowState(row.last_inbound_at);
  return {
    id: row.id, channel: row.channel, externalUserId: row.external_user_id,
    username: row.username, displayName: row.display_name, status: row.status,
    botPaused: row.bot_paused === true, leadId: row.lead_id,
    lastInboundAt: row.last_inbound_at, windowExpiresAt: state.expiresAt,
    windowOpen: state.open, humanTagOpen: state.humanTag,
    unreadCount: Number(row.unread_count || 0),
    lastMessageAt: row.last_message_at, lastMessagePreview: row.last_message_preview,
    source: row.source, intent: row.intent,
  };
}
function publicMessage(row) {
  return {
    id: row.id, direction: row.direction, senderType: row.sender_type,
    body: row.body, messageType: row.message_type, status: row.status,
    error: row.error, createdAt: row.created_at,
  };
}
function publicRule(row) {
  return {
    id: row.id, channel: row.channel, keyword: row.keyword,
    matchType: row.match_type, replyText: row.reply_text,
    active: row.active === true, priority: Number(row.priority || 100),
  };
}
function publicQuickReply(row) {
  return {
    id: row.id, channel: row.channel, title: row.title, body: row.body,
    active: row.active === true, sortOrder: Number(row.sort_order || 100),
  };
}

async function channelMetrics(client, channel) {
  const result = await client.query(
    `SELECT
       (SELECT COUNT(*)::int FROM public.social_conversations WHERE channel=$1) conversations,
       (SELECT COUNT(*)::int FROM public.social_conversations WHERE channel=$1 AND status IN ('bot','human','waiting')) open_conversations,
       (SELECT COUNT(*)::int FROM public.social_messages WHERE channel=$1 AND sender_type='bot' AND direction='out' AND status IN ('sent','simulated')) bot_replies,
       (SELECT COUNT(*)::int FROM public.social_conversations WHERE channel=$1 AND status IN ('human','waiting')) human_transfers,
       (SELECT COUNT(*)::int FROM public.social_conversations WHERE channel=$1 AND lead_id IS NOT NULL) leads,
       (SELECT COUNT(*)::int FROM public.social_messages WHERE channel=$1 AND raw->>'keywordReply'='true') keyword_replies,
       (SELECT COUNT(*)::int FROM public.social_messages WHERE channel=$1 AND created_at>=CURRENT_DATE) messages_today,
       (SELECT COUNT(*)::int FROM public.social_messages WHERE channel=$1 AND status='blocked_window') blocked_window`,
    [channel],
  );
  const row = result.rows[0];
  return {
    conversations: row.conversations, openConversations: row.open_conversations,
    botReplies: row.bot_replies, humanTransfers: row.human_transfers,
    leads: row.leads, keywordReplies: row.keyword_replies,
    messagesToday: row.messages_today, blockedWindow: row.blocked_window,
  };
}

async function overview(client, origin) {
  const configs = {};
  const metricsByChannel = {};
  for (const channel of SOCIAL_CHANNELS) {
    configs[channel] = publicConfig(await loadConfig(client, channel), origin);
    metricsByChannel[channel] = await channelMetrics(client, channel);
  }
  const metrics = Object.fromEntries(
    Object.keys(metricsByChannel.instagram).map((key) => [
      key, metricsByChannel.instagram[key] + metricsByChannel.messenger[key],
    ]),
  );
  const [conversations, rules, quickReplies, events] = await Promise.all([
    client.query(`SELECT * FROM public.social_conversations ORDER BY last_message_at DESC NULLS LAST, created_at DESC LIMIT 100`),
    client.query(`SELECT * FROM public.social_keyword_rules ORDER BY priority, created_at`),
    client.query(`SELECT * FROM public.social_quick_replies ORDER BY sort_order, created_at`),
    client.query(`SELECT * FROM public.social_events ORDER BY created_at DESC LIMIT 30`),
  ]);
  return {
    configs, metrics, metricsByChannel,
    conversations: conversations.rows.map(publicConversation),
    rules: rules.rows.map(publicRule),
    quickReplies: quickReplies.rows.map(publicQuickReply),
    events: events.rows.map((row) => ({
      id: row.id, channel: row.channel, eventType: row.event_type,
      status: row.status, error: row.error, createdAt: row.created_at,
    })),
  };
}

function validateChannel(value, { allowAll = false } = {}) {
  const channel = String(value || '').toLowerCase();
  if (SOCIAL_CHANNELS.includes(channel)) return channel;
  if (allowAll && channel === 'all') return 'all';
  fail('Canal inválido.');
}

async function adminRoute(req, url, client, session, readJson, origin) {
  const path = url.pathname;
  if (path === '/api/admin/instagram/overview' && req.method === 'GET') {
    return { body: await overview(client, origin) };
  }

  const configMatch = path.match(/^\/api\/admin\/instagram\/config\/(instagram|messenger)$/);
  if (configMatch && req.method === 'PUT') {
    const channel = configMatch[1];
    const body = await readJson(req);
    const current = await loadConfigRow(client, channel);
    const testRecipientIds = Array.isArray(body.testRecipientIds)
      ? body.testRecipientIds.map((item) => clean(item, 80)).filter(Boolean).slice(0, 20)
      : current.test_recipient_ids;
    const updated = await client.query(
      `UPDATE public.social_channel_config SET
         bot_enabled=$2, test_mode=$3, app_id=$4,
         app_secret_enc=CASE WHEN $5::text IS NULL THEN app_secret_enc ELSE $5 END,
         access_token_enc=CASE WHEN $6::text IS NULL THEN access_token_enc ELSE $6 END,
         verify_token_enc=CASE WHEN $7::text IS NULL THEN verify_token_enc ELSE $7 END,
         external_account_id=$8, username=$9, api_host=$10, graph_version=$11,
         token_expires_at=$12, welcome_message=$13, handoff_message=$14,
         fallback_message=$15, store_url=$16, whatsapp_url=$17,
         test_recipient_ids=$18, updated_by=$19, updated_at=NOW()
       WHERE channel=$1 RETURNING *`,
      [channel,
        body.botEnabled === undefined ? current.bot_enabled : body.botEnabled === true,
        body.testMode === undefined ? current.test_mode : body.testMode === true,
        clean(body.appId ?? current.app_id, 80),
        body.clearSecrets === true ? '' : (body.appSecret ? encryptSecret(clean(body.appSecret, 500)) : null),
        body.clearSecrets === true ? '' : (body.accessToken ? encryptSecret(clean(body.accessToken, 1000)) : null),
        body.clearSecrets === true ? '' : (body.verifyToken ? encryptSecret(clean(body.verifyToken, 200)) : null),
        clean(body.externalAccountId ?? current.external_account_id, 80),
        clean(body.username ?? current.username, 120),
        ['instagram', 'facebook'].includes(body.apiHost) ? body.apiHost : current.api_host,
        clean(body.graphVersion ?? current.graph_version, 20) || 'v21.0',
        body.tokenExpiresAt === undefined ? current.token_expires_at : (body.tokenExpiresAt || null),
        clean(body.welcomeMessage ?? current.welcome_message, 1000),
        clean(body.handoffMessage ?? current.handoff_message, 1000),
        clean(body.fallbackMessage ?? current.fallback_message, 1000),
        clean(body.storeUrl ?? current.store_url, 300),
        clean(body.whatsappUrl ?? current.whatsapp_url, 300),
        JSON.stringify(testRecipientIds), session.id],
    );
    await audit(client, session.id, 'social.config.updated', channel, {
      botEnabled: updated.rows[0].bot_enabled, testMode: updated.rows[0].test_mode,
      secretsChanged: Boolean(body.appSecret || body.accessToken || body.verifyToken),
    });
    return { body: { config: publicConfig(resolveConfig(updated.rows[0]), origin) } };
  }

  const conversationMatch = path.match(/^\/api\/admin\/instagram\/conversations\/([0-9a-f-]{36})(?:\/(reply|takeover|release|close))?$/i);
  if (conversationMatch) {
    const id = uuid(conversationMatch[1], 'Conversa');
    const found = await client.query('SELECT * FROM public.social_conversations WHERE id=$1', [id]);
    if (!found.rows[0]) fail('Conversa não encontrada.', 404, 'SOCIAL_CONVERSATION_NOT_FOUND');
    const conversation = found.rows[0];
    const action = conversationMatch[2];
    if (!action && req.method === 'GET') {
      await client.query('UPDATE public.social_conversations SET unread_count=0,updated_at=NOW() WHERE id=$1', [id]);
      const messages = await client.query(
        'SELECT * FROM public.social_messages WHERE conversation_id=$1 ORDER BY created_at LIMIT 300', [id],
      );
      return { body: { conversation: publicConversation({ ...conversation, unread_count: 0 }), messages: messages.rows.map(publicMessage) } };
    }
    if (action === 'reply' && req.method === 'POST') {
      const body = await readJson(req);
      const text = clean(body.text, 1000);
      if (!text) fail('Escreva a resposta.');
      const config = await loadConfig(client, conversation.channel);
      const sent = await sendSocialMessage(client, config, conversation, { text, senderType: 'human' });
      return { body: { message: sent.message ? publicMessage(sent.message) : null, simulated: sent.simulated, blocked: sent.blocked, status: sent.status, error: sent.error } };
    }
    if (action === 'takeover' && req.method === 'POST') {
      const updated = await client.query(
        `UPDATE public.social_conversations SET status='human',bot_paused=TRUE,unread_count=0,updated_at=NOW() WHERE id=$1 RETURNING *`, [id],
      );
      await audit(client, session.id, 'social.conversation.takeover', id, { channel: conversation.channel });
      return { body: { conversation: publicConversation(updated.rows[0]) } };
    }
    if (action === 'release' && req.method === 'POST') {
      const updated = await client.query(
        `UPDATE public.social_conversations SET status='bot',bot_paused=FALSE,updated_at=NOW() WHERE id=$1 RETURNING *`, [id],
      );
      await audit(client, session.id, 'social.conversation.release', id, { channel: conversation.channel });
      return { body: { conversation: publicConversation(updated.rows[0]) } };
    }
    if (action === 'close' && req.method === 'POST') {
      const updated = await client.query(
        `UPDATE public.social_conversations SET status='closed',bot_paused=TRUE,unread_count=0,updated_at=NOW() WHERE id=$1 RETURNING *`, [id],
      );
      return { body: { conversation: publicConversation(updated.rows[0]) } };
    }
  }

  if (path === '/api/admin/instagram/rules' && req.method === 'POST') {
    const body = await readJson(req);
    const keyword = clean(body.keyword, 80);
    const replyText = clean(body.replyText, 1000);
    if (!keyword || !replyText) fail('Informe a palavra-chave e a resposta.');
    const created = await client.query(
      `INSERT INTO public.social_keyword_rules(channel,keyword,match_type,reply_text,active,priority)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
      [validateChannel(body.channel || 'all', { allowAll: true }), keyword,
        ['contains', 'exact', 'starts'].includes(body.matchType) ? body.matchType : 'contains',
        replyText, body.active !== false, Math.min(999, Math.max(1, Number(body.priority) || 100))],
    );
    return { status: 201, body: { rule: publicRule(created.rows[0]) } };
  }
  const ruleMatch = path.match(/^\/api\/admin\/instagram\/rules\/([0-9a-f-]{36})$/i);
  if (ruleMatch && req.method === 'PUT') {
    const body = await readJson(req);
    const updated = await client.query(
      `UPDATE public.social_keyword_rules SET channel=$2,keyword=$3,match_type=$4,reply_text=$5,active=$6,priority=$7,updated_at=NOW()
        WHERE id=$1 RETURNING *`,
      [uuid(ruleMatch[1], 'Regra'), validateChannel(body.channel || 'all', { allowAll: true }),
        clean(body.keyword, 80), ['contains', 'exact', 'starts'].includes(body.matchType) ? body.matchType : 'contains',
        clean(body.replyText, 1000), body.active !== false,
        Math.min(999, Math.max(1, Number(body.priority) || 100))],
    );
    if (!updated.rows[0]) fail('Regra não encontrada.', 404);
    return { body: { rule: publicRule(updated.rows[0]) } };
  }
  if (ruleMatch && req.method === 'DELETE') {
    await client.query('DELETE FROM public.social_keyword_rules WHERE id=$1', [uuid(ruleMatch[1], 'Regra')]);
    return { body: { ok: true } };
  }

  if (path === '/api/admin/instagram/quick-replies' && req.method === 'POST') {
    const body = await readJson(req);
    const title = clean(body.title, 80);
    const text = clean(body.body, 1000);
    if (!title || !text) fail('Informe o título e o texto da resposta rápida.');
    const created = await client.query(
      `INSERT INTO public.social_quick_replies(channel,title,body,active,sort_order)
       VALUES($1,$2,$3,$4,$5) RETURNING *`,
      [validateChannel(body.channel || 'all', { allowAll: true }), title, text,
        body.active !== false, Math.min(999, Math.max(1, Number(body.sortOrder) || 100))],
    );
    return { status: 201, body: { quickReply: publicQuickReply(created.rows[0]) } };
  }
  const quickMatch = path.match(/^\/api\/admin\/instagram\/quick-replies\/([0-9a-f-]{36})$/i);
  if (quickMatch && req.method === 'PUT') {
    const body = await readJson(req);
    const updated = await client.query(
      `UPDATE public.social_quick_replies SET channel=$2,title=$3,body=$4,active=$5,sort_order=$6,updated_at=NOW()
        WHERE id=$1 RETURNING *`,
      [uuid(quickMatch[1], 'Resposta rápida'), validateChannel(body.channel || 'all', { allowAll: true }),
        clean(body.title, 80), clean(body.body, 1000), body.active !== false,
        Math.min(999, Math.max(1, Number(body.sortOrder) || 100))],
    );
    if (!updated.rows[0]) fail('Resposta rápida não encontrada.', 404);
    return { body: { quickReply: publicQuickReply(updated.rows[0]) } };
  }
  if (quickMatch && req.method === 'DELETE') {
    await client.query('DELETE FROM public.social_quick_replies WHERE id=$1', [uuid(quickMatch[1], 'Resposta rápida')]);
    return { body: { ok: true } };
  }

  if (path === '/api/admin/instagram/simulate' && req.method === 'POST') {
    const body = await readJson(req);
    const channel = validateChannel(body.channel || 'instagram');
    const kind = ['direct', 'comment', 'postback'].includes(body.kind) ? body.kind : 'direct';
    const username = clean(body.username || 'cliente.teste', 120).replace(/^@/, '');
    const text = clean(body.text, 2000);
    if (!text && kind !== 'postback') fail('Escreva a mensagem de teste.');
    const externalUserId = `test:${channel}:${normalizeText(username).replace(/[^a-z0-9]+/g, '-') || 'cliente'}`;
    const stamp = Date.now();
    let result;
    if (kind === 'comment') {
      result = await processComment(client, channel, {
        kind: 'comment', externalUserId, username, text,
        commentId: `test-comment-${stamp}`, externalMessageId: `comment:test-${stamp}`,
        timestamp: new Date(), simulated: true,
      });
      return { body: { conversationId: result.conversation.id, reply: result.reply || null, matched: result.matched, simulated: true } };
    }
    result = await processInbound(client, channel, {
      kind: kind === 'postback' ? 'postback' : 'message',
      externalUserId, username, displayName: username, text,
      payload: kind === 'postback' ? clean(body.payload, 80) : null,
      externalMessageId: `test:${channel}:${stamp}`,
      timestamp: new Date(), source: 'test', simulated: true,
    });
    return { body: { conversationId: result.conversation.id, reply: result.reply || null, simulated: true } };
  }

  if (path === '/api/admin/instagram/test-send' && req.method === 'POST') {
    const body = await readJson(req);
    const channel = validateChannel(body.channel || 'instagram');
    const recipientId = clean(body.recipientId, 80);
    const text = clean(body.text || 'Mensagem de teste da Nextia.', 1000);
    if (!recipientId) fail('Informe o destinatário de teste.');
    const config = await loadConfig(client, channel);
    if (!config.testMode && !config.testRecipientIds.includes(recipientId)) {
      fail('Envio real de teste só para destinatário fixado na configuração.', 403, 'SOCIAL_TEST_RECIPIENT_NOT_PINNED');
    }
    const conversation = await upsertConversation(client, channel, recipientId, { source: 'test' });
    const withWindow = await client.query(
      `UPDATE public.social_conversations SET last_inbound_at=NOW(),window_expires_at=NOW()+INTERVAL '24 hours',updated_at=NOW() WHERE id=$1 RETURNING *`,
      [conversation.id],
    );
    const sent = await sendSocialMessage(client, config, withWindow.rows[0], { text, senderType: 'human' });
    await audit(client, session.id, 'social.test_send', channel, { simulated: sent.simulated, status: sent.status });
    return { body: { simulated: sent.simulated, blocked: sent.blocked, status: sent.status, error: sent.error } };
  }

  fail('Rota do módulo Instagram/Messenger não encontrada.', 404, 'SOCIAL_ROUTE_NOT_FOUND');
}

export async function handleInstagramApi(req, res, url, deps) {
  const { dbClient, getSessionProfile, json, readJson } = deps;
  if (url.pathname === '/api/instagram/webhook') return handleWebhook(req, res, url, 'instagram', deps);
  if (url.pathname === '/api/messenger/webhook') return handleWebhook(req, res, url, 'messenger', deps);
  const client = dbClient();
  await client.connect();
  try {
    await ensureSocialSchema(client);
    const session = await getSessionProfile(req, client);
    if (!session) return json(res, 401, { error: 'Não autenticado.' });
    if (session.role !== 'admin') return json(res, 403, { error: 'Acesso exclusivo para administradores.' });
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const origin = `${proto}://${req.headers.host || 'teste.nextia.dev.br'}`;
    const response = await adminRoute(req, url, client, session, readJson, origin);
    return json(res, response.status || 200, response.body);
  } catch (error) {
    if (error instanceof AutomationError) return json(res, error.status || 400, { error: error.message, code: error.code });
    const incidentId = randomUUID();
    console.error('[SOCIAL_ADMIN_API]', { incidentId, code: error?.code, message: String(error?.message || error).slice(0, 1000) });
    return json(res, 500, { error: 'Não foi possível processar o módulo Instagram/Messenger.', incidentId });
  } finally {
    await client.end().catch(() => {});
  }
}
