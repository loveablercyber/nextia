import { useEffect, useMemo, useState } from 'react';
import { storePhoto } from '../../data/storePhotos';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  ChevronDown,
  Gift,
  Globe,
  Headset,
  Heart,
  Info,
  LayoutTemplate,
  Link2,
  MapPin,
  Package,
  PenTool,
  Printer,
  Share2,
  ShieldCheck,
  Star,
  Shirt,
  Truck,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import NiaBubble from '../../components/store/NiaBubble';
import ProductConfigurator from '../../components/store/ProductConfigurator';
import LogoBriefingFlow from '../../components/store/LogoBriefingFlow';
import GoogleProfileFlow from '../../components/store/GoogleProfileFlow';
import AddonSelector from '../../components/store/AddonSelector';
import PlanComparison from '../../components/store/PlanComparison';
import TemplateGallery from '../../components/store/TemplateGallery';
import {
  PREMIUM_MODE_INSTALL,
  PREMIUM_MODE_LICENSE_ONLY,
  PREMIUM_NOT_INCLUDED,
  PREMIUM_FLOW_STEPS,
  PREMIUM_DEMO_NOTE,
  PREMIUM_REFUND_NOTE,
  findPremiumModel,
  isPremiumModel,
  fallbackTemplatesForSegment,
  findDigitalService,
  formatBRL,
  findFallbackTemplate,
  deliveryLabel,
  partnerWarrantyLabel,
  productionLabel,
  readStoredSegmentSlug,
  resolvePrice,
  storeItemFlow,
  storeSegmentSlug,
  type StoreItem,
  type StoreOrderDraft,
  type StoreTemplate,
} from '../../data/storeCatalog';
import { useCommercialPlans } from '../../hooks/useCommercialPlans';
import {
  beginTemplateDemo,
  fetchOwnService,
  readOrderDraft,
  saveChosenTemplate,
  saveOrderDraft,
  storeDemoHref,
  usePlansDetail,
  useStoreProduct,
  useStoreSegments,
} from '../../hooks/useStoreProducts';
import { useAuth } from '../../context/AuthContext';
import OwnServiceDetail from './OwnServiceDetail';

/** Serviços de site: ganham modelos por segmento, add-ons e comparativo. */
const SITE_SERVICE_SLUGS = ['salao-agendamento', 'site-start', 'site-pro', 'site-business'];

const ICONS = {
  calendar: CalendarCheck,
  link: Link2,
  globe: Globe,
  'map-pin': MapPin,
  'pen-tool': PenTool,
  wrench: Wrench,
  printer: Printer,
  shirt: Shirt,
  layout: LayoutTemplate,
  package: Package,
  'share-2': Share2,
  clapperboard: Package,
  'layout-grid': LayoutTemplate,
  youtube: Package,
  'message-circle': Package,
  bot: Package,
  megaphone: Package,
  list: Package,
  'qr-code': Package,
  palette: PenTool,
  star: Package,
  search: Package,
  rocket: Package,
  'shopping-bag': Package,
  gauge: Package,
  'bell-ring': Package,
  calculator: Package,
} as const;

const FAVORITES_KEY = 'nextia.store.favorites';

function readFavorites(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FAVORITES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function ReviewsSection({ item }: { item: StoreItem }) {
  const reviews = item.reviews || [];
  if (!item.ratings && reviews.length === 0) return null;
  return (
    <section className="mt-8" aria-label="Avaliações de clientes">
      <h2 className="flex flex-wrap items-center gap-2 text-2xl font-black text-[#1D0B3D]">
        Avaliações
        {item.avgRating ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-base font-black text-amber-900">
            <Star className="h-5 w-5 fill-amber-500 text-amber-500" aria-hidden="true" />
            {item.avgRating.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            <span className="font-bold">({item.ratings} {item.ratings === 1 ? 'avaliação' : 'avaliações'})</span>
          </span>
        ) : null}
      </h2>
      <div className="mt-4 space-y-3">
        {reviews.map((review, index) => (
          <article key={index} className="rounded-2xl border border-violet-100 bg-[#FBF9FF] p-4">
            <p className="flex items-center gap-1" aria-label={`${review.rating} de 5 estrelas`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-6 w-6 ${star <= review.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
                  aria-hidden="true"
                />
              ))}
            </p>
            {review.comment && <p className="mt-2 text-lg leading-7 text-slate-700">“{review.comment}”</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

export default function StoreItemPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const plans = useCommercialPlans();
  const { user } = useAuth();
  const localItem = slug ? findDigitalService(slug) : undefined;
  const premiumItem = slug ? findPremiumModel(slug) : undefined;
  const { product: apiItem, loading: apiLoading, error: apiError } = useStoreProduct(localItem ? undefined : slug);
  // B-08: quem decide se é serviço próprio é a API (serviço novo do Admin
  // abre; serviço desligado responde 404 e não abre pelo fallback local).
  const [ownServiceState, setOwnServiceState] = useState<'loading' | 'found' | 'absent'>(localItem || premiumItem || !slug ? 'absent' : 'loading');
  useEffect(() => {
    if (!slug || localItem || premiumItem) { setOwnServiceState('absent'); return; }
    const controller = new AbortController();
    setOwnServiceState('loading');
    fetchOwnService(slug, controller.signal)
      .then((result) => setOwnServiceState(result.service ? 'found' : 'absent'))
      .catch(() => setOwnServiceState('absent'));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  const item: StoreItem | undefined = localItem || apiItem || (apiError && slug ? findPremiumModel(slug) : undefined);
  const { segments } = useStoreSegments();
  const { detail: plansDetail } = usePlansDetail();

  const [favorite, setFavorite] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [segmentSlug, setSegmentSlug] = useState<string>(() => readStoredSegmentSlug());
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('pro');
  const [chosenTemplate, setChosenTemplate] = useState<StoreTemplate | null>(null);
  const [premiumMode, setPremiumMode] = useState<'com-instalacao' | 'so-modelo'>('com-instalacao');

  const segment = segments.find((entry) => entry.slug === segmentSlug) || segments[0];
  const notice = (location.state as { notice?: string } | null)?.notice;

  // Rascunho do configurador (volta de "Voltar e ajustar" no pedido).
  const initialDraft = useMemo<StoreOrderDraft | null>(() => {
    const draft = readOrderDraft();
    return draft && draft.slug === slug ? draft : null;
  }, [slug]);

  useEffect(() => {
    storeSegmentSlug(segmentSlug);
  }, [segmentSlug]);

  useEffect(() => {
    if (!item) return;
    setSelectedPlanId(item.slug === 'salao-agendamento' ? 'salao' : item.planId || 'pro');
  }, [item]);

  useEffect(() => {
    if (!segment) return;
    setChosenTemplate((current) =>
      current && current.segmentSlug === segment.slug ? current : findFallbackTemplate(segment.templateSlug) || fallbackTemplatesForSegment(segment.slug)[0] || null,
    );
  }, [segment]);

  useEffect(() => {
    if (!slug) return;
    setFavorite(readFavorites().includes(slug));
    if (!user) return;
    // Logado: favorito mora na conta (B1); local é só do visitante.
    fetch('/api/store/my-favorites', { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { favorites?: string[] } | null) => {
        if (data?.favorites) setFavorite(data.favorites.includes(slug));
      })
      .catch(() => undefined);
  }, [slug, user]);

  function toggleFavorite() {
    if (!slug) return;
    const current = readFavorites();
    const next = current.includes(slug) ? current.filter((entry) => entry !== slug) : [...current, slug];
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch {
      // sem persistência disponível: mantém só o estado visual
    }
    setFavorite(next.includes(slug));
    if (user) {
      void fetch('/api/store/my-favorites', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productSlug: slug, favorite: next.includes(slug) }),
      }).catch(() => undefined);
    }
  }

  async function handleShare() {
    if (!item) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.name, text: item.shortDescription, url });
        return;
      }
      throw new Error('share-indisponivel');
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setShareFeedback('Link copiado!');
      } catch {
        setShareFeedback('Copie o link da barra do navegador.');
      }
      window.setTimeout(() => setShareFeedback(''), 3000);
    }
  }

  if (!localItem && (apiLoading || ownServiceState === 'loading')) {
    return (
      <StoreShell activeNav="loja" hideBottomNav hideFooter>
        <div className="w-full animate-pulse" aria-label="Carregando item">
          <div className="aspect-[4/3] w-full bg-violet-100 sm:aspect-[16/7]" />
          <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8 sm:px-6">
            <div className="h-8 w-2/3 rounded bg-violet-100" />
            <div className="h-5 w-full rounded bg-violet-50" />
            <div className="h-12 w-1/2 rounded bg-violet-100" />
          </div>
        </div>
      </StoreShell>
    );
  }

  if (slug && ownServiceState === 'found') {
    return <OwnServiceDetail slug={slug} />;
  }

  if (item && isPremiumModel(item)) {
    const prices = item.premiumPrices || {
      licenseSaleCents: item.priceCents || 0,
      installFeeCents: item.installFeeCents ?? 19900,
      withInstallCents: (item.priceCents || 0) + (item.installFeeCents ?? 19900),
    };
    const selectedTotal = premiumMode === 'com-instalacao' ? prices.withInstallCents : prices.licenseSaleCents;
    const orderPremium = () => {
      saveOrderDraft({
        slug: item.slug,
        selections: { modoCompra: premiumMode },
        quantity: 1,
        quote: {
          saleCents: selectedTotal,
          quantity: 1,
          purchaseMode: premiumMode,
          breakdown: premiumMode === 'com-instalacao'
            ? [
                { label: 'Modelo premium — licença Personal na sua conta TemplateMonster', amountCents: prices.licenseSaleCents },
                { label: 'Instalação e configuração Nextia', amountCents: prices.installFeeCents },
              ]
            : [{ label: 'Modelo premium — licença Personal na sua conta TemplateMonster', amountCents: prices.licenseSaleCents }],
          summary: [{ groupKey: 'modo-compra', groupLabel: 'Forma de compra', optionKey: premiumMode, label: premiumMode === 'com-instalacao' ? 'Modelo + instalação Nextia' : 'Só o modelo — na sua conta TemplateMonster' }],
        },
      });
      navigate(`/loja/${item.slug}/pedir`);
    };
    return (
      <StoreShell activeNav="loja" hideBottomNav hideFooter>
        <Seo title={`${item.name} — site pronto`} description={item.description} path={`/loja/${item.slug}`} />
        <div className="relative w-full">
          <img src={storePhoto(item.photoUrl)} alt={item.name} className="aspect-[4/3] w-full object-cover sm:aspect-[16/7]" />
          <Link to="/loja" aria-label="Voltar para a loja" className="absolute left-4 top-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#1D0B3D] shadow-lg transition hover:bg-violet-50">
            <ArrowLeft className="h-6 w-6" aria-hidden="true" />
          </Link>
          <span className="absolute bottom-4 left-4 rounded-full bg-[#7b2ff7] px-4 py-2 text-base font-black text-white shadow-lg">Modelo Premium · site pronto</span>
        </div>
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
          <h1 className="text-3xl font-black leading-tight text-[#1D0B3D] sm:text-4xl">{item.name}</h1>
          <p className="mt-4 text-lg leading-8 text-slate-700">{item.description}</p>

          <h2 className="mt-8 text-2xl font-black text-[#1D0B3D]">Como você quer comprar?</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2" role="radiogroup" aria-label="Forma de compra">
            <button
              type="button"
              role="radio"
              aria-checked={premiumMode === 'com-instalacao'}
              onClick={() => setPremiumMode('com-instalacao')}
              className={`rounded-3xl border-2 p-5 text-left transition ${premiumMode === 'com-instalacao' ? 'border-[#7b2ff7] bg-violet-50 shadow-lg shadow-violet-600/10' : 'border-slate-200 bg-white hover:border-violet-300'}`}
            >
              <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-sm font-black text-emerald-800">{PREMIUM_MODE_INSTALL.badge}</span>
              <span className="mt-3 block text-xl font-black text-[#1D0B3D]">{PREMIUM_MODE_INSTALL.title}</span>
              <span className="mt-2 block text-base leading-6 text-slate-600">{PREMIUM_MODE_INSTALL.description}</span>
              <span className="mt-4 block space-y-1 text-base font-semibold text-slate-700">
                <span className="flex justify-between"><span>Modelo (licença Personal na sua conta)</span><span>{formatBRL(prices.licenseSaleCents)}</span></span>
                <span className="flex justify-between"><span>Instalação e configuração</span><span>{formatBRL(prices.installFeeCents)}</span></span>
                <span className="flex justify-between border-t border-violet-200 pt-2 text-xl font-black text-[#7b2ff7]"><span>Total</span><span>{formatBRL(prices.withInstallCents)}</span></span>
              </span>
              <span className="mt-4 block space-y-1.5 text-base leading-6 text-slate-700">
                {PREMIUM_MODE_INSTALL.includes.map((entry) => (
                  <span key={entry} className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />{entry}</span>
                ))}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={premiumMode === 'so-modelo'}
              onClick={() => setPremiumMode('so-modelo')}
              className={`rounded-3xl border-2 p-5 text-left transition ${premiumMode === 'so-modelo' ? 'border-[#7b2ff7] bg-violet-50 shadow-lg shadow-violet-600/10' : 'border-slate-200 bg-white hover:border-violet-300'}`}
            >
              <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm font-black text-slate-700">{PREMIUM_MODE_LICENSE_ONLY.badge}</span>
              <span className="mt-3 block text-xl font-black text-[#1D0B3D]">{PREMIUM_MODE_LICENSE_ONLY.title}</span>
              <span className="mt-2 block text-base leading-6 text-slate-600">{PREMIUM_MODE_LICENSE_ONLY.description}</span>
              <span className="mt-4 block space-y-1 text-base font-semibold text-slate-700">
                <span className="flex justify-between"><span>Modelo (licença Personal na sua conta)</span><span>{formatBRL(prices.licenseSaleCents)}</span></span>
                <span className="flex justify-between border-t border-violet-200 pt-2 text-xl font-black text-[#7b2ff7]"><span>Total</span><span>{formatBRL(prices.licenseSaleCents)}</span></span>
              </span>
              <span className="mt-4 block space-y-1.5 text-base leading-6 text-slate-700">
                {PREMIUM_MODE_LICENSE_ONLY.includes.map((entry) => (
                  <span key={entry} className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />{entry}</span>
                ))}
                {PREMIUM_MODE_LICENSE_ONLY.excludes.map((entry) => (
                  <span key={entry} className="flex gap-2 text-slate-500"><X className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{entry}</span>
                ))}
              </span>
            </button>
          </div>

          <div className="mt-6 rounded-3xl border border-violet-200 bg-violet-50 p-5">
            <h2 className="text-xl font-black text-[#1D0B3D]">Como funciona, passo a passo</h2>
            <ol className="mt-3 space-y-2.5 text-lg leading-7 text-slate-700">
              {PREMIUM_FLOW_STEPS.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7b2ff7] text-base font-black text-white">{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-base leading-7 text-slate-600">{PREMIUM_DEMO_NOTE}</p>
            <p className="mt-2 text-base leading-7 text-slate-600">{PREMIUM_REFUND_NOTE}</p>
          </div>

          <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="text-xl font-black text-slate-800">O que não está incluso em nenhuma das formas</h2>
            <ul className="mt-3 space-y-2 text-lg leading-7 text-slate-700">
              {PREMIUM_NOT_INCLUDED.map((entry) => (
                <li key={entry} className="flex gap-2"><X className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" />{entry}</li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={orderPremium}
              className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-xl font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
            >
              Pedir agora · {formatBRL(selectedTotal)} <ArrowRight className="h-6 w-6" aria-hidden="true" />
            </button>
            <Link to="/loja/site-pro" className="inline-flex min-h-14 items-center justify-center rounded-full border-2 border-violet-200 px-6 text-xl font-black text-[#7b2ff7] transition hover:bg-violet-50">
              Ver planos de site
            </Link>
          </div>
          <ReviewsSection item={item} />
          <p className="mt-4 text-base leading-7 text-slate-500">
            Pagamento único na Nextia. A licença do modelo é comprada em seu nome, na sua conta TemplateMonster, logo após a
            confirmação do pagamento. Com instalação, seu site nasce em <strong>seunegocio.nextia.dev.br</strong> e você pode
            registrar seu domínio próprio (ex.: seunegocio.com.br) direto no painel, com SSL automático.
          </p>
        </div>
      </StoreShell>
    );
  }


  if (!item) {
    return (
      <StoreShell activeNav="loja">
        <Seo title="Item não encontrado" description="O item procurado não está na loja Nextia." path={`/loja/${slug || ''}`} noindex />
        <div className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:px-6">
          <p className="text-5xl" aria-hidden="true">🔍</p>
          <h1 className="mt-4 text-3xl font-black text-[#1D0B3D]">Este item não está na loja</h1>
          <p className="mt-3 text-lg leading-7 text-slate-600">Ele pode ter saído do catálogo ou o link está incompleto. Veja tudo o que está disponível agora:</p>
          <Link to="/loja" className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]">
            Voltar para a loja <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </StoreShell>
    );
  }

  const Icon = ICONS[item.icon] || Package;
  const price = resolvePrice(item, plans);
  const isProduct = item.kind === 'produto';
  // Avulsos (Google/logo) contratam no fluxo real do painel; sem login, passa pelo login com retorno.
  const activateHref = item.activateHref === '/painel/contratar' && !user
    ? `/login?redirect=${encodeURIComponent('/painel/contratar')}`
    : item.activateHref;
  const floatingBadge = isProduct ? '📦 Produção parceira' : item.badge;
  const isSiteService = !isProduct && SITE_SERVICE_SLUGS.includes(item.slug);
  // Fluxo por tipo de serviço: site tem demonstração de 7 dias; serviço
  // único (logo/Google) tem prévia própria e nunca mostra demo de site.
  const flow = storeItemFlow(item);
  const isOneOffService = flow === 'one-off-preview';
  const oneOffOrderHref = user
    ? `/painel/contratar?servico=${item.slug}`
    : `/login?redirect=${encodeURIComponent(`/painel/contratar?servico=${item.slug}`)}`;
  const flowAnchorId = item.slug === 'logo-profissional' ? 'fluxo-logo' : 'fluxo-google';
  function scrollToFlow() {
    document.getElementById(flowAnchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const selectedPlanColumn = plansDetail.columns.find((column) => column.id === selectedPlanId) || plansDetail.columns[0];

  function handleOrder(draft: StoreOrderDraft) {
    saveOrderDraft(draft);
    navigate(`/loja/${draft.slug}/pedir`);
  }

  function handleTrial() {
    if (chosenTemplate) navigate(beginTemplateDemo(chosenTemplate, selectedAddons));
    else navigate(storeDemoHref({ segmentSlug: segment?.slug, serviceSlug: slug, planId: selectedPlanId, addonCodes: selectedAddons }));
  }

  function handleContract() {
    if (chosenTemplate) saveChosenTemplate(chosenTemplate, selectedAddons);
    if (selectedPlanId === 'salao') {
      // Oferta de salões (R$ 49 + R$ 197): contratação pelo fluxo interno da
      // loja — cria a demonstração com o modelo escolhido e segue para o
      // checkout interno (resumo + add-ons + Mercado Pago).
      navigate(storeDemoHref({
        segmentSlug: segment?.slug,
        templateSlug: chosenTemplate?.slug,
        planId: 'salao',
        serviceSlug: slug,
        addonCodes: selectedAddons,
        mode: 'contratar',
      }));
      return;
    }
    const params = new URLSearchParams({ service: 'sites-prontos', plan: selectedPlanId });
    if (selectedAddons.length > 0) params.set('options', selectedAddons.join(','));
    if (chosenTemplate) params.set('template', chosenTemplate.slug);
    navigate(`/checkout?${params.toString()}`);
  }

  function scrollToConfigurator() {
    document.getElementById('configurador')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <StoreShell activeNav="loja" hideBottomNav hideFooter>
      <Seo title={`${item.name} | Loja Nextia`} description={item.shortDescription} path={`/loja/${item.slug}`} />

      {/* Foto full-bleed */}
      <div className="relative w-full">
        <img src={storePhoto(item.photoUrl)} alt={item.name} className="aspect-[4/3] w-full object-cover sm:aspect-[16/7] lg:aspect-[21/8]" />
        <div className="absolute left-4 top-4 flex gap-2 sm:left-6 lg:left-10">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#2A1454] shadow-lg transition hover:bg-violet-50"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
        <div className="absolute right-4 top-4 flex gap-2 sm:right-6 lg:right-10">
          <button
            type="button"
            onClick={toggleFavorite}
            aria-pressed={favorite}
            aria-label={favorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#2A1454] shadow-lg transition hover:bg-violet-50"
          >
            <Heart className={`h-6 w-6 ${favorite ? 'fill-pink-500 text-pink-500' : ''}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Compartilhar este item"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#2A1454] shadow-lg transition hover:bg-violet-50"
          >
            <Share2 className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
        {floatingBadge && (
          <span className="absolute bottom-8 left-4 rounded-2xl bg-[#7b2ff7] px-4 py-2.5 text-base font-black text-white shadow-xl sm:left-6 lg:left-10">
            {floatingBadge}
          </span>
        )}
        {shareFeedback && (
          <span className="absolute right-4 top-20 rounded-full bg-[#2A1454] px-4 py-2 text-sm font-bold text-white shadow-lg sm:right-6 lg:right-10" role="status">
            {shareFeedback}
          </span>
        )}
      </div>

      {/* Folha branca — bloco de leitura com largura confortável */}
      <div className="relative z-10 mx-auto -mt-6 w-full max-w-3xl rounded-t-[2rem] bg-white px-4 pb-40 pt-6 shadow-[0_-10px_40px_rgba(43,16,85,0.12)] sm:px-8 lg:pb-16">
        {notice && (
          <p className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-semibold text-amber-900" role="status">
            {notice}
          </p>
        )}
        <div className="flex items-start gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-violet-100 text-[#7b2ff7]" aria-hidden="true">
            <Icon className="h-9 w-9" />
          </span>
          <div>
            <h1 className="text-3xl font-black leading-tight text-[#1D0B3D] sm:text-4xl">{item.name}</h1>
            <p className="mt-1.5 text-lg leading-7 text-slate-600">{item.shortDescription}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 rounded-2xl bg-[#F6F1FF] px-4 py-3 text-base font-bold text-[#2A1454]">
          <span className="inline-flex items-center gap-2"><Zap className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" /> Ative na hora</span>
          <span className="inline-flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" /> Sem burocracia</span>
          <span className="inline-flex items-center gap-2"><Headset className="h-5 w-5 text-[#b5179e]" aria-hidden="true" /> Suporte real</span>
        </div>

        <p className="mt-6 text-center">
          <span className="text-5xl font-black text-[#7b2ff7] sm:text-6xl">{price.main}</span>
          {price.detail && <span className="ml-2 text-xl font-semibold text-slate-500">{price.detail}</span>}
        </p>
        {isProduct && typeof item.deliveryDays === 'number' && (
          <p className="mt-2 flex items-center justify-center gap-2 text-base font-semibold text-slate-600">
            <Truck className="h-5 w-5" aria-hidden="true" />
            Produzido por parceiro{productionLabel(item) ? ` · ${productionLabel(item)}` : ''} · {deliveryLabel(item)}
          </p>
        )}
        {isProduct && partnerWarrantyLabel(item) && (
          <p className="mt-1.5 flex items-center justify-center gap-2 text-base font-semibold text-emerald-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            {partnerWarrantyLabel(item)}
          </p>
        )}

        {flow === 'site-demo' && item.trialHref && (
          <div className="mt-6 flex flex-wrap items-center gap-4 rounded-3xl bg-[#EFE7FF] p-5">
            <Gift className="h-11 w-11 shrink-0 text-[#7b2ff7]" aria-hidden="true" />
            <p className="min-w-40 flex-1 text-xl font-black text-[#2A1454]">
              Teste grátis por <span className="text-[#7b2ff7]">7 dias!</span>
              <span className="block text-sm font-semibold text-slate-600">Sem compromisso, sem cartão.</span>
            </p>
            {isSiteService ? (
              <button type="button" onClick={handleTrial} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6]">
                <Zap className="h-5 w-5" aria-hidden="true" /> Testar agora
              </button>
            ) : (
              <Link to={item.trialHref} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6]">
                <Zap className="h-5 w-5" aria-hidden="true" /> Testar agora
              </Link>
            )}
          </div>
        )}

        {item.benefits.length > 0 && (
          <ul className="mt-7 space-y-3">
            {item.benefits.map((benefit) => (
              <li key={benefit} className="flex items-start gap-3 text-lg leading-7 text-slate-800">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#7b2ff7] text-white" aria-hidden="true">
                  <Check className="h-4 w-4" />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
        )}

        {isProduct && (
          <div id="configurador" className="mt-8 scroll-mt-6">
            <ProductConfigurator product={item} initialDraft={initialDraft} onOrder={handleOrder} />
          </div>
        )}

        {isSiteService && segment && (
          <div className="mt-8 space-y-6">
            <div>
              <h2 className="text-2xl font-black text-[#1D0B3D]">Para qual tipo de negócio?</h2>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Segmento do seu negócio">
                {segments.map((entry) => (
                  <button
                    key={entry.slug}
                    type="button"
                    role="tab"
                    aria-selected={entry.slug === segment.slug}
                    onClick={() => setSegmentSlug(entry.slug)}
                    className={`min-h-11 shrink-0 rounded-full px-4 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                      entry.slug === segment.slug ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'
                    }`}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </div>

            <TemplateGallery
              segment={segment}
              selectedAddonCodes={selectedAddons}
              selectedTemplateSlug={chosenTemplate?.slug}
              onSelectTemplate={setChosenTemplate}
            />

            <div>
              <h3 className="text-xl font-black text-[#1D0B3D]">Escolha o plano</h3>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Plano">
                {plansDetail.columns.map((column) => (
                  <button
                    key={column.id}
                    type="button"
                    role="radio"
                    aria-checked={selectedPlanId === column.id}
                    onClick={() => setSelectedPlanId(column.id)}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                      selectedPlanId === column.id ? 'border-[#7b2ff7] bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border-violet-200 bg-white text-[#4c1d95] hover:border-violet-400 hover:bg-violet-50'
                    }`}
                  >
                    {column.name}
                    {column.badge && <span className="text-xs font-black uppercase">{column.badge}</span>}
                  </button>
                ))}
              </div>
            </div>

            <AddonSelector
              selectedCodes={selectedAddons}
              onChange={setSelectedAddons}
              baseMonthlyCents={selectedPlanColumn?.monthlyCents}
              baseActivationCents={selectedPlanColumn?.activationCents}
            />

            <PlanComparison
              detail={plansDetail}
              selectedAddonCodes={selectedAddons}
              chosenTemplate={chosenTemplate}
              segmentSlug={segment.slug}
            />
          </div>
        )}

        {isOneOffService && item.slug === 'logo-profissional' && <LogoBriefingFlow orderHref={oneOffOrderHref} />}

        {isOneOffService && item.slug === 'google-meu-negocio' && <GoogleProfileFlow orderHref={oneOffOrderHref} />}

        {!isProduct && !isSiteService && !isOneOffService && (
          <div className="mt-8">
            <PlanComparison title="Quer um site completo? Compare os planos" segmentSlug={segment?.slug} />
          </div>
        )}

        {item.showCarolSolCase && (
          <div className="mt-7 rounded-3xl bg-gradient-to-br from-[#2A1454] to-[#6d28d9] p-6 text-white">
            <p className="text-sm font-black uppercase tracking-widest text-pink-200">Case real de beleza</p>
            <p className="mt-2 text-2xl font-black">CarolSol: salão, loja e academia online integrados</p>
            <p className="mt-2 text-base leading-7 text-white/85">
              A mesma estrutura de site com agendamento que o seu salão pode ter — criada pela Nextia para um ecossistema real de beleza.
            </p>
            <Link to="/loja/testar?servico=salao-agendamento&segmento=saloes&plano=salao" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-base font-black text-[#4c1d95] transition hover:bg-violet-50">
              Testar grátis por 7 dias <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        )}

        <div className="mt-7">
        <ReviewsSection item={item} />
          <NiaBubble
            message={
              isProduct
                ? `Oi! Sou a Nia. Posso te ajudar com prazos, quantidades e como funciona a entrega de ${item.name.toLowerCase()}. É só chamar!`
                : item.slug === 'logo-profissional'
                  ? 'Oi! Sou a Nia. Me conta o nome do seu negócio, o estilo e as cores que você gosta — eu monto a prévia dos conceitos da sua logo aqui mesmo, sem custo. É só preencher aqui em cima ou me chamar!'
                  : item.slug === 'google-meu-negocio'
                    ? 'Oi! Sou a Nia. Quer ver como seu negócio vai aparecer no Google? Preencha nome, categoria e bairro aqui em cima que eu te mostro a prévia do cartão, sem custo.'
                    : `Oi! Sou a Nia. Quer ver ${item.name.toLowerCase()} funcionando com o nome do seu negócio? Eu te mostro a demonstração gratuita em minutos.`
            }
          />
        </div>

        <details className="group mt-7 rounded-3xl border border-violet-100 bg-[#FBF9FF] p-5">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-lg font-black text-[#2A1454] [&::-webkit-details-marker]:hidden">
            <Info className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" />
            Sobre {isProduct ? 'o produto' : 'o serviço'}
            <ChevronDown className="ml-auto h-5 w-5 transition group-open:rotate-180" aria-hidden="true" />
          </summary>
          <p className="mt-3 text-base leading-7 text-slate-700">{item.description}</p>
          {isProduct && (
            <p className="mt-3 text-base leading-7 text-slate-700">
              Você pede e paga aqui na Nextia; a produção é feita por um parceiro selecionado e a entrega vai para o endereço que você informar. Acompanhe tudo em Meus Serviços.
            </p>
          )}
          {item.detailsHref && (
            <Link to={item.detailsHref} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-base font-bold text-[#7b2ff7] hover:underline">
              Ver detalhes completos <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </details>

        {/* CTAs inline no desktop */}
        <div className="mt-8 hidden gap-3 lg:flex">
          {isProduct ? (
            <button type="button" onClick={scrollToConfigurator} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]">
              <Zap className="h-5 w-5" aria-hidden="true" /> Montar meu pedido
            </button>
          ) : isSiteService ? (
            <>
              <button type="button" onClick={handleTrial} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 text-lg font-black text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700">
                Testar grátis 7 dias
              </button>
              <button type="button" onClick={handleContract} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]">
                <Zap className="h-5 w-5" aria-hidden="true" /> Contratar agora
              </button>
            </>
          ) : isOneOffService ? (
            <>
              <button type="button" onClick={scrollToFlow} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 text-lg font-black text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700">
                {item.slug === 'logo-profissional' ? 'Ver prévia grátis' : 'Ver prévia do perfil'}
              </button>
              <button type="button" onClick={scrollToFlow} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]">
                <Zap className="h-5 w-5" aria-hidden="true" /> {item.slug === 'logo-profissional' ? 'Pedir minha logo' : 'Ativar meu perfil'}
              </button>
            </>
          ) : (
            <>
              {item.trialHref && (
                <Link to={item.trialHref} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 text-lg font-black text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700">
                  Testar grátis
                </Link>
              )}
              {activateHref && (
                <Link to={activateHref} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]">
                  <Zap className="h-5 w-5" aria-hidden="true" /> Ativar agora
                </Link>
              )}
            </>
          )}
        </div>
      </div>

      {/* Barra de CTA fixa no mobile */}
      <div className="fixed inset-x-0 bottom-0 z-40 w-full border-t border-violet-100 bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        {isProduct ? (
          <button type="button" onClick={scrollToConfigurator} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25">
            <Zap className="h-5 w-5" aria-hidden="true" /> Montar meu pedido
          </button>
        ) : isSiteService ? (
          <div className="flex w-full gap-3">
            <button type="button" onClick={handleTrial} className="flex min-h-14 flex-1 items-center justify-center rounded-full bg-emerald-600 px-4 text-lg font-black text-white shadow-lg shadow-emerald-600/25">
              Testar grátis
            </button>
            <button type="button" onClick={handleContract} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-4 text-lg font-black text-white shadow-lg shadow-violet-600/25">
              <Zap className="h-5 w-5" aria-hidden="true" /> Contratar agora
            </button>
          </div>
        ) : isOneOffService ? (
          <div className="flex w-full gap-3">
            <button type="button" onClick={scrollToFlow} className="flex min-h-14 flex-1 items-center justify-center rounded-full bg-emerald-600 px-4 text-lg font-black text-white shadow-lg shadow-emerald-600/25">
              {item.slug === 'logo-profissional' ? 'Ver prévia grátis' : 'Ver prévia do perfil'}
            </button>
            <button type="button" onClick={scrollToFlow} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-4 text-lg font-black text-white shadow-lg shadow-violet-600/25">
              <Zap className="h-5 w-5" aria-hidden="true" /> {item.slug === 'logo-profissional' ? 'Pedir minha logo' : 'Ativar meu perfil'}
            </button>
          </div>
        ) : (
          <div className="flex w-full gap-3">
            {item.trialHref && (
              <Link to={item.trialHref} className="flex min-h-14 flex-1 items-center justify-center rounded-full bg-emerald-600 px-4 text-lg font-black text-white shadow-lg shadow-emerald-600/25">
                Testar grátis
              </Link>
            )}
            {activateHref && (
              <Link to={activateHref} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-4 text-lg font-black text-white shadow-lg shadow-violet-600/25">
                <Zap className="h-5 w-5" aria-hidden="true" /> Ativar agora
              </Link>
            )}
          </div>
        )}
      </div>
    </StoreShell>
  );
}
