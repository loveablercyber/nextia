-- 0055 — Demonstração interna da loja: a campanha de aquisição passa a
-- aceitar os segmentos da loja (store_segments), para a demonstração criada
-- pelo fluxo interno (/loja/testar) registrar o segmento e o modelo
-- (site_templates) escolhidos na vitrine, sem passar por /crie-seu-site.
-- Idempotente: mescla os slugs sem duplicar e preserva o restante do JSON.

-- Plano de salão como plano real do catálogo (R$ 49/mês + R$ 197): as
-- tabelas de funil/contrato referenciam commercial_plans por FK, então a
-- oferta do nicho precisa existir como linha para a demonstração interna
-- precificar, criar a conta demo e ativar no checkout. Preços editáveis no
-- Admin (Catálogo Comercial); plan_features de 'salao' já existem (0037).
INSERT INTO public.commercial_plans (id, name, monthly_amount_cents, activation_amount_cents, sort_order)
VALUES ('salao', 'Site de Salão', 4900, 19700, 5)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF to_regclass('public.acquisition_campaigns') IS NOT NULL THEN
    UPDATE public.acquisition_campaigns c
    SET settings = jsonb_set(
      COALESCE(c.settings, '{}'::jsonb),
      '{allowedSegments}',
      m.merged,
      TRUE
    ),
    updated_at = NOW()
    FROM (
      SELECT ac.id,
        (
          SELECT jsonb_agg(DISTINCT slug)
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(ac.settings -> 'allowedSegments', '[]'::jsonb)) AS slug
            UNION ALL
            SELECT unnest(ARRAY['saloes','barbearia','clinica-estetica','unhas-design','floricultura','lojas-varejo','clinicas-saude','pet-shops','academias'])
          ) s
        ) AS merged
      FROM public.acquisition_campaigns ac
      WHERE ac.slug = 'site-inteligente'
    ) m
    WHERE c.id = m.id AND c.slug = 'site-inteligente';
  END IF;
END $$;
