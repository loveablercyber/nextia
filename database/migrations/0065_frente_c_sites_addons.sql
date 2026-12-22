-- 0065 — Frente C: sites/planos/add-ons + demo→ativação→painel.
-- Idempotente (reaplicada por ensureStoreSchema): nunca apaga dados nem
-- reverte edição do Admin fora dos reparos declarados abaixo.
-- Carências declaradas: autorização da mensalidade 7 dias após a ativação;
-- inadimplência (past_due) suspende site/add-ons após 7 dias sem pagar.

-- ===== 1) Entitlements por plano (Salão estava sem linhas: site pago nascia
-- sem contato/WhatsApp/páginas/mapa). Salão inclui agendamento (matriz
-- plan_features) e relatórios básicos; blog/SEO/loja seguem add-on.
INSERT INTO public.plan_module_entitlements(plan_id,module_code,enabled)
SELECT 'salao',code,TRUE FROM public.module_definitions
WHERE code IN ('site-pages','contact-form','whatsapp','gallery','analytics','inbox','booking','team','maps')
ON CONFLICT(plan_id,module_code) DO UPDATE SET enabled=TRUE;
INSERT INTO public.plan_module_entitlements(plan_id,module_code,enabled)
SELECT 'salao',code,FALSE FROM public.module_definitions
WHERE code IN ('blog','seo','catalog','orders')
ON CONFLICT(plan_id,module_code) DO NOTHING;
INSERT INTO public.plan_module_entitlements(plan_id,module_code,enabled)
SELECT 'start',code,TRUE FROM public.module_definitions
WHERE code IN ('site-pages','contact-form','whatsapp','maps','inbox','analytics')
ON CONFLICT(plan_id,module_code) DO UPDATE SET enabled=TRUE;
INSERT INTO public.plan_module_entitlements(plan_id,module_code,enabled)
SELECT 'pro',code,TRUE FROM public.module_definitions
WHERE code IN ('site-pages','contact-form','whatsapp','gallery','blog','analytics','seo','inbox','maps','team')
ON CONFLICT(plan_id,module_code) DO UPDATE SET enabled=TRUE;
INSERT INTO public.plan_module_entitlements(plan_id,module_code,enabled)
SELECT 'business',code,TRUE FROM public.module_definitions
ON CONFLICT(plan_id,module_code) DO UPDATE SET enabled=TRUE;

-- Reparo dos sites já pagos: módulos do plano ligados (respeita desligamento
-- manual registrado em configuration.manual='off').
INSERT INTO public.site_modules(site_id,module_code,enabled,source)
SELECT si.id,e.module_code,TRUE,'plan'
FROM public.site_instances si
JOIN public.plan_module_entitlements e ON e.plan_id=si.selected_plan_id AND e.enabled=TRUE
WHERE si.lifecycle_status IN ('active','past_due','suspended')
ON CONFLICT(site_id,module_code) DO UPDATE SET
  enabled=CASE WHEN public.site_modules.configuration->>'manual'='off' THEN FALSE ELSE TRUE END,
  source=CASE WHEN public.site_modules.enabled=TRUE AND public.site_modules.source='addon' THEN 'addon' ELSE 'plan' END,
  updated_at=NOW();

-- Relatórios básicos fazem parte de todos os planos (analytics não é mais
-- refém do add-on de segurança).
UPDATE public.plan_features SET included=TRUE, note='Básico', updated_at=NOW()
WHERE feature_key='relatorio-mensal' AND plan_id IN ('salao','start') AND included=FALSE;

-- ===== 2) Contratos: carência, suspensão, cancelamento executado, sync MP
-- e separação ativação × avulsos.
ALTER TABLE public.commercial_plan_contracts
  ADD COLUMN IF NOT EXISTS grace_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_effective_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_executed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_executed_by UUID,
  ADD COLUMN IF NOT EXISTS mp_sync_status TEXT,
  ADD COLUMN IF NOT EXISTS mp_sync_error TEXT,
  ADD COLUMN IF NOT EXISTS mp_sync_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS activation_plan_cents INTEGER,
  ADD COLUMN IF NOT EXISTS one_time_addons_cents INTEGER;
UPDATE public.commercial_plan_contracts
SET grace_until=COALESCE(grace_until, created_at + INTERVAL '7 days')
WHERE status='subscription_pending' AND grace_until IS NULL;

-- ===== 3) Add-ons do cliente: aguardando autorização / suspenso por
-- inadimplência, assinatura própria (avulso mensal) e crédito de avulso.
ALTER TABLE public.client_addons
  ADD COLUMN IF NOT EXISTS subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS subscription_checkout_url TEXT,
  ADD COLUMN IF NOT EXISTS authorized_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_billing_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS credit_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_status TEXT,
  ADD COLUMN IF NOT EXISTS mp_sync_status TEXT;
ALTER TABLE public.client_addons DROP CONSTRAINT IF EXISTS client_addons_status_check;
ALTER TABLE public.client_addons ADD CONSTRAINT client_addons_status_check
  CHECK (status IN ('pendente','aguardando_autorizacao','active','paused','suspenso','cancelled'));
DROP INDEX IF EXISTS public.client_addons_user_code_open_idx;
CREATE UNIQUE INDEX IF NOT EXISTS client_addons_user_code_open_idx
  ON public.client_addons (user_id, addon_code)
  WHERE status IN ('pendente','aguardando_autorizacao','active','paused','suspenso');

-- ===== 4) Agendamento real do site.
CREATE TABLE IF NOT EXISTS public.site_booking_settings (
  site_id UUID PRIMARY KEY REFERENCES public.site_instances(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  slot_minutes INTEGER NOT NULL DEFAULT 60 CHECK (slot_minutes BETWEEN 10 AND 480),
  buffer_minutes INTEGER NOT NULL DEFAULT 0 CHECK (buffer_minutes BETWEEN 0 AND 240),
  advance_days INTEGER NOT NULL DEFAULT 30 CHECK (advance_days BETWEEN 1 AND 180),
  services JSONB NOT NULL DEFAULT '[]'::jsonb,
  professionals JSONB NOT NULL DEFAULT '[]'::jsonb,
  weekly_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.site_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_instances(id) ON DELETE CASCADE,
  public_code TEXT NOT NULL UNIQUE,
  service_name TEXT NOT NULL,
  professional_name TEXT NOT NULL DEFAULT '',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  customer_phone TEXT,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','confirmed','cancelled','completed','no_show')),
  source TEXT NOT NULL DEFAULT 'site',
  rescheduled_from UUID REFERENCES public.site_appointments(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS site_appointments_site_starts_idx
  ON public.site_appointments(site_id, starts_at);
CREATE UNIQUE INDEX IF NOT EXISTS site_appointments_no_double_booking_idx
  ON public.site_appointments(site_id, professional_name, starts_at)
  WHERE status IN ('pending','confirmed');

-- ===== 5) Fila Admin de solicitações de add-on de serviço.
CREATE TABLE IF NOT EXISTS public.addon_service_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  site_id UUID REFERENCES public.site_instances(id) ON DELETE SET NULL,
  client_addon_id UUID REFERENCES public.client_addons(id) ON DELETE SET NULL,
  addon_code TEXT NOT NULL,
  request_type TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'solicitado'
    CHECK (status IN ('solicitado','em_producao','aguardando_cliente','entregue','cancelado')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('baixa','normal','alta')),
  due_at TIMESTAMPTZ,
  assigned_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  delivery_note TEXT,
  delivery_url TEXT,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS addon_service_requests_queue_idx
  ON public.addon_service_requests(status, due_at, created_at);
CREATE INDEX IF NOT EXISTS addon_service_requests_user_idx
  ON public.addon_service_requests(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS addon_service_requests_open_addon_idx
  ON public.addon_service_requests(client_addon_id)
  WHERE client_addon_id IS NOT NULL AND status <> 'cancelado';

-- ===== 6) Blog e página extra com conteúdo real do cliente.
CREATE TABLE IF NOT EXISTS public.site_blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_instances(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (site_id, slug)
);
CREATE TABLE IF NOT EXISTS public.site_custom_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_instances(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (site_id, slug)
);

-- ===== 7) Subdomínio ligado ao site + avisos de ciclo de vida (dedupe).
ALTER TABLE public.client_domains
  ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES public.site_instances(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS client_domains_site_idx ON public.client_domains(site_id)
  WHERE site_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.site_lifecycle_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID REFERENCES public.site_instances(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  notice_key TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, notice_key)
);

-- ===== 8) Descrições honestas dos add-ons que eram só flag (só troca o
-- texto antigo exato; edição do Admin não é revertida).
UPDATE public.commercial_addons
SET description='Atendimento assistido no WhatsApp: nossa equipe configura as respostas automáticas no seu número e você acompanha a entrega no painel.'
WHERE code='addon-bot-whatsapp'
  AND description='Respostas automáticas e atendimento inicial no WhatsApp do seu negócio, 24 horas por dia.';
UPDATE public.commercial_addons
SET description='Loja virtual provisionada no seu painel Minha loja (produtos, pedidos e pagamento) e ligada ao seu site.'
WHERE code='addon-loja-virtual'
  AND description='Venda produtos com catálogo, carrinho e pagamento online dentro do seu site.';
UPDATE public.commercial_addons
SET description='Blog com editor no seu painel: publique artigos e eles aparecem no seu site.'
WHERE code='addon-blog'
  AND description='Blog no site para publicar dicas e atrair clientes pelo Google.';
UPDATE public.commercial_addons
SET description='Backups do conteúdo do seu site com restauração no painel e monitoramento de disponibilidade.'
WHERE code='addon-seguranca-extra'
  AND description='Monitoramento, backups reforçados e proteção extra contra ataques.';
UPDATE public.commercial_addons
SET description='Clientes agendam horários reais pelo seu site; você configura serviços, profissionais e horários e gerencia tudo no painel.'
WHERE code='addon-agendamento'
  AND description='Clientes agendam horários sozinhos, com confirmação automática.';
