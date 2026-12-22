import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Wrench } from 'lucide-react';
import { requestJson } from '../../lib/appData';

type ServiceRequest = {
  id: string;
  addon_name?: string;
  request_type: string;
  status: string;
  customer_name: string;
  customer_email: string;
  due_at?: string | null;
  overdue?: boolean;
  delivery_note?: string | null;
  delivery_url?: string | null;
  created_at: string;
};

const STATUS_LABEL: Record<string, string> = {
  solicitado: 'Solicitado',
  em_producao: 'Em produção',
  aguardando_cliente: 'Aguardando cliente',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};
const NEXT_STATUS: Record<string, string[]> = {
  solicitado: ['em_producao', 'aguardando_cliente', 'entregue', 'cancelado'],
  em_producao: ['aguardando_cliente', 'entregue', 'cancelado'],
  aguardando_cliente: ['em_producao', 'entregue', 'cancelado'],
  entregue: [],
  cancelado: [],
};

export default function AdminServiceQueue() {
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [summary, setSummary] = useState<{ open: number; overdue: number; delivered: number } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const data = await requestJson<{ requests: ServiceRequest[]; summary: { open: number; overdue: number; delivered: number } }>(
        '/api/admin/store/service-requests',
      );
      setRequests(data.requests || []);
      setSummary(data.summary || null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar a fila.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function advance(request: ServiceRequest, status: string) {
    setBusyId(request.id);
    setError('');
    setMessage('');
    try {
      await requestJson(`/api/admin/store/service-requests/${request.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          assignToMe: true,
          deliveryNote: status === 'entregue' ? (deliveryNotes[request.id] || '') : undefined,
        }),
      });
      setMessage(`${request.addon_name || request.request_type} de ${request.customer_name}: ${STATUS_LABEL[status]}. Cliente notificado.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar.');
    } finally { setBusyId(''); }
  }

  return (
    <section className="mt-6 rounded-3xl border bg-white p-6">
      <h2 className="flex items-center gap-2 text-2xl font-black text-slate-950">
        <Wrench className="h-7 w-7" /> Fila de serviços da equipe
      </h2>
      <p className="mt-2 text-base text-slate-700">
        E-mail, Google, logo, página extra, migração, redes, suporte e bot entram aqui com cliente e prazo.
        {summary && <> Abertas: <strong>{summary.open}</strong> · Atrasadas: <strong>{summary.overdue}</strong> · Entregues: <strong>{summary.delivered}</strong>.</>}
      </p>
      {error && <p className="mt-3 rounded-xl bg-red-50 p-4 text-base font-bold text-red-800">{error}</p>}
      {message && <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-base font-bold text-emerald-900"><CheckCircle2 className="h-5 w-5" />{message}</p>}
      {requests.length === 0 && <p className="mt-4 text-base text-slate-700">Nenhuma solicitação na fila.</p>}
      <ul className="mt-4 space-y-3">
        {requests.map((request) => (
          <li key={request.id} className={`rounded-2xl border p-4 ${request.overdue ? 'border-red-300 bg-red-50' : 'border-slate-200'}`}>
            <p className="text-lg font-black text-slate-950">
              {request.addon_name || request.request_type} · {STATUS_LABEL[request.status] || request.status}
              {request.overdue && <span className="ml-2 inline-flex items-center gap-1 text-red-800"><AlertTriangle className="h-5 w-5" /> Atrasada</span>}
            </p>
            <p className="text-base text-slate-800">
              {request.customer_name} · {request.customer_email}
              {request.due_at ? ` · prazo ${new Date(request.due_at).toLocaleDateString('pt-BR')}` : ''}
              {` · pedida em ${new Date(request.created_at).toLocaleDateString('pt-BR')}`}
            </p>
            {request.delivery_note && <p className="text-base text-slate-800">Entrega: {request.delivery_note}</p>}
            {(NEXT_STATUS[request.status] || []).length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  className="min-w-64 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-base"
                  placeholder="Nota da entrega (obrigatória para entregar)"
                  value={deliveryNotes[request.id] || ''}
                  onChange={(event) => setDeliveryNotes({ ...deliveryNotes, [request.id]: event.target.value })}
                />
                {(NEXT_STATUS[request.status] || []).map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={busyId === request.id}
                    onClick={() => void advance(request, status)}
                    className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-base font-black disabled:opacity-60 ${status === 'entregue' ? 'bg-emerald-700 text-white' : status === 'cancelado' ? 'bg-red-100 text-red-800' : 'bg-blue-700 text-white'}`}
                  >
                    {busyId === request.id && <Loader2 className="h-5 w-5 animate-spin" />}
                    {STATUS_LABEL[status]}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
