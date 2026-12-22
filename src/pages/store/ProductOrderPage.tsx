import { useEffect, useState, type FormEvent } from 'react';
import { storePhoto } from '../../data/storePhotos';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, MailWarning, ShieldCheck, Truck } from 'lucide-react';
import Seo from '../../components/seo/Seo';
import StoreShell from '../../components/store/StoreShell';
import { ART_MODE_LABELS, buildSelectionSummary, deliveryLabel, formatBRL, isPremiumModel, normalizeArtMode, partnerWarrantyLabel, PREMIUM_CONSENT_TEXT, productionLabel, type StoreQuoteSummaryLine } from '../../data/storeCatalog';
import { clearOrderDraft, readOrderDraft, useStoreProduct } from '../../hooks/useStoreProducts';
import { useAuth } from '../../context/AuthContext';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

function maskCep(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

interface OrderResponse {
  supplierOrderId?: string;
  commercialOrderId?: string;
  publicCode?: string;
  checkoutUrl?: string;
  totalCents?: number;
  status?: string;
  error?: string;
  errors?: string[];
}

export default function ProductOrderPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { product, loading, notFound } = useStoreProduct(slug);

  // Rascunho do configurador (obrigatório: sem ele, volta ao detalhe).
  const [draft] = useState(() => readOrderDraft());
  const quantity = Math.max(1, draft?.quantity || 1);
  const [customerName, setCustomerName] = useState('');
  const [cep, setCep] = useState('');
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [complement, setComplement] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('SP');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [emailUnverified, setEmailUnverified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [placedCode, setPlacedCode] = useState('');
  const [tmConsent, setTmConsent] = useState(false);
  const [tmAccountEmail, setTmAccountEmail] = useState('');

  const returnPath = `/loja/${slug || ''}/pedir`;

  // Sem rascunho do configurador: volta ao detalhe com aviso (nada é perdido,
  // o cliente configura e toca em "Pedir agora").
  useEffect(() => {
    if (!draft || draft.slug !== slug) {
      navigate(`/loja/${slug || ''}`, {
        replace: true,
        state: { notice: 'Configure o produto do seu jeito e toque em "Pedir agora" para finalizar o pedido.' },
      });
    }
  }, [draft, slug, navigate]);

  // Visitante deslogado VÊ o resumo do pedido primeiro (defeito 22/12: o
  // redirecionamento automático para /login escondia o resumo). O login só é
  // pedido no bloco abaixo do resumo, com retorno para esta página e o
  // rascunho preservado em sessionStorage — nada das seleções se perde.
  const loginHref = `/login?redirect=${encodeURIComponent(returnPath)}`;
  const registerHref = `/cadastro?redirect=${encodeURIComponent(returnPath)}`;

  useEffect(() => {
    if (user?.name) setCustomerName((current) => current || user.name);
    if (user?.email) setTmAccountEmail((current) => current || user.email);
  }, [user]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!customerName.trim()) next.customerName = 'Informe seu nome completo.';
    if (cep.replace(/\D/g, '').length !== 8) next.cep = 'CEP inválido — use 8 números.';
    if (!street.trim()) next.street = 'Informe a rua.';
    if (!number.trim()) next.number = 'Informe o número.';
    if (!neighborhood.trim()) next.neighborhood = 'Informe o bairro.';
    if (!city.trim()) next.city = 'Informe a cidade.';
    if (!state) next.state = 'Selecione o estado.';
    if (quantity < 1 || quantity > 10000) next.quantity = 'Quantidade inválida — volte e ajuste no produto.';
    if (product && isPremiumModel(product)) {
      if (!tmConsent) next.tmConsent = 'Autorize a criação da sua conta TemplateMonster para continuar — é nela que a licença do modelo fica em seu nome.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tmAccountEmail.trim())) next.tmAccountEmail = 'Informe o e-mail que será usado na sua conta TemplateMonster.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError('');
    setServerErrors([]);
    setEmailUnverified(false);
    if (!product || !draft || !validate()) return;
    setSubmitting(true);
    try {
      const response = await fetch('/api/store/product-orders', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productSlug: product.slug,
          selections: draft.selections,
          quantity,
          widthM: draft.widthM,
          heightM: draft.heightM,
          art: draft.art,
          // Trava de divergência: com cotação confirmada pelo servidor, o
          // pedido só nasce se o total recalculado for o mesmo exibido.
          expectedTotalCents: draft.quote && !draft.quote.estimated ? draft.quote.saleCents : undefined,
          customerName: customerName.trim(),
          address: {
            cep: cep.replace(/\D/g, ''),
            street: street.trim(),
            number: number.trim(),
            complement: complement.trim(),
            neighborhood: neighborhood.trim(),
            city: city.trim(),
            state,
          },
          notes: notes.trim(),
          tmConsent: product && isPremiumModel(product) ? tmConsent : undefined,
          tmAccountEmail: product && isPremiumModel(product) ? tmAccountEmail.trim() : undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as OrderResponse;
      if (response.status === 401) {
        navigate(`/login?redirect=${encodeURIComponent(returnPath)}`, { replace: true });
        return;
      }
      if (response.status === 403) {
        setEmailUnverified(true);
        setSubmitError(data.error || 'Confirme seu e-mail para concluir o pedido.');
        return;
      }
      if (!response.ok) {
        // Erros do servidor são exibidos sem perder o rascunho nem o formulário.
        if (Array.isArray(data.errors) && data.errors.length > 0) setServerErrors(data.errors);
        setSubmitError(data.error || 'Não foi possível registrar o pedido agora. Tente novamente em instantes.');
        return;
      }
      clearOrderDraft();
      if (data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      // Sem URL de pagamento: nunca simular pagamento aprovado — mostra o código e orienta.
      setPlacedCode(data.publicCode || '');
      setSubmitError('Pedido registrado, mas o pagamento não foi iniciado. Acompanhe em Meus Serviços ou fale com o suporte.');
    } catch {
      setSubmitError('Sem conexão com o servidor. Verifique sua internet e tente de novo.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <StoreShell activeNav="loja" hideBottomNav>
        <div className="mx-auto w-full max-w-3xl animate-pulse px-4 py-10 sm:px-6" aria-label="Carregando pedido">
          <div className="h-8 w-1/2 rounded bg-violet-100" />
          <div className="mt-6 h-40 rounded-3xl bg-violet-50" />
          <div className="mt-6 h-64 rounded-3xl bg-violet-50" />
        </div>
      </StoreShell>
    );
  }

  if (notFound || !product || product.kind !== 'produto') {
    return (
      <StoreShell activeNav="loja">
        <Seo title="Produto não encontrado" description="O produto procurado não está disponível para pedido." path={returnPath} noindex />
        <div className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:px-6">
          <h1 className="text-3xl font-black text-[#1D0B3D]">Este produto não está disponível para pedido</h1>
          <p className="mt-3 text-lg leading-7 text-slate-600">Volte para a loja e escolha um dos produtos parceiros disponíveis.</p>
          <Link to="/loja" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white transition hover:bg-[#6825d6]">
            Voltar para a loja
          </Link>
        </div>
      </StoreShell>
    );
  }

  const unitCents = product.priceCents ?? 0;
  const quote = draft?.quote;
  const totalCents = quote?.saleCents ?? unitCents * quantity;

  // Atributos escolhidos: montados das seleções do rascunho (a mesma fonte
  // enviada ao servidor) — resumo, pedido e itens gravados idênticos.
  const summaryLines: StoreQuoteSummaryLine[] = draft
    ? buildSelectionSummary(product.optionGroups || [], draft.selections, { widthM: draft.widthM, heightM: draft.heightM })
    : quote?.summary || [];
  const artGroupKey = (product.optionGroups || []).find((group) => group.inputType === 'art')?.key;
  const artMode = draft?.art ? normalizeArtMode(draft.art.mode) : null;

  const inputClass = (field: string) =>
    `min-h-12 w-full rounded-2xl border px-4 text-base text-slate-900 outline-none transition focus:border-[#7b2ff7] focus:ring-2 focus:ring-violet-200 ${errors[field] ? 'border-red-300 bg-red-50' : 'border-slate-300 bg-white'}`;
  const labelClass = 'mb-1.5 block text-base font-bold text-[#2A1454]';
  const errorClass = 'mt-1 text-sm font-semibold text-red-600';

  return (
    <StoreShell activeNav="loja" hideBottomNav>
      <Seo title={`Pedir ${product.name} | Loja Nextia`} description="Informe o endereço de entrega e pague para confirmar seu pedido." path={returnPath} noindex />

      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:py-10">
        <Link to={`/loja/${product.slug}`} className="inline-flex min-h-11 items-center gap-2 text-base font-bold text-[#7b2ff7] hover:underline">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar ao produto
        </Link>
        <h1 className="mt-3 text-3xl font-black text-[#1D0B3D] sm:text-4xl">Finalizar pedido</h1>
        <p className="mt-2 text-lg leading-7 text-slate-600">Confira o resumo do seu pedido{user ? ', informe onde entregar e pague para confirmar' : ''}. A produção parceira começa após a confirmação do pagamento.</p>

        {/* Resumo completo da configuração */}
        <section className="mt-6 rounded-3xl border border-violet-100 bg-white p-4 sm:p-5" aria-label="Resumo do pedido">
          <div className="flex gap-4">
            <img src={storePhoto(product.photoUrl)} alt={product.name} loading="lazy" className="h-24 w-24 shrink-0 rounded-2xl object-cover sm:h-28 sm:w-28" />
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-black text-[#1D0B3D]">{product.name}</h2>
              <p className="mt-1 text-base font-semibold text-slate-600">Quantidade: {quantity.toLocaleString('pt-BR')}</p>
              {typeof product.deliveryDays === 'number' && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500">
                  <Truck className="h-4 w-4" aria-hidden="true" /> {productionLabel(product) ? `${productionLabel(product)} · ` : ''}{deliveryLabel(product).replace(/^e/, 'E')}
                </p>
              )}
              {partnerWarrantyLabel(product) && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {partnerWarrantyLabel(product)}
                </p>
              )}
              {errors.quantity && <p className={errorClass}>{errors.quantity}</p>}
            </div>
          </div>

          {summaryLines.length > 0 && (
            <dl className="mt-4 space-y-1.5 border-t border-violet-50 pt-4">
              {summaryLines
                .filter((line) => line.groupKey !== artGroupKey)
                .map((line) => (
                  <div key={line.groupKey} className="flex flex-wrap gap-x-2 text-base">
                    <dt className="font-bold text-slate-500">{line.groupLabel}:</dt>
                    <dd className="font-black text-[#1D0B3D]">{line.label}</dd>
                  </div>
                ))}
              {draft?.art && artMode && (
                <div className="flex flex-wrap gap-x-2 text-base">
                  <dt className="font-bold text-slate-500">Arte:</dt>
                  <dd className="font-black text-[#1D0B3D]">
                    {ART_MODE_LABELS[artMode]}
                    {draft.art.fileName && <span className="font-semibold text-slate-600"> · arquivo: {draft.art.fileName}</span>}
                    {artMode === 'criar-com-minha-logo' && (draft.art.businessName || draft.art.colors || draft.art.textInfo) && (
                      <span className="block font-semibold text-slate-600">
                        {draft.art.businessName && <>Negócio: {draft.art.businessName} </>}
                        {draft.art.colors && <>· Cores: {draft.art.colors} </>}
                        {draft.art.textInfo && <>· Texto: {draft.art.textInfo}</>}
                      </span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="mt-4 border-t border-violet-50 pt-4">
            {quote?.breakdown?.length ? (
              <ul className="space-y-1.5">
                {quote.breakdown.map((line, index) => (
                  <li key={`${line.label}-${index}`} className="flex items-baseline justify-between gap-3 text-base">
                    <span className="text-slate-600">{line.label}</span>
                    <span className="font-bold text-[#1D0B3D]">{formatBRL(line.amountCents)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-baseline justify-between gap-3 text-base">
                <span className="text-slate-600">Produto ({quantity.toLocaleString('pt-BR')} × {formatBRL(unitCents)})</span>
                <span className="font-bold text-[#1D0B3D]">{formatBRL(totalCents)}</span>
              </p>
            )}
            <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-violet-100 pt-3">
              <span className="text-lg font-black text-[#1D0B3D]">Total</span>
              <span className="text-3xl font-black text-[#7b2ff7]">{formatBRL(totalCents)}</span>
            </p>
            {quote?.estimated && (
              <p className="mt-1 text-sm font-semibold text-slate-500">Estimativa — o valor final é confirmado pelo servidor ao registrar o pedido.</p>
            )}
          </div>

        {isPremiumModel(product) && (
          <section className="mt-6 rounded-3xl border-2 border-violet-200 bg-violet-50 p-4 sm:p-5" aria-label="Sua conta TemplateMonster">
            <h2 className="text-xl font-black text-[#1D0B3D]">Sua conta TemplateMonster</h2>
            <p className="mt-2 text-base leading-7 text-slate-700">
              A licença deste modelo fica em seu nome, na sua conta TemplateMonster. Após o pagamento, criamos a conta com o seu e-mail,
              você recebe o link para ativar e definir a sua senha, e compramos a licença na sua conta. A Nextia nunca guarda a sua senha.
            </p>
            <label className="mt-4 block">
              <span className={labelClass}>E-mail da sua conta TemplateMonster</span>
              <input
                type="email"
                value={tmAccountEmail}
                onChange={(event) => setTmAccountEmail(event.target.value)}
                className={inputClass('tmAccountEmail')}
                autoComplete="email"
                placeholder="seu@email.com"
              />
              {errors.tmAccountEmail && <span className={errorClass}>{errors.tmAccountEmail}</span>}
            </label>
            <label className="mt-4 flex items-start gap-3 rounded-2xl border border-violet-200 bg-white p-4">
              <input
                type="checkbox"
                checked={tmConsent}
                onChange={(event) => setTmConsent(event.target.checked)}
                className="mt-1 h-6 w-6 shrink-0 accent-[#7b2ff7]"
              />
              <span className="text-base leading-7 text-slate-800">{PREMIUM_CONSENT_TEXT}</span>
            </label>
            {errors.tmConsent && <p className={errorClass}>{errors.tmConsent}</p>}
          </section>
        )}

          <Link
            to={`/loja/${product.slug}`}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-[#7b2ff7] px-5 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar e ajustar
          </Link>
        </section>

        {emailUnverified && (
          <div className="mt-5 flex gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-5" role="alert">
            <MailWarning className="h-7 w-7 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="text-lg font-black text-amber-950">Confirme seu e-mail para pedir</p>
              <p className="mt-1 text-base leading-6 text-amber-900">Enviamos um link de confirmação para o seu e-mail. Você pode reenviar o link na página da sua conta.</p>
              <Link to="/painel/configuracoes" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-amber-600 px-5 text-base font-bold text-white transition hover:bg-amber-700">
                Ir para minha conta
              </Link>
            </div>
          </div>
        )}

        {submitError && !emailUnverified && (
          <div className="mt-5 rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-base font-semibold text-red-800" role="alert">
            <p>{submitError}</p>
            {serverErrors.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {serverErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 font-medium">Suas escolhas e o endereço continuam salvos aqui — é só corrigir e tentar de novo.</p>
            {placedCode && <span className="mt-1 block">Código do pedido: <strong>{placedCode}</strong> — <Link to="/painel/meus-servicos" className="underline">acompanhar em Meus Serviços</Link>.</span>}
          </div>
        )}

        {!authLoading && !user && (
          <section className="mt-6 rounded-3xl border-2 border-violet-200 bg-violet-50 p-5 sm:p-6" aria-label="Entrar para concluir o pedido">
            <h2 className="text-2xl font-black text-[#1D0B3D]">Entre para concluir o pedido</h2>
            <p className="mt-2 text-lg leading-7 text-slate-700">
              O resumo acima está guardado — suas escolhas não se perdem. Entre na sua conta (ou crie uma em 1 minuto)
              e você volta direto para este pedido para informar o endereço e pagar.
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <Link to={loginHref} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]">
                <Lock className="h-5 w-5" aria-hidden="true" /> Entrar e continuar
              </Link>
              <Link to={registerHref} className="inline-flex min-h-14 flex-1 items-center justify-center rounded-full border-2 border-[#7b2ff7] px-6 text-lg font-black text-[#7b2ff7] transition hover:bg-white">
                Criar conta grátis
              </Link>
            </div>
          </section>
        )}

        {user && (
        <form onSubmit={(event) => void handleSubmit(event)} className="mt-6 space-y-5 rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" noValidate>
          <h2 className="text-2xl font-black text-[#1D0B3D]">Endereço de entrega</h2>
          <div>
            <label htmlFor="order-name" className={labelClass}>Nome completo</label>
            <input id="order-name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} className={inputClass('customerName')} autoComplete="name" placeholder="Seu nome" />
            {errors.customerName && <p className={errorClass}>{errors.customerName}</p>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="order-cep" className={labelClass}>CEP</label>
              <input id="order-cep" value={cep} onChange={(event) => setCep(maskCep(event.target.value))} className={inputClass('cep')} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" />
              {errors.cep && <p className={errorClass}>{errors.cep}</p>}
            </div>
            <div>
              <label htmlFor="order-state" className={labelClass}>Estado (UF)</label>
              <select id="order-state" value={state} onChange={(event) => setState(event.target.value)} className={inputClass('state')}>
                {UFS.map((uf) => (
                  <option key={uf} value={uf}>{uf}</option>
                ))}
              </select>
              {errors.state && <p className={errorClass}>{errors.state}</p>}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-[1fr_140px]">
            <div>
              <label htmlFor="order-street" className={labelClass}>Rua</label>
              <input id="order-street" value={street} onChange={(event) => setStreet(event.target.value)} className={inputClass('street')} autoComplete="street-address" placeholder="Nome da rua" />
              {errors.street && <p className={errorClass}>{errors.street}</p>}
            </div>
            <div>
              <label htmlFor="order-number" className={labelClass}>Número</label>
              <input id="order-number" value={number} onChange={(event) => setNumber(event.target.value)} className={inputClass('number')} placeholder="123" />
              {errors.number && <p className={errorClass}>{errors.number}</p>}
            </div>
          </div>
          <div>
            <label htmlFor="order-complement" className={labelClass}>Complemento (opcional)</label>
            <input id="order-complement" value={complement} onChange={(event) => setComplement(event.target.value)} className={inputClass('complement')} placeholder="Loja, sala, ponto de referência..." />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="order-neighborhood" className={labelClass}>Bairro</label>
              <input id="order-neighborhood" value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)} className={inputClass('neighborhood')} placeholder="Seu bairro" />
              {errors.neighborhood && <p className={errorClass}>{errors.neighborhood}</p>}
            </div>
            <div>
              <label htmlFor="order-city" className={labelClass}>Cidade</label>
              <input id="order-city" value={city} onChange={(event) => setCity(event.target.value)} className={inputClass('city')} autoComplete="address-level2" placeholder="Sua cidade" />
              {errors.city && <p className={errorClass}>{errors.city}</p>}
            </div>
          </div>
          <div>
            <label htmlFor="order-notes" className={labelClass}>Observações (opcional)</label>
            <textarea id="order-notes" value={notes} onChange={(event) => setNotes(event.target.value)} className={`${inputClass('notes')} min-h-24 py-3`} placeholder="Ex.: nome da arte, cores, tamanho..." maxLength={500} />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock className="h-5 w-5" aria-hidden="true" />
            {submitting ? 'Registrando pedido...' : `Pagar e pedir · ${formatBRL(totalCents)}`}
          </button>
          <p className="text-center text-sm font-medium leading-6 text-slate-500">
            Você será redirecionado para o pagamento seguro. O pedido só é confirmado após o pagamento aprovado.
          </p>
        </form>
        )}
      </div>
    </StoreShell>
  );
}
