import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  CreditCard,
  LayoutDashboard,
  List,
  PiggyBank,
  Play,
  Plus,
  Repeat,
  Tag,
  Trash2,
} from 'lucide-react';

type TabKey = 'dashboard' | 'transactions' | 'budgets' | 'recurrences' | 'installments' | 'categories';

interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  color: string;
}

interface Transaction {
  id: string;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  type: 'expense' | 'income';
  description: string;
  amount: string | number;
  occurred_on_iso: string;
  source: string;
  notes: string;
  paid: boolean;
}

interface Budget {
  id: string;
  category_id: string;
  category_name: string;
  category_color: string;
  monthly_limit: string | number;
  spent: string | number;
}

interface Recurrence {
  id: string;
  category_id: string | null;
  category_name: string | null;
  type: 'expense' | 'income';
  description: string;
  amount: string | number;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  next_run_on_iso: string;
  active: boolean;
}

interface Installment {
  id: string;
  purchase_date_iso: string;
  description: string;
  current_installment: number;
  total_installments: number;
  installment_amount: string | number;
  remaining_installments: number;
  remaining_amount: string | number;
  total_amount: string | number;
  paid: boolean;
}

interface SummaryData {
  month: string;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
    incomeCount: number;
    expenseCount: number;
    monthlyInstallmentsTotal: number;
    remainingInstallmentsTotal: number;
    totalPayable: number;
    totalPurchasesAmount: number;
  };
  byCategory: Array<{ id: string | null; name: string; color: string; type: string; total: string | number; count: number }>;
  futureProjection: Array<{ month: string; total: number }>;
}

const brl = (value: number | string) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const FREQ_LABEL: Record<string, string> = {
  daily: 'Diária',
  weekly: 'Semanal',
  monthly: 'Mensal',
  yearly: 'Anual',
};

export default function AdminPersonalFinancePage() {
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [recurrences, setRecurrences] = useState<Recurrence[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);

  // Filters
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'expense' | 'income'>('all');

  // Quick-add modal
  const [modalType, setModalType] = useState<'expense' | 'income' | null>(null);
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txCatId, setTxCatId] = useState('');

  // Budget form
  const [budgetCatId, setBudgetCatId] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('');

  // Recurrence form
  const [recType, setRecType] = useState<'expense' | 'income'>('expense');
  const [recDesc, setRecDesc] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recFreq, setRecFreq] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [recNextRun, setRecNextRun] = useState(() => new Date().toISOString().slice(0, 10));
  const [recCatId, setRecCatId] = useState('');
  const [installmentDescription, setInstallmentDescription] = useState('');
  const [installmentTotalAmount, setInstallmentTotalAmount] = useState('');
  const [installmentCount, setInstallmentCount] = useState('');
  const [installmentDate, setInstallmentDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Category form
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [catColor, setCatColor] = useState('#6366f1');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, txRes, catRes, budRes, recRes, instRes, recentRes] = await Promise.all([
        fetch(`/api/personal-finance/summary?month=${month}`),
        fetch(`/api/personal-finance/transactions?month=${month}`),
        fetch('/api/personal-finance/categories'),
        fetch(`/api/personal-finance/budgets?month=${month}`),
        fetch('/api/personal-finance/recurrences'),
        fetch('/api/personal-finance/installments'),
        fetch('/api/personal-finance/transactions?limit=10'),
      ]);
      if (!sumRes.ok) throw new Error('Falha ao carregar dados financeiros.');
      const [sumData, txData, catData, budData, recData, instData, recentData] = await Promise.all([
        sumRes.json(),
        txRes.json(),
        catRes.json(),
        budRes.json(),
        recRes.json(),
        instRes.json(),
        recentRes.json(),
      ]);
      setSummary(sumData);
      setTransactions(txData.transactions || []);
      setRecentTransactions(recentData.transactions || []);
      setCategories(catData.categories || []);
      setBudgets(budData.budgets || []);
      setRecurrences(recData.recurrences || []);
      setInstallments(instData.installments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalType) return;
    const res = await fetch('/api/personal-finance/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: modalType,
        description: txDesc,
        amount: Number(txAmount),
        occurredOn: txDate,
        categoryId: txCatId || null,
      }),
    });
    if (res.ok) {
      setModalType(null);
      setTxDesc('');
      setTxAmount('');
      await loadAll();
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    await fetch(`/api/personal-finance/transactions/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/personal-finance/budgets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId: budgetCatId, monthlyLimit: Number(budgetLimit) }),
    });
    if (res.ok) {
      setBudgetLimit('');
      await loadAll();
    }
  };

  const handleAddRecurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/personal-finance/recurrences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: recType,
        description: recDesc,
        amount: Number(recAmount),
        frequency: recFreq,
        nextRunOn: recNextRun,
        categoryId: recCatId || null,
      }),
    });
    if (res.ok) {
      setRecDesc('');
      setRecAmount('');
      await loadAll();
    }
  };

  const handleTogglePaid = async (id: string, paid: boolean) => {
    const response = await fetch(`/api/personal-finance/transactions/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paid }),
    });
    if (response.ok) await loadAll();
  };

  const handleAddInstallment = async (event: React.FormEvent) => {
    event.preventDefault();
    const response = await fetch('/api/personal-finance/installments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: installmentDescription, totalAmount: Number(installmentTotalAmount), totalInstallments: Number(installmentCount), purchaseDate: installmentDate }),
    });
    if (response.ok) { setInstallmentDescription(''); setInstallmentTotalAmount(''); setInstallmentCount(''); await loadAll(); }
  };

  const handleToggleInstallmentPaid = async (id: string, paid: boolean) => {
    const response = await fetch(`/api/personal-finance/installments/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paid }),
    });
    if (response.ok) await loadAll();
  };

  const handleRunRecurrences = async () => {
    await fetch('/api/personal-finance/recurrences/run', { method: 'POST' });
    await loadAll();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/personal-finance/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: catName, type: catType, color: catColor }),
    });
    if (res.ok) {
      setCatName('');
      await loadAll();
    }
  };

  const filteredTransactions = transactions.filter((tx) => {
    if (txTypeFilter !== 'all' && tx.type !== txTypeFilter) return false;
    if (txSearch && !tx.description.toLowerCase().includes(txSearch.toLowerCase())) return false;
    return true;
  });

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { key: 'transactions', label: 'Movimentos', icon: <List className="w-4 h-4" /> },
    { key: 'budgets', label: 'Orçamentos', icon: <PiggyBank className="w-4 h-4" /> },
    { key: 'recurrences', label: 'Ações Automáticas', icon: <Repeat className="w-4 h-4" /> },
    { key: 'installments', label: 'Parcelamentos', icon: <CreditCard className="w-4 h-4" /> },
    { key: 'categories', label: 'Categorias', icon: <Tag className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Finanças Pessoais</h1>
          <p className="text-sm text-slate-500">Controle pessoal isolado (sem vínculo com créditos/débitos da Nextia).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="text-sm font-medium text-slate-700 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setModalType('income')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            <Plus className="w-4 h-4" /> Nova Receita
          </button>
          <button
            type="button"
            onClick={() => setModalType('expense')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700"
          >
            <Plus className="w-4 h-4" /> Nova Despesa
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === item.key ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {loading && <div className="text-sm text-slate-500">Carregando...</div>}

      {/* Dashboard */}
      {!loading && tab === 'dashboard' && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-sm text-slate-500">
                <span>Entradas ({summary.summary.incomeCount})</span>
                <ArrowUpCircle className="w-5 h-5 text-emerald-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-600">{brl(summary.summary.totalIncome)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-sm text-slate-500">
                <span>Saídas à vista ({summary.summary.expenseCount})</span>
                <ArrowDownCircle className="w-5 h-5 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-600">{brl(summary.summary.totalExpense)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-sm text-slate-500">
                <span>Total parcelado em aberto</span>
                <CreditCard className="w-5 h-5 text-amber-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{brl(summary.summary.remainingInstallmentsTotal)}</div>
              <div className="text-xs text-slate-500">Parcelas deste mês: {brl(summary.summary.monthlyInstallmentsTotal)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-sm text-slate-500">Total geral a vencer</div>
              <div className="mt-2 text-2xl font-bold text-rose-600">{brl(summary.summary.totalPayable)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">Gastos por Categoria ({month})</h2>
              <div className="space-y-3">
                {summary.byCategory
                  .filter((c) => c.type === 'expense')
                  .map((cat) => {
                    const pct = summary.summary.totalExpense > 0 ? (Number(cat.total) / summary.summary.totalExpense) * 100 : 0;
                    return (
                      <div key={`${cat.name}-${cat.type}`} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="font-medium text-slate-700">{cat.name} ({cat.count})</span>
                          <span className="font-semibold text-slate-900">{brl(cat.total)}</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: cat.color }} />
                        </div>
                      </div>
                    );
                  })}
                {summary.byCategory.filter((c) => c.type === 'expense').length === 0 && (
                  <p className="text-sm text-slate-500">Sem despesas neste mês.</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">Projeção de Parcelas Futuras</h2>
              <div className="space-y-3">
                {summary.futureProjection.map((item) => (
                  <div key={item.month} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-4 py-2.5">
                    <span className="text-sm font-medium text-slate-700">{item.month}</span>
                    <span className="text-sm font-bold text-slate-900">{brl(item.total)}</span>
                  </div>
                ))}
                {summary.futureProjection.length === 0 && (
                  <p className="text-sm text-slate-500">Nenhuma parcela futura em aberto.</p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Últimas Movimentações</h2>
              <button
                type="button"
                onClick={() => setTab('transactions')}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Ver todos
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Data</th>
                    <th className="py-2">Descrição</th>
                    <th className="py-2">Categoria</th>
                    <th className="py-2">Tipo</th>
                    <th className="py-2 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 text-slate-500">{tx.occurred_on_iso}</td>
                      <td className="py-2.5 font-medium text-slate-800">{tx.description}</td>
                      <td className="py-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tx.category_color || '#64748b' }} />
                          {tx.category_name || 'Sem categoria'}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {tx.type === 'income' ? <ArrowUpCircle className="h-3.5 w-3.5" /> : <ArrowDownCircle className="h-3.5 w-3.5" />}
                          {tx.type === 'income' ? 'Crédito' : 'Débito'}
                        </span>
                      </td>
                      <td className={`py-2.5 text-right font-semibold ${tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {tx.type === 'income' ? '+' : '-'} {brl(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recentTransactions.length === 0 && (
                <p className="py-6 text-center text-sm text-slate-500">Nenhuma movimentação registrada ainda.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Movimentos */}
      {!loading && tab === 'transactions' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              placeholder="Buscar estabelecimento ou descrição..."
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
            />
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value as 'all' | 'expense' | 'income')}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="all">Todos</option>
              <option value="expense">Saídas</option>
              <option value="income">Entradas</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Data</th>
                  <th className="py-2">Descrição</th>
                  <th className="py-2">Categoria</th>
                  <th className="py-2 text-right">Valor</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 text-slate-500">{tx.occurred_on_iso}</td>
                    <td className="py-2.5 font-medium text-slate-800">{tx.description}</td>
                    <td className="py-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tx.category_color || '#64748b' }} />
                        {tx.category_name || 'Sem categoria'}
                      </span>
                    </td>
                    <td className={`py-2.5 text-right font-semibold ${tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {tx.type === 'income' ? '+' : '-'} {brl(tx.amount)}
                    </td>
                    <td className="py-2.5 text-right">
<button type="button" onClick={() => void handleTogglePaid(tx.id, !tx.paid)} className="rounded-md border px-2 py-1 text-xs">{tx.paid ? 'Pago' : 'Marcar pago'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredTransactions.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">Nenhum movimento encontrado neste mês.</p>
            )}
          </div>
        </div>
      )}

      {/* Orçamentos */}
      {!loading && tab === 'budgets' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveBudget} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <label className="block text-xs font-medium text-slate-600">Categoria</label>
              <select
                value={budgetCatId}
                onChange={(e) => setBudgetCatId(e.target.value)}
                required
                className="mt-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Selecione...</option>
                {categories.filter((c) => c.type === 'expense').map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Limite Mensal (R$)</label>
              <input
                type="number"
                step="0.01"
                required
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(e.target.value)}
                className="mt-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">
              Salvar Orçamento
            </button>
          </form>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {budgets.map((b) => {
              const spent = Number(b.spent);
              const limit = Number(b.monthly_limit);
              const pct = limit > 0 ? (spent / limit) * 100 : 0;
              return (
                <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <div className="flex justify-between text-sm font-medium">
                    <span>{b.category_name}</span>
                    <span>{brl(spent)} / {brl(limit)}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${pct >= 100 ? 'bg-rose-600' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ações Automáticas */}
      {!loading && tab === 'recurrences' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleRunRecurrences()}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Play className="w-4 h-4" /> Executar pendentes agora
            </button>
          </div>
          <form onSubmit={handleAddRecurrence} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-6">
            <select value={recType} onChange={(e) => setRecType(e.target.value as 'expense' | 'income')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </select>
            <input type="text" required placeholder="Descrição" value={recDesc} onChange={(e) => setRecDesc(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2" />
            <input type="number" step="0.01" required placeholder="Valor" value={recAmount} onChange={(e) => setRecAmount(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <select value={recFreq} onChange={(e) => setRecFreq(e.target.value as 'daily' | 'weekly' | 'monthly' | 'yearly')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <option value="daily">Diária</option>
              <option value="weekly">Semanal</option>
              <option value="monthly">Mensal</option>
              <option value="yearly">Anual</option>
            </select>
            <input type="date" value={recNextRun} onChange={(e) => setRecNextRun(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <select value={recCatId} onChange={(e) => setRecCatId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2">
              <option value="">Sem categoria</option>
              {categories.filter((c) => c.type === recType).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2">
              Adicionar Regra Automática
            </button>
          </form>
          <div className="space-y-2">
            {recurrences.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                <div>
                  <span className="font-semibold text-slate-900">{r.description}</span>
                  <span className="ml-2 text-xs text-slate-500">({FREQ_LABEL[r.frequency]} · Próxima: {r.next_run_on_iso})</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className={`font-bold ${r.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>{brl(r.amount)}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/personal-finance/recurrences/${r.id}`, { method: 'DELETE' });
                      await loadAll();
                    }}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Parcelamentos */}
      {!loading && tab === 'installments' && (
        <div className="space-y-4">
          <form onSubmit={handleAddInstallment} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5">
            <input type="text" required placeholder="Descrição da compra" value={installmentDescription} onChange={(event) => setInstallmentDescription(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input type="number" min="0.01" step="0.01" required placeholder="Valor total" value={installmentTotalAmount} onChange={(event) => setInstallmentTotalAmount(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input type="number" min="1" max="120" step="1" required placeholder="Número de parcelas" value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input type="date" required value={installmentDate} onChange={(event) => setInstallmentDate(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Adicionar parcelamento</button>
          </form>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">Compra</th>
                <th className="py-2">Descrição</th>
                <th className="py-2">Parcela</th>
                <th className="py-2 text-right">Valor Parcela</th>
                <th className="py-2 text-right">Restantes</th>
                <th className="py-2 text-right">Valor Restante</th>
                <th className="py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {installments.map((inst) => (
                <tr key={inst.id}>
                  <td className="py-2.5 text-slate-500">{inst.purchase_date_iso}</td>
                  <td className="py-2.5 font-medium text-slate-800">{inst.description}</td>
                  <td className="py-2.5">{inst.current_installment}/{inst.total_installments}</td>
                  <td className="py-2.5 text-right font-semibold">{brl(inst.installment_amount)}</td>
                  <td className="py-2.5 text-right">{inst.remaining_installments}</td>
                  <td className="py-2.5 text-right font-semibold text-rose-600">{brl(inst.remaining_amount)}</td>
                  <td className="py-2.5 text-right"><button type="button" onClick={() => void handleToggleInstallmentPaid(inst.id, !inst.paid)} className="rounded-md border px-2 py-1 text-xs">{inst.paid ? 'Pago' : 'Marcar pago'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Categorias */}
      {!loading && tab === 'categories' && (
        <div className="space-y-6">
          <form onSubmit={handleAddCategory} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <input type="text" required placeholder="Nome da categoria" value={catName} onChange={(e) => setCatName(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <select value={catType} onChange={(e) => setCatType(e.target.value as 'expense' | 'income')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </select>
            <input type="color" value={catColor} onChange={(e) => setCatColor(e.target.value)} className="h-9 w-12 rounded border border-slate-200" />
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Criar Categoria</button>
          </form>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.color }} />
                  <span className="font-medium text-slate-800">{c.name}</span>
                  <span className="text-xs text-slate-400">({c.type === 'income' ? 'Receita' : 'Despesa'})</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/personal-finance/categories/${c.id}`, { method: 'DELETE' });
                    await loadAll();
                  }}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Nova Receita / Despesa */}
      {modalType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleAddTransaction} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              {modalType === 'income' ? 'Adicionar Nova Receita' : 'Adicionar Nova Despesa'}
            </h2>
            <input
              type="text"
              required
              placeholder="Descrição / Estabelecimento"
              value={txDesc}
              onChange={(e) => setTxDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                step="0.01"
                required
                placeholder="Valor (R$)"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <select
              value={txCatId}
              onChange={(e) => setTxCatId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Sem categoria</option>
              {categories.filter((c) => c.type === modalType).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalType(null)} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
                Cancelar
              </button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
