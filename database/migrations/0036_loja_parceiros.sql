-- Loja Nextia (parceiros): produtos vendidos por fornecedores parceiros
-- (gráfica, personalizados sob demanda e modelos premium), pedidos de
-- fornecedor com acompanhamento e margem, e pedidos comerciais do tipo
-- 'partner_product' pagos pelo fluxo existente do Mercado Pago.
-- Migração idempotente: também aplicada por ensureStoreSchema() em server.js.

CREATE SEQUENCE IF NOT EXISTS public.supplier_orders_public_code_seq;

CREATE TABLE IF NOT EXISTS public.partner_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('grafica', 'personalizados', 'modelos')),
  description TEXT NOT NULL DEFAULT '',
  sale_price_cents INTEGER NOT NULL CHECK (sale_price_cents > 0),
  cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  supplier TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  delivery_days INTEGER NOT NULL DEFAULT 0 CHECK (delivery_days >= 0),
  kind TEXT NOT NULL DEFAULT 'produto' CHECK (kind IN ('produto', 'servico')),
  recurring BOOLEAN NOT NULL DEFAULT FALSE,
  badge TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS partner_products_active_order_idx
  ON public.partner_products (active, sort_order, name);
CREATE INDEX IF NOT EXISTS partner_products_category_idx
  ON public.partner_products (category, active, sort_order);

CREATE TABLE IF NOT EXISTS public.supplier_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code TEXT NOT NULL UNIQUE
    DEFAULT ('LOJA-' || lpad(nextval('public.supplier_orders_public_code_seq')::text, 4, '0')),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  partner_product_id UUID NOT NULL REFERENCES public.partner_products(id) ON DELETE RESTRICT,
  commercial_order_id UUID NOT NULL UNIQUE REFERENCES public.commercial_orders(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  sale_price_cents INTEGER NOT NULL CHECK (sale_price_cents >= 0),
  cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  customer_name TEXT NOT NULL DEFAULT '',
  delivery_address JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento'
    CHECK (status IN ('aguardando_pagamento', 'recebido', 'repassado', 'producao', 'enviado', 'entregue', 'cancelado')),
  payment_status TEXT NOT NULL DEFAULT 'aguardando'
    CHECK (payment_status IN ('aguardando', 'pago', 'falhou')),
  tracking_code TEXT,
  supplier_reference TEXT,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS supplier_orders_user_created_idx
  ON public.supplier_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS supplier_orders_status_created_idx
  ON public.supplier_orders (status, created_at DESC);

-- Pedidos comerciais da loja usam as mesmas colunas de total/moeda dos demais.
ALTER TABLE public.commercial_orders
  ADD COLUMN IF NOT EXISTS subtotal_cents INTEGER,
  ADD COLUMN IF NOT EXISTS total_cents INTEGER,
  ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'BRL';

UPDATE public.commercial_orders
SET subtotal_cents = COALESCE(subtotal_cents, amount_cents),
    total_cents = COALESCE(total_cents, amount_cents)
WHERE subtotal_cents IS NULL OR total_cents IS NULL;

-- item_type passa a aceitar 'partner_product'. Descobre a constraint CHECK
-- atual de item_type (nome varia conforme a origem da tabela) e recria com
-- nome conhecido; sem efeito se 'partner_product' já estiver aceito.
DO $$
DECLARE
  constraint_record RECORD;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.commercial_orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%item_type%'
      AND pg_get_constraintdef(oid) ILIKE '%partner_product%'
  ) THEN
    FOR constraint_record IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.commercial_orders'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%item_type%'
    LOOP
      EXECUTE format('ALTER TABLE public.commercial_orders DROP CONSTRAINT %I', constraint_record.conname);
    END LOOP;
    ALTER TABLE public.commercial_orders
      ADD CONSTRAINT commercial_orders_item_type_check
      CHECK (item_type IN ('service', 'plan', 'partner_product'));
  END IF;
END $$;

-- Catálogo inicial da loja (fotos em public/loja/*.jpg).
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url, delivery_days, kind, recurring, badge, sort_order)
VALUES
  ('cartoes-visita-100', 'Cartões de visita (100 un.)', 'grafica', 'Sua marca na mão da cliente, com a mesma cara do seu site.', 3990, 1900, 'AtualCard', '/loja/cartoes.jpg', 5, 'produto', FALSE, 'Produção parceira · entrega discreta', 10),
  ('panfletos-500', 'Panfletos (500 un.)', 'grafica', 'Divulgação do bairro com preço fechado.', 8990, 2900, 'AtualCard', '/loja/panfletos.jpg', 5, 'produto', FALSE, NULL, 20),
  ('banner-lona', 'Banner / lona personalizada (m²)', 'grafica', 'Fachada e promoções com acabamento profissional.', 7990, 4500, 'AtualCard', '/loja/banner.jpg', 6, 'produto', FALSE, NULL, 30),
  ('uniforme-salao', 'Uniforme do salão (camiseta)', 'personalizados', 'Equipe uniformizada com a sua logo, sem estoque.', 5990, 3200, 'Print on demand', '/loja/uniforme.jpg', 7, 'produto', FALSE, NULL, 40),
  ('caneca-personalizada', 'Caneca personalizada', 'personalizados', 'Brinde e café da cliente com a sua marca.', 3490, 1500, 'Print on demand', '/loja/caneca.jpg', 7, 'produto', FALSE, NULL, 50),
  ('ecobag-personalizada', 'Ecobag personalizada', 'personalizados', 'A cliente sai com a sua marca no ombro.', 2990, 1200, 'Print on demand', '/loja/ecobag.jpg', 7, 'produto', FALSE, NULL, 60),
  ('modelo-premium-salao', 'Modelo premium de salão', 'modelos', 'Visual de outro nível, adaptado ao seu negócio.', 14900, 0, 'Nextia (licença)', '/loja/premium.jpg', 0, 'servico', TRUE, NULL, 70),
  ('modelo-premium-barbearia', 'Modelo premium de barbearia', 'modelos', 'Visual de outro nível, adaptado ao seu negócio.', 14900, 0, 'Nextia (licença)', '/loja/premium.jpg', 0, 'servico', TRUE, NULL, 80)
ON CONFLICT (slug) DO NOTHING;
