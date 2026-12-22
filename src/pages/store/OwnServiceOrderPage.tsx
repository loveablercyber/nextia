import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Lock, ShieldCheck } from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import { OwnServicePreview } from '../../components/store/OwnServicePreview';
import { formatBRL } from '../../data/storeCatalog';
import { storePhoto } from '../../data/storePhotos';
import {
  OWN_SERVICE_DRAFT_KEY,
  ownServicePriceSummary,
  type OwnServiceData,
  type OwnServiceDraft,
} from '../../data/ownServices';
import { fetchOwnService } from '../../hooks/useStoreProducts';
import { useAuth } from '../../context/AuthContext';

export default function OwnServiceOrderPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [service, setService] = useState<OwnServiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<OwnServiceDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [errorActionPath, setErrorActionPath] = useState('');

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    fetchOwnService(slug, controller.signal)
      .then((result) => {
        setService(result.service);
        setLoading(false);
      })
      .catch(() => setLoading(false));
    try {
      const parsed = JSON.parse(window.sessionStorage.getItem(OWN_SERVICE_DRAFT_KEY) || 'null') as OwnServiceDraft | null;
      if (parsed && parsed.slug === slug) setDraft(parsed);
    } catch {
      // sem rascunho
    }
    return () => controller.abort();
  }, [slug]);

  const summary = useMemo(() => (service && draft ? ownServicePriceSummary(service, draft.purchaseMode) : null), [service, draft]);

  if (loading) {
    return (
      <StoreShell activeNav="loja" hideBottomNav hideFooter>
        <div className="mx-auto w-full max-w-3xl animate-pulse space-y-4 px-4 py-10 sm:px-6" aria-label="Carregando pedido">
          <div className="h-8 w-2/3 rounded bg-violet-100" />
          <div className="h-40 rounded-3xl bg-violet-50" />
          <div className="h-12 w-1/2 rounded bg-violet-100" />
        </div>
      </StoreShell>
    );
  }

  if (!service) {
    return (
      <StoreShell activeNav="loja">
        <Seo title="Serviço não encontrado" description="O serviço procurado não está na loja Nextia." path={`/loja/${slug || ''}/pedir-servico`} noindex />
        <div className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:px-6">
          <h1 className="text-3xl font-black text-[#1D0B3D]">Este serviço não está na loja</h1>
          <Link to="/loja" className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]">
            Voltar para a loja <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </StoreShell>
    );
  }

  if (!draft) {
    return (
      <StoreShell activeNav="loja" hideBottomNav hideFooter>
        <Seo title={`Pedir ${service.name}`} description={service.shortDescription} path={`/loja/${service.slug}/pedir-servico`} noindex />
        <div className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:px-6">
          <h1 className="text-3xl font-black text-[#1D0B3D]">Falta o briefing do serviço</h1>
          <p className="mt-3 text-lg leading-7 text-slate-600">Responda as perguntas do serviço para a equipe Nextia produzir exatamente o que você precisa — leva 1 minuto.</p>
          <Link to={`/loja/${service.slug}`} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]">
            Responder o briefing <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </StoreShell>
    );
  }

  const loginRedirect = `/login?redirect=${encodeURIComponent(`/loja/${service.slug}/pedir-servico`)}`;

  async function handlePay() {
    if (!user) {
      navigate(loginRedirect);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/store/own-service-orders', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceSlug: service!.slug,
          slug: service!.slug,
          purchaseMode: draft!.purchaseMode,
          briefing: draft!.briefing,
          briefingFiles: draft!.briefingFiles || [],
          idempotencyKey: draft!.idempotencyKey,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Não foi possível criar o pedido. Tente de novo.');
        setErrorActionPath(typeof data.actionPath === 'string' ? data.actionPath : '');
        setSubmitting(false);
        return;
      }
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      navigate('/painel/meus-servicos');
    } catch {
      setError('Falha de conexão ao criar o pedido. Tente de novo.');
      setSubmitting(false);
    }
  }

  return (
    <StoreShell activeNav="loja" hideBottomNav hideFooter>
      <Seo title={`Pedir ${service.name}`} description={service.shortDescription} path={`/loja/${service.slug}/pedir-servico`} noindex />
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <Link to={`/loja/${service.slug}`} className="inline-flex items-center gap-2 text-base font-black text-[#7b2ff7]">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar e ajustar o briefing
        </Link>

        <div className="mt-5 flex items-center gap-4">
          <img src={storePhoto(service.photoUrl)} alt={service.name} className="h-20 w-20 rounded-3xl object-cover shadow-sm" />
          <div>
            <h1 className="text-2xl font-black leading-tight text-[#1D0B3D] sm:text-3xl">{service.name}</h1>
            <p className="mt-1 text-base font-semibold text-slate-600">{service.shortDescription}</p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div>
            <OwnServicePreview service={service} briefing={draft.briefing} purchaseMode={draft.purchaseMode} />
            <div className="mt-5 rounded-3xl border border-violet-100 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-black text-[#1D0B3D]">Seu briefing</h2>
              <dl className="mt-3 space-y-2.5">
                {draft.briefingFiles && draft.briefingFiles.length > 0 && (
                  <div>
                    <dt className="text-sm font-black uppercase tracking-wide text-slate-400">Arquivos enviados</dt>
                    <dd className="text-base font-semibold leading-6 text-slate-700">{draft.briefingFiles.map((file) => file.name).join(', ')}</dd>
                  </div>
                )}
                {service.briefingSchema.map((field) => {
                  const value = draft.briefing[field.key];
                  if (!value) return null;
                  return (
                    <div key={field.key}>
                      <dt className="text-sm font-black uppercase tracking-wide text-slate-400">{field.label}</dt>
                      <dd className="whitespace-pre-line text-base font-semibold leading-6 text-slate-700">{value}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          </div>

          <div>
            <div className="rounded-3xl border border-violet-100 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-black text-[#1D0B3D]">Resumo do pedido</h2>
              <div className="mt-3 space-y-2 text-base font-semibold text-slate-700">
                {summary?.recurring ? (
                  <>
                    {summary.setupCents > 0 && (
                      <p className="flex justify-between gap-3"><span>Montagem (uma vez)</span><span>{formatBRL(summary.setupCents)}</span></p>
                    )}
                    <p className="flex justify-between gap-3"><span>1ª mensalidade</span><span>{formatBRL(summary.monthlyCents)}</span></p>
                    <p className="flex justify-between gap-3 border-t border-violet-100 pt-2 text-xl font-black text-[#7b2ff7]"><span>Hoje</span><span>{formatBRL(summary.totalCents)}</span></p>
                    <p className="text-sm font-semibold text-slate-500">Depois: {formatBRL(summary.monthlyCents)}/mês. Você autoriza a mensalidade no painel após o primeiro pagamento e pode pausar ou cancelar quando quiser.</p>
                  </>
                ) : (
                  <>
                    <p className="flex justify-between gap-3"><span>{service.name}</span><span>{formatBRL(summary?.totalCents || 0)}</span></p>
                    <p className="flex justify-between gap-3 border-t border-violet-100 pt-2 text-xl font-black text-[#7b2ff7]"><span>Total</span><span>{formatBRL(summary?.totalCents || 0)}</span></p>
                    <p className="text-sm font-semibold text-slate-500">Pagamento único, sem mensalidade.</p>
                  </>
                )}
              </div>
              <ul className="mt-4 space-y-1.5 text-base font-semibold text-slate-600">
                <li className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> Produção começa após a confirmação do pagamento</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> Você aprova a prévia em Meus Serviços antes da entrega</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> Entrega em até {service.deliveryDays} dias · {service.adjustmentsIncluded} rodada(s) de ajuste</li>
              </ul>
            </div>

            {error && (
              <div className="mt-4 rounded-2xl bg-red-50 px-4 py-3" role="alert">
                <p className="text-base font-bold text-red-700">{error}</p>
                {errorActionPath && (
                  <Link to={errorActionPath} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#7b2ff7] px-4 text-base font-black text-white">
                    Montar minha demonstração grátis <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handlePay}
              disabled={submitting}
              className="mt-5 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-xl font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6] disabled:opacity-60"
            >
              {submitting ? 'Criando pedido…' : user ? <>Pagar {formatBRL(summary?.totalCents || 0)} <ArrowRight className="h-6 w-6" aria-hidden="true" /></> : <>Entrar e pagar <ArrowRight className="h-6 w-6" aria-hidden="true" /></>}
            </button>
            {!user && (
              <p className="mt-2 text-center text-sm font-semibold text-slate-500">
                Seu briefing e este resumo ficam guardados — após entrar, você volta direto para este pedido.{' '}
                <Link to={`/cadastro?redirect=${encodeURIComponent(`/loja/${service.slug}/pedir-servico`)}`} className="font-black text-[#7b2ff7] hover:underline">Criar conta grátis</Link>
              </p>
            )}
            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-slate-500">
              <Lock className="h-4 w-4" aria-hidden="true" /> Pagamento seguro via Mercado Pago (Pix ou cartão).
            </p>
            <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-slate-500">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Acompanhe tudo em Meus Serviços, do briefing à entrega.
            </p>
          </div>
        </div>
      </div>
    </StoreShell>
  );
}
