import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Gift,
  KeyRound,
  LayoutTemplate,
  Loader2,
  Palette,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import SiteRenderer from '../../components/store/SiteRenderer';
import AddonSelector, { computeAddonTotals } from '../../components/store/AddonSelector';
import CardCarousel, { ScrollRow } from '../../components/store/CardCarousel';
import PlanComparison, { PlanIncludedList } from '../../components/store/PlanComparison';
import {
  formatBRL,
  readStoredSegmentSlug,
  storeSegmentSlug,
  type StoreTemplate,
} from '../../data/storeCatalog';
import {
  readChosenTemplate,
  saveChosenTemplate,
  usePlansDetail,
  useStoreAddons,
  useStoreSegments,
  useStoreTemplates,
} from '../../hooks/useStoreProducts';
import { useAuth } from '../../context/AuthContext';
import { captureAttribution, getAttribution } from '../../lib/leadAttribution';
import { createPreviewContent } from '../../features/acquisition/acquisitionPresets';

// Fluxo interno de demonstração/contratação da loja (/loja/testar):
// o CTA de 7 dias chega aqui com segmento e modelo pré-selecionados,
// cria a demonstração navegável de 7 dias no motor de demonstração
// existente (acquisition) e, da demonstração, "Ativar agora" segue para
// o checkout interno (plano do catálogo + add-ons + Mercado Pago).
// A página institucional /crie-seu-site não participa deste fluxo.

const CAMPAIGN = 'site-inteligente';
const SALON_OFFER_SEGMENTS = ['saloes', 'barbearia', 'unhas-design'];

const SERVICE_PLAN: Record<string, string> = {
  'salao-agendamento': 'salao',
  'site-start': 'start',
  'site-pro': 'pro',
  'site-business': 'business',
  'bio-agendamento': 'start',
};

type DemoResult = {
  demoUrl: string;
  expiresAt: string;
  dashboardUrl: string;
  email: string;
  temporaryPassword?: string;
  accountCreated: boolean;
  planName: string;
  activationTotalCents: number;
  monthlyTotalCents: number;
};

async function responseJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const value = new Error(data.error || 'Não foi possível continuar.') as Error & { code?: string };
    value.code = data.code;
    throw value;
  }
  return data;
}

function defaultPlanFor(serviceSlug: string, segmentSlug: string): string {
  if (SERVICE_PLAN[serviceSlug]) return SERVICE_PLAN[serviceSlug];
  return SALON_OFFER_SEGMENTS.includes(segmentSlug) ? 'salao' : 'pro';
}

export default function StoreDemoPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { segments } = useStoreSegments();
  const { detail: plansDetail } = usePlansDetail();
  const { addons } = useStoreAddons();

  const mode = searchParams.get('modo') === 'contratar' ? 'contratar' : 'demo';
  const serviceSlug = searchParams.get('servico') || '';

  const [segmentSlug, setSegmentSlug] = useState<string>(() => {
    const fromQuery = searchParams.get('segmento');
    if (fromQuery) return fromQuery;
    const chosen = readChosenTemplate();
    if (chosen?.segmentSlug) return chosen.segmentSlug;
    return readStoredSegmentSlug();
  });
  const { templates, loading: templatesLoading } = useStoreTemplates(segmentSlug);
  const segment = segments.find((entry) => entry.slug === segmentSlug) || segments[0];

  const [templateSlug, setTemplateSlug] = useState<string>(() => searchParams.get('modelo') || readChosenTemplate()?.templateSlug || '');
  const template: StoreTemplate | null = useMemo(() => {
    if (templates.length === 0) return null;
    return (
      templates.find((entry) => entry.slug === templateSlug)
      || templates.find((entry) => entry.slug === segment?.templateSlug)
      || templates[0]
    );
  }, [templates, templateSlug, segment]);

  const [planId, setPlanId] = useState<string>(() => searchParams.get('plano') || defaultPlanFor(serviceSlug, segmentSlug));
  const [addonCodes, setAddonCodes] = useState<string[]>(() => {
    const fromQuery = searchParams.get('addons');
    if (fromQuery) return fromQuery.split(',').map((code) => code.trim()).filter(Boolean);
    return readChosenTemplate()?.addonCodes || [];
  });

  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [headline, setHeadline] = useState('');
  const [color, setColor] = useState('#7b2ff7');
  const [colorTouched, setColorTouched] = useState(false);
  const [terms, setTerms] = useState(false);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [accountExists, setAccountExists] = useState(false);
  const [demo, setDemo] = useState<DemoResult | null>(null);
  const [comparePlans, setComparePlans] = useState(false);

  useEffect(() => {
    captureAttribution();
  }, []);

  useEffect(() => {
    storeSegmentSlug(segmentSlug);
  }, [segmentSlug]);

  useEffect(() => {
    if (user) {
      setName((current) => current || user.name || '');
      setEmail((current) => current || user.email || '');
    }
  }, [user]);

  useEffect(() => {
    if (template && !colorTouched) setColor(template.palette.primary);
  }, [template, colorTouched]);

  // A oferta de salões só vale nos segmentos de beleza; fora deles, volta ao Pro.
  useEffect(() => {
    if (planId === 'salao' && !SALON_OFFER_SEGMENTS.includes(segmentSlug)) setPlanId('pro');
  }, [planId, segmentSlug]);

  const planColumns = plansDetail.columns.filter(
    (column) => column.id !== 'salao' || SALON_OFFER_SEGMENTS.includes(segmentSlug),
  );
  const planColumn = planColumns.find((column) => column.id === planId) || planColumns[0];
  const addonTotals = computeAddonTotals(addons, addonCodes);
  const activationTotal = (planColumn?.activationCents || 0) + addonTotals.oneTimeCents;
  const monthlyTotal = (planColumn?.monthlyCents || 0) + addonTotals.monthlyCents;

  function selectSegment(next: string) {
    setSegmentSlug(next);
    setTemplateSlug('');
    setColorTouched(false);
    if (!searchParams.get('plano')) setPlanId(defaultPlanFor(serviceSlug, next));
  }

  async function goToCheckout(result: DemoResult) {
    // Checkout interno: resumo do plano + add-ons + Mercado Pago, já ligado
    // à demonstração criada (demo=<shareKey>).
    try {
      const data = await responseJson(await fetch('/api/acquisition/my-demo', { credentials: 'include', cache: 'no-store' }));
      if (data.demo?.checkoutUrl) {
        const url = new URL(data.demo.checkoutUrl, window.location.origin);
        if (addonCodes.length > 0) url.searchParams.set('options', addonCodes.join(','));
        navigate(`${url.pathname}?${url.searchParams.toString()}`);
        return;
      }
    } catch {
      // segue para o checkout montado a partir do resultado da demonstração
    }
    const shareKey = result.demoUrl.split('/').filter(Boolean).pop() || '';
    const params = new URLSearchParams({ service: 'sites-prontos', plan: planId, demo: shareKey });
    if (addonCodes.length > 0) params.set('options', addonCodes.join(','));
    navigate(`/checkout?${params.toString()}`);
  }

  async function handleSubmit() {
    setError('');
    setAccountExists(false);
    if (!template) {
      setError('Escolha um modelo para a sua demonstração.');
      return;
    }
    if (businessName.trim().length < 2) {
      setError('Informe o nome do seu negócio.');
      return;
    }
    if (name.trim().length < 2) {
      setError('Informe o seu nome.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um e-mail válido para acessar o painel.');
      return;
    }
    if (!terms) {
      setError('Aceite os termos para criar a demonstração.');
      return;
    }
    setLoading(true);
    try {
      const session = await responseJson(
        await fetch('/api/acquisition/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ campaignSlug: CAMPAIGN, attribution: getAttribution(), path: location.pathname }),
        }),
      );
      const headers = { 'Content-Type': 'application/json', 'X-Funnel-Token': session.accessToken };
      const content = createPreviewContent(segmentSlug, businessName.trim());
      if (headline.trim()) content.headline = headline.trim().slice(0, 140);
      if (phone.trim()) {
        content.phone = phone.trim();
        content.whatsapp = phone.replace(/\D/g, '');
      }
      await responseJson(
        await fetch(`/api/acquisition/sessions/${session.sessionKey}/preview`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            segmentSlug,
            templateSlug: template.slug,
            businessName: businessName.trim(),
            theme: { primaryColor: color },
            content,
          }),
        }),
      );
      await responseJson(
        await fetch(`/api/acquisition/sessions/${session.sessionKey}/pricing`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ planId, addonCodes }),
        }),
      );
      const result = (await responseJson(
        await fetch(`/api/acquisition/sessions/${session.sessionKey}/demo-account`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            consentRecovery: consent,
            acceptedTerms: true,
          }),
        }),
      )) as DemoResult;
      saveChosenTemplate(template, addonCodes);
      setDemo(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (mode === 'contratar') await goToCheckout(result);
    } catch (cause) {
      const typed = cause as Error & { code?: string };
      if (typed.code === 'ACCOUNT_EXISTS') setAccountExists(true);
      setError(typed.message || 'Não foi possível criar a demonstração agora.');
    } finally {
      setLoading(false);
    }
  }

  if (demo) {
    return (
      <StoreShell activeNav="loja" hideBottomNav hideFooter>
        <Seo title="Demonstração pronta | Nextia" description="Sua demonstração de 7 dias foi criada na Nextia." path="/loja/testar" noindex />
        <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
          <div className="rounded-3xl bg-gradient-to-br from-[#2A1454] to-[#6d28d9] p-6 text-white sm:p-8">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-bold">
              <Gift className="h-4 w-4" aria-hidden="true" /> Demonstração ativa até {new Date(demo.expiresAt).toLocaleDateString('pt-BR')}
            </span>
            <h1 className="mt-4 text-3xl font-black leading-tight sm:text-4xl">Sua demonstração está pronta, {businessName.trim()}!</h1>
            <p className="mt-3 text-lg leading-7 text-white/85">
              Ela nasceu do modelo <strong>{template?.name}</strong> e fica salva no seu painel por 7 dias. Nenhum pagamento foi feito.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href={demo.demoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-13 items-center gap-2 rounded-full bg-white px-6 text-lg font-black text-[#4c1d95] transition hover:bg-violet-50"
              >
                <Eye className="h-5 w-5" aria-hidden="true" /> Abrir demonstração
              </a>
              <Link
                to="/painel/demonstracao"
                className="inline-flex min-h-13 items-center gap-2 rounded-full border-2 border-white/60 px-6 text-lg font-black text-white transition hover:bg-white/15"
              >
                Gerenciar no painel
              </Link>
            </div>
          </div>

          {demo.temporaryPassword && (
            <div className="mt-5 rounded-3xl border border-blue-200 bg-blue-50 p-6">
              <h2 className="flex items-center gap-2 text-xl font-black text-[#1D0B3D]">
                <KeyRound className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Seu acesso ao painel
              </h2>
              <p className="mt-3 text-base"><strong>E-mail:</strong> {demo.email}</p>
              <p className="mt-2 text-base">
                <strong>Senha temporária:</strong> <code className="rounded bg-white px-2 py-1 font-bold">{demo.temporaryPassword}</code>
              </p>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Copie a senha agora — por segurança ela só aparece nesta tela. Você já está conectado; troque a senha no painel no primeiro acesso. Também enviamos um e-mail de verificação: confirme o e-mail para liberar o pagamento na ativação (sem isso o checkout não conclui).
              </p>
            </div>
          )}

          <div className="mt-5 rounded-3xl border border-violet-100 bg-white p-6">
            <h2 className="text-xl font-black text-[#1D0B3D]">Gostou? Ative quando quiser</h2>
            <p className="mt-2 text-base leading-7 text-slate-600">
              {demo.planName}: {formatBRL(demo.activationTotalCents)} de ativação + {formatBRL(demo.monthlyTotalCents)}/mês
              {addonCodes.length > 0 ? `, com ${addonCodes.length} opcional(is) escolhido(s)` : ''}. No próximo passo você revisa o
              resumo, confirma o domínio e paga com segurança — nada é cobrado sem a sua ação.
            </p>
            <button
              type="button"
              onClick={() => void goToCheckout(demo)}
              className="mt-5 inline-flex min-h-14 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
            >
              <Zap className="h-5 w-5" aria-hidden="true" /> Ativar agora
            </button>
            <p className="mt-3 text-sm text-slate-500">
              Prefere explorar primeiro?{' '}
              <Link to="/painel/meus-servicos" className="font-bold text-[#7b2ff7] hover:underline">
                Ver em Meus Serviços
              </Link>
            </p>
          </div>
        </div>
      </StoreShell>
    );
  }

  return (
    <StoreShell activeNav="loja" hideBottomNav hideFooter>
      <Seo
        title="Teste grátis por 7 dias | Nextia"
        description="Crie a demonstração do seu site com o modelo escolhido e teste grátis por 7 dias, sem cartão e sem compromisso."
        path="/loja/testar"
        noindex
      />
      <div className="mx-auto w-full max-w-5xl px-4 py-8 pb-40 sm:px-6 lg:pb-16">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-violet-200 bg-white px-4 text-base font-bold text-[#4c1d95] transition hover:bg-violet-50"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar
        </button>

        <div className="mt-6 flex flex-wrap items-center gap-4 rounded-3xl bg-[#EFE7FF] p-5 sm:p-6">
          <Gift className="h-12 w-12 shrink-0 text-[#7b2ff7]" aria-hidden="true" />
          <div className="min-w-48 flex-1">
            <h1 className="text-3xl font-black leading-tight text-[#2A1454] sm:text-4xl">
              {mode === 'contratar' ? 'Vamos ativar seu site' : 'Teste grátis por 7 dias'}
            </h1>
            <p className="mt-1 text-base font-semibold leading-6 text-slate-600 sm:text-lg">
              {mode === 'contratar'
                ? 'Primeiro criamos sua demonstração com o modelo escolhido; em seguida você revisa o resumo e confirma o pagamento.'
                : 'Veja seu site funcionando com o nome do seu negócio antes de contratar. Sem cartão, sem compromisso.'}
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base font-semibold text-red-800" role="alert">
            {error}
            {accountExists && (
              <>
                {' '}
                <Link to={`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`} className="font-black underline">
                  Entrar na minha conta
                </Link>{' '}
                e voltar para cá.
              </>
            )}
          </div>
        )}

        {/* Passo 1 — modelo */}
        <section className="mt-8" aria-label="Escolha o modelo">
          <h2 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
            <LayoutTemplate className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> 1. Seu modelo
          </h2>
          <div className="mt-4">
            <ScrollRow label="Tipo de negócio">
            {segments.map((entry) => (
              <button
                key={entry.slug}
                type="button"
                role="tab"
                aria-selected={entry.slug === segmentSlug}
                onClick={() => selectSegment(entry.slug)}
                className={`min-h-11 shrink-0 rounded-full px-4 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                  entry.slug === segmentSlug ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'
                }`}
              >
                {entry.label}
              </button>
            ))}
            </ScrollRow>
          </div>

          {templatesLoading ? (
            <div className="mx-auto mt-4 max-w-[760px]" aria-label="Carregando modelos">
              {Array.from({ length: 1 }).map((_, index) => (
                <div key={index} className="h-52 animate-pulse rounded-3xl bg-violet-100" />
              ))}
            </div>
          ) : templates.length === 0 ? (
            <p className="mt-4 rounded-3xl border border-violet-100 bg-white p-6 text-lg font-semibold text-slate-600">
              Nenhum modelo disponível para este segmento por enquanto. Escolha outro tipo de negócio acima.
            </p>
          ) : (
            <div className="mt-4" role="radiogroup" aria-label="Modelos do segmento">
              <CardCarousel label="Modelos do segmento">
              {templates.map((entry) => {
                const selected = template?.slug === entry.slug;
                return (
                  <article
                    key={entry.slug}
                    className={`overflow-hidden rounded-3xl border-2 bg-white shadow-[0_10px_30px_rgba(43,16,85,0.08)] ${selected ? 'border-[#7b2ff7] ring-2 ring-violet-200' : 'border-violet-100'}`}
                  >
                    <div className="relative h-48 overflow-hidden bg-slate-100" aria-hidden="true">
                      <div className="pointer-events-none absolute left-0 top-0 w-[200%] origin-top-left scale-50">
                        <SiteRenderer template={entry} segment={segment} compact showExampleBadge={false} />
                      </div>
                      {selected && (
                        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-[#7b2ff7] px-3 py-1 text-sm font-black text-white">
                          <Check className="h-4 w-4" aria-hidden="true" /> Escolhido
                        </span>
                      )}
                    </div>
                    <div className="p-5">
                      <h3 className="text-xl font-black text-[#1D0B3D]">{entry.name}</h3>
                      <p className="mt-1 text-base leading-6 text-slate-600">{entry.description}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => {
                            setTemplateSlug(entry.slug);
                            setColorTouched(false);
                          }}
                          className={`inline-flex min-h-12 items-center justify-center rounded-full px-5 text-base font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                            selected ? 'bg-[#7b2ff7] text-white' : 'border-2 border-violet-200 text-[#4c1d95] hover:border-violet-400 hover:bg-violet-50'
                          }`}
                        >
                          {selected ? 'Modelo escolhido' : 'Usar este modelo'}
                        </button>
                        <Link
                          to={`/loja/modelos/${entry.slug}`}
                          className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#7b2ff7] px-5 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
                        >
                          <Eye className="h-5 w-5" aria-hidden="true" /> Ver prévia
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
              </CardCarousel>
            </div>
          )}
          <p className="mt-3 text-base font-semibold text-slate-500">
            Você pode trocar de modelo depois, no painel, sem perder seus textos e fotos.
          </p>
        </section>

        {/* Passo 2 — dados */}
        <section className="mt-10" aria-label="Seus dados">
          <h2 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
            <Sparkles className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> 2. Dados do seu negócio
          </h2>
          <div className="mt-4 grid gap-4 rounded-3xl border border-violet-100 bg-white p-5 sm:grid-cols-2 sm:p-6">
            <label className="block text-base font-bold text-slate-700">
              Nome do negócio *
              <input
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                maxLength={100}
                placeholder="Ex.: Salão Beleza & Estilo"
                className="mt-2 min-h-13 w-full rounded-2xl border border-violet-200 bg-[#FBF9FF] px-4 text-lg text-[#1D0B3D] outline-none focus:border-[#7b2ff7]"
              />
            </label>
            <label className="block text-base font-bold text-slate-700">
              Seu nome *
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                placeholder="Como podemos te chamar?"
                className="mt-2 min-h-13 w-full rounded-2xl border border-violet-200 bg-[#FBF9FF] px-4 text-lg text-[#1D0B3D] outline-none focus:border-[#7b2ff7]"
              />
            </label>
            <label className="block text-base font-bold text-slate-700">
              E-mail de acesso *
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
                placeholder="voce@exemplo.com"
                className="mt-2 min-h-13 w-full rounded-2xl border border-violet-200 bg-[#FBF9FF] px-4 text-lg text-[#1D0B3D] outline-none focus:border-[#7b2ff7]"
              />
            </label>
            <label className="block text-base font-bold text-slate-700">
              WhatsApp do negócio
              <input
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                maxLength={20}
                placeholder="(14) 99999-0000"
                className="mt-2 min-h-13 w-full rounded-2xl border border-violet-200 bg-[#FBF9FF] px-4 text-lg text-[#1D0B3D] outline-none focus:border-[#7b2ff7]"
              />
            </label>
            <label className="block text-base font-bold text-slate-700 sm:col-span-2">
              Frase de destaque do site <span className="font-semibold text-slate-400">(opcional)</span>
              <input
                value={headline}
                onChange={(event) => setHeadline(event.target.value)}
                maxLength={140}
                placeholder="Ex.: Agende seu horário sem sair de casa"
                className="mt-2 min-h-13 w-full rounded-2xl border border-violet-200 bg-[#FBF9FF] px-4 text-lg text-[#1D0B3D] outline-none focus:border-[#7b2ff7]"
              />
            </label>
            <label className="block text-base font-bold text-slate-700">
              <span className="inline-flex items-center gap-2">
                <Palette className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" /> Cor principal
              </span>
              <span className="mt-2 flex items-center gap-3 rounded-2xl border border-violet-200 bg-[#FBF9FF] p-2">
                <input
                  type="color"
                  value={color}
                  onChange={(event) => {
                    setColor(event.target.value);
                    setColorTouched(true);
                  }}
                  className="h-11 w-16 cursor-pointer rounded-lg"
                  aria-label="Cor principal do site"
                />
                <span className="font-mono text-base font-bold uppercase text-[#1D0B3D]">{color}</span>
                <span className="text-sm font-semibold text-slate-500">vem do modelo; ajuste se quiser</span>
              </span>
            </label>
          </div>
        </section>

        {/* Passo 3 — plano e opcionais */}
        <section className="mt-10" aria-label="Plano e opcionais">
          <h2 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
            <Zap className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> 3. Plano para quando ativar
          </h2>
          <p className="mt-2 text-base leading-6 text-slate-600">
            A demonstração é grátis por 7 dias. O plano abaixo só é cobrado se você decidir ativar — e você pode trocar depois.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Plano">
            {planColumns.map((column) => {
              const selected = planColumn?.id === column.id;
              return (
                <button
                  key={column.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPlanId(column.id)}
                  className={`rounded-3xl border-2 p-5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                    selected ? 'border-[#7b2ff7] bg-violet-50 ring-2 ring-violet-200' : 'border-violet-100 bg-white hover:border-violet-300'
                  }`}
                >
                  {column.badge && (
                    <span className={`mb-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-black uppercase tracking-wide ${column.id === 'salao' ? 'bg-pink-500 text-white' : 'bg-[#7b2ff7] text-white'}`}>
                      {column.badge}
                    </span>
                  )}
                  <span className="block text-lg font-black text-[#1D0B3D]">{column.name}</span>
                  <span className="mt-1 block text-2xl font-black text-[#7b2ff7]">
                    {formatBRL(column.monthlyCents)}
                    <span className="text-sm font-semibold text-slate-500">/mês</span>
                  </span>
                  <span className="block text-sm font-semibold text-slate-500">+ {formatBRL(column.activationCents)} de ativação</span>
                </button>
              );
            })}
          </div>

          {/* O que está incluso no plano selecionado + comparativo completo */}
          <div className="mt-5">
            <PlanIncludedList detail={plansDetail} planId={planColumn?.id || planId} />
            <button
              type="button"
              onClick={() => setComparePlans((open) => !open)}
              aria-expanded={comparePlans}
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#7b2ff7] px-6 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
            >
              {comparePlans ? 'Esconder comparação de planos' : 'Comparar todos os planos'}
            </button>
            {comparePlans && (
              <div className="mt-4">
                <PlanComparison detail={plansDetail} segmentSlug={segmentSlug} hideCtas title="Diferença entre os planos" />
              </div>
            )}
          </div>

          <div className="mt-5">
            <AddonSelector
              selectedCodes={addonCodes}
              onChange={setAddonCodes}
              baseMonthlyCents={planColumn?.monthlyCents}
              baseActivationCents={planColumn?.activationCents}
            />
          </div>

          <div className="mt-5 rounded-3xl bg-[#2A1454] p-6 text-white">
            <p className="text-sm font-black uppercase tracking-widest text-pink-200">Resumo</p>
            <p className="mt-2 text-xl font-black">
              Hoje: R$ 0,00 — demonstração de 7 dias{template ? ` no modelo ${template.name}` : ''}
            </p>
            <p className="mt-1 text-base leading-6 text-white/85">
              Ao ativar: {formatBRL(activationTotal)} de ativação + {formatBRL(monthlyTotal)}/mês
              {planColumn ? ` (${planColumn.name})` : ''}. Você revisa tudo de novo antes de pagar.
            </p>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-violet-100 bg-white p-4 text-base leading-6 text-slate-700">
            <input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
            <span>
              Concordo com os{' '}
              <Link to="/termos" target="_blank" className="font-bold text-[#7b2ff7] underline">Termos de Uso</Link> e a{' '}
              <Link to="/privacidade" target="_blank" className="font-bold text-[#7b2ff7] underline">Política de Privacidade</Link>{' '}
              para criar minha conta e manter esta demonstração por 7 dias.
            </span>
          </label>
          <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-2xl border border-violet-100 bg-white p-4 text-base leading-6 text-slate-700">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
            <span>Quero receber orientação da Nextia sobre esta demonstração. Opcional e revogável a qualquer momento.</span>
          </label>

          <div className="mt-6 hidden lg:block">
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={loading}
              className="inline-flex min-h-14 items-center gap-2 rounded-full bg-emerald-600 px-8 text-lg font-black text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Gift className="h-5 w-5" aria-hidden="true" />}
              {mode === 'contratar' ? 'Criar demonstração e ativar' : 'Criar minha demonstração grátis'}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <p className="mt-3 flex items-center gap-2 text-base font-semibold text-slate-500">
              <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" /> Sem cartão de crédito · Sem compromisso · A demonstração fica salva no seu painel
            </p>
          </div>
        </section>
      </div>

      {/* CTA fixo no mobile */}
      <div className="fixed inset-x-0 bottom-0 z-40 w-full border-t border-violet-100 bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={loading}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 text-lg font-black text-white shadow-lg shadow-emerald-600/25 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Gift className="h-5 w-5" aria-hidden="true" />}
          {mode === 'contratar' ? 'Criar demonstração e ativar' : 'Criar minha demonstração grátis'}
        </button>
      </div>
    </StoreShell>
  );
}
