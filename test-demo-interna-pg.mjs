// Valida a migração 0055 (demonstração interna da loja) em Postgres real
// (PGlite): cadeia completa, plano 'salao' real (FKs do funil/contrato),
// segmentos da loja liberados na campanha e reaplicação idempotente sem
// duplicar slugs nem sobrescrever edição do Admin no plano.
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
check('0055 está na cadeia', files.includes('0055_demo_interna_loja.sql'));
for (const f of files) {
  await run(f, readFileSync(join(ROOT, 'database/migrations', f), 'utf8'));
}

const q = async (sql) => (await db.query(sql)).rows;

let rows = await q(`SELECT id, name, monthly_amount_cents, activation_amount_cents, active FROM public.commercial_plans WHERE id = 'salao'`);
check('plano salao existe com a oferta fechada', rows.length === 1 && Number(rows[0].monthly_amount_cents) === 4900 && Number(rows[0].activation_amount_cents) === 19700 && rows[0].active === true, JSON.stringify(rows));

rows = await q(`SELECT settings -> 'allowedSegments' AS segments FROM public.acquisition_campaigns WHERE slug = 'site-inteligente'`);
const segments = rows[0]?.segments || [];
for (const slug of ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'floricultura', 'lojas-varejo', 'clinicas-saude', 'pet-shops', 'academias', 'saloes-de-beleza', 'contabilidade']) {
  check(`campanha aceita o segmento ${slug}`, segments.includes(slug), JSON.stringify(segments));
}
check('sem slugs duplicados', new Set(segments).size === segments.length, JSON.stringify(segments));

// FK do funil aceita o plano de salão (selected_plan_id → commercial_plans).
rows = await q(`SELECT id FROM public.acquisition_campaigns WHERE slug = 'site-inteligente'`);
const campaignId = rows[0].id;
rows = await q(`SELECT id FROM public.acquisition_campaign_variants WHERE campaign_id = '${campaignId}' ORDER BY code LIMIT 1`);
const variantId = rows[0]?.id;
await db.query(
  `INSERT INTO public.acquisition_funnel_sessions (access_token_hash, campaign_id, variant_id, selected_plan_id)
   VALUES ('hash-teste-demo-interna', $1, $2, 'salao')`,
  [campaignId, variantId],
);
check('sessão do funil grava selected_plan_id=salao sem violar FK', true);

// Reaplicação: idempotente e preserva edição do Admin no preço do plano.
await db.query(`UPDATE public.commercial_plans SET monthly_amount_cents = 5400 WHERE id = 'salao'`);
await run('reaplica 0055', readFileSync(join(ROOT, 'database/migrations/0055_demo_interna_loja.sql'), 'utf8'));
await run('reaplica 0055 (2ª vez)', readFileSync(join(ROOT, 'database/migrations/0055_demo_interna_loja.sql'), 'utf8'));
rows = await q(`SELECT monthly_amount_cents FROM public.commercial_plans WHERE id = 'salao'`);
check('edição do Admin preservada na reaplicação', Number(rows[0].monthly_amount_cents) === 5400, JSON.stringify(rows));
rows = await q(`SELECT settings -> 'allowedSegments' AS segments FROM public.acquisition_campaigns WHERE slug = 'site-inteligente'`);
check('reaplicação não duplica slugs', new Set(rows[0].segments).size === rows[0].segments.length, JSON.stringify(rows[0].segments));

console.log(`\ntest-demo-interna-pg: ${passed} testes passaram (Postgres real via PGlite).`);
