-- Correções Frente B (auditoria 22/12/2026, B-06..B-18): colunas que faltavam
-- para o fluxo completo dos serviços próprios. Idempotente; nenhuma migração
-- já aplicada foi editada.

-- B-07: serviço que só funciona junto do site Nextia (bot de WhatsApp).
ALTER TABLE public.own_services
  ADD COLUMN IF NOT EXISTS requires_site BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE public.own_services
  SET requires_site = TRUE
  WHERE addon_code = 'addon-bot-whatsapp' AND requires_site = FALSE;

-- B-09/B-12/B-18: pedido com checkout retomável, estorno registrado,
-- prazo prometido e chave de idempotência do cliente.
ALTER TABLE public.own_service_orders
  ADD COLUMN IF NOT EXISTS checkout_url TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS refund_provider_id TEXT,
  ADD COLUMN IF NOT EXISTS refund_status TEXT,
  ADD COLUMN IF NOT EXISTS refund_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS promised_delivery_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS own_service_orders_user_idempotency_idx
  ON public.own_service_orders (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- B-14: renovação recusada fica registrada (dunning), não some.
ALTER TABLE public.own_service_subscriptions
  ADD COLUMN IF NOT EXISTS last_payment_status TEXT,
  ADD COLUMN IF NOT EXISTS last_payment_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_billing_at TIMESTAMPTZ;

-- B-10/B-15: avaliação por ciclo mensal (recorrente avalia cada mês).
ALTER TABLE public.own_service_cycles
  ADD COLUMN IF NOT EXISTS rating INT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  ADD COLUMN IF NOT EXISTS rating_comment TEXT,
  ADD COLUMN IF NOT EXISTS rated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS promised_delivery_at TIMESTAMPTZ;

-- B-07: origem do add-on. 'own_service' = cobrado pela assinatura do
-- serviço próprio (nunca somar de novo na mensalidade do plano);
-- 'contract' = cobrado na mensalidade do contrato; 'standalone' = avulso.
ALTER TABLE public.client_addons
  ADD COLUMN IF NOT EXISTS billing_source TEXT NOT NULL DEFAULT 'contract';
-- Add-ons já criados por pedido de serviço próprio não entram no contrato.
UPDATE public.client_addons ca
  SET billing_source = 'own_service', contract_id = NULL
  WHERE ca.billing_source = 'contract'
    AND ca.order_id IN (
      SELECT commercial_order_id FROM public.own_service_orders
      WHERE commercial_order_id IS NOT NULL
    );
-- Recalcula contratos que somavam o bot duas vezes (base do plano +
-- add-ons mensais ativos ligados ao contrato, sem os de serviço próprio).
UPDATE public.commercial_plan_contracts c
  SET monthly_amount_cents = c.plan_period_amount_cents + COALESCE((
        SELECT SUM(ca.amount_cents) FROM public.client_addons ca
        WHERE ca.contract_id = c.id AND ca.status = 'active'
          AND ca.billing_cycle = 'monthly' AND ca.billing_source <> 'own_service'
      ), 0) * (CASE WHEN c.billing_cycle = 'annual' THEN 12 ELSE 1 END),
      updated_at = NOW()
  WHERE c.plan_period_amount_cents IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.client_addons ca
      WHERE ca.billing_source = 'own_service' AND ca.user_id = c.user_id
    );
