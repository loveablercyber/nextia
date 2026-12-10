import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensurePersonalFinanceSchema, handlePersonalFinanceApi, isPersonalFinanceApiPath, resetPersonalFinanceSchemaCache } from './personal-finance-api.js';

function mockClient(rows = [], countRows = []) {
  return {
    connect: vi.fn(async () => {}),
    end: vi.fn(async () => {}),
    query: vi.fn(async (sql, params) => {
      if (sql.includes('CREATE TABLE')) return { rows: [] };
      if (sql.includes('COUNT(*)') && sql.includes('personal_finance_categories')) return { rows: [{ count: countRows[0]?.count || 0 }] };
      if (sql.includes('INSERT INTO public.personal_finance_categories')) {
        return { rows: [{ id: 'cat-new', name: params[1], type: params[2], color: params[3] }] };
      }
      if (sql.includes('INSERT INTO public.personal_finance_transactions')) {
        return { rows: [{ id: 'tx-new', user_id: params[0], category_id: params[1], type: params[2], description: params[3], amount: params[4], occurred_on_iso: params[5], source: params[6], notes: params[7] }] };
      }
      if (sql.includes('INSERT INTO public.personal_finance_budgets')) {
        return { rows: [{ id: 'bud-new', user_id: params[0], category_id: params[1], monthly_limit: params[2] }] };
      }
      if (sql.includes('INSERT INTO public.personal_finance_recurrences')) {
        return { rows: [{ id: 'rec-new', user_id: params[0], category_id: params[1], type: params[2], description: params[3], amount: params[4], frequency: params[5], next_run_on_iso: params[6] }] };
      }
      if (sql.includes('SELECT') && sql.includes('transaction')) return { rows };
      if (sql.includes('SELECT') && sql.includes('budget')) return { rows };
      if (sql.includes('SELECT') && sql.includes('recurrence')) return { rows };
      if (sql.includes('SELECT') && sql.includes('installment')) return { rows };
      if (sql.includes('SELECT') && sql.includes('category')) return { rows };
      if (sql.includes('SELECT') && (sql.includes('total_income') || sql.includes('income_count'))) return { rows };
      if (sql.includes('DELETE')) return { rowCount: 1 };
      return { rows };
    }),
  };
}

function dependencies(client, profile = null) {
  return {
    dbClient: () => client,
    getSessionProfile: vi.fn(async () => profile),
    json: vi.fn((_res, status, payload) => ({ status, ...payload })),
    readJson: vi.fn(async () => ({})),
  };
}

const request = (method = 'GET') => ({ method, headers: {} });
function mockResponse() {
  return {
    headers: {},
    writeHead: vi.fn(function (status, headers) { this.status = status; this.headers = headers; return this; }),
    end: vi.fn(function (body) { this.body = body; return this; }),
  };
}

describe('personal finance API', () => {
  beforeEach(() => {
    resetPersonalFinanceSchemaCache();
  });

  it('runs personal finance schema initialization only once for concurrent requests', async () => {
    let finishQuery;
    const client = { query: vi.fn(() => new Promise((resolve) => { finishQuery = resolve; })) };
    const first = ensurePersonalFinanceSchema(client);
    const second = ensurePersonalFinanceSchema(client);
    expect(client.query).toHaveBeenCalledOnce();
    finishQuery({ rows: [] });
    await Promise.all([first, second]);
    expect(client.query).toHaveBeenCalledOnce();
  });

  it('retries personal finance schema initialization after a failure', async () => {
    const client = { query: vi.fn().mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValueOnce({ rows: [] }) };
    await expect(ensurePersonalFinanceSchema(client)).rejects.toThrow('temporary failure');
    await expect(ensurePersonalFinanceSchema(client)).resolves.toBeUndefined();
    expect(client.query).toHaveBeenCalledTimes(2);
  });

  it('matches personal finance API routes', () => {
    expect(isPersonalFinanceApiPath('/api/personal-finance')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/personal-finance/summary')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/personal-finance/transactions')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/personal-finance/categories')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/personal-finance/budgets')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/personal-finance/recurrences')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/personal-finance/installments')).toBe(true);
    expect(isPersonalFinanceApiPath('/api/other')).toBe(false);
  });

  it('requires an authenticated profile and closes the client', async () => {
    const client = mockClient();
    const deps = dependencies(client);
    const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/summary'), deps);
    expect(result).toMatchObject({ status: 401 });
    expect(client.end).toHaveBeenCalledOnce();
  });

  describe('summary endpoint', () => {
    it('returns summary with totals for the given month', async () => {
      const client = mockClient([
        { total_income: 1000, total_expense: 500, income_count: 10, expense_count: 20 },
      ], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/summary?month=2026-12'), deps);
      expect(result.status).toBe(200);
      expect(result.month).toBe('2026-12');
      expect(result.summary.totalIncome).toBe(1000);
      expect(result.summary.totalExpense).toBe(500);
    });

    it('defaults to current month when not specified', async () => {
      const client = mockClient([{ total_income: 2000, total_expense: 800, income_count: 15, expense_count: 25 }], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/summary'), deps);
      expect(result.status).toBe(200);
      expect(result.month).toMatch(/\d{4}-\d{2}/);
    });
  });

  describe('transactions endpoint', () => {
    it('returns transactions for the authenticated user', async () => {
      const client = mockClient([
        { id: 'tx-1', description: 'Test transaction', amount: 100, occurred_on_iso: '2026-12-01', category_name: 'Test', category_color: '#6366f1' },
      ], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/transactions'), deps);
      expect(result.status).toBe(200);
      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0].description).toBe('Test transaction');
    });

    it('filters transactions by type', async () => {
      const rows = [
        { id: 'tx-1', description: 'Income', amount: 100, occurred_on_iso: '2026-12-01', category_name: 'Income', category_color: '#22c55e' },
        { id: 'tx-2', description: 'Expense', amount: 50, occurred_on_iso: '2026-12-02', category_name: 'Expense', category_color: '#ef4444' },
      ];
      const client = mockClient(rows, [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/transactions?type=income'), deps);
      expect(result.status).toBe(200);
      expect(result.transactions).toHaveLength(2);
    });

    it('creates a new transaction', async () => {
      const client = mockClient([], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      deps.readJson = vi.fn(async () => ({ type: 'expense', description: 'New transaction', amount: 100, occurredOn: '2026-12-01' }));
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/transactions'), deps);
      expect(result.status).toBe(201);
      expect(result.transaction.description).toBe('New transaction');
    });

    it('validates transaction creation parameters', async () => {
      const client = mockClient([], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      deps.readJson = vi.fn(async () => ({ type: 'invalid', description: '', amount: -10 }));
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/transactions'), deps);
      expect(result.status).toBe(400);
    });
  });

  describe('categories endpoint', () => {
    it('returns categories for the authenticated user', async () => {
      const client = mockClient([
        { id: 'cat-1', name: 'Food', type: 'expense', color: '#f97316' },
        { id: 'cat-2', name: 'Salary', type: 'income', color: '#22c55e' },
      ], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/categories'), deps);
      expect(result.status).toBe(200);
      expect(result.categories).toHaveLength(2);
    });

    it('creates a new category', async () => {
      const client = mockClient([], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      deps.readJson = vi.fn(async () => ({ name: 'Entertainment', type: 'expense', color: '#a855f7' }));
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/categories'), deps);
      expect(result.status).toBe(201);
      expect(result.category.name).toBe('Entertainment');
    });

    it('returns 409 for duplicate category name', async () => {
      const error = new Error('duplicate');
      error.code = '23505';
      const client = mockClient([], [{ count: 1 }]);
      client.query.mockImplementation(async (sql) => {
        if (sql.includes('INSERT INTO public.personal_finance_categories')) throw error;
        if (sql.includes('COUNT(*)') && sql.includes('personal_finance_categories')) return { rows: [{ count: 1 }] };
        return { rows: [] };
      });
      const deps = dependencies(client, { id: 'user-1' });
      deps.readJson = vi.fn(async () => ({ name: 'Test', type: 'expense', color: '#6366f1' }));
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/categories'), deps);
      expect(result.status).toBe(409);
    });
  });

  describe('budgets endpoint', () => {
    it('returns budgets for the authenticated user', async () => {
      const client = mockClient([
        { id: 'bud-1', category_id: 'cat-1', monthly_limit: 500, category_name: 'Food', category_color: '#f97316', spent: 250 },
      ], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/budgets'), deps);
      expect(result.status).toBe(200);
      expect(result.budgets).toHaveLength(1);
      expect(result.budgets[0].monthly_limit).toBe(500);
    });

    it('creates or updates a budget', async () => {
      const client = mockClient([], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      deps.readJson = vi.fn(async () => ({ categoryId: '00000000-0000-4000-8000-000000000000', monthlyLimit: 1000 }));
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/budgets'), deps);
      expect(result.status).toBe(201);
      expect(result.budget.monthly_limit).toBe(1000);
    });
  });

  describe('recurrences endpoint', () => {
    it('returns recurrences for the authenticated user', async () => {
      const client = mockClient([
        { id: 'rec-1', description: 'Monthly salary', amount: 1000, frequency: 'monthly', active: true, next_run_on_iso: '2026-12-01', last_run_on_iso: '2026-11-01', category_name: 'Salary', category_color: '#22c55e' },
      ], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/recurrences'), deps);
      expect(result.status).toBe(200);
      expect(result.recurrences).toHaveLength(1);
    });

    it('creates a new recurrence', async () => {
      const client = mockClient([], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      deps.readJson = vi.fn(async () => ({ description: 'Weekly coffee', amount: 20, frequency: 'weekly', nextRunOn: '2026-12-15' }));
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/recurrences'), deps);
      expect(result.status).toBe(201);
      expect(result.recurrence.description).toBe('Weekly coffee');
    });

    it('runs due recurrences', async () => {
      const client = mockClient([], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request('POST'), mockResponse(), new URL('https://example.test/api/personal-finance/recurrences/run'), deps);
      expect(result.status).toBe(200);
      expect(result).toHaveProperty('generated');
    });
  });

  describe('installments endpoint', () => {
    it('returns installments for the authenticated user', async () => {
      const client = mockClient([
        { id: 'inst-1', description: 'iPhone', installment_amount: 100, remaining_installments: 10, remaining_amount: 1000, total_amount: 1100, purchase_date_iso: '2026-11-01' },
      ], [{ count: 1 }]);
      const deps = dependencies(client, { id: 'user-1' });
      const result = await handlePersonalFinanceApi(request(), mockResponse(), new URL('https://example.test/api/personal-finance/installments'), deps);
      expect(result.status).toBe(200);
      expect(result.installments).toHaveLength(1);
    });
  });
});
