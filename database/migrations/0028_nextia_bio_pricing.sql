-- Catálogo autoritativo e exclusivo do Nextia Bio. Os IDs coincidem com os
-- planos de sites, mas os nomes e valores comerciais são independentes.
CREATE TABLE IF NOT EXISTS public.commercial_bio_plans (
  id TEXT PRIMARY KEY CHECK (id IN ('start', 'pro', 'business')),
  name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  activation_amount_cents INTEGER NOT NULL CHECK (activation_amount_cents > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.commercial_bio_plans
  (id, name, amount_cents, activation_amount_cents, active, sort_order)
VALUES
  ('start', 'Plano Start', 4900, 19700, TRUE, 10),
  ('pro', 'Plano Pro', 8200, 24700, TRUE, 20),
  ('business', 'Plano Premium', 13200, 29700, TRUE, 30)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  amount_cents = EXCLUDED.amount_cents,
  activation_amount_cents = EXCLUDED.activation_amount_cents,
  active = TRUE,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

UPDATE public.commercial_services
SET price_cents = 4900, price_label = 'planos a partir de', updated_at = NOW()
WHERE slug = 'nextia-bio';

WITH previous_prompt AS (
  UPDATE public.ai_prompt_versions
  SET active = FALSE
  WHERE prompt_key = 'visual_agent_chat' AND active = TRUE
  RETURNING prompt_key, purpose, system_template, input_schema, output_schema
)
INSERT INTO public.ai_prompt_versions
  (prompt_key, purpose, version, system_template, input_schema, output_schema, active)
SELECT
  previous_prompt.prompt_key,
  previous_prompt.purpose,
  (SELECT MAX(version) + 1 FROM public.ai_prompt_versions WHERE prompt_key = previous_prompt.prompt_key),
  previous_prompt.system_template || $bio$

PREÇOS DO NEXTIA BIO:
- Use exclusivamente commercialKnowledge.nextiaBio.plans para cotar o Nextia Bio. Preserve os nomes dos planos informados nessa lista e prefira a página /nextia-bio para sugerir uma ação, quando disponível em allowedActions.
- Apresente amount como o valor recorrente oficial disponível e activation separadamente como taxa única de ativação. Não reutilize preços dos planos genéricos de sites.
- Se o valor do ciclo solicitado estiver ausente, informe que precisa confirmá-lo com a equipe. Informe apenas as condições de cobrança disponíveis no contexto.
$bio$,
  previous_prompt.input_schema,
  previous_prompt.output_schema,
  TRUE
FROM previous_prompt;