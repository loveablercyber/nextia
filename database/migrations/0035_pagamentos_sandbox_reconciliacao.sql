-- Pagamentos: ciclo anual do Bio, assinatura recorrente em pedidos novos e
-- reconciliação com o Mercado Pago (aplicado também via commercial-catalog.sql
-- na inicialização; este arquivo registra a migração).
ALTER TABLE public.commercial_plans
  ADD COLUMN IF NOT EXISTS annual_monthly_amount_cents INTEGER
  CHECK (annual_monthly_amount_cents IS NULL OR annual_monthly_amount_cents > 0);

UPDATE public.commercial_plans SET annual_monthly_amount_cents = 4900 WHERE id = 'start' AND annual_monthly_amount_cents IS NULL;
UPDATE public.commercial_plans SET annual_monthly_amount_cents = 8200 WHERE id = 'pro' AND annual_monthly_amount_cents IS NULL;
UPDATE public.commercial_plans SET annual_monthly_amount_cents = 13200 WHERE id = 'business' AND annual_monthly_amount_cents IS NULL;

-- Índices para a varredura de reconciliação.
CREATE INDEX IF NOT EXISTS idx_commercial_orders_pending_reconcile
  ON public.commercial_orders (created_at)
  WHERE status = 'payment_pending' AND provider_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_plan_contracts_pending_subscription
  ON public.commercial_plan_contracts (updated_at)
  WHERE status IN ('activation_pending', 'subscription_pending');
