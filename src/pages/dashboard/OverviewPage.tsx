import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ExternalLink, AlertCircle,
  CheckCircle2, ArrowUpRight, ShoppingBag, MessageSquare, CreditCard, Sparkles
} from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import { useServiceEngagements } from '../../context/ServiceEngagementContext';
import { useAuth } from '../../context/AuthContext';
import { statusConfig } from '../../types/project';
import Button from '../../components/ui/Button';
import RecentTransactionsWidget from '../../components/dashboard/RecentTransactionsWidget';

interface ClientOrder {
  id: string;
  item_name: string;
  amount_cents: number;
  status: string;
  created_at: string;
  checkout_url?: string;
  service_name_snapshot?: string;
  plan_name_snapshot?: string;
  template_name_snapshot?: string;
  domain_fqdn?: string;
}

interface ClientContract {
  id: string;
  plan_name: string;
  activation_amount_cents: number;
  monthly_amount_cents: number;
  status: string;
  created_at: string;
  activation_checkout_url?: string;
  subscription_checkout_url?: string;
}

interface DemoSummary { business_name:string;expires_at:string;active:boolean;demoUrl:string;checkoutUrl:string;plan_name_snapshot:string;activation_amount_cents:number;monthly_amount_cents:number }
interface SupportSummary { id:string;subject:string;status:string;unread_messages:number }
interface CatalogService { slug:string;name:string;category:string;price_cents?:number|null;price_label?:string|null;recurring:boolean }

const statusLabels: Record<string, { label: string; color: string; bg: string }> = {
  pending: { label: 'Criado', color: 'text-amber-800', bg: 'bg-amber-100' },
  payment_pending: { label: 'Aguardando Pagamento', color: 'text-amber-800', bg: 'bg-amber-100' },
  activation_pending: { label: 'Ativação Pendente', color: 'text-amber-800', bg: 'bg-amber-100' },
  subscription_pending: { label: 'Assinatura Pendente', color: 'text-blue-800', bg: 'bg-blue-100' },
  paid: { label: 'Pago', color: 'text-emerald-800', bg: 'bg-emerald-100' },
  active: { label: 'Ativo / Em andamento', color: 'text-emerald-800', bg: 'bg-emerald-100' },
  failed: { label: 'Falhou', color: 'text-red-800', bg: 'bg-red-100' },
  cancelled: { label: 'Cancelado', color: 'text-gray-700', bg: 'bg-gray-200' },
};

export default function OverviewPage() {
  const { user } = useAuth();
  const { project, loading, pendingActions } = useProject();
  const { engagements } = useServiceEngagements();
  const [orders, setOrders] = useState<ClientOrder[]>([]);
  const [contracts, setContracts] = useState<ClientContract[]>([]);
  const [loadingCommerce, setLoadingCommerce] = useState(true);
  const [demo, setDemo] = useState<DemoSummary | null>(null);
  const [supportTickets, setSupportTickets] = useState<SupportSummary[]>([]);
  const [catalogServices, setCatalogServices] = useState<CatalogService[]>([]);

  useEffect(() => {
    Promise.all([
      fetch('/api/commerce/orders').then((r) => (r.ok ? r.json() : { orders: [] })),
      fetch('/api/commerce/plan-contracts').then((r) => (r.ok ? r.json() : { contracts: [] })),
      fetch('/api/acquisition/my-demo').then((r) => (r.ok ? r.json() : { demo: null })),
      fetch('/api/support/list-tickets', { credentials: 'include' }).then((r) => (r.ok ? r.json() : { tickets: [] })),
      fetch('/api/catalog/services').then((r) => (r.ok ? r.json() : { services: [] })),
    ])
      .then(([ordersRes, contractsRes, demoRes, supportRes, catalogRes]) => {
        if (Array.isArray(ordersRes.orders)) setOrders(ordersRes.orders);
        if (Array.isArray(contractsRes.contracts)) setContracts(contractsRes.contracts);
        setDemo(demoRes.demo || null);
        if (Array.isArray(supportRes.tickets)) setSupportTickets(supportRes.tickets);
        if (Array.isArray(catalogRes.services)) setCatalogServices(catalogRes.services);
      })
      .catch(() => {})
      .finally(() => setLoadingCommerce(false));
  }, []);

  if (loading) {
    return (
      <div className="h-[60vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#5B4FE9]" />
      </div>
    );
  }

  const currentStatus = project ? statusConfig[project.status] : null;
  const hasAwaitingAction = project && (project.status === 'em-revisao' || project.status === 'aguardando-briefing');

  // Format dates
  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const formatCurrency = (cents: number) => {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  const unreadSupport = supportTickets.reduce((total, ticket) => total + Number(ticket.unread_messages || 0), 0);
  const pendingPayments = orders.filter((order) => order.status === 'payment_pending').length
    + contracts.filter((contract) => ['activation_pending', 'subscription_pending', 'past_due', 'failed'].includes(contract.status)).length;
  const ownedServiceSlugs = new Set(engagements.map((engagement) => engagement.service_slug));
  const featuredOffer = catalogServices.find((service) => !ownedServiceSlugs.has(service.slug));
  const expiredDemoNeedsActivation = Boolean(demo && !demo.active);
  const attentionItems = Number(hasAwaitingAction) + Number(unreadSupport > 0) + Number(pendingPayments > 0) + Number(expiredDemoNeedsActivation);

  return (
    <div className="space-y-6">
      {user?.mustChangePassword && <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-black text-amber-950">Proteja sua conta</h2><p className="mt-1 text-xs leading-5 text-amber-800">Você entrou com uma senha temporária. Altere-a agora para manter o acesso depois do prazo de segurança.</p><Link to="/painel/configuracoes" className="mt-3 inline-flex text-xs font-black text-amber-900 underline">Alterar minha senha</Link></section>}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><span className="text-[10px] font-black uppercase tracking-[.18em] text-violet-600">Central de ações</span><h2 className="mt-1 text-xl font-black text-slate-950">{attentionItems > 0 ? `${attentionItems} assunto${attentionItems > 1 ? 's' : ''} precisa${attentionItems > 1 ? 'm' : ''} da sua atenção` : 'Tudo em dia por aqui'}</h2></div><Link to="/painel/ofertas" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-700 px-4 text-xs font-black text-white"><Sparkles className="h-4 w-4" />Ofertas para minha empresa</Link></div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <Link to="/painel/suporte" className={`rounded-2xl border p-4 transition hover:-translate-y-0.5 ${unreadSupport > 0 ? 'border-violet-200 bg-violet-50' : 'border-slate-200 bg-slate-50'}`}><div className="flex items-center justify-between"><MessageSquare className={`h-5 w-5 ${unreadSupport > 0 ? 'text-violet-700' : 'text-slate-400'}`} /><span className="text-2xl font-black text-slate-950">{unreadSupport}</span></div><h3 className="mt-3 text-sm font-black text-slate-900">Respostas do suporte</h3><p className="mt-1 text-xs text-slate-500">{unreadSupport > 0 ? 'Há mensagens novas aguardando sua leitura.' : 'Nenhuma resposta nova.'}</p></Link>
          <Link to="/painel/pagamentos" className={`rounded-2xl border p-4 transition hover:-translate-y-0.5 ${pendingPayments > 0 ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}><div className="flex items-center justify-between"><CreditCard className={`h-5 w-5 ${pendingPayments > 0 ? 'text-amber-700' : 'text-slate-400'}`} /><span className="text-2xl font-black text-slate-950">{pendingPayments}</span></div><h3 className="mt-3 text-sm font-black text-slate-900">Cobranças pendentes</h3><p className="mt-1 text-xs text-slate-500">{pendingPayments > 0 ? 'Conclua o pagamento para evitar interrupções.' : 'Nenhuma cobrança aguardando pagamento.'}</p></Link>
          <Link to={hasAwaitingAction && project?.status === 'aguardando-briefing' ? '/painel/briefing' : '/painel/servicos'} className={`rounded-2xl border p-4 transition hover:-translate-y-0.5 ${hasAwaitingAction ? 'border-blue-200 bg-blue-50' : 'border-slate-200 bg-slate-50'}`}><div className="flex items-center justify-between"><AlertCircle className={`h-5 w-5 ${hasAwaitingAction ? 'text-blue-700' : 'text-slate-400'}`} /><span className="text-2xl font-black text-slate-950">{pendingActions.length}</span></div><h3 className="mt-3 text-sm font-black text-slate-900">Ações do projeto</h3><p className="mt-1 text-xs text-slate-500">{hasAwaitingAction ? 'Revise a etapa pendente para o projeto avançar.' : 'Nenhuma etapa bloqueada no momento.'}</p></Link>
        </div>
      </section>
      {featuredOffer && <section className="overflow-hidden rounded-3xl bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-900 p-6 text-white shadow-lg"><div className="flex flex-col justify-between gap-5 md:flex-row md:items-center"><div><span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-[10px] font-black uppercase tracking-[.14em] text-amber-950"><Sparkles className="h-3.5 w-3.5" />Oportunidade para clientes</span><h2 className="mt-3 text-2xl font-black">Adicione {featuredOffer.name} à sua operação</h2><p className="mt-2 max-w-2xl text-sm text-indigo-100">Amplie o que sua empresa já utiliza com uma solução complementar do catálogo Nextia.</p><p className="mt-2 text-sm font-black text-white">{Number(featuredOffer.price_cents) > 0 ? `${formatCurrency(Number(featuredOffer.price_cents))}${featuredOffer.recurring ? '/mês' : ''}` : featuredOffer.price_label || 'Condição sob consulta'}</p></div><div className="flex shrink-0 flex-wrap gap-2"><Link to={`/painel/contratar?servico=${encodeURIComponent(featuredOffer.slug)}&origem=painel-cliente`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-black text-indigo-950">Quero conhecer <ArrowRight className="h-4 w-4" /></Link><Link to="/painel/ofertas" className="inline-flex min-h-11 items-center rounded-xl border border-white/30 px-5 text-sm font-black text-white">Ver todas</Link></div></div></section>}
      {demo && <section className={`overflow-hidden rounded-3xl border p-6 ${demo.active?'border-indigo-200 bg-gradient-to-br from-indigo-50 to-white':'border-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-amber-50 shadow-lg'}`}><div className="flex flex-wrap items-start justify-between gap-5"><div className="max-w-2xl"><span className={`inline-flex rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-[.18em] ${demo.active?'bg-indigo-100 text-indigo-700':'bg-emerald-700 text-white'}`}>{demo.active?'Demonstração de 7 dias':'Seu projeto está salvo'}</span><h2 className="mt-3 text-xl font-black text-gray-950">{demo.active?demo.business_name:'Reative seu site sem começar novamente'}</h2><p className="mt-2 text-sm leading-6 text-gray-600">{demo.active?`Sua prévia está ativa até ${new Date(demo.expires_at).toLocaleDateString('pt-BR')}. Você pode ajustar o plano, domínio e opcionais antes de contratar.`:`A demonstração de ${demo.business_name} terminou, mas o conteúdo e as configurações foram preservados. Escolha os opcionais, informe o domínio e revise o valor para colocar o mesmo site de volta no ar.`}</p><p className="mt-3 text-xs font-bold text-gray-800">Plano {demo.plan_name_snapshot}: {formatCurrency(demo.activation_amount_cents)} de ativação + {formatCurrency(demo.monthly_amount_cents)}/mês</p></div><div className="flex shrink-0 flex-wrap gap-2">{demo.active&&<a href={demo.demoUrl} target="_blank" rel="noreferrer" className="rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs font-black text-indigo-700">Abrir demonstração</a>}<Link to="/painel/demonstracao" className={`rounded-xl px-5 py-3 text-xs font-black text-white ${demo.active?'bg-indigo-600':'bg-emerald-700'}`}>{demo.active?'Plano, domínio e pagamento':'Reativar meu site agora'}</Link></div></div>{!demo.active&&<div className="mt-5 grid gap-2 border-t border-emerald-200 pt-4 text-xs font-semibold text-gray-700 sm:grid-cols-3"><span>✓ Conteúdo preservado</span><span>✓ Opcionais no resumo</span><span>✓ Domínio confirmado antes de pagar</span></div>}</section>}
      <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-gray-950">Seus projetos e serviços</h2><p className="mt-1 text-xs text-gray-400">{engagements.length} serviço(s) contratado(s) · {pendingActions.length} ação(ões) pendente(s) no projeto aberto</p></div><Link to="/painel/servicos" className="text-xs font-bold text-[#5B4FE9]">Ver todos →</Link></div>
        {engagements.length === 0 ? <p className="rounded-2xl bg-gray-50 p-5 text-center text-xs text-gray-500">Você ainda não possui projetos ativos.</p> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{engagements.map((engagement) => <Link key={engagement.id} to={`/painel/servicos/${engagement.id}`} className="rounded-2xl border border-gray-100 p-4 transition hover:border-indigo-200 hover:bg-indigo-50/30"><div className="flex items-start justify-between gap-2"><strong className="text-xs text-gray-900">{engagement.project_name || engagement.service_name_snapshot}</strong><span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600">{engagement.project_status || engagement.status}</span></div><p className="mt-2 text-[11px] text-gray-500">{engagement.plan_name_snapshot || 'Plano conforme contratação'}</p>{typeof engagement.progress_percent === 'number' && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-[#5B4FE9]" style={{ width: `${engagement.progress_percent}%` }} /></div>}</Link>)}</div>}
      </section>

      {/* Awaiting Action Banner */}
      {hasAwaitingAction && project && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex items-start gap-4 animate-pulse">
          <div className="p-2 bg-amber-100 rounded-xl text-amber-600 flex-shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-amber-900 mb-1">
              {project.status === 'em-revisao'
                ? 'Revisão do site disponível!'
                : 'Briefing pendente'}
            </h3>
            <p className="text-xs text-amber-700 leading-relaxed mb-3">
              {project.status === 'em-revisao'
                ? 'Seu site está pronto para revisão. Dê uma olhada na versão de testes e aprove ou solicite alterações.'
                : 'Precisamos que você envie as informações do seu negócio no briefing para iniciarmos a criação do site.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {project.status === 'em-revisao' ? (
                <>
                  <a href={project.previewUrl} target="_blank" rel="noopener noreferrer">
                    <Button variant="primary" size="sm" className="bg-amber-600 hover:bg-amber-700 border-none">
                      Visualizar site de testes
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  </a>
                  <Link to="/painel/alteracoes">
                    <Button variant="outline" size="sm" className="border-amber-200 text-amber-800 hover:bg-amber-100/50">
                      Solicitar alterações
                    </Button>
                  </Link>
                </>
              ) : (
                <Link to="/painel/briefing">
                  <Button variant="primary" size="sm" className="bg-amber-600 hover:bg-amber-700 border-none">
                    Preencher briefing do site
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Stats and Status (if active project exists) */}
      {project && currentStatus && (
        <div className="grid md:grid-cols-3 gap-6">
          {/* Project Header Card */}
          <div className="md:col-span-2 bg-white rounded-3xl p-6 border border-gray-100 flex flex-col justify-between relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-[#5B4FE9]/5 rounded-bl-full pointer-events-none" />
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <span
                  className="px-3 py-1 rounded-full text-xs font-bold"
                  style={{ backgroundColor: currentStatus.bg, color: currentStatus.color }}
                >
                  {currentStatus.label}
                </span>
                <span className="text-xs text-gray-400 font-medium">
                  Iniciado em: {formatDate(project.startedAt)}
                </span>
              </div>
              <h1 className="text-2xl font-black text-gray-900 mb-1">{project.name}</h1>
              <p className="text-xs text-[#5B4FE9] font-bold mb-4">Plano: {project.plan}</p>

              {/* Progress bar */}
              <div className="mt-4">
                <div className="flex justify-between text-xs font-bold text-gray-700 mb-1.5">
                  <span>Progresso do desenvolvimento</span>
                  <span>{project.progressPercent}%</span>
                </div>
                <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#5B4FE9] to-[#753AFF] rounded-full transition-all duration-500"
                    style={{ width: `${project.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-3xl p-6 border border-gray-100 flex flex-col justify-between">
            <h3 className="font-bold text-gray-900 text-sm mb-3">Ações rápidas</h3>
            <div className="space-y-2">
              <Link to="/painel/arquivos">
                <div className="flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 border border-gray-50 transition-all text-xs font-semibold text-gray-700">
                  <span>📁 Enviar arquivos</span>
                  <ArrowUpRight className="w-4 h-4 text-gray-400" />
                </div>
              </Link>
              <Link to="/painel/alteracoes">
                <div className="flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 border border-gray-50 transition-all text-xs font-semibold text-gray-700">
                  <span>✏️ Solicitar ajuste</span>
                  <ArrowUpRight className="w-4 h-4 text-gray-400" />
                </div>
              </Link>
              <a href="https://wa.me/5514996405496" target="_blank" rel="noopener noreferrer">
                <div className="flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 border border-gray-50 transition-all text-xs font-semibold text-gray-700">
                  <span>💬 Suporte WhatsApp</span>
                  <ArrowUpRight className="w-4 h-4 text-gray-400" />
                </div>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Requested Services Section */}
      <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-bold text-gray-900 text-sm uppercase tracking-wider flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#5B4FE9]" />
            Serviços e Planos Solicitados ({orders.length + contracts.length})
          </h3>
          <Link to="/painel/pedidos" className="text-xs text-[#5B4FE9] hover:underline font-bold flex items-center gap-1">
            Ver meus pedidos <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loadingCommerce ? (
          <p className="text-xs text-gray-400 py-4">Carregando serviços...</p>
        ) : orders.length === 0 && contracts.length === 0 ? (
          <div className="py-6 text-center text-gray-400">
            <CheckCircle2 className="w-8 h-8 text-green-500 mx-auto mb-2" />
            <p className="text-xs font-medium">Nenhum serviço solicitado até o momento.</p>
            <Link to="/solucoes" className="mt-2 inline-block text-xs text-[#5B4FE9] font-bold hover:underline">
              Conhecer soluções →
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {contracts.map((c) => {
              const st = statusLabels[c.status] || { label: c.status, color: 'text-gray-700', bg: 'bg-gray-100' };
              const checkoutUrl = c.status === 'activation_pending' ? c.activation_checkout_url : c.subscription_checkout_url;
              return (
                <div key={c.id} className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-slate-900 truncate">Plano {c.plan_name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.color} ${st.bg}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="text-sm font-black text-slate-900">
                      {formatCurrency(c.activation_amount_cents)} <span className="text-xs font-normal text-slate-500">ativação</span>
                    </p>
                    {c.monthly_amount_cents > 0 && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        + {formatCurrency(c.monthly_amount_cents)}/mês
                      </p>
                    )}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between items-center text-[11px]">
                    <span className="text-slate-500">{formatDate(c.created_at)}</span>
                    {checkoutUrl && (c.status === 'activation_pending' || c.status === 'subscription_pending') ? (
                      <a href={checkoutUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#5B4FE9] hover:underline">
                        Pagar agora <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <Link to="/painel/pedidos" className="text-slate-600 font-semibold hover:underline">
                        Ver pedido →
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}

            {orders.map((o) => {
              const st = statusLabels[o.status] || { label: o.status, color: 'text-gray-700', bg: 'bg-gray-100' };
              return (
                <div key={o.id} className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-black text-slate-900 truncate">
                        {o.service_name_snapshot || o.item_name}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${st.color} ${st.bg}`}>
                        {st.label}
                      </span>
                    </div>
                    {o.template_name_snapshot && (
                      <p className="text-[11px] font-medium text-[#5B4FE9] truncate mb-1">
                        Modelo: {o.template_name_snapshot} {o.plan_name_snapshot ? `(Plano ${o.plan_name_snapshot})` : ''}
                      </p>
                    )}
                    <p className="text-sm font-black text-slate-900">{formatCurrency(o.amount_cents)}</p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between items-center text-[11px]">
                    <span className="text-slate-500">{formatDate(o.created_at)}</span>
                    {o.checkout_url && o.status === 'payment_pending' ? (
                      <a href={o.checkout_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#5B4FE9] hover:underline">
                        Pagar agora <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <Link to="/painel/pedidos" className="text-slate-600 font-semibold hover:underline">
                        Ver pedido →
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Últimos lançamentos financeiros */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <RecentTransactionsWidget limit={5} />
      </section>
    </div>
  );
}
