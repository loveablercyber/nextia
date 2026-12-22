import CardCarousel from '../../components/store/CardCarousel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Coffee,
  Eye,
  Gift,
  Lamp,
  LayoutTemplate,
  Package,
  Rocket,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import StoreShell from '../../components/store/StoreShell';
import StoreTemplatePreview from '../../components/loja-virtual/StoreTemplatePreview';
import { ErrorBanner, ExampleDataChip, Field, LoadingBlock, btnPrimary, btnSecondary, cardCls } from '../../components/loja-virtual/ui';
import { useAuth } from '../../context/AuthContext';
import {
  EXAMPLE_STORE_SLUG,
  LvApiError,
  activateCommercialAddon,
  createMyStore,
  fetchBusinessTypes,
  fetchTemplates,
  loginRedirectUrl,
  lvErrorMessage,
  readCreateIntent,
  saveCreateIntent,
  type LvBusinessType,
  type LvDataSource,
  type LvTemplate,
} from '../../hooks/useVirtualStore';

// /loja-virtual — vitrine de criação de lojas: tipos -> modelos com prévia
// real -> criar minha loja (login com retorno quando necessário).

const TYPE_ICONS: Record<string, LucideIcon> = {
  shirt: Shirt,
  sparkles: Sparkles,
  coffee: Coffee,
  smartphone: Smartphone,
  lamp: Lamp,
  gift: Gift,
  store: Store,
  package: Package,
};

const BENEFITS = [
  { icon: Rocket, title: 'Pronta em minutos', text: 'Escolha o modelo, dê nome à loja e comece a cadastrar produtos na hora — sem programar nada.' },
  { icon: Wallet, title: 'Receba via Pix e cartão', text: 'O cliente paga online e o dinheiro cai na sua carteira Nextia, com saque via Pix.' },
  { icon: BarChart3, title: 'Painel completo', text: 'Produtos, pedidos, cupons, relatórios de vendas e carteira em um só lugar.' },
];

export default function LojaVirtualHomePage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [types, setTypes] = useState<LvBusinessType[]>([]);
  const [typesSource, setTypesSource] = useState<LvDataSource>('fallback');
  const [typesLoading, setTypesLoading] = useState(true);
  const [selectedType, setSelectedType] = useState<string>('');

  const [templates, setTemplates] = useState<LvTemplate[]>([]);
  const [templatesSource, setTemplatesSource] = useState<LvDataSource>('fallback');
  const [templatesLoading, setTemplatesLoading] = useState(false);

  const [creatingTemplate, setCreatingTemplate] = useState<LvTemplate | null>(null);
  const [storeName, setStoreName] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = 'Loja Virtual — crie sua loja online | Nextia';
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchBusinessTypes(controller.signal)
      .then((result) => {
        setTypes(result.types);
        setTypesSource(result.source);
        const fromUrl = searchParams.get('tipo');
        const intent = readCreateIntent();
        const initial = result.types.find((type) => type.slug === fromUrl)?.slug || intent?.businessType || result.types[0]?.slug || '';
        setSelectedType(initial);
      })
      .finally(() => setTypesLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedType) return;
    const controller = new AbortController();
    setTemplatesLoading(true);
    fetchTemplates(selectedType, controller.signal)
      .then((result) => {
        setTemplates(result.templates);
        setTemplatesSource(result.source);
        const modelFromUrl = searchParams.get('modelo');
        const intent = readCreateIntent();
        const wanted = modelFromUrl || intent?.templateSlug;
        if (wanted) {
          const template = result.templates.find((entry) => entry.slug === wanted);
          if (template) setCreatingTemplate(template);
        }
      })
      .finally(() => setTemplatesLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedType]);

  useEffect(() => {
    if (creatingTemplate && typeof createRef.current?.scrollIntoView === 'function') {
      createRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [creatingTemplate]);

  const selectedTypeLabel = useMemo(
    () => types.find((type) => type.slug === selectedType)?.label || '',
    [types, selectedType],
  );

  const startCreation = (template: LvTemplate) => {
    setCreateError('');
    saveCreateIntent({ businessType: template.businessType, templateSlug: template.slug });
    if (!user) {
      const returnTo = `/loja-virtual?tipo=${encodeURIComponent(template.businessType)}&modelo=${encodeURIComponent(template.slug)}`;
      navigate(loginRedirectUrl(returnTo));
      return;
    }
    setCreatingTemplate(template);
  };

  const [gateBlocked, setGateBlocked] = useState(false);
  const [activating, setActivating] = useState(false);

  const activateStoreAddon = async () => {
    setActivating(true);
    setCreateError('');
    try {
      const result = await activateCommercialAddon('addon-loja-virtual');
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setGateBlocked(false);
    } catch (err) {
      setCreateError(lvErrorMessage(err, 'Não foi possível contratar a Loja Virtual agora.'));
    } finally {
      setActivating(false);
    }
  };

  const submitCreation = async () => {
    if (!creatingTemplate) return;
    const name = storeName.trim();
    if (name.length < 2) {
      setCreateError('Dê um nome para a sua loja (ex.: Loja da Ana).');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      await createMyStore({ name, businessType: creatingTemplate.businessType, templateSlug: creatingTemplate.slug });
      navigate('/painel/minha-loja');
    } catch (err) {
      if (err instanceof LvApiError && err.status === 401) {
        const returnTo = `/loja-virtual?tipo=${encodeURIComponent(creatingTemplate.businessType)}&modelo=${encodeURIComponent(creatingTemplate.slug)}`;
        navigate(loginRedirectUrl(returnTo));
        return;
      }
      if (err instanceof LvApiError && err.status === 402) setGateBlocked(true);
      setCreateError(lvErrorMessage(err, 'Não foi possível criar sua loja agora. Tente de novo em instantes.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <StoreShell activeNav="loja">
      {/* Hero da categoria */}
      <section className="w-full bg-gradient-to-br from-[#3b0a8f] via-[#6d28d9] to-[#b5179e] text-white">
        <div className="w-full px-4 pb-10 pt-8 sm:px-6 lg:px-10 lg:pb-14 lg:pt-12">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-base font-black">
            <Store className="h-5 w-5" aria-hidden="true" /> Loja Virtual Nextia
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight sm:text-5xl lg:text-6xl">
            Sua loja online <span className="text-pink-300">pronta para vender</span>
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-white/90">
            Escolha o tipo do seu negócio, veja os modelos com prévia de verdade e crie sua loja em minutos. Seus clientes compram pelo celular e você recebe via Pix e cartão.
          </p>
          <p className="mt-3 max-w-2xl text-base font-bold text-white/85">
            R$ 79,00/mês (add-on Loja Virtual) ou incluída no plano Business · taxa de 8% por venda · saldo na carteira em D+7, saque via Pix.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#tipos" className="inline-flex min-h-13 items-center gap-2 rounded-full bg-white px-6 py-3 text-lg font-black text-[#6d28d9] shadow-lg transition hover:bg-violet-50">
              Criar minha loja <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
            <Link
              to={`/loja-virtual/${EXAMPLE_STORE_SLUG}`}
              className="inline-flex min-h-13 items-center gap-2 rounded-full border-2 border-white/50 px-6 py-3 text-lg font-black text-white transition hover:bg-white/10"
            >
              <Eye className="h-5 w-5" aria-hidden="true" /> Ver loja de exemplo
            </Link>
            <Link
              to="/loja-virtual/pedidos"
              className="inline-flex min-h-13 items-center gap-2 rounded-full border-2 border-white/50 px-6 py-3 text-lg font-black text-white transition hover:bg-white/10"
            >
              <ShoppingBag className="h-5 w-5" aria-hidden="true" /> Meus pedidos
            </Link>
          </div>
        </div>
      </section>

      {/* Benefícios */}
      <section className="w-full px-4 py-8 sm:px-6 lg:px-10" aria-label="Benefícios da loja virtual">
        <div className="grid w-full gap-4 md:grid-cols-3">
          {BENEFITS.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <div key={benefit.title} className={`${cardCls} p-6`}>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-[#7b2ff7]" aria-hidden="true">
                  <Icon className="h-6 w-6" />
                </span>
                <h2 className="mt-3 text-xl font-black text-[#1D0B3D]">{benefit.title}</h2>
                <p className="mt-1 text-base leading-6 text-slate-600">{benefit.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Tipos de negócio */}
      <section id="tipos" className="w-full px-4 pb-4 pt-2 sm:px-6 lg:px-10" aria-label="Tipos de loja">
        <div className="flex w-full flex-wrap items-center gap-3">
          <h2 className="text-3xl font-black text-[#1D0B3D] sm:text-4xl">1. O que você vende?</h2>
          {typesSource === 'fallback' && !typesLoading && <ExampleDataChip />}
        </div>
        <p className="mt-2 text-lg font-semibold text-slate-600">Escolha o tipo do seu negócio para ver os modelos feitos para ele.</p>

        {typesLoading ? (
          <LoadingBlock label="Carregando tipos de loja…" />
        ) : (
          <div className="mt-6 grid w-full grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" role="tablist" aria-label="Escolher tipo de negócio">
            {types.map((type) => {
              const Icon = TYPE_ICONS[type.iconName || ''] || Store;
              const active = type.slug === selectedType;
              return (
                <button
                  key={type.slug}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedType(type.slug);
                    setCreatingTemplate(null);
                  }}
                  className={`flex min-h-32 flex-col items-center justify-center gap-2 rounded-3xl border-2 p-4 text-center transition ${
                    active ? 'border-[#7b2ff7] bg-[#7b2ff7] text-white shadow-lg shadow-violet-600/25' : 'border-violet-100 bg-white text-[#2A1454] hover:border-violet-300 hover:bg-violet-50'
                  }`}
                >
                  <Icon className="h-9 w-9" aria-hidden="true" />
                  <span className="text-base font-black leading-tight">{type.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Modelos */}
      <section className="w-full px-4 py-8 sm:px-6 lg:px-10" aria-label="Modelos de loja">
        <div className="flex w-full flex-wrap items-center gap-3">
          <h2 className="text-3xl font-black text-[#1D0B3D] sm:text-4xl">2. Escolha o modelo da sua loja</h2>
          {templatesSource === 'fallback' && !templatesLoading && <ExampleDataChip />}
        </div>
        <p className="mt-2 text-lg font-semibold text-slate-600">
          Prévias reais de {selectedTypeLabel || 'loja'}: as cores, o topo e os produtos já aparecem como ficarão na sua vitrine.
        </p>

        {templatesLoading ? (
          <LoadingBlock label="Carregando modelos…" />
        ) : templates.length === 0 ? (
          <p className="mt-6 rounded-3xl border border-violet-100 bg-white p-8 text-center text-lg font-bold text-slate-600">
            Nenhum modelo disponível para este tipo por enquanto. Escolha outro tipo acima.
          </p>
        ) : (
          <div className="mt-6">
            <CardCarousel label="Modelos de loja">
            {templates.map((template) => (
              <article key={template.slug} className={`${cardCls} flex flex-col p-4 sm:p-5 ${creatingTemplate?.slug === template.slug ? 'ring-4 ring-[#7b2ff7]/40' : ''}`}>
                <StoreTemplatePreview template={template} typeLabel={selectedTypeLabel} compact />
                <h3 className="mt-4 text-2xl font-black text-[#1D0B3D]">{template.name}</h3>
                {template.description && <p className="mt-1 text-base leading-6 text-slate-600">{template.description}</p>}
                <div className="mt-3 flex items-center gap-2" aria-label="Cores do modelo">
                  {[template.palette.primary, template.palette.secondary, template.palette.accent, template.palette.background].map((color) => (
                    <span key={color} className="h-7 w-7 rounded-full border border-slate-200" style={{ backgroundColor: color }} title={color} aria-hidden="true" />
                  ))}
                  <span className="ml-1 text-sm font-bold text-slate-500">
                    {template.cardLayout === 'lista' ? 'Lista' : template.cardLayout === 'destaque' ? 'Destaque' : 'Grade'} ·{' '}
                    {template.heroStyle === 'split' ? 'Topo dividido' : template.heroStyle === 'minimal' ? 'Topo minimalista' : 'Banner'}
                  </span>
                </div>
                <button type="button" onClick={() => startCreation(template)} disabled={authLoading} className={`${btnPrimary} mt-5 w-full`}>
                  <LayoutTemplate className="h-5 w-5" aria-hidden="true" />
                  Criar minha loja com este modelo
                </button>
              </article>
            ))}
            </CardCarousel>
          </div>
        )}

        {/* Criação da loja */}
        {creatingTemplate && user && (
          <div ref={createRef} className="mt-8 rounded-3xl bg-gradient-to-br from-[#2A1454] to-[#6d28d9] p-6 text-white sm:p-8" aria-label="Criar sua loja">
            <h3 className="text-3xl font-black">3. Dê nome à sua loja</h3>
            <p className="mt-2 max-w-2xl text-lg text-white/85">
              Modelo escolhido: <strong className="text-white">{creatingTemplate.name}</strong> ({selectedTypeLabel}). Você pode trocar cores e modelo depois, no painel da loja.
            </p>
            <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_380px]">
              <div>
                <Field label="Nome da loja">
                  <input
                    value={storeName}
                    onChange={(event) => setStoreName(event.target.value)}
                    placeholder="Ex.: Loja da Ana"
                    className="min-h-13 w-full rounded-2xl border-2 border-white/30 bg-white px-4 py-3 text-lg font-semibold text-[#1D0B3D] outline-none focus:border-white"
                    aria-label="Nome da loja"
                  />
                </Field>
                <div className="mt-4">
                  <ErrorBanner message={createError} />
                </div>
                {gateBlocked && (
                  <div className="mt-4 rounded-2xl bg-white/10 px-4 py-4">
                    <p className="text-base font-bold text-white/90">
                      Para abrir a loja, ative o add-on Loja Virtual (R$ 79,00/mês) ou assine o plano Business, que já inclui a loja.
                    </p>
                    <button type="button" onClick={() => void activateStoreAddon()} disabled={activating} className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-base font-black text-[#6d28d9] disabled:opacity-60">
                      <Rocket className="h-5 w-5" aria-hidden="true" />
                      {activating ? 'Contratando…' : 'Ativar Loja Virtual — R$ 79,00/mês'}
                    </button>
                  </div>
                )}
                <div className="mt-5 flex flex-wrap gap-3">
                  <button type="button" onClick={() => void submitCreation()} disabled={creating} className="inline-flex min-h-13 items-center gap-2 rounded-full bg-white px-7 py-3 text-lg font-black text-[#6d28d9] shadow-lg transition hover:bg-violet-50 disabled:opacity-60">
                    <Rocket className="h-5 w-5" aria-hidden="true" />
                    {creating ? 'Criando sua loja…' : 'Criar minha loja agora'}
                  </button>
                  <button type="button" onClick={() => setCreatingTemplate(null)} className={btnSecondary}>
                    Voltar aos modelos
                  </button>
                </div>
                <p className="mt-4 text-base font-semibold text-white/75">
                  Já tem loja? <Link to="/painel/minha-loja" className="font-black text-white underline">Abrir o painel da minha loja</Link>
                </p>
              </div>
              <StoreTemplatePreview template={creatingTemplate} storeName={storeName.trim() || undefined} typeLabel={selectedTypeLabel} compact />
            </div>
          </div>
        )}

        {/* Loja de exemplo */}
        <div className="mt-8 flex w-full flex-wrap items-center gap-4 rounded-3xl bg-[#EFE7FF] p-6 text-[#2A1454] sm:p-8">
          <Eye className="h-12 w-12 shrink-0 text-[#7b2ff7]" aria-hidden="true" />
          <p className="min-w-56 flex-1 text-2xl font-black leading-tight">
            Quer ver como fica na prática?
            <span className="mt-1 block text-base font-semibold text-slate-600">
              Abra a loja de exemplo de moda: navegue pelos produtos, escolha tamanhos e monte o carrinho como um cliente de verdade.
            </span>
          </p>
          <Link to={`/loja-virtual/${EXAMPLE_STORE_SLUG}`} className={btnPrimary}>
            Ver loja de exemplo <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </StoreShell>
  );
}
