import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
import { requestJson } from '../../lib/appData';
import { formatBRL } from '../../data/storeCatalog';
import { storePhoto } from '../../data/storePhotos';

interface DeliveryFile {
  name: string;
  mime: string;
  dataBase64: string;
}

interface DeliveryPayload {
  message: string;
  links: Array<{ label: string; url: string }>;
  files: DeliveryFile[];
}

interface TimelineStep {
  key: string;
  label: string;
  reached: boolean;
  current: boolean;
}

interface OwnServiceOrder {
  id: string;
  publicCode: string;
  serviceSlug: string | null;
  serviceName: string;
  category: string | null;
  photoUrl: string | null;
  billingType: string;
  purchaseMode: string;
  priceCents: number;
  monthlyCents: number;
  totalCents: number;
  briefingSummary: string;
  status: string;
  paymentStatus: string;
  preview: DeliveryPayload | null;
  delivery: DeliveryPayload | null;
  adjustmentsUsed: number;
  adjustmentsIncluded: number;
  adjustmentNotes: Array<{ note: string; at: string }>;
  rating: number | null;
  ratingComment: string | null;
  checkoutUrl?: string | null;
  refundStatus?: string | null;
  promisedDeliveryAt?: string | null;
  timeline: TimelineStep[];
  deliveredAt: string | null;
  createdAt: string;
}

interface OwnServiceSubscription {
  id: string;
  orderId: string;
  status: string;
  monthlyCents: number;
  checkoutUrl: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  lastPaymentStatus?: string | null;
  lastPaymentFailedAt?: string | null;
}

interface OwnServiceCycle {
  id: string;
  orderId: string;
  cycleNumber: number;
  periodStart: string;
  periodEnd: string;
  status: string;
  preview: DeliveryPayload | null;
  delivery: DeliveryPayload | null;
  adjustmentsUsed: number;
  rating?: number | null;
  ratingComment?: string | null;
  promisedDeliveryAt?: string | null;
  deliveredAt: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  briefing_recebido: 'Briefing recebido',
  em_producao: 'Em produção',
  previa_pronta: 'Prévia pronta para aprovar',
  ajuste_solicitado: 'Ajuste solicitado',
  previa_aprovada: 'Prévia aprovada — finalizando',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
  aguardando_producao: 'Aguardando produção do mês',
};

const SUBSCRIPTION_LABELS: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  aguardando_autorizacao: 'Autorize a mensalidade para ativar',
  ativa: 'Assinatura ativa',
  pausada: 'Assinatura pausada',
  cancelada: 'Assinatura cancelada',
  falhou: 'Pagamento da assinatura falhou',
};

function formatDate(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function downloadFile(file: DeliveryFile) {
  const link = document.createElement('a');
  link.href = `data:${file.mime};base64,${file.dataBase64}`;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function DeliveryView({ payload, title }: { payload: DeliveryPayload; title: string }) {
  return (
    <div className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
      <p className="text-base font-black text-[#1D0B3D]">{title}</p>
      {payload.message && <p className="mt-1 whitespace-pre-line text-base leading-6 text-slate-700">{payload.message}</p>}
      {payload.files?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {payload.files.map((file) => (
            <button
              key={file.name}
              type="button"
              onClick={() => downloadFile(file)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#7b2ff7] px-4 text-base font-bold text-white transition hover:bg-[#6825d6]"
            >
              <Download className="h-5 w-5" aria-hidden="true" /> {file.name}
            </button>
          ))}
        </div>
      )}
      {payload.links?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {payload.links.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-violet-200 bg-white px-4 text-base font-bold text-[#7b2ff7] transition hover:bg-violet-50"
            >
              <ExternalLink className="h-5 w-5" aria-hidden="true" /> {link.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OwnServicesPanel() {
  const [orders, setOrders] = useState<OwnServiceOrder[]>([]);
  const [subscriptions, setSubscriptions] = useState<OwnServiceSubscription[]>([]);
  const [cycles, setCycles] = useState<OwnServiceCycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [actingId, setActingId] = useState<string | null>(null);
  const [adjustText, setAdjustText] = useState<Record<string, string>>({});
  const [ratingDraft, setRatingDraft] = useState<Record<string, { stars: number; comment: string }>>({});
  const [confirmSubAction, setConfirmSubAction] = useState<{ id: string; action: 'pause' | 'cancel' } | null>(null);
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await requestJson<{ orders: OwnServiceOrder[]; subscriptions: OwnServiceSubscription[]; cycles: OwnServiceCycle[] }>('/api/store/my-own-services');
      setOrders(data.orders || []);
      setSubscriptions(data.subscriptions || []);
      setCycles(data.cycles || []);
      setError('');
    } catch {
      setError('Não foi possível carregar seus serviços contratados agora.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function postAction(orderId: string, action: string, body: Record<string, unknown> = {}) {
    setActingId(orderId);
    setError('');
    setSuccess('');
    try {
      await requestJson(`/api/store/my-own-services/${orderId}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir a ação. Tente de novo.');
      return false;
    } finally {
      setActingId(null);
    }
  }

  async function subscriptionAction(subscriptionId: string, action: 'pause' | 'resume' | 'cancel') {
    setActingId(subscriptionId);
    setError('');
    setSuccess('');
    try {
      await requestJson(`/api/store/my-own-services/subscriptions/${subscriptionId}/${action}`, { method: 'POST', body: '{}' });
      setSuccess(action === 'cancel' ? 'Assinatura cancelada. Não haverá nova cobrança e os recursos mensais foram desligados.' : action === 'pause' ? 'Assinatura pausada. As entregas e recursos mensais param até você retomar.' : 'Assinatura reativada.');
      setConfirmSubAction(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar a assinatura. Tente de novo.');
    } finally {
      setActingId(null);
    }
  }

  async function cancelOrder(orderId: string) {
    setActingId(orderId);
    setError('');
    setSuccess('');
    try {
      const data = await requestJson<{ refundStatus?: string }>(`/api/store/my-own-services/${orderId}/cancel-order`, {
        method: 'POST',
        body: '{}',
      });
      setSuccess(data.refundStatus === 'estornado'
        ? 'Pedido cancelado e valor estornado pelo Mercado Pago.'
        : data.refundStatus === 'pendente_manual'
          ? 'Pedido cancelado. O estorno foi solicitado e a equipe conclui pelo Mercado Pago.'
          : 'Pedido cancelado. Nenhuma cobrança será feita.');
      setConfirmCancelOrderId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível cancelar o pedido. Tente de novo.');
    } finally {
      setActingId(null);
    }
  }

  async function authorizeSubscription(subscriptionId: string) {
    setActingId(subscriptionId);
    setError('');
    try {
      const data = await requestJson<{ checkoutUrl?: string }>(`/api/store/my-own-services/subscriptions/${subscriptionId}/authorize`, {
        method: 'POST',
        body: '{}',
      });
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      setError('Não foi possível preparar a autorização agora. Tente novamente em instantes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível preparar a autorização agora.');
    } finally {
      setActingId(null);
    }
  }

  if (loading) {
    return (
      <section aria-label="Serviços contratados">
        <h3 className="text-xl font-black">Serviços contratados</h3>
        <p className="mt-3 flex items-center gap-2 text-base font-semibold text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /> Carregando seus serviços…</p>
      </section>
    );
  }

  return (
    <section aria-label="Serviços contratados">
      <h3 className="text-xl font-black">Serviços contratados</h3>
      {error && <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-700" role="alert">{error}</p>}
      {success && <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-800" role="status">{success}</p>}

      {!orders.length ? (
        <div className="mt-4 flex flex-col items-center rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <Sparkles className="h-12 w-12 text-slate-300" />
          <p className="mt-3 text-lg font-bold">Nenhum serviço contratado ainda.</p>
          <p className="mt-1 max-w-md text-base text-slate-500">
            Posts para Instagram, tabela de preços, vídeos, planilha financeira e muito mais — feitos pela equipe Nextia, com prévia para você aprovar.
          </p>
          <Link to="/loja" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#7b2ff7] px-5 font-bold text-white transition hover:bg-[#6825d6]">
            Ver serviços da loja
          </Link>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {orders.map((order) => {
            const subscription = subscriptions.find((entry) => entry.orderId === order.id);
            const orderCycles = cycles.filter((entry) => entry.orderId === order.id);
            const currentCycle = orderCycles[0];
            const acting = actingId === order.id;
            const adjustmentsLeft = Math.max(0, order.adjustmentsIncluded - order.adjustmentsUsed);
            const draft = ratingDraft[order.id] || { stars: 0, comment: '' };
            return (
              <article key={order.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                <div className="flex items-start gap-4">
                  {order.photoUrl ? (
                    <img src={storePhoto(order.photoUrl)} alt="" className="h-16 w-16 shrink-0 rounded-2xl border object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border bg-violet-50 text-[#7b2ff7]"><Sparkles className="h-7 w-7" /></span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-black">{order.serviceName}</p>
                    <p className="text-base text-slate-600">
                      Pedido {order.publicCode} · {formatDate(order.createdAt)} ·{' '}
                      {order.monthlyCents > 0
                        ? `${formatBRL(order.monthlyCents)}/mês${order.priceCents > 0 ? ` + ${formatBRL(order.priceCents)} de montagem` : ''}`
                        : formatBRL(order.totalCents)}
                    </p>
                    <p className="mt-1 inline-flex rounded-full bg-violet-100 px-3 py-1 text-sm font-black text-violet-800">
                      {STATUS_LABELS[order.status] || order.status}
                    </p>
                    {order.promisedDeliveryAt && !['entregue', 'cancelado'].includes(order.status) && (
                      <p className="mt-1 text-base font-semibold text-slate-600">Entrega prevista até {formatDate(order.promisedDeliveryAt)}</p>
                    )}
                    {order.status === 'cancelado' && order.refundStatus === 'pendente_manual' && (
                      <p className="mt-1 text-base font-bold text-amber-800">Estorno solicitado — a equipe conclui pelo Mercado Pago.</p>
                    )}
                  </div>
                </div>

                {/* Linha do tempo */}
                <ol className="mt-5 grid grid-cols-4 gap-2" aria-label="Andamento do serviço">
                  {order.timeline.map((step) => (
                    <li key={step.key} className="text-center">
                      <span className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full border-2 ${step.reached ? 'border-[#7b2ff7] bg-[#7b2ff7] text-white' : 'border-slate-200 bg-white text-slate-300'}`}>
                        {step.reached ? <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> : <span className="h-2.5 w-2.5 rounded-full bg-current" />}
                      </span>
                      <span className={`mt-1 block text-xs font-black leading-tight ${step.current ? 'text-[#7b2ff7]' : step.reached ? 'text-slate-700' : 'text-slate-400'}`}>{step.label}</span>
                    </li>
                  ))}
                </ol>

                {order.briefingSummary && (
                  <details className="mt-4 rounded-2xl bg-slate-50 px-4 py-3">
                    <summary className="cursor-pointer text-base font-black text-slate-700">Seu briefing</summary>
                    <p className="mt-2 whitespace-pre-line text-base leading-6 text-slate-600">{order.briefingSummary}</p>
                  </details>
                )}

                {order.status === 'aguardando_pagamento' && (
                  <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3">
                    <p className="text-base font-bold text-amber-800">
                      Pagamento ainda não confirmado. Assim que o Mercado Pago confirmar, a produção começa e você acompanha por aqui.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {order.checkoutUrl && (
                        <a href={order.checkoutUrl} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6]">
                          Pagar agora {formatBRL(order.totalCents)}
                        </a>
                      )}
                      <button type="button" disabled={acting} onClick={() => setConfirmCancelOrderId(order.id)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-5 text-base font-black text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                        <XCircle className="h-5 w-5" aria-hidden="true" /> Cancelar pedido
                      </button>
                    </div>
                  </div>
                )}
                {order.status !== 'aguardando_pagamento' && order.status !== 'entregue' && order.status !== 'cancelado' && (
                  <div className="mt-3">
                    <button type="button" disabled={acting} onClick={() => setConfirmCancelOrderId(order.id)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-red-200 px-4 text-base font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                      <XCircle className="h-5 w-5" aria-hidden="true" /> Cancelar pedido
                    </button>
                  </div>
                )}
                {confirmCancelOrderId === order.id && (
                  <div className="mt-3 rounded-2xl bg-amber-50 px-4 py-3" role="alertdialog" aria-label="Confirmar cancelamento do pedido">
                    <p className="text-base font-bold text-amber-900">
                      Cancelar este pedido? A assinatura mensal e os recursos ligados a ele são desligados e, se já houve pagamento, solicitamos o estorno pelo Mercado Pago.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" disabled={acting} onClick={() => void cancelOrder(order.id)} className="inline-flex min-h-11 items-center rounded-full bg-amber-600 px-4 text-base font-black text-white transition hover:bg-amber-700 disabled:opacity-50">
                        Sim, cancelar pedido
                      </button>
                      <button type="button" onClick={() => setConfirmCancelOrderId(null)} className="inline-flex min-h-11 items-center rounded-full border-2 border-slate-200 bg-white px-4 text-base font-bold text-slate-700">
                        Voltar
                      </button>
                    </div>
                  </div>
                )}

                {/* Prévia do pedido único */}
                {order.preview && order.status !== 'entregue' && <DeliveryView payload={order.preview} title="Prévia para sua aprovação" />}
                {order.status === 'previa_pronta' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={async () => { if (await postAction(order.id, 'approve-preview')) setSuccess('Prévia aprovada! Estamos finalizando sua entrega.'); }}
                      className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Aprovar prévia
                    </button>
                  </div>
                )}
                {order.status === 'previa_pronta' && adjustmentsLeft > 0 && (
                  <div className="mt-3">
                    <label className="block text-base font-black text-slate-800" htmlFor={`ajuste-${order.id}`}>Quer algum ajuste? ({adjustmentsLeft} restante{adjustmentsLeft > 1 ? 's' : ''})</label>
                    <textarea
                      id={`ajuste-${order.id}`}
                      value={adjustText[order.id] || ''}
                      onChange={(event) => setAdjustText((current) => ({ ...current, [order.id]: event.target.value }))}
                      rows={3}
                      placeholder="Ex.: troque a cor principal para verde e deixe o preço maior"
                      className="mt-1.5 w-full rounded-2xl border-2 border-violet-200 px-4 py-3 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]"
                    />
                    <button
                      type="button"
                      disabled={acting || !String(adjustText[order.id] || '').trim()}
                      onClick={async () => {
                        if (await postAction(order.id, 'request-adjustment', { note: adjustText[order.id] })) {
                          setAdjustText((current) => ({ ...current, [order.id]: '' }));
                          setSuccess('Ajuste solicitado! A equipe vai preparar uma nova prévia.');
                        }
                      }}
                      className="mt-2 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-violet-200 px-5 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50 disabled:opacity-50"
                    >
                      Pedir ajuste
                    </button>
                  </div>
                )}
                {order.status === 'ajuste_solicitado' && (
                  <p className="mt-3 rounded-2xl bg-violet-50 px-4 py-3 text-base font-bold text-violet-800">Ajuste em andamento — avisaremos quando a nova prévia estiver pronta.</p>
                )}

                {/* Assinatura e ciclos mensais */}
                {subscription && (
                  <div className="mt-4 rounded-2xl border border-slate-200 p-4">
                    <p className="text-base font-black text-slate-800">{SUBSCRIPTION_LABELS[subscription.status] || subscription.status}</p>
                    <p className="mt-1 text-base font-semibold text-slate-600">
                      {formatBRL(subscription.monthlyCents)}/mês
                      {subscription.currentPeriodEnd ? ` · período atual até ${formatDate(subscription.currentPeriodEnd)}` : ''}
                    </p>
                    {subscription.status === 'aguardando_autorizacao' && subscription.checkoutUrl && (
                      <a
                        href={subscription.checkoutUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6]"
                      >
                        Autorizar mensalidade de {formatBRL(subscription.monthlyCents)}
                      </a>
                    )}
                    {subscription.status === 'aguardando_autorizacao' && !subscription.checkoutUrl && (
                      <button type="button" disabled={actingId === subscription.id} onClick={() => void authorizeSubscription(subscription.id)} className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-50">
                        Autorizar mensalidade de {formatBRL(subscription.monthlyCents)}
                      </button>
                    )}
                    {subscription.lastPaymentStatus && subscription.lastPaymentStatus !== 'aprovado' && subscription.status !== 'cancelada' && (
                      <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-700">
                        A última cobrança da mensalidade não foi confirmada pelo Mercado Pago. Verifique o cartão na sua conta do Mercado Pago para não interromper o serviço.
                      </p>
                    )}
                    {(subscription.status === 'ativa' || subscription.status === 'pausada') && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {subscription.status === 'ativa' ? (
                          <button type="button" disabled={actingId === subscription.id} onClick={() => setConfirmSubAction({ id: subscription.id, action: 'pause' })} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-slate-200 px-4 text-base font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">
                            <Pause className="h-5 w-5" aria-hidden="true" /> Pausar
                          </button>
                        ) : (
                          <button type="button" disabled={actingId === subscription.id} onClick={() => void subscriptionAction(subscription.id, 'resume')} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-slate-200 px-4 text-base font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">
                            <Play className="h-5 w-5" aria-hidden="true" /> Retomar
                          </button>
                        )}
                        <button type="button" disabled={actingId === subscription.id} onClick={() => setConfirmSubAction({ id: subscription.id, action: 'cancel' })} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-red-200 px-4 text-base font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                          <XCircle className="h-5 w-5" aria-hidden="true" /> Cancelar assinatura
                        </button>
                      </div>
                    )}
                    {confirmSubAction && confirmSubAction.id === subscription.id && (
                      <div className="mt-3 rounded-2xl bg-amber-50 px-4 py-3" role="alertdialog" aria-label="Confirmar ação na assinatura">
                        <p className="text-base font-bold text-amber-900">
                          {confirmSubAction.action === 'cancel'
                            ? 'Cancelar a assinatura? Não haverá nova cobrança e os recursos mensais (como o bot) são desligados na hora. As entregas já pagas continuam no seu painel.'
                            : 'Pausar a assinatura? As entregas e recursos mensais param até você retomar.'}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" disabled={actingId === subscription.id} onClick={() => void subscriptionAction(subscription.id, confirmSubAction.action)} className="inline-flex min-h-11 items-center rounded-full bg-amber-600 px-4 text-base font-black text-white transition hover:bg-amber-700 disabled:opacity-50">
                            Sim, {confirmSubAction.action === 'cancel' ? 'cancelar' : 'pausar'}
                          </button>
                          <button type="button" onClick={() => setConfirmSubAction(null)} className="inline-flex min-h-11 items-center rounded-full border-2 border-slate-200 bg-white px-4 text-base font-bold text-slate-700">
                            Voltar
                          </button>
                        </div>
                      </div>
                    )}

                    {currentCycle && (
                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="text-base font-black text-slate-800">Mês {currentCycle.cycleNumber} · {STATUS_LABELS[currentCycle.status] || currentCycle.status}</p>
                        {currentCycle.preview && currentCycle.status !== 'entregue' && <DeliveryView payload={currentCycle.preview} title="Prévia deste mês" />}
                        {currentCycle.status === 'previa_pronta' && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={acting}
                              onClick={async () => { if (await postAction(order.id, 'approve-preview', { cycleId: currentCycle.id })) setSuccess('Entrega do mês aprovada!'); }}
                              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Aprovar entrega do mês
                            </button>
                          </div>
                        )}
                        {currentCycle.status === 'previa_pronta' && (
                          <div className="mt-3">
                            <label className="block text-base font-black text-slate-800" htmlFor={`ajuste-ciclo-${currentCycle.id}`}>Ajuste deste mês</label>
                            <textarea
                              id={`ajuste-ciclo-${currentCycle.id}`}
                              value={adjustText[currentCycle.id] || ''}
                              onChange={(event) => setAdjustText((current) => ({ ...current, [currentCycle.id]: event.target.value }))}
                              rows={2}
                              placeholder="Ex.: troque a arte da promoção de sexta"
                              className="mt-1.5 w-full rounded-2xl border-2 border-violet-200 px-4 py-3 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]"
                            />
                            <button
                              type="button"
                              disabled={acting || !String(adjustText[currentCycle.id] || '').trim()}
                              onClick={async () => {
                                if (await postAction(order.id, 'request-adjustment', { cycleId: currentCycle.id, note: adjustText[currentCycle.id] })) {
                                  setAdjustText((current) => ({ ...current, [currentCycle.id]: '' }));
                                  setSuccess('Ajuste do mês solicitado!');
                                }
                              }}
                              className="mt-2 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-violet-200 px-5 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50 disabled:opacity-50"
                            >
                              Pedir ajuste do mês
                            </button>
                          </div>
                        )}
                        {currentCycle.status === 'entregue' && currentCycle.delivery && <DeliveryView payload={currentCycle.delivery} title="Entrega deste mês" />}
                        {currentCycle.status === 'entregue' && !currentCycle.rating && (
                          <div className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
                            <p className="text-base font-black text-[#1D0B3D]">Como foi a entrega deste mês?</p>
                            <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Avaliação do mês em estrelas">
                              {[1, 2, 3, 4, 5].map((star) => {
                                const cycleDraft = ratingDraft[currentCycle.id] || { stars: 0, comment: '' };
                                return (
                                  <button
                                    key={star}
                                    type="button"
                                    role="radio"
                                    aria-checked={cycleDraft.stars === star}
                                    aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                                    onClick={() => setRatingDraft((current) => ({ ...current, [currentCycle.id]: { ...cycleDraft, stars: star } }))}
                                    className="flex h-11 w-11 items-center justify-center rounded-full text-amber-400 transition hover:bg-white"
                                  >
                                    <Star className="h-7 w-7" fill={star <= cycleDraft.stars ? 'currentColor' : 'none'} aria-hidden="true" />
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              disabled={acting || (ratingDraft[currentCycle.id]?.stars || 0) < 1}
                              onClick={async () => {
                                if (await postAction(order.id, 'rate', { cycleId: currentCycle.id, rating: ratingDraft[currentCycle.id]?.stars, comment: ratingDraft[currentCycle.id]?.comment || '' })) {
                                  setSuccess('Obrigado pela avaliação do mês! 💜');
                                }
                              }}
                              className="mt-2 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-50"
                            >
                              Enviar avaliação do mês
                            </button>
                          </div>
                        )}
                        {currentCycle.status === 'entregue' && currentCycle.rating && (
                          <p className="mt-2 text-base font-bold text-slate-700">Sua avaliação deste mês: {currentCycle.rating}/5</p>
                        )}
                        {orderCycles.length > 1 && (
                          <details className="mt-3">
                            <summary className="cursor-pointer text-base font-black text-slate-700">Meses anteriores ({orderCycles.length - 1})</summary>
                            <div className="mt-2 space-y-3">
                              {orderCycles.slice(1).map((cycle) => (
                                <div key={cycle.id}>
                                  <p className="text-sm font-black text-slate-600">Mês {cycle.cycleNumber} · {formatDate(cycle.periodStart)} – {formatDate(cycle.periodEnd)}</p>
                                  {cycle.delivery && <DeliveryView payload={cycle.delivery} title={`Entrega do mês ${cycle.cycleNumber}`} />}
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Entrega final e avaliação */}
                {order.status === 'entregue' && order.delivery && <DeliveryView payload={order.delivery} title="Sua entrega final" />}
                {(order.status === 'entregue' || orderCycles.some((cycle) => cycle.status === 'entregue')) && !order.rating && !currentCycle?.rating && (
                  <div className="mt-4 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
                    <p className="text-base font-black text-[#1D0B3D]">Como foi o serviço?</p>
                    <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Avaliação em estrelas">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={draft.stars === star}
                          aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                          onClick={() => setRatingDraft((current) => ({ ...current, [order.id]: { ...draft, stars: star } }))}
                          className="flex h-11 w-11 items-center justify-center rounded-full text-amber-400 transition hover:bg-white"
                        >
                          <Star className="h-7 w-7" fill={star <= draft.stars ? 'currentColor' : 'none'} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={draft.comment}
                      onChange={(event) => setRatingDraft((current) => ({ ...current, [order.id]: { ...draft, comment: event.target.value } }))}
                      rows={2}
                      placeholder="Conte como foi (opcional)"
                      className="mt-2 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-3 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]"
                    />
                    <button
                      type="button"
                      disabled={acting || draft.stars < 1}
                      onClick={async () => { if (await postAction(order.id, 'rate', { rating: draft.stars, comment: draft.comment })) setSuccess('Obrigado pela avaliação! 💜'); }}
                      className="mt-2 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-50"
                    >
                      Enviar avaliação
                    </button>
                  </div>
                )}
                {order.status === 'entregue' && order.rating && (
                  <p className="mt-3 flex items-center gap-2 text-base font-bold text-slate-700">
                    <span className="flex gap-0.5 text-amber-400">{Array.from({ length: order.rating }).map((_, index) => <Star key={index} className="h-5 w-5" fill="currentColor" aria-hidden="true" />)}</span>
                    Sua avaliação: {order.rating}/5{order.ratingComment ? ` — “${order.ratingComment}”` : ''}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
