// Postgres real (PGlite — requer `npm i @electric-sql/pglite`): migrações 0039+0048 aplicadas 2× + fluxo da
// carteira MP (confirmação pelo webhook espelhado, retenção D+7,
// estorno, chargeback com congelamento, saque com comprovante).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SRC = new URL('.', import.meta.url).pathname;
const db = new PGlite();

const client = {
  // PGlite usa protocolo estendido (uma instrução por query); o
  // node-postgres em produção aceita multi-instrução sem parâmetros.
  // Para as migrações (sem parâmetros), executa via exec.
  query: async (sql, params) => {
    try {
      if (!params?.length && sql.split(';').filter((part) => part.trim()).length > 1) {
        const results = await db.exec(sql);
        return results[results.length - 1] || { rows: [] };
      }
      return await db.query(sql, params);
    } catch (e) {
      console.error('SQL_ERRO:', e.message, '| SQL:', sql.slice(0, 160).replace(/\s+/g, ' '));
      throw e;
    }
  },
};

// Pré-requisitos mínimos referenciados pelas migrações/handlers.
await db.exec(`
  CREATE TABLE public.profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT, name TEXT, role TEXT DEFAULT 'client');
  CREATE TABLE public.commercial_orders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, item_type TEXT, item_id TEXT, order_kind TEXT, status TEXT DEFAULT 'pending', total_cents INTEGER, amount_cents INTEGER, currency TEXT DEFAULT 'BRL', provider_payment_id TEXT, engagement_id UUID, paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
  CREATE TABLE public.commercial_order_items (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID, item_type TEXT, item_id TEXT, name TEXT, quantity INTEGER DEFAULT 1, unit_amount_cents INTEGER, total_amount_cents INTEGER);
  CREATE TABLE public.invoices (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), order_id UUID, status TEXT, paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
  CREATE TABLE public.invoice_items (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id UUID, name TEXT, amount_cents INTEGER);
  CREATE TABLE public.commercial_addons (code TEXT PRIMARY KEY, name TEXT, description TEXT DEFAULT '', price_cents INTEGER, amount_cents INTEGER DEFAULT 0, billing_cycle TEXT, service_slug TEXT, cost_cents INTEGER DEFAULT 0, icon_name TEXT, eligible_segments TEXT[] DEFAULT '{}', active BOOLEAN DEFAULT TRUE, sort_order INTEGER DEFAULT 0, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
  CREATE TABLE public.commercial_plan_contracts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, order_id UUID, plan_id TEXT, plan_code TEXT, status TEXT, monthly_amount_cents INTEGER DEFAULT 0, addons_monthly_cents INTEGER DEFAULT 0, next_billing_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
  CREATE TABLE public.client_addons (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, order_id UUID, addon_code TEXT, addon_name TEXT, status TEXT, contract_id UUID, billing_cycle TEXT, started_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
  CREATE TABLE public.notifications (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, title TEXT, message TEXT, type TEXT, created_at TIMESTAMPTZ DEFAULT NOW());
`);

const migration0039 = readFileSync(`${SRC}/database/migrations/0039_loja_virtual.sql`, 'utf8');
const migration0048 = readFileSync(`${SRC}/database/migrations/0048_carteira_segura_psp.sql`, 'utf8');

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); };

// Aplica 2× (idempotência) — entre as rodadas, edita a taxa como Admin.
await db.exec(migration0039);
await db.exec(migration0048);
const feeAfterFirst = (await db.query('SELECT default_fee_percent, mp_fee_percent FROM public.virtual_store_settings WHERE id = 1')).rows[0];
await db.query('UPDATE public.virtual_store_settings SET default_fee_percent = 9 WHERE id = 1');
await db.exec(migration0039);
await db.exec(migration0048);
const feeAfterSecond = (await db.query('SELECT default_fee_percent, mp_fee_percent, min_margin_cents FROM public.virtual_store_settings WHERE id = 1')).rows[0];

check('migrações 0039+0048 idempotentes; seed 10→8 uma vez; edição do Admin preservada', () => {
  assert.equal(Number(feeAfterFirst.default_fee_percent), 8);
  assert.equal(Number(feeAfterFirst.mp_fee_percent), 4.99);
  assert.equal(Number(feeAfterSecond.default_fee_percent), 9);
  assert.equal(Number(feeAfterSecond.min_margin_cents), 50);
});
await db.query('UPDATE public.virtual_store_settings SET default_fee_percent = 8 WHERE id = 1');

const { handleVirtualStoreMpPaymentUpdate, confirmVirtualStoreOrderPayment } = await import(`${SRC}/loja-virtual-api.js`);

// Loja + produto + pedido R$ 300.
const owner = (await db.query("INSERT INTO public.profiles(email, name) VALUES ('dono@teste.com','Dono') RETURNING id")).rows[0].id;
const buyer = (await db.query("INSERT INTO public.profiles(email, name) VALUES ('cliente@teste.com','Cliente') RETURNING id")).rows[0].id;
const store = (await db.query(
  `INSERT INTO public.virtual_stores(owner_user_id, slug, name, business_type, status, pix_key)
   VALUES ($1,'loja-teste','Loja Teste','beleza-cosmeticos','active','loja@teste.com') RETURNING id`,
  [owner],
)).rows[0];
const product = (await db.query(
  `INSERT INTO public.store_products(store_id, slug, name, price_cents, stock, active)
   VALUES ($1,'produto-teste','Produto Teste',30000,5,TRUE) RETURNING id`,
  [store.id],
)).rows[0];

async function makeOrder(code) {
  const commercial = (await db.query(
    `INSERT INTO public.commercial_orders(user_id, item_type, item_id, order_kind, total_cents)
     VALUES ($1,'virtual_store',$2,'loja_virtual',30000) RETURNING id`,
    [buyer, store.id],
  )).rows[0];
  const items = JSON.stringify([{ productId: product.id, name: 'Produto Teste', unitPriceCents: 30000, qty: 1, lineTotalCents: 30000 }]);
  const order = (await db.query(
    `INSERT INTO public.virtual_store_orders(store_id, buyer_user_id, public_code, status, payment_status, items, subtotal_cents, delivery_fee_cents, discount_cents, total_cents, commercial_order_id, payment_method, psp_provider)
     VALUES ($1,$2,$3,'aguardando_pagamento','aguardando',$4,30000,0,0,30000,$5,'mercadopago','mercadopago') RETURNING id`,
    [store.id, buyer, code, items, commercial.id],
  )).rows[0];
  await db.query('UPDATE public.store_products SET stock = stock - 1 WHERE id = $1', [product.id]);
  return { orderId: order.id, commercialOrderId: commercial.id };
}

const mpApproved = (id) => ({
  id, status: 'approved', transaction_amount: 300, currency_id: 'BRL',
  fee_details: [{ type: 'mercadopago_fee', amount: 14.97 }],
  transaction_details: { net_received_amount: 285.03 },
  money_release_date: new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString(),
});

// 1) Webhook aprovado espelha: venda 30000, taxa 2400, taxa MP 1497.
const o1 = await makeOrder('LV-T001');
await db.exec('BEGIN');
let confirm1;
try {
  confirm1 = await handleVirtualStoreMpPaymentUpdate(client, { commercialOrderId: o1.commercialOrderId, providerData: mpApproved('mp-1'), paymentId: 'mp-1' });
} catch (e) { console.error('ERRO_CONFIRM:', e.message); throw e; }
await db.exec('COMMIT');
const entries1 = (await db.query('SELECT type, amount_cents, provider, release_at FROM public.store_wallet_entries WHERE order_id = $1 ORDER BY created_at', [o1.orderId])).rows;
const order1 = (await db.query('SELECT payment_status, psp_fee_cents, psp_net_cents, net_cents FROM public.virtual_store_orders WHERE id = $1', [o1.orderId])).rows[0];

check('webhook MP aprovado: espelho 30000/−2400/−1497, líquido R$ 261,03', () => {
  assert.equal(confirm1.ok, true);
  assert.deepEqual(entries1.map((e) => [e.type, Number(e.amount_cents)]), [['venda', 30000], ['taxa', -2400], ['taxa_psp', -1497]]);
  assert.ok(entries1.every((e) => e.provider === 'mercadopago'));
  assert.equal(order1.payment_status, 'pago');
  assert.equal(Number(order1.psp_fee_cents), 1497);
  assert.equal(Number(order1.net_cents), 26103);
});

check('retenção D+7: liberação ~7 dias após o pagamento', () => {
  const release = new Date(entries1[0].release_at).getTime();
  const days = (release - Date.now()) / (24 * 3600 * 1000);
  assert.ok(days > 6.5 && days < 7.5, `dias=${days}`);
});

// 2) Idempotência: webhook repetido não duplica.
await db.exec('BEGIN');
const confirmAgain = await handleVirtualStoreMpPaymentUpdate(client, { commercialOrderId: o1.commercialOrderId, providerData: mpApproved('mp-1'), paymentId: 'mp-1' });
await db.exec('COMMIT');
const count1 = (await db.query('SELECT COUNT(*)::int AS n FROM public.store_wallet_entries WHERE order_id = $1', [o1.orderId])).rows[0].n;
check('webhook repetido é idempotente', () => {
  assert.equal(confirmAgain.already_processed, true);
  assert.equal(count1, 3);
});

// 3) Estorno espelhado zera o pedido e devolve estoque.
const stockBefore = (await db.query('SELECT stock FROM public.store_products WHERE id = $1', [product.id])).rows[0].stock;
await db.exec('BEGIN');
const refunded = await handleVirtualStoreMpPaymentUpdate(client, {
  commercialOrderId: o1.commercialOrderId,
  providerData: { id: 'mp-1', status: 'refunded', transaction_amount: 300 },
  paymentId: 'mp-1',
});
await db.exec('COMMIT');
const sum1 = (await db.query('SELECT COALESCE(SUM(amount_cents),0)::int AS total FROM public.store_wallet_entries WHERE order_id = $1', [o1.orderId])).rows[0].total;
const stockAfter = (await db.query('SELECT stock FROM public.store_products WHERE id = $1', [product.id])).rows[0].stock;
check('estorno: soma zero e estoque devolvido', () => {
  assert.equal(refunded.ok, true);
  assert.equal(sum1, 0);
  assert.equal(stockAfter, stockBefore + 1);
});

// 4) Chargeback congela saques e gera reversão espelhada.
const o2 = await makeOrder('LV-T002');
await db.exec('BEGIN');
await handleVirtualStoreMpPaymentUpdate(client, { commercialOrderId: o2.commercialOrderId, providerData: mpApproved('mp-2'), paymentId: 'mp-2' });
await db.exec('COMMIT');
await db.exec('BEGIN');
const cb = await handleVirtualStoreMpPaymentUpdate(client, {
  commercialOrderId: o2.commercialOrderId,
  providerData: { id: 'mp-2', status: 'charged_back', transaction_amount: 300 },
  paymentId: 'mp-2',
});
await db.exec('COMMIT');
const storeAfterCb = (await db.query('SELECT withdrawals_frozen, frozen_reason FROM public.virtual_stores WHERE id = $1', [store.id])).rows[0];
const sum2 = (await db.query('SELECT COALESCE(SUM(amount_cents),0)::int AS total FROM public.store_wallet_entries WHERE order_id = $1', [o2.orderId])).rows[0].total;
check('chargeback: espelho zerado e saques congelados', () => {
  assert.equal(cb.ok, true);
  assert.equal(sum2, 0);
  assert.equal(storeAfterCb.withdrawals_frozen, true);
  assert.ok(storeAfterCb.frozen_reason.toLowerCase().includes('contestação'));
});

// 5) Saque com comprovante (SQL do fluxo Admin: aprovar → pagar).
await db.query('UPDATE public.virtual_stores SET withdrawals_frozen = FALSE, frozen_reason = NULL WHERE id = $1', [store.id]);
const o3 = await makeOrder('LV-T003');
await db.exec('BEGIN');
await handleVirtualStoreMpPaymentUpdate(client, { commercialOrderId: o3.commercialOrderId, providerData: mpApproved('mp-3'), paymentId: 'mp-3' });
await db.exec('COMMIT');
await db.query("UPDATE public.store_wallet_entries SET release_at = NOW() - INTERVAL '1 day' WHERE order_id = $1", [o3.orderId]);
const withdrawal = (await db.query(
  `INSERT INTO public.store_withdrawals(store_id, owner_user_id, amount_cents, pix_key, status, provider)
   VALUES ($1,$2,20000,'loja@teste.com','solicitado','pix_manual') RETURNING id`,
  [store.id, owner],
)).rows[0];
await db.query("UPDATE public.store_withdrawals SET status = 'aprovado', decided_at = NOW() WHERE id = $1", [withdrawal.id]);
await db.query(
  `INSERT INTO public.store_wallet_entries(store_id, owner_user_id, withdrawal_id, type, amount_cents, status, release_at, description, provider, external_ref)
   VALUES ($1,$2,$3,'saque',-20000,'liberado',NOW(),'Saque Pix para loja@teste.com','pix_manual','E123456')`,
  [store.id, owner, withdrawal.id],
);
await db.query("UPDATE public.store_withdrawals SET status = 'pago', proof_reference = 'E123456', paid_at = NOW() WHERE id = $1", [withdrawal.id]);
const finalBalance = (await db.query(
  `SELECT COALESCE(SUM(amount_cents),0)::int AS total FROM public.store_wallet_entries
   WHERE store_id = $1 AND status <> 'estornado' AND (status = 'liberado' OR release_at <= NOW())`,
  [store.id],
)).rows[0].total;
check('saque pago com comprovante: saldo final R$ 61,03', () => {
  assert.equal(finalBalance, 6103);
});

console.log(`\ntest-carteira-pg: ${passed}/${passed} testes passaram (Postgres real via PGlite).`);
