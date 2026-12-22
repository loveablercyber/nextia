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

// Modelos por segmento: barbearia tem modelos próprios (3–5).
let rows = await q(`SELECT segment_slug, COUNT(*)::int AS n FROM public.site_templates WHERE active=TRUE GROUP BY segment_slug`);
const bySegment = new Map(rows.map((r) => [r.segment_slug, r.n]));
for (const slug of ['saloes', 'barbearia', 'clinica-estetica', 'unhas-design', 'contabilidade', 'advocacia', 'floricultura', 'restaurantes', 'lojas-varejo', 'clinicas-saude', 'pet-shops', 'academias']) {
  check(`segmento ${slug} com 3–5 modelos`, (bySegment.get(slug) || 0) >= 3 && (bySegment.get(slug) || 0) <= 5, `n=${bySegment.get(slug)}`);
}

// Módulos elegíveis para os segmentos da loja (0057).
rows = await q(`SELECT code, eligible_segments FROM public.module_definitions WHERE code IN ('booking','catalog','orders','team')`);
const modules = new Map(rows.map((r) => [r.code, r.eligible_segments]));
check('booking elegível para barbearia', modules.get('booking')?.includes('barbearia'));
check('booking elegível para academias', modules.get('booking')?.includes('academias'));
check('catalog elegível para floricultura', modules.get('catalog')?.includes('floricultura'));
check('orders elegível para lojas-varejo', modules.get('orders')?.includes('lojas-varejo'));
check('team elegível para pet-shops', modules.get('team')?.includes('pet-shops'));

// Efeito de add-on: site de barbearia + agendamento ativo liga o módulo
// booking (source='addon') e registra site_addons com configuration;
// pausar desliga.
const user = (await q(`INSERT INTO public.profiles(email) VALUES ('barbearia@teste.local') RETURNING id`))[0];
const org = (await q(`INSERT INTO public.organizations(name, slug, owner_user_id) VALUES ('Barbearia Teste', 'barbearia-teste', $1) RETURNING id`, [user.id]))[0];
await q(`INSERT INTO public.organization_members(organization_id, user_id, role, status) VALUES ($1,$2,'owner','active')`, [org.id, user.id]);
const site = (await q(
  `INSERT INTO public.site_instances(organization_id, public_key, slug, business_name, segment_slug, template_slug, lifecycle_status)
   VALUES ($1, gen_random_uuid(),'barbearia-teste','Barbearia Teste','barbearia','barbearia-classica','active') RETURNING id`,
  [org.id],
))[0];
check('site nasce barbearia com modelo de barbearia', Boolean(site.id));

await q(`INSERT INTO public.site_addons(site_id, addon_code, status, configuration)
  VALUES ($1,'addon-agendamento','active',$2)`, [site.id, JSON.stringify({ modules: ['booking'], label: 'Agenda online ligada no seu site' })]);
await q(`INSERT INTO public.site_modules(site_id, module_code, enabled, source)
  SELECT $1, code, TRUE, 'addon' FROM public.module_definitions WHERE code='booking' AND active=TRUE
  ON CONFLICT (site_id, module_code) DO UPDATE SET enabled=TRUE, source='addon', updated_at=NOW()`, [site.id]);
rows = await q(`SELECT enabled, source FROM public.site_modules WHERE site_id=$1 AND module_code='booking'`, [site.id]);
check('efeito: agenda ligada pelo add-on', rows[0]?.enabled === true && rows[0]?.source === 'addon');
rows = await q(`SELECT status, configuration->>'label' AS label FROM public.site_addons WHERE site_id=$1 AND addon_code='addon-agendamento'`, [site.id]);
check('efeito registrado em site_addons', rows[0]?.status === 'active' && rows[0]?.label?.includes('Agenda online ligada'));

// Contrato aceita o plano 'salao' (CHECK corrigido na 0057).
const contract = (await q(
  `INSERT INTO public.commercial_plan_contracts(user_id, plan_id, plan_name, monthly_amount_cents, activation_amount_cents, status)
   VALUES ($1,'salao','Site de Salão',4900,19700,'active') RETURNING id`,
  [user.id],
))[0];
check('contrato aceita plano salao', Boolean(contract.id));

await q(`UPDATE public.site_modules SET enabled=FALSE, source='addon', updated_at=NOW() WHERE site_id=$1 AND module_code='booking'`, [site.id]);
await q(`UPDATE public.site_addons SET status='suspended', updated_at=NOW() WHERE site_id=$1 AND addon_code='addon-agendamento'`, [site.id]);
rows = await q(`SELECT enabled FROM public.site_modules WHERE site_id=$1 AND module_code='booking'`, [site.id]);
check('pausar desliga a agenda', rows[0]?.enabled === false);

console.log(`\n${passed} testes PG passaram.`);
