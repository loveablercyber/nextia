-- Correção de fuso da agenda do técnico (19/12/2026).
--
-- Causa: o formulário enviava o valor naive do datetime-local (ex.:
-- "2026-12-19T17:00") e o servidor (UTC) interpretava como UTC, gravando o
-- instante 3h mais cedo que o horário de parede de America/Sao_Paulo.
-- A exibição no navegador (UTC-3) mostrava 14:00 para um compromisso de 17:00.
--
-- Correção de código: o frontend passa a enviar o instante ISO e o backend
-- interpreta valores naive como horário de America/Sao_Paulo
-- (parseDateTimeInput em server.js).
--
-- Correção de dados abaixo: reposiciona +3h os compromissos já gravados
-- deslocados. Idempotente via marcador em app_data_fixes; o runtime
-- (ensureCalendarTimezoneFix) aplica o mesmo ajuste uma única vez.

CREATE TABLE IF NOT EXISTS public.app_data_fixes (
  key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  inserted_key TEXT;
BEGIN
  INSERT INTO public.app_data_fixes (key)
  VALUES ('calendar_tz_naive_2026_12_19')
  ON CONFLICT (key) DO NOTHING
  RETURNING key INTO inserted_key;

  IF inserted_key IS NOT NULL THEN
    UPDATE public.technician_calendar_events
    SET starts_at = starts_at + INTERVAL '3 hours',
        ends_at = ends_at + INTERVAL '3 hours';
  END IF;
END $$;
