-- Configurador corrigido (defeitos encontrados pelo Antonio no staging em
-- 21/12/2026): opções de arte claras e briefing da arte criada pela equipe.
--
-- 1. supplier_orders.art_briefing (JSONB): nome do negócio, cores e texto
--    informados quando o cliente escolhe "Criar a arte para mim" sem enviar
--    logo. A logo nesse fluxo é opcional; se enviada, o arquivo é gravado
--    nas colunas art_* existentes (o servidor passou a gravar também no
--    modo de criação).
-- 2. Rótulos das opções de arte sem ambiguidade:
--    - upload                -> "Enviar minha arte pronta"
--    - criar-com-minha-logo  -> "Criar a arte para mim"
--    - logo-do-site          -> "Usar a logo do meu site Nextia (já cadastrada)"
--    (a última só aparece para cliente logado com site Nextia e logo
--    cadastrada — regra aplicada no configurador e no servidor).
-- 3. A opção logo-do-site passa a existir em todos os grupos de arte
--    (produtos Uma Penca das migrações 0044/0046 só tinham upload/criar).
-- 4. Grupo de arte sem opção padrão: upload vira o padrão (o padrão antigo
--    do cliente, "logo do site", era o que confundia).
--
-- Idempotente e preservando edições do Admin: os rótulos só mudam onde
-- ainda estão os textos semeados antigos; a inserção usa ON CONFLICT.

ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS art_briefing JSONB;

-- ===== Rótulos claros das opções de arte =====
UPDATE public.partner_product_options o
SET label = 'Enviar minha arte pronta', updated_at = NOW()
FROM public.partner_product_option_groups g
WHERE o.group_id = g.id
  AND g.input_type = 'art'
  AND o.option_key = 'upload'
  AND o.label IN ('Enviar minha arte (upload)', 'Enviar minha arte', 'Enviar arte (upload)');

UPDATE public.partner_product_options o
SET label = 'Criar a arte para mim', updated_at = NOW()
FROM public.partner_product_option_groups g
WHERE o.group_id = g.id
  AND g.input_type = 'art'
  AND o.option_key = 'criar-com-minha-logo'
  AND o.label IN ('Criar arte com a minha logo', 'Criar com minha logo', 'Criar arte com minha logo');

UPDATE public.partner_product_options o
SET label = 'Usar a logo do meu site Nextia (já cadastrada)', updated_at = NOW()
FROM public.partner_product_option_groups g
WHERE o.group_id = g.id
  AND g.input_type = 'art'
  AND o.option_key = 'logo-do-site'
  AND o.label IN ('Usar a logo do meu site', 'Usar logo do meu site');

-- ===== Opção "logo do site" em todos os grupos de arte =====
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order, active)
SELECT g.id, 'logo-do-site', 'Usar a logo do meu site Nextia (já cadastrada)', 0, 'total', NULL, FALSE, 20, TRUE
FROM public.partner_product_option_groups g
WHERE g.input_type = 'art'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Matriz: deltas legados de dimensão/quantidade zerados =====
-- O seed antigo (0037) gravou deltas de custo nas opções de quantidade dos
-- cartões; na matriz o custo é o da combinação exata e delta nessas opções
-- não tem significado (o motor também os ignora). Zera para o Admin não
-- mostrar valores que não valem.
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

-- ===== Padrão do grupo de arte: upload quando nenhum padrão existe =====
UPDATE public.partner_product_options o
SET is_default = TRUE, updated_at = NOW()
FROM public.partner_product_option_groups g
WHERE o.group_id = g.id
  AND g.input_type = 'art'
  AND o.option_key = 'upload'
  AND NOT EXISTS (
    SELECT 1 FROM public.partner_product_options d
    WHERE d.group_id = g.id AND d.is_default = TRUE
  );
