-- Correções Frente A (auditoria 22/12/2026, G2–G4/M1–M5/B1): avaliação de
-- produto/premium, estorno registrado, troca de modelo premium, histórico da
-- licença e favoritos persistidos. Idempotente; nenhuma migração já aplicada
-- foi editada.

-- G4: avaliação do cliente no pedido da loja (produto e premium), 1× por
-- pedido entregue, com moderação (ocultar) pelo Admin.
ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS rating INT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  ADD COLUMN IF NOT EXISTS rating_comment TEXT,
  ADD COLUMN IF NOT EXISTS rated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rating_hidden BOOLEAN NOT NULL DEFAULT FALSE;

-- G3: estorno/chargeback registrado no pedido (nunca silêncio): o Admin
-- cancela pedido pago → refund no MP; falha vira 'pendente_manual' visível.
ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS refund_status TEXT
    CHECK (refund_status IS NULL OR refund_status IN ('pendente_manual', 'estornado', 'chargeback')),
  ADD COLUMN IF NOT EXISTS refund_provider_id TEXT,
  ADD COLUMN IF NOT EXISTS refund_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT;

-- payment_status passa a aceitar o estado do estorno (visível ao cliente).
DO $$
DECLARE
  constraint_record RECORD;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.supplier_orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%payment_status%'
      AND pg_get_constraintdef(oid) ILIKE '%estornado%'
  ) THEN
    FOR constraint_record IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.supplier_orders'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%payment_status%'
    LOOP
      EXECUTE format('ALTER TABLE public.supplier_orders DROP CONSTRAINT %I', constraint_record.conname);
    END LOOP;
    ALTER TABLE public.supplier_orders
      ADD CONSTRAINT supplier_orders_payment_status_check
      CHECK (payment_status IN ('aguardando', 'pago', 'falhou', 'estornado', 'pendente_manual'));
  END IF;
END $$;

-- G2: histórico das etapas da licença premium (quem/quando cada avanço).
ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS license_history JSONB NOT NULL DEFAULT '[]'::jsonb;

-- M1: troca de modelo premium solicitada pelo cliente antes da compra da
-- licença; o Admin aprova (mantendo o pagamento) ou recusa, com a diferença
-- de preço registrada.
ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS model_change_status TEXT
    CHECK (model_change_status IS NULL OR model_change_status IN ('solicitada', 'aprovada', 'recusada', 'aguardando_diferenca')),
  ADD COLUMN IF NOT EXISTS model_change_product_id UUID REFERENCES public.partner_products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS model_change_product_name TEXT,
  ADD COLUMN IF NOT EXISTS model_change_note TEXT,
  ADD COLUMN IF NOT EXISTS model_change_price_diff_cents INTEGER,
  ADD COLUMN IF NOT EXISTS model_change_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS model_change_resolved_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS supplier_orders_rating_idx
  ON public.supplier_orders (partner_product_id, rating)
  WHERE rating IS NOT NULL AND rating_hidden = FALSE;

-- B1: favoritos persistidos para cliente logado (antes só localStorage).
CREATE TABLE IF NOT EXISTS public.store_favorites (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_product_id UUID NOT NULL REFERENCES public.partner_products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, partner_product_id)
);
