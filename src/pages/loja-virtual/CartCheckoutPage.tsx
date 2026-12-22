import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ImageOff, Lock, MapPin, Store, Ticket, Trash2, Truck } from 'lucide-react';
import { productPhotoSrc } from '../../components/loja-virtual/ProductCard';
import { EmptyState, ErrorBanner, ExampleDataChip, Field, LoadingBlock, QtyStepper, btnPrimary, btnSecondary, inputCls } from '../../components/loja-virtual/ui';
import { useAuth } from '../../context/AuthContext';
import {
  LvApiError,
  createOrder,
  fetchMyAddresses,
  fetchServerCart,
  quoteCart,
  syncServerCart,
  type LvCartQuote,
  formatMoney,
  loginRedirectUrl,
  lvErrorMessage,
  resolvePalette,
  useCart,
  useStorefront,
  type LvAddress,
} from '../../hooks/useVirtualStore';

// /loja-virtual/:storeSlug/carrinho — carrinho + fechamento do pedido.
// O pagamento é sempre o do servidor (checkoutUrl do Mercado Pago); sem API,
// mostramos o erro — nunca simulamos pagamento aprovado.

const EMPTY_ADDRESS: LvAddress = { label: 'Casa', cep: '', street: '', number: '', complement: '', district: '', city: '', state: '' };

function addressSummary(address: LvAddress): string {
  return [address.street, address.number, address.complement, address.district, address.city, address.state, address.cep]
    .filter(Boolean)
    .join(', ');
}

export default function CartCheckoutPage() {
  const { storeSlug = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { data, notFound, error, loading, reload } = useStorefront(storeSlug);
  const cart = useCart(storeSlug);

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponNotice, setCouponNotice] = useState('');
  const [quote, setQuote] = useState<LvCartQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [mode, setMode] = useState<'entrega' | 'retirada'>('entrega');
  const [addresses, setAddresses] = useState<LvAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('novo');
  const [newAddress, setNewAddress] = useState<LvAddress>(EMPTY_ADDRESS);
  const [addressesError, setAddressesError] = useState('');
  const [removeIndex, setRemoveIndex] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{ publicCode?: string; totalCents?: number } | null>(null);

  const store = data?.store;
  const palette = useMemo(() => resolvePalette(store), [store]);

  useEffect(() => {
    if (store) document.title = `Carrinho — ${store.name}`;
  }, [store]);

  useEffect(() => {
    if (store && !store.deliveryConfig.pickupEnabled) setMode('entrega');
  }, [store]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    if (cart.items.length === 0) {
      fetchServerCart(storeSlug)
        .then((items) => {
          if (!cancelled && items && items.length > 0) cart.update(items);
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, storeSlug]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      syncServerCart(storeSlug, cart.items).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [user, storeSlug, cart.items]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchMyAddresses()
      .then((list) => {
        if (cancelled) return;
        setAddresses(list);
        if (list.length > 0) setSelectedAddressId(list.find((entry) => entry.isDefault)?.id || list[0].id || 'novo');
      })
      .catch((err: unknown) => {
        if (!cancelled) setAddressesError(lvErrorMessage(err, 'Não foi possível carregar seus endereços salvos. Você pode preencher um novo abaixo.'));
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const runQuote = async (couponCode: string) => {
    if (cart.items.length === 0) {
      setQuote(null);
      return null;
    }
    setQuoting(true);
    try {
      const result = await quoteCart({
        storeSlug,
        items: cart.items.map((item) => ({
          productId: item.productId,
          variationLabel: item.variationLabel,
          variationSelections: item.variationSelections,
          qty: item.qty,
        })),
        couponCode: couponCode || undefined,
        deliveryMode: mode,
      });
      setQuote(result);
      return result;
    } catch (err) {
      setQuote(null);
      throw err;
    } finally {
      setQuoting(false);
    }
  };

  const cartSignature = cart.items
    .map((item) => `${item.productId}:${item.variationLabel || ''}:${item.qty}`)
    .join('|');
  useEffect(() => {
    if (cart.items.length === 0) {
      setQuote(null);
      return;
    }
    const timer = window.setTimeout(() => {
      runQuote(appliedCoupon).catch((err: unknown) => {
        if (appliedCoupon) {
          setAppliedCoupon('');
          setCouponNotice(lvErrorMessage(err, 'O cupom não vale mais para este carrinho.'));
          void runQuote('').catch(() => undefined);
        }
      });
    }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartSignature, mode]);

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-[#FBF9FF] px-4 py-10 sm:px-6 lg:px-10">
        <LoadingBlock label="Carregando seu carrinho…" />
      </div>
    );
  }

  if (notFound || !data || !store) {
    return (
      <div className="min-h-screen w-full bg-[#FBF9FF] px-4 py-10 sm:px-6 lg:px-10">
        <EmptyState title="Loja não encontrada" text={error || 'Confira o endereço da loja e tente de novo.'}>
          <button type="button" onClick={reload} className={btnPrimary}>
            Tentar de novo
          </button>
          <Link to="/loja-virtual" className={btnSecondary}>
            Ver lojas virtuais
          </Link>
        </EmptyState>
      </div>
    );
  }

  const delivery = store.deliveryConfig;
  const subtotal = quote?.subtotalCents ?? cart.subtotalCents;
  const discountCents = quote?.discountCents ?? 0;
  const freeAbove = quote?.freeAboveCents ?? delivery.freeAboveCents ?? 0;
  const freeShipping = mode === 'entrega' && freeAbove > 0 && subtotal - discountCents >= freeAbove;
  const shippingCents = quote?.deliveryFeeCents
    ?? (mode === 'retirada' ? 0 : freeShipping ? 0 : delivery.deliveryFeeCents);
  const totalEstimate = quote?.totalCents ?? subtotal - discountCents + shippingCents;
  const missingForFree = mode === 'entrega' && freeAbove > 0 && subtotal - discountCents < freeAbove
    ? freeAbove - (subtotal - discountCents) : 0;

  const selectedAddress: LvAddress | null =
    mode === 'retirada'
      ? null
      : selectedAddressId === 'novo'
        ? newAddress
        : addresses.find((entry) => entry.id === selectedAddressId) || null;

  const applyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponNotice('Digite o código do cupom para aplicar.');
      return;
    }
    try {
      const result = await runQuote(code);
      if (result && result.discountCents > 0) {
        setAppliedCoupon(code);
        setCouponNotice(`Cupom ${code} aplicado: ${formatMoney(result.discountCents)} de desconto já no total abaixo.`);
      } else {
        setAppliedCoupon('');
        setCouponNotice('Este cupom não gerou desconto neste carrinho.');
      }
    } catch (err) {
      setAppliedCoupon('');
      setCouponNotice(lvErrorMessage(err, 'Cupom inválido para esta loja.'));
      void runQuote('').catch(() => undefined);
    }
  };

  const validateAddress = (): string => {
    if (mode === 'retirada') return '';
    if (!selectedAddress) return 'Escolha um endereço de entrega.';
    if (!selectedAddress.street?.trim() || !selectedAddress.number?.trim() || !selectedAddress.city?.trim() || !selectedAddress.state?.trim()) {
      return 'Preencha rua, número, cidade e estado do endereço de entrega.';
    }
    return '';
  };

  const submit = async () => {
    setSubmitError('');
    if (cart.items.length === 0) {
      setSubmitError('Seu carrinho está vazio.');
      return;
    }
    if (!user) {
      navigate(loginRedirectUrl(`/loja-virtual/${storeSlug}/carrinho`));
      return;
    }
    const addressError = validateAddress();
    if (addressError) {
      setSubmitError(addressError);
      return;
    }
    const overStock = cart.items.find((item) => item.stock && item.qty > item.stock);
    if (overStock) {
      setSubmitError(`"${overStock.name}" tem apenas ${overStock.stock} em estoque. Ajuste a quantidade.`);
      return;
    }
    setSubmitting(true);
    try {
      const result = await createOrder({
        storeSlug,
        items: cart.items.map((item) => ({
          productId: item.productId,
          variationLabel: item.variationLabel,
          variationSelections: item.variationSelections,
          qty: item.qty,
        })),
        couponCode: appliedCoupon || undefined,
        delivery: { mode, address: selectedAddress },
      });
      cart.clear();
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setCreatedOrder({ publicCode: result.publicCode, totalCents: result.totalCents });
    } catch (err) {
      if (err instanceof LvApiError && err.status === 401) {
        navigate(loginRedirectUrl(`/loja-virtual/${storeSlug}/carrinho`));
        return;
      }
      setSubmitError(
        `${lvErrorMessage(err, 'Não foi possível finalizar o pedido agora.')} Nenhum pagamento foi feito — confira os dados e tente de novo.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (createdOrder) {
    return (
      <div className="min-h-screen w-full px-4 py-12 sm:px-6 lg:px-10" style={{ backgroundColor: palette.background, color: palette.text }}>
        <div className="mx-auto max-w-2xl rounded-3xl bg-white p-8 text-center shadow-lg" style={{ border: `2px solid ${palette.primary}22` }}>
          <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-600" aria-hidden="true" />
          <h1 className="mt-4 text-3xl font-black">Pedido criado!</h1>
          <p className="mt-2 text-lg leading-7 opacity-80">
            {createdOrder.publicCode ? (
              <>
                Seu pedido <strong className="font-black">{createdOrder.publicCode}</strong> foi registrado em {store.name}
                {typeof createdOrder.totalCents === 'number' ? <> no valor de <strong className="font-black">{formatMoney(createdOrder.totalCents)}</strong></> : ''}.
              </>
            ) : (
              <>Seu pedido foi registrado em {store.name}.</>
            )}{' '}
            Acompanhe o pagamento e a entrega em Meus pedidos.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/loja-virtual/pedidos" className={btnPrimary}>
              Acompanhar meu pedido
            </Link>
            <Link to={`/loja-virtual/${storeSlug}`} className={btnSecondary}>
              Continuar comprando
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full pb-16" style={{ backgroundColor: palette.background, color: palette.text }}>
      {/* Sobe a Nia flutuante acima do carrinho/CTAs no mobile (widget intacto). */}
      <style>{`@media (max-width: 1023px) { [data-visual-agent-widget] { bottom: calc(96px + env(safe-area-inset-bottom)) !important; } }`}</style>
      <div className="w-full px-4 pt-4 sm:px-6 lg:px-10">
        <Link to={`/loja-virtual/${storeSlug}`} className="inline-flex min-h-11 items-center gap-2 text-base font-black hover:underline" style={{ color: palette.primary }}>
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Continuar comprando em {store.name}
        </Link>
        {store.isDemo && (
          <span className="ml-3 align-middle">
            <ExampleDataChip />
          </span>
        )}
      </div>

      <main className="w-full px-4 py-6 sm:px-6 lg:px-10">
        <h1 className="text-3xl font-black sm:text-4xl">Seu carrinho</h1>

        {store.isDemo && (
          <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-bold text-amber-900" role="status">
            Você está na loja de exemplo da Nextia: dá para montar o carrinho e ver os valores, mas a compra fica desativada aqui. Crie a sua loja para vender de verdade.
          </p>
        )}

        {cart.items.length === 0 ? (
          <div className="mt-6">
            <EmptyState title="Seu carrinho está vazio" text="Volte para a loja, escolha seus produtos e eles aparecem aqui para finalizar a compra.">
              <Link to={`/loja-virtual/${storeSlug}`} className={btnPrimary}>
                Ver produtos da loja
              </Link>
            </EmptyState>
          </div>
        ) : (
          <div className="mt-6 grid w-full gap-6 lg:grid-cols-[1fr_420px]">
            {/* Itens + entrega */}
            <div className="space-y-5">
              <section className="rounded-3xl bg-white p-5 shadow-[0_10px_30px_rgba(43,16,85,0.06)]" style={{ border: `1.5px solid ${palette.primary}22` }} aria-label="Itens do carrinho">
                <ul className="divide-y" style={{ borderColor: `${palette.primary}11` }}>
                  {cart.items.map((item, index) => (
                    <li key={`${item.productId}-${item.variationLabel || ''}-${index}`} className="py-4">
                      <div className="flex gap-4">
                        {item.photoUrl ? (
                          <img src={productPhotoSrc(item.photoUrl)} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" />
                        ) : (
                          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: `${palette.secondary}33`, color: palette.primary }}>
                            <ImageOff className="h-7 w-7" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <Link to={`/loja-virtual/${storeSlug}/produto/${item.productSlug}`} className="text-lg font-black leading-tight hover:underline">
                            {item.name}
                          </Link>
                          {item.variationLabel && <p className="mt-0.5 text-base font-semibold opacity-70">{item.variationLabel}</p>}
                          <p className="mt-1 text-base font-bold" style={{ color: palette.primary }}>
                            {formatMoney(item.priceCents)} <span className="font-semibold opacity-60">cada</span>
                          </p>
                          {item.stock && item.qty > item.stock && (
                            <p className="mt-1 text-base font-bold text-red-700">Só há {item.stock} em estoque — ajuste a quantidade.</p>
                          )}
                          <div className="mt-3 flex flex-wrap items-center gap-3">
                            <QtyStepper
                              qty={item.qty}
                              onChange={(next) => cart.setQty(index, next)}
                              max={item.stock}
                              label={`Quantidade de ${item.name}`}
                            />
                            <span className="text-lg font-black">{formatMoney(item.priceCents * item.qty)}</span>
                            {removeIndex === index ? (
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="text-base font-black text-red-800">Remover este item?</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    cart.removeAt(index);
                                    setRemoveIndex(null);
                                  }}
                                  className="inline-flex min-h-11 items-center rounded-full bg-red-600 px-4 text-base font-black text-white"
                                >
                                  Sim, remover
                                </button>
                                <button type="button" onClick={() => setRemoveIndex(null)} className="inline-flex min-h-11 items-center rounded-full border-2 border-slate-200 px-4 text-base font-black">
                                  Voltar
                                </button>
                              </span>
                            ) : (
                              <button type="button" onClick={() => setRemoveIndex(index)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-base font-black text-red-600 hover:bg-red-50">
                                <Trash2 className="h-5 w-5" aria-hidden="true" /> Remover
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Entrega ou retirada */}
              <section className="rounded-3xl bg-white p-5 shadow-[0_10px_30px_rgba(43,16,85,0.06)]" style={{ border: `1.5px solid ${palette.primary}22` }} aria-label="Forma de recebimento">
                <h2 className="text-2xl font-black">Como você quer receber?</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Entrega ou retirada">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'entrega'}
                    onClick={() => setMode('entrega')}
                    className="flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition"
                    style={mode === 'entrega' ? { borderColor: palette.primary, backgroundColor: `${palette.primary}11` } : { borderColor: '#E7E5F4' }}
                  >
                    <Truck className="h-7 w-7 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
                    <span>
                      <span className="block text-lg font-black">Entrega</span>
                      <span className="block text-base font-semibold opacity-70">
                        {delivery.deliveryFeeCents > 0 ? formatMoney(delivery.deliveryFeeCents) : 'Grátis'}
                        {freeAbove > 0 ? ` · grátis acima de ${formatMoney(freeAbove)}` : ''}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'retirada'}
                    disabled={!delivery.pickupEnabled}
                    onClick={() => setMode('retirada')}
                    className="flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45"
                    style={mode === 'retirada' ? { borderColor: palette.primary, backgroundColor: `${palette.primary}11` } : { borderColor: '#E7E5F4' }}
                  >
                    <Store className="h-7 w-7 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
                    <span>
                      <span className="block text-lg font-black">Retirada na loja</span>
                      <span className="block text-base font-semibold opacity-70">{delivery.pickupEnabled ? 'Sem custo de entrega' : 'Indisponível nesta loja'}</span>
                    </span>
                  </button>
                </div>

                {mode === 'entrega' && (
                  <div className="mt-5">
                    <h3 className="flex items-center gap-2 text-lg font-black">
                      <MapPin className="h-5 w-5" style={{ color: palette.primary }} aria-hidden="true" /> Endereço de entrega
                    </h3>
                    <ErrorBanner message={addressesError} />
                    {user && addresses.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {addresses.map((address) => (
                          <label key={address.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3" style={{ borderColor: selectedAddressId === address.id ? palette.primary : '#E7E5F4' }}>
                            <input
                              type="radio"
                              name="endereco"
                              checked={selectedAddressId === address.id}
                              onChange={() => setSelectedAddressId(address.id || 'novo')}
                              className="h-5 w-5 shrink-0 accent-[#7b2ff7]"
                            />
                            <span className="text-base font-semibold">
                              <strong className="font-black">{address.label || 'Endereço'}</strong> — {addressSummary(address)}
                            </span>
                          </label>
                        ))}
                        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3" style={{ borderColor: selectedAddressId === 'novo' ? palette.primary : '#E7E5F4' }}>
                          <input type="radio" name="endereco" checked={selectedAddressId === 'novo'} onChange={() => setSelectedAddressId('novo')} className="h-5 w-5 shrink-0 accent-[#7b2ff7]" />
                          <span className="text-base font-black">Usar um novo endereço</span>
                        </label>
                      </div>
                    )}
                    {(!user || selectedAddressId === 'novo' || addresses.length === 0) && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Field label="CEP">
                          <input value={newAddress.cep || ''} onChange={(event) => setNewAddress({ ...newAddress, cep: event.target.value })} placeholder="00000-000" className={inputCls} inputMode="numeric" />
                        </Field>
                        <Field label="Cidade *">
                          <input value={newAddress.city || ''} onChange={(event) => setNewAddress({ ...newAddress, city: event.target.value })} placeholder="Sua cidade" className={inputCls} />
                        </Field>
                        <div className="sm:col-span-2">
                          <Field label="Rua / avenida *">
                            <input value={newAddress.street || ''} onChange={(event) => setNewAddress({ ...newAddress, street: event.target.value })} placeholder="Nome da rua" className={inputCls} />
                          </Field>
                        </div>
                        <Field label="Número *">
                          <input value={newAddress.number || ''} onChange={(event) => setNewAddress({ ...newAddress, number: event.target.value })} placeholder="123" className={inputCls} />
                        </Field>
                        <Field label="Complemento">
                          <input value={newAddress.complement || ''} onChange={(event) => setNewAddress({ ...newAddress, complement: event.target.value })} placeholder="Apto, bloco…" className={inputCls} />
                        </Field>
                        <Field label="Bairro">
                          <input value={newAddress.district || ''} onChange={(event) => setNewAddress({ ...newAddress, district: event.target.value })} placeholder="Seu bairro" className={inputCls} />
                        </Field>
                        <Field label="Estado (UF) *">
                          <input value={newAddress.state || ''} onChange={(event) => setNewAddress({ ...newAddress, state: event.target.value.toUpperCase().slice(0, 2) })} placeholder="SP" className={inputCls} maxLength={2} />
                        </Field>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Resumo */}
            <aside className="h-fit rounded-3xl bg-white p-5 shadow-[0_10px_30px_rgba(43,16,85,0.06)] lg:sticky lg:top-4" style={{ border: `1.5px solid ${palette.primary}22` }} aria-label="Resumo do pedido">
              <h2 className="text-2xl font-black">Resumo</h2>

              <div className="mt-4">
                <Field label="Cupom de desconto">
                  <span className="flex gap-2">
                    <input value={couponInput} onChange={(event) => setCouponInput(event.target.value)} placeholder="Ex.: BEMVINDO10" className={inputCls} aria-label="Código do cupom" />
                    <button type="button" onClick={applyCoupon} className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-2xl px-4 text-base font-black text-white" style={{ backgroundColor: palette.primary }}>
                      <Ticket className="h-5 w-5" aria-hidden="true" /> Aplicar
                    </button>
                  </span>
                </Field>
                {couponNotice && <p className="mt-2 text-base font-semibold text-slate-600" role="status">{couponNotice}</p>}
                {appliedCoupon && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon('');
                      setCouponInput('');
                      setCouponNotice('');
                      void runQuote('').catch(() => undefined);
                    }}
                    className="mt-1 min-h-11 text-base font-black text-red-600 hover:underline"
                  >
                    Remover cupom {appliedCoupon}
                  </button>
                )}
              </div>

              <dl className="mt-5 space-y-2.5 text-lg">
                <div className="flex items-center justify-between">
                  <dt className="font-semibold opacity-70">Subtotal ({cart.count} {cart.count === 1 ? 'item' : 'itens'})</dt>
                  <dd className="font-black">{formatMoney(subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="font-semibold opacity-70">Desconto{appliedCoupon ? ` (${appliedCoupon})` : ''}</dt>
                  <dd className="font-black text-emerald-700">
                    {discountCents > 0 ? `- ${formatMoney(discountCents)}` : formatMoney(0)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="font-semibold opacity-70">{mode === 'retirada' ? 'Retirada' : 'Frete'}</dt>
                  <dd className="font-black">{shippingCents === 0 ? 'Grátis' : formatMoney(shippingCents)}</dd>
                </div>
                {missingForFree > 0 && (
                  <p className="rounded-xl px-3 py-2 text-base font-bold" style={{ backgroundColor: `${palette.accent}18`, color: palette.primary }}>
                    Faltam {formatMoney(missingForFree)} para o frete sair grátis!
                  </p>
                )}
                {freeShipping && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-base font-bold text-emerald-800">Você ganhou frete grátis neste pedido.</p>}
                <div className="flex items-center justify-between border-t-2 pt-3" style={{ borderColor: `${palette.primary}22` }}>
                  <dt className="text-xl font-black">Total{appliedCoupon ? ' estimado' : ''}</dt>
                  <dd className="text-3xl font-black" style={{ color: palette.primary }}>
                    {formatMoney(totalEstimate)}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-sm font-semibold text-slate-500">Preços, estoque e desconto são confirmados pelo servidor ao finalizar. Se algo mudar, avisamos antes do pagamento.</p>

              <div className="mt-4">
                <ErrorBanner message={submitError} />
              </div>

              {store.isDemo ? (
                <div className="mt-5 rounded-2xl bg-amber-50 px-4 py-4">
                  <p className="text-base font-bold text-amber-900">
                    Loja de exemplo: a compra fica desativada aqui. Quer uma loja assim para o seu negócio?
                  </p>
                  <Link to="/loja-virtual" className={`${btnPrimary} mt-3 w-full`}>
                    Criar minha loja
                  </Link>
                </div>
              ) : !user && !authLoading ? (
                <div className="mt-5 rounded-2xl bg-violet-50 px-4 py-4">
                  <p className="text-base font-bold text-[#2A1454]">Entre na sua conta para finalizar a compra e acompanhar a entrega. Seu carrinho fica guardado.</p>
                  <Link to={loginRedirectUrl(`/loja-virtual/${storeSlug}/carrinho`)} className={`${btnPrimary} mt-3 w-full`}>
                    Entrar e finalizar
                  </Link>
                </div>
              ) : (
                <button type="button" onClick={() => void submit()} disabled={submitting} className="mt-5 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full px-6 text-lg font-black text-white shadow-lg transition hover:brightness-110 disabled:opacity-60" style={{ backgroundColor: palette.primary }}>
                  <Lock className="h-5 w-5" aria-hidden="true" />
                  {submitting ? 'Finalizando…' : quoting ? 'Conferindo valores…' : 'Finalizar e pagar'}
                </button>
              )}
              <p className="mt-3 text-center text-sm font-semibold text-slate-500">Você será levado ao pagamento seguro (Pix ou cartão). Nenhum valor é cobrado nesta tela.</p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
