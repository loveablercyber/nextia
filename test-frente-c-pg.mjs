// Valida a correção de modelos/segmentos + efeito de add-ons em Postgres
// real (PGlite): cadeia completa 2×, módulos elegíveis para os segmentos da
// loja (barbearia recebe agenda), modelos por segmento em site_templates e o
// efeito de add-on (site_modules ligado com source='addon' + site_addons
// com configuration) aplicado e revertido.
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
const q = async (sql, params) => (await db.query(sql, params)).rows;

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
check('0057 está na cadeia', files.includes('0057_modelos_segmentos_addons_efeito.sql'));
check('0058 está na cadeia', files.includes('0058_contrato_plano_salao.sql'));
for (const f of files) await run(f, readFileSync(join(ROOT, 'database/migrations', f), 'utf8'));
// Reaplicação: as migrações da loja (0036+) são reaplicadas pelo
// ensureStoreSchema em runtime — precisam ser idempotentes.
for (const f of files.filter((name) => name >= '0036')) await run(`${f} (2x)`, readFileSync(join(ROOT, 'database/migrations', f), 'utf8'));

let rows;

// Frente C (0065): entitlements de todos os planos, Salão completo.
check('0065 está na cadeia', files.includes('0065_frente_c_sites_addons.sql'));
rows = await q(`SELECT plan_id, module_code, enabled FROM public.plan_module_entitlements WHERE plan_id='salao'`);
const salao = new Map(rows.map((r) => [r.module_code, r.enabled]));
for (const code of ['site-pages','contact-form','whatsapp','gallery','analytics','inbox','booking','team','maps']) {
  check(`Salão inclui ${code}`, salao.get(code) === true, JSON.stringify([...salao]));
}
for (const code of ['blog','seo','catalog','orders']) {
  check(`Salão não inclui ${code} de graça`, salao.get(code) !== true);
}
for (const plan of ['start','pro','business']) {
  rows = await q(`SELECT COUNT(*)::int total FROM public.plan_module_entitlements WHERE plan_id=$1 AND enabled=TRUE`, [plan]);
  check(`plano ${plan} tem entitlements`, rows[0].total >= 4, JSON.stringify(rows));
}

// Tabelas/colunas novas existem.
for (const table of ['site_booking_settings','site_appointments','addon_service_requests','site_blog_posts','site_custom_pages','site_lifecycle_notices']) {
  rows = await q(`SELECT to_regclass($1) AS reg`, [`public.${table}`]);
  check(`tabela ${table} existe`, Boolean(rows[0].reg));
}
rows = await q(`SELECT column_name FROM information_schema.columns WHERE table_name='commercial_plan_contracts'
  AND column_name IN ('grace_until','cancel_effective_at','mp_sync_status','activation_plan_cents','one_time_addons_cents')`);
check('contrato tem carência/cancelamento/split', rows.length === 5, JSON.stringify(rows));
rows = await q(`SELECT column_name FROM information_schema.columns WHERE table_name='client_domains' AND column_name='site_id'`);
check('client_domains ligado ao site', rows.length === 1);

// Status novos de add-on aceitos; dupla reserva barrada pelo índice.
rows = await q(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='client_addons_status_check'`);
check('client_addons aceita aguardando_autorizacao/suspenso',
  rows[0]?.def?.includes('aguardando_autorizacao') && rows[0]?.def?.includes('suspenso'), rows[0]?.def || 'sem constraint');
rows = await q(`SELECT indexname FROM pg_indexes WHERE indexname='site_appointments_no_double_booking_idx'`);
check('índice anti-dupla-reserva existe', rows.length === 1);

// Descrições honestas aplicadas.
rows = await q(`SELECT code, description FROM public.commercial_addons WHERE code IN ('addon-bot-whatsapp','addon-seguranca-extra','addon-loja-virtual')`);
const desc = new Map(rows.map((r) => [r.code, r.description || '']));
check('bot descrito como configuração assistida', /assistido|configura/i.test(desc.get('addon-bot-whatsapp') || ''), desc.get('addon-bot-whatsapp'));
check('segurança descrita como backup real', /backup/i.test(desc.get('addon-seguranca-extra') || ''), desc.get('addon-seguranca-extra'));

console.log(`\nFrente C PG: ${passed} checks OK`);
