-- Correção de prazo da Uma Penca (aprovada pelo Antonio em 20/12/2026):
-- o prazo oficial verificado nas páginas da Uma Penca é de ~6 dias úteis
-- de produção + entrega conforme o CEP. A estimativa de 4 dias gravada
-- na 0044 subestimava o prazo — corrigida para 6 dias úteis.
-- Idempotente e sem sobrescrever edição do Admin: só ajusta produtos
-- Uma Penca ainda com o valor antigo da 0044 (production_days = 4);
-- se o Admin já tiver mudado o prazo, o valor dele é preservado.
-- A nota do fornecedor entra uma única vez (marcador no texto).

-- ===== Prazo de produção: 4 → 6 dias úteis (produtos Uma Penca) =====
UPDATE public.partner_products
SET production_days = 6, updated_at = NOW()
WHERE supplier = 'Uma Penca'
  AND production_days = 4;

-- ===== Fornecedor Uma Penca: prazo verificado registrado =====
UPDATE public.suppliers
SET notes = notes || ' Prazo verificado em 20/12/2026 nas páginas oficiais da Uma Penca: produção de ~6 dias úteis + entrega conforme o CEP (corrige a estimativa de 4 dias da 0044). Defeito de fabricação: troca em até 30 dias com novo produto. Embalagem e remetente ainda não confirmados oficialmente — confirmar no pedido de teste.',
    updated_at = NOW()
WHERE source = 'umapenca' AND notes NOT LIKE '%Prazo verificado em 20/12/2026%';
