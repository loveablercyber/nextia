-- Produtos restantes da Uma Penca (aprovado pelo Antonio em 20/12/2026):
-- moletom, cropped, camiseta infantil, babylook, algodão peruano e body
-- de bebê, com os preços-base reais capturados no painel da loja
-- umapenca.com/nextia em 20/12/2026. Mesmo modelo da 0044: base + 18%
-- sobre o lucro + R$ 1,00/peça no Margin Guard (lucro líquido ≥ 25% do
-- custo), venda arredondada ,90 para cima, produção de 6 dias úteis
-- (prazo oficial corrigido na 0045). Migração idempotente: itens novos
-- com ON CONFLICT DO NOTHING — edições posteriores do Admin (preço,
-- custo, prazo, opções desativadas) são preservadas em reexecuções.
-- Fotos provisórias reaproveitadas até as oficiais do fornecedor.
-- Tamanhos de infantil e body são grade plausível estimada (não
-- capturada no painel) — confirmar na grade oficial antes de vender.

-- ===== Novos itens de vestuário (Uma Penca) =====
-- Moletom 129,90→209,90 · Cropped 44,90→74,90 · Infantil 39,90→64,90 ·
-- Babylook 49,90→84,90 · Algodão peruano 99,90→159,90 · Body 39,90→64,90.
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url,
   delivery_days, production_days, kind, recurring, badge, sort_order,
   pricing_mode, margin_percent, min_margin_percent, base_quantity, sale_rounding,
   supplier_fee_percent, supplier_fee_fixed_cents)
VALUES
  ('moletom-personalizado', 'Moletom personalizado', 'personalizados',
   'Moletom com a sua logo para a equipe nos dias frios. R$ 209,90/un.',
   20990, 12990, 'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto', FALSE, NULL, 41,
   'per_unit', 61.5, 25, 1, '90', 18, 100),
  ('babylook-personalizada', 'Babylook personalizada', 'personalizados',
   'Babylook feminina com a sua logo para a equipe. R$ 84,90/un.',
   8490, 4990, 'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto', FALSE, NULL, 42,
   'per_unit', 70, 25, 1, '90', 18, 100),
  ('cropped-personalizado', 'Cropped personalizado', 'personalizados',
   'Cropped com a sua arte, peça forte para salões e lojas. R$ 74,90/un.',
   7490, 4490, 'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto', FALSE, NULL, 43,
   'per_unit', 66.7, 25, 1, '90', 18, 100),
  ('camiseta-algodao-peruano', 'Camiseta algodão peruano', 'personalizados',
   'Camiseta premium em algodão peruano com a sua marca. R$ 159,90/un.',
   15990, 9990, 'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto', FALSE, NULL, 44,
   'per_unit', 60, 25, 1, '90', 18, 100),
  ('camiseta-infantil-personalizada', 'Camiseta infantil personalizada', 'personalizados',
   'Camiseta infantil com a sua arte para a criançada. R$ 64,90/un.',
   6490, 3990, 'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto', FALSE, NULL, 45,
   'per_unit', 62.6, 25, 1, '90', 18, 100),
  ('body-bebe-personalizado', 'Body de bebê personalizado', 'personalizados',
   'Body de bebê com a sua arte, presente e revenda. R$ 64,90/un.',
   6490, 3990, 'Uma Penca', '/loja/uniforme.jpg', 7, 6, 'produto', FALSE, NULL, 46,
   'per_unit', 62.6, 25, 1, '90', 18, 100)
ON CONFLICT (slug) DO NOTHING;

-- ===== Configuradores: cor, tamanho, quantidade, técnica e arte =====
-- Mesma estrutura do uniforme pós-0044. A técnica entra só com a estampa
-- tradicional: os preços-base de frente e costas/bordado destes itens
-- não foram capturados — sem delta inventado.
INSERT INTO public.partner_product_option_groups
  (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
SELECT pp.id, v.group_key, v.label, v.input_type, TRUE, v.sort_order, v.min_value, v.max_value
FROM (VALUES
  ('cor', 'Cor', 'select', 20, NULL::numeric, NULL::numeric),
  ('tamanho', 'Tamanho', 'select', 30, NULL, NULL),
  ('quantidade', 'Quantidade', 'quantity', 40, 1, 50),
  ('tecnica', 'Técnica', 'select', 50, NULL, NULL),
  ('arte', 'Arte', 'art', 70, NULL, NULL)
) AS v(group_key, label, input_type, sort_order, min_value, max_value)
JOIN public.partner_products pp ON pp.slug IN
  ('moletom-personalizado', 'babylook-personalizada', 'cropped-personalizado',
   'camiseta-algodao-peruano', 'camiseta-infantil-personalizada', 'body-bebe-personalizado')
ON CONFLICT (product_id, group_key) DO NOTHING;

-- Cores reais capturadas da camiseta Uma Penca (15), sem delta de custo.
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, 0, 'unit', NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('preto', 'Preto', TRUE, 10), ('branco', 'Branco', FALSE, 20),
  ('cinza', 'Cinza', FALSE, 30), ('azul-marinho', 'Azul marinho', FALSE, 40),
  ('vermelho', 'Vermelho', FALSE, 50), ('verde', 'Verde', FALSE, 60),
  ('verde-oliva', 'Verde oliva', FALSE, 70), ('azul', 'Azul', FALSE, 80),
  ('laranja', 'Laranja', FALSE, 90), ('roxo', 'Roxo', FALSE, 100),
  ('bordo', 'Bordô', FALSE, 110), ('rosa', 'Rosa', FALSE, 120),
  ('rosa-claro', 'Rosa claro', FALSE, 130), ('areia', 'Areia', FALSE, 140),
  ('vinho', 'Vinho', FALSE, 150)
) AS v(option_key, label, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug IN
  ('moletom-personalizado', 'babylook-personalizada', 'cropped-personalizado',
   'camiseta-algodao-peruano', 'camiseta-infantil-personalizada', 'body-bebe-personalizado')
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'cor'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- Tamanhos adulto P–XG (mesma grade do uniforme), sem delta.
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, 0, 'unit', NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('P', 'P', FALSE, 10), ('M', 'M', TRUE, 20), ('G', 'G', FALSE, 30),
  ('GG', 'GG', FALSE, 40), ('XG', 'XG', FALSE, 50)
) AS v(option_key, label, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug IN
  ('moletom-personalizado', 'babylook-personalizada', 'cropped-personalizado',
   'camiseta-algodao-peruano')
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tamanho'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- Tamanhos infantis (grade estimada por idade — confirmar na oficial).
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, 0, 'unit', NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('2', '2 anos', FALSE, 10), ('4', '4 anos', FALSE, 20),
  ('6', '6 anos', FALSE, 30), ('8', '8 anos', TRUE, 40),
  ('10', '10 anos', FALSE, 50), ('12', '12 anos', FALSE, 60),
  ('14', '14 anos', FALSE, 70)
) AS v(option_key, label, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = 'camiseta-infantil-personalizada'
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tamanho'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- Tamanhos de body de bebê (grade estimada por meses — confirmar).
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, 0, 'unit', NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('RN', 'RN (recém-nascido)', FALSE, 10), ('P', 'P (0–3 meses)', FALSE, 20),
  ('M', 'M (3–6 meses)', TRUE, 30), ('G', 'G (6–9 meses)', FALSE, 40),
  ('GG', 'GG (9–12 meses)', FALSE, 50)
) AS v(option_key, label, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = 'body-bebe-personalizado'
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tamanho'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- Técnica: só a estampa tradicional (base capturada); frente e
-- costas/bordado aguardam captura dos preços-base destes itens.
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, 'estampa-tradicional', 'Estampa tradicional', 0, 'unit', NULL::integer, TRUE, 10
FROM public.partner_products pp
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'tecnica'
WHERE pp.slug IN
  ('moletom-personalizado', 'babylook-personalizada', 'cropped-personalizado',
   'camiseta-algodao-peruano', 'camiseta-infantil-personalizada', 'body-bebe-personalizado')
ON CONFLICT (group_id, option_key) DO NOTHING;

-- Arte: mesmo padrão dos itens POD da 0044.
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, 'total', NULL::integer, v.is_default, v.sort_order
FROM (VALUES
  ('upload', 'Enviar minha arte (upload)', 0, TRUE, 10),
  ('logo-do-site', 'Usar a logo do meu site', 0, FALSE, 20),
  ('criar-com-minha-logo', 'Criar arte com a minha logo', 1500, FALSE, 30)
) AS v(option_key, label, cost_delta_cents, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug IN
  ('moletom-personalizado', 'babylook-personalizada', 'cropped-personalizado',
   'camiseta-algodao-peruano', 'camiseta-infantil-personalizada', 'body-bebe-personalizado')
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = 'arte'
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Fornecedor Uma Penca: itens restantes registrados =====
UPDATE public.suppliers
SET notes = notes || ' Itens restantes capturados no painel em 20/12/2026 e aplicados na 0046: moletom 129,90 · cropped 44,90 · infantil 39,90 · babylook 49,90 · algodão peruano 99,90 · body 39,90. Tamanhos de infantil/body são grade estimada (confirmar na oficial); frente e costas/bordado destes itens aguardam captura de preço-base.',
    updated_at = NOW()
WHERE source = 'umapenca' AND notes NOT LIKE '%Itens restantes capturados%';
