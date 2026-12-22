// Bot oficial Instagram + Messenger: Postgres real (PGlite), cadeia completa
// de migrations, webhook/assinatura/idempotência/janela 24h/palavra-chave/
// pausa humana/lead/preço do catálogo/segredo não exposto nos dois canais.
// Nenhum envio real: modo teste simulado e fetch proibido.
import { PGlite } from '@electric-sql/pglite';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

delete process.env.NEXTIA_AI_GROQ_KEY;
delete process.env.META_IG_APP_SECRET;
delete process.env.META_PAGE_ACCESS_TOKEN;

const ROOT = '/home/hatch/workspace/nextia-src';
const db = new PGlite();
let passed = 0;
function check(name, cond, extra = '') {
  if (!cond) throw new Error(`FALHOU: ${name} ${extra}`);
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}
async function run(name, sql) {
  sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/gi, '');
  await db.exec(sql);
}
const q = async (sql, params) => (await db.query(sql, params)).rows;

await run('local-auth.sql', readFileSync(join(ROOT, 'database/local-auth.sql'), 'utf8'));
await run('bootstrap base', `
  CREATE TABLE IF NOT EXISTS public.projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL, template TEXT, segment TEXT NOT NULL DEFAULT 'Geral',
    status TEXT NOT NULL DEFAULT 'aguardando-briefing', plan TEXT NOT NULL DEFAULT 'Pro',
    site_url TEXT, preview_url TEXT, domain TEXT,
    monthly_fee NUMERIC NOT NULL DEFAULT 0, activation_fee NUMERIC NOT NULL DEFAULT 0,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), estimated_delivery TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ, progress_percent INTEGER NOT NULL DEFAULT 0,
    requests_remaining INTEGER NOT NULL DEFAULT 5, requests_total INTEGER NOT NULL DEFAULT 5,
    briefing JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS public.commercial_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT,
    amount_cents INTEGER NOT NULL DEFAULT 0, billing_cycle TEXT NOT NULL DEFAULT 'one_time',
    service_slug TEXT, active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`);
await run('commercial-catalog.sql', readFileSync(join(ROOT, 'database/commercial-catalog.sql'), 'utf8'));
await run('bootstrap-runtime.sql', readFileSync(join(ROOT, 'database/bootstrap-runtime.sql'), 'utf8'));
await run('local-support.sql', readFileSync(join(ROOT, 'database/local-support.sql'), 'utf8'));

const files = readdirSync(join(ROOT, 'database/migrations')).filter((f) => f.endsWith('.sql')).sort();
check('0068 na cadeia', files.includes('0068_instagram_bot_oficial.sql'));
check('0069 na cadeia', files.includes('0069_messenger_bot_oficial.sql'));
for (const f of files) await run(f, readFileSync(join(ROOT, 'database/migrations', f), 'utf8'));
// Idempotência das migrations do módulo (reaplicadas a cada boot).
await run('0068 2x', readFileSync(join(ROOT, 'database/migrations/0068_instagram_bot_oficial.sql'), 'utf8'));
await run('0069 2x', readFileSync(join(ROOT, 'database/migrations/0069_messenger_bot_oficial.sql'), 'utf8'));
check('cadeia completa + reaplicação do módulo OK', true);

const api = await import('./instagram-api.js');
const client = { query: (sql, params) => db.query(sql, params) };
const noFetch = async () => { throw new Error('fetch real proibido no teste'); };

let rows = await q('SELECT channel, test_mode, bot_enabled FROM public.social_channel_config ORDER BY channel');
check('dois canais configurados em modo teste', rows.length === 2 && rows.every((r) => r.test_mode === true), JSON.stringify(rows));
rows = await q("SELECT keyword, channel FROM public.social_keyword_rules WHERE keyword IN ('SITE','AGENDAMENTO') ORDER BY keyword");
check('regras SITE (os dois) e AGENDAMENTO (messenger)', rows.length === 2, JSON.stringify(rows));

// Assinatura do webhook.
const secret = 'segredo-de-teste';
const raw = Buffer.from(JSON.stringify({ object: 'instagram', entry: [] }));
const signature = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
check('assinatura válida aceita', api.verifyMetaSignature(raw, signature, secret) === true);
check('assinatura inválida recusada', api.verifyMetaSignature(raw, 'sha256=0000', secret) === false);
check('sem segredo recusa', api.verifyMetaSignature(raw, signature, '') === false);

// Segredos criptografados e nunca expostos.
const encrypted = api.encryptSecret('token-super-secreto');
check('segredo não fica em texto puro', !encrypted.includes('token-super-secreto'));
check('segredo descriptografa no servidor', api.decryptSecret(encrypted) === 'token-super-secreto');
const publicCfg = api.publicConfig({
  channel: 'instagram', botEnabled: true, testMode: true, connected: true,
  appId: '123', appSecret: 'x', accessToken: 'y', verifyToken: 'z',
  externalAccountId: '999', username: 'nextia', apiHost: 'instagram',
  graphVersion: 'v21.0', tokenExpiresAt: null, welcomeMessage: '', handoffMessage: '',
  fallbackMessage: '', storeUrl: '', whatsappUrl: '', testRecipientIds: [],
  lastWebhookAt: null, lastError: null,
}, 'https://teste.nextia.dev.br');
check('config pública sem segredos', !JSON.stringify(publicCfg).includes('"x"')
  && publicCfg.hasAccessToken === true && publicCfg.webhookUrl.endsWith('/api/instagram/webhook'));

// Parse dos webhooks dos dois canais.
const igEvents = api.parseWebhookEvents('instagram', {
  entry: [{
    messaging: [{ sender: { id: 'ig-1' }, timestamp: Date.now(), message: { mid: 'm1', text: 'oi' } }],
    changes: [{ field: 'comments', value: { id: 'c1', text: 'SITE', from: { id: 'ig-2', username: 'maria' } } }],
  }],
});
check('webhook Instagram: mensagem + comentário', igEvents.length === 2 && igEvents[1].kind === 'comment');
const msEvents = api.parseWebhookEvents('messenger', {
  entry: [{
    messaging: [
      { sender: { id: 'ps-1' }, timestamp: Date.now(), message: { mid: 'm2', text: 'preço?' } },
      { sender: { id: 'ps-1' }, timestamp: Date.now(), postback: { payload: 'NEXTIA_TESTAR', title: 'Testar grátis' } },
    ],
    changes: [{ field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'c2', message: 'SITE', from: { id: 'ps-2', name: 'João' } } }],
  }],
});
check('webhook Messenger: mensagem + botão + comentário', msEvents.length === 3 && msEvents[1].kind === 'postback');

// Janela de 24h / tag humana 7 dias.
const now = Date.now();
check('janela aberta em 1h', api.windowState(new Date(now - 3600e3), now).open === true);
const after25h = api.windowState(new Date(now - 25 * 3600e3), now);
check('25h: bot fora, humano com tag', after25h.open === false && after25h.humanTag === true);
check('8 dias: nem tag', api.windowState(new Date(now - 8 * 24 * 3600e3), now).humanTag === false);

// Direct Instagram com preço do catálogo real (resposta simulada).
const priceAnswer = await api.processInbound(client, 'instagram', {
  kind: 'message', externalUserId: 'ig-preco', username: 'salao.teste',
  text: 'Quanto custa um site para salão? Quais planos e preços?',
  externalMessageId: 'ig-mid-preco', timestamp: new Date(), source: 'test', simulated: true,
}, { fetchImpl: noFetch });
check('Nia responde no Direct (simulado)', priceAnswer.replied === true && priceAnswer.sent.status === 'simulated', JSON.stringify(priceAnswer.sent));
check('resposta cita preço R$ do catálogo', /R\$\s?[\d.]+,\d{2}/.test(priceAnswer.reply), priceAnswer.reply);
rows = await q("SELECT monthly_amount_cents FROM public.commercial_plans WHERE active=TRUE");
const catalogPrices = new Set(rows.map((r) => `R$${(r.monthly_amount_cents / 100).toFixed(2).replace('.', ',')}`));
const ownRows = await q('SELECT price_cents, monthly_cents, one_time_price_cents FROM public.own_services WHERE active=TRUE');
for (const r of ownRows) {
  for (const cents of [r.price_cents, r.monthly_cents, r.one_time_price_cents]) {
    if (Number(cents) > 0) catalogPrices.add(`R$${(Number(cents) / 100).toFixed(2).replace('.', ',')}`);
  }
}
const replyPrices = [...priceAnswer.reply.matchAll(/R\$\s?[\d.]+,\d{2}/g)].map((m) => m[0].replace(/\s/g, ''));
check('todo preço da resposta existe no catálogo', replyPrices.length > 0
  && replyPrices.every((price) => catalogPrices.has(price)
    || [...catalogPrices].some((known) => price.startsWith(known))), `${replyPrices} vs ${[...catalogPrices].slice(0, 8)}`);
check('guarda de preço barra valor inventado',
  api.replyPricesAreFromCatalog('Só R$ 999,99 hoje!', { plans: [{ monthly: 'R$ 59,00' }] }) === false);

// Idempotência: mesmo mid não duplica nem responde de novo.
const duplicate = await api.processInbound(client, 'instagram', {
  kind: 'message', externalUserId: 'ig-preco', username: 'salao.teste',
  text: 'Quanto custa um site para salão? Quais planos e preços?',
  externalMessageId: 'ig-mid-preco', timestamp: new Date(), source: 'test', simulated: true,
}, { fetchImpl: noFetch });
rows = await q("SELECT COUNT(*)::int total FROM public.social_messages WHERE external_message_id='ig-mid-preco'");
check('idempotência do Direct', duplicate.duplicate === true && rows[0].total === 1);

// Comentário com palavra-chave nos dois canais -> resposta privada simulada.
for (const channel of ['instagram', 'messenger']) {
  const comment = await api.processComment(client, channel, {
    kind: 'comment', externalUserId: `${channel}-autor`, username: 'autor.teste',
    text: 'quero SITE por favor', commentId: `${channel}-comment-1`,
    externalMessageId: `comment:${channel}-comment-1`, timestamp: new Date(), simulated: true,
  }, { fetchImpl: noFetch });
  check(`palavra-chave SITE no ${channel} responde privado (simulado)`,
    comment.matched === true && comment.sent.status === 'simulated', JSON.stringify(comment.sent));
}
// Comentário velho (>7 dias) é bloqueado e registrado.
const oldComment = await api.processComment(client, 'messenger', {
  kind: 'comment', externalUserId: 'messenger-velho', username: 'velho',
  text: 'SITE', commentId: 'comment-velho', externalMessageId: 'comment:velho',
  timestamp: new Date(now - 8 * 24 * 3600e3), simulated: true,
}, { fetchImpl: noFetch });
check('comentário >7 dias bloqueado', oldComment.sent.status === 'blocked_window');

// Fora da janela: bot bloqueado; humano com tag simulado; >7d bloqueado.
rows = await q("SELECT * FROM public.social_conversations WHERE channel='instagram' AND external_user_id='ig-preco'");
const conversation = rows[0];
const configRow = (await q("SELECT * FROM public.social_channel_config WHERE channel='instagram'"))[0];
const config = api.resolveConfig(configRow);
const stale = { ...conversation, last_inbound_at: new Date(now - 25 * 3600e3) };
const botBlocked = await api.sendSocialMessage(client, config, stale, { text: 'oi', senderType: 'bot', fetchImpl: noFetch, now });
check('bot fora da janela não envia e registra', botBlocked.status === 'blocked_window' && botBlocked.blocked === true);
const humanTag = await api.sendSocialMessage(client, config, stale, { text: 'oi, sou da equipe', senderType: 'human', fetchImpl: noFetch, now });
check('humano em 25h usa tag (simulado em teste)', humanTag.status === 'simulated');
const tooOld = { ...conversation, last_inbound_at: new Date(now - 8 * 24 * 3600e3) };
const humanBlocked = await api.sendSocialMessage(client, config, tooOld, { text: 'oi', senderType: 'human', fetchImpl: noFetch, now });
check('humano após 7 dias bloqueado', humanBlocked.status === 'blocked_window');

// Pausa humana: bot não responde; transferência por palavra do cliente.
await q("UPDATE public.social_conversations SET status='human',bot_paused=TRUE WHERE id=$1", [conversation.id]);
const paused = await api.processInbound(client, 'instagram', {
  kind: 'message', externalUserId: 'ig-preco', text: 'e aí?',
  externalMessageId: 'ig-mid-pausa', timestamp: new Date(), source: 'test', simulated: true,
}, { fetchImpl: noFetch });
check('pausa humana segura o bot', paused.replied === false);
const handoff = await api.processInbound(client, 'messenger', {
  kind: 'message', externalUserId: 'ps-humano', username: 'Cliente',
  text: 'quero falar com um atendente', externalMessageId: 'ps-mid-humano',
  timestamp: new Date(), source: 'test', simulated: true,
}, { fetchImpl: noFetch });
rows = await q("SELECT status,bot_paused FROM public.social_conversations WHERE channel='messenger' AND external_user_id='ps-humano'");
check('pedido de humano transfere e pausa', handoff.replied === true && rows[0].status === 'waiting' && rows[0].bot_paused === true);

// Botões do Messenger ligados a fluxo real.
const postback = await api.processInbound(client, 'messenger', {
  kind: 'postback', externalUserId: 'ps-botao', username: 'Botão',
  text: 'Testar grátis', payload: 'NEXTIA_TESTAR',
  externalMessageId: 'ps-mid-botao', timestamp: new Date(), source: 'test', simulated: true,
}, { fetchImpl: noFetch });
check('botão Testar grátis leva ao teste real da loja', postback.reply.includes('/testar'), postback.reply);
check('botões rápidos do Messenger montados', api.messengerQuickReplies(config).length >= 3);

// Lead no CRM quando o cliente informa contato.
const leadAnswer = await api.processInbound(client, 'instagram', {
  kind: 'message', externalUserId: 'ig-lead', username: 'loja.teste',
  text: 'Quero um site, meu WhatsApp é (14) 99999-0000',
  externalMessageId: 'ig-mid-lead', timestamp: new Date(), source: 'test', simulated: true,
}, { fetchImpl: noFetch });
rows = await q("SELECT lead_id FROM public.social_conversations WHERE channel='instagram' AND external_user_id='ig-lead'");
check('contato informado vira lead no CRM', Boolean(rows[0].lead_id), JSON.stringify(leadAnswer.reply));
rows = await q('SELECT source, phone FROM public.crm_leads WHERE id=$1', [rows[0].lead_id]);
check('lead com origem instagram e telefone', rows[0].source === 'instagram' && rows[0].phone.includes('999990000'));

// Admin API: overview sem segredo, config grava criptografado, simulação.
const adminProfile = (await q("SELECT id FROM public.profiles WHERE role='admin' ORDER BY created_at LIMIT 1"))[0]
  || (await q("INSERT INTO public.profiles(email,name,role) VALUES('admin-teste@nextia.dev.br','Admin Teste','admin') RETURNING id"))[0];
async function callAdmin(method, path, body) {
  let status = 0; let payload = '';
  const req = { method, url: path, headers: { host: 'teste.nextia.dev.br' } };
  const res = {
    setHeader() {},
    writeHead(code) { status = code; },
    end(chunk) { payload = chunk || ''; },
  };
  await api.handleInstagramApi(req, res, new URL(path, 'https://teste.nextia.dev.br'), {
    dbClient: () => ({
      connect: async () => {}, end: async () => {},
      // pg (produção) aceita multi-statement sem parâmetros; PGlite precisa de exec.
      query: async (sql, params) => {
        if (!params && !/^\s*(SELECT|WITH)/i.test(sql)) { await db.exec(sql); return { rows: [] }; }
        return db.query(sql, params);
      },
    }),
    getSessionProfile: async () => ({ id: adminProfile.id, role: 'admin' }),
    json: (response, code, data) => { status = code; payload = JSON.stringify(data); },
    readJson: async () => body || {},
  });
  return { status, data: JSON.parse(payload || '{}') };
}
const overview = await callAdmin('GET', '/api/admin/instagram/overview');
check('overview Admin com os dois canais e métricas',
  overview.status === 200 && overview.data.configs.instagram && overview.data.configs.messenger
  && overview.data.metrics.conversations >= 5, JSON.stringify(overview.data.metrics));
const saved = await callAdmin('PUT', '/api/admin/instagram/config/messenger', {
  appId: 'app-123', appSecret: 'segredo-messenger', accessToken: 'token-pagina',
  verifyToken: 'verifica', externalAccountId: 'page-1', username: 'Nextia',
  testMode: true, botEnabled: true, testRecipientIds: ['ps-teste'],
});
check('config salva sem devolver segredo', saved.status === 200
  && !JSON.stringify(saved.data).includes('segredo-messenger')
  && !JSON.stringify(saved.data).includes('token-pagina')
  && saved.data.config.hasAccessToken === true);
rows = await q("SELECT app_secret_enc, access_token_enc FROM public.social_channel_config WHERE channel='messenger'");
check('segredo gravado criptografado no banco',
  !rows[0].app_secret_enc.includes('segredo-messenger') && api.decryptSecret(rows[0].access_token_enc) === 'token-pagina');
const cleared = await callAdmin('PUT', '/api/admin/instagram/config/messenger', {
  clearSecrets: true, appId: '', externalAccountId: '', username: '', testMode: true,
});
check('apagar segredos desconecta o canal', cleared.status === 200
  && cleared.data.config.hasAccessToken === false && cleared.data.config.connected === false);
const simulated = await callAdmin('POST', '/api/admin/instagram/simulate', {
  channel: 'messenger', kind: 'postback', username: 'cliente.teste', payload: 'NEXTIA_PLANOS', text: 'Ver planos',
});
check('simulação Admin Messenger responde', simulated.status === 200 && simulated.data.simulated === true && Boolean(simulated.data.reply));
const testSend = await callAdmin('POST', '/api/admin/instagram/test-send', {
  channel: 'messenger', recipientId: 'ps-teste', text: 'teste',
});
check('envio de teste simulado em modo teste', testSend.data.simulated === true && testSend.data.status === 'simulated');

console.log(`\nInstagram+Messenger PG: ${passed} checks OK`);
