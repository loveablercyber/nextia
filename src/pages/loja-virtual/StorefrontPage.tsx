import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, MapPin, Search, ShoppingBag, ShoppingCart, Store, Truck } from 'lucide-react';
import ProductCard, { productPhotoSrc } from '../../components/loja-virtual/ProductCard';
import { EmptyState, ErrorBanner, ExampleDataChip, LoadingBlock } from '../../components/loja-virtual/ui';
import { useAuth } from '../../context/AuthContext';
import {
  addFavorite,
  fetchMyFavorites,
  formatMoney,
  loginRedirectUrl,
  lvErrorMessage,
  removeFavorite,
  resolvePalette,
  useCart,
  useStorefront,
  type LvProduct,
} from '../../hooks/useVirtualStore';

// /loja-virtual/:storeSlug — vitrine da loja, com as cores da loja.

export default function StorefrontPage() {
  const { storeSlug = '' } = useParams();
  const { user } = useAuth();
  const { data, notFound, error, loading, reload } = useStorefront(storeSlug);
  const cart = useCart(storeSlug);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string>('todas');
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');
  const [favoriteError, setFavoriteError] = useState('');

  useEffect(() => {
    if (data?.store) document.title = `${data.store.name} — Loja Virtual Nextia`;
  }, [data]);

  useEffect(() => {
    if (!user) {
      setFavoriteIds(new Set());
      return;
    }
    let cancelled = false;
    fetchMyFavorites()
      .then((favorites) => {
        if (!cancelled) setFavoriteIds(new Set(favorites.map((favorite) => favorite.productId)));
      })
      .catch(() => {
        // Favoritos indisponíveis não travam a vitrine.
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const palette = useMemo(() => resolvePalette(data?.store), [data]);

  const products = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    return data.products.filter((product) => {
      if (product.active === false) return false;
      if (categoryId !== 'todas' && product.categoryId !== categoryId) return false;
      if (!term) return true;
      return `${product.name} ${product.description || ''}`.toLowerCase().includes(term);
    });
  }, [data, search, categoryId]);

  const toggleFavorite = async (product: LvProduct) => {
    setFavoriteError('');
    const isFavorite = favoriteIds.has(product.id);
    setFavoriteIds((current) => {
      const next = new Set(current);
      if (isFavorite) next.delete(product.id);
      else next.add(product.id);
      return next;
    });
    try {
      if (isFavorite) await removeFavorite(product.id);
      else await addFavorite(product.id);
      setNotice(isFavorite ? `${product.name} saiu dos favoritos.` : `${product.name} foi para os seus favoritos.`);
    } catch (err) {
      setFavoriteIds((current) => {
        const next = new Set(current);
        if (isFavorite) next.add(product.id);
        else next.delete(product.id);
        return next;
      });
      setFavoriteError(lvErrorMessage(err, 'Não foi possível atualizar o favorito agora.'));
    }
  };

  const quickAdd = (product: LvProduct) => {
    cart.add({
      productId: product.id,
      productSlug: product.slug,
      name: product.name,
      photoUrl: product.photoUrl || product.photos?.[0],
      priceCents: product.priceCents,
      qty: 1,
      stock: product.stock,
    });
    setNotice(`${product.name} foi para o carrinho.`);
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-[#FBF9FF] px-4 py-10 sm:px-6 lg:px-10">
        <LoadingBlock label="Carregando a loja…" />
      </div>
    );
  }

  if (notFound || !data) {
    return (
      <div className="min-h-screen w-full bg-[#FBF9FF] px-4 py-10 sm:px-6 lg:px-10">
        <EmptyState
          title={notFound ? 'Esta loja não foi encontrada' : 'Não foi possível carregar a loja'}
          text={notFound ? 'Confira o endereço ou crie a sua própria loja virtual na Nextia.' : error || 'Tente de novo em instantes.'}
        >
          {!notFound && (
            <button type="button" onClick={reload} className="inline-flex min-h-12 items-center rounded-full bg-[#7b2ff7] px-6 text-base font-black text-white">
              Tentar de novo
            </button>
          )}
          <Link to="/loja-virtual" className="inline-flex min-h-12 items-center rounded-full border-2 border-violet-200 bg-white px-6 text-base font-black text-[#4c1d95]">
            Criar minha loja
          </Link>
        </EmptyState>
      </div>
    );
  }

  const { store, categories } = data;
  const delivery = store.deliveryConfig;
  const logo = productPhotoSrc(store.logoUrl);
  const storePaused = store.status && !['active', 'ativa', 'ativo'].includes(store.status.toLowerCase());

  return (
    <div className="min-h-screen w-full pb-28" style={{ backgroundColor: palette.background, color: palette.text }}>
      {/* Sobe a Nia flutuante acima do carrinho/CTAs no mobile (widget intacto). */}
      <style>{`@media (max-width: 1023px) { [data-visual-agent-widget] { bottom: calc(96px + env(safe-area-inset-bottom)) !important; } }`}</style>
      {/* Barra Nextia */}
      <div className="w-full bg-[#2A1454] text-white">
        <div className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-10">
          <Link to="/loja-virtual" className="inline-flex min-h-11 items-center gap-2 text-base font-bold text-white/90 hover:text-white">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Loja Virtual Nextia
          </Link>
          <div className="flex items-center gap-2">
            {store.isDemo && <ExampleDataChip />}
            <Link to="/loja-virtual/pedidos" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/30 px-4 text-base font-bold hover:bg-white/10">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" /> Meus pedidos
            </Link>
            {!user && (
              <Link to={loginRedirectUrl(`/loja-virtual/${storeSlug}`)} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-base font-black text-[#2A1454]">
                Entrar
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Cabeçalho da loja */}
      <header className="w-full text-white" style={{ background: `linear-gradient(120deg, ${palette.primary} 0%, ${palette.secondary} 100%)` }}>
        <div className="w-full px-4 py-7 sm:px-6 lg:px-10 lg:py-10">
          <div className="flex flex-wrap items-center gap-4">
            {logo ? (
              <img src={logo} alt={`Logo de ${store.name}`} className="h-20 w-20 rounded-3xl border-4 border-white/30 object-cover" />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/20 text-4xl font-black" aria-hidden="true">
                {store.name.trim().charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-56 flex-1">
              <h1 className="text-3xl font-black leading-tight sm:text-4xl lg:text-5xl">{store.name}</h1>
              {store.description && <p className="mt-2 max-w-2xl text-lg leading-7 text-white/90">{store.description}</p>}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-base font-bold">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2">
              <Truck className="h-5 w-5" aria-hidden="true" />
              Entrega {delivery.deliveryFeeCents > 0 ? formatMoney(delivery.deliveryFeeCents) : 'grátis'}
              {delivery.freeAboveCents ? ` · grátis acima de ${formatMoney(delivery.freeAboveCents)}` : ''}
            </span>
            {delivery.pickupEnabled && (
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2">
                <MapPin className="h-5 w-5" aria-hidden="true" /> Retirada na loja
              </span>
            )}
            {delivery.hours && (
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2">
                <Clock className="h-5 w-5" aria-hidden="true" /> {delivery.hours}
              </span>
            )}
          </div>
          {store.isDemo && (
            <p className="mt-4 rounded-2xl bg-amber-400/90 px-4 py-3 text-base font-black text-amber-950" role="status">
              Loja de exemplo da Nextia: navegue e monte o carrinho como um cliente de verdade — a compra fica desativada aqui.
            </p>
          )}
          {data.addons?.whatsappPhone && (
            <a
              href={`https://wa.me/${data.addons.whatsappPhone.replace(/\D/g, '')}?text=${encodeURIComponent(`Olá! Vim pela loja ${store.name} na Nextia e quero tirar uma dúvida.`)}`}
              target="_blank" rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-500 px-5 text-base font-black text-white hover:bg-emerald-600"
            >
              Falar com a loja no WhatsApp
            </a>
          )}
          {storePaused && (
            <p className="mt-4 rounded-2xl bg-amber-400/90 px-4 py-3 text-base font-black text-amber-950" role="status">
              Esta loja está pausada no momento. Você pode navegar, mas os pedidos estão temporariamente indisponíveis.
            </p>
          )}
        </div>
      </header>

      {/* Busca e categorias */}
      <section className="w-full px-4 pt-6 sm:px-6 lg:px-10" aria-label="Buscar produtos">
        <label className="flex min-h-13 w-full items-center gap-3 rounded-full border-2 bg-white px-5 py-3" style={{ borderColor: `${palette.primary}33` }}>
          <Search className="h-6 w-6 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
          <span className="sr-only">Buscar produtos nesta loja</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar produto…"
            className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:text-slate-400"
          />
        </label>
        <div className="mt-4 flex w-full gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Categorias da loja">
          <button
            type="button"
            role="tab"
            aria-selected={categoryId === 'todas'}
            onClick={() => setCategoryId('todas')}
            className="min-h-12 shrink-0 rounded-full px-5 text-base font-black transition"
            style={
              categoryId === 'todas'
                ? { backgroundColor: palette.primary, color: '#FFFFFF' }
                : { backgroundColor: palette.surface, color: palette.primary, border: `2px solid ${palette.primary}33` }
            }
          >
            Tudo
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={categoryId === category.id}
              onClick={() => setCategoryId(category.id)}
              className="min-h-12 shrink-0 rounded-full px-5 text-base font-black transition"
              style={
                categoryId === category.id
                  ? { backgroundColor: palette.primary, color: '#FFFFFF' }
                  : { backgroundColor: palette.surface, color: palette.primary, border: `2px solid ${palette.primary}33` }
              }
            >
              {category.name}
            </button>
          ))}
        </div>
        {notice && (
          <p className="mt-3 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-900" role="status">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" /> {notice}
            {cart.count > 0 && (
              <Link to={`/loja-virtual/${storeSlug}/carrinho`} className="font-black underline">
                Ver carrinho
              </Link>
            )}
          </p>
        )}
        <div className="mt-3">
          <ErrorBanner message={favoriteError} />
        </div>
      </section>

      {/* Produtos */}
      <section className="w-full px-4 py-6 sm:px-6 lg:px-10" aria-label="Produtos da loja">
        <h2 className="text-3xl font-black" style={{ color: palette.text }}>
          Produtos
        </h2>
        {products.length === 0 ? (
          <div className="mt-5">
            <EmptyState
              title={search || categoryId !== 'todas' ? 'Nenhum produto com esse filtro' : 'Esta loja ainda não tem produtos'}
              text={search || categoryId !== 'todas' ? 'Tente outra busca ou veja todas as categorias.' : 'Volte em breve: o lojista está preparando as novidades.'}
            >
              {(search || categoryId !== 'todas') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategoryId('todas');
                  }}
                  className="inline-flex min-h-12 items-center rounded-full px-6 text-base font-black text-white"
                  style={{ backgroundColor: palette.primary }}
                >
                  Ver todos os produtos
                </button>
              )}
            </EmptyState>
          </div>
        ) : (
          <div className="mt-5 grid w-full grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                storeSlug={storeSlug}
                palette={palette}
                showFavorite={Boolean(user)}
                isFavorite={favoriteIds.has(product.id)}
                onToggleFavorite={(entry) => void toggleFavorite(entry)}
                onQuickAdd={quickAdd}
              />
            ))}
          </div>
        )}
      </section>

      <footer className="w-full px-4 pb-6 sm:px-6 lg:px-10">
        <p className="flex flex-wrap items-center gap-2 text-base font-semibold opacity-70">
          <Store className="h-5 w-5" aria-hidden="true" />
          {store.name} vende pela Loja Virtual Nextia — pagamento seguro via Pix e cartão.
          <Link to="/loja-virtual" className="font-black underline" style={{ color: palette.primary }}>
            Crie sua loja também
          </Link>
        </p>
      </footer>

      {/* Carrinho flutuante */}
      {cart.count > 0 && (
        <Link
          to={`/loja-virtual/${storeSlug}/carrinho`}
          className="fixed bottom-5 right-4 z-40 inline-flex min-h-14 items-center gap-3 rounded-full px-6 text-lg font-black text-white shadow-2xl transition hover:brightness-110 sm:right-6"
          style={{ backgroundColor: palette.primary }}
          aria-label={`Ver carrinho com ${cart.count} itens, total ${formatMoney(cart.subtotalCents)}`}
        >
          <span className="relative">
            <ShoppingCart className="h-6 w-6" aria-hidden="true" />
            <span className="absolute -right-3 -top-3 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-black text-white" style={{ backgroundColor: palette.accent }}>
              {cart.count}
            </span>
          </span>
          {formatMoney(cart.subtotalCents)}
        </Link>
      )}
    </div>
  );
}
