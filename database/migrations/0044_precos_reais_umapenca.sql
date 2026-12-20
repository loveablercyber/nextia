-- Preços-base reais da Uma Penca (loja umapenca.com/nextia, 20/12/2026):
-- uniforme por técnica, caneca, ecobag e novos itens POD. Modelo de custo
-- da Uma Penca: preço-base + 18% sobre o lucro + R$ 1,00/peça (projeto
-- social) — o motor aplica a taxa no Margin Guard (lucro líquido mínimo).
-- Migração idempotente: produtos existentes só mudam uma vez (marcador:
-- supplier_fee_percent ainda 0 — a 0042 remarcar cost_pending=TRUE a cada
-- boot, então cost_pending não serve de marcador); itens novos entram com
-- ON CONFLICT DO NOTHING. Edições posteriores do Admin são preservadas.

-- ===== Taxa do fornecedor sobre o lucro + margem decimal =====
ALTER TABLE public.partner_products
  ADD COLUMN IF NOT EXISTS supplier_fee_percent NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (supplier_fee_percent >= 0 AND supplier_fee_percent <= 99),
  ADD COLUMN IF NOT EXISTS supplier_fee_fixed_cents INTEGER NOT NULL DEFAULT 0 CHECK (supplier_fee_fixed_cents >= 0);

-- Margem do produto passa a aceitar decimal (ex.: 66.7 fecha em ,90 exato).
ALTER TABLE public.partner_products
  ALTER COLUMN margin_percent TYPE NUMERIC(6,2),
  ALTER COLUMN min_margin_percent TYPE NUMERIC(6,2);

-- ===== Uniforme: técnicas reais Uma Penca =====
-- Base (Estampa Tradicional) R$ 49,90 · Frente e Costas R$ 59,90 ·
-- Estampa A3 R$ 59,90 · Bordado R$ 64,90 · Oversized R$ 69,90.
-- Vendas: 89,90 / 99,90 / 99,90 / 109,90 / 119,90 (margem por técnica).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_products WHERE slug = 'uniforme-salao' AND supplier_fee_percent = 0) THEN
    -- Grupos antigos (modelo/personalização/posição) saem: a técnica da
    -- Uma Penca já define lados e acabamento; deltas inventados zerados.
    UPDATE public.partner_product_option_groups g SET active = FALSE, updated_at = NOW()
    FROM public.partner_products pp
    WHERE g.product_id = pp.id AND pp.slug = 'uniforme-salao'
      AND g.group_key IN ('modelo', 'personalizacao', 'posicao-logo');
    UPDATE public.partner_product_options o SET active = FALSE, is_default = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'uniforme-salao'
      AND g.group_key IN ('modelo', 'personalizacao', 'posicao-logo');
    -- Tamanhos sem delta (preço-base único na Uma Penca).
    UPDATE public.partner_product_options o SET cost_delta_cents = 0, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'uniforme-salao' AND g.group_key = 'tamanho';
    -- Cores reais da Uma Penca, sem delta.
    UPDATE public.partner_product_options o SET cost_delta_cents = 0, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'uniforme-salao' AND g.group_key = 'cor';
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
    SELECT g.id, v.option_key, v.label, 0, 'unit', NULL::integer, FALSE, v.sort_order
    FROM (VALUES
      ('azul-marinho', 'Azul marinho', 40), ('vermelho', 'Vermelho', 50),
      ('verde', 'Verde', 60), ('verde-oliva', 'Verde oliva', 70),
      ('azul', 'Azul', 80), ('laranja', 'Laranja', 90), ('roxo', 'Roxo', 100),
      ('bordo', 'Bordô', 110), ('rosa-claro', 'Rosa claro', 120),
      ('areia', 'Areia', 130), ('vinho', 'Vinho', 140)
    ) AS v(option_key, label, sort_order)
    JOIN public.partner_products pp ON pp.slug = 'uniforme-salao'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'cor'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, cost_delta_cents = 0,
          sort_order = EXCLUDED.sort_order, updated_at = NOW();
    -- Grupo técnica (substitui personalização + posição da logo).
    INSERT INTO public.partner_product_option_groups
      (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
    SELECT pp.id, 'tecnica', 'Técnica', 'select', TRUE, 50, NULL::numeric, NULL::numeric
    FROM public.partner_products pp WHERE pp.slug = 'uniforme-salao'
    ON CONFLICT (product_id, group_key) DO NOTHING;
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
    SELECT g.id, v.option_key, v.label, v.cost_delta_cents, 'unit', NULL::integer, v.margin_percent, v.is_default, v.sort_order
    FROM (VALUES
      ('estampa-tradicional', 'Estampa tradicional', 0, NULL::numeric, TRUE, 10),
      ('frente-e-costas', 'Estampa frente e costas', 1000, 66.7, FALSE, 20),
      ('estampa-a3', 'Estampa grande (A3)', 1000, 66.7, FALSE, 30),
      ('bordado', 'Bordado tradicional', 1500, 69.3, FALSE, 40),
      ('oversized', 'Oversized', 2000, 71.5, FALSE, 50)
    ) AS v(option_key, label, cost_delta_cents, margin_percent, is_default, sort_order)
    JOIN public.partner_products pp ON pp.slug = 'uniforme-salao'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tecnica'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, cost_delta_cents = EXCLUDED.cost_delta_cents,
          margin_percent = EXCLUDED.margin_percent, is_default = EXCLUDED.is_default,
          sort_order = EXCLUDED.sort_order, updated_at = NOW();
    UPDATE public.partner_products
    SET description = 'Equipe uniformizada com a sua logo, sem estoque. Estampa tradicional por R$ 89,90/peça.',
        sale_price_cents = 8990, cost_cents = 4990,
        margin_percent = 80, min_margin_percent = 25,
        supplier_fee_percent = 18, supplier_fee_fixed_cents = 100,
        cost_pending = FALSE, sale_rounding = '90',
        production_days = 4, delivery_days = 7, updated_at = NOW()
    WHERE slug = 'uniforme-salao';
  END IF;
END $$;

-- ===== Caneca: custo real R$ 47,90 → venda R$ 79,90 =====
-- (o provisório R$ 34,90 estava abaixo do custo)
UPDATE public.partner_products
SET description = 'Brinde e café da cliente com a sua marca. R$ 79,90/un.',
    sale_price_cents = 7990, cost_cents = 4790,
    margin_percent = 66.7, min_margin_percent = 25,
    supplier_fee_percent = 18, supplier_fee_fixed_cents = 100,
    cost_pending = FALSE, sale_rounding = '90',
    production_days = 4, delivery_days = 7, updated_at = NOW()
WHERE slug = 'caneca-personalizada' AND supplier_fee_percent = 0;

-- ===== Ecobag: custo real R$ 39,90 → venda R$ 64,90 =====
-- (o provisório R$ 29,90 estava abaixo do custo)
UPDATE public.partner_products
SET description = 'A cliente sai com a sua marca no ombro. R$ 64,90/un.',
    sale_price_cents = 6490, cost_cents = 3990,
    margin_percent = 62.6, min_margin_percent = 25,
    supplier_fee_percent = 18, supplier_fee_fixed_cents = 100,
    cost_pending = FALSE, sale_rounding = '90',
    production_days = 4, delivery_days = 7, updated_at = NOW()
WHERE slug = 'ecobag-personalizada' AND supplier_fee_percent = 0;

-- ===== Novos itens POD (Uma Penca) =====
-- Caneca Térmica 72,90→119,90 · Boné 49,90→84,90 · Boné Trucker
-- 54,90→89,90 · Azulejo 39,90→64,90 · Quadro 69,90→109,90 ·
-- Garrafa 79,90→129,90 · Copo Térmico 99,90→159,90.
-- Fotos provisórias reaproveitadas até as oficiais do fornecedor.
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url,
   delivery_days, production_days, kind, recurring, badge, sort_order,
   pricing_mode, margin_percent, min_margin_percent, base_quantity, sale_rounding,
   supplier_fee_percent, supplier_fee_fixed_cents)
VALUES
  ('caneca-termica', 'Caneca térmica personalizada', 'personalizados',
   'Caneca térmica com a sua marca para a equipe e para presentear. R$ 119,90/un.',
   11990, 7290, 'Uma Penca', '/loja/caneca.jpg', 7, 4, 'produto', FALSE, NULL, 55,
   'per_unit', 64.4, 25, 1, '90', 18, 100),
  ('bone-personalizado', 'Boné personalizado', 'personalizados',
   'Boné com a sua logo bordada ou estampada. R$ 84,90/un.',
   8490, 4990, 'Uma Penca', '/loja/uniforme.jpg', 7, 4, 'produto', FALSE, NULL, 65,
   'per_unit', 70, 25, 1, '90', 18, 100),
  ('bone-trucker', 'Boné trucker personalizado', 'personalizados',
   'Boné trucker (tela atrás) com a sua marca. R$ 89,90/un.',
   8990, 5490, 'Uma Penca', '/loja/uniforme.jpg', 7, 4, 'produto', FALSE, NULL, 66,
   'per_unit', 63.7, 25, 1, '90', 18, 100),
  ('azulejo-personalizado', 'Azulejo personalizado', 'personalizados',
   'Azulejo decorativo com a sua arte para a recepção ou para presentear. R$ 64,90/un.',
   6490, 3990, 'Uma Penca', '/loja/caneca.jpg', 7, 4, 'produto', FALSE, NULL, 70,
   'per_unit', 62.6, 25, 1, '90', 18, 100),
  ('quadro-personalizado', 'Quadro personalizado', 'personalizados',
   'Quadro com a sua arte para decorar o espaço. R$ 109,90/un.',
   10990, 6990, 'Uma Penca', '/loja/banner.jpg', 7, 4, 'produto', FALSE, NULL, 75,
   'per_unit', 57.2, 25, 1, '90', 18, 100),
  ('garrafa-personalizada', 'Garrafa personalizada', 'personalizados',
   'Garrafa com a sua marca para a equipe e para vender no balcão. R$ 129,90/un.',
   12990, 7990, 'Uma Penca', '/loja/caneca.jpg', 7, 4, 'produto', FALSE, NULL, 80,
   'per_unit', 62.5, 25, 1, '90', 18, 100),
  ('copo-termico-personalizado', 'Copo térmico personalizado', 'personalizados',
   'Copo térmico com a sua marca, item forte de revenda no balcão. R$ 159,90/un.',
   15990, 9990, 'Uma Penca', '/loja/caneca.jpg', 7, 4, 'produto', FALSE, NULL, 85,
   'per_unit', 60, 25, 1, '90', 18, 100)
ON CONFLICT (slug) DO NOTHING;

-- Configurador simples dos novos itens: cor (bonés), quantidade e arte.
INSERT INTO public.partner_product_option_groups
  (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
SELECT pp.id, v.group_key, v.label, v.input_type, TRUE, v.sort_order, v.min_value, v.max_value
FROM (VALUES
  ('caneca-termica', 'quantidade', 'Quantidade', 'quantity', 10, 1::numeric, 100::numeric),
  ('caneca-termica', 'arte', 'Arte', 'art', 20, NULL, NULL),
  ('bone-personalizado', 'cor', 'Cor', 'select', 10, NULL, NULL),
  ('bone-personalizado', 'quantidade', 'Quantidade', 'quantity', 20, 1, 100),
  ('bone-personalizado', 'arte', 'Arte', 'art', 30, NULL, NULL),
  ('bone-trucker', 'cor', 'Cor', 'select', 10, NULL, NULL),
  ('bone-trucker', 'quantidade', 'Quantidade', 'quantity', 20, 1, 100),
  ('bone-trucker', 'arte', 'Arte', 'art', 30, NULL, NULL),
  ('azulejo-personalizado', 'quantidade', 'Quantidade', 'quantity', 10, 1, 100),
  ('azulejo-personalizado', 'arte', 'Arte', 'art', 20, NULL, NULL),
  ('quadro-personalizado', 'quantidade', 'Quantidade', 'quantity', 10, 1, 100),
  ('quadro-personalizado', 'arte', 'Arte', 'art', 20, NULL, NULL),
  ('garrafa-personalizada', 'quantidade', 'Quantidade', 'quantity', 10, 1, 100),
  ('garrafa-personalizada', 'arte', 'Arte', 'art', 20, NULL, NULL),
  ('copo-termico-personalizado', 'quantidade', 'Quantidade', 'quantity', 10, 1, 100),
  ('copo-termico-personalizado', 'arte', 'Arte', 'art', 20, NULL, NULL)
) AS v(product_slug, group_key, label, input_type, sort_order, min_value, max_value)
JOIN public.partner_products pp ON pp.slug = v.product_slug
ON CONFLICT (product_id, group_key) DO NOTHING;

INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, v.cost_scope, NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('bone-personalizado', 'cor', 'preto', 'Preto', 0, 'unit', TRUE, 10),
  ('bone-personalizado', 'cor', 'branco', 'Branco', 0, 'unit', FALSE, 20),
  ('bone-personalizado', 'cor', 'azul-marinho', 'Azul marinho', 0, 'unit', FALSE, 30),
  ('bone-personalizado', 'cor', 'vermelho', 'Vermelho', 0, 'unit', FALSE, 40),
  ('bone-trucker', 'cor', 'preto', 'Preto', 0, 'unit', TRUE, 10),
  ('bone-trucker', 'cor', 'branco', 'Branco', 0, 'unit', FALSE, 20),
  ('bone-trucker', 'cor', 'azul-marinho', 'Azul marinho', 0, 'unit', FALSE, 30),
  ('bone-trucker', 'cor', 'vermelho', 'Vermelho', 0, 'unit', FALSE, 40)
) AS v(product_slug, group_key, option_key, label, cost_delta_cents, cost_scope, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = v.group_key
ON CONFLICT (group_id, option_key) DO NOTHING;

INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, 'total', NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('upload', 'Enviar minha arte (upload)', 0, TRUE, 10),
  ('logo-do-site', 'Usar a logo do meu site', 0, FALSE, 20),
  ('criar-com-minha-logo', 'Criar arte com a minha logo', 1500, FALSE, 30)
) AS v(option_key, label, cost_delta_cents, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug IN
  ('caneca-termica', 'bone-personalizado', 'bone-trucker', 'azulejo-personalizado',
   'quadro-personalizado', 'garrafa-personalizada', 'copo-termico-personalizado')
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'arte'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Neutraliza a remarcação da 0042 =====
-- A 0042 volta cost_pending=TRUE a cada boot nos 3 itens; com o custo real
-- já aplicado (taxa > 0), o selo "aguardando cadastro" não pode voltar.
-- Só limpa o selo — preço/custo editados no Admin não são tocados.
UPDATE public.partner_products
SET cost_pending = FALSE, updated_at = NOW()
WHERE slug IN ('uniforme-salao', 'caneca-personalizada', 'ecobag-personalizada')
  AND supplier_fee_percent > 0 AND cost_pending = TRUE;

-- ===== Fornecedor Uma Penca: custos reais registrados =====
UPDATE public.suppliers
SET notes = notes || ' Preços-base reais capturados na loja umapenca.com/nextia em 20/12/2026 (camiseta 49,90 · caneca 47,90 · ecobag 39,90 · boné 49,90 · copo térmico 99,90). Modelo: base + 18% sobre o lucro + R$ 1,00/peça — aplicado no Margin Guard. Prazo de produção de 4 dias é estimativa configurável (não confirmado oficialmente).',
    updated_at = NOW()
WHERE source = 'umapenca' AND notes NOT LIKE '%Preços-base reais capturados%';
