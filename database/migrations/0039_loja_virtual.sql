-- Loja Virtual Nextia (multi-loja) + Carteira Digital com ledger e split.
-- Migração idempotente (0039): também aplicada por ensureLojaVirtualSchema()
-- em loja-virtual-api.js. Seeds usam ON CONFLICT DO NOTHING / NOT EXISTS
-- para preservar edições feitas pelo Admin após a primeira aplicação.
--
-- Modelo financeiro desta fase: o comprador paga na conta Mercado Pago da
-- Nextia (recebimento centralizado, mesmo webhook /api/commerce/webhook);
-- a taxa da plataforma é registrada no ledger (store_wallet_entries) e o
-- líquido do lojista fica "pendente" até release_at (paid_at + release_days).
-- O saque Pix é solicitado pelo lojista e aprovado/pago manualmente no Admin.
-- Evolução futura: split automático via Mercado Pago Marketplace.

-- ===== Tipos de negócio da loja virtual =====
CREATE TABLE IF NOT EXISTS public.virtual_store_types (
  slug TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  icon_name TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.virtual_store_types (slug, label, icon_name, sort_order)
VALUES
  ('moda-vestuario', 'Moda & Vestuário', 'shirt', 10),
  ('beleza-cosmeticos', 'Beleza & Cosméticos', 'sparkles', 20),
  ('alimentos-delivery', 'Alimentos & Delivery', 'utensils', 30),
  ('artesanato-presentes', 'Artesanato & Presentes', 'gift', 40),
  ('acessorios-eletronicos', 'Acessórios & Eletrônicos', 'smartphone', 50),
  ('pet-shop', 'Pet Shop', 'paw-print', 60)
ON CONFLICT (slug) DO NOTHING;

-- ===== Modelos visuais (templates) por tipo: 3 por tipo =====
CREATE TABLE IF NOT EXISTS public.virtual_store_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  business_type TEXT NOT NULL REFERENCES public.virtual_store_types(slug) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  palette JSONB NOT NULL DEFAULT '{}'::jsonb,
  card_layout TEXT NOT NULL DEFAULT 'grade' CHECK (card_layout IN ('grade', 'lista', 'destaque', 'mosaico')),
  icon_set TEXT NOT NULL DEFAULT 'padrao',
  hero_style TEXT NOT NULL DEFAULT 'simples',
  cover_photo_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS virtual_store_templates_type_idx
  ON public.virtual_store_templates (business_type, active, sort_order);

INSERT INTO public.virtual_store_templates
  (slug, business_type, name, description, palette, card_layout, icon_set, hero_style, cover_photo_url, sort_order)
VALUES
  -- Moda & Vestuário
  ('moda-boutique-elegante', 'moda-vestuario', 'Boutique Elegante', 'Vitrine refinada com fotos grandes e destaque para coleções.', '{"primary":"#1F2937","accent":"#C9A227","background":"#FAF7F2","text":"#1F2937"}'::jsonb, 'destaque', 'elegante', 'editorial', '', 10),
  ('moda-street-urbano', 'moda-vestuario', 'Street Urbano', 'Visual jovem e direto, com grade densa de produtos.', '{"primary":"#111827","accent":"#F97316","background":"#FFFFFF","text":"#111827"}'::jsonb, 'grade', 'urbano', 'impacto', '', 20),
  ('moda-minimal-fashion', 'moda-vestuario', 'Minimal Fashion', 'Layout limpo em mosaico, foco total no produto.', '{"primary":"#374151","accent":"#9CA3AF","background":"#F9FAFB","text":"#111827"}'::jsonb, 'mosaico', 'minimal', 'limpo', '', 30),
  -- Beleza & Cosméticos
  ('beleza-glow-premium', 'beleza-cosmeticos', 'Glow Premium', 'Beleza premium com destaques e kits em evidência.', '{"primary":"#831843","accent":"#EC4899","background":"#FFF7FB","text":"#500724"}'::jsonb, 'destaque', 'glow', 'editorial', '', 10),
  ('beleza-natural-clean', 'beleza-cosmeticos', 'Natural Clean', 'Estética natural e leve, ideal para skincare e orgânicos.', '{"primary":"#166534","accent":"#84CC16","background":"#F7FEE7","text":"#14532D"}'::jsonb, 'grade', 'natural', 'limpo', '', 20),
  ('beleza-salon-pro', 'beleza-cosmeticos', 'Salon Pro', 'Lista prática para salões e linhas profissionais.', '{"primary":"#581C87","accent":"#A855F7","background":"#FAF5FF","text":"#3B0764"}'::jsonb, 'lista', 'salon', 'simples', '', 30),
  -- Alimentos & Delivery
  ('alimentos-cardapio-vivo', 'alimentos-delivery', 'Cardápio Vivo', 'Cardápio em lista com fotos apetitosas e pedido rápido.', '{"primary":"#9A3412","accent":"#EA580C","background":"#FFF7ED","text":"#431407"}'::jsonb, 'lista', 'sabor', 'impacto', '', 10),
  ('alimentos-gourmet-mesa', 'alimentos-delivery', 'Gourmet à Mesa', 'Destaques gourmet para restaurantes e empórios.', '{"primary":"#713F12","accent":"#CA8A04","background":"#FEFCE8","text":"#422006"}'::jsonb, 'destaque', 'gourmet', 'editorial', '', 20),
  ('alimentos-lanche-rapido', 'alimentos-delivery', 'Lanche Rápido', 'Grade ágil para lanchonetes e delivery de bairro.', '{"primary":"#991B1B","accent":"#F59E0B","background":"#FFFBEB","text":"#450A0A"}'::jsonb, 'grade', 'fast', 'impacto', '', 30),
  -- Artesanato & Presentes
  ('artesanato-feito-a-mao', 'artesanato-presentes', 'Feito à Mão', 'Mosaico acolhedor que valoriza o trabalho artesanal.', '{"primary":"#7C2D12","accent":"#D97706","background":"#FFFBEB","text":"#431407"}'::jsonb, 'mosaico', 'artesanal', 'acolhedor', '', 10),
  ('artesanato-presente-perfeito', 'artesanato-presentes', 'Presente Perfeito', 'Destaques para datas especiais e kits presenteáveis.', '{"primary":"#9D174D","accent":"#F472B6","background":"#FDF2F8","text":"#500724"}'::jsonb, 'destaque', 'presente', 'festivo', '', 20),
  ('artesanato-atelie-claro', 'artesanato-presentes', 'Ateliê Claro', 'Grade clara e organizada para ateliês e papelarias.', '{"primary":"#0F766E","accent":"#2DD4BF","background":"#F0FDF9","text":"#042F2E"}'::jsonb, 'grade', 'atelie', 'limpo', '', 30),
  -- Acessórios & Eletrônicos
  ('tech-store-pro', 'acessorios-eletronicos', 'Tech Store Pro', 'Grade técnica com comparativos e especificações.', '{"primary":"#1E3A8A","accent":"#38BDF8","background":"#EFF6FF","text":"#172554"}'::jsonb, 'grade', 'tech', 'impacto', '', 10),
  ('tech-gadgets-lista', 'acessorios-eletronicos', 'Gadgets em Lista', 'Lista detalhada para acessórios e periféricos.', '{"primary":"#111827","accent":"#22C55E","background":"#F9FAFB","text":"#030712"}'::jsonb, 'lista', 'tech', 'simples', '', 20),
  ('tech-lancamentos', 'acessorios-eletronicos', 'Lançamentos', 'Destaques para novidades e produtos em promoção.', '{"primary":"#312E81","accent":"#818CF8","background":"#EEF2FF","text":"#1E1B4B"}'::jsonb, 'destaque', 'tech', 'editorial', '', 30),
  -- Pet Shop
  ('pet-amigo-fiel', 'pet-shop', 'Amigo Fiel', 'Grade simpática para rações, brinquedos e acessórios.', '{"primary":"#3F6212","accent":"#FACC15","background":"#FEFCE8","text":"#1A2E05"}'::jsonb, 'grade', 'pet', 'acolhedor', '', 10),
  ('pet-banho-e-tosa', 'pet-shop', 'Banho & Tosa', 'Lista de produtos e serviços de cuidado pet.', '{"primary":"#155E75","accent":"#22D3EE","background":"#ECFEFF","text":"#083344"}'::jsonb, 'lista', 'pet', 'simples', '', 20),
  ('pet-premium-care', 'pet-shop', 'Premium Care', 'Destaques premium para linhas naturais e importadas.', '{"primary":"#713F12","accent":"#F59E0B","background":"#FFFBEB","text":"#422006"}'::jsonb, 'destaque', 'pet', 'editorial', '', 30)
ON CONFLICT (slug) DO NOTHING;

-- ===== Lojas virtuais dos clientes =====
CREATE TABLE IF NOT EXISTS public.virtual_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  business_type TEXT NOT NULL REFERENCES public.virtual_store_types(slug) ON DELETE RESTRICT,
  template_slug TEXT,
  logo_url TEXT NOT NULL DEFAULT '',
  colors JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT NOT NULL DEFAULT '',
  delivery_config JSONB NOT NULL DEFAULT '{"deliveryFeeCents":0,"freeAboveCents":null,"pickupEnabled":true,"hours":""}'::jsonb,
  pix_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS virtual_stores_owner_idx
  ON public.virtual_stores (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS virtual_stores_type_idx
  ON public.virtual_stores (business_type, status);

-- ===== Categorias e produtos =====
CREATE TABLE IF NOT EXISTS public.store_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, slug)
);

-- variations: [{name, options:[{label, priceDeltaCents, stock}]}]
-- stock da opção pode ser NULL (sem controle por variação; vale o do produto).
CREATE TABLE IF NOT EXISTS public.store_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.store_categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  photo_url TEXT NOT NULL DEFAULT '',
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  variations JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, slug)
);

CREATE INDEX IF NOT EXISTS store_products_store_idx
  ON public.store_products (store_id, active, sort_order, name);
CREATE INDEX IF NOT EXISTS store_products_category_idx
  ON public.store_products (category_id) WHERE category_id IS NOT NULL;

-- ===== Endereços e favoritos do comprador =====
CREATE TABLE IF NOT EXISTS public.store_customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  address JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS store_customer_addresses_user_idx
  ON public.store_customer_addresses (user_id, is_default DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_favorites (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, product_id)
);

-- ===== Cupons da loja (add-on 'cupons') =====
CREATE TABLE IF NOT EXISTS public.store_coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  value INTEGER NOT NULL CHECK (value > 0),
  min_order_cents INTEGER NOT NULL DEFAULT 0 CHECK (min_order_cents >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, code)
);

-- ===== Add-ons por loja =====
-- Codes: 'cupons', 'frete-gratis', 'recuperacao-carrinho', 'bot-whatsapp'.
-- 'frete-gratis' é configuração gratuita (config.freeAboveCents); os demais
-- exigem o add-on comercial correspondente ativo em client_addons.
CREATE TABLE IF NOT EXISTS public.virtual_store_addons (
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE CASCADE,
  addon_code TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (store_id, addon_code)
);

-- Add-ons comerciais da loja virtual (vendáveis em /api/catalog/addons:
-- service_slug 'lojas-virtuais' + segmentos elegíveis, mesmo padrão da 0037).
ALTER TABLE public.commercial_addons
  ADD COLUMN IF NOT EXISTS cost_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS icon_name TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eligible_segments TEXT[] NOT NULL DEFAULT '{}';

INSERT INTO public.commercial_addons
  (code, name, description, amount_cents, billing_cycle, service_slug, active, cost_cents, icon_name, sort_order, eligible_segments)
VALUES
  ('addon-loja-cupons', 'Cupons de desconto da loja', 'Crie cupons percentuais ou de valor fixo para atrair e fidelizar clientes da sua loja virtual.', 1900, 'monthly', 'lojas-virtuais', TRUE, 500, 'ticket-percent', 110, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-loja-recuperacao', 'Recuperação de carrinho', 'Lembretes automáticos para clientes que montaram o carrinho e não finalizaram a compra.', 2900, 'monthly', 'lojas-virtuais', TRUE, 800, 'shopping-cart', 120, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-loja-bot-whatsapp', 'Bot de WhatsApp da loja', 'Atendimento automático no WhatsApp da loja: dúvidas, status do pedido e avisos de envio.', 4900, 'monthly', 'lojas-virtuais', TRUE, 1500, 'message-circle', 130, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias'])
ON CONFLICT (code) DO NOTHING;

-- ===== Pedidos da loja virtual =====
CREATE SEQUENCE IF NOT EXISTS public.virtual_store_orders_code_seq;

CREATE TABLE IF NOT EXISTS public.virtual_store_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code TEXT NOT NULL UNIQUE DEFAULT ('LV-' || lpad(nextval('public.virtual_store_orders_code_seq')::text, 6, '0')),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE RESTRICT,
  buyer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  commercial_order_id UUID UNIQUE REFERENCES public.commercial_orders(id) ON DELETE SET NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  delivery_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_cents >= 0),
  discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  coupon_code TEXT,
  delivery JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento'
    CHECK (status IN ('aguardando_pagamento', 'recebido', 'separando', 'enviado', 'entregue', 'cancelado')),
  payment_status TEXT NOT NULL DEFAULT 'aguardando'
    CHECK (payment_status IN ('aguardando', 'pago', 'estornado', 'falhou')),
  tracking_code TEXT,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  fee_percent NUMERIC,
  fee_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL DEFAULT 0,
  paid_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS virtual_store_orders_store_idx
  ON public.virtual_store_orders (store_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS virtual_store_orders_buyer_idx
  ON public.virtual_store_orders (buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS virtual_store_orders_pending_idx
  ON public.virtual_store_orders (status, created_at) WHERE status = 'aguardando_pagamento';

-- ===== Carteira digital: ledger e saques =====
-- amount_cents com sinal: venda +, taxa -, estorno -, estorno_taxa +, saque -.
-- status 'pendente' com release_at futuro = aguardando liberação;
-- 'liberado' (ou pendente vencido) compõe o saldo disponível.
CREATE TABLE IF NOT EXISTS public.store_wallet_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE RESTRICT,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES public.virtual_store_orders(id) ON DELETE SET NULL,
  withdrawal_id UUID,
  type TEXT NOT NULL CHECK (type IN ('venda', 'taxa', 'estorno', 'estorno_taxa', 'saque', 'ajuste')),
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'liberado', 'estornado')),
  release_at TIMESTAMPTZ,
  description TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS store_wallet_entries_store_idx
  ON public.store_wallet_entries (store_id, status, release_at);
CREATE INDEX IF NOT EXISTS store_wallet_entries_order_idx
  ON public.store_wallet_entries (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS store_wallet_entries_owner_idx
  ON public.store_wallet_entries (owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE RESTRICT,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  pix_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'solicitado' CHECK (status IN ('solicitado', 'aprovado', 'pago', 'recusado')),
  admin_note TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS store_withdrawals_store_idx
  ON public.store_withdrawals (store_id, status, requested_at DESC);
CREATE INDEX IF NOT EXISTS store_withdrawals_status_idx
  ON public.store_withdrawals (status, requested_at);

-- FK do ledger para o saque (criada depois das duas tabelas).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'store_wallet_entries_withdrawal_fk'
  ) THEN
    ALTER TABLE public.store_wallet_entries
      ADD CONSTRAINT store_wallet_entries_withdrawal_fk
      FOREIGN KEY (withdrawal_id) REFERENCES public.store_withdrawals(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ===== Configuração de taxas (split) =====
CREATE TABLE IF NOT EXISTS public.virtual_store_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  default_fee_percent NUMERIC NOT NULL DEFAULT 10,
  min_fee_cents INTEGER NOT NULL DEFAULT 199,
  release_days INTEGER NOT NULL DEFAULT 7,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.virtual_store_settings (id, default_fee_percent, min_fee_cents, release_days)
VALUES (1, 10, 199, 7)
ON CONFLICT (id) DO NOTHING;

-- Regras específicas: plano+tipo > tipo > plano > padrão (settings).
-- min_fee_cents/release_days NULL = usa o padrão de virtual_store_settings.
CREATE TABLE IF NOT EXISTS public.store_fee_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id TEXT,
  business_type TEXT,
  fee_percent NUMERIC NOT NULL,
  min_fee_cents INTEGER,
  release_days INTEGER,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.store_fee_rules (plan_id, business_type, fee_percent, min_fee_cents, release_days)
SELECT 'business', NULL, 7, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM public.store_fee_rules WHERE plan_id = 'business' AND business_type IS NULL);

INSERT INTO public.store_fee_rules (plan_id, business_type, fee_percent, min_fee_cents, release_days)
SELECT 'pro', NULL, 9, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM public.store_fee_rules WHERE plan_id = 'pro' AND business_type IS NULL);

INSERT INTO public.store_fee_rules (plan_id, business_type, fee_percent, min_fee_cents, release_days)
SELECT NULL, 'alimentos-delivery', 8, NULL, 3
WHERE NOT EXISTS (SELECT 1 FROM public.store_fee_rules WHERE plan_id IS NULL AND business_type = 'alimentos-delivery');

-- ===== Loja de demonstração (somente se existir o perfil de teste) =====
-- Owner exige um profile real: semeia apenas quando existir
-- teste.cliente@nextia.dev.br; caso contrário a loja exemplo é criada
-- depois pela API (POST /api/loja-virtual/my-store) com a conta de teste.
DO $$
DECLARE
  demo_owner UUID;
  demo_store UUID;
  cat_feminino UUID;
  cat_masculino UUID;
  cat_acessorios UUID;
BEGIN
  SELECT id INTO demo_owner FROM public.profiles
   WHERE lower(email) = 'teste.cliente@nextia.dev.br' LIMIT 1;
  IF demo_owner IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.virtual_stores
    (owner_user_id, slug, name, business_type, template_slug, description, delivery_config, pix_key, status)
  VALUES
    (demo_owner, 'loja-exemplo-moda', 'Loja Exemplo Moda', 'moda-vestuario', 'moda-boutique-elegante',
     'Loja de demonstração da Nextia: moda feminina, masculina e acessórios.',
     '{"deliveryFeeCents":990,"freeAboveCents":19900,"pickupEnabled":true,"hours":"Seg a Sáb, 9h às 18h"}'::jsonb,
     'teste.cliente@nextia.dev.br', 'active')
  ON CONFLICT (slug) DO NOTHING
  RETURNING id INTO demo_store;

  IF demo_store IS NULL THEN
    SELECT id INTO demo_store FROM public.virtual_stores WHERE slug = 'loja-exemplo-moda';
  END IF;
  IF demo_store IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.store_categories (store_id, name, slug, sort_order)
  VALUES (demo_store, 'Feminino', 'feminino', 10)
  ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO cat_feminino;

  INSERT INTO public.store_categories (store_id, name, slug, sort_order)
  VALUES (demo_store, 'Masculino', 'masculino', 20)
  ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO cat_masculino;

  INSERT INTO public.store_categories (store_id, name, slug, sort_order)
  VALUES (demo_store, 'Acessórios', 'acessorios', 30)
  ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO cat_acessorios;

  INSERT INTO public.store_products
    (store_id, category_id, name, slug, description, price_cents, cost_cents, stock, photo_url, variations, sort_order)
  VALUES
    (demo_store, cat_feminino, 'Vestido Midi Floral', 'vestido-midi-floral',
     'Vestido midi leve com estampa floral, ideal para o dia a dia.', 12990, 6000, 20, '',
     '[{"name":"Tamanho","options":[{"label":"P","priceDeltaCents":0,"stock":5},{"label":"M","priceDeltaCents":0,"stock":8},{"label":"G","priceDeltaCents":500,"stock":7}]}]'::jsonb, 10),
    (demo_store, cat_feminino, 'Blusa de Linho Premium', 'blusa-linho-premium',
     'Blusa de linho respirável com caimento solto.', 8990, 4200, 15, '',
     '[{"name":"Cor","options":[{"label":"Branca","priceDeltaCents":0,"stock":8},{"label":"Bege","priceDeltaCents":0,"stock":7}]}]'::jsonb, 20),
    (demo_store, cat_masculino, 'Camiseta Básica Algodão', 'camiseta-basica-algodao',
     'Camiseta 100% algodão, modelagem regular.', 4990, 2200, 40, '',
     '[{"name":"Tamanho","options":[{"label":"P","priceDeltaCents":0,"stock":10},{"label":"M","priceDeltaCents":0,"stock":15},{"label":"G","priceDeltaCents":0,"stock":10},{"label":"GG","priceDeltaCents":300,"stock":5}]}]'::jsonb, 30),
    (demo_store, cat_masculino, 'Calça Jeans Slim', 'calca-jeans-slim',
     'Jeans slim com elastano, lavagem escura.', 15990, 7800, 12, '',
     '[{"name":"Numeração","options":[{"label":"40","priceDeltaCents":0,"stock":4},{"label":"42","priceDeltaCents":0,"stock":5},{"label":"44","priceDeltaCents":0,"stock":3}]}]'::jsonb, 40),
    (demo_store, cat_acessorios, 'Bolsa Transversal Couro Eco', 'bolsa-transversal-couro-eco',
     'Bolsa transversal compacta em couro ecológico.', 11990, 5500, 9, '', '[]'::jsonb, 50),
    (demo_store, cat_acessorios, 'Boné Aba Curva', 'bone-aba-curva',
     'Boné ajustável com bordado discreto.', 5990, 2600, 25, '',
     '[{"name":"Cor","options":[{"label":"Preto","priceDeltaCents":0,"stock":15},{"label":"Azul-marinho","priceDeltaCents":0,"stock":10}]}]'::jsonb, 60)
  ON CONFLICT (store_id, slug) DO NOTHING;

  INSERT INTO public.virtual_store_addons (store_id, addon_code, enabled, config)
  VALUES
    (demo_store, 'cupons', FALSE, '{}'::jsonb),
    (demo_store, 'frete-gratis', TRUE, '{"freeAboveCents":19900}'::jsonb),
    (demo_store, 'recuperacao-carrinho', FALSE, '{}'::jsonb),
    (demo_store, 'bot-whatsapp', FALSE, '{}'::jsonb)
  ON CONFLICT (store_id, addon_code) DO NOTHING;
END $$;
