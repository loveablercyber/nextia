-- Preços reais AtualCard (captura pública de 20/12/2026, sem login):
-- custos por variação × quantidade dos produtos gráficos, prazos de
-- produção, novos itens (panfleto sulfite, banner com bastão, adesivos) e
-- custos de personalizados marcados como aguardando cadastro (Uma Penca).
-- Migração idempotente: cada produto é atualizado uma única vez (marcador:
-- cost_matrix/production_days/cost_pending ainda no estado anterior), para
-- não sobrescrever edições posteriores do Admin. Preços de revendedor
-- logado podem diferir da captura pública — confirmar após o cadastro.

-- ===== Novos campos de preço/prazo =====
ALTER TABLE public.partner_products
  ADD COLUMN IF NOT EXISTS production_days INTEGER NOT NULL DEFAULT 0 CHECK (production_days >= 0),
  ADD COLUMN IF NOT EXISTS cost_pending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS sale_rounding TEXT NOT NULL DEFAULT 'none' CHECK (sale_rounding IN ('none', '90')),
  ADD COLUMN IF NOT EXISTS cost_matrix JSONB,
  ADD COLUMN IF NOT EXISTS matrix_group_key TEXT;

ALTER TABLE public.partner_products
  DROP CONSTRAINT IF EXISTS partner_products_pricing_mode_check;
ALTER TABLE public.partner_products
  ADD CONSTRAINT partner_products_pricing_mode_check
  CHECK (pricing_mode IN ('fixed', 'per_unit', 'per_m2', 'matrix'));

-- Margem específica por opção (sobrescreve a do produto; NULL = usa a dele).
ALTER TABLE public.partner_product_options
  ADD COLUMN IF NOT EXISTS margin_percent NUMERIC(6,2);

-- ===== Cartões de visita: matriz papel × quantidade (custos reais) =====
-- Couchê 250g 4x0: 100=39, 250=41, 500=47, 1000=66 · 250g 4x4: 45/49/67/76
-- Couchê 300g 4x0: 50/60/69/93 · 300g 4x4: 60/71/97/119 (R$, captura pública)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_products WHERE slug = 'cartoes-visita-100' AND cost_matrix IS NULL) THEN
    -- Grupos fora da captura saem da vitrine (tamanho único 8,8×4,8 cm;
    -- cantos arredondados e refile já inclusos no preço da AtualCard).
    UPDATE public.partner_product_option_groups g SET active = FALSE, updated_at = NOW()
    FROM public.partner_products pp
    WHERE g.product_id = pp.id AND pp.slug = 'cartoes-visita-100'
      AND g.group_key IN ('tamanho', 'lados', 'acabamento');
    -- Papel passa a ser papel+lados (as 4 variações da captura).
    UPDATE public.partner_product_options o SET active = FALSE, is_default = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'cartoes-visita-100' AND g.group_key = 'papel';
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
    SELECT g.id, v.option_key, v.label, 0, 'total', NULL::integer, v.is_default, v.sort_order
    FROM (VALUES
      ('couche-250-4x0', 'Couchê 250g · só frente', TRUE, 10),
      ('couche-250-4x4', 'Couchê 250g · frente e verso', FALSE, 20),
      ('couche-300-4x0', 'Couchê 300g · só frente', FALSE, 30),
      ('couche-300-4x4', 'Couchê 300g · frente e verso', FALSE, 40)
    ) AS v(option_key, label, is_default, sort_order)
    JOIN public.partner_products pp ON pp.slug = 'cartoes-visita-100'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'papel'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, is_default = EXCLUDED.is_default,
          sort_order = EXCLUDED.sort_order, updated_at = NOW();
    -- Quantidade: vitrine ancorada em 500 un.; margem por quantidade para os
    -- preços sugeridos (100=R$ 59,90 · 500=R$ 89,90 · 1.000=R$ 119,90 no 250g frente).
    UPDATE public.partner_product_options o
    SET is_default = (o.option_key = 'q500'),
        margin_percent = CASE o.option_key
          WHEN 'q100' THEN 53 WHEN 'q250' THEN 85 WHEN 'q500' THEN 91 WHEN 'q1000' THEN 81 END,
        updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'cartoes-visita-100' AND g.group_key = 'quantidade';
    UPDATE public.partner_products
    SET name = 'Cartões de visita',
        description = 'Couchê 250g ou 300g, frente ou frente e verso, com cantos arredondados inclusos. 500 un. por R$ 89,90 no Couchê 250g.',
        sale_price_cents = 8990, cost_cents = 4700,
        pricing_mode = 'matrix', matrix_group_key = 'papel',
        cost_matrix = '{"couche-250-4x0":{"q100":3900,"q250":4100,"q500":4700,"q1000":6600},"couche-250-4x4":{"q100":4500,"q250":4900,"q500":6700,"q1000":7600},"couche-300-4x0":{"q100":5000,"q250":6000,"q500":6900,"q1000":9300},"couche-300-4x4":{"q100":6000,"q250":7100,"q500":9700,"q1000":11900}}'::jsonb,
        margin_percent = 85, min_margin_percent = 25, base_quantity = 500,
        sale_rounding = '90', production_days = 1, delivery_days = 4,
        badge = 'Mais pedido: 500 un.', updated_at = NOW()
    WHERE slug = 'cartoes-visita-100';
  END IF;
END $$;

-- ===== Flyer colorido Couchê 120g 4x0: matriz tamanho × quantidade =====
-- A6: 100=24, 250=56, 500=105, 1000=139 · A5: 100=92, 500=243, 1000=301
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_products WHERE slug = 'panfletos-500' AND cost_matrix IS NULL) THEN
    UPDATE public.partner_product_option_groups g SET active = FALSE, updated_at = NOW()
    FROM public.partner_products pp
    WHERE g.product_id = pp.id AND pp.slug = 'panfletos-500'
      AND g.group_key IN ('papel', 'lados');
    UPDATE public.partner_product_options o SET active = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'panfletos-500'
      AND ((g.group_key = 'tamanho' AND o.option_key = 'a4')
        OR (g.group_key = 'quantidade' AND o.option_key IN ('q2500', 'q5000')));
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
    SELECT g.id, v.option_key, v.label, 0, 'total', v.quantity_value, v.is_default, v.sort_order
    FROM (VALUES
      ('q100', '100 un.', 100, FALSE, 5),
      ('q250', '250 un.', 250, FALSE, 8)
    ) AS v(option_key, label, quantity_value, is_default, sort_order)
    JOIN public.partner_products pp ON pp.slug = 'panfletos-500'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'quantidade'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, quantity_value = EXCLUDED.quantity_value,
          sort_order = EXCLUDED.sort_order, updated_at = NOW();
    UPDATE public.partner_products
    SET name = 'Flyer colorido (Couchê 120g)',
        description = 'Flyer colorido para divulgar promoções no bairro. A6 com 500 un. por R$ 179,90.',
        sale_price_cents = 17990, cost_cents = 10500,
        pricing_mode = 'matrix', matrix_group_key = 'tamanho',
        cost_matrix = '{"a6":{"q100":2400,"q250":5600,"q500":10500,"q1000":13900},"a5":{"q100":9200,"q500":24300,"q1000":30100}}'::jsonb,
        margin_percent = 71, min_margin_percent = 25, base_quantity = 500,
        sale_rounding = '90', production_days = 1, delivery_days = 4,
        updated_at = NOW()
    WHERE slug = 'panfletos-500';
  END IF;
END $$;

-- ===== Panfleto sulfite 75g 1x0 (novo): A6 500=94 · A5 500=144 · A4 500=212, 1000=255 =====
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url,
   delivery_days, production_days, kind, recurring, badge, sort_order,
   pricing_mode, margin_percent, min_margin_percent, base_quantity, sale_rounding,
   cost_matrix, matrix_group_key)
VALUES
  ('panfleto-sulfite', 'Panfleto sulfite 75g (preto e branco)', 'grafica',
   'Panfleto econômico em preto e branco para divulgar no bairro. A6 com 500 un. por R$ 164,90.',
   16490, 9400, 'AtualCard', '/loja/panfletos.jpg', 6, 3, 'produto', FALSE, NULL, 25,
   'matrix', 75, 25, 500, '90',
   '{"a6":{"q500":9400},"a5":{"q500":14400},"a4":{"q500":21200,"q1000":25500}}'::jsonb, 'tamanho')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.partner_product_option_groups
  (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
SELECT pp.id, v.group_key, v.label, v.input_type, TRUE, v.sort_order, NULL::numeric, NULL::numeric
FROM (VALUES
  ('panfleto-sulfite', 'tamanho', 'Tamanho', 'select', 10),
  ('panfleto-sulfite', 'quantidade', 'Quantidade', 'quantity_select', 20),
  ('panfleto-sulfite', 'arte', 'Arte', 'art', 30)
) AS v(product_slug, group_key, label, input_type, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
ON CONFLICT (product_id, group_key) DO NOTHING;

INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, v.cost_scope, v.quantity_value, v.is_default, v.sort_order
FROM (VALUES
  ('panfleto-sulfite', 'tamanho', 'a6', 'A6 (10×14 cm)', 0, 'total', NULL::integer, TRUE, 10),
  ('panfleto-sulfite', 'tamanho', 'a5', 'A5 (15×21 cm)', 0, 'total', NULL, FALSE, 20),
  ('panfleto-sulfite', 'tamanho', 'a4', 'A4 (21×30 cm)', 0, 'total', NULL, FALSE, 30),
  ('panfleto-sulfite', 'quantidade', 'q500', '500 un.', 0, 'total', 500, TRUE, 10),
  ('panfleto-sulfite', 'quantidade', 'q1000', '1.000 un. (só A4)', 0, 'total', 1000, FALSE, 20),
  ('panfleto-sulfite', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('panfleto-sulfite', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2000, 'total', NULL, FALSE, 20)
) AS v(product_slug, group_key, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = v.group_key
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Banner/lona: custos reais por m² (280g R$ 65 · 440g R$ 72) =====
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_products WHERE slug = 'banner-lona' AND production_days = 0) THEN
    UPDATE public.partner_product_options o SET active = FALSE, is_default = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'banner-lona' AND g.group_key = 'material'
      AND o.option_key IN ('lona-blackout', 'tecido');
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
    SELECT g.id, 'lona-280', 'Lona 280g', 0, 'unit', NULL::integer, NULL::numeric, TRUE, 5
    FROM public.partner_products pp
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'material'
    WHERE pp.slug = 'banner-lona'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, is_default = TRUE, updated_at = NOW();
    -- 440g: custo +R$ 7/m² sobre a 280g; margem 66% fecha em R$ 119,90/m².
    UPDATE public.partner_product_options o
    SET label = 'Lona 440g (mais resistente)', cost_delta_cents = 700, cost_scope = 'unit',
        margin_percent = 66, is_default = FALSE, active = TRUE, sort_order = 10, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'banner-lona' AND g.group_key = 'material'
      AND o.option_key = 'lona-440';
    UPDATE public.partner_products
    SET sale_price_cents = 10990, cost_cents = 6500,
        margin_percent = 69, min_margin_percent = 25,
        sale_rounding = '90', production_days = 2, delivery_days = 5,
        updated_at = NOW()
    WHERE slug = 'banner-lona';
  END IF;
END $$;

-- ===== Banner com bastão (novo): 40×30 custo R$ 25 · 60×90 custo R$ 64 =====
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url,
   delivery_days, production_days, kind, recurring, badge, sort_order,
   pricing_mode, margin_percent, min_margin_percent, base_quantity, sale_rounding)
VALUES
  ('banner-bastao', 'Banner com bastão', 'grafica',
   'Banner pronto para pendurar na fachada ou na parede do salão. 40×30 cm por R$ 44,90.',
   4490, 2500, 'AtualCard', '/loja/banner.jpg', 5, 2, 'produto', FALSE, NULL, 35,
   'fixed', 79, 25, 1, '90')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.partner_product_option_groups
  (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
SELECT pp.id, v.group_key, v.label, v.input_type, TRUE, v.sort_order, v.min_value, v.max_value
FROM (VALUES
  ('banner-bastao', 'tamanho', 'Tamanho', 'select', 10, NULL::numeric, NULL::numeric),
  ('banner-bastao', 'quantidade', 'Quantidade', 'quantity', 20, 1, 20),
  ('banner-bastao', 'arte', 'Arte', 'art', 30, NULL, NULL)
) AS v(product_slug, group_key, label, input_type, sort_order, min_value, max_value)
JOIN public.partner_products pp ON pp.slug = v.product_slug
ON CONFLICT (product_id, group_key) DO NOTHING;

INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, v.cost_scope, NULL::integer, v.margin_percent, v.is_default, v.sort_order
FROM (VALUES
  ('banner-bastao', 'tamanho', '40x30', '40 × 30 cm', 0, 'unit', NULL::numeric, TRUE, 10),
  ('banner-bastao', 'tamanho', '60x90', '60 × 90 cm', 3900, 'unit', 71, FALSE, 20),
  ('banner-bastao', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('banner-bastao', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2500, 'total', NULL, FALSE, 20)
) AS v(product_slug, group_key, option_key, label, cost_delta_cents, cost_scope, margin_percent, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = v.group_key
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Adesivos personalizados (novo): 3×3 100=R$26, 500=R$58 · 5×5 500=R$103 =====
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url,
   delivery_days, production_days, kind, recurring, badge, sort_order,
   pricing_mode, margin_percent, min_margin_percent, base_quantity, sale_rounding,
   cost_matrix, matrix_group_key)
VALUES
  ('adesivos-personalizados', 'Adesivos personalizados', 'grafica',
   'Adesivos redondos com a sua logo para embalagens, copos e brindes. 3×3 cm com 100 un. por R$ 44,90.',
   4490, 2600, 'AtualCard', '/loja/cartoes.jpg', 5, 2, 'produto', FALSE, NULL, 45,
   'matrix', 72, 25, 100, '90',
   '{"3x3":{"q50":2100,"q100":2600,"q500":5800},"5x5":{"q50":2600,"q500":10300}}'::jsonb, 'tamanho')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.partner_product_option_groups
  (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
SELECT pp.id, v.group_key, v.label, v.input_type, TRUE, v.sort_order, NULL::numeric, NULL::numeric
FROM (VALUES
  ('adesivos-personalizados', 'tamanho', 'Tamanho', 'select', 10),
  ('adesivos-personalizados', 'quantidade', 'Quantidade', 'quantity_select', 20),
  ('adesivos-personalizados', 'arte', 'Arte', 'art', 30)
) AS v(product_slug, group_key, label, input_type, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
ON CONFLICT (product_id, group_key) DO NOTHING;

INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, v.cost_scope, v.quantity_value, v.margin_percent, v.is_default, v.sort_order
FROM (VALUES
  ('adesivos-personalizados', 'tamanho', '3x3', 'Redondo 3 × 3 cm', 0, 'total', NULL::integer, NULL::numeric, TRUE, 10),
  ('adesivos-personalizados', 'tamanho', '5x5', 'Redondo 5 × 5 cm', 0, 'total', NULL, 64.9, FALSE, 20),
  ('adesivos-personalizados', 'quantidade', 'q50', '50 un.', 0, 'total', 50, NULL, FALSE, 10),
  ('adesivos-personalizados', 'quantidade', 'q100', '100 un.', 0, 'total', 100, NULL, TRUE, 20),
  ('adesivos-personalizados', 'quantidade', 'q500', '500 un.', 0, 'total', 500, NULL, FALSE, 30),
  ('adesivos-personalizados', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, NULL, TRUE, 10),
  ('adesivos-personalizados', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 1500, 'total', NULL, NULL, FALSE, 20)
) AS v(product_slug, group_key, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = v.group_key
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Personalizados (Uma Penca): custo aguardando cadastro =====
-- O preço-base da Uma Penca só aparece logado; os custos atuais são
-- provisórios e o Margin Guard bloqueia venda abaixo do custo real
-- quando ele for lançado no Admin.
-- Só enquanto a 0044 (custos reais Uma Penca) não rodou: depois que a
-- coluna supplier_fee_percent existe, esta remarcação não pode voltar a
-- sobrescrever cost_pending/production_days editados no Admin (a 0044
-- limpa o selo e a 0045 corrige o prazo para 6 dias úteis).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'partner_products'
      AND column_name = 'supplier_fee_percent'
  ) THEN
    UPDATE public.partner_products
    SET supplier = 'Uma Penca', cost_pending = TRUE, production_days = 4, updated_at = NOW()
    WHERE slug IN ('uniforme-salao', 'caneca-personalizada', 'ecobag-personalizada')
      AND cost_pending = FALSE;
  END IF;
END $$;

-- ===== Reafirmação pós-0037 (ensureStoreSchema reaplica 0037 antes) =====
-- A 0037 atualiza margin_percent a cada boot (110/210/78); sem isto, as
-- margens reais seriam revertidas no restart. Só corrige quando a margem
-- ainda é exatamente o valor legado da 0037 — edição do Admin é preservada.
UPDATE public.partner_products SET margin_percent = 85, base_quantity = 500, updated_at = NOW()
WHERE slug = 'cartoes-visita-100' AND pricing_mode = 'matrix' AND margin_percent = 110;
UPDATE public.partner_products SET margin_percent = 71, updated_at = NOW()
WHERE slug = 'panfletos-500' AND pricing_mode = 'matrix' AND margin_percent = 210;
UPDATE public.partner_products SET margin_percent = 69, updated_at = NOW()
WHERE slug = 'banner-lona' AND sale_rounding = '90' AND margin_percent = 78;

-- ===== Fornecedores: notas da captura pública =====
UPDATE public.suppliers
SET notes = notes || ' Captura pública 20/12/2026: custos de cartões/flyers/lonas/adesivos na tabela pública (confirmar tabela de revendedor após cadastro). Camiseta personalizada R$ 66/un — fonte alternativa para uniforme.',
    updated_at = NOW()
WHERE source = 'atualcard' AND notes NOT LIKE '%Captura pública 20/12/2026%';

UPDATE public.suppliers
SET notes = notes || ' Preço-base por peça só aparece logado — custos de uniforme/caneca/ecobag aguardando cadastro.',
    updated_at = NOW()
WHERE source = 'umapenca' AND notes NOT LIKE '%aguardando cadastro%';
