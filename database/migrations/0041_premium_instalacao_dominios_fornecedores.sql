-- Requisitos do Antonio (20/12/2026, 11:02):
-- 1) Modelo Premium com duas formas de compra: "Modelo + instalação Nextia"
--    (licença + taxa de instalação configurável) e "Só o modelo" (licença do
--    projeto entregue para o cliente instalar). Margin Guard nos dois modos.
-- 2) Subdomínio Nextia + domínio próprio (registro assistido na fase 1, DNS,
--    SSL automático, renovação com aviso).
-- 3) Ciclo de vida: snapshots do conteúdo do site (backup/restauração),
--    add-ons de suporte de instalação e migração de site existente.
-- 4) Cadastro unificado de fornecedores (método de captação padronizado:
--    imagem local via canais oficiais + texto próprio + custo + margem;
--    venda no checkout Nextia; compra sob demanda com etapa registrada).

ALTER TABLE public.partner_products
  ADD COLUMN IF NOT EXISTS install_fee_cents INTEGER NOT NULL DEFAULT 19900 CHECK (install_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS install_fee_percent NUMERIC NOT NULL DEFAULT 0 CHECK (install_fee_percent >= 0);

UPDATE public.partner_products
SET install_fee_cents = 19900, updated_at = NOW()
WHERE source IS NOT NULL AND install_fee_cents = 19900;

ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS purchase_mode TEXT CHECK (purchase_mode IN ('com-instalacao', 'so-modelo')),
  ADD COLUMN IF NOT EXISTS purchase_status TEXT CHECK (purchase_status IN ('pendente', 'comprado', 'entregue')),
  ADD COLUMN IF NOT EXISTS purchase_ref TEXT,
  ADD COLUMN IF NOT EXISTS purchase_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS purchase_note TEXT;

-- A etapa de compra passa a valer para todos os fornecedores; os campos
-- license_* dos modelos premium são espelhados para purchase_*.
UPDATE public.supplier_orders
SET purchase_status = CASE license_status WHEN 'comprada' THEN 'comprado' WHEN 'entregue' THEN 'entregue' WHEN 'pendente' THEN 'pendente' ELSE purchase_status END,
    purchase_ref = COALESCE(purchase_ref, license_order_ref),
    purchase_at = COALESCE(purchase_at, license_purchased_at),
    purchase_note = COALESCE(purchase_note, license_note)
WHERE license_status IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency IN ('BRL', 'USD')),
  avg_lead_days INTEGER NOT NULL DEFAULT 5 CHECK (avg_lead_days >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS suppliers_source_key ON public.suppliers (source);

INSERT INTO public.suppliers (name, source, currency, avg_lead_days, active, notes)
VALUES
  ('TemplateMonster', 'templatemonster', 'USD', 1, TRUE, 'Licenças de modelos por projeto; imagem/screenshot do produto adquirido, texto próprio.'),
  ('AtualCard', 'atualcard', 'BRL', 5, TRUE, 'Gráfica revendedor PJ; catálogo oficial de revendedor.'),
  ('Montink', 'montink', 'BRL', 7, TRUE, 'Print on demand; catálogo oficial da plataforma.'),
  ('Uma Penca', 'umapenca', 'BRL', 7, TRUE, 'Print on demand; catálogo oficial da plataforma.'),
  ('CodeCanyon', 'codecanyon', 'USD', 1, FALSE, 'Fonte futura de modelos/scripts — inativa até ativação no Admin.'),
  ('ThemeForest', 'themeforest', 'USD', 1, FALSE, 'Fonte futura de temas — inativa até ativação no Admin.')
ON CONFLICT (source) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.client_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  supplier_order_id UUID,
  subdomain TEXT NOT NULL,
  custom_domain TEXT,
  domain_status TEXT NOT NULL DEFAULT 'subdominio_ativo'
    CHECK (domain_status IN ('subdominio_ativo', 'registrando', 'dns_propagando', 'ativo', 'erro')),
  ssl_status TEXT NOT NULL DEFAULT 'automatico' CHECK (ssl_status IN ('automatico', 'pendente', 'erro')),
  registrar_ref TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  renewal_notice_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS client_domains_subdomain_key ON public.client_domains (subdomain);
CREATE UNIQUE INDEX IF NOT EXISTS client_domains_custom_domain_key
  ON public.client_domains (custom_domain) WHERE custom_domain IS NOT NULL;
CREATE INDEX IF NOT EXISTS client_domains_user_idx ON public.client_domains (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.site_content_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT,
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS site_content_snapshots_user_idx
  ON public.site_content_snapshots (user_id, created_at DESC);

-- Add-ons do ciclo de vida (suporte de instalação avulso e migração).
INSERT INTO public.commercial_addons
  (code, name, description, amount_cents, billing_cycle, service_slug, active, cost_cents, icon_name, sort_order, eligible_segments)
VALUES
  ('addon-suporte-instalacao', 'Suporte de instalação do modelo', 'Acompanhamento técnico para você instalar o modelo premium por conta própria, com janela de suporte pós-entrega.', 9900, 'one_time', 'sites-prontos', TRUE, 3000, 'wrench', 210, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-migracao-site', 'Migração de site existente', 'Trazemos seu site atual para a Nextia: conteúdo, páginas e redirecionamentos, sem perder o que já funciona.', 29900, 'one_time', 'sites-prontos', TRUE, 10000, 'globe', 220, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias'])
ON CONFLICT (code) DO NOTHING;
