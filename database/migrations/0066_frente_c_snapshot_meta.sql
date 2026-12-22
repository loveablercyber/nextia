-- Frente C (correção): metadados de snapshot para restore refletir no
-- público (motivo/modelo/segmento da versão guardada).
ALTER TABLE public.site_content_snapshots
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS template_slug TEXT,
  ADD COLUMN IF NOT EXISTS segment_slug TEXT;
