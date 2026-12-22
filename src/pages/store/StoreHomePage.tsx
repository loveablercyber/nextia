import { useEffect, useMemo, useState } from 'react';
import { storePhoto } from '../../data/storePhotos';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  CalendarCheck,
  Dumbbell,
  Flower2,
  Gift,
  Hand,
  Headset,
  HeartPulse,
  MousePointerClick,
  PawPrint,
  Rocket,
  Scale,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import StoreCard from '../../components/store/StoreCard';
import TemplateGallery from '../../components/store/TemplateGallery';
import CardCarousel, { ScrollRow } from '../../components/store/CardCarousel';
import PlanComparison from '../../components/store/PlanComparison';
import {
  FALLBACK_PREMIUM_MODELS,
  isPremiumModel,
  STORE_CATEGORIES,
  digitalServices,
  fallbackTemplatesForSegment,
  findFallbackTemplate,
  formatBRL,
  readStoredSegmentSlug,
  storeSegmentSlug,
  type StoreSegment,
  type StoreTemplate,
} from '../../data/storeCatalog';
import { useCommercialPlans } from '../../hooks/useCommercialPlans';
import { beginTemplateDemo, fetchOwnServices, storeDemoHref, useStoreProducts, useStoreSegments } from '../../hooks/useStoreProducts';
import type { StoreItem } from '../../data/storeCatalog';

const SEGMENT_ICONS: Record<string, LucideIcon> = {
  scissors: Scissors,
  sparkles: Sparkles,
  hand: Hand,
  calculator: Calculator,
  scale: Scale,
  'flower-2': Flower2,
  utensils: Utensils,
  'shopping-bag': ShoppingBag,
  'heart-pulse': HeartPulse,
  'paw-print': PawPrint,
  dumbbell: Dumbbell,
};

const HOW_IT_WORKS = [
  { icon: MousePointerClick, title: 'Escolha e ative', text: 'Escolha o serviço ou produto na loja e ative em minutos, sem burocracia.' },
  { icon: Rocket, title: 'Veja antes de pagar', text: 'Nos sites, demonstração grátis por 7 dias. Nos serviços (posts, logo, tabela de preços...), prévia com os dados do seu negócio antes de pagar.' },
  { icon: CalendarCheck, title: 'Receba clientes', text: 'Sua agenda online trabalha por você 24h, com lembretes automáticos no WhatsApp.' },
];

function CardSkeleton() {
  return (
    <div className="animate-pulse overflow-hidden rounded-3xl border border-violet-100 bg-white" aria-hidden="true">
      <div className="aspect-[4/3] bg-violet-100" />
      <div className="space-y-3 p-5">
        <div className="h-5 w-3/4 rounded bg-violet-100" />
        <div className="h-4 w-full rounded bg-violet-50" />
        <div className="h-7 w-1/2 rounded bg-violet-100" />
        <div className="h-12 rounded-full bg-violet-100" />
      </div>
    </div>
  );
}

/** Modelo principal do segmento (para a demonstração nascer do modelo). */
function mainTemplateFor(segment: StoreSegment): StoreTemplate | null {
  return findFallbackTemplate(segment.templateSlug) || fallbackTemplatesForSegment(segment.slug)[0] || null;
}

export default function StoreHomePage() {
  const plans = useCommercialPlans();
  const { products, loading, error } = useStoreProducts();
  const premiumModels = products.filter((item) => isPremiumModel(item)).length > 0
    ? products.filter((item) => isPremiumModel(item))
    : FALLBACK_PREMIUM_MODELS;
  const { segments } = useStoreSegments();
  const navigate = useNavigate();
  const [ownServices, setOwnServices] = useState<StoreItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetchOwnServices(controller.signal)
      .then((result) => setOwnServices(result.services))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  const [category, setCategory] = useState<string>(() => searchParams.get('categoria') || 'Tudo');
  // Menu "Modelos Premium"/"Sites" chega com ?categoria=...#modelos-premium
  useEffect(() => {
    const fromQuery = searchParams.get('categoria');
    if (fromQuery) setCategory(fromQuery);
  }, [searchParams]);
  useEffect(() => {
    if (!hash) return;
    const target = document.querySelector(hash);
    if (target) window.setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
  }, [hash]);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortMode, setSortMode] = useState<'relevancia' | 'preco-asc' | 'preco-desc' | 'nome' | 'avaliacao'>('relevancia');
  const [segmentSlug, setSegmentSlug] = useState<string>(() => readStoredSegmentSlug());

  useEffect(() => {
    storeSegmentSlug(segmentSlug);
  }, [segmentSlug]);

  const segment = segments.find((entry) => entry.slug === segmentSlug) || segments[0];
  const startPlan = plans.find((plan) => plan.id === 'start');

  // Categorias exibidas = as que têm item real na vitrine (M6: nada de chip
  // vazio/divergente; o rótulo vem do mapeamento categoria do backend).
  const visibleCategories = useMemo(() => {
    const present = new Set([...digitalServices, ...products, ...ownServices].map((item) => item.category));
    return STORE_CATEGORIES.filter((entry) => entry === 'Tudo' || present.has(entry));
  }, [products, ownServices]);

  const items = useMemo(() => {
    // Planos (Start/Pro/Business) não são itens da vitrine/menu (Antonio
    // 22/12): aparecem só dentro do serviço/contratação. O detalhe direto
    // /loja/site-* continua existindo para links já compartilhados.
    const PLAN_ITEM_SLUGS = ['site-start', 'site-pro', 'site-business'];
    const merged = [...digitalServices, ...products, ...ownServices].filter((item) => !PLAN_ITEM_SLUGS.includes(item.slug));
    merged.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
    // Flagship sempre em destaque no topo da grade.
    const flagshipIndex = merged.findIndex((item) => item.slug === 'salao-agendamento');
    if (flagshipIndex > 0) {
      const [flagship] = merged.splice(flagshipIndex, 1);
      merged.unshift(flagship);
    }
    let filtered = category === 'Tudo' ? merged : merged.filter((item) => item.category === category);
    const term = searchTerm.trim().toLowerCase();
    if (term) {
      filtered = filtered.filter((item) =>
        `${item.name} ${item.shortDescription || ''} ${item.category}`.toLowerCase().includes(term),
      );
    }
    const priceOf = (item: StoreItem) => item.premiumPrices?.licenseSaleCents ?? item.priceCents ?? Number.MAX_SAFE_INTEGER;
    if (sortMode === 'preco-asc') filtered = [...filtered].sort((a, b) => priceOf(a) - priceOf(b));
    if (sortMode === 'preco-desc') filtered = [...filtered].sort((a, b) => priceOf(b) - priceOf(a));
    if (sortMode === 'nome') filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (sortMode === 'avaliacao') {
      filtered = [...filtered].sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0) || (b.ratings || 0) - (a.ratings || 0));
    }
    return filtered;
  }, [products, ownServices, category, searchTerm, sortMode]);

  // Preço do card principal de site conforme o segmento:
  // salões → oferta R$ 49 + R$ 197; demais → planos a partir do Start.
  const flagshipPrice = segment?.offerMonthlyCents
    ? { main: `${formatBRL(segment.offerMonthlyCents)}/mês`, detail: `+ ${formatBRL(segment.offerActivationCents ?? 19700)} de ativação` }
    : startPlan
      ? { main: `a partir de ${formatBRL(Math.round(startPlan.price * 100))}/mês`, detail: `+ ${formatBRL(Math.round(startPlan.activationFee * 100))} de ativação` }
      : undefined;

  function handleStartDemo() {
    if (!segment) return;
    const template = mainTemplateFor(segment);
    if (template) navigate(beginTemplateDemo(template));
    else navigate(storeDemoHref({ segmentSlug: segment.slug }));
  }

  if (!segment) {
    return (
      <StoreShell activeNav="inicio">
        <div className="w-full animate-pulse px-4 py-10 sm:px-6" aria-label="Carregando loja">
          <div className="h-64 rounded-3xl bg-violet-100" />
        </div>
      </StoreShell>
    );
  }

  return (
    <StoreShell activeNav="inicio">
      <Seo
        title="Nextia — Loja de serviços prontos para o seu negócio"
        description="Site de salão que agenda sozinho por R$ 49/mês + R$ 197 de ativação, com teste grátis de 7 dias. Sites, Google Meu Negócio, logo, cartões, uniformes e suporte técnico em um só lugar."
        path="/"
      />

      {/* Hero roxo full-bleed — segmento colore o degradê */}
      <section
        className="w-full text-white"
        style={{ backgroundImage: `linear-gradient(135deg, #3b0a8f 0%, #6d28d9 55%, ${segment.accentColor} 130%)` }}
      >
        <div className="grid w-full min-w-0 items-center gap-6 px-4 pb-8 pt-2 [grid-template-columns:minmax(0,1fr)] sm:px-6 lg:[grid-template-columns:minmax(0,1fr)_minmax(0,1fr)] lg:px-10 lg:pb-12">
          <div className="min-w-0">
            <p className="text-lg font-semibold text-white/90">Sua loja de serviços prontos para o seu negócio</p>

            {/* Seletor de segmento rolável */}
            <div className="mt-4 w-full">
              <ScrollRow label="Escolher segmento do seu negócio" dark>
              {segments.map((entry) => {
                const Icon = SEGMENT_ICONS[entry.iconName] || Sparkles;
                const selected = entry.slug === segment.slug;
                return (
                  <button
                    key={entry.slug}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSegmentSlug(entry.slug)}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      selected ? 'bg-white text-[#4c1d95] shadow-lg' : 'border border-white/40 bg-white/15 text-white backdrop-blur hover:bg-white/25'
                    }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {entry.label}
                  </button>
                );
              })}
              </ScrollRow>
            </div>

            <h1 className="mt-4 text-4xl font-black leading-tight sm:text-5xl lg:text-6xl">{segment.heroTitle}</h1>
            <p className="mt-4 max-w-xl text-lg leading-8 text-white/85">{segment.heroSubtitle}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleStartDemo}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-lg font-black text-[#4c1d95] shadow-lg transition hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Zap className="h-5 w-5" aria-hidden="true" /> Testar grátis 7 dias
              </button>
              <Link
                to={segment.demoPath}
                className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-white/60 px-6 text-lg font-black text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Ver demonstração
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-base font-bold">
              <span className="inline-flex items-center gap-2"><Zap className="h-5 w-5 text-amber-300" aria-hidden="true" /> Ative na hora</span>
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" /> Sem burocracia</span>
              <span className="inline-flex items-center gap-2"><Headset className="h-5 w-5 text-pink-200" aria-hidden="true" /> Suporte real</span>
            </div>
          </div>
          <div className="relative">
            <img
              src={storePhoto(mainTemplateFor(segment)?.coverPhotoUrl || '/loja/hero.jpg')}
              alt={`Ambiente de trabalho de ${segment.label}`}
              className="aspect-[4/3] w-full rounded-3xl object-cover shadow-2xl lg:aspect-[16/10]"
            />
          </div>
        </div>

        {/* Banner de teste grátis */}
        <div className="w-full px-4 pb-8 sm:px-6 lg:px-10">
          <div className="flex w-full flex-wrap items-center gap-4 rounded-3xl bg-[#EFE7FF] p-5 text-[#2A1454] sm:p-6">
            <Gift className="h-12 w-12 shrink-0 text-[#7b2ff7]" aria-hidden="true" />
            <p className="min-w-48 flex-1 text-2xl font-black leading-tight sm:text-3xl">
              Teste grátis por <span className="text-[#7b2ff7]">7 dias!</span>
              <span className="mt-1 block text-base font-semibold text-slate-600">Veja seu site funcionando antes de contratar. Sem cartão, sem compromisso.</span>
            </p>
            <button
              type="button"
              onClick={handleStartDemo}
              className="inline-flex min-h-13 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 py-3 text-lg font-black text-white shadow-lg shadow-violet-600/30 transition hover:bg-[#6825d6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
            >
              Começar agora <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Destaque: Loja Virtual */}
      <section className="w-full px-4 pt-8 sm:px-6 lg:px-10" aria-label="Loja Virtual Nextia">
        <Link
          to="/loja-virtual"
          className="flex w-full flex-wrap items-center gap-4 rounded-3xl bg-gradient-to-r from-[#2A1454] via-[#6d28d9] to-[#b5179e] p-5 text-white shadow-xl shadow-violet-600/20 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] sm:p-6"
        >
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-white/15" aria-hidden="true">
            <ShoppingBag className="h-9 w-9" />
          </span>
          <span className="min-w-48 flex-1">
            <span className="block text-2xl font-black leading-tight sm:text-3xl">Loja Virtual</span>
            <span className="mt-1 block text-base font-semibold leading-6 text-white/85 sm:text-lg">
              Sua loja completa com catálogo, pedidos e carteira Nextia
            </span>
          </span>
          <span className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-lg font-black text-[#4c1d95]">
            Conhecer <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </span>
        </Link>
      </section>

      {/* Catálogo — largura total */}
      <section className="w-full px-4 py-8 sm:px-6 lg:px-10 lg:py-12" aria-label="Serviços e produtos da loja">
        <div className="flex w-full flex-wrap items-end justify-between gap-3">
          <h2 className="text-3xl font-black text-[#1D0B3D] sm:text-4xl">Serviços em destaque</h2>
          <Link to="/loja" className="inline-flex min-h-11 items-center gap-1.5 text-lg font-bold text-[#7b2ff7] hover:underline">
            Ver todos <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-5 flex w-full flex-wrap items-end gap-3">
          <label className="min-w-56 flex-1">
            <span className="text-base font-bold text-[#2A1454]">Buscar na loja</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Ex.: cartões, modelo premium, posts…"
              className="mt-1 min-h-12 w-full rounded-full border border-violet-200 bg-white px-5 text-base font-semibold text-[#1D0B3D] placeholder:text-slate-400 focus:outline-2 focus:outline-[#7b2ff7]"
            />
          </label>
          <label>
            <span className="text-base font-bold text-[#2A1454]">Ordenar por</span>
            <select
              value={sortMode}
              onChange={(event) => setSortMode(event.target.value as typeof sortMode)}
              className="mt-1 min-h-12 rounded-full border border-violet-200 bg-white px-4 text-base font-bold text-[#2A1454]"
            >
              <option value="relevancia">Destaques</option>
              <option value="preco-asc">Menor preço</option>
              <option value="preco-desc">Maior preço</option>
              <option value="nome">Nome (A–Z)</option>
              <option value="avaliacao">Melhor avaliação</option>
            </select>
          </label>
        </div>

        <div className="mt-5 w-full">
          <ScrollRow label="Filtrar por categoria">
          {visibleCategories.map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={category === entry}
              onClick={() => setCategory(entry)}
              className={`min-h-11 shrink-0 rounded-full px-5 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                category === entry ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'
              }`}
            >
              {entry}
            </button>
          ))}
          </ScrollRow>
        </div>

        {error && (
          <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-semibold text-amber-900" role="status">
            Os produtos parceiros estão temporariamente indisponíveis. Os serviços digitais da Nextia continuam aqui para você ativar.
          </p>
        )}

        {loading ? (
          <div className="mx-auto mt-6 max-w-[760px]" aria-label="Carregando serviços">
            {Array.from({ length: 1 }).map((_, index) => (
              <CardSkeleton key={index} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="mt-8 rounded-3xl border border-violet-100 bg-white p-8 text-center text-lg font-semibold text-slate-600">
            {searchTerm.trim()
              ? `Nada encontrado para “${searchTerm.trim()}”. Tente outra palavra ou veja tudo na loja.`
              : 'Nenhum item nesta categoria por enquanto. Volte em breve ou veja tudo na loja.'}
          </p>
        ) : (
          <div className="mt-6">
            <CardCarousel label="Serviços e produtos da loja">
              {items.map((item) => (
                <StoreCard
                  key={item.slug}
                  item={item}
                  plans={plans}
                  displayName={item.slug === 'salao-agendamento' ? `Site para ${segment.label}` : undefined}
                  displayPrice={item.slug === 'salao-agendamento' ? flagshipPrice : undefined}
                />
              ))}
            </CardCarousel>
          </div>
        )}
      </section>

      {/* Modelos do segmento — prévias reais renderizadas */}
      <section className="w-full bg-white px-4 py-10 sm:px-6 lg:px-10 lg:py-14" aria-label={`Modelos para ${segment.label}`}>
        <TemplateGallery segment={segment} />
        <Link
          to={`/loja/segmentos/${segment.slug}`}
          className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#7b2ff7] px-6 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
        >
          Ver a categoria de {segment.label}: modelos e preços
        </Link>
      </section>
      {/* Modelos Premium — venda na Nextia (licença por projeto) */}
      {premiumModels.length > 0 && (
        <section id="modelos-premium" className="w-full scroll-mt-4 px-4 py-10 sm:px-6 lg:px-10 lg:py-14" aria-label="Modelos Premium">
          <div className="flex w-full flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-3xl font-black text-[#1D0B3D]">Modelos Premium</h2>
              <p className="mt-2 max-w-2xl text-lg leading-7 text-slate-600">
                Você escolhe o modelo, paga aqui na Nextia e recebe o <strong>site pronto</strong> com ele:
                compramos a licença do modelo para o seu projeto, aplicamos seus textos e fotos e publicamos.
              </p>
            </div>
          </div>
          <div className="mt-6">
            <CardCarousel label="Modelos Premium">
            {premiumModels.map((item) => (
              <article key={item.slug} className="flex flex-col overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-sm">
                <Link to={`/loja/${item.slug}`} className="block">
                  <img src={storePhoto(item.photoUrl)} alt={item.name} className="aspect-[16/10] w-full object-cover" loading="lazy" />
                </Link>
                <div className="flex flex-1 flex-col p-5">
                  <span className="inline-flex w-fit rounded-full bg-amber-100 px-3 py-1 text-sm font-black text-amber-800">Premium · site pronto</span>
                  <h3 className="mt-3 text-2xl font-black leading-snug text-[#1D0B3D]">{item.name}</h3>
                  <p className="mt-2 flex-1 text-base leading-6 text-slate-600">{item.shortDescription}</p>
                  <p className="mt-4 text-3xl font-black text-[#7b2ff7]">{formatBRL(item.premiumPrices?.licenseSaleCents || item.priceCents || 0)}</p>
                  <p className="text-sm font-semibold text-slate-500">
                    Só o modelo (na sua conta) · com instalação Nextia: {formatBRL(item.premiumPrices?.withInstallCents || (item.priceCents || 0) + 19900)} · licença em seu nome
                  </p>
                  <Link
                    to={`/loja/${item.slug}`}
                    className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
                  >
                    Pedir agora <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
            </CardCarousel>
          </div>
        </section>
      )}



      {/* Comparativo de planos resumido */}
      <section className="w-full px-4 py-10 sm:px-6 lg:px-10 lg:py-14" aria-label="Compare os planos">
        <PlanComparison segmentSlug={segment.slug} chosenTemplate={mainTemplateFor(segment)} />
        <p className="mt-4 text-center">
          <Link to="/loja/site-pro" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]">
            Ver detalhes do site <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </p>
      </section>

      {/* Confiança: case + como funciona */}
      <section className="w-full bg-white px-4 py-10 sm:px-6 lg:px-10 lg:py-14" aria-label="Como funciona e case real">
        <div className="grid w-full gap-10 lg:grid-cols-2">
          <div className="rounded-3xl bg-gradient-to-br from-[#2A1454] to-[#6d28d9] p-6 text-white sm:p-8">
            <p className="text-base font-black uppercase tracking-widest text-pink-200">Case real de beleza</p>
            <h2 className="mt-3 text-3xl font-black leading-tight">CarolSol: salão, loja e academia online integrados</h2>
            <p className="mt-3 text-lg leading-8 text-white/85">
              A CarolSol, ecossistema digital de beleza criado pela Nextia, reúne salão, loja e academia online na mesma estrutura de site com agendamento que o seu negócio pode ter.
            </p>
            <Link
              to="/loja/testar?servico=salao-agendamento&segmento=saloes&plano=salao"
              className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-base font-black text-[#4c1d95] transition hover:bg-violet-50"
            >
              Testar grátis por 7 dias <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
          <div>
            <h2 className="text-3xl font-black text-[#1D0B3D]">Como funciona</h2>
            <ol className="mt-6 space-y-5">
              {HOW_IT_WORKS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="flex gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-[#7b2ff7]" aria-hidden="true">
                      <Icon className="h-6 w-6" />
                    </span>
                    <div>
                      <p className="text-xl font-black text-[#1D0B3D]">
                        {index + 1}. {step.title}
                      </p>
                      <p className="mt-1 text-base leading-6 text-slate-600">{step.text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <button
              type="button"
              onClick={handleStartDemo}
              className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-6 text-lg font-black text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700"
            >
              Testar grátis por 7 dias <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </StoreShell>
  );
}
