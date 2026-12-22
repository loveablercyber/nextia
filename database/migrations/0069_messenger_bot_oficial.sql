-- Messenger (Página do Facebook) no mesmo módulo/caixa do Instagram.
-- Aprovado pelo Antonio em 22/12/2026 17:45. Rota oficial Meta (grátis),
-- sem mensagens de marketing pagas. Reaproveita tabelas sociais da 0068
-- (channel='messenger'); regras/respostas podem valer para os dois canais
-- (channel='all'). Modo teste ligado por padrão: nenhum envio real.
-- Idempotente com marcador: roda a cada boot sem reverter edição do Admin.

CREATE TABLE IF NOT EXISTS public.schema_markers (
  key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.social_channel_config (
  channel, bot_enabled, test_mode, api_host, welcome_message, fallback_message
)
VALUES (
  'messenger', TRUE, TRUE, 'facebook',
  'Olá! Sou a Nia, assistente virtual da Nextia. Posso te mostrar nossos serviços e preços. Toque em uma opção ou me conta o que você procura.',
  'Não quero te passar uma informação errada. Vou encaminhar sua mensagem para a equipe da Nextia responder por aqui.'
)
ON CONFLICT (channel) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.schema_markers WHERE key = '0069_messenger') THEN
    RETURN;
  END IF;

  -- Regras e respostas rápidas semeadas na 0068 passam a valer para os
  -- dois canais (o Admin pode separar depois, por canal).
  UPDATE public.social_keyword_rules
     SET channel = 'all', updated_at = NOW()
   WHERE channel = 'instagram' AND keyword IN ('SITE', 'PREÇO');

  UPDATE public.social_quick_replies
     SET channel = 'all', updated_at = NOW()
   WHERE channel = 'instagram'
     AND title IN ('Boas-vindas', 'Teste grátis 7 dias', 'Pedir WhatsApp');

  INSERT INTO public.social_keyword_rules (channel, keyword, match_type, reply_text, priority)
  SELECT 'messenger', 'AGENDAMENTO', 'contains',
    'Oi! Vi seu comentário. Com a Nextia seu cliente agenda sozinho pelo site, sem depender do WhatsApp. Veja como funciona e teste grátis por 7 dias: https://nextia.dev.br/loja — quer que eu te mostre para o seu ramo?',
    15
  WHERE NOT EXISTS (
    SELECT 1 FROM public.social_keyword_rules
     WHERE channel IN ('messenger', 'all') AND keyword = 'AGENDAMENTO'
  );

  INSERT INTO public.schema_markers (key) VALUES ('0069_messenger')
  ON CONFLICT (key) DO NOTHING;
END $$;
