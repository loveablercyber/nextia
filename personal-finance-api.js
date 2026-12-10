import { seedPersonalFinanceForUser } from './personal-finance-seed.js';

export function isPersonalFinanceApiPath(pathname) {
  return pathname === '/api/personal-finance' || pathname.startsWith('/api/personal-finance/');
}

let schemaReady;

export function resetPersonalFinanceSchemaCache() {
  schemaReady = undefined;
}

export async function ensurePersonalFinanceSchema(client) {
  if (schemaReady) return schemaReady;
  schemaReady = (async () => {
    try {
      await client.query(`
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
          paid BOOLEAN NOT NULL DEFAULT FALSE,
          paid_on DATE,
          recurrence_id UUID,
          installment_id UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS pf_transactions_user_date_idx ON public.personal_finance_transactions(user_id, occurred_on DESC);
        CREATE INDEX IF NOT EXISTS pf_transactions_category_idx ON public.personal_finance_transactions(category_id) WHERE category_id IS NOT NULL;
        ALTER TABLE public.personal_finance_transactions ADD COLUMN IF NOT EXISTS paid BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE public.personal_finance_transactions ADD COLUMN IF NOT EXISTS paid_on DATE;
        CREATE TABLE IF NOT EXISTS public.personal_finance_budgets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          category_id UUID NOT NULL REFERENCES public.personal_finance_categories(id) ON DELETE CASCADE,
          monthly_limit NUMERIC(12, 2) NOT NULL CHECK (monthly_limit >= 0),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS pf_budgets_user_category_idx ON public.personal_finance_budgets(user_id, category_id);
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
        CREATE INDEX IF NOT EXISTS pf_recurrences_user_active_idx ON public.personal_finance_recurrences(user_id, active, next_run_on);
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
          paid BOOLEAN NOT NULL DEFAULT FALSE,
          paid_on DATE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS pf_installments_user_idx ON public.personal_finance_installments(user_id, remaining_installments DESC);
        ALTER TABLE public.personal_finance_installments ADD COLUMN IF NOT EXISTS paid BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE public.personal_finance_installments ADD COLUMN IF NOT EXISTS paid_on DATE;
      `);
    } catch (error) {
      schemaReady = undefined;
      throw error;
    }
  })();
  return schemaReady;
}

const validUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(v || ''));
const validMonth = (v) => /^\d{4}-\d{2}$/.test(String(v || ''));
const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const cleanText = (v, max = 120) => String(v ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);

function currentMonthStr() {
  return new Date().toISOString().slice(0, 7);
}

function addFrequency(dateStr, frequency) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (frequency === 'daily') dt.setUTCDate(dt.getUTCDate() + 1);
  else if (frequency === 'weekly') dt.setUTCDate(dt.getUTCDate() + 7);
  else if (frequency === 'monthly') dt.setUTCMonth(dt.getUTCMonth() + 1);
  else if (frequency === 'yearly') dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  return dt.toISOString().slice(0, 10);
}

function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const start = `${month}-01`;
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { start, next };
}

function addMonths(month, offset) {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + offset, 1));
  return dt.toISOString().slice(0, 7);
}

async function runDueRecurrences(client, userId) {
  const today = new Date().toISOString().slice(0, 10);
  const due = (
    await client.query(
      `SELECT * FROM public.personal_finance_recurrences
       WHERE user_id=$1 AND active=TRUE AND next_run_on <= $2::date
       ORDER BY next_run_on ASC`,
      [userId, today],
    )
  ).rows;

  let generated = 0;
  for (const rec of due) {
    let cursor = String(rec.next_run_on).slice(0, 10);
    let lastRun = rec.last_run_on ? String(rec.last_run_on).slice(0, 10) : null;
    let guard = 0;
    while (cursor <= today && guard < 60) {
      await client.query(
        `INSERT INTO public.personal_finance_transactions(user_id, category_id, type, description, amount, occurred_on, source, recurrence_id)
         VALUES($1, $2, $3, $4, $5, $6, 'recurrence', $7)`,
        [userId, rec.category_id, rec.type, rec.description, rec.amount, cursor, rec.id],
      );
      lastRun = cursor;
      cursor = addFrequency(cursor, rec.frequency);
      generated += 1;
      guard += 1;
    }
    await client.query(
      'UPDATE public.personal_finance_recurrences SET next_run_on=$3, last_run_on=$4, updated_at=NOW() WHERE id=$1 AND user_id=$2',
      [rec.id, userId, cursor, lastRun],
    );
  }
  return { generated };
}

export async function handlePersonalFinanceApi(req, res, url, { dbClient, getSessionProfile, json, readJson }) {
  const client = dbClient();
  await client.connect();
  try {
    await ensurePersonalFinanceSchema(client);
    const profile = await getSessionProfile(req, client);
    if (!profile) return json(res, 401, { error: 'Autenticação necessária.' });

    await seedPersonalFinanceForUser(client, profile.id);

    // Summary / Dashboard
    if (url.pathname === '/api/personal-finance/summary' && req.method === 'GET') {
      const month = validMonth(url.searchParams.get('month')) ? url.searchParams.get('month') : currentMonthStr();
      const { start, next } = monthRange(month);

      const totalsRow = (
        await client.query(
          `SELECT
             COALESCE(SUM(amount) FILTER (WHERE type='income'), 0)::numeric(12,2) AS total_income,
             COALESCE(SUM(amount) FILTER (WHERE type='expense'), 0)::numeric(12,2) AS total_expense,
             COUNT(*) FILTER (WHERE type='income')::int AS income_count,
             COUNT(*) FILTER (WHERE type='expense')::int AS expense_count
           FROM public.personal_finance_transactions
           WHERE user_id=$1 AND occurred_on >= $2::date AND occurred_on < $3::date`,
          [profile.id, start, next],
        )
      ).rows[0];

      const byCategory = (
        await client.query(
          `SELECT c.id, COALESCE(c.name, 'Sem categoria') AS name, COALESCE(c.color, '#64748b') AS color,
                  t.type, COALESCE(SUM(t.amount), 0)::numeric(12,2) AS total, COUNT(*)::int AS count
           FROM public.personal_finance_transactions t
           LEFT JOIN public.personal_finance_categories c ON c.id=t.category_id
           WHERE t.user_id=$1 AND t.paid=FALSE AND t.occurred_on >= $2::date AND t.occurred_on < $3::date
           GROUP BY c.id, c.name, c.color, t.type
           ORDER BY total DESC`,
          [profile.id, start, next],
        )
      ).rows;

      const dailySeries = (
        await client.query(
          `SELECT to_char(occurred_on, 'YYYY-MM-DD') AS day,
                  COALESCE(SUM(amount) FILTER (WHERE type='income'), 0)::numeric(12,2) AS income,
                  COALESCE(SUM(amount) FILTER (WHERE type='expense'), 0)::numeric(12,2) AS expense
           FROM public.personal_finance_transactions
           WHERE user_id=$1 AND paid=FALSE AND occurred_on >= $2::date AND occurred_on < $3::date
           GROUP BY occurred_on
           ORDER BY occurred_on ASC`,
          [profile.id, start, next],
        )
      ).rows;

      const installments = (
        await client.query(
          `SELECT * FROM public.personal_finance_installments WHERE user_id=$1 ORDER BY installment_amount DESC`,
          [profile.id],
        )
      ).rows;

      const openInstallments = installments.filter((item) => !item.paid && Number(item.remaining_installments) > 0);
      const monthIndex = (value) => { const [year, monthNumber] = String(value || '2026-12').split('-').map(Number); return year * 12 + monthNumber; };
      const monthlyInstallmentsTotal = openInstallments.filter((item) => monthIndex(month) >= monthIndex(item.reference_month) && monthIndex(month) < monthIndex(item.reference_month) + Number(item.remaining_installments)).reduce((sum, item) => sum + Number(item.installment_amount || 0), 0);
      const remainingInstallmentsTotal = openInstallments.reduce((sum, item) => sum + Number(item.remaining_amount || 0), 0);
      const totalPayable = Number(totalsRow.total_expense) + remainingInstallmentsTotal - Number(totalsRow.total_income);

      const futureProjection = [];
      for (let offset = 1; offset <= 4; offset += 1) {
        const targetMonth = addMonths(month, offset);
        const total = installments
          .filter((item) => !item.paid && monthIndex(targetMonth) >= monthIndex(item.reference_month) && monthIndex(targetMonth) < monthIndex(item.reference_month) + Number(item.remaining_installments))
          .reduce((sum, item) => sum + Number(item.installment_amount || 0), 0);
        if (total > 0) futureProjection.push({ month: targetMonth, total: Number(total.toFixed(2)) });
      }

      return json(res, 200, {
        month,
        summary: {
          totalIncome: Number(totalsRow.total_income),
          totalExpense: Number(totalsRow.total_expense),
          netBalance: Math.round((Number(totalsRow.total_income) - Number(totalsRow.total_expense) - Number(monthlyInstallmentsTotal)) * 100) / 100,
          totalPayable: Math.round(totalPayable * 100) / 100,
          incomeCount: totalsRow.income_count,
          expenseCount: totalsRow.expense_count,
          monthlyInstallmentsTotal: Number(monthlyInstallmentsTotal.toFixed(2)),
          remainingInstallmentsTotal: Number(remainingInstallmentsTotal.toFixed(2)),
          totalPurchasesAmount: Number(installments.reduce((sum, item) => sum + Number(item.total_amount || 0), 0).toFixed(2)),
        },
        byCategory,
        dailySeries,
        futureProjection,
      });
    }

    // Transactions
    if (url.pathname === '/api/personal-finance/transactions' && req.method === 'GET') {
      const month = url.searchParams.get('month');
      const type = url.searchParams.get('type');
      const categoryId = url.searchParams.get('categoryId');
      const q = cleanText(url.searchParams.get('q') || '', 120);
      const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '50', 10) || 50, 1), 500);

      const conditions = ['t.user_id=$1'];
      const params = [profile.id];

      if (month && validMonth(month)) {
        const { start, next } = monthRange(month);
        params.push(start, next);
        conditions.push(`t.occurred_on >= $${params.length - 1}::date AND t.occurred_on < $${params.length}::date`);
      }
      if (type === 'income' || type === 'expense') {
        params.push(type);
        conditions.push(`t.type=$${params.length}`);
      }
      if (categoryId && validUuid(categoryId)) {
        params.push(categoryId);
        conditions.push(`t.category_id=$${params.length}`);
      }
      if (q) {
        params.push(`%${q}%`);
        conditions.push(`(t.description ILIKE $${params.length} OR t.notes ILIKE $${params.length})`);
      }

      const rows = (
        await client.query(
          `SELECT t.*, to_char(t.occurred_on, 'YYYY-MM-DD') AS occurred_on_iso,
                  c.name AS category_name, c.color AS category_color
           FROM public.personal_finance_transactions t
           LEFT JOIN public.personal_finance_categories c ON c.id=t.category_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY t.occurred_on DESC, t.created_at DESC
           LIMIT ${limit}`,
          params,
        )
      ).rows;
      return json(res, 200, { transactions: rows });
    }

    if (url.pathname === '/api/personal-finance/transactions' && req.method === 'POST') {
      const body = await readJson(req);
      const type = body.type === 'income' ? 'income' : body.type === 'expense' ? 'expense' : null;
      const description = cleanText(body.description, 160);
      const amount = Number(body.amount);
      const occurredOn = validDate(body.occurredOn) ? body.occurredOn : new Date().toISOString().slice(0, 10);
      const categoryId = validUuid(body.categoryId) ? body.categoryId : null;
      const notes = cleanText(body.notes, 500);

      if (!type) return json(res, 400, { error: 'Tipo inválido (use income ou expense).' });
      if (!description) return json(res, 400, { error: 'A descrição é obrigatória.' });
      if (!Number.isFinite(amount) || amount <= 0) return json(res, 400, { error: 'Valor deve ser maior que zero.' });

      const result = await client.query(
        `INSERT INTO public.personal_finance_transactions(user_id, category_id, type, description, amount, occurred_on, source, notes)
         VALUES($1, $2, $3, $4, $5, $6, 'manual', $7)
         RETURNING *, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on_iso`,
        [profile.id, categoryId, type, description, amount, occurredOn, notes],
      );
      return json(res, 201, { transaction: result.rows[0] });
    }

    const txMatch = url.pathname.match(/^\/api\/personal-finance\/transactions\/([0-9a-f-]{36})$/i);
    if (txMatch && validUuid(txMatch[1])) {
      const txId = txMatch[1];
      if (req.method === 'PATCH') {
        const body = await readJson(req);
        const existing = (
          await client.query('SELECT * FROM public.personal_finance_transactions WHERE id=$1 AND user_id=$2', [txId, profile.id])
        ).rows[0];
        if (!existing) return json(res, 404, { error: 'Movimento não encontrado.' });

        if (typeof body.paid === 'boolean') {
          const payment = await client.query(
            `UPDATE public.personal_finance_transactions
             SET paid=$3, paid_on=CASE WHEN $3 THEN COALESCE($4::date, CURRENT_DATE) ELSE NULL END, updated_at=NOW()
             WHERE id=$1 AND user_id=$2
             RETURNING *, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on_iso, to_char(paid_on, 'YYYY-MM-DD') AS paid_on_iso`,
            [txId, profile.id, body.paid, validDate(body.paidOn) ? body.paidOn : null],
          );
          return json(res, 200, { transaction: payment.rows[0] });
        }

        const type = body.type === 'income' || body.type === 'expense' ? body.type : existing.type;
        const description = body.description !== undefined ? cleanText(body.description, 160) : existing.description;
        const amount = body.amount !== undefined ? Number(body.amount) : Number(existing.amount);
        const occurredOn = body.occurredOn !== undefined && validDate(body.occurredOn) ? body.occurredOn : existing.occurred_on;
        const categoryId = body.categoryId === null ? null : validUuid(body.categoryId) ? body.categoryId : existing.category_id;
        const notes = body.notes !== undefined ? cleanText(body.notes, 500) : existing.notes;

        if (!description || !Number.isFinite(amount) || amount <= 0) {
          return json(res, 400, { error: 'Descrição e valor válido são obrigatórios.' });
        }

        const updated = await client.query(
          `UPDATE public.personal_finance_transactions
           SET type=$3, description=$4, amount=$5, occurred_on=$6, category_id=$7, notes=$8, updated_at=NOW()
           WHERE id=$1 AND user_id=$2
           RETURNING *, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on_iso`,
          [txId, profile.id, type, description, amount, occurredOn, categoryId, notes],
        );
        return json(res, 200, { transaction: updated.rows[0] });
      }
      if (req.method === 'DELETE') {
        const deleted = await client.query(`UPDATE public.personal_finance_transactions SET paid=TRUE, paid_on=CURRENT_DATE, updated_at=NOW() WHERE id=$1 AND user_id=$2`, [txId, profile.id]);
        if (!deleted.rowCount) return json(res, 404, { error: 'Movimento não encontrado.' });
        return json(res, 200, { paid: true });
      }
    }

    // Categories
    if (url.pathname === '/api/personal-finance/categories' && req.method === 'GET') {
      const rows = (
        await client.query('SELECT * FROM public.personal_finance_categories WHERE user_id=$1 ORDER BY type ASC, name ASC', [profile.id])
      ).rows;
      return json(res, 200, { categories: rows });
    }

    if (url.pathname === '/api/personal-finance/categories' && req.method === 'POST') {
      const body = await readJson(req);
      const name = cleanText(body.name, 60);
      const type = body.type === 'income' ? 'income' : 'expense';
      const color = /^#[0-9a-f]{6}$/i.test(String(body.color || '')) ? body.color : '#6366f1';
      if (!name) return json(res, 400, { error: 'Nome da categoria é obrigatório.' });
      try {
        const resInsert = await client.query(
          'INSERT INTO public.personal_finance_categories(user_id, name, type, color) VALUES($1, $2, $3, $4) RETURNING *',
          [profile.id, name, type, color],
        );
        return json(res, 201, { category: resInsert.rows[0] });
      } catch (err) {
        if (err && err.code === '23505') return json(res, 409, { error: 'Já existe uma categoria com esse nome.' });
        throw err;
      }
    }

    const catMatch = url.pathname.match(/^\/api\/personal-finance\/categories\/([0-9a-f-]{36})$/i);
    if (catMatch && validUuid(catMatch[1]) && req.method === 'DELETE') {
      const del = await client.query('DELETE FROM public.personal_finance_categories WHERE id=$1 AND user_id=$2', [catMatch[1], profile.id]);
      if (!del.rowCount) return json(res, 404, { error: 'Categoria não encontrada.' });
      return json(res, 200, { deleted: true });
    }

    // Budgets
    if (url.pathname === '/api/personal-finance/budgets' && req.method === 'GET') {
      const month = validMonth(url.searchParams.get('month')) ? url.searchParams.get('month') : currentMonthStr();
      const { start, next } = monthRange(month);
      const rows = (
        await client.query(
          `SELECT b.id, b.category_id, b.monthly_limit, c.name AS category_name, c.color AS category_color,
                  COALESCE(SUM(t.amount), 0)::numeric(12,2) AS spent
           FROM public.personal_finance_budgets b
           JOIN public.personal_finance_categories c ON c.id=b.category_id
           LEFT JOIN public.personal_finance_transactions t
             ON t.category_id=b.category_id AND t.user_id=b.user_id AND t.type='expense'
             AND t.occurred_on >= $2::date AND t.occurred_on < $3::date
           WHERE b.user_id=$1
           GROUP BY b.id, b.category_id, b.monthly_limit, c.name, c.color
           ORDER BY c.name ASC`,
          [profile.id, start, next],
        )
      ).rows;
      return json(res, 200, { month, budgets: rows });
    }

    if (url.pathname === '/api/personal-finance/budgets' && req.method === 'POST') {
      const body = await readJson(req);
      if (!validUuid(body.categoryId)) return json(res, 400, { error: 'Categoria inválida.' });
      const monthlyLimit = Number(body.monthlyLimit);
      if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) return json(res, 400, { error: 'Limite mensal inválido.' });
      const resUpsert = await client.query(
        `INSERT INTO public.personal_finance_budgets(user_id, category_id, monthly_limit)
         VALUES($1, $2, $3)
         ON CONFLICT (user_id, category_id)
         DO UPDATE SET monthly_limit=EXCLUDED.monthly_limit, updated_at=NOW()
         RETURNING *`,
        [profile.id, body.categoryId, monthlyLimit],
      );
      return json(res, 201, { budget: resUpsert.rows[0] });
    }

    const budgetMatch = url.pathname.match(/^\/api\/personal-finance\/budgets\/([0-9a-f-]{36})$/i);
    if (budgetMatch && validUuid(budgetMatch[1]) && req.method === 'DELETE') {
      const del = await client.query('DELETE FROM public.personal_finance_budgets WHERE id=$1 AND user_id=$2', [budgetMatch[1], profile.id]);
      if (!del.rowCount) return json(res, 404, { error: 'Orçamento não encontrado.' });
      return json(res, 200, { deleted: true });
    }

    // Recurrences (Ações automáticas)
    if (url.pathname === '/api/personal-finance/recurrences' && req.method === 'GET') {
      const rows = (
        await client.query(
          `SELECT r.*, to_char(r.next_run_on, 'YYYY-MM-DD') AS next_run_on_iso,
                  to_char(r.last_run_on, 'YYYY-MM-DD') AS last_run_on_iso,
                  c.name AS category_name, c.color AS category_color
           FROM public.personal_finance_recurrences r
           LEFT JOIN public.personal_finance_categories c ON c.id=r.category_id
           WHERE r.user_id=$1
           ORDER BY r.active DESC, r.next_run_on ASC`,
          [profile.id],
        )
      ).rows;
      return json(res, 200, { recurrences: rows });
    }

    if (url.pathname === '/api/personal-finance/recurrences' && req.method === 'POST') {
      const body = await readJson(req);
      const type = body.type === 'income' ? 'income' : 'expense';
      const description = cleanText(body.description, 160);
      const amount = Number(body.amount);
      const frequency = ['daily', 'weekly', 'monthly', 'yearly'].includes(body.frequency) ? body.frequency : 'monthly';
      const nextRunOn = validDate(body.nextRunOn) ? body.nextRunOn : new Date().toISOString().slice(0, 10);
      const categoryId = validUuid(body.categoryId) ? body.categoryId : null;
      if (!description || !Number.isFinite(amount) || amount <= 0) {
        return json(res, 400, { error: 'Descrição e valor válido são obrigatórios.' });
      }
      const inserted = await client.query(
        `INSERT INTO public.personal_finance_recurrences(user_id, category_id, type, description, amount, frequency, next_run_on)
         VALUES($1, $2, $3, $4, $5, $6, $7)
         RETURNING *, to_char(next_run_on, 'YYYY-MM-DD') AS next_run_on_iso`,
        [profile.id, categoryId, type, description, amount, frequency, nextRunOn],
      );
      return json(res, 201, { recurrence: inserted.rows[0] });
    }

    if (url.pathname === '/api/personal-finance/recurrences/run' && req.method === 'POST') {
      const result = await runDueRecurrences(client, profile.id);
      return json(res, 200, result);
    }

    const recMatch = url.pathname.match(/^\/api\/personal-finance\/recurrences\/([0-9a-f-]{36})$/i);
    if (recMatch && validUuid(recMatch[1])) {
      if (req.method === 'PATCH') {
        const body = await readJson(req);
        const active = typeof body.active === 'boolean' ? body.active : true;
        const updated = await client.query(
          'UPDATE public.personal_finance_recurrences SET active=$3, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *',
          [recMatch[1], profile.id, active],
        );
        if (!updated.rows[0]) return json(res, 404, { error: 'Regra automática não encontrada.' });
        return json(res, 200, { recurrence: updated.rows[0] });
      }
      if (req.method === 'DELETE') {
        const del = await client.query('DELETE FROM public.personal_finance_recurrences WHERE id=$1 AND user_id=$2', [recMatch[1], profile.id]);
        if (!del.rowCount) return json(res, 404, { error: 'Regra automática não encontrada.' });
        return json(res, 200, { deleted: true });
      }
    }

    // Installments
    if (url.pathname === '/api/personal-finance/installments' && req.method === 'POST') {
      const body = await readJson(req);
      const description = cleanText(body.description, 160);
      const totalAmount = Number(body.totalAmount);
      const totalInstallments = Math.floor(Number(body.totalInstallments));
      const purchaseDate = validDate(body.purchaseDate) ? body.purchaseDate : new Date().toISOString().slice(0, 10);
      const referenceMonth = validMonth(body.referenceMonth) ? body.referenceMonth : addMonths(purchaseDate.slice(0, 7), 1);
      const categoryId = validUuid(body.categoryId) ? body.categoryId : null;
      if (!description || !Number.isFinite(totalAmount) || totalAmount <= 0 || !Number.isInteger(totalInstallments) || totalInstallments < 1 || totalInstallments > 120) {
        return json(res, 400, { error: 'Descrição, valor e número de parcelas válidos são obrigatórios.' });
      }
      const installmentAmount = Math.round((totalAmount / totalInstallments) * 100) / 100;
      const remainderCents = Math.round((totalAmount - installmentAmount * totalInstallments) * 100);
      const remainingAmount = Number((totalAmount - installmentAmount * totalInstallments).toFixed(2));
      const result = await client.query(
        `INSERT INTO public.personal_finance_installments(user_id, category_id, purchase_date, description, current_installment, total_installments, installment_amount, remaining_installments, remaining_amount, total_amount, reference_month)
         VALUES($1, $2, $3, $4, 1, $5, $6, $5, $7, $8, $9)
         RETURNING *, to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date_iso`,
        [profile.id, categoryId, purchaseDate, description, totalInstallments, Number((installmentAmount + remainderCents / 100).toFixed(2)), remainingAmount, totalAmount, referenceMonth],
      );
      return json(res, 201, { installment: result.rows[0] });
    }

    const installmentMatch = url.pathname.match(/^\/api\/personal-finance\/installments\/([0-9a-f-]{36})$/i);
    if (installmentMatch && validUuid(installmentMatch[1]) && req.method === 'PATCH') {
      const body = await readJson(req);
      if (typeof body.paid !== 'boolean') return json(res, 400, { error: 'Informe se o parcelamento foi pago.' });
      const result = await client.query(
        `UPDATE public.personal_finance_installments SET paid=$3, paid_on=CASE WHEN $3 THEN COALESCE($4::date, CURRENT_DATE) ELSE NULL END, updated_at=NOW()
         WHERE id=$1 AND user_id=$2 RETURNING *, to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date_iso`,
        [installmentMatch[1], profile.id, body.paid, validDate(body.paidOn) ? body.paidOn : null],
      );
      if (!result.rows[0]) return json(res, 404, { error: 'Parcelamento não encontrado.' });
      return json(res, 200, { installment: result.rows[0] });
    }

    if (url.pathname === '/api/personal-finance/installments' && req.method === 'GET') {
      const rows = (
        await client.query(
          `SELECT i.*, to_char(i.purchase_date, 'YYYY-MM-DD') AS purchase_date_iso
           FROM public.personal_finance_installments i
           WHERE i.user_id=$1
           ORDER BY i.remaining_installments DESC, i.installment_amount DESC`,
          [profile.id],
        )
      ).rows;
      return json(res, 200, { installments: rows });
    }

    return json(res, 404, { error: 'Rota financeira não encontrada.' });
  } finally {
    await client.end();
  }
}

