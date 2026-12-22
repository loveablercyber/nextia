import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, CreditCard, Globe, Loader2, Lock, Sparkles, UserCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Seo from '../components/seo/Seo';
import AddonSelector from '../components/store/AddonSelector';
import PlanComparison, { PlanIncludedList } from '../components/store/PlanComparison';
import { useServiceCatalog } from '../hooks/useServiceCatalog';
import { useCommercialPlans } from '../hooks/useCommercialPlans';
import { readChosenTemplate } from '../hooks/useStoreProducts';
import { useAuth } from '../context/AuthContext';
import { ALL_OPTIONAL_FEATURES, type OptionalFeature } from '../data/templates';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

interface StoreDraftData {
  id: string;
  service_slug?: string;
  model_id: string;
  model_name?: string;
  model_cover?: string;
  plan_id?: string;
  optional_items?: string[] | string;
  snapshot_monthly_cents: number;
  snapshot_activation_cents: number;
}

interface CommercePreview {
  quoteId: string;
  expiresAt: string;
  oneTimeItems: Array<{ code: string; name: string; amountCents: number; billingCycle?: string }>;
  monthlyItems: Array<{ code: string; name: string; amountCents: number; billingCycle?: string }>;
  oneTimeTotalCents: number;
  monthlyTotalCents: number;
  billingCycle?: 'monthly' | 'annual';
  recurring?: {
    billingCycle: 'monthly' | 'annual';
    periodMonths: number;
    periodAmountCents: number;
    monthlyEquivalentCents: number;
  } | null;
  serviceSlug?: string;
  serviceName?: string;
  proposalId?: string | null;
}

const DIGITAL_SLUGS = ['sites', 'sites-prontos', 'landing-pages', 'lojas-virtuais', 'sistemas', 'nextia-bio'];

// Serviços em que a seção de add-ons da loja aparece no checkout.
const ADDON_SERVICE_SLUGS = ['sites-prontos', 'sites', 'lojas-virtuais', 'landing-pages'];
// Códigos de domínio são tratados à parte (campo de domínio), nunca como add-on.
const DOMAIN_ADDON_CODES = ['domain-registration', 'domain-connect'];

export default function CheckoutPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [comparePlans, setComparePlans] = useState(false);
  const services = useServiceCatalog();
  const plans = useCommercialPlans();

  const draftId = params.get('draft');
  const demoProjectKey = params.get('demo');
  const funnelSessionKey = params.get('funnel');
  const funnelAccessToken = funnelSessionKey ? sessionStorage.getItem(`nextia.funnel.token.${funnelSessionKey}`) : null;
  const linkedQuoteId = params.get('quote');
  const [draft, setDraft] = useState<StoreDraftData | null>(null);
  const [linkedQuote, setLinkedQuote] = useState<CommercePreview | null>(null);
  const [loadingDraft, setLoadingDraft] = useState<boolean>(Boolean(draftId || (linkedQuoteId && user)));
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<CommercePreview | null>(null);
  // Os catálogos (planos/serviços) chegam de forma assíncrona: sem esta
  // espera, um plano válido vindo da API (ex.: salão) redirecionava para
  // /solucoes antes de a lista carregar.
  const [catalogGraceElapsed, setCatalogGraceElapsed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCatalogGraceElapsed(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);
  const [domainRegistrationPriceCents, setDomainRegistrationPriceCents] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/catalog/addons', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Catálogo indisponível.'))))
      .then((data) => {
        if (!active) return;
        const domainAddon = Array.isArray(data.addons)
          ? data.addons.find((addon: { code?: string }) => addon.code === 'domain-registration')
          : null;
        if (domainAddon && Number.isInteger(Number(domainAddon.amount_cents))) {
          setDomainRegistrationPriceCents(Number(domainAddon.amount_cents));
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!draftId) return;
    fetch(`/api/commerce/store-drafts/${draftId}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Rascunho não encontrado.'))))
      .then((data) => {
        if (data.draft) setDraft(data.draft);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Falha ao carregar rascunho de contratação.');
      })
      .finally(() => setLoadingDraft(false));
  }, [draftId]);

  useEffect(() => {
    if (!linkedQuoteId) return;
    if (!user) return;
    fetch(`/api/commerce/pricing-quotes/${linkedQuoteId}`, { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Cotacao da proposta nao encontrada.');
        setLinkedQuote(data);
        setPreview(data);
      })
      .catch((quoteError) => setError(quoteError instanceof Error ? quoteError.message : 'Falha ao carregar proposta.'))
      .finally(() => setLoadingDraft(false));
  }, [linkedQuoteId, user]);

  const service = useMemo(() => services.find((item: { slug: string }) => item.slug === params.get('service')), [params, services]);
  const plan = useMemo(() => plans.find((item) => item.id === params.get('plan') && item.price > 0), [params, plans]);
  const checkoutPlanId = params.get('plan') || draft?.plan_id || '';

  const selection = useMemo(() => {
    if (linkedQuote) {
      return {
        id: linkedQuote.quoteId,
        slug: linkedQuote.serviceSlug || 'servico',
        name: linkedQuote.serviceName || 'Proposta Nextia',
        summary: 'Condicoes comerciais aprovadas e vinculadas a sua conta.',
        price: linkedQuote.monthlyTotalCents / 100,
        activationFee: linkedQuote.oneTimeTotalCents / 100,
        recurring: linkedQuote.monthlyTotalCents > 0,
        optionals: [] as OptionalFeature[],
        benefits: linkedQuote.oneTimeItems.concat(linkedQuote.monthlyItems).map((item) => item.name),
        path: '/painel',
        kind: 'proposal' as const,
      };
    }
    if (draft) {
      let optionIds: string[] = [];
      try {
        if (Array.isArray(draft.optional_items)) {
          optionIds = draft.optional_items;
        } else if (typeof draft.optional_items === 'string') {
          optionIds = JSON.parse(draft.optional_items);
        }
      } catch {
        optionIds = [];
      }

      const selectedOptionals = ALL_OPTIONAL_FEATURES.filter((opt) => optionIds.includes(opt.id));

      return {
        id: draft.id,
        slug: draft.service_slug || 'lojas-virtuais',
        name: `Loja Virtual — ${draft.model_name || 'Personalizada'}`,
        summary: `Contratação com Modelo ${draft.model_name || 'selecionado'} e configuração completa pela Nextia.`,
        price: draft.snapshot_monthly_cents / 100,
        activationFee: draft.snapshot_activation_cents / 100,
        recurring: draft.snapshot_monthly_cents > 0,
        optionals: selectedOptionals,
        benefits: [
          `Modelo: ${draft.model_name || 'Selecionado'}`,
          'Configuração inicial e personalização',
          'Checkout transparente e pagamentos',
          'Gestão de pedidos e catálogo',
        ],
        path: '/lojas-virtuais',
        kind: 'draft' as const,
      };
    }
    if (service) {
      return {
        id: service.slug,
        slug: service.slug,
        name: service.name,
        summary: service.summary,
        price: service.price || 0,
        activationFee: 0,
        recurring: service.recurring === true,
        optionals: [] as OptionalFeature[],
        benefits: service.benefits,
        path: `/${service.slug}`,
        kind: 'service' as const,
      };
    }
    if (plan) {
      return {
        id: plan.id,
        slug: 'planos',
        name: plan.name,
        summary: plan.subtitle,
        price: plan.price,
        activationFee: plan.activationFee,
        recurring: true,
        optionals: [] as OptionalFeature[],
        benefits: plan.features,
        path: '/planos',
        kind: 'plan' as const,
      };
    }
    return null;
  }, [draft, linkedQuote, service, plan]);

  const isDigital = useMemo(() => {
    if (!selection) return false;
    if (selection.kind === 'proposal') return false;
    if (selection.kind === 'draft') return true;
    if (selection.kind === 'plan') {
      const serviceSlug = params.get('service') || (params.get('template') ? 'sites-prontos' : '');
      return DIGITAL_SLUGS.includes(serviceSlug);
    }
    return DIGITAL_SLUGS.includes(selection.slug);
  }, [params, selection]);

  const [domain, setDomain] = useState(() => params.get('domain') || '');
  const [domainMode, setDomainMode] = useState<'subdomain' | 'register' | 'connect'>(() => {
    const modeParam = params.get('domainMode') || '';
    if ((params.get('service') || '') === 'nextia-bio') {
      if (modeParam === 'register') return 'register';
      if (modeParam === 'transfer') return 'connect';
      if (modeParam === 'connect' && (params.get('domain') || '').toLowerCase().endsWith('.nextia.dev.br')) return 'subdomain';
      if (!modeParam) return 'subdomain';
      return 'connect';
    }
    return ['connect', 'transfer'].includes(modeParam) ? 'connect' : 'register';
  });
  const [subdomainSlug, setSubdomainSlug] = useState<string>(() => {
    const raw = (params.get('domain') || '').toLowerCase();
    return raw.endsWith('.nextia.dev.br') ? raw.slice(0, -'.nextia.dev.br'.length).replace(/[^a-z0-9-]/g, '') : '';
  });
  const isNextiaBio = isDigital && selection?.slug === 'nextia-bio';
  const effectiveDomain = isNextiaBio && domainMode === 'subdomain'
    ? `${subdomainSlug.trim()}.nextia.dev.br`
    : domain.trim();
  const domainReady = isNextiaBio && domainMode === 'subdomain'
    ? subdomainSlug.trim().length >= 2
    : domain.trim().length >= 4;
  const [notes, setNotes] = useState('');
  const [accepted, setAccepted] = useState(false);
  // Add-ons da loja: pré-marcados com os codes de ?options= (sem os de domínio).
  const [selectedAddonCodes, setSelectedAddonCodes] = useState<string[]>(() =>
    Array.from(new Set((params.get('options') || '').split(',').map((code) => code.trim()).filter(Boolean))).filter(
      (code) => !DOMAIN_ADDON_CODES.includes(code),
    ),
  );
  const chosenTemplate = useMemo(() => readChosenTemplate(), []);
  const [loading, setLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const returnStatus = params.get('status');

  // Slug comercial efetivo (mesma regra do preview) e visibilidade dos add-ons.
  const effectiveServiceSlug = selection
    ? selection.kind === 'draft'
      ? (draft?.service_slug || 'lojas-virtuais')
      : selection.kind === 'plan'
        ? (params.get('service') || 'sites-prontos')
        : selection.slug
    : '';
  const showAddonSection = Boolean(
    selection &&
      !linkedQuote &&
      selection.kind !== 'draft' &&
      selection.kind !== 'proposal' &&
      (ADDON_SERVICE_SLUGS.includes(effectiveServiceSlug) || params.get('plan') || selection.kind === 'plan'),
  );
  const mergedAddonCodes = Array.from(new Set(selectedAddonCodes)).filter((code) => !DOMAIN_ADDON_CODES.includes(code));
  const addonCodesKey = mergedAddonCodes.join(',');

  const createPreview = async () => {
    if (!selection) throw new Error('Seleção comercial inválida.');
    if (linkedQuote) return linkedQuote;
    const serviceSlug = effectiveServiceSlug;
    if (!serviceSlug) throw new Error('Escolha o serviço relacionado a este plano antes de continuar.');
    const response = await fetch('/api/commerce/preview', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceSlug,
        billingCycle: params.get('billing') === 'annual' ? 'annual' : 'monthly',
        planId: selection.kind === 'draft' ? draft?.plan_id : selection.kind === 'plan' ? selection.id : params.get('plan'),
        templateId: selection.kind === 'draft' ? draft?.model_id : params.get('template') || chosenTemplate?.templateSlug,
        draftId: selection.kind === 'draft' ? selection.id : undefined,
        addonCodes: selection.kind === 'draft' ? undefined : mergedAddonCodes,
        domain: isDigital && domainReady ? { name: effectiveDomain, mode: domainMode === 'subdomain' ? 'connect' : domainMode } : undefined,
        demoProjectKey: demoProjectKey || undefined,
        funnelSessionKey: funnelSessionKey || undefined,
        funnelAccessToken: funnelAccessToken || undefined,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      const errMessage = data.incidentId
        ? `${data.error || 'Não foi possível calcular a contratação.'} (Protocolo: ${data.incidentId})`
        : data.error || 'Não foi possível calcular a contratação.';
      throw new Error(errMessage);
    }
    setError('');
    setPreview(data);
    return data as CommercePreview;
  };

  useEffect(() => {
    let active = true;
    if (linkedQuoteId || !selection || (isDigital && !domainReady)) {
      const resetTimer = window.setTimeout(() => {
        if (active) setPreview(null);
      }, 0);
      return () => {
        active = false;
        window.clearTimeout(resetTimer);
      };
    }
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      createPreview()
        .then((data) => {
          if (active) setPreview(data);
        })
        .catch((previewError) => {
          if (active) {
            setPreview(null);
            setError(previewError instanceof Error ? previewError.message : 'Falha ao calcular contratação.');
          }
        })
        .finally(() => {
          if (active) setPreviewLoading(false);
        });
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // createPreview is intentionally driven by primitive commercial selections.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addonCodesKey, demoProjectKey, domain, domainMode, draft?.id, funnelAccessToken, funnelSessionKey, isDigital, linkedQuoteId, selection?.id, selection?.kind, subdomainSlug]);

  if (loadingDraft) {
    return (
      <main className="min-h-[70vh] bg-[#F4F8FC] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#1677FF]" />
      </main>
    );
  }

  if (linkedQuoteId && !user) {
    const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  if (!selection && !returnStatus) {
    if (error) {
      return <main className="min-h-[70vh] bg-[#F4F8FC] px-5 pt-32"><div role="alert" className="mx-auto max-w-xl border border-red-200 bg-white p-6 text-red-700">{error}</div></main>;
    }
    if (!catalogGraceElapsed) {
      return (
        <main className="min-h-[70vh] bg-[#F4F8FC] flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#1677FF]" />
        </main>
      );
    }
    return <Navigate to="/solucoes" replace />;
  }
  if (returnStatus) {
    return (
      <main className="min-h-[70vh] bg-[#F4F8FC] px-5 pb-20 pt-32">
        <Seo title="Status da contratação" description="Acompanhe o status da sua contratação Nextia." noindex />
        <div className="mx-auto max-w-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Check className="mx-auto h-12 w-12 text-[#1677FF]" />
          <h1 className="mt-5 text-3xl font-black">Pedido recebido</h1>
          <p className="mt-4 text-lg leading-8 text-slate-600">
            {returnStatus === 'failure'
              ? 'O pagamento não foi concluído. Você pode tentar novamente em Meus pedidos.'
              : 'O Mercado Pago está processando o retorno. O status será atualizado automaticamente.'}
          </p>
          <Link to="/painel/pedidos" className="mt-8 inline-flex min-h-12 items-center rounded-lg bg-[#1677FF] px-6 text-base font-bold text-white">
            Acompanhar pedido
          </Link>
        </div>
      </main>
    );
  }

  const submit = async () => {
    if (isDigital && !domainReady) {
      setError(isNextiaBio && domainMode === 'subdomain'
        ? 'Por favor, informe o nome do subdomínio Nextia desejado (ex: suaempresa).'
        : 'Por favor, informe o domínio desejado para a configuração do seu projeto digital.');
      return;
    }
    if (!accepted) {
      setError('Confirme os termos da contratação para continuar.');
      return;
    }

    // Se o usuário não está logado, encaminha para cadastro preservando a URL de checkout
    if (!user) {
      const currentFullUrl = `${location.pathname}${location.search}`;
      navigate(`/cadastro?redirect=${encodeURIComponent(currentFullUrl)}${draftId ? `&draft=${draftId}` : ''}`);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const activePreview = preview && new Date(preview.expiresAt).getTime() > Date.now() ? preview : await createPreview();
      const storageKey = `nextia.checkout.idempotency.${activePreview.quoteId}`;
      const idempotencyKey = window.sessionStorage.getItem(storageKey) || crypto.randomUUID();
      window.sessionStorage.setItem(storageKey, idempotencyKey);
      const response = await fetch('/api/commerce/orders', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ quoteId: activePreview.quoteId, notes, addonCodes: selection?.kind === 'draft' ? undefined : mergedAddonCodes }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível iniciar a contratação.');
      // Vai direto ao pagamento no Mercado Pago; sem link, cai em Meus pedidos.
      if (data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      navigate(`/painel/pedidos?success=1&orderId=${encodeURIComponent(data.orderId || '')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao iniciar contratação.');
      setLoading(false);
    }
  };

  const currentFullUrl = `${location.pathname}${location.search}`;
  const domainRegistrationItem = preview?.oneTimeItems.find((item) => item.code === 'domain-registration');
  const effectiveDomainRegistrationPriceCents = domainRegistrationItem?.amountCents ?? domainRegistrationPriceCents;
  const domainRegistrationPrice = effectiveDomainRegistrationPriceCents !== null
    ? money.format(effectiveDomainRegistrationPriceCents / 100)
    : 'valor vigente no catálogo';
  const nonDomainOneTimeItems = preview?.oneTimeItems.filter((item) => !['domain-registration', 'domain-connect'].includes(item.code));

  return (
    <main className="min-h-screen bg-[#F4F8FC] px-5 pb-20 pt-28 sm:px-8">
      <Seo title={`Contratar ${selection!.name}`} description={`Checkout seguro para contratar ${selection!.name} com a Nextia.`} path={`/checkout?${selection!.kind}=${selection!.id}`} noindex />
      <div className="mx-auto max-w-5xl">
        <Link to={selection!.path} className="inline-flex min-h-11 items-center gap-2 text-base font-bold text-slate-600">
          <ArrowLeft className="h-5 w-5" /> Voltar
        </Link>
        <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_.75fr]">
          <section className="border border-slate-200 bg-white p-6 sm:p-8">
            <p className="text-base font-bold text-[#1677FF]">Finalizar contratação</p>
            <h1 className="mt-2 text-3xl font-black">{selection!.name}</h1>
            <p className="mt-4 text-lg leading-8 text-slate-600">{selection!.summary}</p>

            {/* O que está incluso no plano contratado + comparativo (Antonio 22/12) */}
            {checkoutPlanId && (
              <div className="mt-6">
                <PlanIncludedList planId={checkoutPlanId} />
                <button
                  type="button"
                  onClick={() => setComparePlans((open) => !open)}
                  aria-expanded={comparePlans}
                  className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#7b2ff7] px-6 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
                >
                  {comparePlans ? 'Esconder comparação de planos' : 'Comparar todos os planos'}
                </button>
                {comparePlans && (
                  <div className="mt-4">
                    <PlanComparison hideCtas title="Diferença entre os planos" />
                  </div>
                )}
              </div>
            )}

            {/* User Login/Registration Banner if unauthenticated */}
            {!user && (
              <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900 flex items-start gap-3">
                <UserCheck className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-bold">Identificação necessária para concluir o pedido</p>
                  <p className="mt-1 text-amber-800">
                    Você ainda não está conectado. Ao avançar, sua conta será criada/autenticada automaticamente para vincular o pedido.
                  </p>
                  <div className="mt-3 flex gap-3">
                    <Link
                      to={`/cadastro?redirect=${encodeURIComponent(currentFullUrl)}${draftId ? `&draft=${draftId}` : ''}`}
                      className="font-bold text-[#1677FF] hover:underline"
                    >
                      Criar conta →
                    </Link>
                    <Link
                      to={`/login?redirect=${encodeURIComponent(currentFullUrl)}`}
                      className="font-bold text-slate-700 hover:underline"
                    >
                      Já tenho conta (Entrar)
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* Optional Items Section if draft has optionals */}
            {selection!.kind === 'draft' && selection!.optionals.length > 0 && (
              <div className="mt-6 rounded-lg border border-[#1677FF]/20 bg-[#EAF3FF]/40 p-5">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#1677FF]" />
                  Recursos Opcionais Selecionados ({selection!.optionals.length})
                </h3>
                <ul className="mt-3 divide-y divide-slate-200/80">
                  {selection!.optionals.map((opt) => (
                    <li key={opt.id} className="py-2.5 flex justify-between items-center text-sm gap-2">
                      <div>
                        <p className="font-bold text-slate-800">{opt.name}</p>
                        <p className="text-xs text-slate-500">{opt.description}</p>
                      </div>
                      <div className="font-bold text-[#1677FF] text-right whitespace-nowrap ml-3">
                        {opt.monthlyPrice > 0 ? `+ ${money.format(opt.monthlyPrice)}/mês` : `+ ${money.format(opt.oneTimePrice)} taxa única`}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Modelo escolhido na vitrine (segue para a criação do site) */}
            {chosenTemplate && selection!.kind !== 'draft' && (
              <p className="mt-6 rounded-lg border border-violet-200 bg-violet-50 p-4 text-base font-semibold text-violet-900">
                Modelo escolhido: <strong>{chosenTemplate.templateSlug}</strong> — seu site nasce com este visual.
              </p>
            )}

            {/* Add-ons da loja (sites/planos): o servidor recalcula o preview */}
            {showAddonSection && (
              <div className="mt-6">
                <AddonSelector
                  selectedCodes={selectedAddonCodes}
                  onChange={setSelectedAddonCodes}
                  baseMonthlyCents={Math.round((selection!.price || 0) * 100)}
                  baseActivationCents={Math.round((selection!.activationFee || 0) * 100)}
                />
              </div>
            )}

            {/* Field for Domain on Digital Services */}
            {isDigital && (
              <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-5">
                <label htmlFor="checkout-domain" className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Globe className="h-5 w-5 text-[#1677FF]" />
                  Domínio para configuração <span className="text-xs text-red-500 font-normal">(obrigatório)</span>
                </label>
                <p className="mt-1 text-sm text-slate-600">
                  {isNextiaBio
                    ? 'Escolha entre o subdomínio grátis da Nextia ou um domínio próprio para a sua página.'
                    : 'Informe o domínio onde seu site ou sistema será hospedado (ex: <code>meusite.com.br</code> ou <code>loja.com.br</code>).'}
                </p>
                {isNextiaBio && domainMode === 'subdomain' ? (
                  <div className="mt-3 flex items-center overflow-hidden rounded border border-slate-300 bg-white focus-within:border-[#1677FF]">
                    <input
                      id="checkout-domain"
                      type="text"
                      value={subdomainSlug}
                      onChange={(e) => setSubdomainSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                      placeholder="nomedasuaempresa"
                      aria-label="Nome do subdomínio Nextia"
                      className="flex-1 p-3 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                    />
                    <span className="border-l border-slate-200 bg-slate-100 px-4 py-3 text-base font-bold text-slate-700">
                      .nextia.dev.br
                    </span>
                  </div>
                ) : (
                  <input
                    id="checkout-domain"
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="ex: meusite.com.br"
                    className="mt-3 w-full rounded border border-slate-300 bg-white p-3 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#1677FF] focus:outline-none"
                  />
                )}
                <fieldset className="mt-4 grid gap-3 sm:grid-cols-2">
                  <legend className="sr-only">Forma de uso do domínio</legend>
                  {isNextiaBio && (
                    <label className={`cursor-pointer rounded border p-3 text-sm ${domainMode === 'subdomain' ? 'border-[#1677FF] bg-blue-50 text-blue-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                      <input
                        className="mr-2 accent-[#1677FF]"
                        type="radio"
                        name="domain-mode"
                        checked={domainMode === 'subdomain'}
                        onChange={() => {
                          setDomainMode('subdomain');
                          const lower = domain.trim().toLowerCase();
                          if (lower.endsWith('.nextia.dev.br') && !subdomainSlug) {
                            setSubdomainSlug(lower.slice(0, -'.nextia.dev.br'.length).replace(/[^a-z0-9-]/g, ''));
                          }
                        }}
                      />
                      Subdomínio Nextia (grátis)
                    </label>
                  )}
                  <label className={`cursor-pointer rounded border p-3 text-sm ${domainMode === 'register' ? 'border-[#1677FF] bg-blue-50 text-blue-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                    <input
                      className="mr-2 accent-[#1677FF]"
                      type="radio"
                      name="domain-mode"
                      checked={domainMode === 'register'}
                      onChange={() => {
                        setDomainMode('register');
                        if (domain.trim().toLowerCase().endsWith('.nextia.dev.br')) setDomain('');
                      }}
                    />
                    Registrar domínio (+ {domainRegistrationPrice})
                  </label>
                  <label className={`cursor-pointer rounded border p-3 text-sm ${domainMode === 'connect' ? 'border-[#1677FF] bg-blue-50 text-blue-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                    <input
                      className="mr-2 accent-[#1677FF]"
                      type="radio"
                      name="domain-mode"
                      checked={domainMode === 'connect'}
                      onChange={() => {
                        setDomainMode('connect');
                        if (domain.trim().toLowerCase().endsWith('.nextia.dev.br')) setDomain('');
                      }}
                    />
                    Conectar domínio existente
                  </label>
                </fieldset>
              </div>
            )}

            {selection!.kind !== 'plan' && (
              <div className="mt-6">
                <label htmlFor="checkout-notes" className="text-base font-bold">
                  Observações para a equipe <span className="font-normal text-slate-500">(opcional)</span>
                </label>
                <textarea
                  id="checkout-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={2000}
                  rows={4}
                  className="mt-2 w-full rounded border border-slate-300 p-4 text-base"
                  placeholder="Informe contexto, prazo ou necessidade específica."
                />
              </div>
            )}

            <label className="mt-6 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
                className="mt-1 h-5 w-5 accent-[#1677FF]"
              />
              <span className="text-base leading-7 text-slate-700">
                Confirmo que li o escopo padrão e autorizo a criação do pedido. Valores adicionais dependerão de aprovação.
              </span>
            </label>

            {error && (
              <div role="alert" className="mt-5 flex gap-2 border border-red-200 bg-red-50 p-4 text-base text-red-700">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                {error}
              </div>
            )}
          </section>

          <aside className="h-max border-t-4 border-[#D6A84B] bg-[#07162B] p-6 text-white sm:p-8">
            <h2 className="text-xl font-black">Resumo do Pedido</h2>

            <div className="mt-6 border-y border-white/15 py-5 space-y-4">
              {previewLoading && <p className="flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Calculando valores...</p>}
              {isDigital && effectiveDomain && (
                <div className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 p-3">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-cyan-100">{isNextiaBio && domainMode === 'subdomain' ? 'Subdomínio Nextia' : domainMode === 'register' ? 'Registro de domínio' : 'Conectar domínio existente'}</span>
                    <strong>{domainMode === 'register' ? `${domainRegistrationPrice}/ano` : money.format(0)}</strong>
                  </div>
                  <p className="mt-1 break-all text-xs font-semibold text-white">{effectiveDomain.toLowerCase()}</p>
                  <p className="mt-1 text-xs text-cyan-100/80">{isNextiaBio && domainMode === 'subdomain' ? 'Subdomínio gratuito da Nextia, sem custo adicional.' : domainMode === 'register' ? 'Registro válido por 1 ano.' : 'Sem cobrança de registro para um domínio que já pertence a você.'}</p>
                </div>
              )}
              {nonDomainOneTimeItems?.map((item) => (
                <div key={`once-${item.code}`} className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-300">{item.name}</span><strong>{money.format(item.amountCents / 100)}</strong>
                </div>
              ))}
              {preview?.oneTimeTotalCents ? (
                <div><p className="text-sm text-slate-300">Total inicial</p><p className="text-2xl font-black text-[#D6A84B]">{money.format(preview.oneTimeTotalCents / 100)}</p></div>
              ) : null}
              {preview?.monthlyItems.map((item) => (
                <div key={`monthly-${item.code}`} className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-300">{item.name}</span><strong>{money.format(item.amountCents / 100)}{item.billingCycle === 'annual' ? '/ano' : '/mês'}</strong>
                </div>
              ))}
              {preview?.monthlyTotalCents ? (
                <div>
                  <p className="text-sm text-slate-300">{preview.billingCycle === 'annual' ? 'Total anual (equivale a)' : 'Total mensal'}</p>
                  <p className="text-3xl font-black">{money.format(preview.monthlyTotalCents / 100)}<span className="text-base font-semibold text-slate-300">/mês</span></p>
                  {preview.billingCycle === 'annual' && preview.recurring ? (
                    <p className="mt-1 text-sm text-slate-300">Cobrança anual de {money.format(preview.recurring.periodAmountCents / 100)} (12 × {money.format(preview.recurring.monthlyEquivalentCents / 100)}), autorizada após o pagamento da ativação.</p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <ul className="mt-6 space-y-3">
              {selection!.benefits.map((item: string) => (
                <li key={item} className="flex gap-2 text-base">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#35B7FF]" />
                  {item}
                </li>
              ))}
            </ul>

            <button
              onClick={submit}
              disabled={loading || previewLoading}
              className="mt-8 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-lg bg-[#1677FF] px-5 text-lg font-bold disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />}
              {loading
                ? 'Preparando pagamento...'
                : !preview
                  ? 'Recalcular e continuar'
                  : !user
                  ? 'Entrar / Cadastrar para pagar'
                  : selection!.recurring
                      ? 'Continuar para assinatura'
                      : 'Continuar para pagamento'}
            </button>
            <p className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-300">
              <Lock className="h-4 w-4" /> Pagamento processado pelo Mercado Pago
            </p>
          </aside>
        </div>
      </div>
    </main>
  );
}
