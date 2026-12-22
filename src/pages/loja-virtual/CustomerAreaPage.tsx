import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Heart, MapPin, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import StoreShell from '../../components/store/StoreShell';
import OrderStatusBar from '../../components/loja-virtual/OrderStatusBar';
import { productPhotoSrc } from '../../components/loja-virtual/ProductCard';
import { ConfirmInline, EmptyState, ErrorBanner, Field, LoadingBlock, SuccessBanner, Tabs, btnPrimary, btnSecondary, cardCls, inputCls } from '../../components/loja-virtual/ui';
import { useAuth } from '../../context/AuthContext';
import {
  canCancelOrder,
  cancelMyOrder,
  deleteMyAddress,
  fetchMyAddresses,
  fetchMyFavorites,
  fetchMyOrders,
  formatDateTime,
  formatMoney,
  loginRedirectUrl,
  lvErrorMessage,
  normalizeOrderStatus,
  orderStatusLabel,
  paymentStatusLabel,
  removeFavorite,
  saveMyAddress,
  type LvAddress,
  type LvFavorite,
  type LvOrder,
} from '../../hooks/useVirtualStore';

// /loja-virtual/pedidos — área do cliente da loja: pedidos com rastreio,
// endereços e favoritos.

const EMPTY_ADDRESS: LvAddress = { label: 'Casa', cep: '', street: '', number: '', complement: '', district: '', city: '', state: '' };

function addressSummary(address: LvAddress): string {
  return [address.street, address.number, address.complement, address.district, address.city, address.state, address.cep].filter(Boolean).join(', ');
}

export default function CustomerAreaPage() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState('pedidos');

  const [orders, setOrders] = useState<LvOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [ordersSuccess, setOrdersSuccess] = useState('');

  const [addresses, setAddresses] = useState<LvAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [addressesError, setAddressesError] = useState('');
  const [addressForm, setAddressForm] = useState<LvAddress | null>(null);
  const [addressErrors, setAddressErrors] = useState<string[]>([]);
  const [savingAddress, setSavingAddress] = useState(false);
  const [deleteAddressId, setDeleteAddressId] = useState<string | null>(null);
  const [deletingAddressId, setDeletingAddressId] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<LvFavorite[]>([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesError, setFavoritesError] = useState('');
  const [removingFavoriteId, setRemovingFavoriteId] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Meus pedidos — Loja Virtual Nextia';
  }, []);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError('');
    try {
      setOrders(await fetchMyOrders());
    } catch (err) {
      setOrdersError(lvErrorMessage(err, 'Não foi possível carregar seus pedidos agora.'));
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const loadAddresses = useCallback(async () => {
    setAddressesLoading(true);
    setAddressesError('');
    try {
      setAddresses(await fetchMyAddresses());
    } catch (err) {
      setAddressesError(lvErrorMessage(err, 'Não foi possível carregar seus endereços agora.'));
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  const loadFavorites = useCallback(async () => {
    setFavoritesLoading(true);
    setFavoritesError('');
    try {
      setFavorites(await fetchMyFavorites());
    } catch (err) {
      setFavoritesError(lvErrorMessage(err, 'Não foi possível carregar seus favoritos agora.'));
    } finally {
      setFavoritesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void loadOrders();
  }, [user, loadOrders]);

  useEffect(() => {
    if (!user) return;
    if (tab === 'enderecos') void loadAddresses();
    if (tab === 'favoritos') void loadFavorites();
  }, [tab, user, loadAddresses, loadFavorites]);

  const cancelOrder = async (order: LvOrder) => {
    setCancellingId(order.id);
    setOrdersError('');
    setOrdersSuccess('');
    try {
      await cancelMyOrder(order.id);
      setOrdersSuccess(`Pedido ${order.publicCode} cancelado. Se já houve pagamento, o estorno segue as regras da loja e do meio de pagamento.`);
      setCancelConfirmId(null);
      await loadOrders();
    } catch (err) {
      setOrdersError(lvErrorMessage(err, 'Não foi possível cancelar este pedido. Ele pode já ter sido enviado.'));
    } finally {
      setCancellingId(null);
    }
  };

  const saveAddress = async () => {
    if (!addressForm) return;
    const errors: string[] = [];
    if (!addressForm.street?.trim()) errors.push('Informe a rua/avenida.');
    if (!addressForm.number?.trim()) errors.push('Informe o número.');
    if (!addressForm.city?.trim()) errors.push('Informe a cidade.');
    if (!addressForm.state?.trim()) errors.push('Informe o estado (UF).');
    setAddressErrors(errors);
    if (errors.length > 0) return;
    setSavingAddress(true);
    try {
      await saveMyAddress(addressForm);
      setAddressForm(null);
      await loadAddresses();
    } catch (err) {
      setAddressErrors([lvErrorMessage(err, 'Não foi possível salvar o endereço.')]);
    } finally {
      setSavingAddress(false);
    }
  };

  const deleteAddress = async (address: LvAddress) => {
    if (!address.id) return;
    setDeletingAddressId(address.id);
    try {
      await deleteMyAddress(address.id);
      setDeleteAddressId(null);
      await loadAddresses();
    } catch (err) {
      setAddressesError(lvErrorMessage(err, 'Não foi possível excluir o endereço.'));
    } finally {
      setDeletingAddressId(null);
    }
  };

  const removeFav = async (favorite: LvFavorite) => {
    setRemovingFavoriteId(favorite.productId);
    try {
      await removeFavorite(favorite.productId);
      setFavorites((current) => current.filter((entry) => entry.productId !== favorite.productId));
    } catch (err) {
      setFavoritesError(lvErrorMessage(err, 'Não foi possível remover o favorito.'));
    } finally {
      setRemovingFavoriteId(null);
    }
  };

  return (
    <StoreShell activeNav="loja">
      <section className="w-full px-4 py-8 sm:px-6 lg:px-10">
        <h1 className="text-3xl font-black text-[#1D0B3D] sm:text-4xl">Minha área na loja</h1>
        <p className="mt-2 text-lg font-semibold text-slate-600">Acompanhe seus pedidos, gerencie endereços e veja seus produtos favoritos.</p>

        {authLoading ? (
          <LoadingBlock label="Verificando sua conta…" />
        ) : !user ? (
          <div className="mt-6">
            <EmptyState title="Entre para ver seus pedidos" text="Seus pedidos, endereços e favoritos ficam guardados na sua conta Nextia.">
              <Link to={loginRedirectUrl('/loja-virtual/pedidos')} className={btnPrimary}>
                Entrar na minha conta
              </Link>
              <Link to="/loja-virtual" className={btnSecondary}>
                Ver lojas virtuais
              </Link>
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="mt-6">
              <Tabs
                tabs={[
                  { key: 'pedidos', label: 'Meus pedidos' },
                  { key: 'enderecos', label: 'Endereços' },
                  { key: 'favoritos', label: 'Favoritos' },
                ]}
                active={tab}
                onChange={setTab}
                ariaLabel="Área do cliente da loja"
              />
            </div>

            {tab === 'pedidos' && (
              <div className="mt-6 space-y-5">
                <ErrorBanner message={ordersError} />
                <SuccessBanner message={ordersSuccess} />
                {ordersLoading ? (
                  <LoadingBlock label="Carregando seus pedidos…" />
                ) : orders.length === 0 ? (
                  <EmptyState title="Você ainda não fez pedidos" text="Quando comprar em uma loja virtual da Nextia, o pedido aparece aqui com rastreio em tempo real.">
                    <Link to="/loja-virtual" className={btnPrimary}>
                      Conhecer as lojas
                    </Link>
                  </EmptyState>
                ) : (
                  orders.map((order) => {
                    const normalized = normalizeOrderStatus(order.status);
                    const expanded = expandedOrder === order.id;
                    return (
                      <article key={order.id} className={`${cardCls} p-5 sm:p-6`}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h2 className="text-xl font-black text-[#1D0B3D]">
                              Pedido {order.publicCode}
                              {order.storeName && <span className="ml-2 text-base font-bold text-slate-500">· {order.storeName}</span>}
                            </h2>
                            <p className="mt-1 text-base font-semibold text-slate-500">
                              {formatDateTime(order.createdAt)} · {orderStatusLabel(order.status)} · Pagamento: {paymentStatusLabel(order.paymentStatus)}
                            </p>
                          </div>
                          <p className="text-2xl font-black text-[#7b2ff7]">{formatMoney(order.totalCents)}</p>
                        </div>

                        <div className="mt-5">
                          <OrderStatusBar status={order.status} trackingCode={order.trackingCode} />
                        </div>

                        <ul className="mt-5 space-y-1.5 text-base font-semibold text-slate-700">
                          {(order.items || []).map((item, index) => (
                            <li key={`${order.id}-${index}`} className="flex flex-wrap justify-between gap-2">
                              <span>
                                {item.qty}× {item.name || 'Produto'}
                                {item.variationLabel ? <span className="text-slate-500"> ({item.variationLabel})</span> : ''}
                              </span>
                              {typeof item.totalCents === 'number' ? <span className="font-black">{formatMoney(item.totalCents)}</span> : typeof item.priceCents === 'number' ? <span className="font-black">{formatMoney(item.priceCents * item.qty)}</span> : null}
                            </li>
                          ))}
                        </ul>
                        {(typeof order.deliveryFeeCents === 'number' || typeof order.discountCents === 'number') && (
                          <p className="mt-2 text-base font-semibold text-slate-500">
                            {typeof order.discountCents === 'number' && order.discountCents > 0 ? `Desconto: − ${formatMoney(order.discountCents)} · ` : ''}
                            {typeof order.deliveryFeeCents === 'number' ? `Frete: ${order.deliveryFeeCents === 0 ? 'grátis' : formatMoney(order.deliveryFeeCents)}` : ''}
                          </p>
                        )}

                        <div className="mt-5 flex flex-wrap gap-3">
                          {(order.statusHistory && order.statusHistory.length > 0) && (
                            <button type="button" onClick={() => setExpandedOrder(expanded ? null : order.id)} className={btnSecondary} aria-expanded={expanded}>
                              {expanded ? <ChevronUp className="h-5 w-5" aria-hidden="true" /> : <ChevronDown className="h-5 w-5" aria-hidden="true" />}
                              Histórico do pedido
                            </button>
                          )}
                          {canCancelOrder(order.status) && normalized !== 'cancelado' && cancelConfirmId !== order.id && (
                            <button type="button" onClick={() => setCancelConfirmId(order.id)} className="inline-flex min-h-12 items-center rounded-full border-2 border-red-200 bg-white px-6 text-base font-black text-red-700 hover:bg-red-50">
                              Cancelar pedido
                            </button>
                          )}
                          {order.storeSlug && (
                            <Link to={`/loja-virtual/${order.storeSlug}`} className={btnSecondary}>
                              <ShoppingBag className="h-5 w-5" aria-hidden="true" /> Comprar de novo
                            </Link>
                          )}
                        </div>

                        {cancelConfirmId === order.id && (
                          <div className="mt-4">
                            <ConfirmInline
                              question={`Cancelar o pedido ${order.publicCode}?`}
                              confirmLabel="Sim, cancelar"
                              busy={cancellingId === order.id}
                              onConfirm={() => void cancelOrder(order)}
                              onCancel={() => setCancelConfirmId(null)}
                            />
                          </div>
                        )}

                        {expanded && order.statusHistory && (
                          <ol className="mt-5 space-y-2 border-t border-violet-50 pt-4">
                            {order.statusHistory.map((entry, index) => (
                              <li key={`${order.id}-history-${index}`} className="flex flex-wrap gap-2 text-base font-semibold text-slate-700">
                                <span className="font-black text-[#2A1454]">{orderStatusLabel(entry.status)}</span>
                                <span className="text-slate-400">{formatDateTime(entry.at || entry.createdAt)}</span>
                                {entry.note && <span>· {entry.note}</span>}
                              </li>
                            ))}
                          </ol>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {tab === 'enderecos' && (
              <div className="mt-6 space-y-5">
                <ErrorBanner message={addressesError} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-2xl font-black text-[#1D0B3D]">Meus endereços</h2>
                  <button type="button" onClick={() => { setAddressForm({ ...EMPTY_ADDRESS }); setAddressErrors([]); }} className={btnPrimary}>
                    <Plus className="h-5 w-5" aria-hidden="true" /> Novo endereço
                  </button>
                </div>

                {addressForm && (
                  <div className={`${cardCls} p-5 sm:p-6`}>
                    <h3 className="text-xl font-black text-[#1D0B3D]">{addressForm.id ? 'Editar endereço' : 'Novo endereço'}</h3>
                    {addressErrors.length > 0 && (
                      <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
                        <ul className="list-disc pl-5 text-base font-bold">
                          {addressErrors.map((message) => (
                            <li key={message}>{message}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <Field label="Apelido (ex.: Casa, Trabalho)">
                        <input value={addressForm.label || ''} onChange={(event) => setAddressForm({ ...addressForm, label: event.target.value })} className={inputCls} />
                      </Field>
                      <Field label="CEP">
                        <input value={addressForm.cep || ''} onChange={(event) => setAddressForm({ ...addressForm, cep: event.target.value })} className={inputCls} inputMode="numeric" placeholder="00000-000" />
                      </Field>
                      <div className="sm:col-span-2">
                        <Field label="Rua / avenida *">
                          <input value={addressForm.street || ''} onChange={(event) => setAddressForm({ ...addressForm, street: event.target.value })} className={inputCls} />
                        </Field>
                      </div>
                      <Field label="Número *">
                        <input value={addressForm.number || ''} onChange={(event) => setAddressForm({ ...addressForm, number: event.target.value })} className={inputCls} />
                      </Field>
                      <Field label="Complemento">
                        <input value={addressForm.complement || ''} onChange={(event) => setAddressForm({ ...addressForm, complement: event.target.value })} className={inputCls} />
                      </Field>
                      <Field label="Bairro">
                        <input value={addressForm.district || ''} onChange={(event) => setAddressForm({ ...addressForm, district: event.target.value })} className={inputCls} />
                      </Field>
                      <Field label="Cidade *">
                        <input value={addressForm.city || ''} onChange={(event) => setAddressForm({ ...addressForm, city: event.target.value })} className={inputCls} />
                      </Field>
                      <Field label="Estado (UF) *">
                        <input value={addressForm.state || ''} onChange={(event) => setAddressForm({ ...addressForm, state: event.target.value.toUpperCase().slice(0, 2) })} className={inputCls} maxLength={2} placeholder="SP" />
                      </Field>
                    </div>
                    <div className="mt-5 flex flex-wrap gap-3">
                      <button type="button" onClick={() => void saveAddress()} disabled={savingAddress} className={btnPrimary}>
                        {savingAddress ? 'Salvando…' : 'Salvar endereço'}
                      </button>
                      <button type="button" onClick={() => setAddressForm(null)} className={btnSecondary}>
                        Voltar
                      </button>
                    </div>
                  </div>
                )}

                {addressesLoading ? (
                  <LoadingBlock label="Carregando endereços…" />
                ) : addresses.length === 0 && !addressForm ? (
                  <EmptyState title="Nenhum endereço salvo" text="Salve um endereço para finalizar suas compras em segundos.">
                    <button type="button" onClick={() => setAddressForm({ ...EMPTY_ADDRESS })} className={btnPrimary}>
                      <Plus className="h-5 w-5" aria-hidden="true" /> Adicionar endereço
                    </button>
                  </EmptyState>
                ) : (
                  <div className="grid w-full gap-4 md:grid-cols-2">
                    {addresses.map((address) => (
                      <article key={address.id} className={`${cardCls} p-5`}>
                        <p className="flex items-center gap-2 text-lg font-black text-[#1D0B3D]">
                          <MapPin className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" /> {address.label || 'Endereço'}
                          {address.isDefault && <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-sm font-black text-[#4c1d95]">Principal</span>}
                        </p>
                        <p className="mt-2 text-base leading-6 text-slate-600">{addressSummary(address)}</p>
                        {deleteAddressId === address.id ? (
                          <div className="mt-4">
                            <ConfirmInline
                              question="Excluir este endereço?"
                              confirmLabel="Sim, excluir"
                              busy={deletingAddressId === address.id}
                              onConfirm={() => void deleteAddress(address)}
                              onCancel={() => setDeleteAddressId(null)}
                            />
                          </div>
                        ) : (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <button type="button" onClick={() => { setAddressForm({ ...address }); setAddressErrors([]); }} className={btnSecondary}>
                              <Pencil className="h-5 w-5" aria-hidden="true" /> Editar
                            </button>
                            <button type="button" onClick={() => setDeleteAddressId(address.id || null)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-6 text-base font-black text-red-700 hover:bg-red-50">
                              <Trash2 className="h-5 w-5" aria-hidden="true" /> Excluir
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'favoritos' && (
              <div className="mt-6 space-y-5">
                <ErrorBanner message={favoritesError} />
                {favoritesLoading ? (
                  <LoadingBlock label="Carregando favoritos…" />
                ) : favorites.length === 0 ? (
                  <EmptyState title="Nenhum favorito ainda" text="Toque no coração de um produto na vitrine da loja para guardá-lo aqui.">
                    <Link to="/loja-virtual" className={btnPrimary}>
                      Explorar lojas
                    </Link>
                  </EmptyState>
                ) : (
                  <div className="grid w-full gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {favorites.map((favorite) => {
                      const photo = productPhotoSrc(favorite.photoUrl);
                      const href = favorite.storeSlug && favorite.slug ? `/loja-virtual/${favorite.storeSlug}/produto/${favorite.slug}` : favorite.storeSlug ? `/loja-virtual/${favorite.storeSlug}` : '/loja-virtual';
                      return (
                        <article key={favorite.productId} className={`${cardCls} flex gap-4 p-4`}>
                          {photo ? (
                            <img src={photo} alt="" className="h-24 w-24 shrink-0 rounded-2xl object-cover" />
                          ) : (
                            <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-[#7b2ff7]">
                              <Heart className="h-8 w-8" aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <Link to={href} className="text-lg font-black leading-tight text-[#1D0B3D] hover:underline">
                              {favorite.name || 'Produto favorito'}
                            </Link>
                            {favorite.storeName && <p className="mt-0.5 text-base font-semibold text-slate-500">{favorite.storeName}</p>}
                            {typeof favorite.priceCents === 'number' && <p className="mt-1 text-xl font-black text-[#7b2ff7]">{formatMoney(favorite.priceCents)}</p>}
                            <button
                              type="button"
                              onClick={() => void removeFav(favorite)}
                              disabled={removingFavoriteId === favorite.productId}
                              className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-base font-black text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-5 w-5" aria-hidden="true" /> {removingFavoriteId === favorite.productId ? 'Removendo…' : 'Remover'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </StoreShell>
  );
}
