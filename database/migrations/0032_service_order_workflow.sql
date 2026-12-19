-- 0032: fluxo completo de ordem de serviço (OS) + apontamento de tempo.
-- Idempotente: pode ser reaplicada sem efeito colateral.

-- service_orders: marcos do fluxo, materiais em texto livre e total derivado.
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ;
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS materials TEXT NOT NULL DEFAULT '';
ALTER TABLE public.service_orders ADD COLUMN IF NOT EXISTS total_minutes INTEGER;

UPDATE public.service_orders SET opened_at = created_at WHERE opened_at IS NULL;
ALTER TABLE public.service_orders ALTER COLUMN opened_at SET DEFAULT NOW();

-- Novos status do fluxo: IN_PROGRESS (em execução) e PAUSED (pausada).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'service_orders_status_check'
      AND conrelid = 'public.service_orders'::regclass
  ) THEN
    ALTER TABLE public.service_orders DROP CONSTRAINT service_orders_status_check;
  END IF;
END $$;

ALTER TABLE public.service_orders
  ADD CONSTRAINT service_orders_status_check
  CHECK (status IN ('DRAFT','AWAITING_APPROVAL','APPROVED','IN_PROGRESS','PAUSED','COMPLETED','CANCELLED'));

-- ticket_time_entries: vínculo com a OS e origem do apontamento.
ALTER TABLE public.ticket_time_entries
  ADD COLUMN IF NOT EXISTS service_order_id UUID REFERENCES public.service_orders(id) ON DELETE SET NULL;
ALTER TABLE public.ticket_time_entries
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'TIMER' CHECK (source IN ('TIMER','MANUAL'));

UPDATE public.ticket_time_entries te
SET service_order_id = o.id
FROM public.service_orders o
WHERE o.ticket_id = te.ticket_id AND te.service_order_id IS NULL;

CREATE INDEX IF NOT EXISTS ticket_time_entries_order_idx
  ON public.ticket_time_entries(service_order_id, started_at)
  WHERE service_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ticket_time_entries_tech_open_idx
  ON public.ticket_time_entries(technician_id)
  WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS service_orders_tech_status_idx
  ON public.service_orders(technician_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS service_orders_customer_idx
  ON public.service_orders(customer_id, created_at DESC);
