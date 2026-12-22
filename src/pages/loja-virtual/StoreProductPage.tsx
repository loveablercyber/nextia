import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, ImageOff, MapPin, ShieldCheck, ShoppingCart, Truck, Zap } from 'lucide-react';
import { productPhotoSrc } from '../../components/loja-virtual/ProductCard';
import { EmptyState, ErrorBanner, ExampleDataChip, LoadingBlock, QtyStepper } from '../../components/loja-virtual/ui';
import {
  buildVariationLabel,
  selectionsList,
  formatMoney,
  priceWithSelections,
  resolvePalette,
  stockWithSelections,
  useCart,
  useStoreProductDetail,
} from '../../hooks/useVirtualStore';

// /loja-virtual/:storeSlug/produto/:productSlug — detalhe com variações.

export default function StoreProductPage() {
  const { storeSlug = '', productSlug = '' } = useParams();
  const navigate = useNavigate();
  const { storefront, product, loading, notFound } = useStoreProductDetail(storeSlug, productSlug);
  const cart = useCart(storeSlug);

  const [selections, setSelections] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [notice, setNotice] = useState('');
  const [selectionError, setSelectionError] = useState('');

  const store = storefront.data?.store;
  const palette = useMemo(() => resolvePalette(store), [store]);

  useEffect(() => {
    if (product && store) document.title = `${product.name} — ${store.name}`;
  }, [product, store]);

  useEffect(() => {
    setSelections({});
    setQty(1);
    setPhotoIndex(0);
    setNotice('');
    setSelectionError('');
  }, [productSlug]);

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-[#FBF9FF] px-4 py-10 sm:px-6 lg:px-10">
        <LoadingBlock label="Carregando o produto…" />
      </div>
    );
  }

  if (notFound || !product || !store) {
    return (
      <div className="min-h-screen w-full bg-[#FBF9FF] px-4 py-10 sm:px-6 lg:px-10">
        <EmptyState title="Produto não encontrado" text="Este produto pode ter saído do catálogo. Volte para a loja e veja as outras opções.">
          <Link to={`/loja-virtual/${storeSlug}`} className="inline-flex min-h-12 items-center rounded-full bg-[#7b2ff7] px-6 text-base font-black text-white">
            Voltar para a loja
          </Link>
        </EmptyState>
      </div>
    );
  }

  const photos = (product.photos && product.photos.length > 0 ? product.photos : [product.photoUrl || '']).filter(Boolean);
  const variations = product.variations || [];
  const missingSelection = variations.filter((variation) => !selections[variation.name]);
  const unitPrice = priceWithSelections(product, selections);
  const availableStock = stockWithSelections(product, selections);
  const soldOut = variations.length === 0 ? product.stock <= 0 : variations.every((variation) => variation.options.every((option) => (option.stock ?? 1) <= 0));
  const selectedSoldOut = missingSelection.length === 0 && availableStock <= 0;
  const category = storefront.data?.categories.find((entry) => entry.id === product.categoryId);
  const delivery = store.deliveryConfig;

  const addToCart = (goToCart: boolean) => {
    setSelectionError('');
    if (missingSelection.length > 0) {
      setSelectionError(`Escolha ${missingSelection.map((variation) => variation.name.toLowerCase()).join(' e ')} para continuar.`);
      return;
    }
    if (availableStock <= 0) {
      setSelectionError('Esta opção está esgotada. Escolha outra variação.');
      return;
    }
    cart.add({
      productId: product.id,
      productSlug: product.slug,
      name: product.name,
      photoUrl: photos[0],
      priceCents: unitPrice,
      variationLabel: buildVariationLabel(product, selections) || undefined,
      variationSelections: selectionsList(product, selections),
      qty,
      stock: availableStock,
    });
    if (goToCart) {
      navigate(`/loja-virtual/${storeSlug}/carrinho`);
      return;
    }
    setNotice(`${product.name} foi para o carrinho.`);
  };

  return (
    <div className="min-h-screen w-full pb-16" style={{ backgroundColor: palette.background, color: palette.text }}>
      {/* Sobe a Nia flutuante acima do carrinho/CTAs no mobile (widget intacto). */}
      <style>{`@media (max-width: 1023px) { [data-visual-agent-widget] { bottom: calc(96px + env(safe-area-inset-bottom)) !important; } }`}</style>
      <div className="w-full px-4 pt-4 sm:px-6 lg:px-10">
        <Link to={`/loja-virtual/${storeSlug}`} className="inline-flex min-h-11 items-center gap-2 text-base font-black hover:underline" style={{ color: palette.primary }}>
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Voltar para {store.name}
        </Link>
        {store.isDemo && (
          <span className="ml-3 align-middle">
            <ExampleDataChip />
          </span>
        )}
      </div>

      <main className="grid w-full gap-8 px-4 py-6 sm:px-6 lg:grid-cols-2 lg:px-10">
        {/* Fotos */}
        <div>
          {photos.length > 0 ? (
            <img src={productPhotoSrc(photos[photoIndex])} alt={product.name} className="aspect-[4/3] w-full rounded-3xl object-cover shadow-lg" />
          ) : (
            <span className="flex aspect-[4/3] w-full items-center justify-center rounded-3xl" style={{ backgroundColor: `${palette.secondary}33`, color: palette.primary }}>
              <ImageOff className="h-14 w-14" aria-hidden="true" />
            </span>
          )}
          {photos.length > 1 && (
            <div className="mt-3 flex gap-3">
              {photos.map((photo, index) => (
                <button
                  key={`${photo}-${index}`}
                  type="button"
                  onClick={() => setPhotoIndex(index)}
                  aria-label={`Ver foto ${index + 1} de ${product.name}`}
                  aria-pressed={photoIndex === index}
                  className="h-20 w-20 overflow-hidden rounded-2xl border-4 transition"
                  style={{ borderColor: photoIndex === index ? palette.primary : 'transparent' }}
                >
                  <img src={productPhotoSrc(photo)} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <p className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-base font-bold" style={{ border: `1.5px solid ${palette.primary}22` }}>
              <Truck className="h-5 w-5 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
              Entrega {delivery.deliveryFeeCents > 0 ? formatMoney(delivery.deliveryFeeCents) : 'grátis'}
            </p>
            {delivery.freeAboveCents ? (
              <p className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-base font-bold" style={{ border: `1.5px solid ${palette.primary}22` }}>
                <Zap className="h-5 w-5 shrink-0" style={{ color: palette.accent }} aria-hidden="true" />
                Frete grátis acima de {formatMoney(delivery.freeAboveCents)}
              </p>
            ) : null}
            {delivery.pickupEnabled && (
              <p className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-base font-bold" style={{ border: `1.5px solid ${palette.primary}22` }}>
                <MapPin className="h-5 w-5 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
                Retirada na loja
              </p>
            )}
            {delivery.hours && (
              <p className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-base font-bold" style={{ border: `1.5px solid ${palette.primary}22` }}>
                <Clock className="h-5 w-5 shrink-0" style={{ color: palette.primary }} aria-hidden="true" />
                {delivery.hours}
              </p>
            )}
          </div>
        </div>

        {/* Detalhes e compra */}
        <div>
          {category && (
            <p className="text-base font-black uppercase tracking-wide" style={{ color: palette.accent }}>
              {category.name}
            </p>
          )}
          <h1 className="mt-1 text-3xl font-black leading-tight sm:text-4xl">{product.name}</h1>
          {product.description && <p className="mt-3 text-lg leading-8 opacity-80">{product.description}</p>}

          <p className="mt-5">
            <span className="text-4xl font-black" style={{ color: palette.primary }}>
              {formatMoney(unitPrice)}
            </span>
            {qty > 1 && <span className="ml-2 text-lg font-bold opacity-70">· {formatMoney(unitPrice * qty)} no total</span>}
          </p>
          <p className="mt-1 flex items-center gap-2 text-base font-bold opacity-70">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" /> Pagamento seguro via Pix ou cartão, pela Nextia.
          </p>

          {variations.map((variation) => (
            <fieldset key={variation.name} className="mt-6">
              <legend className="text-lg font-black">
                {variation.name}
                {selections[variation.name] ? <span className="ml-2 font-bold" style={{ color: palette.primary }}>{selections[variation.name]}</span> : <span className="ml-2 text-base font-bold text-red-600">escolha uma opção</span>}
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {variation.options.map((option) => {
                  const optionSoldOut = typeof option.stock === 'number' && option.stock <= 0;
                  const selected = selections[variation.name] === option.label;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      disabled={optionSoldOut}
                      aria-pressed={selected}
                      onClick={() => {
                        setSelections((current) => ({ ...current, [variation.name]: option.label }));
                        setSelectionError('');
                        setQty(1);
                      }}
                      className="min-h-12 rounded-2xl border-2 px-4 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45"
                      style={
                        selected
                          ? { backgroundColor: palette.primary, borderColor: palette.primary, color: '#FFFFFF' }
                          : { backgroundColor: palette.surface, borderColor: `${palette.primary}44`, color: palette.text }
                      }
                    >
                      <span className="block text-base font-black leading-tight">{option.label}</span>
                      <span className="block text-sm font-bold opacity-80">
                        {option.priceDeltaCents > 0 ? `+ ${formatMoney(option.priceDeltaCents)}` : option.priceDeltaCents < 0 ? `− ${formatMoney(Math.abs(option.priceDeltaCents))}` : 'sem custo extra'}
                        {optionSoldOut ? ' · esgotado' : typeof option.stock === 'number' ? ` · ${option.stock} em estoque` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <span className="text-lg font-black">Quantidade</span>
            <QtyStepper qty={qty} onChange={(next) => setQty(Math.max(1, next))} max={availableStock > 0 ? availableStock : undefined} label="Quantidade" />
            {missingSelection.length === 0 && (
              <span className="text-base font-bold opacity-70">
                {availableStock > 0 ? `${availableStock} disponíveis` : 'Esgotado nesta opção'}
              </span>
            )}
          </div>

          <div className="mt-4">
            <ErrorBanner message={selectionError} />
          </div>
          {notice && (
            <p className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-900" role="status">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" /> {notice}
              <Link to={`/loja-virtual/${storeSlug}/carrinho`} className="font-black underline">
                Ver carrinho
              </Link>
              <Link to={`/loja-virtual/${storeSlug}`} className="font-black underline">
                Continuar comprando
              </Link>
            </p>
          )}

          {soldOut ? (
            <p className="mt-6 rounded-2xl bg-slate-200 px-5 py-4 text-center text-lg font-black text-slate-600">Produto esgotado no momento</p>
          ) : (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => addToCart(false)}
                disabled={selectedSoldOut}
                className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full border-2 px-6 text-lg font-black transition disabled:opacity-50"
                style={{ borderColor: palette.primary, color: palette.primary, backgroundColor: palette.surface }}
              >
                <ShoppingCart className="h-6 w-6" aria-hidden="true" /> Adicionar ao carrinho
              </button>
              <button
                type="button"
                onClick={() => addToCart(true)}
                disabled={selectedSoldOut}
                className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full px-6 text-lg font-black text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: palette.primary }}
              >
                <Zap className="h-6 w-6" aria-hidden="true" /> Comprar agora
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
