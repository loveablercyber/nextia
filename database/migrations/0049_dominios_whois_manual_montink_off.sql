-- Decisões do Antonio (20/12/2026):
-- 1) Domínios SEM registrador automático: a Nextia só consulta a
--    disponibilidade pública (WHOIS/RDAP) e o registro é feito MANUALMENTE
--    pelo Antonio, em nome do cliente. O pedido pago vira tarefa manual no
--    Admin (aguardando_registro → registrando → dns_propagando → ativo).
--    Preços por extensão e prazo estimado são configuráveis no Admin.
-- 2) Montink NÃO será utilizada: fornecedor desativado (personalizados
--    seguem pela Uma Penca). A nota histórica registra a decisão.

-- Configuração de domínios editável no Admin (linha única).
CREATE TABLE IF NOT EXISTS public.domain_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  prices_cents JSONB NOT NULL DEFAULT '{"com.br":5990,"com":7990,"net.br":5990,"net":7990,"org":7990,"loja":8990,"site":6990}'::jsonb,
  eta_business_days INTEGER NOT NULL DEFAULT 3 CHECK (eta_business_days >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.domain_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Resultado da consulta WHOIS/RDAP e fila de registro manual.
ALTER TABLE public.client_domains
  ADD COLUMN IF NOT EXISTS whois_status TEXT CHECK (whois_status IN ('disponivel', 'registrado', 'indefinido')),
  ADD COLUMN IF NOT EXISTS whois_checked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whois_source TEXT,
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS manual_notes TEXT;

-- Novo status: pagamento confirmado aguardando o registro manual do Antonio.
ALTER TABLE public.client_domains DROP CONSTRAINT IF EXISTS client_domains_domain_status_check;
ALTER TABLE public.client_domains
  ADD CONSTRAINT client_domains_domain_status_check
  CHECK (domain_status IN ('subdominio_ativo', 'aguardando_registro', 'registrando', 'dns_propagando', 'ativo', 'erro'));

CREATE INDEX IF NOT EXISTS client_domains_manual_queue_idx
  ON public.client_domains (domain_status, requested_at)
  WHERE domain_status = 'aguardando_registro';

-- Montink fora: desativa uma única vez (guardado pela nota original do seed;
-- edições posteriores do Admin são preservadas).
UPDATE public.suppliers
SET active = FALSE,
    notes = 'Não utilizada — decisão do Antonio em 20/12/2026. Personalizados seguem pela Uma Penca.',
    updated_at = NOW()
WHERE source = 'montink'
  AND notes = 'Print on demand; catálogo oficial da plataforma.';

-- Nenhum produto pode depender da Montink (hoje não há nenhum; trava de segurança).
UPDATE public.partner_products
SET active = FALSE, updated_at = NOW()
WHERE source = 'montink' AND active = TRUE;
