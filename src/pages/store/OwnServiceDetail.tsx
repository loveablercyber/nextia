import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarClock, Check, Headset, ShieldCheck, Sparkles, Star, Upload } from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import NiaBubble from '../../components/store/NiaBubble';
import { OwnServicePreview, ownServicePriceLabel } from '../../components/store/OwnServicePreview';
import { formatBRL } from '../../data/storeCatalog';
import { storePhoto } from '../../data/storePhotos';
import {
  OWN_SERVICE_CATEGORY_LABELS,
  OWN_SERVICE_DRAFT_KEY,
  ownServicePriceSummary,
  type OwnServiceData,
  type OwnServiceDraft,
  type OwnServiceDraftFile,
} from '../../data/ownServices';
import { fetchOwnService } from '../../hooks/useStoreProducts';

type PurchaseMode = 'padrao' | 'avulso' | 'mensal';

export default function OwnServiceDetail({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const [service, setService] = useState<OwnServiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [briefing, setBriefing] = useState<Record<string, string>>({});
  const [purchaseMode, setPurchaseMode] = useState<PurchaseMode>('padrao');
  const [error, setError] = useState('');
  const [briefingFiles, setBriefingFiles] = useState<OwnServiceDraftFile[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetchOwnService(slug, controller.signal)
      .then((result) => {
        setService(result.service);
        setLoading(false);
        if (result.service && result.service.oneTimePriceCents > 0 && result.service.billingType === 'recurring') {
          setPurchaseMode('mensal');
        }
        // Restaura rascunho (volta do pedido com "ajustar").
        try {
          const draft = JSON.parse(window.sessionStorage.getItem(OWN_SERVICE_DRAFT_KEY) || 'null') as OwnServiceDraft | null;
          if (draft && draft.slug === slug) {
            setBriefing(draft.briefing || {});
            if (draft.purchaseMode) setPurchaseMode(draft.purchaseMode);
            if (Array.isArray(draft.briefingFiles)) setBriefingFiles(draft.briefingFiles);
          }
        } catch {
          // sem rascunho válido
        }
      })
      .catch(() => setLoading(false));
    return () => controller.abort();
  }, [slug]);

  const summary = useMemo(() => (service ? ownServicePriceSummary(service, purchaseMode) : null), [service, purchaseMode]);
  const missingRequired = useMemo(() => {
    if (!service) return [];
    return service.briefingSchema.filter((field) => field.required && !String(briefing[field.key] || '').trim());
  }, [service, briefing]);

  if (loading) {
    return (
      <StoreShell activeNav="loja" hideBottomNav hideFooter>
        <div className="w-full animate-pulse" aria-label="Carregando serviço">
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

  if (!service) {
    return (
      <StoreShell activeNav="loja">
        <Seo title="Serviço não encontrado" description="O serviço procurado não está na loja Nextia." path={`/loja/${slug}`} noindex />
        <div className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:px-6">
          <p className="text-5xl" aria-hidden="true">🔍</p>
          <h1 className="mt-4 text-3xl font-black text-[#1D0B3D]">Este serviço não está na loja</h1>
          <p className="mt-3 text-lg leading-7 text-slate-600">Ele pode ter saído do catálogo ou o link está incompleto. Veja tudo o que está disponível agora:</p>
          <Link to="/loja" className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]">
            Voltar para a loja <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </StoreShell>
    );
  }

  const price = ownServicePriceLabel(service);
  const dualMode = service.oneTimePriceCents > 0 && service.billingType === 'recurring';

  function handleOrder() {
    if (missingRequired.length > 0) {
      setError(`Falta responder: ${missingRequired.map((field) => field.label).join(', ')}.`);
      document.getElementById('briefing-servico')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const draft: OwnServiceDraft = {
      slug: service!.slug,
      purchaseMode,
      briefing,
      briefingFiles,
      idempotencyKey: window.crypto?.randomUUID ? window.crypto.randomUUID() : `own-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    };
    try {
      window.sessionStorage.setItem(OWN_SERVICE_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // segue mesmo sem persistência: a página de pedido pede o briefing de novo
    }
    navigate(`/loja/${service!.slug}/pedir-servico`);
  }

  async function handleBriefingFiles(fileList: FileList | null) {
    if (!fileList) return;
    const selected = Array.from(fileList).slice(0, 6);
    const totalBytes = selected.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > 4 * 1024 * 1024) {
      setError('Arquivos muito grandes no total. Envie até 6 arquivos somando cerca de 4 MB, ou compartilhe um link nas observações.');
      return;
    }
    try {
      const files = await Promise.all(selected.map(async (file) => {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read'));
          reader.readAsDataURL(file);
        });
        return { name: file.name, mime: file.type || 'application/octet-stream', dataBase64: dataUrl.split(',')[1] || '' };
      }));
      setBriefingFiles(files);
      setError('');
    } catch {
      setError('Não foi possível ler os arquivos. Tente de novo.');
    }
  }

  return (
    <StoreShell activeNav="loja" hideBottomNav hideFooter>
      <Seo title={`${service.name} — Nextia`} description={service.shortDescription} path={`/loja/${service.slug}`} />
      <div className="relative w-full">
        <img src={storePhoto(service.photoUrl)} alt={service.name} className="aspect-[4/3] w-full object-cover sm:aspect-[16/7]" />
        <Link to="/loja" aria-label="Voltar para a loja" className="absolute left-4 top-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#1D0B3D] shadow-lg transition hover:bg-violet-50">
          <ArrowLeft className="h-6 w-6" aria-hidden="true" />
        </Link>
        {service.badge && (
          <span className="absolute bottom-4 left-4 rounded-full bg-[#7b2ff7] px-4 py-2 text-base font-black text-white shadow-lg">{service.badge}</span>
        )}
      </div>

      <div className="mx-auto w-full max-w-3xl px-4 pb-32 pt-8 sm:px-6 lg:pb-12">
        <p className="text-sm font-black uppercase tracking-[0.18em] text-[#7b2ff7]">{OWN_SERVICE_CATEGORY_LABELS[service.category] || service.category}</p>
        <h1 className="mt-1 text-3xl font-black leading-tight text-[#1D0B3D] sm:text-4xl">{service.name}</h1>
        <p className="mt-2 text-lg font-semibold text-slate-600">{service.shortDescription}</p>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1.5 text-sm font-black text-[#7b2ff7]"><Sparkles className="h-4 w-4" /> Feito pela equipe Nextia</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1.5 text-sm font-black text-[#7b2ff7]"><ShieldCheck className="h-4 w-4" /> Você aprova a prévia antes da entrega</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1.5 text-sm font-black text-[#7b2ff7]"><CalendarClock className="h-4 w-4" /> Entrega em até {service.deliveryDays} dias</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1.5 text-sm font-black text-[#7b2ff7]"><Headset className="h-4 w-4" /> Suporte real</span>
        </div>

        {service.ratings ? (
          <p className="mt-4 flex items-center gap-2 text-base font-black text-slate-700">
            <Star className="h-5 w-5 text-amber-400" fill="currentColor" aria-hidden="true" />
            {(service.avgRating || 0).toFixed(1).replace('.', ',')} · {service.ratings} avaliação(ões) de clientes
          </p>
        ) : null}
        {service.requiresSite && (
          <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-base font-bold text-amber-900">
            Este serviço funciona junto do seu site Nextia. Se você ainda não tem,{' '}
            <Link to="/loja/testar" className="font-black text-[#7b2ff7] underline">monte sua demonstração gratuita</Link>{' '}
            primeiro — depois o bot já nasce ligado no seu número.
          </p>
        )}

        <div className="mt-6 rounded-3xl border border-violet-100 bg-white p-5 shadow-sm">
          {dualMode ? (
            <>
              <h2 className="text-xl font-black text-[#1D0B3D]">Como você quer contratar?</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2" role="radiogroup" aria-label="Forma de contratação">
                <button
                  type="button"
                  role="radio"
                  aria-checked={purchaseMode === 'mensal'}
                  onClick={() => setPurchaseMode('mensal')}
                  className={`rounded-3xl border-2 p-5 text-left transition ${purchaseMode === 'mensal' ? 'border-[#7b2ff7] bg-violet-50 shadow-lg shadow-violet-600/10' : 'border-slate-200 bg-white hover:border-violet-300'}`}
                >
                  <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-sm font-black text-emerald-800">Recomendado</span>
                  <span className="mt-3 block text-xl font-black text-[#1D0B3D]">Mensal — {formatBRL(service.monthlyCents)}/mês</span>
                  {service.priceCents > 0 && <span className="mt-1 block text-base font-semibold text-slate-600">+ {formatBRL(service.priceCents)} de montagem (uma vez)</span>}
                  <span className="mt-3 block space-y-1.5 text-base leading-6 text-slate-700">
                    {service.monthlyIncludes.map((entry) => (
                      <span key={entry} className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />{entry}</span>
                    ))}
                  </span>
                  <span className="mt-3 block text-sm font-semibold text-slate-500">Cancele quando quiser, direto no painel.</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={purchaseMode === 'avulso'}
                  onClick={() => setPurchaseMode('avulso')}
                  className={`rounded-3xl border-2 p-5 text-left transition ${purchaseMode === 'avulso' ? 'border-[#7b2ff7] bg-violet-50 shadow-lg shadow-violet-600/10' : 'border-slate-200 bg-white hover:border-violet-300'}`}
                >
                  <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm font-black text-slate-700">Pagamento único</span>
                  <span className="mt-3 block text-xl font-black text-[#1D0B3D]">{service.oneTimeLabel || 'Avulso'} — {formatBRL(service.oneTimePriceCents)}</span>
                  <span className="mt-3 block space-y-1.5 text-base leading-6 text-slate-700">
                    {service.benefits.slice(0, 4).map((entry) => (
                      <span key={entry} className="flex gap-2"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />{entry}</span>
                    ))}
                  </span>
                  <span className="mt-3 block text-sm font-semibold text-slate-500">Sem mensalidade. Depois, contrate o mensal quando quiser.</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-4xl font-black text-[#7b2ff7] sm:text-5xl">{price.main}</p>
              <p className="mt-1 text-lg font-semibold text-slate-600">{price.detail}</p>
              {service.billingType === 'recurring' && (
                <p className="mt-2 text-base font-semibold text-slate-500">
                  Primeiro pagamento: {formatBRL(summary?.totalCents || 0)} ({service.priceCents > 0 ? 'montagem + 1ª mensalidade' : '1ª mensalidade'}). Depois, {formatBRL(service.monthlyCents)}/mês. Cancele quando quiser no painel.
                </p>
              )}
            </>
          )}
        </div>

        <h2 className="mt-8 text-2xl font-black text-[#1D0B3D]">O que você recebe</h2>
        <ul className="mt-3 space-y-2.5">
          {service.benefits.map((benefit) => (
            <li key={benefit} className="flex gap-2.5 text-lg leading-7 text-slate-700">
              <Check className="mt-1 h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" /> {benefit}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-base font-semibold text-slate-600">
          Prazo: até {service.deliveryDays} dias após o pagamento e o briefing completo. Inclui {service.adjustmentsIncluded} rodada(s) de ajuste na prévia.
        </p>

        {service.billingType === 'recurring' && !dualMode && service.monthlyIncludes.length > 0 && (
          <div className="mt-6 rounded-3xl border border-violet-200 bg-violet-50 p-5">
            <h2 className="text-xl font-black text-[#1D0B3D]">O que entra todo mês</h2>
            <ul className="mt-3 space-y-2">
              {service.monthlyIncludes.map((entry) => (
                <li key={entry} className="flex gap-2.5 text-lg leading-7 text-slate-700"><Check className="mt-1 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> {entry}</li>
              ))}
            </ul>
            <p className="mt-3 text-base leading-7 text-slate-600">
              Todo mês você recebe a entrega no painel (Meus Serviços), aprova a prévia e pode pausar ou cancelar a assinatura quando quiser.
            </p>
          </div>
        )}

        <div id="briefing-servico" className="mt-8 scroll-mt-6">
          <h2 className="text-2xl font-black text-[#1D0B3D]">Conte sobre o seu negócio</h2>
          <p className="mt-1 text-base font-semibold text-slate-600">Responda e veja a prévia mudar aqui na tela — sem custo e sem compromisso.</p>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              {service.briefingSchema.map((field) => (
                <label key={field.key} className="block">
                  <span className="text-base font-black text-slate-800">{field.label}{field.required ? ' *' : ''}</span>
                  {field.hint && <span className="mt-0.5 block text-sm font-semibold text-slate-500">{field.hint}</span>}
                  {field.type === 'select' ? (
                    <select
                      value={briefing[field.key] || ''}
                      onChange={(event) => setBriefing((current) => ({ ...current, [field.key]: event.target.value }))}
                      className="mt-1.5 min-h-12 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]"
                    >
                      <option value="">Escolha…</option>
                      {(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      value={briefing[field.key] || ''}
                      onChange={(event) => setBriefing((current) => ({ ...current, [field.key]: event.target.value }))}
                      rows={4}
                      className="mt-1.5 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 py-3 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]"
                    />
                  ) : (
                    <input
                      value={briefing[field.key] || ''}
                      onChange={(event) => setBriefing((current) => ({ ...current, [field.key]: event.target.value }))}
                      className="mt-1.5 min-h-12 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]"
                    />
                  )}
                </label>
              ))}
              <label className="block">
                <span className="text-base font-black text-slate-800">Arquivos para a produção (opcional)</span>
                <span className="mt-0.5 block text-sm font-semibold text-slate-500">Foto, logo, vídeo ou referências — até 6 arquivos (PNG, JPG, PDF, ZIP ou MP4), somando cerca de 4 MB.</span>
                <span className="mt-1.5 flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-white px-4 text-base font-bold text-[#7b2ff7]">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                  {briefingFiles.length ? briefingFiles.map((file) => file.name).join(', ') : 'Enviar arquivos'}
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf,application/zip,video/mp4"
                  className="sr-only"
                  onChange={(event) => void handleBriefingFiles(event.target.files)}
                />
              </label>
              {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-700" role="alert">{error}</p>}
            </div>
            <div className="lg:sticky lg:top-6">
              <OwnServicePreview service={service} briefing={briefing} purchaseMode={purchaseMode} />
              <p className="mt-2 text-center text-sm font-semibold text-slate-500">Prévia ilustrativa gerada do seu briefing. A entrega final é produzida pela equipe Nextia e aprovada por você no painel.</p>
            </div>
          </div>
        </div>

        {service.reviews && service.reviews.length > 0 && (
          <div className="mt-8">
            <h2 className="text-2xl font-black text-[#1D0B3D]">Avaliações de clientes</h2>
            <div className="mt-3 space-y-3">
              {service.reviews.map((review, index) => (
                <blockquote key={index} className="rounded-3xl border border-violet-100 bg-white p-4">
                  <span className="flex gap-0.5 text-amber-400" aria-label={`${review.rating} de 5 estrelas`}>
                    {Array.from({ length: review.rating }).map((_, star) => <Star key={star} className="h-5 w-5" fill="currentColor" aria-hidden="true" />)}
                  </span>
                  {review.comment && <p className="mt-1.5 text-base leading-6 text-slate-700">“{review.comment}”</p>}
                </blockquote>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 rounded-3xl border border-violet-200 bg-violet-50 p-5">
          <h2 className="text-xl font-black text-[#1D0B3D]">Como funciona, passo a passo</h2>
          <ol className="mt-3 space-y-2.5 text-lg leading-7 text-slate-700">
            {service.flowSteps.map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7b2ff7] text-base font-black text-white">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <p className="mt-6 text-lg leading-8 text-slate-700">{service.description}</p>

        <div className="mt-6 hidden lg:block">
          <button
            type="button"
            onClick={handleOrder}
            className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-xl font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
          >
            Pedir agora · {formatBRL(summary?.totalCents || 0)} <ArrowRight className="h-6 w-6" aria-hidden="true" />
          </button>
          <p className="mt-3 text-center text-base font-semibold text-slate-500">
            {summary?.recurring ? `Hoje: ${formatBRL(summary.totalCents)} · depois ${formatBRL(summary.monthlyCents)}/mês, cancele quando quiser.` : 'Pagamento único via Mercado Pago (Pix ou cartão).'}
          </p>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 w-full border-t border-violet-100 bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={handleOrder}
          className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
        >
          Pedir agora · {formatBRL(summary?.totalCents || 0)} <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <NiaBubble message={`Quer ajuda com o ${service.name}? Responda o briefing que eu já vejo a prévia com você — e depois acompanho sua entrega até aprovar. 💜`} />
    </StoreShell>
  );
}
