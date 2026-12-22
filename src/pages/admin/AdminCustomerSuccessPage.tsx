import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, CreditCard, Loader2, RefreshCcw, Save, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';

interface Overview {
  summary: { active: number; past_due: number; cancelled: number; mrr_cents: string | number };
  subscriptions: Array<{ id: string; user_id: string; customer_name: string; customer_email: string; plan_name: string; status: string; monthly_amount_cents: number; next_billing_at?: string; cancellation_requested_at?: string; grace_until?: string; mp_sync_status?: string }>;
  metrics?: {
    byPlan: Array<Record<string, string | number>>;
    byModel: Array<Record<string, string | number>>;
    byAddon: Array<Record<string, string | number>>;
    subscriptionPending: Record<string, string | number>;
    demoConversion: { demos: number; converted: number; expired: number; rate: number };
    mrrCents: number;
  };
  risks: Array<{ id: string; customer_name: string; plan_name?: string; severity: string; reason: string; next_action?: string; status: string }>;
  suggestions: Array<{ id: string; customer_name: string; current_service_name?: string; suggested_service_name: string; suggestion_type: string; reason: string; status: string; opportunity_id?: string }>;
}

interface CustomerView {
  customer: { name: string; email: string; company?: string };
  services: unknown[];
  subscriptions: unknown[];
  payments: unknown[];
  projects: unknown[];
  support: unknown[];
  activities: unknown[];
  suggestions: unknown[];
}

interface PortalOffer { id:string;title:string;description:string;badge:string;discount_label?:string;service_slug?:string;cta_path:string;starts_at:string;ends_at?:string;active:boolean;priority:number }
interface CatalogService { slug:string;name:string }

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function AdminCustomerSuccessPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [customerView, setCustomerView] = useState<CustomerView | null>(null);
  const [offers, setOffers] = useState<PortalOffer[]>([]);
  const [catalogServices, setCatalogServices] = useState<CatalogService[]>([]);
  const [offerForm, setOfferForm] = useState({ title:'',description:'',badge:'Oferta por tempo limitado',discountLabel:'',serviceSlug:'',ctaPath:'/painel/ofertas',endsAt:'',priority:100 });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [response, offersResponse, catalogResponse] = await Promise.all([
        fetch('/api/admin/customer-success/overview?limit=50', { credentials: 'include', cache: 'no-store' }),
        fetch('/api/admin/customer-success/offers?limit=50', { credentials: 'include', cache: 'no-store' }),
        fetch('/api/admin/catalog/services', { credentials: 'include', cache: 'no-store' }),
      ]);
      const [body, offerBody, catalogBody] = await Promise.all([response.json(), offersResponse.json(), catalogResponse.json()]);
      if (!response.ok) throw new Error(body.error);
      if (!offersResponse.ok) throw new Error(offerBody.error);
      setData(body); setOffers(offerBody.offers || []); setCatalogServices(catalogBody.services || []);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao carregar.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const mutate = async (url: string, method: 'POST' | 'PATCH', body: object = {}) => {
    setError(''); setMessage('');
    const response = await fetch(url, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Falha na operação.');
    await load(); return result;
  };

  const openCustomer = async (customerId: string) => {
    setError('');
    try {
      const response = await fetch(`/api/admin/customer-success/customer?customerId=${encodeURIComponent(customerId)}&limit=25`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Falha ao abrir cliente.');
      setCustomerView(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao abrir cliente.'); }
  };

  const createOffer = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await mutate('/api/admin/customer-success/offers', 'POST', offerForm);
      setOfferForm({ title:'',description:'',badge:'Oferta por tempo limitado',discountLabel:'',serviceSlug:'',ctaPath:'/painel/ofertas',endsAt:'',priority:100 });
      setMessage('Campanha publicada no painel dos clientes.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao criar campanha.'); }
  };

  if (loading) return <div className="flex min-h-64 items-center justify-center gap-2 text-slate-600"><Loader2 className="h-5 w-5 animate-spin" />Carregando recorrência...</div>;
  if (!data) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error || 'Dados indisponíveis.'}</p>;

  return <div className="space-y-6 text-slate-950">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-black">Recorrência e Customer Success</h2><p className="mt-1 text-sm text-slate-600">Dados financeiros vêm do gateway; ações comerciais continuam humanas.</p></div><div className="flex gap-2"><button onClick={async () => { try { const result = await mutate('/api/admin/customer-success/retention/refresh','POST'); setMessage(`${result.created} sinal(is) atualizado(s).`); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha.'); } }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-bold"><RefreshCcw className="h-4 w-4" />Atualizar riscos</button><button onClick={async () => { try { const result = await mutate('/api/admin/customer-success/expansion/generate','POST'); setMessage(`${result.created} sugestão(ões) criada(s).`); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha.'); } }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#5B4FE9] px-4 text-sm font-bold text-white"><TrendingUp className="h-4 w-4" />Gerar sugestões</button></div></header>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}{message && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{message}</p>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[[CreditCard,'Assinaturas ativas',data.summary.active],[AlertTriangle,'Pagamento pendente',data.summary.past_due],[ShieldCheck,'Canceladas',data.summary.cancelled],[TrendingUp,'MRR confirmado',money.format(Number(data.summary.mrr_cents || 0)/100)]].map(([Icon,label,value]) => { const Component = Icon as typeof CreditCard; return <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5"><Component className="h-5 w-5 text-violet-600" /><p className="mt-3 text-xs text-slate-600">{String(label)}</p><strong className="text-2xl">{String(value)}</strong></div>; })}</section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><h3 className="p-5 font-black">Assinaturas</h3><div className="overflow-x-auto"><table className="min-w-[840px] w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-600"><tr><th className="p-3">Cliente</th><th className="p-3">Plano</th><th className="p-3">Status</th><th className="p-3">Mensalidade</th><th className="p-3">Próxima cobrança</th><th className="p-3">Ações do contrato</th><th className="p-3">Relacionamento</th></tr></thead><tbody>{data.subscriptions.map((item) => <tr key={item.id} className="border-t border-slate-200"><td className="p-3"><p className="font-bold">{item.customer_name}</p><p className="text-xs text-slate-500">{item.customer_email}</p></td><td className="p-3">{item.plan_name}</td><td className="p-3">{item.status}</td><td className="p-3">{money.format(item.monthly_amount_cents/100)}</td><td className="p-3">{item.next_billing_at ? new Date(item.next_billing_at).toLocaleDateString('pt-BR') : '—'}</td><td className="p-3"><div className="flex flex-wrap gap-2">
{item.cancellation_requested_at && item.status !== 'cancelled' && <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-black text-red-800">Cancelamento solicitado</span>}
{item.mp_sync_status === 'falhou' && <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-black text-red-800">Sync MP falhou</span>}
{item.status !== 'cancelled' && <button onClick={async () => { if (!window.confirm(`Executar cancelamento de ${item.customer_name}? A preapproval é cancelada no Mercado Pago.`)) return; try { const result = await mutate(`/api/admin/commerce/contracts/${item.id}/cancel`, 'POST', {}); setMessage(result.message || 'Cancelamento executado.'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha.'); } }} className="min-h-10 rounded-lg bg-red-600 px-3 text-xs font-bold text-white">Executar cancelamento</button>}
{['active','past_due'].includes(item.status) && <button onClick={async () => { try { const result = await mutate(`/api/admin/commerce/contracts/${item.id}/pause`, 'POST', {}); setMessage(result.message || 'Contrato pausado.'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha.'); } }} className="min-h-10 rounded-lg border border-amber-600 px-3 text-xs font-bold text-amber-800">Pausar/suspender</button>}
{['paused','past_due','subscription_pending'].includes(item.status) && <button onClick={async () => { try { const result = await mutate(`/api/admin/commerce/contracts/${item.id}/reactivate`, 'POST', {}); setMessage(result.message || 'Contrato reativado.'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha.'); } }} className="min-h-10 rounded-lg border border-emerald-600 px-3 text-xs font-bold text-emerald-800">Reativar</button>}
</div></td><td className="p-3"><button onClick={() => void openCustomer(item.user_id)} className="min-h-10 rounded-lg border border-violet-700 px-3 text-xs font-bold text-violet-700">Visão 360</button></td></tr>)}</tbody></table></div></section>

    {data.metrics && <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-lg font-black">Métricas por plano, modelo e add-on</h3>
      <p className="mt-2 text-base text-slate-800">
        MRR real (só contratos ativos): <strong>{money.format(Number(data.metrics.mrrCents || 0) / 100)}</strong>
        {' · '}Aguardando autorização: <strong>{String(data.metrics.subscriptionPending?.total ?? 0)}</strong>
        {' '}({String(data.metrics.subscriptionPending?.over_3_days ?? 0)} há mais de 3 dias)
        {' · '}Conversão demo→pago: <strong>{Math.round(Number(data.metrics.demoConversion?.rate || 0) * 100)}%</strong>
        {' '}({String(data.metrics.demoConversion?.converted ?? 0)}/{String(data.metrics.demoConversion?.demos ?? 0)}, {String(data.metrics.demoConversion?.expired ?? 0)} expiradas)
      </p>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div><h4 className="font-black">Por plano</h4><ul className="mt-2 space-y-1 text-base">{data.metrics.byPlan.map((row) => <li key={String(row.plan_id)}>{String(row.plan_name || row.plan_id)}: {String(row.active)} ativos · MRR {money.format(Number(row.mrr_cents || 0) / 100)} · pendente {money.format(Number(row.pending_mrr_cents || 0) / 100)} · cancelados {String(row.cancelled)}</li>)}</ul></div>
        <div><h4 className="font-black">Por modelo</h4><ul className="mt-2 space-y-1 text-base">{data.metrics.byModel.slice(0, 10).map((row) => <li key={`${row.template_slug}-${row.segment_slug}`}>{String(row.template_slug)}: {String(row.sites)} sites ({String(row.active)} ativos, {String(row.demo)} demo)</li>)}</ul></div>
        <div><h4 className="font-black">Por add-on</h4><ul className="mt-2 space-y-1 text-base">{data.metrics.byAddon.slice(0, 12).map((row) => <li key={String(row.addon_code)}>{String(row.addon_name || row.addon_code)}: {String(row.active)} ativos · {String(row.awaiting)} aguardando · MRR {money.format(Number(row.mrr_cents || 0) / 100)}</li>)}</ul></div>
      </div>
    </section>}

    {customerView && <section className="rounded-2xl border border-violet-800 bg-white p-5"><div className="flex items-start justify-between gap-4"><div><h3 className="text-lg font-black">{customerView.customer.name}</h3><p className="text-sm text-slate-600">{customerView.customer.email}{customerView.customer.company ? ` · ${customerView.customer.company}` : ''}</p></div><button onClick={() => setCustomerView(null)} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-bold">Fechar</button></div><div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Serviços',customerView.services.length],['Assinaturas',customerView.subscriptions.length],['Pagamentos',customerView.payments.length],['Projetos',customerView.projects.length],['Suporte',customerView.support.length],['Atividades',customerView.activities.length],['Expansão',customerView.suggestions.length]].map(([label,value]) => <div key={String(label)} className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">{label}</p><strong className="text-xl">{value}</strong></div>)}</div></section>}

    <section className="grid gap-6 xl:grid-cols-[minmax(360px,.85fr)_1.15fr]">
      <form onSubmit={createOffer} className="rounded-2xl border border-violet-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-violet-600" /><h3 className="font-black">Nova campanha no painel</h3></div><p className="mt-1 text-xs text-slate-500">Use datas reais. A campanha desaparece automaticamente depois do vencimento.</p><div className="mt-4 grid gap-3"><input required maxLength={160} value={offerForm.title} onChange={(event)=>setOfferForm({...offerForm,title:event.target.value})} placeholder="Título da oferta" className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm"/><textarea required maxLength={1000} value={offerForm.description} onChange={(event)=>setOfferForm({...offerForm,description:event.target.value})} placeholder="Benefício e condição comercial" className="min-h-24 rounded-xl border border-slate-300 p-3 text-sm"/><div className="grid gap-3 sm:grid-cols-2"><input value={offerForm.badge} onChange={(event)=>setOfferForm({...offerForm,badge:event.target.value})} placeholder="Selo da campanha" className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm"/><input value={offerForm.discountLabel} onChange={(event)=>setOfferForm({...offerForm,discountLabel:event.target.value})} placeholder="Ex.: 20% de desconto" className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm"/></div><select value={offerForm.serviceSlug} onChange={(event)=>{const serviceSlug=event.target.value;setOfferForm({...offerForm,serviceSlug,ctaPath:serviceSlug?`/painel/contratar?servico=${encodeURIComponent(serviceSlug)}&origem=campanha`:'/painel/ofertas'})}} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm"><option value="">Campanha geral</option>{catalogServices.map((service)=><option key={service.slug} value={service.slug}>{service.name}</option>)}</select><label className="text-xs font-bold text-slate-700">Válida até<input required type="datetime-local" value={offerForm.endsAt} onChange={(event)=>setOfferForm({...offerForm,endsAt:event.target.value})} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal"/></label><input required value={offerForm.ctaPath} onChange={(event)=>setOfferForm({...offerForm,ctaPath:event.target.value})} placeholder="Destino interno /painel/..." className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm"/><button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-700 px-5 text-sm font-black text-white"><Save className="h-4 w-4"/>Publicar campanha</button></div></form>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-black">Campanhas configuradas</h3><div className="mt-4 space-y-3">{offers.map((offer)=><article key={offer.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className={`rounded-full px-2 py-1 text-[10px] font-black ${offer.active?'bg-emerald-100 text-emerald-700':'bg-slate-200 text-slate-600'}`}>{offer.active?'ATIVA':'PAUSADA'}</span><h4 className="mt-2 font-black">{offer.title}</h4><p className="mt-1 text-xs text-slate-600">{offer.description}</p><p className="mt-2 text-[10px] text-slate-500">{offer.ends_at?`Até ${new Date(offer.ends_at).toLocaleString('pt-BR')}`:'Sem vencimento'} · {offer.cta_path}</p></div><button onClick={async()=>{try{await mutate('/api/admin/customer-success/offers','PATCH',{id:offer.id,active:!offer.active});setMessage(offer.active?'Campanha pausada.':'Campanha ativada.')}catch(cause){setError(cause instanceof Error?cause.message:'Falha ao alterar campanha.')}}} className="min-h-10 rounded-lg border border-violet-300 px-3 text-xs font-bold text-violet-700">{offer.active?'Pausar':'Ativar'}</button></div></article>)}{offers.length===0&&<p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhuma campanha criada.</p>}</div></div>
    </section>

    <section className="grid gap-6 xl:grid-cols-2"><div className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-black">Clientes em risco</h3><div className="mt-4 space-y-3">{data.risks.map((risk) => <article key={risk.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex justify-between gap-3"><div><p className="font-bold">{risk.customer_name} {risk.plan_name ? `· ${risk.plan_name}` : ''}</p><p className="mt-1 text-sm text-slate-600">{risk.reason}</p><p className="mt-1 text-xs text-slate-500">Próxima ação: {risk.next_action || 'Definir acompanhamento'}</p></div><span className={`h-max rounded-full px-2 py-1 text-xs font-bold ${risk.severity === 'high' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{risk.severity}</span></div><div className="mt-3 flex gap-2"><button onClick={() => void mutate('/api/admin/customer-success/retention','PATCH',{ id: risk.id, status: 'acknowledged' })} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-bold">Assumir</button><button onClick={() => void mutate('/api/admin/customer-success/retention','PATCH',{ id: risk.id, status: 'resolved' })} className="min-h-10 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white">Resolver</button></div></article>)}{data.risks.length === 0 && <p className="text-sm text-slate-500">Nenhum sinal objetivo em aberto.</p>}</div></div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-black">Oportunidades de expansão</h3><div className="mt-4 space-y-3">{data.suggestions.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="font-bold">{item.customer_name}</p><p className="text-sm text-violet-700">{item.current_service_name || 'Serviço atual'} → {item.suggested_service_name}</p><p className="mt-1 text-xs text-slate-500">{item.suggestion_type} · {item.reason}</p><div className="mt-3 flex flex-wrap gap-2">{item.status === 'converted_to_opportunity' ? <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400"><ArrowUpRight className="h-3 w-3" />CRM: {item.opportunity_id}</span> : <><button onClick={() => void mutate('/api/admin/customer-success/expansion','PATCH',{ id: item.id, status: 'reviewed' })} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-bold">Revisar</button><button onClick={() => void mutate('/api/admin/customer-success/expansion','PATCH',{ id: item.id, status: 'dismissed' })} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-bold">Dispensar 90 dias</button><button onClick={() => void mutate('/api/admin/customer-success/expansion','PATCH',{ id: item.id, status: 'converted_to_opportunity' })} className="min-h-10 rounded-lg bg-[#5B4FE9] px-3 text-xs font-bold text-white">Criar oportunidade no CRM</button></>}</div></article>)}{data.suggestions.length === 0 && <p className="text-sm text-slate-500">Nenhuma sugestão aprovada pelas regras configuradas.</p>}</div></div></section>
  </div>;
}
