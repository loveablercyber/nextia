CREATE TABLE IF NOT EXISTS public.personal_finance_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'expense' CHECK (type IN ('expense', 'income')),
  color TEXT NOT NULL DEFAULT '#6366f1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS pf_categories_user_name_type_idx
  ON public.personal_finance_categories(user_id, lower(name), type);

CREATE TABLE IF NOT EXISTS public.personal_finance_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.personal_finance_categories(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  occurred_on DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'recurrence', 'installment', 'seed')),
  notes TEXT NOT NULL DEFAULT '',
  recurrence_id UUID,
  installment_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pf_transactions_user_date_idx
  ON public.personal_finance_transactions(user_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS pf_transactions_category_idx
  ON public.personal_finance_transactions(category_id) WHERE category_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.personal_finance_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.personal_finance_categories(id) ON DELETE CASCADE,
  monthly_limit NUMERIC(12, 2) NOT NULL CHECK (monthly_limit >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS pf_budgets_user_category_idx
  ON public.personal_finance_budgets(user_id, category_id);

CREATE TABLE IF NOT EXISTS public.personal_finance_recurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.personal_finance_categories(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'yearly')),
  next_run_on DATE NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pf_recurrences_user_active_idx
  ON public.personal_finance_recurrences(user_id, active, next_run_on);

CREATE TABLE IF NOT EXISTS public.personal_finance_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.personal_finance_categories(id) ON DELETE SET NULL,
  purchase_date DATE NOT NULL,
  description TEXT NOT NULL,
  current_installment INTEGER NOT NULL CHECK (current_installment >= 1),
  total_installments INTEGER NOT NULL CHECK (total_installments >= 1),
  installment_amount NUMERIC(12, 2) NOT NULL CHECK (installment_amount >= 0),
  remaining_installments INTEGER NOT NULL CHECK (remaining_installments >= 0),
  remaining_amount NUMERIC(12, 2) NOT NULL CHECK (remaining_amount >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  reference_month TEXT NOT NULL DEFAULT '2026-12',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pf_installments_user_idx
  ON public.personal_finance_installments(user_id, remaining_installments DESC);
