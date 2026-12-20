import { Link } from 'react-router-dom';
import { Heart, ImageOff, ShoppingCart } from 'lucide-react';
import { storePhoto } from '../../data/storePhotos';
import {
  formatMoney,
  productEffectiveStock,
  productHasVariationDeltas,
  productMinPriceCents,
  type LvPalette,
  type LvProduct,
} from '../../hooks/useVirtualStore';

// Card de produto da vitrine, com as cores da loja aplicadas via style.

export function productPhotoSrc(photoUrl?: string | null): string {
  if (!photoUrl) return '';
  if (photoUrl.startsWith('/loja/')) return storePhoto(photoUrl);
  return photoUrl;
}

interface ProductCardProps {
  product: LvProduct;
  storeSlug: string;
  palette: LvPalette;
  isFavorite?: boolean;
  showFavorite?: boolean;
  onToggleFavorite?: (product: LvProduct) => void;
  onQuickAdd?: (product: LvProduct) => void;
}

export default function ProductCard({ product, storeSlug, palette, isFavorite, showFavorite, onToggleFavorite, onQuickAdd }: ProductCardProps) {
  const stock = productEffectiveStock(product);
  const soldOut = stock <= 0;
  const lowStock = !soldOut && stock <= 5;
  const hasVariations = (product.variations || []).length > 0;
  const photo = productPhotoSrc(product.photoUrl || product.photos?.[0]);
  const productHref = `/loja-virtual/${storeSlug}/produto/${product.slug}`;

  return (
    <article
      className="flex h-full flex-col overflow-hidden rounded-3xl border shadow-[0_10px_30px_rgba(43,16,85,0.07)]"
      style={{ backgroundColor: palette.surface, borderColor: `${palette.primary}22`, color: palette.text }}
    >
      <div className="relative">
        <Link to={productHref} className="block" aria-label={`Ver ${product.name}`}>
          {photo ? (
            <img src={photo} alt={product.name} loading="lazy" className="aspect-[4/3] w-full object-cover" />
          ) : (
            <span className="flex aspect-[4/3] w-full items-center justify-center" style={{ backgroundColor: `${palette.secondary}33`, color: palette.primary }}>
              <ImageOff className="h-10 w-10" aria-hidden="true" />
            </span>
          )}
        </Link>
        {soldOut && (
          <span className="absolute left-3 top-3 rounded-full bg-slate-900/85 px-3 py-1 text-sm font-black text-white">Esgotado</span>
        )}
        {lowStock && (
          <span className="absolute left-3 top-3 rounded-full px-3 py-1 text-sm font-black text-white" style={{ backgroundColor: palette.accent }}>
            Últimas {stock} unidades
          </span>
        )}
        {showFavorite && (
          <button
            type="button"
            onClick={() => onToggleFavorite?.(product)}
            aria-label={isFavorite ? `Remover ${product.name} dos favoritos` : `Favoritar ${product.name}`}
            aria-pressed={Boolean(isFavorite)}
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-105"
            style={{ color: isFavorite ? '#E11D48' : palette.primary }}
          >
            <Heart className="h-6 w-6" fill={isFavorite ? '#E11D48' : 'none'} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <Link to={productHref} className="text-lg font-black leading-snug hover:underline">
          {product.name}
        </Link>
        {product.description && <p className="mt-1 line-clamp-2 text-sm leading-5 opacity-70">{product.description}</p>}
        <p className="mt-auto pt-3">
          {productHasVariationDeltas(product) && <span className="block text-sm font-bold opacity-60">a partir de</span>}
          <span className="text-2xl font-black" style={{ color: palette.primary }}>
            {formatMoney(productMinPriceCents(product))}
          </span>
        </p>
        {soldOut ? (
          <span className="mt-3 inline-flex min-h-12 items-center justify-center rounded-full bg-slate-200 px-5 text-base font-black text-slate-500">
            Produto esgotado
          </span>
        ) : hasVariations ? (
          <Link
            to={productHref}
            className="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-base font-black text-white transition hover:brightness-110"
            style={{ backgroundColor: palette.primary }}
          >
            Ver opções
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => onQuickAdd?.(product)}
            className="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-base font-black text-white transition hover:brightness-110"
            style={{ backgroundColor: palette.primary }}
          >
            <ShoppingCart className="h-5 w-5" aria-hidden="true" /> Adicionar
          </button>
        )}
      </div>
    </article>
  );
}
