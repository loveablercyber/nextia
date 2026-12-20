// Postgres real (PGlite): migração 0052 aplicada 2× — links do produto no
// fornecedor semeados (AtualCard/Uma Penca), edição do Admin preservada e
// consulta do Admin trazendo product_source_url via JOIN.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SRC = new URL('.', import.meta.url).pathname;
const db = new PGlite();
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); };

// DDL mínimo espelhando as tabelas reais tocadas pela 0052 (+ colunas da 0047/0051).
await db.exec(`
  CREATE TABLE public.suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL, source TEXT NOT NULL, currency TEXT DEFAULT 'BRL',
    avg_lead_days INTEGER DEFAULT 0, active BOOLEAN DEFAULT TRUE, notes TEXT,
    orders_area_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE TABLE public.partner_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT, name TEXT, supplier TEXT, source TEXT, photo_url TEXT,
    delivery_days INTEGER DEFAULT 0, source_url TEXT
  );
  CREATE TABLE public.profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT, name TEXT);
  CREATE TABLE public.supplier_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID, partner_product_id UUID, public_code TEXT,
    product_name_snapshot TEXT, status TEXT DEFAULT 'recebido',
    supplier_order_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
  );
  INSERT INTO public.suppliers (name, source) VALUES
    ('AtualCard', 'atualcard'), ('Uma Penca', 'umapenca'), ('TemplateMonster', 'templatemonster');
  INSERT INTO public.partner_products (slug, name, supplier, source, source_url) VALUES
    ('cartoes-visita-100', 'Cartões de visita', 'AtualCard', 'atualcard', NULL),
    ('panfletos-500', 'Panfletos', 'AtualCard', 'atualcard', NULL),
    ('panfleto-sulfite', 'Panfleto sulfite', 'AtualCard', 'atualcard', NULL),
    ('banner-lona', 'Banner/Lona', 'AtualCard', 'atualcard', NULL),
    ('banner-bastao', 'Banner com bastão', 'AtualCard', 'atualcard', NULL),
    ('adesivos-personalizados', 'Adesivos redondos', 'AtualCard', 'atualcard', NULL),
    ('uniforme-salao', 'Uniforme personalizado', 'Uma Penca', 'umapenca', NULL),
    ('caneca-personalizada', 'Caneca personalizada', 'Uma Penca', 'umapenca', NULL),
    ('ecobag-personalizada', 'Ecobag personalizada', 'Uma Penca', 'umapenca', NULL),
    ('moletom-personalizado', 'Moletom personalizado', 'Uma Penca', 'umapenca', NULL),
    ('premium-salao-gracell', 'Modelo Premium — Gracell', 'TemplateMonster', 'templatemonster',
     'https://www.templatemonster.com/wordpress-themes/gracell-beauty-salon-elementor-wordpress-theme-71864.html');
`);

const migration0052 = readFileSync(`${SRC}/database/migrations/0052_link_produto_fornecedor.sql`, 'utf8');
await db.exec(migration0052);

const seeded = await db.query('SELECT slug, source_url FROM public.partner_products ORDER BY slug');
const bySlug = Object.fromEntries(seeded.rows.map((r) => [r.slug, r.source_url]));
check('0052 semeia os links AtualCard e Uma Penca', () => {
  assert.equal(bySlug['cartoes-visita-100'], 'https://www.atualcard.com.br/cartoes-de-visita/74/75/cartoes-de-visita-couche-250g-4x1-laminacao-fosca-8-8x5-08-cm-500-20773');
  assert.equal(bySlug['panfletos-500'], bySlug['panfleto-sulfite']);
  assert.ok(bySlug['panfletos-500'].startsWith('https://www.atualcard.com.br/flyer/'));
  assert.equal(bySlug['banner-lona'], 'https://www.atualcard.com.br/lona-grande-formato/37/4990');
  assert.ok(bySlug['adesivos-personalizados'].startsWith('https://www.atualcard.com.br/adesivo-redondo/'));
  assert.equal(bySlug['uniforme-salao'], 'https://umapenca.com/painel/produtos/507092');
  assert.equal(bySlug['caneca-personalizada'], 'https://umapenca.com/painel/produtos/507094');
  assert.equal(bySlug['ecobag-personalizada'], 'https://umapenca.com/painel/produtos/507097');
  assert.equal(bySlug['moletom-personalizado'], 'https://umapenca.com/painel/produtos/list');
});

check('banner-bastao fica NULL (URL oficial não capturada) e o modelo TM não é tocado', () => {
  assert.equal(bySlug['banner-bastao'], null);
  assert.equal(bySlug['premium-salao-gracell'], 'https://www.templatemonster.com/wordpress-themes/gracell-beauty-salon-elementor-wordpress-theme-71864.html');
});

// Edição do Admin entre rodadas: 2ª aplicação não pode sobrescrever.
await db.query(`UPDATE public.partner_products SET source_url = 'https://umapenca.com/painel/produtos/999999' WHERE slug = 'moletom-personalizado'`);
await db.query(`UPDATE public.partner_products SET source_url = 'https://www.atualcard.com.br/banners-bastao/37/7699' WHERE slug = 'banner-bastao'`);
await db.exec(migration0052);

const after = await db.query('SELECT slug, source_url FROM public.partner_products ORDER BY slug');
const bySlugAfter = Object.fromEntries(after.rows.map((r) => [r.slug, r.source_url]));
check('2ª aplicação preserva edições do Admin (guarda IS NULL)', () => {
  assert.equal(bySlugAfter['moletom-personalizado'], 'https://umapenca.com/painel/produtos/999999');
  assert.equal(bySlugAfter['banner-bastao'], 'https://www.atualcard.com.br/banners-bastao/37/7699');
  assert.equal(bySlugAfter['uniforme-salao'], 'https://umapenca.com/painel/produtos/507092');
});

// Consulta do Admin (mesmo JOIN do endpoint) traz o link do produto.
await db.exec(`
  INSERT INTO public.profiles (id, email, name) VALUES ('11111111-1111-4111-8111-111111111111', 'cliente@teste', 'Cliente');
  INSERT INTO public.supplier_orders (user_id, partner_product_id, public_code, product_name_snapshot)
  SELECT '11111111-1111-4111-8111-111111111111', id, 'NX-TESTE', 'Uniforme personalizado'
  FROM public.partner_products WHERE slug = 'uniforme-salao';
`);
const adminRows = await db.query(
  `SELECT so.*, pp.slug AS product_slug, pp.source AS product_source,
          pp.source_url AS product_source_url, s.orders_area_url
   FROM public.supplier_orders so
   JOIN public.partner_products pp ON pp.id = so.partner_product_id
   LEFT JOIN public.suppliers s ON s.source = pp.source
   JOIN public.profiles p ON p.id = so.user_id`,
);
check('consulta do Admin traz product_source_url do pedido', () => {
  assert.equal(adminRows.rows.length, 1);
  assert.equal(adminRows.rows[0].product_source_url, 'https://umapenca.com/painel/produtos/507092');
  assert.equal(adminRows.rows[0].product_source, 'umapenca');
});

console.log(`\n${passed} testes passaram.`);
