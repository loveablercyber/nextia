-- Serviços próprios estilo Fiverr (aprovados pelo Antonio em 20/12/2026):
-- 22 serviços entregues pela equipe Nextia (custo = tempo do Antonio),
-- cada um com fluxo completo: briefing estruturado → pedido pago → fila
-- de produção no Admin (briefing recebido → em produção → prévia para
-- aprovação → ajustes → entregue) → aprovação da prévia no painel do
-- cliente → entrega final (arquivos/links) → avaliação. Recorrentes têm
-- ciclo mensal de entregas com assinatura no Mercado Pago (preapproval).
--

-- commercial_orders.item_type passa a aceitar 'own_service' (e 'domain',
-- já usado pelos pedidos de domínio). Recria a CHECK de forma idempotente.
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.commercial_orders'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%item_type%'
  LIMIT 1;
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.commercial_orders DROP CONSTRAINT %I', constraint_name);
  END IF;
  ALTER TABLE public.commercial_orders
    ADD CONSTRAINT commercial_orders_item_type_check
    CHECK (item_type IN ('service', 'plan', 'partner_product', 'domain', 'own_service'));
END $$;
-- Idempotente: CREATE TABLE IF NOT EXISTS + seed com ON CONFLICT DO
-- NOTHING (edições do Admin são preservadas em reaplicações).

CREATE TABLE IF NOT EXISTS public.own_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '/loja/premium.jpg',
  icon TEXT NOT NULL DEFAULT 'package',
  badge TEXT,
  billing_type TEXT NOT NULL DEFAULT 'one_time' CHECK (billing_type IN ('one_time', 'recurring')),
  price_cents INT NOT NULL DEFAULT 0,
  monthly_cents INT NOT NULL DEFAULT 0,
  -- Opção avulsa de serviços com dois modos de compra (ex.: vídeo de anúncio:
  -- 1 vídeo avulso OU pacote mensal). 0 = sem opção avulsa.
  one_time_price_cents INT NOT NULL DEFAULT 0,
  one_time_time_cost_cents INT NOT NULL DEFAULT 0,
  one_time_label TEXT,
  time_cost_cents INT NOT NULL DEFAULT 0,
  monthly_time_cost_cents INT NOT NULL DEFAULT 0,
  min_margin_percent NUMERIC(6,2) NOT NULL DEFAULT 25,
  mp_fee_percent NUMERIC(6,2) NOT NULL DEFAULT 4.99,
  delivery_days INT NOT NULL DEFAULT 5,
  adjustments_included INT NOT NULL DEFAULT 2,
  preview_kind TEXT NOT NULL DEFAULT 'generic',
  benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
  monthly_includes JSONB NOT NULL DEFAULT '[]'::jsonb,
  flow_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  briefing_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  addon_code TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.own_service_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code TEXT NOT NULL DEFAULT ('SRV-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', '') FROM 1 FOR 8))),
  user_id UUID NOT NULL,
  own_service_id UUID NOT NULL REFERENCES public.own_services(id),
  commercial_order_id UUID,
  service_name_snapshot TEXT NOT NULL,
  billing_type TEXT NOT NULL DEFAULT 'one_time',
  price_cents INT NOT NULL DEFAULT 0,
  monthly_cents INT NOT NULL DEFAULT 0,
  total_cents INT NOT NULL DEFAULT 0,
  time_cost_cents INT NOT NULL DEFAULT 0,
  briefing JSONB NOT NULL DEFAULT '{}'::jsonb,
  briefing_summary TEXT NOT NULL DEFAULT '',
  purchase_mode TEXT NOT NULL DEFAULT 'padrao' CHECK (purchase_mode IN ('padrao', 'avulso', 'mensal')),
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento' CHECK (status IN (
    'aguardando_pagamento', 'briefing_recebido', 'em_producao', 'previa_pronta',
    'ajuste_solicitado', 'previa_aprovada', 'entregue', 'cancelado'
  )),
  payment_status TEXT NOT NULL DEFAULT 'aguardando' CHECK (payment_status IN ('aguardando', 'pago', 'falhou', 'estornado')),
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  preview JSONB,
  delivery JSONB,
  adjustments_used INT NOT NULL DEFAULT 0,
  adjustment_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  rating INT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  rating_comment TEXT,
  rated_at TIMESTAMPTZ,
  admin_notes TEXT,
  paid_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS own_service_orders_user_idx ON public.own_service_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS own_service_orders_status_idx ON public.own_service_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS own_service_orders_commercial_idx ON public.own_service_orders(commercial_order_id);

CREATE TABLE IF NOT EXISTS public.own_service_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.own_service_orders(id),
  user_id UUID NOT NULL,
  own_service_id UUID NOT NULL REFERENCES public.own_services(id),
  monthly_cents INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento' CHECK (status IN (
    'aguardando_pagamento', 'aguardando_autorizacao', 'ativa', 'pausada', 'cancelada', 'falhou'
  )),
  mp_subscription_id TEXT,
  checkout_url TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS own_service_subscriptions_user_idx ON public.own_service_subscriptions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS own_service_subscriptions_mp_idx ON public.own_service_subscriptions(mp_subscription_id);

CREATE TABLE IF NOT EXISTS public.own_service_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES public.own_service_subscriptions(id),
  order_id UUID NOT NULL REFERENCES public.own_service_orders(id),
  user_id UUID NOT NULL,
  cycle_number INT NOT NULL DEFAULT 1,
  period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  status TEXT NOT NULL DEFAULT 'aguardando_producao' CHECK (status IN (
    'aguardando_producao', 'em_producao', 'previa_pronta', 'ajuste_solicitado', 'entregue', 'cancelado'
  )),
  preview JSONB,
  delivery JSONB,
  adjustments_used INT NOT NULL DEFAULT 0,
  adjustment_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  payment_status TEXT NOT NULL DEFAULT 'pago' CHECK (payment_status IN ('aguardando', 'pago', 'falhou')),
  provider_payment_id TEXT,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (subscription_id, cycle_number)
);

CREATE INDEX IF NOT EXISTS own_service_cycles_user_idx ON public.own_service_cycles(user_id, created_at DESC);

-- ===== Seed dos 20 serviços (preços aprovados pelo Antonio em 20/12/2026) =====
-- custo de tempo estimado por serviço (editável no Admin); Margin Guard:
-- líquido após taxa MP >= custo * (1 + margem mínima).

INSERT INTO public.own_services
  (slug, name, category, short_description, description, photo_url, icon, badge, billing_type,
   price_cents, monthly_cents, time_cost_cents, monthly_time_cost_cents, delivery_days, preview_kind,
   benefits, monthly_includes, flow_steps, briefing_schema, addon_code, sort_order)
VALUES
-- 1. Pacote de posts Instagram (recorrente)
('posts-instagram', 'Pacote de posts para Instagram', 'redes-sociais',
 '12 artes por mês com a cara do seu negócio, prontas para postar.',
 'Todo mês você recebe 12 artes profissionais para o feed do seu Instagram, criadas com a identidade do seu negócio: promoções, serviços, datas comemorativas e conteúdo que atrai clientes. Você aprova a prévia de cada arte antes da entrega final e recebe os arquivos prontos para postar, com legendas sugeridas.',
 '/loja/celular.jpg', 'share-2', '12 artes/mês · recorrente', 'recurring',
 0, 14900, 0, 6000, 5, 'posts-grid',
 '["12 artes por mês com a identidade do seu negócio","Legendas prontas para copiar e colar","Você aprova a prévia antes da entrega","Calendário simples do que postar em cada semana","Arquivos em alta qualidade para o Instagram"]'::jsonb,
 '["12 artes para o feed (1080×1080)","Legendas sugeridas para cada post","1 rodada de ajuste por arte","Calendário de postagens do mês"]'::jsonb,
 '["Responda o briefing (nome, cores e serviços do seu negócio)","Veja a prévia das primeiras artes aqui na tela","Pague a primeira mensalidade e a produção começa","Aprove as prévias no painel e receba as artes do mês","Todo mês um novo pacote, sem você precisar lembrar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true,"hint":"Aparece nas artes"},{"key":"instagram","label":"@ do seu Instagram","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"services","label":"Serviços/produtos que quer divulgar","type":"textarea","required":true,"hint":"Ex.: escova progressiva, manicure, promoção de terça"},{"key":"tone","label":"Tom das postagens","type":"select","required":true,"options":["Divertido e leve","Elegante e fino","Direto e promocional","Informativo e educativo"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 201),
-- 2. Gestão de redes sociais (recorrente)
('gestao-redes-sociais', 'Gestão de redes sociais', 'redes-sociais',
 'Seu Instagram ativo todo mês, sem você precisar pensar nisso.',
 'A Nextia cuida das suas redes sociais: planejamento mensal, artes, legendas, stories e calendário de postagens. Você só aprova a prévia do mês no painel e recebe tudo pronto para publicar — ou publicamos para você, se preferir. Ideal para quem sabe que precisa postar, mas não tem tempo.',
 '/loja/celular.jpg', 'share-2', 'Gestão completa · recorrente', 'recurring',
 0, 29900, 0, 12000, 5, 'social-plan',
 '["Planejamento mensal de conteúdo","12 posts + 8 stories por mês","Legendas e hashtags prontas","Calendário de postagens organizado","Relatório simples do mês"]'::jsonb,
 '["Planejamento do mês","12 posts para o feed","8 stories","Legendas e hashtags","Calendário de postagens","Relatório simples de resultados"]'::jsonb,
 '["Responda o briefing do seu negócio","Veja a prévia do planejamento do primeiro mês","Pague a primeira mensalidade e começamos","Aprove o conteúdo do mês no painel","Receba tudo pronto para publicar (ou publicamos por você)"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"instagram","label":"@ do seu Instagram","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"services","label":"Serviços/produtos principais","type":"textarea","required":true},{"key":"audience","label":"Quem é seu cliente ideal?","type":"text","required":true,"hint":"Ex.: mulheres de 25 a 45 anos do bairro"},{"key":"publishForMe","label":"Quer que a Nextia publique para você?","type":"select","required":true,"options":["Sim, publiquem para mim","Não, eu publico com o material pronto"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 202),
-- 3. Edição de Reels (recorrente)
('edicao-reels', 'Edição de Reels e vídeos curtos', 'redes-sociais',
 '4 vídeos editados por mês, com legenda e capa chamativa.',
 'Você grava no celular, do seu jeito, e a Nextia transforma em Reels profissionais: cortes dinâmicos, legenda automática, música, capa chamativa e formato certo para Instagram e TikTok. São 4 vídeos por mês, com prévia para você aprovar antes da entrega final.',
 '/loja/celular.jpg', 'clapperboard', '4 vídeos/mês · recorrente', 'recurring',
 0, 19900, 0, 8000, 4, 'reels',
 '["4 vídeos editados por mês","Legenda automática palavra por palavra","Capa chamativa para cada vídeo","Música e ritmo de vídeo que prende atenção","Formato certo para Instagram e TikTok"]'::jsonb,
 '["Edição de 4 vídeos curtos (até 90s cada)","Legendas automáticas","Capas dos vídeos","1 rodada de ajuste por vídeo"]'::jsonb,
 '["Responda o briefing e envie seus vídeos pelo painel","Veja a prévia de como fica um Reels editado","Pague a primeira mensalidade e a edição começa","Aprove a prévia de cada vídeo no painel","Receba os vídeos prontos para postar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"instagram","label":"@ do seu Instagram","type":"text","required":true},{"key":"videoTheme","label":"Tema dos vídeos","type":"select","required":true,"options":["Antes e depois","Bastidores do trabalho","Dicas rápidas","Promoções e ofertas","Depoimentos de clientes"]},{"key":"style","label":"Estilo de edição","type":"select","required":true,"options":["Dinâmico e rápido","Elegante e suave","Divertido com memes leves"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 203),
-- 4. Capas e destaques do Instagram (único)
('capas-destaques-instagram', 'Capas e destaques do Instagram', 'redes-sociais',
 'Perfil organizado e profissional em poucos dias.',
 'Deixamos seu Instagram com cara profissional: foto de perfil tratada, capas dos destaques combinando com a sua marca, bio otimizada com link e destaques organizados (serviços, preços, avaliações, localização). Quem entra no seu perfil entende em segundos o que você faz e como agendar.',
 '/loja/celular.jpg', 'layout-grid', 'Perfil profissional', 'one_time',
 7990, 0, 3000, 0, 3, 'covers',
 '["Capas de destaques com a sua marca","Bio otimizada com chamada para agendar","Destaques organizados: serviços, preços e avaliações","Foto de perfil tratada","Prévia de como fica antes da entrega"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing do seu perfil","Veja a prévia das capas com o nome do seu negócio","Pague e a produção começa","Aprove a prévia no painel","Receba os arquivos e o passo a passo para aplicar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"instagram","label":"@ do seu Instagram","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"highlights","label":"Quais destaques você quer?","type":"textarea","required":true,"hint":"Ex.: Serviços, Preços, Antes e depois, Avaliações, Localização"},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 204),
-- 5. Miniaturas YouTube (único)
('miniaturas-youtube', 'Miniaturas para YouTube', 'redes-sociais',
 '5 capas de vídeo que fazem o público clicar.',
 'Capas de vídeo (thumbnails) criadas para chamar atenção no YouTube: rosto expressivo, texto grande e cores que destacam na tela do celular. Pacote com 5 miniaturas no estilo do seu canal, com prévia para aprovar antes da entrega.',
 '/loja/premium.jpg', 'youtube', 'Pacote com 5 capas', 'one_time',
 9990, 0, 4000, 0, 3, 'thumbnails',
 '["5 miniaturas em alta qualidade (1280×720)","Texto grande e legível no celular","Estilo consistente com o seu canal","Prévia para aprovar antes da entrega","1 rodada de ajuste incluída"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing do seu canal","Veja a prévia das capas com os títulos dos seus vídeos","Pague e a produção começa","Aprove a prévia no painel","Receba as 5 miniaturas prontas para subir"]'::jsonb,
 '[{"key":"channelName","label":"Nome do canal","type":"text","required":true},{"key":"niche","label":"Tema do canal","type":"text","required":true,"hint":"Ex.: beleza, culinária, finanças"},{"key":"titles","label":"Títulos dos 5 vídeos","type":"textarea","required":true,"hint":"Um título por linha"},{"key":"palette","label":"Cores principais","type":"select","required":true,"options":["Vermelho e amarelo","Azul e branco","Roxo e rosa","Preto e dourado","Outra (descreva nas observações)"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 205),
-- 6. Catálogo WhatsApp Business (único)
('catalogo-whatsapp', 'Catálogo do WhatsApp Business montado', 'whatsapp',
 'Seus produtos e serviços organizados no WhatsApp, prontos para vender.',
 'Montamos o catálogo completo do seu WhatsApp Business: produtos e serviços com foto, descrição e preço, mensagens de saudação e ausência configuradas e respostas rápidas para as perguntas mais comuns. Seu cliente vê tudo organizado e pede direto na conversa.',
 '/loja/celular.jpg', 'message-circle', 'Pronto para vender no WhatsApp', 'one_time',
 14990, 0, 6000, 0, 3, 'whatsapp-catalog',
 '["Catálogo com foto, descrição e preço de cada item","Mensagem de saudação automática","Mensagem de ausência fora do horário","Respostas rápidas para perguntas comuns","Prévia de como fica antes da entrega"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing com seus produtos/serviços","Veja a prévia do catálogo montado","Pague e a montagem começa","Aprove a prévia no painel","Receba o passo a passo e o catálogo pronto no seu WhatsApp"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"whatsapp","label":"Número do WhatsApp Business","type":"text","required":true},{"key":"items","label":"Produtos/serviços do catálogo","type":"textarea","required":true,"hint":"Um por linha: nome — preço. Ex.: Escova progressiva — R$ 149"},{"key":"hours","label":"Horário de atendimento","type":"text","required":true,"hint":"Ex.: seg a sáb, 9h às 19h"},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 206),
-- 7. Bot de atendimento WhatsApp (recorrente, ligado ao add-on existente)
('bot-atendimento-whatsapp', 'Bot de atendimento no WhatsApp', 'whatsapp',
 'Atendimento automático que responde e agenda no seu WhatsApp.',
 'Um atendente automático no seu WhatsApp que responde na hora, apresenta seus serviços e preços, agenda horários e confirma presença — mesmo fora do horário comercial. Funciona junto do seu site Nextia (add-on Bot de WhatsApp com IA) e você acompanha tudo no painel.',
 '/loja/celular.jpg', 'bot', 'Atende 24h · recorrente', 'recurring',
 0, 4900, 0, 1500, 2, 'bot-chat',
 '["Responde clientes na hora, 24h por dia","Apresenta serviços e preços automaticamente","Agenda e confirma horários","Você assume a conversa quando quiser","Ativado junto do seu site Nextia"]'::jsonb,
 '["Bot ativo no seu WhatsApp","Respostas treinadas com seus serviços e preços","Agendamento e confirmação automáticos","Ajustes de respostas quando precisar"]'::jsonb,
 '["Responda o briefing dos seus serviços","Veja a prévia de uma conversa do bot","Pague a primeira mensalidade e ativamos","Teste o bot e aprove as respostas","Bot ativo atendendo seus clientes"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"whatsapp","label":"Número do WhatsApp","type":"text","required":true},{"key":"services","label":"Serviços e preços para o bot responder","type":"textarea","required":true},{"key":"hours","label":"Horário de atendimento humano","type":"text","required":true},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 'addon-bot-whatsapp', 207),
-- 8. Textos de promoção WhatsApp (único)
('textos-promocao-whatsapp', 'Textos de promoção para WhatsApp', 'whatsapp',
 '10 mensagens prontas para vender mais no WhatsApp.',
 'Dez mensagens de promoção escritas para o seu negócio, prontas para copiar e enviar: ofertas da semana, vagas abertas, datas comemorativas, retorno de cliente sumido e mais. Textos curtos, diretos e com chamada para agendar — sem parecer spam.',
 '/loja/celular.jpg', 'megaphone', '10 mensagens prontas', 'one_time',
 7990, 0, 3000, 0, 2, 'promo-texts',
 '["10 mensagens prontas para copiar e enviar","Promoções, vagas e datas comemorativas","Texto curto e direto, sem parecer spam","Com chamada para agendar no final","Prévia de 3 mensagens antes da entrega"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing das suas promoções","Veja a prévia de 3 mensagens geradas","Pague e escrevemos as 10 mensagens","Aprove a prévia no painel","Receba o arquivo com todas as mensagens"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"services","label":"Serviços/produtos em promoção","type":"textarea","required":true},{"key":"offer","label":"Oferta principal (se tiver)","type":"text","required":false,"hint":"Ex.: 20% off na progressiva até sábado"},{"key":"tone","label":"Tom das mensagens","type":"select","required":true,"options":["Amigável e próximo","Direto e promocional","Elegante e fino"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 208),
-- 9. Tabela de preços profissional (único)
('tabela-precos', 'Tabela de preços profissional', 'design-marca',
 'Seus serviços e preços bonitos e claros, prontos para enviar.',
 'Uma tabela de preços com visual profissional do seu negócio: serviços organizados por categoria, preços claros e sua marca em destaque. Você recebe em PDF e imagem, pronta para enviar no WhatsApp, postar no Instagram e imprimir para o balcão.',
 '/loja/logo.jpg', 'list', 'PDF + imagem', 'one_time',
 9990, 0, 4000, 0, 3, 'price-table',
 '["Serviços organizados por categoria","Visual com a identidade do seu negócio","PDF para imprimir + imagem para WhatsApp","Prévia ao vivo com seus serviços e preços","1 rodada de ajuste incluída"]'::jsonb,
 '[]'::jsonb,
 '["Digite seus serviços e preços no briefing","Veja a prévia da tabela montada na hora","Pague e a produção começa","Aprove a prévia no painel","Receba PDF e imagem prontos para usar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"items","label":"Serviços e preços","type":"textarea","required":true,"hint":"Um por linha: serviço — preço. Ex.: Corte feminino — R$ 60"},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 209),
-- 10. Cardápio digital QR Code (setup + mensal)
('cardapio-digital', 'Cardápio digital com QR Code', 'design-marca',
 'Cardápio no celular do cliente, sem imprimir de novo a cada mudança.',
 'Cardápio digital completo para o seu restaurante ou lanchonete: categorias, fotos, preços e botão de pedido no WhatsApp. O cliente escaneia o QR Code da mesa e vê tudo no celular. Mudou o preço? Atualizamos para você — sem reimprimir nada.',
 '/loja/premium.jpg', 'qr-code', 'QR Code para as mesas', 'recurring',
 14990, 1990, 6000, 500, 4, 'menu',
 '["Cardápio completo com categorias e fotos","QR Code pronto para imprimir e colar nas mesas","Botão de pedido direto no WhatsApp","Atualizações de preço inclusas na mensalidade","Prévia do cardápio antes da entrega"]'::jsonb,
 '["Cardápio no ar 24h","Atualizações de itens e preços","QR Code ativo para as mesas","Suporte quando precisar"]'::jsonb,
 '["Responda o briefing com os itens do cardápio","Veja a prévia do cardápio montado","Pague a montagem + 1ª mensalidade","Aprove a prévia no painel","Receba o link, o QR Code e o cardápio no ar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do restaurante/lanchonete","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Vermelho e amarelo","Preto e dourado","Verde natural","Roxo e rosa","Outra (descreva nas observações)"]},{"key":"items","label":"Itens do cardápio","type":"textarea","required":true,"hint":"Um por linha: item — preço. Ex.: X-Burger — R$ 25"},{"key":"whatsapp","label":"WhatsApp para pedidos","type":"text","required":true},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 210),
-- 11. Identidade visual completa (único)
('identidade-visual', 'Identidade visual completa', 'design-marca',
 'Logo, cores e fontes: a marca completa do seu negócio.',
 'A identidade completa da sua marca: logotipo profissional, paleta de cores, fontes oficiais e aplicações prontas (avatar, capa de Instagram, assinatura). Tudo em um manual simples para você usar a marca do jeito certo em todo lugar — do cartão de visita ao Instagram.',
 '/loja/logo.jpg', 'palette', 'Marca completa', 'one_time',
 29990, 0, 12000, 0, 7, 'identity',
 '["Logotipo profissional exclusivo","Paleta de cores e fontes oficiais","Aplicações: avatar, capa e assinatura","Manual simples de uso da marca","Arquivos em PNG, SVG e PDF","2 rodadas de ajuste incluídas"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing da sua marca","Veja a prévia dos conceitos e da paleta","Pague e a criação começa","Aprove a prévia no painel","Receba o kit completo da marca"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"segment","label":"Ramo do negócio","type":"text","required":true,"hint":"Ex.: salão de beleza, barbearia, loja de roupas"},{"key":"style","label":"Estilo da marca","type":"select","required":true,"options":["Moderno e simples","Elegante e fino","Divertido e colorido","Clássico e sério"]},{"key":"palette","label":"Cores que você gosta","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 211),
-- 12. Arte para anúncio (único)
('arte-anuncio', 'Arte para anúncio', 'design-marca',
 '3 criativos prontos para anunciar no Instagram e no Google.',
 'Três artes de anúncio criadas para vender: imagem chamativa, oferta clara e chamada para agendar ou comprar. Nos formatos certos para Instagram (feed e stories) e Google. Você recebe os arquivos prontos para subir na campanha — e a prévia para aprovar antes.',
 '/loja/premium.jpg', 'megaphone', '3 criativos prontos', 'one_time',
 12990, 0, 5000, 0, 3, 'ad-creatives',
 '["3 criativos nos formatos de anúncio","Feed, stories e Google","Oferta e chamada bem destacadas","Prévia para aprovar antes da entrega","1 rodada de ajuste incluída"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing da sua oferta","Veja a prévia dos criativos com sua oferta","Pague e a criação começa","Aprove a prévia no painel","Receba os arquivos prontos para anunciar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"offer","label":"Qual é a oferta do anúncio?","type":"text","required":true,"hint":"Ex.: Progressiva R$ 99 só esta semana"},{"key":"audience","label":"Para quem é o anúncio?","type":"text","required":true,"hint":"Ex.: mulheres do bairro, 25 a 45 anos"},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 212),
-- 13. Cartão de avaliação do Google (único)
('cartao-avaliacao-google', 'Cartão de avaliação do Google', 'google-avaliacoes',
 'QR Code para o cliente avaliar seu negócio em segundos.',
 'Um cartão bonito com QR Code que leva direto para a avaliação do seu negócio no Google. Você coloca no balcão ou entrega após o atendimento: o cliente escaneia, dá as estrelas e pronto. Mais avaliações = mais clientes encontrando você no Google.',
 '/loja/celular.jpg', 'star', 'Mais estrelas no Google', 'one_time',
 5990, 0, 2000, 0, 2, 'google-card',
 '["Cartão com QR Code para avaliação","Arte pronta para imprimir (frente e verso)","Versão digital para enviar no WhatsApp","Texto curto que incentiva a avaliação","Prévia do cartão antes da entrega"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing do seu negócio","Veja a prévia do cartão com QR Code","Pague e a criação começa","Aprove a prévia no painel","Receba a arte pronta para imprimir e enviar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"googleLink","label":"Link do seu perfil no Google (se tiver)","type":"text","required":false,"hint":"Se não tiver, criamos o caminho com o Google Meu Negócio"},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 213),
-- 14. SEO local / auditoria Google (único)
('seo-local', 'SEO local e auditoria do Google', 'google-avaliacoes',
 'Descubra por que o concorrente aparece antes de você no Google.',
 'Auditoria completa da sua presença no Google: perfil da empresa, avaliações, fotos, categorias, site e concorrentes da sua cidade. Você recebe um relatório claro do que está segurando seu negócio — e a Nextia já corrige os pontos principais do seu perfil.',
 '/loja/notebook.jpg', 'search', 'Relatório + correções', 'one_time',
 19990, 0, 8000, 0, 5, 'seo-report',
 '["Auditoria do perfil no Google e no Maps","Análise dos concorrentes da sua cidade","Correções principais aplicadas no perfil","Relatório claro do que melhorar","Plano de ação para subir nas buscas"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing do seu negócio e cidade","Veja a prévia de como é o relatório","Pague e a auditoria começa","Receba o relatório no painel","Correções aplicadas e plano de ação entregue"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"city","label":"Cidade e bairro","type":"text","required":true},{"key":"category","label":"Categoria do negócio","type":"text","required":true,"hint":"Ex.: salão de beleza, barbearia, pizzaria"},{"key":"googleLink","label":"Link do perfil no Google (se tiver)","type":"text","required":false},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 214),
-- 15. Respostas a avaliações (recorrente)
('respostas-avaliacoes', 'Respostas a avaliações do Google', 'google-avaliacoes',
 'Toda avaliação respondida com educação, todo mês.',
 'A Nextia responde as avaliações do seu negócio no Google com textos educados e profissionais — agradecendo os elogios e tratando críticas com cuidado para proteger sua reputação. Negócio que responde avaliações aparece melhor e passa mais confiança.',
 '/loja/celular.jpg', 'star', 'Reputação cuidada · recorrente', 'recurring',
 0, 7990, 0, 3000, 3, 'reviews',
 '["Respostas a todas as avaliações do mês","Elogios agradecidos com simpatia","Críticas tratadas com cuidado e educação","Textos no tom do seu negócio","Resumo mensal das avaliações"]'::jsonb,
 '["Respostas às avaliações do mês","Resumo: nota média e temas mais citados","Sugestões de melhoria a partir das críticas"]'::jsonb,
 '["Responda o briefing do seu negócio","Veja a prévia de respostas geradas","Pague a primeira mensalidade e começamos","Acompanhe as respostas no painel","Resumo mensal com sua nota e evolução"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"googleLink","label":"Link do perfil no Google","type":"text","required":true},{"key":"tone","label":"Tom das respostas","type":"select","required":true,"options":["Amigável e próximo","Formal e profissional","Divertido e leve"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 215),
-- 16. Página de campanha (único)
('pagina-campanha', 'Página de campanha', 'sites-vendas',
 'Uma página focada em uma oferta, pronta para o seu anúncio.',
 'Uma página de vendas focada em uma única oferta: título forte, benefícios, prova social e botão direto para agendar ou comprar no WhatsApp. É a página certa para ligar nos seus anúncios do Instagram e do Google — quem clica entende a oferta em segundos e age.',
 '/loja/notebook.jpg', 'rocket', 'Pronta para anunciar', 'one_time',
 24990, 0, 10000, 0, 5, 'campaign-page',
 '["Página focada em uma oferta só","Botão direto para WhatsApp/agendamento","Prévia da página com sua oferta antes da entrega","Endereço próprio (seunegocio.nextia.dev.br/campanha)","1 rodada de ajuste incluída"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing da sua oferta","Veja a prévia da página montada","Pague e a criação começa","Aprove a prévia no painel","Página no ar, pronta para o anúncio"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"offer","label":"Qual é a oferta da campanha?","type":"text","required":true,"hint":"Ex.: Primeira progressiva por R$ 99"},{"key":"benefits","label":"Benefícios da oferta","type":"textarea","required":true,"hint":"Um por linha"},{"key":"whatsapp","label":"WhatsApp para agendar/comprar","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 216),
-- 17. Loja no Instagram/WhatsApp (único)
('loja-instagram-whatsapp', 'Loja no Instagram e WhatsApp', 'sites-vendas',
 'Sua vitrine de produtos com pedido direto no WhatsApp.',
 'Uma vitrine online dos seus produtos com foto, preço e botão de pedido que cai direto no seu WhatsApp — link perfeito para a bio do Instagram. Sem mensalidade de marketplace e sem taxa por venda: o pedido é seu, direto com o cliente.',
 '/loja/celular.jpg', 'shopping-bag', 'Sem taxa por venda', 'one_time',
 19990, 0, 8000, 0, 4, 'storefront',
 '["Vitrine com foto e preço dos produtos","Pedido direto no seu WhatsApp","Link pronto para a bio do Instagram","Sem taxa por venda","Prévia da vitrine antes da entrega"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing com seus produtos","Veja a prévia da vitrine montada","Pague e a montagem começa","Aprove a prévia no painel","Vitrine no ar com link para a bio"]'::jsonb,
 '[{"key":"businessName","label":"Nome da sua loja","type":"text","required":true},{"key":"products","label":"Produtos da vitrine","type":"textarea","required":true,"hint":"Um por linha: produto — preço"},{"key":"whatsapp","label":"WhatsApp para pedidos","type":"text","required":true},{"key":"palette","label":"Cores da sua marca","type":"select","required":true,"options":["Roxo e rosa","Dourado e preto","Verde natural","Azul confiança","Vermelho energia","Preto e branco","Outra (descreva nas observações)"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 217),
-- 18. Otimização de velocidade (único)
('otimizacao-velocidade', 'Otimização de velocidade do site', 'sites-vendas',
 'Seu site rápido de verdade — cliente não espera site lento.',
 'Site lento perde cliente e posição no Google. Fazemos a otimização completa do seu site atual: imagens, cache, carregamento e ajustes técnicos, com relatório de antes e depois mostrando o ganho de velocidade. Funciona para sites WordPress e páginas em geral.',
 '/loja/notebook.jpg', 'gauge', 'Antes e depois medidos', 'one_time',
 14990, 0, 6000, 0, 4, 'speed-report',
 '["Medição de velocidade antes e depois","Otimização de imagens e cache","Ajustes técnicos de carregamento","Relatório claro do ganho obtido","Site rápido no celular do cliente"]'::jsonb,
 '[]'::jsonb,
 '["Responda o briefing com o endereço do site","Veja a prévia de como é o relatório","Pague e a otimização começa","Receba o relatório antes/depois no painel","Site rápido e medido"]'::jsonb,
 '[{"key":"siteUrl","label":"Endereço do seu site","type":"text","required":true,"hint":"Ex.: www.seunegocio.com.br"},{"key":"platform","label":"Onde o site foi feito?","type":"select","required":true,"options":["WordPress","Wix","Outro construtor","Não sei"]},{"key":"problem","label":"Qual o problema principal?","type":"select","required":true,"options":["Demora para abrir no celular","Demora para abrir no computador","Google reclama da velocidade","Não sei, só quero mais rápido"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 218),
-- 19. Atendente de IA no site (setup + mensal)
('atendente-ia-site', 'Atendente de IA no seu site', 'ia-automacao',
 'Um atendente inteligente no seu site, respondendo 24h.',
 'Um atendente de inteligência artificial instalado no seu site, treinado com os serviços, preços e horários do seu negócio. Ele responde dúvidas na hora, apresenta seus serviços e direciona para o agendamento — mesmo de madrugada. Você acompanha as conversas no painel.',
 '/loja/notebook.jpg', 'bot', 'Atende 24h · com IA', 'recurring',
 9990, 3990, 4000, 1500, 3, 'ai-chat',
 '["Atendente de IA treinado com seu negócio","Responde dúvidas 24h por dia","Direciona para agendamento e WhatsApp","Você acompanha as conversas no painel","Prévia de conversa antes da entrega"]'::jsonb,
 '["Atendente de IA ativo no site","Treinamento atualizado com seus serviços","Acompanhamento das conversas no painel","Ajustes de respostas quando precisar"]'::jsonb,
 '["Responda o briefing do seu negócio","Veja a prévia de uma conversa do atendente","Pague a instalação + 1ª mensalidade","Teste e aprove as respostas","Atendente ativo no seu site"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"services","label":"Serviços e preços para o atendente responder","type":"textarea","required":true},{"key":"hours","label":"Horários de funcionamento","type":"text","required":true},{"key":"whatsapp","label":"WhatsApp para direcionar clientes","type":"text","required":true},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 219),
-- 20. Automação de lembretes WhatsApp (recorrente)
('lembretes-whatsapp', 'Automação de lembretes no WhatsApp', 'ia-automacao',
 'Confirmação e lembrete automáticos: menos faltas na agenda.',
 'Confirmação de agendamento e lembrete automático no WhatsApp do cliente: ele confirma presença com um toque e você reduz faltas e horários vagos. Funciona junto da sua agenda Nextia e você acompanha as confirmações no painel.',
 '/loja/celular.jpg', 'bell-ring', 'Menos faltas · recorrente', 'recurring',
 0, 2990, 0, 1000, 2, 'reminders',
 '["Confirmação automática ao agendar","Lembrete no dia anterior e no dia","Cliente confirma com um toque","Menos faltas e horários vagos","Acompanhamento no painel"]'::jsonb,
 '["Confirmações automáticas ativas","Lembretes no dia anterior e no dia","Relatório de confirmações e faltas"]'::jsonb,
 '["Responda o briefing da sua agenda","Veja a prévia das mensagens de lembrete","Pague a primeira mensalidade e ativamos","Teste com um agendamento","Lembretes trabalhando pela sua agenda"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"whatsapp","label":"Número do WhatsApp","type":"text","required":true},{"key":"reminderWhen","label":"Quando lembrar o cliente?","type":"select","required":true,"options":["1 dia antes e no dia","Só 1 dia antes","Só no dia, pela manhã"]},{"key":"tone","label":"Tom das mensagens","type":"select","required":true,"options":["Amigável e próximo","Direto e curto","Elegante e fino"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 220),
-- 21. Anúncio em vídeo curto (avulso 1 vídeo OU mensal 4 vídeos)
('anuncio-video-curto', 'Anúncio em vídeo curto', 'redes-sociais',
 'Vídeo de 15–30s da sua promoção, pronto para Reels e Stories.',
 'Um vídeo curto e direto da sua promoção ou serviço, criado com IA e edição profissional: abertura que prende atenção, oferta clara e chamada para o seu WhatsApp. Você aprova o roteiro e a primeira versão antes da entrega final em MP4. Escolha 1 vídeo avulso ou o pacote mensal com 4 vídeos.',
 '/loja/celular.jpg', 'clapperboard', 'Vídeo que vende', 'recurring',
 0, 39900, 0, 14000, 3, 'video-ad',
 '["Vídeo de 15–30s da sua promoção ou serviço","Formatos Reels e Stories (9:16)","Roteiro aprovado por você antes da produção","Chamada direta para o seu WhatsApp","Entrega em MP4 pronto para anunciar"]'::jsonb,
 '["4 vídeos de anúncio por mês","Roteiro de cada vídeo para aprovação","Formatos Reels e Stories","1 rodada de ajuste por vídeo"]'::jsonb,
 '["Responda o briefing da sua promoção","Aprove o roteiro do vídeo","Pague e a produção começa","Aprove a primeira versão no painel","Receba o MP4 pronto para anunciar"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"offer","label":"Qual é a promoção/serviço do vídeo?","type":"text","required":true,"hint":"Ex.: Progressiva R$ 99 só esta semana"},{"key":"mediaSource","label":"Fotos/vídeos do anúncio","type":"select","required":true,"options":["Vou enviar minhas fotos/vídeos","Gerem com IA para mim","Mistura dos dois"]},{"key":"offerText","label":"Texto da oferta (o que deve aparecer/falar)","type":"textarea","required":true},{"key":"whatsapp","label":"WhatsApp da chamada final","type":"text","required":true},{"key":"style","label":"Estilo do vídeo","type":"select","required":true,"options":["Dinâmico e chamativo","Elegante e fino","Divertido e leve"]},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 221),
-- 22. Organização financeira em planilha (montagem + atualização mensal opcional)
('organizacao-financeira', 'Organização financeira em planilha', 'gestao-organizacao',
 'Seu fluxo de caixa organizado: entradas, saídas e resumo do mês.',
 'Montamos a planilha de fluxo de caixa do seu negócio a partir dos dados que você enviar: entradas e saídas, contas a pagar e a receber e um resumo mensal claro de quanto entrou, quanto saiu e quanto sobrou. Você recebe a planilha pronta com um guia rápido de uso — e pode contratar a atualização mensal para a Nextia manter tudo em dia.',
 '/loja/notebook.jpg', 'calculator', 'Fluxo de caixa organizado', 'recurring',
 19990, 7990, 8000, 3000, 4, 'finance-sheet',
 '["Planilha de fluxo de caixa pronta para usar","Entradas, saídas e contas a pagar/receber","Resumo mensal: entrou, saiu, sobrou","Guia rápido de uso em linguagem simples","Prévia com modelo do seu segmento antes da entrega"]'::jsonb,
 '["Atualização mensal da planilha com seus dados","Resumo do mês comentado","Contas a pagar/receber em dia"]'::jsonb,
 '["Responda o briefing de como você controla hoje","Veja a prévia do modelo com dados de exemplo","Pague a montagem (e a mensalidade, se quiser atualização)","Envie seus dados e aprove a prévia","Receba a planilha pronta + guia de uso"]'::jsonb,
 '[{"key":"businessName","label":"Nome do seu negócio","type":"text","required":true},{"key":"segment","label":"Ramo do negócio","type":"text","required":true,"hint":"Ex.: salão de beleza, loja de roupas"},{"key":"currentControl","label":"Como você controla o dinheiro hoje?","type":"select","required":true,"options":["Caderno ou papel","Planilha simples","Aplicativo","Não controlo"]},{"key":"revenues","label":"Principais receitas (o que entra)","type":"textarea","required":true,"hint":"Ex.: serviços, venda de produtos, pix, cartão"},{"key":"expenses","label":"Principais despesas (o que sai)","type":"textarea","required":true,"hint":"Ex.: aluguel, produtos, ajudante, energia"},{"key":"notes","label":"Observações (opcional)","type":"textarea","required":false}]'::jsonb,
 NULL, 222)
ON CONFLICT (slug) DO NOTHING;

-- Modos de compra dos serviços 21 e 22 (avulso × mensal).
UPDATE public.own_services
SET one_time_price_cents = 14990, one_time_time_cost_cents = 5000,
    one_time_label = '1 vídeo avulso'
WHERE slug = 'anuncio-video-curto' AND one_time_price_cents = 0;

UPDATE public.own_services
SET one_time_price_cents = 19990, one_time_time_cost_cents = 8000,
    one_time_label = 'Só a montagem da planilha'
WHERE slug = 'organizacao-financeira' AND one_time_price_cents = 0;
