CREATE TABLE IF NOT EXISTS public.note_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS note_categories_user_name_idx ON public.note_categories(user_id, lower(name));
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.note_categories(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS notes_category_idx ON public.notes(category_id) WHERE category_id IS NOT NULL;
