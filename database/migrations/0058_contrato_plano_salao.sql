-- 0058: o contrato precisa aceitar o plano 'salao' (0055 criou o plano em
-- commercial_plans, mas o CHECK antigo só listava start/pro/business — a
-- ativação do salão pelo checkout falhava com 23514). Separada da 0057
-- porque a 0057 já estava aplicada no staging sem este bloco (checksum).
-- Idempotente: pode rodar quantas vezes for preciso.

ALTER TABLE public.commercial_plan_contracts
  DROP CONSTRAINT IF EXISTS commercial_plan_contracts_plan_id_check;
ALTER TABLE public.commercial_plan_contracts
  ADD CONSTRAINT commercial_plan_contracts_plan_id_check
  CHECK (plan_id IN ('start', 'pro', 'business', 'salao'));
