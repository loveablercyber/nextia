-- 0056 — Matriz: deltas legados de dimensão/quantidade zerados (21/12/2026).
--
-- O seed antigo (0037) gravou deltas de custo nas opções de quantidade dos
-- cartões (ex.: q500 = 2600). Na matriz o custo é o da combinação exata
-- (dimensão × quantidade) e delta nessas opções não tem significado: o
-- motor passou a ignorá-los (senão o Margin Guard inflava o preço acima do
-- preço público da combinação — cartões 250g/500un saíam R$ 91,25 em vez
-- de R$ 89,90 no staging). Esta migração zera os valores gravados para o
-- Admin não mostrar deltas que não valem.
--
-- Idempotente: só atualiza onde o delta ainda está diferente de zero.

UPDATE public.partner_product_options o
SET cost_delta_cents = 0, updated_at = NOW()
FROM public.partner_product_option_groups g
JOIN public.partner_products p ON p.id = g.product_id
WHERE o.group_id = g.id
  AND p.pricing_mode = 'matrix'
  AND o.cost_delta_cents <> 0
  AND (
    g.input_type = 'quantity_select'
    OR g.group_key = ANY (string_to_array(COALESCE(p.matrix_group_key, ''), '+'))
  );
