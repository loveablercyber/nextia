-- 0057: correção da mistura de modelos/segmentos antigos + efeito real dos add-ons.
-- 1) Módulos do site elegíveis para os 12 segmentos da loja (antes só os
--    slugs legados do funil: barbearia não recebia o módulo de agenda).
-- 2) site_addons.configuration: registro do efeito aplicado (módulos
--    ligados / solicitação para a equipe) exibido no painel do cliente.
-- Idempotente: pode rodar quantas vezes for preciso.

ALTER TABLE public.site_addons
  ADD COLUMN IF NOT EXISTS configuration JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3) O contrato precisa aceitar o plano 'salao' (0055 criou o plano em
--    commercial_plans, mas o CHECK antigo só listava start/pro/business —
--    a ativação do salão pelo checkout falhava com 23514).
ALTER TABLE public.commercial_plan_contracts
  DROP CONSTRAINT IF EXISTS commercial_plan_contracts_plan_id_check;
ALTER TABLE public.commercial_plan_contracts
  ADD CONSTRAINT commercial_plan_contracts_plan_id_check
  CHECK (plan_id IN ('start', 'pro', 'business', 'salao'));

UPDATE public.module_definitions
SET eligible_segments = ARRAY['saloes','barbearia','clinica-estetica','unhas-design','clinicas-saude','pet-shops','academias','restaurantes','contabilidade','advocacia','clinicas','hoteis','saloes-de-beleza','prestadores-de-servicos'],
    updated_at = NOW()
WHERE code = 'booking';

UPDATE public.module_definitions
SET eligible_segments = ARRAY['saloes','barbearia','clinica-estetica','unhas-design','floricultura','restaurantes','lojas-varejo','pet-shops','academias','restaurantes','hoteis','saloes-de-beleza','lojas'],
    updated_at = NOW()
WHERE code = 'catalog';

UPDATE public.module_definitions
SET eligible_segments = ARRAY['floricultura','restaurantes','lojas-varejo','pet-shops','restaurantes','lojas'],
    updated_at = NOW()
WHERE code = 'orders';

UPDATE public.module_definitions
SET eligible_segments = ARRAY['saloes','barbearia','clinica-estetica','unhas-design','clinicas-saude','advocacia','contabilidade','academias','pet-shops','advocacia','clinicas','saloes-de-beleza','prestadores-de-servicos'],
    updated_at = NOW()
WHERE code = 'team';
