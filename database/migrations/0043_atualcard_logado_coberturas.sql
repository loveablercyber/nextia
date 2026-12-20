-- Comparação logada AtualCard (20/12/2026): preços logados = públicos
-- (sem desconto automático de revendedor) — os custos da 0042 estão
-- corretos. Esta migração preenche as lacunas com os custos reais logados:
-- coberturas Laminação Fosca / Fosca + UV Localizado, mini cartão,
-- reciclato, correção do Flyer A5 (valores são 4x4), ilhós só na lona
-- 440g e adesivo 5x5 com 100 un. Preço de venda = custo + margem do
-- produto (mesma lógica da 0042: margem por quantidade nos cartões,
-- arredondamento ,90, Margin Guard de 25%).
-- Idempotente por marcador de estado anterior: cada bloco só roda uma
-- vez, para não sobrescrever edições posteriores do Admin.

-- ===== Cartões: tamanho (padrão/mini) + coberturas + reciclato =====
-- Dimensão da matriz vira composta 'tamanho+papel' (chave 'padrao|papel').
-- Laminação Fosca 250g 8,8x5,08 (mín. 250 un.):
--   4x0: 250=106, 500=130, 1000=170 · 4x4: 250=115, 500=136, 1000=176
-- Fosca + UV Localizado 4x0: 250=112, 500=136, 1000=176 ·
--   4x4: 250=118, 500=140, 1000=181
-- Reciclato 240g 4x0 8,8x4,8: 100=60, 250=64, 500=104, 1000=125
-- Mini Kraft 240g 1x0 4,25x4,8: 200=20, 500=36, 1000=57
-- Mini Couchê 250g Fosca 4x0 4,25x5,08: 500=119, 1000=147
-- Cartão quadrado NÃO existe na AtualCard: opção segue desativada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_products WHERE slug = 'cartoes-visita-100' AND matrix_group_key = 'papel') THEN
    -- Grupo tamanho volta à vitrine (padrão/mini); opções antigas fora.
    UPDATE public.partner_product_option_groups g
    SET active = TRUE, label = 'Tamanho', sort_order = 10, updated_at = NOW()
    FROM public.partner_products pp
    WHERE g.product_id = pp.id AND pp.slug = 'cartoes-visita-100' AND g.group_key = 'tamanho';
    UPDATE public.partner_product_options o SET active = FALSE, is_default = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'cartoes-visita-100' AND g.group_key = 'tamanho'
      AND o.option_key IN ('padrao-9x5', 'mini-9x4', 'quadrado-5x5');
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
    SELECT g.id, v.option_key, v.label, 0, 'total', NULL::integer, v.is_default, v.sort_order
    FROM (VALUES
      ('padrao', 'Padrão (8,8 cm)', TRUE, 10),
      ('mini', 'Mini (4,25 cm)', FALSE, 20)
    ) AS v(option_key, label, is_default, sort_order)
    JOIN public.partner_products pp ON pp.slug = 'cartoes-visita-100'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tamanho'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, is_default = EXCLUDED.is_default,
          sort_order = EXCLUDED.sort_order, updated_at = NOW();
    -- Coberturas e papéis novos (a mesma opção fosca serve padrão e mini;
    -- a matriz composta separa os custos por tamanho).
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
    SELECT g.id, v.option_key, v.label, 0, 'total', NULL::integer, FALSE, v.sort_order
    FROM (VALUES
      ('couche-250-fosca-4x0', 'Couchê 250g Laminação Fosca · só frente', 50),
      ('couche-250-fosca-4x4', 'Couchê 250g Laminação Fosca · frente e verso', 60),
      ('couche-250-fosca-uv-4x0', 'Couchê 250g Fosca + UV Localizado · só frente', 70),
      ('couche-250-fosca-uv-4x4', 'Couchê 250g Fosca + UV Localizado · frente e verso', 80),
      ('reciclato-240-4x0', 'Reciclato 240g · só frente', 90),
      ('kraft-240-1x0', 'Kraft 240g · 1 cor (mini)', 100)
    ) AS v(option_key, label, sort_order)
    JOIN public.partner_products pp ON pp.slug = 'cartoes-visita-100'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'papel'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, sort_order = EXCLUDED.sort_order, updated_at = NOW();
    -- Quantidade de 200 un. (mini Kraft): margem 75% fecha em R$ 35,90.
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
    SELECT g.id, 'q200', '200 un.', 0, 'total', 200, 75, FALSE, 15
    FROM public.partner_products pp
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'quantidade'
    WHERE pp.slug = 'cartoes-visita-100'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = TRUE, quantity_value = EXCLUDED.quantity_value,
          margin_percent = EXCLUDED.margin_percent, sort_order = EXCLUDED.sort_order, updated_at = NOW();
    UPDATE public.partner_products
    SET description = 'Padrão ou mini, couchê 250g/300g, laminação fosca, fosca com UV localizado ou reciclato, com cantos arredondados inclusos. 500 un. por R$ 89,90 no Couchê 250g.',
        matrix_group_key = 'tamanho+papel',
        cost_matrix = '{"padrao|couche-250-4x0":{"q100":3900,"q250":4100,"q500":4700,"q1000":6600},"padrao|couche-250-4x4":{"q100":4500,"q250":4900,"q500":6700,"q1000":7600},"padrao|couche-300-4x0":{"q100":5000,"q250":6000,"q500":6900,"q1000":9300},"padrao|couche-300-4x4":{"q100":6000,"q250":7100,"q500":9700,"q1000":11900},"padrao|couche-250-fosca-4x0":{"q250":10600,"q500":13000,"q1000":17000},"padrao|couche-250-fosca-4x4":{"q250":11500,"q500":13600,"q1000":17600},"padrao|couche-250-fosca-uv-4x0":{"q250":11200,"q500":13600,"q1000":17600},"padrao|couche-250-fosca-uv-4x4":{"q250":11800,"q500":14000,"q1000":18100},"padrao|reciclato-240-4x0":{"q100":6000,"q250":6400,"q500":10400,"q1000":12500},"mini|kraft-240-1x0":{"q200":2000,"q500":3600,"q1000":5700},"mini|couche-250-fosca-4x0":{"q500":11900,"q1000":14700}}'::jsonb,
        updated_at = NOW()
    WHERE slug = 'cartoes-visita-100';
  END IF;
END $$;

-- ===== Flyer A5: os valores 250=170, 500=243 são 4x4 (frente e verso) =====
-- A leitura logada de A5 4x0 coincide com os números do A6 e é suspeita:
-- NÃO aplicada. A5 4x0 fica indisponível (aguardando reverificação) e o
-- A5 4x4 entra só com 250/500 confirmados (1.000 não confirmado: fora).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.partner_products WHERE slug = 'panfletos-500' AND cost_matrix ? 'a5') THEN
    UPDATE public.partner_product_options o SET active = FALSE, is_default = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'panfletos-500'
      AND g.group_key = 'tamanho' AND o.option_key = 'a5';
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order, active)
    SELECT g.id, v.option_key, v.label, 0, 'total', NULL::integer, FALSE, v.sort_order, v.active
    FROM (VALUES
      ('a5-4x4', 'A5 (15×21 cm) · frente e verso', 20, TRUE),
      ('a5-4x0', 'A5 (15×21 cm) · só frente — aguardando reverificação', 21, FALSE)
    ) AS v(option_key, label, sort_order, active)
    JOIN public.partner_products pp ON pp.slug = 'panfletos-500'
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tamanho'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, active = EXCLUDED.active, sort_order = EXCLUDED.sort_order, updated_at = NOW();
    UPDATE public.partner_products
    SET cost_matrix = (cost_matrix - 'a5') || '{"a5-4x4":{"q250":17000,"q500":24300}}'::jsonb,
        updated_at = NOW()
    WHERE slug = 'panfletos-500';
  END IF;
END $$;

-- ===== Lona: ilhós metálico só existe na 440g (R$ 85/m² com ilhós) =====
-- Vira variante do material (delta +R$ 13/m² sobre a 440g sem ilhós);
-- sai o custo estimado de R$ 3/pedido do grupo ilhós. Na 280g, sem ilhós.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.partner_product_options o
    JOIN public.partner_product_option_groups g ON g.id = o.group_id
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE pp.slug = 'banner-lona' AND o.option_key = 'lona-440-ilhos'
  ) THEN
    INSERT INTO public.partner_product_options
      (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, margin_percent, is_default, sort_order)
    SELECT g.id, 'lona-440-ilhos', 'Lona 440g com ilhós metálicos', 2000, 'unit', NULL::integer, 66, FALSE, 15
    FROM public.partner_products pp
    JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'material'
    WHERE pp.slug = 'banner-lona'
    ON CONFLICT (group_id, option_key) DO UPDATE
      SET label = EXCLUDED.label, cost_delta_cents = EXCLUDED.cost_delta_cents,
          cost_scope = EXCLUDED.cost_scope, margin_percent = EXCLUDED.margin_percent,
          active = TRUE, sort_order = EXCLUDED.sort_order, updated_at = NOW();
    UPDATE public.partner_product_option_groups g SET active = FALSE, updated_at = NOW()
    FROM public.partner_products pp
    WHERE g.product_id = pp.id AND pp.slug = 'banner-lona' AND g.group_key = 'ilhos';
    UPDATE public.partner_product_options o SET active = FALSE, is_default = FALSE, updated_at = NOW()
    FROM public.partner_product_option_groups g
    JOIN public.partner_products pp ON pp.id = g.product_id
    WHERE o.group_id = g.id AND pp.slug = 'banner-lona' AND g.group_key = 'ilhos';
    UPDATE public.partner_products
    SET description = description || ' Ilhós metálicos disponíveis na lona 440g.',
        updated_at = NOW()
    WHERE slug = 'banner-lona' AND description NOT LIKE '%Ilhós metálicos disponíveis%';
  END IF;
END $$;

-- ===== Adesivo redondo 5x5: 100 un. custo R$ 33 =====
UPDATE public.partner_products
SET cost_matrix = jsonb_set(cost_matrix, '{5x5,q100}', '3300'::jsonb), updated_at = NOW()
WHERE slug = 'adesivos-personalizados' AND NOT (cost_matrix -> '5x5' ? 'q100');

-- ===== Fornecedor AtualCard: conclusão da comparação logada =====
UPDATE public.suppliers
SET notes = notes || ' Comparação logada 20/12/2026: preços logados = públicos (sem desconto automático de revendedor); custos da loja confirmados. Crédito pré-pago rende bônus de 0,5% a 2,5% (não aplicado aos custos por ora). Agente Oficial (10% de comissão) segue como canal a solicitar por e-mail — não afeta custos.',
    updated_at = NOW()
WHERE source = 'atualcard' AND notes NOT LIKE '%Comparação logada 20/12/2026%';
