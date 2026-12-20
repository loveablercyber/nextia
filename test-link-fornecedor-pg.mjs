// Postgres real (PGlite): migração 0051 aplicada 2× + gravação do link do
// pedido no fornecedor + consulta do Admin com JOIN da área de pedidos.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SRC = new URL('.', import.meta.url).pathname;
const db = new PGlite();
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); };

// DDL mínimo espelhando as tabelas reais tocadas pela 0051.
await db.exec(`
  CREATE TABLE public.suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL, source TEXT NOT NULL, currency TEXT DEFAULT 'BRL',
    avg_lead_days INTEGER DEFAULT 0, active BOOLEAN DEFAULT TRUE, notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE UNIQUE INDEX suppliers_source_key ON public.suppliers (source);
  CREATE TABLE public.partner_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT, supplier TEXT, source TEXT, photo_url TEXT, delivery_days INTEGER DEFAULT 0
  );
  CREATE TABLE public.profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT, name TEXT);
  CREATE TABLE public.supplier_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID, partner_product_id UUID, public_code TEXT,
    product_name_snapshot TEXT, status TEXT DEFAULT 'recebido',
    purchase_status TEXT, purchase_ref TEXT, purchase_at TIMESTAMPTZ,
    supplier_reference TEXT, tracking_code TEXT, notes TEXT,
    status_history JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
  );
  INSERT INTO public.suppliers (name, source) VALUES
    ('AtualCard', 'atualcard'), ('Uma Penca', 'umapenca'), ('TemplateMonster', 'templatemonster');
`);

const migration0051 = readFileSync(`${SRC}/database/migrations/0051_link_pedido_fornecedor.sql`, 'utf8');
await db.exec(migration0051);

const cols = await db.query(
  `SELECT column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name IN ('supplier_orders', 'suppliers')
     AND column_name IN ('supplier_order_url', 'orders_area_url') ORDER BY column_name`,
);
check('0051 cria supplier_order_url e orders_area_url', () => {
  assert.deepEqual(cols.rows.map((r) => r.column_name), ['orders_area_url', 'supplier_order_url']);
});

const seeded = await db.query('SELECT source, orders_area_url FROM public.suppliers ORDER BY source');
check('atalhos da área de pedidos semeados nos 3 fornecedores', () => {
  const bySource = Object.fromEntries(seeded.rows.map((r) => [r.source, r.orders_area_url]));
  assert.equal(bySource.atualcard, 'https://www.atualcard.com.br/');
  assert.equal(bySource.umapenca, 'https://umapenca.com/painel/home');
  assert.equal(bySource.templatemonster, 'https://account.templatemonster.com/#/downloads');
});

// Edição do Admin entre rodadas: 2ª aplicação não pode sobrescrever.
await db.query(`UPDATE public.suppliers SET orders_area_url = 'https://www.atualcard.com.br/conta/pedidos' WHERE source = 'atualcard'`);
await db.exec(migration0051);
const after = await db.query(`SELECT orders_area_url FROM public.suppliers WHERE source = 'atualcard'`);
check('0051 reaplicada preserva edição do Admin (idempotente)', () => {
  assert.equal(after.rows[0].orders_area_url, 'https://www.atualcard.com.br/conta/pedidos');
});

// Pedido com link gravado (mesmo UPDATE do endpoint de compra) + consulta do Admin.
const product = (await db.query(
  `INSERT INTO public.partner_products (slug, supplier, source) VALUES ('cartoes', 'AtualCard', 'atualcard') RETURNING id`,
)).rows[0];
const profile = (await db.query(
  `INSERT INTO public.profiles (email, name) VALUES ('cliente@exemplo.com', 'Cliente') RETURNING id`,
)).rows[0];
const order = (await db.query(
  `INSERT INTO public.supplier_orders (user_id, partner_product_id, public_code, product_name_snapshot)
   VALUES ($1, $2, 'NX-0051', 'Cartões de visita') RETURNING id`,
  [profile.id, product.id],
)).rows[0];
await db.query(
  `UPDATE public.supplier_orders
   SET purchase_status = 'comprado', purchase_ref = 'AC-98765', purchase_at = NOW(),
       supplier_order_url = $2, updated_at = NOW()
   WHERE id = $1`,
  [order.id, 'https://www.atualcard.com.br/meus-pedidos/98765'],
);
const adminList = await db.query(
  `SELECT so.*, pp.slug AS product_slug, pp.photo_url, pp.delivery_days, pp.supplier,
          pp.source AS product_source, s.orders_area_url,
          p.name AS customer_profile_name, p.email AS customer_email
   FROM public.supplier_orders so
   JOIN public.partner_products pp ON pp.id = so.partner_product_id
   LEFT JOIN public.suppliers s ON s.source = pp.source
   JOIN public.profiles p ON p.id = so.user_id
   ORDER BY so.created_at DESC`,
);
check('consulta do Admin traz link direto, fonte e área de pedidos', () => {
  assert.equal(adminList.rows.length, 1);
  assert.equal(adminList.rows[0].supplier_order_url, 'https://www.atualcard.com.br/meus-pedidos/98765');
  assert.equal(adminList.rows[0].product_source, 'atualcard');
  assert.equal(adminList.rows[0].orders_area_url, 'https://www.atualcard.com.br/conta/pedidos');
  assert.equal(adminList.rows[0].purchase_ref, 'AC-98765');
});

// Limpar o link (campo vazio no Admin) grava NULL e mantém o restante.
await db.query(`UPDATE public.supplier_orders SET supplier_order_url = NULL WHERE id = $1`, [order.id]);
const cleared = await db.query('SELECT supplier_order_url, purchase_ref FROM public.supplier_orders WHERE id = $1', [order.id]);
check('limpar o link grava NULL sem apagar a referência da compra', () => {
  assert.equal(cleared.rows[0].supplier_order_url, null);
  assert.equal(cleared.rows[0].purchase_ref, 'AC-98765');
});

console.log(`\n${passed} testes PG passaram.`);
