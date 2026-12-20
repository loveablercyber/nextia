-- Modelos visuais por segmento, site do cliente e métricas próprias.
-- Migração idempotente: também aplicada por ensureStoreSchema() em server.js
-- (depois da 0037).
--
-- Escolha de fonte do conteúdo do cliente: site_instances é a fonte do site
-- ativo e acquisition_preview_projects (template_slug + theme + content) é a
-- fonte da demo. Em vez de criar uma tabela duplicada de conteúdo, esta
-- migração apenas adiciona template_slug/content em site_instances quando a
-- tabela existe (a API grava na prévia sempre e em site_instances quando as
-- colunas estão presentes). Não há tabela de agendamentos do site do cliente
-- no esquema atual: agendamentos são contados pelos eventos 'agendamento'
-- de site_events.

CREATE TABLE IF NOT EXISTS public.site_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  segment_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  palette JSONB NOT NULL DEFAULT '{}'::jsonb,
  card_layout TEXT NOT NULL DEFAULT 'grade' CHECK (card_layout IN ('grade', 'lista', 'destaque', 'mosaico')),
  icon_set TEXT NOT NULL DEFAULT 'moderno' CHECK (icon_set IN ('classico', 'moderno', 'minimalista', 'premium')),
  hero_style TEXT NOT NULL DEFAULT 'foto' CHECK (hero_style IN ('foto', 'gradiente', 'dividido', 'centralizado')),
  cover_photo_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS site_templates_segment_idx
  ON public.site_templates (segment_slug, active, sort_order);

CREATE TABLE IF NOT EXISTS public.site_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_key TEXT NOT NULL,
  user_id UUID,
  event_type TEXT NOT NULL CHECK (event_type IN ('visita', 'agendamento', 'pedido', 'contato', 'whatsapp_click')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS site_events_user_type_created_idx
  ON public.site_events (user_id, event_type, created_at);
CREATE INDEX IF NOT EXISTS site_events_site_key_created_idx
  ON public.site_events (site_key, created_at);

-- site_instances passa a guardar o modelo e o conteúdo do site ativo
-- (quando a tabela já existe na instalação).
DO $$
BEGIN
  IF to_regclass('public.site_instances') IS NOT NULL THEN
    ALTER TABLE public.site_instances
      ADD COLUMN IF NOT EXISTS template_slug TEXT,
      ADD COLUMN IF NOT EXISTS content JSONB NOT NULL DEFAULT '{}'::jsonb;
  END IF;
END $$;

-- Modelos por segmento (seed; paleta {primary, secondary, accent, background, surface, text}).
INSERT INTO public.site_templates
  (slug, segment_slug, name, description, palette, card_layout, icon_set, hero_style, cover_photo_url, sort_order)
VALUES
  -- saloes (5)
  ('saloes-elegance-premium', 'saloes', 'Elegance Premium', 'Sofisticação clássica com dourado e fotos grandes dos trabalhos.', '{"primary":"#B8860B","secondary":"#3B2F2F","accent":"#E8C872","background":"#FFF9F0","surface":"#FFFFFF","text":"#2B2118"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/premium.jpg', 10),
  ('saloes-rose-moderno', 'saloes', 'Rose Moderno', 'Rosa contemporâneo, leve e direto para agendar pelo celular.', '{"primary":"#EC4899","secondary":"#831843","accent":"#F9A8D4","background":"#FFF5F8","surface":"#FFFFFF","text":"#3B1024"}'::jsonb, 'grade', 'moderno', 'gradiente', '/loja/hero.jpg', 20),
  ('saloes-natural-spa', 'saloes', 'Natural Spa', 'Tons terrosos e respiro visual para um clima de bem-estar.', '{"primary":"#7A8B5A","secondary":"#44502F","accent":"#C9D6A3","background":"#F7F8F0","surface":"#FFFFFF","text":"#2E3324"}'::jsonb, 'lista', 'minimalista', 'dividido', '/loja/hero.jpg', 30),
  ('saloes-luxo-dourado', 'saloes', 'Luxo Dourado', 'Fundo escuro premium que valoriza coloração e mechas.', '{"primary":"#D4AF37","secondary":"#111111","accent":"#F3D27A","background":"#141210","surface":"#1E1B17","text":"#F5EFE3"}'::jsonb, 'mosaico', 'premium', 'foto', '/loja/premium.jpg', 40),
  ('saloes-minimal-beauty', 'saloes', 'Minimal Beauty', 'Branco limpo, tipografia forte e foco total no agendamento.', '{"primary":"#111827","secondary":"#6B7280","accent":"#EC4899","background":"#FFFFFF","surface":"#F9FAFB","text":"#111827"}'::jsonb, 'grade', 'minimalista', 'centralizado', '/loja/premium.jpg', 50),
  -- barbearia (4)
  ('barbearia-classica', 'barbearia', 'Barbearia Clássica', 'Tradição e madeira escura para a barbearia de bairro.', '{"primary":"#8B5A2B","secondary":"#2B2118","accent":"#D9A441","background":"#F7F1E6","surface":"#FFFFFF","text":"#2B2118"}'::jsonb, 'lista', 'classico', 'foto', '/loja/hero.jpg', 10),
  ('barbearia-navalha-moderna', 'barbearia', 'Navalha Moderna', 'Preto e vermelho urbano, direto ao ponto.', '{"primary":"#DC2626","secondary":"#111111","accent":"#F87171","background":"#0F0F10","surface":"#1B1B1E","text":"#F3F4F6"}'::jsonb, 'grade', 'moderno', 'gradiente', '/loja/hero.jpg', 20),
  ('barbearia-vintage-urbano', 'barbearia', 'Vintage Urbano', 'Retrô com textura e galeria de cortes em destaque.', '{"primary":"#B45309","secondary":"#44403C","accent":"#F59E0B","background":"#FAF6EF","surface":"#FFFFFF","text":"#292524"}'::jsonb, 'mosaico', 'classico', 'dividido', '/loja/premium.jpg', 30),
  ('barbearia-premium-black', 'barbearia', 'Premium Black', 'Escuro e elegante para barbearias de ticket alto.', '{"primary":"#E5E7EB","secondary":"#030712","accent":"#D4AF37","background":"#030712","surface":"#111827","text":"#F9FAFB"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/premium.jpg', 40),
  -- clinica-estetica (5)
  ('clinica-estetica-pureza-clinica', 'clinica-estetica', 'Pureza Clínica', 'Branco e verde-água que transmitem higiene e confiança.', '{"primary":"#0E9594","secondary":"#0B5563","accent":"#7FD1C8","background":"#F2FBFA","surface":"#FFFFFF","text":"#123B3A"}'::jsonb, 'grade', 'minimalista', 'centralizado', '/loja/hero.jpg', 10),
  ('clinica-estetica-glow-premium', 'clinica-estetica', 'Glow Premium', 'Dourado rosé premium para procedimentos de alto valor.', '{"primary":"#C08497","secondary":"#5B3446","accent":"#E8B4B8","background":"#FDF6F7","surface":"#FFFFFF","text":"#3D2430"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/premium.jpg', 20),
  ('clinica-estetica-natural', 'clinica-estetica', 'Natural Estética', 'Verde suave e fotos naturais para estética integrativa.', '{"primary":"#5F8D4E","secondary":"#33512A","accent":"#A9C79B","background":"#F6FAF2","surface":"#FFFFFF","text":"#26351F"}'::jsonb, 'lista', 'moderno', 'dividido', '/loja/hero.jpg', 30),
  ('clinica-estetica-sofisticada-rose', 'clinica-estetica', 'Sofisticada Rose', 'Rose sofisticado com antes e depois em destaque.', '{"primary":"#DB2777","secondary":"#500F2E","accent":"#F9A8D4","background":"#FFF7FA","surface":"#FFFFFF","text":"#43142A"}'::jsonb, 'mosaico', 'premium', 'gradiente', '/loja/premium.jpg', 40),
  ('clinica-estetica-tech-beauty', 'clinica-estetica', 'Tech Beauty', 'Azul tecnológico para clínicas com aparelhos modernos.', '{"primary":"#2563EB","secondary":"#172554","accent":"#93C5FD","background":"#F4F8FF","surface":"#FFFFFF","text":"#16233F"}'::jsonb, 'grade', 'moderno', 'dividido', '/loja/notebook.jpg', 50),
  -- unhas-design (3)
  ('unhas-design-nail-art-studio', 'unhas-design', 'Nail Art Studio', 'Colorido e divertido para mostrar cada design.', '{"primary":"#D946EF","secondary":"#701A75","accent":"#F0ABFC","background":"#FDF4FF","surface":"#FFFFFF","text":"#3B0A3F"}'::jsonb, 'mosaico', 'moderno', 'gradiente', '/loja/premium.jpg', 10),
  ('unhas-design-delicada-rose', 'unhas-design', 'Delicada Rose', 'Rose delicado com catálogo de esmaltes em grade.', '{"primary":"#F472B6","secondary":"#9D174D","accent":"#FBCFE8","background":"#FFF7FB","surface":"#FFFFFF","text":"#4A1230"}'::jsonb, 'grade', 'minimalista', 'centralizado', '/loja/hero.jpg', 20),
  ('unhas-design-moderna-colorida', 'unhas-design', 'Moderna Colorida', 'Vibrante e jovem, feito para compartilhar no Instagram.', '{"primary":"#F97316","secondary":"#7C2D12","accent":"#FDBA74","background":"#FFF8F1","surface":"#FFFFFF","text":"#431407"}'::jsonb, 'destaque', 'moderno', 'foto', '/loja/premium.jpg', 30),
  -- contabilidade (5)
  ('contabilidade-corporativo-azul', 'contabilidade', 'Corporativo Azul', 'Azul institucional que passa segurança para empresas.', '{"primary":"#1D4ED8","secondary":"#172554","accent":"#60A5FA","background":"#F5F8FF","surface":"#FFFFFF","text":"#16233F"}'::jsonb, 'grade', 'classico', 'dividido', '/loja/notebook.jpg', 10),
  ('contabilidade-moderno-digital', 'contabilidade', 'Moderno Digital', 'Visual de startup para contabilidade online.', '{"primary":"#06B6D4","secondary":"#164E63","accent":"#67E8F9","background":"#F0FBFE","surface":"#FFFFFF","text":"#12303A"}'::jsonb, 'destaque', 'moderno', 'gradiente', '/loja/notebook.jpg', 20),
  ('contabilidade-classico-contabil', 'contabilidade', 'Clássico Contábil', 'Verde tradicional e leitura fácil dos serviços.', '{"primary":"#166534","secondary":"#14532D","accent":"#86EFAC","background":"#F4FBF6","surface":"#FFFFFF","text":"#1B3320"}'::jsonb, 'lista', 'classico', 'centralizado', '/loja/notebook.jpg', 30),
  ('contabilidade-premium-executivo', 'contabilidade', 'Premium Executivo', 'Escuro executivo para escritórios de alto padrão.', '{"primary":"#C9A227","secondary":"#0B1220","accent":"#E7C65A","background":"#0B1220","surface":"#131E33","text":"#EEF2F7"}'::jsonb, 'grade', 'premium', 'foto', '/loja/notebook.jpg', 40),
  ('contabilidade-minimal-financeiro', 'contabilidade', 'Minimal Financeiro', 'Limpo e direto: serviços, preços e orçamento rápido.', '{"primary":"#0F766E","secondary":"#134E4A","accent":"#5EEAD4","background":"#FFFFFF","surface":"#F0FDFA","text":"#12312E"}'::jsonb, 'lista', 'minimalista', 'centralizado', '/loja/celular.jpg', 50),
  -- advocacia (5)
  ('advocacia-classico-juridico', 'advocacia', 'Clássico Jurídico', 'Bordô e dourado clássicos da advocacia tradicional.', '{"primary":"#7F1D1D","secondary":"#450A0A","accent":"#C9A227","background":"#FBF7F0","surface":"#FFFFFF","text":"#33150F"}'::jsonb, 'lista', 'classico', 'foto', '/loja/notebook.jpg', 10),
  ('advocacia-moderno-corporativo', 'advocacia', 'Moderno Corporativo', 'Azul corporativo atual para escritórios empresariais.', '{"primary":"#1E40AF","secondary":"#111827","accent":"#93C5FD","background":"#F6F8FC","surface":"#FFFFFF","text":"#17233B"}'::jsonb, 'grade', 'moderno', 'dividido', '/loja/notebook.jpg', 20),
  ('advocacia-premium-escuro', 'advocacia', 'Premium Escuro', 'Preto e dourado premium para advocacia de elite.', '{"primary":"#D4AF37","secondary":"#050505","accent":"#F3D27A","background":"#0A0A0A","surface":"#171717","text":"#F5F5F4"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/premium.jpg', 30),
  ('advocacia-minimalista-claro', 'advocacia', 'Minimalista Claro', 'Claro e objetivo, com contato em um toque.', '{"primary":"#374151","secondary":"#111827","accent":"#9CA3AF","background":"#FFFFFF","surface":"#F9FAFB","text":"#111827"}'::jsonb, 'lista', 'minimalista', 'centralizado', '/loja/notebook.jpg', 40),
  ('advocacia-institucional-azul', 'advocacia', 'Institucional Azul', 'Azul-marinho institucional com áreas de atuação claras.', '{"primary":"#1E3A8A","secondary":"#0F172A","accent":"#BFDBFE","background":"#F4F7FD","surface":"#FFFFFF","text":"#16233F"}'::jsonb, 'grade', 'classico', 'gradiente', '/loja/notebook.jpg', 50),
  -- floricultura (3)
  ('floricultura-jardim-romantico', 'floricultura', 'Jardim Romântico', 'Rosa romântico para buquês e datas especiais.', '{"primary":"#E11D63","secondary":"#6D0F34","accent":"#FDA4AF","background":"#FFF6F8","surface":"#FFFFFF","text":"#471226"}'::jsonb, 'mosaico', 'classico', 'foto', '/loja/hero.jpg', 10),
  ('floricultura-botanico-moderno', 'floricultura', 'Botânico Moderno', 'Verde botânico limpo para plantas e arranjos.', '{"primary":"#15803D","secondary":"#14532D","accent":"#BBF7D0","background":"#F4FBF5","surface":"#FFFFFF","text":"#1C3320"}'::jsonb, 'grade', 'moderno', 'dividido', '/loja/hero.jpg', 20),
  ('floricultura-premium-floral', 'floricultura', 'Premium Floral', 'Elegante e luminoso para flores de presente premium.', '{"primary":"#A16207","secondary":"#422006","accent":"#FDE68A","background":"#FFFBEB","surface":"#FFFFFF","text":"#3A2A0A"}'::jsonb, 'destaque', 'premium', 'gradiente', '/loja/premium.jpg', 30),
  -- restaurantes (5)
  ('restaurantes-gourmet-premium', 'restaurantes', 'Gourmet Premium', 'Escuro gourmet que valoriza fotos dos pratos.', '{"primary":"#B45309","secondary":"#1C1917","accent":"#F59E0B","background":"#141210","surface":"#221E1A","text":"#FAF5EC"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/hero.jpg', 10),
  ('restaurantes-sabor-caseiro', 'restaurantes', 'Sabor Caseiro', 'Quente e acolhedor para comida caseira e marmitas.', '{"primary":"#C2410C","secondary":"#7C2D12","accent":"#FDBA74","background":"#FFF8F1","surface":"#FFFFFF","text":"#431407"}'::jsonb, 'lista', 'classico', 'dividido', '/loja/hero.jpg', 20),
  ('restaurantes-moderno-urbano', 'restaurantes', 'Moderno Urbano', 'Urbano e rápido para hamburguerias e lanchonetes.', '{"primary":"#111827","secondary":"#DC2626","accent":"#FACC15","background":"#FAFAFA","surface":"#FFFFFF","text":"#111827"}'::jsonb, 'grade', 'moderno', 'gradiente', '/loja/hero.jpg', 30),
  ('restaurantes-tradicional-familia', 'restaurantes', 'Tradicional Família', 'Clássico familiar com cardápio fácil de ler.', '{"primary":"#991B1B","secondary":"#450A0A","accent":"#FCA5A5","background":"#FFF7F5","surface":"#FFFFFF","text":"#3B1212"}'::jsonb, 'lista', 'classico', 'centralizado', '/loja/hero.jpg', 40),
  ('restaurantes-chef-contemporaneo', 'restaurantes', 'Chef Contemporâneo', 'Minimalista contemporâneo para alta gastronomia.', '{"primary":"#0F766E","secondary":"#111827","accent":"#99F6E4","background":"#FFFFFF","surface":"#F8FAFC","text":"#12211F"}'::jsonb, 'mosaico', 'minimalista', 'foto', '/loja/premium.jpg', 50),
  -- lojas-varejo (5)
  ('lojas-varejo-vitrine-moderna', 'lojas-varejo', 'Vitrine Moderna', 'Vitrine limpa com produtos em grade e preço claro.', '{"primary":"#7C3AED","secondary":"#3B0764","accent":"#C4B5FD","background":"#FAF7FF","surface":"#FFFFFF","text":"#2A1450"}'::jsonb, 'grade', 'moderno', 'gradiente', '/loja/celular.jpg', 10),
  ('lojas-varejo-loja-premium', 'lojas-varejo', 'Loja Premium', 'Premium escuro para produtos de maior valor.', '{"primary":"#D4AF37","secondary":"#111111","accent":"#F3D27A","background":"#101010","surface":"#1C1C1C","text":"#F5F5F4"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/premium.jpg', 20),
  ('lojas-varejo-minimal-store', 'lojas-varejo', 'Minimal Store', 'Minimalista que deixa o produto falar por si.', '{"primary":"#111827","secondary":"#6B7280","accent":"#E5E7EB","background":"#FFFFFF","surface":"#F9FAFB","text":"#111827"}'::jsonb, 'grade', 'minimalista', 'centralizado', '/loja/celular.jpg', 30),
  ('lojas-varejo-colorida-jovem', 'lojas-varejo', 'Colorida Jovem', 'Vibrante e jovem para moda e acessórios.', '{"primary":"#F97316","secondary":"#9A3412","accent":"#FDE047","background":"#FFF9F0","surface":"#FFFFFF","text":"#431407"}'::jsonb, 'mosaico', 'moderno', 'gradiente', '/loja/celular.jpg', 40),
  ('lojas-varejo-elegante-fashion', 'lojas-varejo', 'Elegante Fashion', 'Elegante e feminino para boutiques de moda.', '{"primary":"#9D174D","secondary":"#500F2E","accent":"#F9A8D4","background":"#FFF7FA","surface":"#FFFFFF","text":"#43142A"}'::jsonb, 'destaque', 'premium', 'dividido', '/loja/premium.jpg', 50),
  -- clinicas-saude (3)
  ('clinicas-saude-saude-integral', 'clinicas-saude', 'Saúde Integral', 'Verde-água acolhedor para clínicas multidisciplinares.', '{"primary":"#0D9488","secondary":"#134E4A","accent":"#99F6E4","background":"#F2FBF9","surface":"#FFFFFF","text":"#12332F"}'::jsonb, 'grade', 'moderno', 'dividido', '/loja/hero.jpg', 10),
  ('clinicas-saude-clinica-moderna', 'clinicas-saude', 'Clínica Moderna', 'Azul médico moderno com agendamento em destaque.', '{"primary":"#0284C7","secondary":"#0C2D48","accent":"#7DD3FC","background":"#F3FAFF","surface":"#FFFFFF","text":"#12293D"}'::jsonb, 'destaque', 'moderno', 'centralizado', '/loja/notebook.jpg', 20),
  ('clinicas-saude-cuidado-premium', 'clinicas-saude', 'Cuidado Premium', 'Premium sereno para clínicas particulares.', '{"primary":"#6D28D9","secondary":"#2E1065","accent":"#C4B5FD","background":"#F8F5FF","surface":"#FFFFFF","text":"#2A1450"}'::jsonb, 'lista', 'premium', 'foto', '/loja/premium.jpg', 30),
  -- pet-shops (3)
  ('pet-shops-pet-amigo', 'pet-shops', 'Pet Amigo', 'Alegre e colorido para banho, tosa e ração.', '{"primary":"#65A30D","secondary":"#365314","accent":"#FDE047","background":"#FAFEF2","surface":"#FFFFFF","text":"#26350F"}'::jsonb, 'grade', 'moderno', 'gradiente', '/loja/hero.jpg', 10),
  ('pet-shops-banho-tosa-moderno', 'pet-shops', 'Banho & Tosa Moderno', 'Azul limpo com agenda de banho em destaque.', '{"primary":"#0284C7","secondary":"#075985","accent":"#BAE6FD","background":"#F3FAFF","surface":"#FFFFFF","text":"#12303F"}'::jsonb, 'lista', 'moderno', 'dividido', '/loja/hero.jpg', 20),
  ('pet-shops-pet-premium', 'pet-shops', 'Pet Premium', 'Premium para pet shops boutique.', '{"primary":"#B45309","secondary":"#451A03","accent":"#FCD34D","background":"#FFFBEB","surface":"#FFFFFF","text":"#3A2408"}'::jsonb, 'destaque', 'premium', 'foto', '/loja/premium.jpg', 30),
  -- academias (3)
  ('academias-fitness-energia', 'academias', 'Fitness Energia', 'Energia máxima com vermelho e preto de alto contraste.', '{"primary":"#DC2626","secondary":"#111111","accent":"#FACC15","background":"#0F0F10","surface":"#1B1B1E","text":"#F9FAFB"}'::jsonb, 'destaque', 'moderno', 'gradiente', '/loja/hero.jpg', 10),
  ('academias-academia-premium', 'academias', 'Academia Premium', 'Premium escuro para academias completas.', '{"primary":"#D4AF37","secondary":"#0A0A0A","accent":"#F3D27A","background":"#0A0A0A","surface":"#171717","text":"#F5F5F4"}'::jsonb, 'grade', 'premium', 'foto', '/loja/premium.jpg', 20),
  ('academias-cross-urbano', 'academias', 'Cross Urbano', 'Urbano e direto para boxes e treinos funcionais.', '{"primary":"#EA580C","secondary":"#431407","accent":"#FDBA74","background":"#FFF8F1","surface":"#FFFFFF","text":"#3B1A08"}'::jsonb, 'mosaico', 'moderno', 'dividido', '/loja/hero.jpg', 30)
ON CONFLICT (slug) DO NOTHING;
