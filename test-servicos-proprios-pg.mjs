// Postgres real (PGlite): migração 0053 aplicada 2× (idempotência), seed
// dos 22 serviços próprios, constraint de item_type, ciclo de vida do
// pedido (briefing → produção → prévia → entregue), unicidade do ciclo
// mensal e preservação de edição do Admin.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const SRC = new URL('.', import.meta.url).pathname;
const db = new PGlite();

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); };

// Pré-requisitos mínimos: profiles + commercial_orders com a constraint
// antiga de item_type (para provar que a 0053 a amplia).
await db.exec(`
  CREATE TABLE public.profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT, name TEXT, role TEXT DEFAULT 'client');
  CREATE TABLE public.commercial_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, item_type TEXT, item_id TEXT,
    status TEXT DEFAULT 'pending', total_cents INTEGER, amount_cents INTEGER, currency TEXT DEFAULT 'BRL',
    created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT commercial_orders_item_type_check CHECK (item_type IN ('service', 'plan', 'partner_product'))
  );
`);

const migration0053 = readFileSync(`${SRC}/database/migrations/0053_servicos_proprios_fiverr.sql`, 'utf8');

// 1ª aplicação.
await db.exec(migration0053);
const afterFirst = await db.query(`
  SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE billing_type = 'recurring')::int AS recurring,
         COUNT(*) FILTER (WHERE billing_type = 'one_time')::int AS one_time,
         COUNT(*) FILTER (WHERE active)::int AS active
  FROM public.own_services
`);
const posts = (await db.query("SELECT monthly_cents, monthly_time_cost_cents, preview_kind FROM public.own_services WHERE slug = 'posts-instagram'")).rows[0];
const video = (await db.query("SELECT monthly_cents, one_time_price_cents, one_time_label FROM public.own_services WHERE slug = 'anuncio-video-curto'")).rows[0];
const bot = (await db.query("SELECT addon_code FROM public.own_services WHERE slug = 'bot-atendimento-whatsapp'")).rows[0];

// Edição do Admin entre as rodadas (preço dos posts).
await db.query("UPDATE public.own_services SET monthly_cents = 15900 WHERE slug = 'posts-instagram'");

// 2ª aplicação (idempotência).
await db.exec(migration0053);
const afterSecond = await db.query('SELECT COUNT(*)::int AS total FROM public.own_services');
const postsAfter = (await db.query("SELECT monthly_cents FROM public.own_services WHERE slug = 'posts-instagram'")).rows[0];

check('migração 0053 aplicada 2×: 22 serviços semeados, edição do Admin preservada', () => {
  assert.equal(afterFirst.rows[0].total, 22);
  assert.equal(afterFirst.rows[0].active, 22);
  assert.equal(afterFirst.rows[0].recurring, 10, '10 recorrentes (posts, gestão, reels, bot, cardápio, respostas, IA, lembretes, vídeo, planilha)');
  assert.equal(afterFirst.rows[0].one_time, 12, '12 únicos');
  assert.equal(Number(posts.monthly_cents), 14900);
  assert.equal(Number(posts.monthly_time_cost_cents), 6000);
  assert.equal(posts.preview_kind, 'posts-grid');
  assert.equal(Number(video.monthly_cents), 39900);
  assert.equal(Number(video.one_time_price_cents), 14990, 'vídeo avulso R$ 149,90');
  assert.equal(bot.addon_code, 'addon-bot-whatsapp', 'bot ligado ao add-on existente');
  assert.equal(afterSecond.rows[0].total, 22, 'sem duplicar na 2ª aplicação');
  assert.equal(Number(postsAfter.monthly_cents), 15900, 'edição do Admin preservada');
});

check('constraint de item_type aceita own_service e domain após a 0053', async () => {
  const user = (await db.query("INSERT INTO public.profiles (email, name) VALUES ('cliente@exemplo.com', 'Cliente Teste') RETURNING id")).rows[0];
  const order = await db.query(
    "INSERT INTO public.commercial_orders (user_id, item_type, item_id, total_cents) VALUES ($1, 'own_service', 'posts-instagram', 14900) RETURNING id",
    [user.id],
  );
  assert.ok(order.rows[0].id, 'pedido own_service aceito');
  const domainOrder = await db.query(
    "INSERT INTO public.commercial_orders (user_id, item_type, item_id, total_cents) VALUES ($1, 'domain', 'exemplo.com.br', 5990) RETURNING id",
    [user.id],
  );
  assert.ok(domainOrder.rows[0].id, 'pedido domain aceito');
  await assert.rejects(
    db.query("INSERT INTO public.commercial_orders (user_id, item_type, total_cents) VALUES ($1, 'invalido', 100)", [user.id]),
    /check/i,
    'item_type inválido continua bloqueado',
  );
});

// Ciclo de vida completo de um pedido único (tabela de preços) e de um
// recorrente (posts) com assinatura + ciclos.
const user = (await db.query("SELECT id FROM public.profiles WHERE email = 'cliente@exemplo.com'")).rows[0];
const priceTable = (await db.query("SELECT id FROM public.own_services WHERE slug = 'tabela-precos'")).rows[0];
const commercial = (await db.query(
  "INSERT INTO public.commercial_orders (user_id, item_type, item_id, total_cents, status) VALUES ($1, 'own_service', 'tabela-precos', 9990, 'paid') RETURNING id",
  [user.id],
)).rows[0];
const ownOrder = (await db.query(
  `INSERT INTO public.own_service_orders
     (user_id, own_service_id, commercial_order_id, service_name_snapshot, billing_type, price_cents, monthly_cents, total_cents, time_cost_cents, briefing, briefing_summary, status, payment_status, paid_at)
   VALUES ($1, $2, $3, 'Tabela de preços profissional', 'one_time', 9990, 0, 9990, 4000, '{"businessName":"Salão Bela"}'::jsonb, 'Nome do seu negócio: Salão Bela', 'briefing_recebido', 'pago', NOW())
   RETURNING id, public_code`,
  [user.id, priceTable.id, commercial.id],
)).rows[0];

await db.query("UPDATE public.own_service_orders SET status = 'em_producao' WHERE id = $1", [ownOrder.id]);
await db.query(
  `UPDATE public.own_service_orders
   SET status = 'previa_pronta', preview = '{"message":"Prévia pronta","links":[],"files":[{"name":"tabela.png","mime":"image/png","dataBase64":"aGVsbG8="}]}'::jsonb
   WHERE id = $1`,
  [ownOrder.id],
);
await db.query(
  `UPDATE public.own_service_orders
   SET status = 'ajuste_solicitado', adjustments_used = adjustments_used + 1,
       adjustment_notes = adjustment_notes || '[{"note":"Preço maior, por favor","at":"2026-12-20T20:00:00Z"}]'::jsonb
   WHERE id = $1`,
  [ownOrder.id],
);
await db.query("UPDATE public.own_service_orders SET status = 'em_producao' WHERE id = $1", [ownOrder.id]);
await db.query("UPDATE public.own_service_orders SET status = 'previa_pronta' WHERE id = $1", [ownOrder.id]);
await db.query("UPDATE public.own_service_orders SET status = 'previa_aprovada' WHERE id = $1", [ownOrder.id]);
await db.query(
  `UPDATE public.own_service_orders
   SET status = 'entregue', delivered_at = NOW(),
       delivery = '{"message":"Entrega final","links":[],"files":[{"name":"tabela.pdf","mime":"application/pdf","dataBase64":"aGVsbG8="}]}'::jsonb
   WHERE id = $1`,
  [ownOrder.id],
);
await db.query("UPDATE public.own_service_orders SET rating = 5, rating_comment = 'Ficou linda!' WHERE id = $1", [ownOrder.id]);
const finished = (await db.query('SELECT status, adjustments_used, rating, public_code FROM public.own_service_orders WHERE id = $1', [ownOrder.id])).rows[0];

check('pedido único: briefing → produção → prévia → ajuste → entregue → avaliação', () => {
  assert.equal(finished.status, 'entregue');
  assert.equal(Number(finished.adjustments_used), 1);
  assert.equal(Number(finished.rating), 5);
  assert.ok(/^SRV-/.test(finished.public_code), `código público SRV- (${finished.public_code})`);
});

check('status inválido é bloqueado pela CHECK do banco', async () => {
  await assert.rejects(
    db.query("UPDATE public.own_service_orders SET status = 'voando' WHERE id = $1", [ownOrder.id]),
    /check/i,
  );
  await assert.rejects(
    db.query("UPDATE public.own_service_orders SET rating = 9 WHERE id = $1", [ownOrder.id]),
    /check/i,
    'avaliação fora de 1–5 é bloqueada',
  );
});

// Recorrente: assinatura + ciclo 1 + ciclo 2 (unicidade por número).
const postsService = (await db.query("SELECT id FROM public.own_services WHERE slug = 'posts-instagram'")).rows[0];
const recurringOrder = (await db.query(
  `INSERT INTO public.own_service_orders
     (user_id, own_service_id, service_name_snapshot, billing_type, purchase_mode, price_cents, monthly_cents, total_cents, time_cost_cents, status, payment_status, paid_at)
   VALUES ($1, $2, 'Pacote de posts para Instagram', 'recurring', 'mensal', 0, 14900, 14900, 6000, 'briefing_recebido', 'pago', NOW())
   RETURNING id`,
  [user.id, postsService.id],
)).rows[0];
const subscription = (await db.query(
  `INSERT INTO public.own_service_subscriptions (user_id, order_id, own_service_id, status, monthly_cents)
   VALUES ($1, $2, $3, 'aguardando_autorizacao', 14900) RETURNING id`,
  [user.id, recurringOrder.id, postsService.id],
)).rows[0];
await db.query(
  `INSERT INTO public.own_service_cycles (subscription_id, order_id, user_id, cycle_number, period_start, period_end, status, payment_status)
   VALUES ($1, $2, $3, 1, NOW(), NOW() + INTERVAL '30 days', 'aguardando_producao', 'pago')`,
  [subscription.id, recurringOrder.id, user.id],
);
await db.query("UPDATE public.own_service_subscriptions SET status = 'ativa', current_period_start = NOW(), current_period_end = NOW() + INTERVAL '30 days' WHERE id = $1", [subscription.id]);
await db.query(
  `INSERT INTO public.own_service_cycles (subscription_id, order_id, user_id, cycle_number, period_start, period_end, status, payment_status)
   VALUES ($1, $2, $3, 2, NOW() + INTERVAL '30 days', NOW() + INTERVAL '60 days', 'aguardando_producao', 'pago')`,
  [subscription.id, recurringOrder.id, user.id],
);
const cycles = await db.query('SELECT cycle_number, status FROM public.own_service_cycles WHERE subscription_id = $1 ORDER BY cycle_number', [subscription.id]);

check('recorrente: assinatura ativa + ciclos mensais 1 e 2', () => {
  assert.equal(cycles.rows.length, 2);
  assert.equal(Number(cycles.rows[0].cycle_number), 1);
  assert.equal(Number(cycles.rows[1].cycle_number), 2);
});

check('ciclo duplicado (mesma assinatura + número) é bloqueado', async () => {
  await assert.rejects(
    db.query(
      `INSERT INTO public.own_service_cycles (subscription_id, order_id, user_id, cycle_number, period_start, period_end, status)
       VALUES ($1, $2, $3, 2, NOW(), NOW() + INTERVAL '30 days', 'aguardando_producao')`,
      [subscription.id, recurringOrder.id, user.id],
    ),
    /unique|duplicate/i,
  );
});

// Consulta do painel do cliente (mesmo JOIN das rotas) traz os 2 pedidos.
const myOrders = await db.query(
  `SELECT o.public_code, o.status, s.slug AS service_slug
   FROM public.own_service_orders o
   JOIN public.own_services s ON s.id = o.own_service_id
   WHERE o.user_id = $1 ORDER BY o.created_at`,
  [user.id],
);
check('consulta do painel: pedidos do cliente com serviço ligado', () => {
  assert.equal(myOrders.rows.length, 2);
  assert.equal(myOrders.rows[0].service_slug, 'tabela-precos');
  assert.equal(myOrders.rows[1].service_slug, 'posts-instagram');
});

console.log(`\n${passed} testes de Postgres passaram.`);
