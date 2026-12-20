-- Decisão do Antonio (20/12/2026): BrasiArte registrada como fornecedor de
-- FASE 2, por parceria direta curada com artesãos. A BrasiArte é canal de
-- descoberta; o contrato é direto com o artesão (preço negociado, autorização
-- de fotos, SLA de produção e troca por defeito). Sem captura de catálogo:
-- as fotos pertencem aos artesãos e os termos da plataforma proíbem.
-- Fornecedor nasce INATIVO e sem nenhum produto na loja até a fase 2 abrir.

INSERT INTO public.suppliers (name, source, currency, avg_lead_days, active, notes)
VALUES (
  'BrasiArte (parceria direta — fase 2)',
  'brasilarte',
  'BRL',
  10,
  FALSE,
  'Fase 2 — produtos de artesanato catalogados com informações públicas (sem nome de fornecedor/artesão na vitrine; identificação apenas no Admin); compra sob demanda após a venda; fotos próprias ou autorizadas pelo artesão parceiro. Descoberta via BrasiArte; parceria direta curada com preço negociado, SLA e troca por defeito. Categorias iniciais: kits de ambiente para salões e lembrancinhas com logo. Validação estimada R$ 300–500 em pedidos de teste. Decisão do Antonio 20/12/2026.'
)
ON CONFLICT (source) DO NOTHING;

-- Garantia da fase 2: nenhum produto BrasiArte ativo na loja enquanto o
-- fornecedor estiver inativo (hoje não existe nenhum; a guarda protege
-- cadastros futuros feitos por engano antes da abertura da fase 2).
UPDATE public.partner_products
SET active = FALSE, updated_at = NOW()
WHERE source = 'brasilarte' AND active = TRUE
  AND EXISTS (SELECT 1 FROM public.suppliers WHERE source = 'brasilarte' AND active = FALSE);
