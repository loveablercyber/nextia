import { useEffect, useState } from 'react';
import { ArrowUpCircle, CreditCard, PiggyBank, Wallet, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';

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
}

interface RecentTransactionsWidgetProps {
  limit?: number;
}

export default function RecentTransactionsWidget({ limit = 5 }: RecentTransactionsWidgetProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formatCurrency = (value: number | string) => {
    return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const getCategoryIcon = (type: string, categoryName: string | null) => {
    if (type === 'income') return <PiggyBank className='h-4 w-4 text-emerald-600' />;
    if (categoryName) {
      const name = categoryName.toLowerCase();
      if (name.includes('cartão') || name.includes('credito') || name.includes('crédito')) return <CreditCard className='h-4 w-4 text-blue-600' />;
      if (name.includes('compras') || name.includes('shopping')) return <ShoppingBag className='h-4 w-4 text-violet-600' />;
      if (name.includes('carro') || name.includes('transporte') || name.includes('uber') || name.includes('gasolina')) return <Wallet className='h-4 w-4 text-amber-600' />;
    }
    return <Wallet className='h-4 w-4 text-slate-600' />;
  };

  const getSourceLabel = (source: string) => {
    switch (source) {
      case 'recurrence': return 'Automático';
      case 'installment': return 'Parcelado';
      case 'seed': return 'Inicial';
      default: return 'Manual';
    }
  };

  useEffect(() => {
    const fetchTransactions = async () => {
      setLoading(true);
      try {
        // Busca as últimas transações (sem filtro de mês específico)
        const today = new Date();
        const threeMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 3, 1);
        const monthStr = threeMonthsAgo.toISOString().slice(0, 7);
        
        const res = await fetch('/api/personal-finance/transactions?month=' + monthStr + '&limit=' + (limit * 3));
        if (!res.ok) throw new Error('Falha ao carregar transações');
        const data = await res.json();
        // Ordena por data mais recente e pega as primeiras N
        const sorted = (data.transactions || []).sort((a: Transaction, b: Transaction) => 
          new Date(b.occurred_on_iso).getTime() - new Date(a.occurred_on_iso).getTime()
        );
        setTransactions(sorted.slice(0, limit));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar');
      } finally {
        setLoading(false);
      }
    };

    fetchTransactions();
  }, [limit]);

  if (loading) {
    return (
      <div className='rounded-2xl border border-slate-200 bg-white p-5'>
        <div className='flex items-center justify-between mb-4'>
          <h3 className='text-sm font-bold text-slate-900'>Últimos lançamentos</h3>
          <div className='animate-spin rounded-full h-5 w-5 border-b-2 border-[#5B4FE9]' />
        </div>
        <div className='space-y-3'>
          {[...Array(3)].map((_, i) => (
            <div key={i} className='flex items-center gap-3'>
              <div className='h-10 w-10 rounded-xl bg-slate-100 animate-pulse' />
              <div className='flex-1 space-y-1'>
                <div className='h-4 w-3/4 bg-slate-100 rounded animate-pulse' />
                <div className='h-3 w-1/2 bg-slate-100 rounded animate-pulse' />
              </div>
              <div className='h-5 w-20 bg-slate-100 rounded animate-pulse' />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className='rounded-2xl border border-slate-200 bg-white p-5'>
        <div className='flex items-center justify-between mb-4'>
          <h3 className='text-sm font-bold text-slate-900'>Últimos lançamentos</h3>
          <Link to='/painel/admin/financeiro' className='text-xs font-bold text-[#5B4FE9] hover:underline'>Ver tudo</Link>
        </div>
        <p className='text-sm text-slate-500 text-center py-4'>{error}</p>
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className='rounded-2xl border border-slate-200 bg-white p-5'>
        <div className='flex items-center justify-between mb-4'>
          <h3 className='text-sm font-bold text-slate-900'>Últimos lançamentos</h3>
          <Link to='/painel/admin/financeiro' className='text-xs font-bold text-[#5B4FE9] hover:underline'>Ver tudo</Link>
        </div>
        <div className='text-center py-6'>
          <PiggyBank className='h-10 w-10 mx-auto text-slate-300' />
          <p className='mt-3 text-sm text-slate-500'>Nenhum lançamento registrado ainda</p>
          <Link to='/painel/admin/financeiro' className='mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#5B4FE9] hover:underline'>
            Adicionar primeiro lançamento
            <ArrowUpCircle className='h-3.5 w-3.5' />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className='rounded-2xl border border-slate-200 bg-white p-5'>
      <div className='flex items-center justify-between mb-4'>
        <h3 className='text-sm font-bold text-slate-900'>Últimos lançamentos</h3>
        <Link to='/painel/admin/financeiro' className='text-xs font-bold text-[#5B4FE9] hover:underline'>Ver tudo</Link>
      </div>
      <div className='space-y-3'>
        {transactions.map((tx) => (
          <Link 
            key={tx.id} 
            to={'/painel/admin/financeiro?tab=transactions&id=' + tx.id}
            className='flex items-center gap-3 rounded-xl p-3 hover:bg-slate-50 transition-colors group'
          >
            <div className='flex-shrink-0'>
              <div className='h-10 w-10 rounded-xl flex items-center justify-center bg-slate-100 group-hover:bg-slate-200 transition-colors'>
                {getCategoryIcon(tx.type, tx.category_name)}
              </div>
            </div>
            <div className='flex-1 min-w-0'>
              <p className='text-sm font-semibold text-slate-900 truncate'>{tx.description}</p>
              <div className='flex items-center gap-2 mt-1'>
                {tx.category_name && (
                  <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium' style={{ backgroundColor: (tx.category_color || '#0f172a') + '20', color: tx.category_color || '#0f172a' }}>
                    {tx.category_name}
                  </span>
                )}
                <span className='text-[10px] text-slate-400 capitalize'>{getSourceLabel(tx.source)}</span>
                <span className='text-[10px] text-slate-400'>{formatDate(tx.occurred_on_iso)}</span>
              </div>
            </div>
            <div className='text-right'>
              <p className={tx.type === 'income' ? 'text-emerald-600' : 'text-red-600'}>
                {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount)}
              </p>
              <span className='text-[10px] text-slate-400 uppercase'>{tx.type === 'income' ? 'Crédito' : 'Débito'}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
