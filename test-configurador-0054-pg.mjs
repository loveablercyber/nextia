// Valida a migração 0054 (configurador/arte) em Postgres real (PGlite):
// cadeia completa 2×, rótulos novos, logo-do-site em todo grupo de arte,
// coluna art_briefing e edição do Admin preservada na reaplicação.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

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
  console.log('OK  ', name);
}

await run('local-auth.sql', readFileSync(join(ROOT, 'database/local-auth.sql'), 'utf8'));
await run('commercial_addons DDL', `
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
  CREATE INDEX IF NOT EXISTS projects_user_id_idx ON public.projects(user_id);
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
check('0054 está na cadeia', files.includes('0054_configurador_arte_matriz.sql'));
for (const f of files) {
  await run(f, readFileSync(join(ROOT, 'database/migrations', f), 'utf8'));
}

const q = async (sql) => (await db.query(sql)).rows;

let rows = await q(`
  SELECT o.option_key, o.label, COUNT(*)::int AS n
  FROM public.partner_product_options o
  JOIN public.partner_product_option_groups g ON g.id = o.group_id
  WHERE g.input_type = 'art'
  GROUP BY o.option_key, o.label ORDER BY o.option_key, o.label`);
const byKey = {};
for (const row of rows) (byKey[row.option_key] ||= []).push(row.label);
check('upload relabelado em todos os grupos', JSON.stringify(byKey.upload) === JSON.stringify(['Enviar minha arte pronta']), JSON.stringify(byKey.upload));
check('criar relabelado em todos os grupos', JSON.stringify(byKey['criar-com-minha-logo']) === JSON.stringify(['Criar a arte para mim']), JSON.stringify(byKey['criar-com-minha-logo']));
check('logo-do-site com rótulo novo', JSON.stringify(byKey['logo-do-site']) === JSON.stringify(['Usar a logo do meu site Nextia (já cadastrada)']), JSON.stringify(byKey['logo-do-site']));

rows = await q(`
  SELECT COUNT(*)::int AS groups_total,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.partner_product_options o WHERE o.group_id = g.id AND o.option_key = 'logo-do-site'))::int AS with_site_logo,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.partner_product_options o WHERE o.group_id = g.id AND o.is_default = TRUE))::int AS with_default
  FROM public.partner_product_option_groups g WHERE g.input_type = 'art'`);
check('todo grupo de arte tem logo-do-site', rows[0].groups_total === rows[0].with_site_logo, JSON.stringify(rows[0]));
check('todo grupo de arte tem opção padrão', rows[0].groups_total === rows[0].with_default, JSON.stringify(rows[0]));

rows = await q(`SELECT column_name FROM information_schema.columns WHERE table_name = 'supplier_orders' AND column_name = 'art_briefing'`);
check('coluna art_briefing existe', rows.length === 1);

rows = await q(`
  SELECT COUNT(*)::int AS n FROM public.partner_product_options o
  JOIN public.partner_product_option_groups g ON g.id = o.group_id
  JOIN public.partner_products p ON p.id = g.product_id
  WHERE p.pricing_mode = 'matrix' AND o.cost_delta_cents <> 0
    AND (g.input_type = 'quantity_select' OR g.group_key = ANY (string_to_array(COALESCE(p.matrix_group_key, ''), '+')))`);
check('deltas legados de dimensão/quantidade zerados na matriz', rows[0].n === 0, JSON.stringify(rows[0]));

// Edição do Admin (rótulo próprio) + reaplicação da cadeia: preservada.
await db.exec(`
  UPDATE public.partner_product_options SET label = 'Minha arte (editado no Admin)'
  WHERE id = (SELECT o.id FROM public.partner_product_options o
              JOIN public.partner_product_option_groups g ON g.id = o.group_id
              JOIN public.partner_products p ON p.id = g.product_id
              WHERE p.slug = 'panfletos-500' AND g.input_type = 'art' AND o.option_key = 'upload');
`);
// Reaplica só a 0054 (as demais são reaplicadas pelo ensureStoreSchema com
// marcadores próprios no boot do servidor).
await run('reaplica 0054', readFileSync(join(ROOT, 'database/migrations/0054_configurador_arte_matriz.sql'), 'utf8'));
await run('reaplica 0054 (2ª vez)', readFileSync(join(ROOT, 'database/migrations/0054_configurador_arte_matriz.sql'), 'utf8'));
rows = await q(`
  SELECT o.label FROM public.partner_product_options o
  JOIN public.partner_product_option_groups g ON g.id = o.group_id
  JOIN public.partner_products p ON p.id = g.product_id
  WHERE p.slug = 'panfletos-500' AND g.input_type = 'art' AND o.option_key = 'upload'`);
check('edição do Admin preservada na reaplicação', rows[0]?.label === 'Minha arte (editado no Admin)', rows[0]?.label);

rows = await q(`
  SELECT o.option_key, o.label, o.is_default FROM public.partner_product_options o
  JOIN public.partner_product_option_groups g ON g.id = o.group_id
  JOIN public.partner_products p ON p.id = g.product_id
  WHERE p.slug = 'panfletos-500' AND g.input_type = 'art' ORDER BY o.sort_order`);
check('panfletos: 3 opções de arte com upload padrão', rows.length === 3 && rows.find((r) => r.option_key === 'upload')?.is_default === true, JSON.stringify(rows));

console.log(`\ntest-configurador-0054-pg: ${passed} testes passaram (Postgres real via PGlite).`);
