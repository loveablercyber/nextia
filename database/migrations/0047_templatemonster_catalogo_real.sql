-- Catálogo real TemplateMonster (captura pública de 20/12/2026 — ver
-- proactivity/2026-12-20-nextia-templatemonster/captura-catalogo-templatemonster.md).
--
-- MODELO FECHADO PELO ANTONIO (20/12/2026): licença PERSONAL comprada na
-- conta TemplateMonster do PRÓPRIO CLIENTE (conta criada com os dados/e-mail
-- do cliente, com consentimento dele no checkout; o cliente define a própria
-- senha pelo link de ativação — a Nextia nunca guarda a senha dele). Sem
-- conta de revenda, sem afiliado, sem assinatura (MonsterONE fora). 1 licença
-- por cliente (1 projeto dele) — sem contador de reuso.
--
-- Preço: custo Personal USD × câmbio efetivo (6,05; mercado 5,68 registrado)
-- × 1,60 (margem 60%) ÷ (1 − taxa MP 4,99% ilustrativa), arredondado ,90
-- para cima. Fórmula permanente em dólar no motor (computeLicenseSaleCents):
-- recalcula do custo USD × câmbio editável, nunca abaixo do custo + margem
-- mínima líquida da taxa (Margin Guard). Instalação = tempo do Antonio,
-- configurável (padrão R$ 199).
--
-- Fluxo pós-venda registrado no pedido: pagamento confirmado → criar conta
-- TM com o e-mail do cliente → cliente ativa e define a senha → comprar a
-- licença Personal na conta dele (nº do pedido, data, custo real) → entregar
-- o acesso (só o modelo) ou instalar no subdomínio e entregar (instalação).
-- Nada é comprado antes da venda.
--
-- Imagens: a URL do CDN da TM fica registrada como referência interna
-- (source_image_url) e NÃO é exibida publicamente (sem hotlink). A vitrine
-- usa imagem própria da Nextia (photo_url), trocável no Admin pelo screenshot
-- do site instalado após a licença comprada.
--
-- Migração idempotente: colunas com IF NOT EXISTS, modelos com
-- ON CONFLICT DO NOTHING (edições do Admin preservadas) e desativação do
-- seed estimado guardada por fx_updated_at (só roda uma vez).

-- ===== Novos campos do modelo premium =====
ALTER TABLE public.partner_products
  ADD COLUMN IF NOT EXISTS segment TEXT,
  ADD COLUMN IF NOT EXISTS source_product_ref TEXT,
  ADD COLUMN IF NOT EXISTS source_url TEXT,
  ADD COLUMN IF NOT EXISTS source_image_url TEXT,
  ADD COLUMN IF NOT EXISTS fx_market_rate NUMERIC NOT NULL DEFAULT 5.68 CHECK (fx_market_rate > 0),
  ADD COLUMN IF NOT EXISTS fx_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mp_fee_percent NUMERIC NOT NULL DEFAULT 4.99 CHECK (mp_fee_percent >= 0 AND mp_fee_percent < 90),
  ADD COLUMN IF NOT EXISTS tax_reserve_percent NUMERIC NOT NULL DEFAULT 0 CHECK (tax_reserve_percent >= 0 AND tax_reserve_percent < 90);

-- ===== Pedido: consentimento, conta TM do cliente e licença Personal =====
ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS tm_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS tm_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tm_account_email TEXT,
  ADD COLUMN IF NOT EXISTS tm_account_status TEXT CHECK (tm_account_status IN ('pendente', 'criada', 'ativada')),
  ADD COLUMN IF NOT EXISTS tm_account_created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS license_type TEXT NOT NULL DEFAULT 'Personal',
  ADD COLUMN IF NOT EXISTS license_cost_usd_cents INTEGER CHECK (license_cost_usd_cents IS NULL OR license_cost_usd_cents >= 0),
  ADD COLUMN IF NOT EXISTS license_cost_brl_cents INTEGER CHECK (license_cost_brl_cents IS NULL OR license_cost_brl_cents >= 0),
  ADD COLUMN IF NOT EXISTS license_project_name TEXT;

-- Etapas da licença no pedido: pendente → conta_criada (aguardando o cliente
-- ativar e definir a senha) → comprada → entregue.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'supplier_orders_license_status_check'
      AND conrelid = 'public.supplier_orders'::regclass
  ) THEN
    ALTER TABLE public.supplier_orders DROP CONSTRAINT supplier_orders_license_status_check;
  END IF;
  ALTER TABLE public.supplier_orders
    ADD CONSTRAINT supplier_orders_license_status_check
    CHECK (license_status IN ('pendente', 'conta_criada', 'comprada', 'entregue'));
END $$;

-- ===== 24 modelos reais capturados (preço pelo custo Personal) =====
-- sale_price_cents = preço "só o modelo"; o motor recalcula ao vivo de
-- cost_usd_cents (Personal) × usd_brl_rate (efetivo 6,05) com margem 60%,
-- taxa MP 4,99% e arredondamento ,90. Com instalação soma install_fee_cents
-- (R$ 199, configurável). Fotos próprias provisórias por segmento até o
-- screenshot do site instalado (pós-licença).
INSERT INTO public.partner_products
  (slug, name, category, description, sale_price_cents, cost_cents, supplier, photo_url,
   delivery_days, kind, recurring, badge, sort_order, source, cost_usd_cents, usd_brl_rate,
   margin_percent, min_margin_percent, pricing_mode, base_quantity, install_fee_cents,
   install_fee_percent, sale_rounding, segment, source_product_ref, source_url, source_image_url,
   fx_market_rate, fx_updated_at, mp_fee_percent, tax_reserve_percent)
VALUES
  -- Salão de beleza
  ('premium-salao-gracell', 'Modelo Premium — Gracell (Salão de Beleza)', 'modelos',
   'Site elegante para salões de beleza, com apresentação dos serviços, galeria de trabalhos e área de agendamento em destaque. Visual claro e feminino, pensado para transmitir cuidado e profissionalismo logo na primeira tela.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 111,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'saloes', '71864',
   'https://www.templatemonster.com/wordpress-themes/gracell-beauty-salon-elementor-wordpress-theme-71864.html',
   'https://s.tmimgcdn.com/scr/71800/71864-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-salao-durand', 'Modelo Premium — Durand (Salão de Beleza)', 'modelos',
   'Modelo consagrado para salões e barbearias premium, com visual sofisticado, tabela de serviços e preços, equipe e depoimentos de clientes. Ideal para negócios que querem um site completo e com presença forte.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 112,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'saloes', '58991',
   'https://www.templatemonster.com/wordpress-themes/durand-wordpress-theme-58991.html',
   'https://s.tmimgcdn.com/scr/58900/58991-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-salao-stylone', 'Modelo Premium — Stylone (Salão de Beleza)', 'modelos',
   'Site moderno para salões de cabelo, com visual leve, seções de serviços, galeria e chamada para agendamento. Boa opção para salões que querem começar com um site bonito sem complicação.',
   51990, 30855, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 113,
   'templatemonster', 5100, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'saloes', '72037',
   'https://www.templatemonster.com/wordpress-themes/stylone-beauty-hair-salon-elementor-wordpress-theme-72037.html',
   'https://s.tmimgcdn.com/scr/72000/72037-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Barbearia
  ('premium-barbearia-jericho', 'Modelo Premium — Jericho (Barbearia)', 'modelos',
   'Barbearia clássica com visual masculino e marcante: serviços, barbeiros, preços e agendamento online. Um dos modelos de barbearia mais vendidos da plataforma, com presença forte no celular.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 121,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'barbearia', '61382',
   'https://www.templatemonster.com/wordpress-themes/61382.html',
   'https://s.tmimgcdn.com/scr/61300/61382-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-barbearia-barlabs', 'Modelo Premium — Barlabs (Barbearia)', 'modelos',
   'Site de barbearia com visual contemporâneo, agenda de horários, apresentação dos profissionais e galeria de cortes. Feito para barbearias que vivem de horário marcado e retorno de clientes.',
   49990, 29645, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 122,
   'templatemonster', 4900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'barbearia', '430127',
   'https://www.templatemonster.com/wordpress-themes/barlabs-barber-shop-wordpress-theme-430127.html',
   'https://s.tmimgcdn.com/scr/430100/430127-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-barbearia-clip-cut', 'Modelo Premium — Clip & Cut (Barbearia)', 'modelos',
   'Modelo direto e acessível para barbearias e salões, já preparado para agendamento online. Visual limpo, rápido no celular e com as informações essenciais bem organizadas.',
   32690, 19360, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 123,
   'templatemonster', 3200, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'barbearia', '545756',
   'https://www.templatemonster.com/wordpress-themes/clip-amp-cut-barber-shop-amp-hair-salon-elementor-wordpress-theme-545756.html',
   'https://s.tmimgcdn.com/scr/545700/545756-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Estética / Spa
  ('premium-estetica-soothery', 'Modelo Premium — Soothery (Estética & Spa)', 'modelos',
   'Site sereno para spas e clínicas de estética, com tratamentos, pacotes e agendamento em evidência. Visual relaxante que combina com massagem, bem-estar e cuidados com a pele.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 131,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'clinica-estetica', '64365',
   'https://www.templatemonster.com/wordpress-themes/64365.html',
   'https://s.tmimgcdn.com/scr/64300/64365-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-estetica-espero', 'Modelo Premium — Espero (Estética & Spa)', 'modelos',
   'Modelo refinado para spas e centros de estética, com apresentação de terapias, equipe e reservas. Visual premium para negócios que vendem experiência e relaxamento.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 132,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'clinica-estetica', '62485',
   'https://www.templatemonster.com/wordpress-themes/62485.html',
   'https://s.tmimgcdn.com/scr/62400/62485-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-estetica-skinfair', 'Modelo Premium — Skinfair (Estética & Spa)', 'modelos',
   'Site delicado para cuidados com a pele, estética facial e spas de beleza. Destaca tratamentos, antes e depois e chamada para avaliação, com visual leve e confiável.',
   41790, 24805, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/hero.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 133,
   'templatemonster', 4100, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'clinica-estetica', '275658',
   'https://www.templatemonster.com/wordpress-themes/skinfair-skin-care-spa-and-beauty-elementor-wordpress-theme-275658.html',
   'https://s.tmimgcdn.com/scr/275600/275658-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Restaurante
  ('premium-restaurante-la-food', 'Modelo Premium — La Food (Restaurante)', 'modelos',
   'Site apetitoso para restaurantes, com cardápio em destaque, fotos dos pratos, reservas e localização. Visual que valoriza a comida e facilita o pedido e a reserva pelo celular.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 141,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'restaurantes', '62451',
   'https://www.templatemonster.com/wordpress-themes/62451.html',
   'https://s.tmimgcdn.com/scr/62400/62451-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-restaurante-ricardo', 'Modelo Premium — Ricardo (Restaurante)', 'modelos',
   'Modelo clássico e elegante para restaurantes e casas de gastronomia, com menu completo, história da casa, galeria e reservas. Presença digital à altura de uma boa mesa.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 142,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'restaurantes', '58952',
   'https://www.templatemonster.com/wordpress-themes/58952.html',
   'https://s.tmimgcdn.com/scr/58900/58952-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-restaurante-come-eat', 'Modelo Premium — Come&Eat (Restaurante)', 'modelos',
   'Site moderno e versátil para restaurantes, lanchonetes e delivery, com cardápio, promoções e pedidos em destaque. Visual vibrante feito para transformar visita em pedido.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 143,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'restaurantes', '76607',
   'https://www.templatemonster.com/wordpress-themes/come-eat-restaurant-multipurpose-modern-elementor-wordpress-theme-76607.html',
   'https://s.tmimgcdn.com/scr/76600/76607-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Loja / E-commerce
  ('premium-loja-woostroid2', 'Modelo Premium — Woostroid2 (Loja Virtual)', 'modelos',
   'Loja virtual completa e um dos modelos de e-commerce mais vendidos da plataforma: catálogo, busca, promoções e checkout prontos. Base forte para vender produtos online com visual profissional.',
   62190, 36905, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 151,
   'templatemonster', 6100, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'lojas-varejo', '63000',
   'https://www.templatemonster.com/woocommerce-themes/woostroid.html',
   'https://s.tmimgcdn.com/scr/63000/63000-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-loja-mania', 'Modelo Premium — Mania (Loja de Moda)', 'modelos',
   'Loja de moda com visual editorial, coleções em destaque e páginas de produto caprichadas. Para marcas de vestuário e acessórios que vendem pela imagem.',
   72390, 42955, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 152,
   'templatemonster', 7100, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'lojas-varejo', '114299',
   'https://www.templatemonster.com/woocommerce-themes/mania-online-fashion-store-woocommerce-theme-114299.html',
   'https://s.tmimgcdn.com/scr/114200/114299-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-loja-paletto', 'Modelo Premium — Paletto (Loja de Cosméticos)', 'modelos',
   'Loja de cosméticos e beleza com visual suave e elegante, vitrine de produtos, kits e promoções. Ideal para quem vende maquiagem, skincare e perfumaria online.',
   62190, 36905, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 153,
   'templatemonster', 6100, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'lojas-varejo', '70583',
   'https://www.templatemonster.com/woocommerce-themes/paletto-cosmetic-store-elementor-woocommerce-theme-70583.html',
   'https://s.tmimgcdn.com/scr/70500/70583-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Clínica / Odonto
  ('premium-clinica-dentalcare', 'Modelo Premium — DentalCare (Odontologia)', 'modelos',
   'Site para clínicas odontológicas com tratamentos, equipe, convênios e agendamento de avaliação. Visual limpo e confiável, pensado para converter visita em consulta marcada.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 161,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'clinicas-saude', '65156',
   'https://www.templatemonster.com/wordpress-themes/65156.html',
   'https://s.tmimgcdn.com/scr/65100/65156-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-clinica-dental', 'Modelo Premium — Dental (Odontologia)', 'modelos',
   'Modelo odontológico consolidado, com serviços, depoimentos de pacientes e chamada para agendamento. Presença profissional para dentistas e clínicas que querem mais pacientes.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 162,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'clinicas-saude', '54990',
   'https://www.templatemonster.com/wordpress-themes/54990.html',
   'https://s.tmimgcdn.com/scr/54900/54990-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-clinica-beclinic', 'Modelo Premium — BeClinic (Clínicas)', 'modelos',
   'Modelo médico versátil com versões para odontologia, estética e clínicas em geral: especialidades, médicos, agendamento e blog de saúde. Um dos mais vendidos da categoria médica.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/premium.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 163,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'clinicas-saude', '58654',
   'https://www.templatemonster.com/wordpress-themes/bedentist-wordpress-theme-58654.html',
   'https://s.tmimgcdn.com/scr/58600/58654-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Contabilidade
  ('premium-contabilidade-cost-accountant', 'Modelo Premium — Cost Accountant (Contabilidade)', 'modelos',
   'Site corporativo para escritórios de contabilidade e consultoria financeira, com serviços, planos e captação de clientes. Visual sério que transmite organização e confiança.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/notebook.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 171,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'contabilidade', '191352',
   'https://www.templatemonster.com/wordpress-themes/cost-accountant-wordpress-accounting-theme-and-finance-consulting-191352.html',
   'https://s.tmimgcdn.com/scr/191300/191352-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-contabilidade-calcue', 'Modelo Premium — Calcue (Contabilidade)', 'modelos',
   'Modelo para contadores e consultores financeiros, com apresentação de serviços, equipe e formulário de contato em destaque. Feito para escritórios que querem captar empresas pela internet.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/notebook.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 172,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'contabilidade', '52467',
   'https://www.templatemonster.com/wordpress-themes/52467.html',
   'https://s.tmimgcdn.com/scr/52400/52467-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-contabilidade-investero', 'Modelo Premium — Investero (Contabilidade)', 'modelos',
   'Site moderno para contabilidade e finanças, com visual corporativo, serviços detalhados e chamada para proposta. Presença digital profissional para competir com escritórios maiores.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/notebook.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 173,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'contabilidade', '65854',
   'https://www.templatemonster.com/wordpress-themes/investero-accountant-expert-responsive-wordpress-theme-65854.html',
   'https://s.tmimgcdn.com/scr/65800/65854-original.jpg', 5.68, NOW(), 4.99, 0),
  -- Advocacia
  ('premium-advocacia-respes', 'Modelo Premium — Respes (Advocacia)', 'modelos',
   'Site clássico para escritórios de advocacia, com áreas de atuação, equipe e formulário de consulta. Visual sóbrio e confiável para captar clientes com discrição.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/notebook.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 181,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'advocacia', '78872',
   'https://www.templatemonster.com/wordpress-themes/respes-lawyer-wordpress-theme-78872.html',
   'https://s.tmimgcdn.com/scr/78800/78872-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-advocacia-lawboss', 'Modelo Premium — Lawboss (Advocacia)', 'modelos',
   'Modelo jurídico premium, com apresentação completa do escritório, áreas de prática, casos e blog. Para bancas que querem uma presença digital de alto padrão.',
   86690, 51425, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/notebook.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 182,
   'templatemonster', 8500, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'advocacia', '311485',
   'https://www.templatemonster.com/wordpress-themes/lawboss-law-lawyer-amp-attorney-wordpress-theme-311485.html',
   'https://s.tmimgcdn.com/scr/311400/311485-original.jpg', 5.68, NOW(), 4.99, 0),
  ('premium-advocacia-legalor', 'Modelo Premium — Legalor (Advocacia)', 'modelos',
   'Site moderno para advogados e escritórios, com áreas de atuação, equipe e contato rápido pelo WhatsApp. Visual atual sem perder a seriedade que o cliente jurídico espera.',
   60190, 35695, 'TemplateMonster (licença Personal na conta do cliente)', '/loja/notebook.jpg', 7, 'produto', FALSE, 'Site pronto com este modelo', 183,
   'templatemonster', 5900, 6.05, 60, 25, 'fixed', 1, 19900, 0, '90', 'advocacia', '70389',
   'https://www.templatemonster.com/wordpress-themes/legalor-lawyer-elementor-wordpress-theme-70389.html',
   'https://s.tmimgcdn.com/scr/70300/70389-original.jpg', 5.68, NOW(), 4.99, 0)
ON CONFLICT (slug) DO NOTHING;

-- Seed estimado da 0040 sai da vitrine (substituído pelos modelos reais).
-- Guardado por fx_updated_at: roda uma única vez e não desfaz uma eventual
-- reativação manual no Admin.
UPDATE public.partner_products
SET active = FALSE, fx_updated_at = NOW(), updated_at = NOW()
WHERE slug IN ('premium-salao-beleza-1', 'premium-salao-beleza-2', 'premium-advocacia-1',
               'premium-advocacia-2', 'premium-restaurante-1', 'premium-restaurante-2',
               'premium-loja-1', 'premium-loja-2')
  AND fx_updated_at IS NULL;

-- Nota do fornecedor com o modelo fechado (licença Personal na conta do
-- cliente, consentimento no checkout, nada antes da venda).
UPDATE public.suppliers
SET notes = 'Licença Personal comprada na conta TemplateMonster do próprio cliente (conta criada com o e-mail dele, com consentimento registrado no checkout; o cliente define a senha pelo link de ativação — a Nextia nunca guarda a senha). 1 licença por cliente/projeto. Compra só após o pagamento confirmado — nada antes de vender. Sem revenda, sem afiliado, sem assinatura. Preço pelo custo Personal USD × câmbio efetivo editável (mercado 5,68 / efetivo 6,05 em 20/12/2026), margem 60% já descontando a taxa MP. Imagem pública própria da Nextia; URL do CDN registrada só como referência interna.',
    updated_at = NOW()
WHERE source = 'templatemonster';
