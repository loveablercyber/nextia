-- Correção Frente A (22/12/2026): o banco tem commercial_orders_status_check
-- sem o valor 'refunded' (constraint antiga, fora das migrações). O estorno
-- (G3) gravava status='refunded' e violava a constraint (23514): dentro da
-- transação o erro abortava tudo e o pedido seguia recebido/pago; no webhook
-- refunded virava 500. Amplia a constraint para o conjunto de status que o
-- código usa, incluindo 'refunded'. Idempotente.
DO $$
DECLARE
  constraint_record RECORD;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.commercial_orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
      AND pg_get_constraintdef(oid) ILIKE '%refunded%'
  ) THEN
    FOR constraint_record IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.commercial_orders'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%status%'
        AND pg_get_constraintdef(oid) NOT ILIKE '%payment_status%'
    LOOP
      EXECUTE format('ALTER TABLE public.commercial_orders DROP CONSTRAINT %I', constraint_record.conname);
    END LOOP;
    ALTER TABLE public.commercial_orders
      ADD CONSTRAINT commercial_orders_status_check
      CHECK (status IN ('pending', 'payment_pending', 'paid', 'active',
                        'approved', 'rejected', 'failed', 'cancelled',
                        'refunded', 'overdue', 'expired'));
  END IF;
END $$;
