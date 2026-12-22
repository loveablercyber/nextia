-- Frente D (correção): Loja Virtual vendável ponta a ponta.
-- Gate por add-on/plano, variações multi-grupo com estoque por combinação,
-- cupom com limite de usos, carrinho persistido (recuperação real), fila de
-- avisos WhatsApp da loja, estorno manual rastreável, loja de exemplo real
-- (navegável, sem compra) e taxa 8% flat + D+7 (decisão do Antonio).
-- Idempotente: roda a cada boot (ensureStoreSchema); mudanças únicas são
-- protegidas por marcador para nunca reverter edição do Admin.

CREATE TABLE IF NOT EXISTS public.schema_markers (
  key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.virtual_stores
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

-- Estoque/preço por combinação de variações (tamanho+cor etc.):
-- [{key, selections:[{group,label}], stock, priceDeltaCents}]
ALTER TABLE public.store_products
  ADD COLUMN IF NOT EXISTS variation_combinations JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.store_coupons
  ADD COLUMN IF NOT EXISTS max_uses INTEGER,
  ADD COLUMN IF NOT EXISTS used_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.virtual_store_orders
  ADD COLUMN IF NOT EXISTS refund_manual BOOLEAN NOT NULL DEFAULT FALSE;

-- Carrinho persistido no servidor (fonte da recuperação de carrinho).
CREATE TABLE IF NOT EXISTS public.store_carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE CASCADE,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'lembrado', 'convertido', 'expirado')),
  reminded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, store_id)
);
CREATE INDEX IF NOT EXISTS store_carts_store_idx
  ON public.store_carts (store_id, status, updated_at DESC);

-- Fila de avisos WhatsApp da loja (bot): cada aviso nasce aqui; o envio
-- automático depende do número conectado (Evolution); enquanto isso o
-- lojista vê a fila no painel e pode enviar pelo link wa.me.
CREATE TABLE IF NOT EXISTS public.store_whatsapp_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.virtual_stores(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.virtual_store_orders(id) ON DELETE SET NULL,
  phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'pedido',
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'enviado', 'falhou')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS store_whatsapp_outbox_store_idx
  ON public.store_whatsapp_outbox (store_id, status, created_at DESC);

DO $$
DECLARE
  demo_owner UUID;
  demo_store UUID;
  cat_vestidos UUID;
  cat_blusas UUID;
  cat_acessorios UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.schema_markers WHERE key = '0067_frente_d') THEN
    RETURN;
  END IF;

  -- Taxa: 8% flat + D+7 para todos (decisão do Antonio, 22/12/2026).
  -- As regras seed (business 7%, pro 9%, alimentos D+3) são desativadas,
  -- não apagadas: o Admin pode reativar/editar na tela de regras.
  INSERT INTO public.virtual_store_settings (id, default_fee_percent, min_fee_cents, release_days)
  VALUES (1, 8, 199, 7)
  ON CONFLICT (id) DO UPDATE
    SET default_fee_percent = 8, release_days = 7, updated_at = NOW();
  UPDATE public.store_fee_rules SET active = FALSE, updated_at = NOW()
   WHERE (plan_id = 'business' AND business_type IS NULL AND fee_percent = 7)
      OR (plan_id = 'pro' AND business_type IS NULL AND fee_percent = 9)
      OR (plan_id IS NULL AND business_type = 'alimentos-delivery' AND fee_percent = 8 AND release_days = 3);

  -- Frete grátis: fonte única passa a ser o add-on 'frete-gratis'.
  -- Quem configurou freeAboveCents nas Configurações mantém o efeito:
  -- o valor migra para o add-on (gratuito) já ligado.
  INSERT INTO public.virtual_store_addons (store_id, addon_code, enabled, config)
  SELECT s.id, 'frete-gratis', TRUE,
         jsonb_build_object('freeAboveCents', (s.delivery_config->>'freeAboveCents')::int)
    FROM public.virtual_stores s
   WHERE (s.delivery_config->>'freeAboveCents') IS NOT NULL
     AND (s.delivery_config->>'freeAboveCents')::int > 0
  ON CONFLICT (store_id, addon_code) DO UPDATE
    SET enabled = TRUE,
        config = public.virtual_store_addons.config
                 || jsonb_build_object('freeAboveCents', EXCLUDED.config->'freeAboveCents'),
        updated_at = NOW();

  -- Estorno manual pendente: backfill a partir do histórico.
  UPDATE public.virtual_store_orders
     SET refund_manual = TRUE
   WHERE payment_status = 'pago'
     AND status_history @> '[{"refundManual": true}]'::jsonb;

  -- Descrições honestas dos add-ons da loja (só troca o texto antigo exato).
  IF to_regclass('public.commercial_addons') IS NOT NULL THEN
  UPDATE public.commercial_addons
     SET description = 'Carrinho guardado na conta do cliente: lembrete automático no painel do cliente após o tempo que você definir, com a lista de carrinhos abandonados na sua loja.'
   WHERE code = 'addon-loja-recuperacao'
     AND description = 'Lembretes automáticos para clientes que montaram o carrinho e não finalizaram a compra.';
  UPDATE public.commercial_addons
     SET description = 'Avisos de pedido preparados para o WhatsApp da loja (novo pedido, envio e entrega) com fila visível no painel e botão de contato na vitrine. O envio automático liga quando o número estiver conectado.'
   WHERE code = 'addon-loja-bot-whatsapp'
     AND description = 'Atendimento automático no WhatsApp da loja: dúvidas, status do pedido e avisos de envio.';
  END IF;

  -- Loja de exemplo real: navegável como vitrine, compra bloqueada
  -- (is_demo) — nunca mais vitrine inventada no frontend.
  SELECT id INTO demo_owner FROM public.profiles
   WHERE lower(email) = 'teste.cliente@nextia.dev.br' LIMIT 1;
  IF demo_owner IS NULL THEN
    SELECT id INTO demo_owner FROM public.profiles
     WHERE role = 'admin' ORDER BY id LIMIT 1;
  END IF;
  IF demo_owner IS NOT NULL THEN
    INSERT INTO public.virtual_stores
      (owner_user_id, slug, name, business_type, template_slug, description, delivery_config, pix_key, status, is_demo)
    VALUES
      (demo_owner, 'loja-exemplo-moda', 'Ateliê Aurora Moda (exemplo)', 'moda-vestuario', 'moda-boutique-elegante',
       'Loja de exemplo da Nextia: navegue pelos produtos, escolha tamanhos e monte o carrinho como um cliente de verdade. A compra fica desativada nesta loja.',
       '{"deliveryFeeCents":1200,"freeAboveCents":null,"pickupEnabled":true,"hours":"Seg a Sáb, 9h às 18h"}'::jsonb,
       '', 'active', TRUE)
    ON CONFLICT (slug) DO UPDATE SET is_demo = TRUE, status = 'active', updated_at = NOW()
    RETURNING id INTO demo_store;

    INSERT INTO public.store_categories (store_id, name, slug, sort_order)
    VALUES (demo_store, 'Vestidos', 'vestidos', 10)
    ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO cat_vestidos;
    INSERT INTO public.store_categories (store_id, name, slug, sort_order)
    VALUES (demo_store, 'Blusas e camisetas', 'blusas', 20)
    ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO cat_blusas;
    INSERT INTO public.store_categories (store_id, name, slug, sort_order)
    VALUES (demo_store, 'Acessórios', 'acessorios', 30)
    ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO cat_acessorios;

    INSERT INTO public.store_products
      (store_id, category_id, name, slug, description, price_cents, cost_cents, stock, photo_url, photos, variations, active, sort_order)
    VALUES
      (demo_store, cat_vestidos, 'Vestido Midi Floral', 'vestido-midi-floral',
       'Vestido midi em viscose leve, com caimento solto e estampa floral exclusiva.',
       18990, 9000, 14, '/loja/itens/demo-vestido-midi-floral.jpg',
       '["/loja/itens/demo-vestido-midi-floral.jpg"]'::jsonb,
       '[{"name":"Tamanho","options":[{"label":"P","priceDeltaCents":0,"stock":5},{"label":"M","priceDeltaCents":0,"stock":6},{"label":"G","priceDeltaCents":1000,"stock":3}]},{"name":"Cor","options":[{"label":"Rosa floral","priceDeltaCents":0,"stock":8},{"label":"Azul floral","priceDeltaCents":0,"stock":6}]}]'::jsonb,
       TRUE, 10),
      (demo_store, cat_blusas, 'Camiseta Básica Premium', 'camiseta-basica-premium',
       'Camiseta 100% algodão penteado, gola reforçada e modelagem que não deforma na lavagem.',
       5990, 2500, 40, '/loja/itens/demo-camiseta-basica-premium.jpg',
       '["/loja/itens/demo-camiseta-basica-premium.jpg"]'::jsonb,
       '[{"name":"Tamanho","options":[{"label":"P","priceDeltaCents":0,"stock":12},{"label":"M","priceDeltaCents":0,"stock":15},{"label":"G","priceDeltaCents":0,"stock":13}]}]'::jsonb,
       TRUE, 20),
      (demo_store, cat_acessorios, 'Bolsa Transversal Couro Sintético', 'bolsa-transversal-couro',
       'Bolsa transversal com alça regulável, bolso interno com zíper e acabamento premium.',
       22990, 11000, 9, '/loja/itens/demo-bolsa-transversal-couro.jpg',
       '["/loja/itens/demo-bolsa-transversal-couro.jpg"]'::jsonb,
       '[{"name":"Cor","options":[{"label":"Caramelo","priceDeltaCents":0,"stock":5},{"label":"Preto","priceDeltaCents":0,"stock":4}]}]'::jsonb,
       TRUE, 30),
      (demo_store, cat_acessorios, 'Brinco Argola Dourado', 'brinco-argola-dourado',
       'Argola banhada a ouro 18k, antialérgica, com fecho click seguro.',
       4990, 1800, 25, '/loja/itens/demo-brinco-argola-dourado.jpg',
       '["/loja/itens/demo-brinco-argola-dourado.jpg"]'::jsonb,
       '[]'::jsonb, TRUE, 40)
    ON CONFLICT (store_id, slug) DO NOTHING;

    INSERT INTO public.virtual_store_addons (store_id, addon_code, enabled, config)
    VALUES (demo_store, 'frete-gratis', TRUE, '{"freeAboveCents":19900}'::jsonb)
    ON CONFLICT (store_id, addon_code) DO NOTHING;
  END IF;

  INSERT INTO public.schema_markers (key) VALUES ('0067_frente_d')
  ON CONFLICT (key) DO NOTHING;
END $$;
