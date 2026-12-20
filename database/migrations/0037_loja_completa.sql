-- Loja completa (V2): produtos configuráveis com opções e motor de preço por
-- margem, segmentos da loja, add-ons de site vendáveis avulsos e contratáveis
-- no plano, add-ons ativos por cliente e matriz de features dos planos.
-- Migração idempotente: também aplicada por ensureStoreSchema() em server.js
-- (depois da 0036). Seeds usam ON CONFLICT DO NOTHING para preservar edições
-- feitas pelo Admin após a primeira aplicação.

-- ===== Produtos: modo de preço e margens =====
ALTER TABLE public.partner_products
  ADD COLUMN IF NOT EXISTS pricing_mode TEXT NOT NULL DEFAULT 'fixed'
    CHECK (pricing_mode IN ('fixed', 'per_unit', 'per_m2')),
  ADD COLUMN IF NOT EXISTS margin_percent INTEGER NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS min_margin_percent INTEGER NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS base_quantity INTEGER NOT NULL DEFAULT 1;

-- Margens dos produtos semeados na 0036 (recalculadas a partir de venda/custo).
-- Só na primeira aplicação (margem ainda no padrão 40): ensureStoreSchema
-- reaplica esta migração a cada boot e não pode sobrescrever edições do
-- Admin nem os preços reais da 0042.
UPDATE public.partner_products SET margin_percent = 110, base_quantity = 100 WHERE slug = 'cartoes-visita-100' AND margin_percent = 40;
UPDATE public.partner_products SET margin_percent = 210, base_quantity = 500 WHERE slug = 'panfletos-500' AND margin_percent = 40;
UPDATE public.partner_products SET pricing_mode = 'per_m2', margin_percent = 78 WHERE slug = 'banner-lona' AND margin_percent = 40;
UPDATE public.partner_products SET pricing_mode = 'per_unit', margin_percent = 87 WHERE slug = 'uniforme-salao' AND margin_percent = 40;
UPDATE public.partner_products SET pricing_mode = 'per_unit', margin_percent = 133 WHERE slug = 'caneca-personalizada' AND margin_percent = 40;
UPDATE public.partner_products SET pricing_mode = 'per_unit', margin_percent = 149 WHERE slug = 'ecobag-personalizada' AND margin_percent = 40;

-- ===== Opções configuráveis dos produtos =====
CREATE TABLE IF NOT EXISTS public.partner_product_option_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.partner_products(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL,
  label TEXT NOT NULL,
  input_type TEXT NOT NULL CHECK (input_type IN ('select', 'quantity', 'quantity_select', 'dimensions', 'art', 'toggle')),
  required BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  min_value NUMERIC,
  max_value NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, group_key)
);

CREATE TABLE IF NOT EXISTS public.partner_product_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.partner_product_option_groups(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  label TEXT NOT NULL,
  cost_delta_cents INTEGER NOT NULL DEFAULT 0,
  cost_scope TEXT NOT NULL DEFAULT 'unit' CHECK (cost_scope IN ('unit', 'total')),
  quantity_value INTEGER,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, option_key)
);

CREATE INDEX IF NOT EXISTS partner_product_option_groups_product_idx
  ON public.partner_product_option_groups (product_id, active, sort_order);
CREATE INDEX IF NOT EXISTS partner_product_options_group_idx
  ON public.partner_product_options (group_id, active, sort_order);

-- Grupos de opções (seed). cost_scope 'unit' escala por unidades
-- (quantidade/base_quantity, ou área em m² no per_m2); 'total' soma uma vez.
INSERT INTO public.partner_product_option_groups
  (product_id, group_key, label, input_type, required, sort_order, min_value, max_value)
SELECT pp.id, v.group_key, v.label, v.input_type, TRUE, v.sort_order, v.min_value, v.max_value
FROM (VALUES
  ('uniforme-salao', 'modelo', 'Modelo', 'select', 10, NULL::numeric, NULL::numeric),
  ('uniforme-salao', 'cor', 'Cor', 'select', 20, NULL, NULL),
  ('uniforme-salao', 'tamanho', 'Tamanho', 'select', 30, NULL, NULL),
  ('uniforme-salao', 'quantidade', 'Quantidade', 'quantity', 40, 1, 50),
  ('uniforme-salao', 'personalizacao', 'Personalização', 'select', 50, NULL, NULL),
  ('uniforme-salao', 'posicao-logo', 'Posição da logo', 'select', 60, NULL, NULL),
  ('uniforme-salao', 'arte', 'Arte', 'art', 70, NULL, NULL),
  ('cartoes-visita-100', 'tamanho', 'Tamanho', 'select', 10, NULL, NULL),
  ('cartoes-visita-100', 'papel', 'Papel', 'select', 20, NULL, NULL),
  ('cartoes-visita-100', 'lados', 'Lados', 'select', 30, NULL, NULL),
  ('cartoes-visita-100', 'quantidade', 'Quantidade', 'quantity_select', 40, NULL, NULL),
  ('cartoes-visita-100', 'acabamento', 'Acabamento', 'select', 50, NULL, NULL),
  ('cartoes-visita-100', 'arte', 'Arte', 'art', 60, NULL, NULL),
  ('panfletos-500', 'tamanho', 'Tamanho', 'select', 10, NULL, NULL),
  ('panfletos-500', 'papel', 'Papel', 'select', 20, NULL, NULL),
  ('panfletos-500', 'lados', 'Lados', 'select', 30, NULL, NULL),
  ('panfletos-500', 'quantidade', 'Quantidade', 'quantity_select', 40, NULL, NULL),
  ('panfletos-500', 'arte', 'Arte', 'art', 50, NULL, NULL),
  ('banner-lona', 'dimensoes', 'Medidas (largura × altura em metros)', 'dimensions', 10, 0.3, 10),
  ('banner-lona', 'material', 'Material', 'select', 20, NULL, NULL),
  ('banner-lona', 'ilhos', 'Ilhós', 'select', 30, NULL, NULL),
  ('banner-lona', 'arte', 'Arte', 'art', 40, NULL, NULL),
  ('caneca-personalizada', 'cor', 'Cor', 'select', 10, NULL, NULL),
  ('caneca-personalizada', 'quantidade', 'Quantidade', 'quantity', 20, 1, 100),
  ('caneca-personalizada', 'arte', 'Arte', 'art', 30, NULL, NULL),
  ('ecobag-personalizada', 'cor', 'Cor', 'select', 10, NULL, NULL),
  ('ecobag-personalizada', 'quantidade', 'Quantidade', 'quantity', 20, 1, 100),
  ('ecobag-personalizada', 'arte', 'Arte', 'art', 30, NULL, NULL)
) AS v(product_slug, group_key, label, input_type, sort_order, min_value, max_value)
JOIN public.partner_products pp ON pp.slug = v.product_slug
ON CONFLICT (product_id, group_key) DO NOTHING;

-- Opções de cada grupo (seed; deltas de custo em centavos).
INSERT INTO public.partner_product_options
  (group_id, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
SELECT g.id, v.option_key, v.label, v.cost_delta_cents, v.cost_scope, v.quantity_value, v.is_default, v.sort_order
FROM (VALUES
  -- uniforme-salao
  ('uniforme-salao', 'modelo', 'camiseta', 'Camiseta', 0, 'unit', NULL::integer, TRUE, 10),
  ('uniforme-salao', 'modelo', 'polo', 'Polo', 800, 'unit', NULL, FALSE, 20),
  ('uniforme-salao', 'modelo', 'avental', 'Avental', -400, 'unit', NULL, FALSE, 30),
  ('uniforme-salao', 'cor', 'preto', 'Preto', 0, 'unit', NULL, TRUE, 10),
  ('uniforme-salao', 'cor', 'branco', 'Branco', 0, 'unit', NULL, FALSE, 20),
  ('uniforme-salao', 'cor', 'cinza', 'Cinza', 0, 'unit', NULL, FALSE, 30),
  ('uniforme-salao', 'cor', 'azul-marinho', 'Azul-marinho', 0, 'unit', NULL, FALSE, 40),
  ('uniforme-salao', 'cor', 'rosa', 'Rosa', 200, 'unit', NULL, FALSE, 50),
  ('uniforme-salao', 'tamanho', 'P', 'P', 0, 'unit', NULL, FALSE, 10),
  ('uniforme-salao', 'tamanho', 'M', 'M', 0, 'unit', NULL, TRUE, 20),
  ('uniforme-salao', 'tamanho', 'G', 'G', 0, 'unit', NULL, FALSE, 30),
  ('uniforme-salao', 'tamanho', 'GG', 'GG', 300, 'unit', NULL, FALSE, 40),
  ('uniforme-salao', 'tamanho', 'XG', 'XG', 500, 'unit', NULL, FALSE, 50),
  ('uniforme-salao', 'personalizacao', 'bordado', 'Bordado', 600, 'unit', NULL, TRUE, 10),
  ('uniforme-salao', 'personalizacao', 'estampa', 'Estampa', 300, 'unit', NULL, FALSE, 20),
  ('uniforme-salao', 'personalizacao', 'sem-personalizacao', 'Sem personalização', 0, 'unit', NULL, FALSE, 30),
  ('uniforme-salao', 'posicao-logo', 'peito-esquerdo', 'Peito esquerdo', 0, 'unit', NULL, TRUE, 10),
  ('uniforme-salao', 'posicao-logo', 'costas', 'Costas', 400, 'unit', NULL, FALSE, 20),
  ('uniforme-salao', 'posicao-logo', 'peito-e-costas', 'Peito e costas', 700, 'unit', NULL, FALSE, 30),
  ('uniforme-salao', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('uniforme-salao', 'arte', 'logo-do-site', 'Usar a logo do meu site', 0, 'total', NULL, FALSE, 20),
  ('uniforme-salao', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2000, 'total', NULL, FALSE, 30),
  -- cartoes-visita-100
  ('cartoes-visita-100', 'tamanho', 'padrao-9x5', 'Padrão 9×5 cm', 0, 'unit', NULL, TRUE, 10),
  ('cartoes-visita-100', 'tamanho', 'mini-9x4', 'Mini 9×4 cm', -300, 'unit', NULL, FALSE, 20),
  ('cartoes-visita-100', 'tamanho', 'quadrado-5x5', 'Quadrado 5×5 cm', 200, 'unit', NULL, FALSE, 30),
  ('cartoes-visita-100', 'papel', 'couche-250-brilho', 'Couché 250g brilho', 0, 'unit', NULL, TRUE, 10),
  ('cartoes-visita-100', 'papel', 'couche-300-fosco', 'Couché 300g fosco', 400, 'unit', NULL, FALSE, 20),
  ('cartoes-visita-100', 'papel', 'couche-300-brilho', 'Couché 300g brilho', 350, 'unit', NULL, FALSE, 30),
  ('cartoes-visita-100', 'papel', 'reciclato', 'Reciclato', 500, 'unit', NULL, FALSE, 40),
  ('cartoes-visita-100', 'lados', 'frente', 'Só frente', 0, 'unit', NULL, TRUE, 10),
  ('cartoes-visita-100', 'lados', 'frente-e-verso', 'Frente e verso', 600, 'unit', NULL, FALSE, 20),
  ('cartoes-visita-100', 'quantidade', 'q100', '100 un.', 0, 'total', 100, TRUE, 10),
  ('cartoes-visita-100', 'quantidade', 'q250', '250 un.', 1500, 'total', 250, FALSE, 20),
  ('cartoes-visita-100', 'quantidade', 'q500', '500 un.', 2600, 'total', 500, FALSE, 30),
  ('cartoes-visita-100', 'quantidade', 'q1000', '1.000 un.', 4200, 'total', 1000, FALSE, 40),
  ('cartoes-visita-100', 'acabamento', 'sem-acabamento', 'Sem acabamento extra', 0, 'unit', NULL, TRUE, 10),
  ('cartoes-visita-100', 'acabamento', 'verniz-localizado', 'Verniz localizado', 900, 'unit', NULL, FALSE, 20),
  ('cartoes-visita-100', 'acabamento', 'cantos-arredondados', 'Cantos arredondados', 400, 'unit', NULL, FALSE, 30),
  ('cartoes-visita-100', 'acabamento', 'verniz-e-cantos', 'Verniz + cantos arredondados', 1200, 'unit', NULL, FALSE, 40),
  ('cartoes-visita-100', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('cartoes-visita-100', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2000, 'total', NULL, FALSE, 20),
  -- panfletos-500
  ('panfletos-500', 'tamanho', 'a6', 'A6 (10×15 cm)', 0, 'unit', NULL, TRUE, 10),
  ('panfletos-500', 'tamanho', 'a5', 'A5 (15×21 cm)', 800, 'unit', NULL, FALSE, 20),
  ('panfletos-500', 'tamanho', 'a4', 'A4 (21×30 cm)', 1800, 'unit', NULL, FALSE, 30),
  ('panfletos-500', 'papel', 'couche-90', 'Couché 90g', 0, 'unit', NULL, TRUE, 10),
  ('panfletos-500', 'papel', 'couche-115', 'Couché 115g', 400, 'unit', NULL, FALSE, 20),
  ('panfletos-500', 'papel', 'couche-150', 'Couché 150g', 700, 'unit', NULL, FALSE, 30),
  ('panfletos-500', 'lados', 'frente', 'Só frente', 0, 'unit', NULL, TRUE, 10),
  ('panfletos-500', 'lados', 'frente-e-verso', 'Frente e verso', 500, 'unit', NULL, FALSE, 20),
  ('panfletos-500', 'quantidade', 'q500', '500 un.', 0, 'total', 500, TRUE, 10),
  ('panfletos-500', 'quantidade', 'q1000', '1.000 un.', 1600, 'total', 1000, FALSE, 20),
  ('panfletos-500', 'quantidade', 'q2500', '2.500 un.', 3400, 'total', 2500, FALSE, 30),
  ('panfletos-500', 'quantidade', 'q5000', '5.000 un.', 5600, 'total', 5000, FALSE, 40),
  ('panfletos-500', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('panfletos-500', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2000, 'total', NULL, FALSE, 20),
  -- banner-lona
  ('banner-lona', 'material', 'lona-440', 'Lona 440g', 0, 'unit', NULL, TRUE, 10),
  ('banner-lona', 'material', 'lona-blackout', 'Lona blackout (não passa luz)', 1200, 'unit', NULL, FALSE, 20),
  ('banner-lona', 'material', 'tecido', 'Tecido', 900, 'unit', NULL, FALSE, 30),
  ('banner-lona', 'ilhos', 'com-ilhos', 'Com ilhós', 300, 'total', NULL, TRUE, 10),
  ('banner-lona', 'ilhos', 'sem-ilhos', 'Sem ilhós', 0, 'total', NULL, FALSE, 20),
  ('banner-lona', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('banner-lona', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 2500, 'total', NULL, FALSE, 20),
  -- caneca-personalizada
  ('caneca-personalizada', 'cor', 'branca', 'Branca', 0, 'unit', NULL, TRUE, 10),
  ('caneca-personalizada', 'cor', 'preta', 'Preta', 200, 'unit', NULL, FALSE, 20),
  ('caneca-personalizada', 'cor', 'colorida', 'Colorida', 300, 'unit', NULL, FALSE, 30),
  ('caneca-personalizada', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('caneca-personalizada', 'arte', 'logo-do-site', 'Usar a logo do meu site', 0, 'total', NULL, FALSE, 20),
  ('caneca-personalizada', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 1500, 'total', NULL, FALSE, 30),
  -- ecobag-personalizada
  ('ecobag-personalizada', 'cor', 'crua', 'Crua (natural)', 0, 'unit', NULL, TRUE, 10),
  ('ecobag-personalizada', 'cor', 'preta', 'Preta', 150, 'unit', NULL, FALSE, 20),
  ('ecobag-personalizada', 'cor', 'colorida', 'Colorida', 250, 'unit', NULL, FALSE, 30),
  ('ecobag-personalizada', 'arte', 'upload', 'Enviar minha arte (upload)', 0, 'total', NULL, TRUE, 10),
  ('ecobag-personalizada', 'arte', 'logo-do-site', 'Usar a logo do meu site', 0, 'total', NULL, FALSE, 20),
  ('ecobag-personalizada', 'arte', 'criar-com-minha-logo', 'Criar arte com a minha logo', 1500, 'total', NULL, FALSE, 30)
) AS v(product_slug, group_key, option_key, label, cost_delta_cents, cost_scope, quantity_value, is_default, sort_order)
JOIN public.partner_products pp ON pp.slug = v.product_slug
JOIN public.partner_product_option_groups g ON g.product_id = pp.id AND g.group_key = v.group_key
ON CONFLICT (group_id, option_key) DO NOTHING;

-- ===== Pedidos do fornecedor: configuração, quote e arte =====
ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS selections JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS quote JSONB,
  ADD COLUMN IF NOT EXISTS art_mode TEXT,
  ADD COLUMN IF NOT EXISTS art_filename TEXT,
  ADD COLUMN IF NOT EXISTS art_mime TEXT,
  ADD COLUMN IF NOT EXISTS art_data_base64 TEXT,
  ADD COLUMN IF NOT EXISTS area_m2 NUMERIC;

-- ===== Segmentos da loja =====
CREATE TABLE IF NOT EXISTS public.store_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  hero_title TEXT NOT NULL DEFAULT '',
  hero_subtitle TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT '#7C3AED',
  icon_name TEXT,
  demo_path TEXT,
  template_slug TEXT,
  offer_monthly_cents INTEGER,
  offer_activation_cents INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  texts JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.store_segments
  (slug, label, hero_title, hero_subtitle, accent_color, icon_name, demo_path, template_slug, offer_monthly_cents, offer_activation_cents, sort_order, texts)
VALUES
  ('saloes', 'Salão de Beleza', 'Modernize seu salão com um clique!', 'Site com agendamento que enche sua agenda enquanto você atende.', '#EC4899', 'scissors', '/demo/salao-elegance', 'salao-elegance', 4900, 19700, 10, '{"highlights":["Agendamento online 24h","Galeria de trabalhos","Botão de WhatsApp"]}'::jsonb),
  ('barbearia', 'Barbearia', 'Sua barbearia cheia, sem depender de indicação', 'Agendamento online, galeria de cortes e botão de WhatsApp no seu site.', '#F59E0B', 'scissors', '/demo/salao-elegance', 'salao-elegance', NULL, NULL, 20, '{"highlights":["Agenda por barbeiro","Tabela de serviços","Lembrete de retorno"]}'::jsonb),
  ('clinica-estetica', 'Clínica de Estética', 'Sua clínica com agenda cheia e imagem premium', 'Procedimentos, antes e depois e agendamento em um site que passa confiança.', '#A855F7', 'sparkles', '/demo/clinica-estetica', 'clinica-estetica', NULL, NULL, 30, '{"highlights":["Procedimentos e preços","Antes e depois","Agendamento online"]}'::jsonb),
  ('unhas-design', 'Unhas & Design', 'Unhas impecáveis, agenda organizada', 'Catálogo de designs, preços claros e agendamento pelo celular.', '#F472B6', 'gem', '/demo/salao-elegance', 'salao-elegance', NULL, NULL, 40, '{"highlights":["Catálogo de designs","Preços por serviço","Agendamento rápido"]}'::jsonb),
  ('contabilidade', 'Contabilidade', 'Contabilidade que atrai empresas todos os meses', 'Site profissional com serviços, blog e pedidos de orçamento automáticos.', '#2563EB', 'calculator', '/demo/contabilidade', 'contabilidade', NULL, NULL, 50, '{"highlights":["Serviços contábeis","Blog com dicas fiscais","Orçamento online"]}'::jsonb),
  ('advocacia', 'Advocacia', 'Advocacia com presença digital à altura do seu escritório', 'Áreas de atuação, equipe e contato direto em um site elegante e seguro.', '#1E3A8A', 'scale', '/demo/servicos-profissionais', 'servicos-profissionais', NULL, NULL, 60, '{"highlights":["Áreas de atuação","Equipe e credibilidade","Contato sigiloso"]}'::jsonb),
  ('floricultura', 'Floricultura', 'Flores que vendem todos os dias, não só em datas especiais', 'Catálogo com fotos, pedidos pelo WhatsApp e entrega local.', '#16A34A', 'flower', '/demo/loja-catalogo', 'loja-catalogo', NULL, NULL, 70, '{"highlights":["Catálogo com fotos","Pedidos pelo WhatsApp","Entrega local"]}'::jsonb),
  ('restaurantes', 'Restaurantes & Lanchonetes', 'Cardápio digital que aumenta seus pedidos', 'Menu com fotos, pedidos pelo WhatsApp e reservas em um só lugar.', '#EA580C', 'utensils', '/demo/restaurante-premium', 'restaurante-premium', NULL, NULL, 80, '{"highlights":["Cardápio com fotos","Pedidos pelo WhatsApp","Reservas online"]}'::jsonb),
  ('lojas-varejo', 'Lojas & Varejo', 'Sua loja vendendo 24 horas por dia', 'Catálogo online com preços, estoque e checkout pelo WhatsApp.', '#7C3AED', 'shopping-bag', '/demo/loja-catalogo', 'loja-catalogo', NULL, NULL, 90, '{"highlights":["Catálogo completo","Preços e estoque","Checkout pelo WhatsApp"]}'::jsonb),
  ('clinicas-saude', 'Clínicas & Saúde', 'Sua clínica mais perto dos pacientes', 'Especialidades, convênios e agendamento online com credibilidade.', '#0891B2', 'stethoscope', '/demo/clinica-estetica', 'clinica-estetica', NULL, NULL, 100, '{"highlights":["Especialidades","Convênios aceitos","Agendamento online"]}'::jsonb),
  ('pet-shops', 'Pet Shops', 'Pet shop com agenda e vendas em dia', 'Banho, tosa e produtos com agendamento e lembretes automáticos.', '#65A30D', 'paw-print', '/demo/servicos-profissionais', 'servicos-profissionais', NULL, NULL, 110, '{"highlights":["Banho e tosa com agenda","Produtos em destaque","Lembretes automáticos"]}'::jsonb),
  ('academias', 'Academias', 'Academia cheia o ano inteiro', 'Planos, horários de aulas e matrícula online no seu site.', '#DC2626', 'dumbbell', '/demo/servicos-profissionais', 'servicos-profissionais', NULL, NULL, 120, '{"highlights":["Planos e preços","Grade de aulas","Matrícula online"]}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- ===== Add-ons comerciais: custo e apresentação na loja =====
ALTER TABLE public.commercial_addons
  ADD COLUMN IF NOT EXISTS cost_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS icon_name TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eligible_segments TEXT[] NOT NULL DEFAULT '{}';

-- Add-ons da loja de sites: service_slug 'sites-prontos' e todos os segmentos
-- elegíveis, para aparecerem em /api/catalog/addons (filtros service/segment).
INSERT INTO public.commercial_addons
  (code, name, description, amount_cents, billing_cycle, service_slug, active, cost_cents, icon_name, sort_order, eligible_segments)
VALUES
  ('addon-bot-whatsapp', 'Bot de WhatsApp', 'Respostas automáticas e atendimento inicial no WhatsApp do seu negócio, 24 horas por dia.', 4900, 'monthly', 'sites-prontos', TRUE, 1500, 'message-circle', 10, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-loja-virtual', 'Loja virtual no site', 'Venda produtos com catálogo, carrinho e pagamento online dentro do seu site.', 7900, 'monthly', 'sites-prontos', TRUE, 2000, 'shopping-cart', 20, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-agendamento', 'Agendamento online', 'Clientes agendam horários sozinhos, com confirmação automática.', 2900, 'monthly', 'sites-prontos', TRUE, 800, 'calendar', 30, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-google-meu-negocio', 'Google Meu Negócio configurado', 'Perfil da empresa no Google criado e otimizado para aparecer nas buscas e no mapa.', 14990, 'one_time', 'sites-prontos', TRUE, 4000, 'map-pin', 40, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-logo-profissional', 'Logo profissional', 'Logotipo profissional com arquivos para site, redes sociais e impressão.', 9990, 'one_time', 'sites-prontos', TRUE, 3000, 'pen-tool', 50, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-redes-sociais', 'Gestão de redes sociais (básico)', 'Posts e stories planejados para manter suas redes ativas toda semana.', 14900, 'monthly', 'sites-prontos', TRUE, 6000, 'share-2', 60, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-email-profissional', 'E-mail profissional', 'E-mail com o domínio da sua empresa (contato@seunegocio.com.br).', 1990, 'monthly', 'sites-prontos', TRUE, 700, 'mail', 70, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-seguranca-extra', 'Segurança extra do site', 'Monitoramento, backups reforçados e proteção extra contra ataques.', 1490, 'monthly', 'sites-prontos', TRUE, 400, 'shield', 80, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-pagina-extra', 'Página extra', 'Uma página nova no site: serviço, campanha ou landing page.', 9900, 'one_time', 'sites-prontos', TRUE, 2500, 'file-plus', 90, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias']),
  ('addon-blog', 'Blog no site', 'Blog no site para publicar dicas e atrair clientes pelo Google.', 3900, 'monthly', 'sites-prontos', TRUE, 1000, 'newspaper', 100, ARRAY['saloes','barbearia','clinica-estetica','unhas-design','contabilidade','advocacia','floricultura','restaurantes','lojas-varejo','clinicas-saude','pet-shops','academias'])
ON CONFLICT (code) DO NOTHING;

-- ===== Add-ons ativos por cliente =====
CREATE TABLE IF NOT EXISTS public.client_addons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  addon_code TEXT NOT NULL,
  addon_name TEXT NOT NULL DEFAULT '',
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'one_time')),
  amount_cents INTEGER NOT NULL DEFAULT 0,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'active', 'paused', 'cancelled')),
  order_id UUID,
  contract_id UUID,
  started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS client_addons_user_code_open_idx
  ON public.client_addons (user_id, addon_code)
  WHERE status IN ('pendente', 'active', 'paused');
CREATE INDEX IF NOT EXISTS client_addons_user_status_idx
  ON public.client_addons (user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS client_addons_order_idx
  ON public.client_addons (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS client_addons_contract_idx
  ON public.client_addons (contract_id) WHERE contract_id IS NOT NULL;

-- ===== Contratos: base do plano sem add-ons (para recálculo) =====
ALTER TABLE public.commercial_plan_contracts
  ADD COLUMN IF NOT EXISTS plan_period_amount_cents INTEGER;

-- ===== Matriz de features dos planos (comparativo da loja) =====
CREATE TABLE IF NOT EXISTS public.plan_features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id TEXT NOT NULL,
  feature_key TEXT NOT NULL,
  label TEXT NOT NULL,
  included BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_id, feature_key)
);

INSERT INTO public.plan_features (plan_id, feature_key, label, included, note, sort_order)
VALUES
  ('salao', 'site-profissional', 'Site profissional completo', TRUE, NULL, 10),
  ('start', 'site-profissional', 'Site profissional completo', TRUE, NULL, 10),
  ('pro', 'site-profissional', 'Site profissional completo', TRUE, NULL, 10),
  ('business', 'site-profissional', 'Site profissional completo', TRUE, NULL, 10),
  ('salao', 'paginas', 'Páginas e seções', TRUE, 'Até 5 seções', 20),
  ('start', 'paginas', 'Páginas e seções', TRUE, 'Até 5 seções', 20),
  ('pro', 'paginas', 'Páginas e seções', TRUE, 'Mais páginas e seções', 20),
  ('business', 'paginas', 'Páginas e seções', TRUE, 'Páginas ilimitadas*', 20),
  ('salao', 'agendamento-online', 'Agendamento online', TRUE, NULL, 30),
  ('start', 'agendamento-online', 'Agendamento online', FALSE, 'Add-on', 30),
  ('pro', 'agendamento-online', 'Agendamento online', FALSE, 'Add-on', 30),
  ('business', 'agendamento-online', 'Agendamento online', TRUE, NULL, 30),
  ('salao', 'hospedagem', 'Hospedagem incluída', TRUE, NULL, 40),
  ('start', 'hospedagem', 'Hospedagem incluída', TRUE, NULL, 40),
  ('pro', 'hospedagem', 'Hospedagem incluída', TRUE, NULL, 40),
  ('business', 'hospedagem', 'Hospedagem incluída', TRUE, NULL, 40),
  ('salao', 'ssl', 'Certificado SSL (cadeado de segurança)', TRUE, NULL, 50),
  ('start', 'ssl', 'Certificado SSL (cadeado de segurança)', TRUE, NULL, 50),
  ('pro', 'ssl', 'Certificado SSL (cadeado de segurança)', TRUE, NULL, 50),
  ('business', 'ssl', 'Certificado SSL (cadeado de segurança)', TRUE, NULL, 50),
  ('salao', 'dominio', 'Domínio', TRUE, 'Opcional', 60),
  ('start', 'dominio', 'Domínio', TRUE, 'Opcional', 60),
  ('pro', 'dominio', 'Domínio', TRUE, 'Grátis no 1º ano', 60),
  ('business', 'dominio', 'Domínio', TRUE, 'Grátis no 1º ano', 60),
  ('salao', 'botao-whatsapp', 'Botão de WhatsApp', TRUE, NULL, 70),
  ('start', 'botao-whatsapp', 'Botão de WhatsApp', TRUE, NULL, 70),
  ('pro', 'botao-whatsapp', 'Botão de WhatsApp', TRUE, NULL, 70),
  ('business', 'botao-whatsapp', 'Botão de WhatsApp', TRUE, NULL, 70),
  ('salao', 'formulario-contato', 'Formulário de contato', TRUE, NULL, 80),
  ('start', 'formulario-contato', 'Formulário de contato', TRUE, NULL, 80),
  ('pro', 'formulario-contato', 'Formulário de contato', TRUE, NULL, 80),
  ('business', 'formulario-contato', 'Formulário de contato', TRUE, NULL, 80),
  ('salao', 'design-responsivo', 'Design responsivo (celular)', TRUE, NULL, 90),
  ('start', 'design-responsivo', 'Design responsivo (celular)', TRUE, NULL, 90),
  ('pro', 'design-responsivo', 'Design responsivo (celular)', TRUE, NULL, 90),
  ('business', 'design-responsivo', 'Design responsivo (celular)', TRUE, NULL, 90),
  ('salao', 'seo', 'SEO (aparecer no Google)', FALSE, 'Add-on', 100),
  ('start', 'seo', 'SEO (aparecer no Google)', FALSE, 'Add-on', 100),
  ('pro', 'seo', 'SEO (aparecer no Google)', TRUE, 'Básico', 100),
  ('business', 'seo', 'SEO (aparecer no Google)', TRUE, 'Avançado', 100),
  ('salao', 'redes-sociais', 'Integração com redes sociais', FALSE, 'Add-on', 110),
  ('start', 'redes-sociais', 'Integração com redes sociais', FALSE, 'Add-on', 110),
  ('pro', 'redes-sociais', 'Integração com redes sociais', TRUE, NULL, 110),
  ('business', 'redes-sociais', 'Integração com redes sociais', TRUE, NULL, 110),
  ('salao', 'google-analytics', 'Google Analytics', FALSE, NULL, 120),
  ('start', 'google-analytics', 'Google Analytics', FALSE, NULL, 120),
  ('pro', 'google-analytics', 'Google Analytics', TRUE, NULL, 120),
  ('business', 'google-analytics', 'Google Analytics', TRUE, NULL, 120),
  ('salao', 'relatorio-mensal', 'Relatório mensal de acessos', FALSE, NULL, 130),
  ('start', 'relatorio-mensal', 'Relatório mensal de acessos', FALSE, NULL, 130),
  ('pro', 'relatorio-mensal', 'Relatório mensal de acessos', TRUE, 'Básico', 130),
  ('business', 'relatorio-mensal', 'Relatório mensal de acessos', TRUE, 'Completo', 130),
  ('salao', 'backup', 'Backup automático', TRUE, NULL, 140),
  ('start', 'backup', 'Backup automático', FALSE, NULL, 140),
  ('pro', 'backup', 'Backup automático', TRUE, NULL, 140),
  ('business', 'backup', 'Backup automático', TRUE, NULL, 140),
  ('salao', 'suporte', 'Suporte', TRUE, 'WhatsApp', 150),
  ('start', 'suporte', 'Suporte', TRUE, 'E-mail', 150),
  ('pro', 'suporte', 'Suporte', TRUE, 'Prioritário', 150),
  ('business', 'suporte', 'Suporte', TRUE, 'Prioritário', 150),
  ('salao', 'solicitacoes-mes', 'Solicitações de ajuste', TRUE, '1/mês', 160),
  ('start', 'solicitacoes-mes', 'Solicitações de ajuste', TRUE, '1/mês', 160),
  ('pro', 'solicitacoes-mes', 'Solicitações de ajuste', TRUE, '2/mês', 160),
  ('business', 'solicitacoes-mes', 'Solicitações de ajuste', TRUE, '4/mês', 160),
  ('salao', 'loja-virtual', 'Loja virtual / catálogo digital', FALSE, 'Add-on', 170),
  ('start', 'loja-virtual', 'Loja virtual / catálogo digital', FALSE, 'Add-on', 170),
  ('pro', 'loja-virtual', 'Loja virtual / catálogo digital', FALSE, 'Add-on', 170),
  ('business', 'loja-virtual', 'Loja virtual / catálogo digital', TRUE, NULL, 170),
  ('salao', 'blog', 'Blog no site', FALSE, 'Add-on', 180),
  ('start', 'blog', 'Blog no site', FALSE, 'Add-on', 180),
  ('pro', 'blog', 'Blog no site', FALSE, 'Add-on', 180),
  ('business', 'blog', 'Blog no site', TRUE, NULL, 180),
  ('salao', 'automacao-leads', 'Automação de leads', FALSE, NULL, 190),
  ('start', 'automacao-leads', 'Automação de leads', FALSE, NULL, 190),
  ('pro', 'automacao-leads', 'Automação de leads', FALSE, NULL, 190),
  ('business', 'automacao-leads', 'Automação de leads', TRUE, 'Básica', 190),
  ('salao', 'consultoria-lancamento', 'Consultoria de lançamento', FALSE, NULL, 200),
  ('start', 'consultoria-lancamento', 'Consultoria de lançamento', FALSE, NULL, 200),
  ('pro', 'consultoria-lancamento', 'Consultoria de lançamento', FALSE, NULL, 200),
  ('business', 'consultoria-lancamento', 'Consultoria de lançamento', TRUE, NULL, 200)
ON CONFLICT (plan_id, feature_key) DO NOTHING;
