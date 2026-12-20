-- Modelos Premium vendidos NA NEXTIA (correção do Antonio, 20/12/2026):
-- sem link de afiliado e sem link de demonstração. O cliente paga o preço
-- Nextia (custo do modelo na fonte, convertido, + margem com Margin Guard)
-- pelo checkout Nextia; o pedido gera a etapa "comprar licença" para o
-- Antonio adquirir a licença do projeto na fonte (TemplateMonster; depois
-- CodeCanyon/ThemeForest, inativas por padrão) e entregar o site pronto.
-- Nunca entregar/revender os arquivos-fonte do template como produto.

ALTER TABLE public.partner_products
  ADD COLUMN IF NOT EXISTS source TEXT CHECK (source IN ('templatemonster', 'codecanyon', 'themeforest')),
  ADD COLUMN IF NOT EXISTS cost_usd_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_usd_cents >= 0),
  ADD COLUMN IF NOT EXISTS usd_brl_rate NUMERIC NOT NULL DEFAULT 5.40 CHECK (usd_brl_rate > 0);

ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS license_status TEXT CHECK (license_status IN ('pendente', 'comprada', 'entregue')),
  ADD COLUMN IF NOT EXISTS license_order_ref TEXT,
  ADD COLUMN IF NOT EXISTS license_purchased_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS license_note TEXT;

-- Seed: 8 modelos premium (custos em US$ estimados, para ajuste no Admin).
-- Preço Nextia = custo US$ × 5,40 × (1 + margem 60%), arredondado para cima.
-- Ex.: US$ 59,00 × 5,40 = R$ 318,60 × 1,60 = R$ 509,76 → R$ 509,76 (50976).
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url, delivery_days, kind, recurring, badge, sort_order, source, cost_usd_cents, usd_brl_rate, margin_percent, min_margin_percent, pricing_mode, base_quantity)
VALUES
  ('premium-salao-beleza-1', 'Modelo Premium — Salão & Beleza', 'modelos', 'Site pronto com este modelo: instalação, seus textos e fotos, agendamento e publicação. A licença do modelo é comprada para o seu projeto.', 50976, 31860, 'TemplateMonster (licença)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 110, 'templatemonster', 5900, 5.40, 60, 25, 'fixed', 1),
  ('premium-salao-beleza-2', 'Modelo Premium — Spa & Estética', 'modelos', 'Site pronto com este modelo: instalação, tratamentos, preços e publicação. A licença do modelo é comprada para o seu projeto.', 68256, 42660, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 120, 'templatemonster', 7900, 5.40, 60, 25, 'fixed', 1),
  ('premium-advocacia-1', 'Modelo Premium — Advocacia Clássica', 'modelos', 'Site pronto com este modelo: áreas de atuação, equipe, formulário de consulta e publicação. A licença do modelo é comprada para o seu projeto.', 59616, 37260, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 130, 'templatemonster', 6900, 5.40, 60, 25, 'fixed', 1),
  ('premium-advocacia-2', 'Modelo Premium — Escritório Moderno', 'modelos', 'Site pronto com este modelo: blog jurídico, captação de casos e publicação. A licença do modelo é comprada para o seu projeto.', 76896, 48060, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 140, 'templatemonster', 8900, 5.40, 60, 25, 'fixed', 1),
  ('premium-restaurante-1', 'Modelo Premium — Restaurante & Delivery', 'modelos', 'Site pronto com este modelo: cardápio digital, reservas e publicação. A licença do modelo é comprada para o seu projeto.', 50976, 31860, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 150, 'templatemonster', 5900, 5.40, 60, 25, 'fixed', 1),
  ('premium-restaurante-2', 'Modelo Premium — Cafeteria & Bistrô', 'modelos', 'Site pronto com este modelo: menu, galeria, horários e publicação. A licença do modelo é comprada para o seu projeto.', 42336, 26460, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 160, 'templatemonster', 4900, 5.40, 60, 25, 'fixed', 1),
  ('premium-loja-1', 'Modelo Premium — Loja de Moda', 'modelos', 'Site pronto com este modelo: catálogo, lookbook e publicação. A licença do modelo é comprada para o seu projeto.', 68256, 42660, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 170, 'templatemonster', 7900, 5.40, 60, 25, 'fixed', 1),
  ('premium-loja-2', 'Modelo Premium — Loja Multiuso', 'modelos', 'Site pronto com este modelo: categorias, busca, páginas de produto e publicação. A licença do modelo é comprada para o seu projeto.', 59616, 37260, 'TemplateMonster (licença)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 180, 'templatemonster', 6900, 5.40, 60, 25, 'fixed', 1)
ON CONFLICT (slug) DO NOTHING;

-- Modelos premium por assinatura (modelo antigo) saem da vitrine.
UPDATE public.partner_products
SET active = FALSE, updated_at = NOW()
WHERE slug IN ('modelo-premium-salao', 'modelo-premium-barbearia');
