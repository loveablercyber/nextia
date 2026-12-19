import fs from 'node:fs';
import crypto from 'node:crypto';
import { mercadoPagoConfig, verifyMpSignature } from './mp-payments.js';

const src = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');

function extract(startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  if (start < 0) throw new Error(`marker not found: ${startMarker}`);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error(`end marker not found: ${endMarker}`);
  return src.slice(start, end);
}

const helpers = extract('const MIN_PASSWORD_LENGTH = 10;', 'async function getUserById(');
const webhookFn = extract('function verifyMercadoPagoSignature(', 'const WORKFLOW_MILESTONES');
const secureEqualFn = extract('function secureTextEqual(', 'function escapeHtml(');
const headersFn = extract('const CONTENT_SECURITY_POLICY', 'function json(');

const scope = { crypto, process: { env: {} }, Buffer, console };
const factory = new Function('crypto', 'process', 'Buffer', 'createHmac', 'timingSafeEqual', 'createHash', 'randomBytes', 'mercadoPagoConfig', 'verifyMpSignature', `
  ${helpers.replace('async function ensureAuthSecuritySchema', 'async function ensureAuthSecuritySchemaUnused')}
  ${secureEqualFn}
  ${webhookFn}
  ${headersFn}
  return { hashTokenValue, base32Encode, base32Decode, totpCode, verifyTotp, generateRecoveryCodes, verifyMercadoPagoSignature, securityHeaders, MIN_PASSWORD_LENGTH, MIN_PASSWORD_ERROR };
`);
const testEnv = { MERCADO_PAGO_WEBHOOK_SECRET: 'segredo-webhook-teste', NODE_ENV: 'production' };
const fns = factory(crypto, { env: testEnv }, Buffer, crypto.createHmac, crypto.timingSafeEqual, crypto.createHash, crypto.randomBytes,
  () => mercadoPagoConfig(testEnv), verifyMpSignature);

let failures = 0;
function check(name, condition) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}`);
  if (!condition) failures += 1;
}

// 1) Hash de token determinístico, 64 hex, diferente do token
const h1 = fns.hashTokenValue('token-secreto-123');
const h2 = fns.hashTokenValue('token-secreto-123');
check('hash SHA-256 determinístico', h1 === h2 && /^[0-9a-f]{64}$/.test(h1) && h1 !== 'token-secreto-123');
check('token antigo (texto puro) não casa com o hash', fns.hashTokenValue('token-secreto-123') !== 'token-secreto-123');

// 2) Base32 roundtrip
const raw = crypto.randomBytes(20);
check('base32 encode/decode roundtrip', Buffer.compare(fns.base32Decode(fns.base32Encode(raw)), raw) === 0);

// 3) TOTP contra vetor RFC 4226 (segredo "12345678901234567890", contador 0 => 755224)
const rfcSecret = fns.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
check('base32 do segredo RFC', rfcSecret === 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
check('TOTP contador 0 = 755224 (RFC 4226)', fns.totpCode(rfcSecret, 0) === '755224');
check('TOTP contador 1 = 287082 (RFC 4226)', fns.totpCode(rfcSecret, 1) === '287082');
check('verifyTotp aceita código da janela atual', fns.verifyTotp(rfcSecret, fns.totpCode(rfcSecret, Math.floor(Date.now() / 30000))) === true);
check('verifyTotp rejeita código errado', fns.verifyTotp(rfcSecret, '000000') === false || fns.totpCode(rfcSecret, Math.floor(Date.now() / 30000)) === '000000');

// 4) Códigos de recuperação: 10 únicos, formato XXXXX-XXXXX
const codes = fns.generateRecoveryCodes();
check('10 códigos de recuperação únicos', codes.length === 10 && new Set(codes).size === 10 && codes.every((c) => /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(c)));

// 5) Senha mínima
check('MIN_PASSWORD_LENGTH = 10', fns.MIN_PASSWORD_LENGTH === 10);
check('mensagem pt-BR cita 10 caracteres', /10 caracteres/.test(fns.MIN_PASSWORD_ERROR));

// 6) Assinatura Mercado Pago (manifest id;request-id;ts)
const secret = 'segredo-webhook-teste';
const ts = '1735000000';
const requestId = 'req-abc-123';
const dataId = '123456789';
const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
const v1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
const req = { headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId } };
check('webhook com assinatura válida aceito', fns.verifyMercadoPagoSignature(req, dataId) === true);
const reqBad = { headers: { 'x-signature': `ts=${ts},v1=${'0'.repeat(64)}`, 'x-request-id': requestId } };
check('webhook com assinatura inválida recusado', fns.verifyMercadoPagoSignature(reqBad, dataId) === false);
const reqNone = { headers: {} };
check('webhook sem assinatura recusado', fns.verifyMercadoPagoSignature(reqNone, dataId) === false);

// 7) Headers de segurança / CSP
const headers = fns.securityHeaders();
const csp = headers['Content-Security-Policy'] || '';
check('CSP presente com default-src self', csp.includes("default-src 'self'"));
check('CSP frame-ancestors restrito', csp.includes("frame-ancestors 'self'"));
check('CSP object-src none', csp.includes("object-src 'none'"));
check('X-Content-Type-Options nosniff', headers['X-Content-Type-Options'] === 'nosniff');
check('Referrer-Policy presente', Boolean(headers['Referrer-Policy']));
check('X-Frame-Options DENY', headers['X-Frame-Options'] === 'DENY');

console.log(failures === 0 ? '\nTODOS OS TESTES PASSARAM' : `\n${failures} TESTE(S) FALHARAM`);
process.exit(failures === 0 ? 0 : 1);
