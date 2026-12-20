-- Link direto do PRODUTO no fornecedor (pedido do Antonio, 20/12/2026):
-- no Admin, cada produto/modelo tem o botão "Abrir produto no fornecedor"
-- (premium: "Abrir modelo no fornecedor") que cai direto na página do
-- item no fornecedor para comprar, sem procurar no catálogo dele.
--
-- A coluna source_url já existe (migração 0047, usada pelos 24 modelos
-- TemplateMonster). Esta migração semeia as URLs dos produtos AtualCard e
-- Uma Penca. O link é interno (Admin); nunca vai para a vitrine pública
-- (serializeStoreProduct só expõe sourceUrl com includeCost/Admin).
--
-- Idempotente: só preenche onde source_url está NULL — edições do Admin
-- são preservadas em reaplicações.

-- ===== AtualCard (URLs públicas oficiais verificadas em 20/12/2026) =====
-- Cartões de visita (página do produto Couchê 250g; as opções de papel,
-- cobertura, tamanho e quantidade são escolhidas na própria página).
UPDATE public.partner_products
SET source_url = 'https://www.atualcard.com.br/cartoes-de-visita/74/75/cartoes-de-visita-couche-250g-4x1-laminacao-fosca-8-8x5-08-cm-500-20773'
WHERE slug = 'cartoes-visita-100' AND source_url IS NULL;

-- Flyers/panfletos (página do produto Flyer; tamanho/papel/quantidade na página).
UPDATE public.partner_products
SET source_url = 'https://www.atualcard.com.br/flyer/134/8893/folders--flyers-e-panfletos-reciclato-240g-4x4-laminacao-fosca-27x20-cm-1000-19550'
WHERE slug IN ('panfletos-500', 'panfleto-sulfite') AND source_url IS NULL;

-- Lona por m² (280g/440g e ilhós escolhidos na página).
UPDATE public.partner_products
SET source_url = 'https://www.atualcard.com.br/lona-grande-formato/37/4990'
WHERE slug = 'banner-lona' AND source_url IS NULL;

-- Adesivo redondo (tamanhos 3x3/5x5 etc. na página).
UPDATE public.partner_products
SET source_url = 'https://www.atualcard.com.br/adesivo-redondo/1/7564/adesivo-redondo-adesivo-papel-couche-90g-4x0-sem-verniz-5x5-cm-250-488086'
WHERE slug = 'adesivos-personalizados' AND source_url IS NULL;

-- banner-bastao: URL pública oficial não capturada em 20/12/2026 (só
-- subdomínios de gráficas parceiras exibiam o produto). Fica NULL até o
-- Antonio colar o link no Admin (campo "Link do produto no fornecedor").

-- ===== Uma Penca (loja umapenca.com/nextia, produtos-base criados em 20/12/2026) =====
-- Os 3 produtos-base já existem no painel da loja: link direto do produto.
UPDATE public.partner_products
SET source_url = 'https://umapenca.com/painel/produtos/507092'
WHERE slug = 'uniforme-salao' AND source_url IS NULL;

UPDATE public.partner_products
SET source_url = 'https://umapenca.com/painel/produtos/507094'
WHERE slug = 'caneca-personalizada' AND source_url IS NULL;

UPDATE public.partner_products
SET source_url = 'https://umapenca.com/painel/produtos/507097'
WHERE slug = 'ecobag-personalizada' AND source_url IS NULL;

-- Demais personalizados ainda não têm produto criado na loja Uma Penca:
-- o link abre a lista de produtos do painel (onde o produto é criado/
-- comprado). Trocar pelo link direto do produto quando ele for criado.
UPDATE public.partner_products
SET source_url = 'https://umapenca.com/painel/produtos/list'
WHERE slug IN (
  'caneca-termica', 'bone-personalizado', 'bone-trucker',
  'azulejo-personalizado', 'quadro-personalizado', 'garrafa-personalizada',
  'copo-termico-personalizado', 'moletom-personalizado', 'cropped-personalizado',
  'camiseta-infantil-personalizada', 'babylook-personalizada',
  'camiseta-algodao-peruano', 'body-bebe-personalizado'
) AND source_url IS NULL;
