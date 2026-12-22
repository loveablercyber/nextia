// Testes Frente A (vitrine/compra + premium): helpers puros extraídos de
// server.js + contrato das rotas/migração 0062 + Postgres real (PGlite)
// aplicando a 0062 duas vezes. Sem rede, sem dinheiro real.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const serverSrc = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');
const migration0062 = fs.readFileSync(
  new URL('./database/migrations/0062_vitrine_premium_correcoes.sql', import.meta.url), 'utf8',
);

function extract(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  if (start < 0) throw new Error(`marker not found: ${startMarker}`);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error(`end marker not found: ${endMarker}`);
  return src.slice(start, end);
}

const helpersBlock = extract(
  serverSrc,
  '// === LOJA (parceiros) — helpers puros (testados em test-loja.mjs) ===',
  '// === fim dos helpers puros da loja ===',
);
const v2Block = extract(serverSrc, '// === helpers puros da loja v2 ===', '// === fim dos helpers puros da loja v2 ===');
// computePremiumQuote (v2) usa validatePremiumPurchaseMode do próprio bloco v2.
const helpers = new Function(`
  ${helpersBlock}
  ${v2Block}
  return {
    validateLicenseTransition, validateSupplierRating, validateModelChange,
    validatePremiumPurchaseMode, computePremiumQuote, serializeSupplierOrder,
    PREMIUM_LICENSE_STATUSES,
  };
`)();
const {
  validateLicenseTransition, validateSupplierRating, validateModelChange,
  validatePremiumPurchaseMode, computePremiumQuote, serializeSupplierOrder,
} = helpers;

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); };
const premium = {
  source: 'templatemonster', costUsdCents: 5900, usdBrlRate: 6.05,
  marginPercent: 60, minMarginPercent: 25, mpFeePercent: 4.99,
  taxReservePercent: 0, saleRounding: '90', installFeeCents: 19900, installFeePercent: 0,
};

// G1: causa raiz do 500 (pg 42P08) corrigida com cast no parâmetro $20.
check('G1 UPDATE de produto com cast $20::text (sem 42P08)', () => {
  assert.ok(serverSrc.includes('fx_updated_at = CASE WHEN $20::text IS NOT NULL'));
  assert.ok(!serverSrc.includes('CASE WHEN $20 IS NOT NULL'));
});

// G2: máquina de estados da licença.
check('G2 licença bloqueada sem pagamento confirmado', () => {
  for (const to of ['conta_criada', 'comprada', 'entregue']) {
    assert.match(
      validateLicenseTransition({ from: 'pendente', to, paymentStatus: 'aguardando', productSource: 'templatemonster', orderStatus: 'aguardando_pagamento' }),
      /pagamento confirmado/,
    );
  }
});
check('G2 licença só em pedido premium', () => {
  assert.match(
    validateLicenseTransition({ from: null, to: 'conta_criada', paymentStatus: 'pago', productSource: null, orderStatus: 'entregue' }),
    /não é de modelo premium/,
  );
});
check('G2 sem pular nem voltar etapa; sequencial e idempotente passam', () => {
  const base = { paymentStatus: 'pago', productSource: 'templatemonster', orderStatus: 'recebido' };
  assert.match(validateLicenseTransition({ ...base, from: 'pendente', to: 'comprada' }), /inválida/);
  assert.match(validateLicenseTransition({ ...base, from: 'pendente', to: 'entregue' }), /inválida/);
  assert.match(validateLicenseTransition({ ...base, from: 'entregue', to: 'pendente' }), /inválida/);
  assert.match(validateLicenseTransition({ ...base, from: 'comprada', to: 'conta_criada' }), /inválida/);
  assert.equal(validateLicenseTransition({ ...base, from: 'pendente', to: 'conta_criada' }), null);
  assert.equal(validateLicenseTransition({ ...base, from: 'conta_criada', to: 'comprada' }), null);
  assert.equal(validateLicenseTransition({ ...base, from: 'comprada', to: 'entregue' }), null);
  assert.equal(validateLicenseTransition({ ...base, from: 'comprada', to: 'comprada' }), null);
  assert.match(validateLicenseTransition({ ...base, from: 'pendente', to: 'conta_criada', orderStatus: 'cancelado' }), /cancelado/);
});
check('G2/M3 licença entregue conclui o pedido e registra histórico', () => {
  assert.ok(serverSrc.includes("status = CASE WHEN $2 = 'entregue' THEN 'entregue' ELSE status END"));
  assert.ok(serverSrc.includes('license_history = $10::jsonb'));
  assert.ok(serverSrc.includes("by: 'licenca_entregue'"));
});

// M4: modo premium inválido.
check('M4 modo premium inválido é erro, nunca vira com-instalação', () => {
  assert.match(validatePremiumPurchaseMode('gratis'), /inválida/);
  assert.equal(validatePremiumPurchaseMode('so-modelo'), null);
  assert.equal(validatePremiumPurchaseMode('com-instalacao'), null);
  assert.equal(validatePremiumPurchaseMode(undefined), null);
  const bad = computePremiumQuote(premium, 'gratis');
  assert.equal(bad.ok, false);
  assert.equal(bad.saleCents, 0);
  assert.equal(computePremiumQuote(premium, 'so-modelo').purchaseMode, 'so-modelo');
  assert.equal(computePremiumQuote(premium, 'com-instalacao').purchaseMode, 'com-instalacao');
  assert.ok(
    computePremiumQuote(premium, 'com-instalacao').saleCents
    > computePremiumQuote(premium, 'so-modelo').saleCents,
  );
});

// G4: avaliação.
check('G4 avaliação só entregue, 1×, 1–5 estrelas', () => {
  assert.match(validateSupplierRating({ status: 'recebido', rating: 5 }), /entregue/);
  assert.match(validateSupplierRating({ status: 'entregue', rating: 5, alreadyRated: true }), /já foi avaliado/);
  assert.match(validateSupplierRating({ status: 'entregue', rating: 0 }), /1 a 5/);
  assert.match(validateSupplierRating({ status: 'entregue', rating: 6 }), /1 a 5/);
  assert.equal(validateSupplierRating({ status: 'entregue', rating: 5 }), null);
});

// M1: troca de modelo.
check('M1 troca só premium e antes da compra da licença', () => {
  assert.match(validateModelChange({ productSource: null, licenseStatus: null, orderStatus: 'recebido' }), /premium/);
  assert.match(validateModelChange({ productSource: 'templatemonster', licenseStatus: 'comprada', orderStatus: 'recebido' }), /já foi comprada/);
  assert.equal(validateModelChange({ productSource: 'templatemonster', licenseStatus: 'pendente', orderStatus: 'recebido' }), null);
  assert.equal(validateModelChange({ productSource: 'templatemonster', licenseStatus: 'conta_criada', orderStatus: 'aguardando_pagamento' }), null);
});

// Serialização expõe os novos campos ao cliente/Admin.
check('serializeSupplierOrder expõe rating/refund/checkout/modelChange', () => {
  const order = serializeSupplierOrder({
    id: 'x', public_code: 'LOJA-0001', product_name_snapshot: 'Modelo', quantity: 1,
    sale_price_cents: 1000, status: 'entregue', payment_status: 'pago',
    license_status: 'entregue', product_source: 'templatemonster', purchase_mode: 'so-modelo',
    rating: 5, rating_comment: 'Ótimo', rated_at: '2026-12-22', refund_status: null,
    checkout_url: 'https://mp/checkout', model_change_status: 'solicitada',
    model_change_product_name: 'Outro', model_change_price_diff_cents: 5000,
  });
  assert.equal(order.rating, 5);
  assert.equal(order.isPremiumModel, true);
  assert.equal(order.checkoutUrl, 'https://mp/checkout');
  assert.equal(order.modelChange.priceDiffCents, 5000);
  const admin = serializeSupplierOrder(
    { ...order, rating_hidden: true, license_history: [{ to: 'entregue' }] },
    { admin: true },
  );
  assert.equal(admin.ratingHidden, true);
});

// Contrato das rotas novas.
check('rotas Frente A registradas (cliente + Admin)', () => {
  for (const needle of [
    "my-orders\\\/([^/]+)\\\/(cancel|rate|change-model)",
    "'/api/store/my-favorites'",
    "supplier-orders\\\/([^/]+)\\\/refund",
    "supplier-orders\\\/([^/]+)\\\/rating",
    "supplier-orders\\\/([^/]+)\\\/model-change",
    "'/api/admin/store/reviews'",
    'attemptSupplierOrderRefund',
    'tryQueryTx',
    'SAVEPOINT',
    'applySupplierOrderRefund',
    "model-change:",
    'aguardando_diferenca',
    "'0062_vitrine_premium_correcoes.sql'",
  ]) {
    assert.ok(serverSrc.includes(needle), `faltando: ${needle}`);
  }
});
check('webhook refunded/chargeback espelha produto/premium (não already_processed)', () => {
  const idx = serverSrc.indexOf("['refunded', 'charged_back'].includes(providerData.status)");
  assert.ok(idx > 0);
  const block = serverSrc.slice(idx, idx + 6000);
  assert.ok(block.includes("order.item_type === 'partner_product'"));
  assert.ok(block.includes('applySupplierOrderRefund'));
  assert.ok(block.includes("status: mirrored ? 'processed' : 'already_processed'"));
});
check('relatórios medem supplier_orders e premium', () => {
  assert.ok(serverSrc.includes('premium_revenue_cents'));
  assert.ok(serverSrc.includes('licensesByStatus'));
  assert.ok(serverSrc.includes('totals.pedidos = store.orders'));
});
check('vitrine com busca/ordenação/categoria e avaliações', () => {
  assert.ok(serverSrc.includes("url.searchParams.get('q')"));
  assert.ok(serverSrc.includes("'preco-asc', 'preco-desc', 'nome', 'avaliacao'"));
  assert.ok(serverSrc.includes('avg_rating'));
});

// Migração 0062 em Postgres real (PGlite), aplicada 2× (idempotente).
const { PGlite } = await import('@electric-sql/pglite');
const db = new PGlite();
await db.exec(`
  CREATE TABLE public.profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE public.partner_products (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), slug TEXT);
  CREATE TABLE public.supplier_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_status TEXT NOT NULL DEFAULT 'aguardando'
      CHECK (payment_status IN ('aguardando', 'pago', 'falhou')),
    status TEXT NOT NULL DEFAULT 'aguardando_pagamento',
    partner_product_id UUID REFERENCES public.partner_products(id),
    user_id UUID REFERENCES public.profiles(id)
  );
`);
await db.exec(migration0062);
await db.exec(migration0062);
const cols = await db.query(
  `SELECT column_name FROM information_schema.columns
   WHERE table_name = 'supplier_orders' ORDER BY column_name`,
);
const colNames = cols.rows.map((row) => row.column_name);
check('0062 cria colunas de avaliação/estorno/troca/histórico (idempotente)', () => {
  for (const col of ['rating', 'rating_comment', 'rated_at', 'rating_hidden', 'refund_status',
    'refund_provider_id', 'refunded_at', 'license_history', 'model_change_status',
    'model_change_product_id', 'model_change_price_diff_cents']) {
    assert.ok(colNames.includes(col), `coluna faltando: ${col}`);
  }
});
await db.query(
  `INSERT INTO public.supplier_orders (payment_status, rating) VALUES ('estornado', 5), ('pendente_manual', NULL)`,
);
check('0062 payment_status aceita estornado/pendente_manual', () => assert.ok(true));
await assert.rejects(
  db.query(`INSERT INTO public.supplier_orders (payment_status, rating) VALUES ('pago', 9)`),
);
check('0062 rating fora de 1–5 é recusado pelo banco', () => assert.ok(true));
// 0063: favoritos da vitrine em tabela própria — store_favorites já existia
// desde a 0039 (loja virtual, product_id) e a 0062 virou no-op no staging
// (INSERT 42703 → 500). Simula a colisão: tabela antiga presente, 0063 cria
// partner_store_favorites sem tocar nela, 2× (idempotente).
const migration0063 = fs.readFileSync(
  new URL('./database/migrations/0063_favoritos_vitrine.sql', import.meta.url), 'utf8',
);
await db.exec(`CREATE TABLE IF NOT EXISTS public.store_products (id UUID PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE IF NOT EXISTS public.store_favorites (
    user_id UUID NOT NULL, product_id UUID NOT NULL, PRIMARY KEY (user_id, product_id));`);
await db.exec(migration0063);
await db.exec(migration0063);
const fav = await db.query(
  `SELECT COUNT(*)::int AS total FROM information_schema.columns
   WHERE table_name = 'partner_store_favorites' AND column_name = 'partner_product_id'`,
);
check('0063 cria partner_store_favorites (sem colidir com a 0039)', () => {
  assert.equal(fav.rows[0].total, 1);
  assert.ok(serverSrc.includes('partner_store_favorites'));
  assert.ok(!/public\.store_favorites/.test(serverSrc));
  assert.ok(serverSrc.includes("'0063_favoritos_vitrine.sql'"));
});

// 0064: commercial_orders aceita 'refunded' (constraint antiga sem o valor
// abortava a transação do estorno — 23514 no staging).
const migration0064 = fs.readFileSync(
  new URL('./database/migrations/0064_commercial_orders_refunded.sql', import.meta.url), 'utf8',
);
await db.exec(`CREATE TABLE public.commercial_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'payment_pending', 'paid', 'active', 'failed', 'cancelled')));`);
await db.exec(migration0064);
await db.exec(migration0064);
await db.query(`INSERT INTO public.commercial_orders (status) VALUES ('refunded'), ('paid')`);
check('0064 commercial_orders aceita refunded (idempotente)', () => {
  assert.ok(serverSrc.includes("'0064_commercial_orders_refunded.sql'"));
});

console.log(`\n${passed}/${passed} testes Frente A passaram`);
