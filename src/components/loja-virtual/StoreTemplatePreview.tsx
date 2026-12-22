import { Heart, Search, ShoppingCart, Sparkles, Star } from 'lucide-react';
import { EXAMPLE_PRODUCTS_BY_TYPE, formatMoney, type LvTemplate } from '../../hooks/useVirtualStore';

// Prévia real do modelo: renderiza uma mini-loja com a paleta e o layout do
// template (hero, categorias e grade de produtos de exemplo do tipo), com as
// cores aplicadas de verdade — nada de placeholder vazio.

const HERO_HEADLINES: Record<string, { title: string; subtitle: string; cta: string }> = {
  moda: { title: 'Nova coleção chegou!', subtitle: 'Peças selecionadas para você arrasar em qualquer ocasião.', cta: 'Ver coleção' },
  beleza: { title: 'Sua beleza em destaque', subtitle: 'Produtos profissionais com entrega rápida para todo o Brasil.', cta: 'Comprar agora' },
  alimentacao: { title: 'Sabor de verdade, todo dia', subtitle: 'Feito na hora, com ingredientes frescos e muito carinho.', cta: 'Pedir agora' },
  eletronicos: { title: 'Tecnologia que facilita', subtitle: 'Os acessórios mais desejados com garantia e suporte.', cta: 'Ver ofertas' },
  casa: { title: 'Sua casa, seu refúgio', subtitle: 'Peças que transformam cada cantinho do seu lar.', cta: 'Decorar agora' },
  artesanato: { title: 'Feito à mão, com amor', subtitle: 'Peças únicas de artesãos locais, prontas para presentear.', cta: 'Ver peças' },
};

const TYPE_CATEGORIES: Record<string, string[]> = {
  moda: ['Novidades', 'Vestidos', 'Blusas', 'Acessórios'],
  beleza: ['Skincare', 'Maquiagem', 'Cabelos', 'Kits'],
  alimentacao: ['Pratos do dia', 'Doces', 'Bebidas', 'Combos'],
  eletronicos: ['Áudio', 'Celulares', 'Games', 'Ofertas'],
  casa: ['Sala', 'Quarto', 'Cozinha', 'Decoração'],
  artesanato: ['Presentes', 'Velas', 'Crochet', 'Quadros'],
};

interface StoreTemplatePreviewProps {
  template: LvTemplate;
  storeName?: string;
  typeLabel?: string;
  compact?: boolean;
}

export default function StoreTemplatePreview({ template, storeName, typeLabel, compact = false }: StoreTemplatePreviewProps) {
  const palette = template.palette;
  const products = EXAMPLE_PRODUCTS_BY_TYPE[template.businessType] || EXAMPLE_PRODUCTS_BY_TYPE['moda-vestuario'];
  const hero = HERO_HEADLINES[template.businessType] || HERO_HEADLINES.moda;
  const categories = TYPE_CATEGORIES[template.businessType] || TYPE_CATEGORIES.moda;
  const name = storeName || `Minha Loja ${typeLabel ? `· ${typeLabel.split(' ')[0]}` : ''}`.trim();
  const heroStyle = template.heroStyle || 'banner';
  const cardLayout = template.cardLayout || 'grade';
  const radius = template.iconSet === 'bold' ? 'rounded-md' : template.iconSet === 'outline' ? 'rounded-xl' : 'rounded-2xl';

  const productThumb = (index: number) => (
    <div
      className={`flex items-center justify-center ${radius}`}
      style={{
        background: `linear-gradient(135deg, ${palette.secondary} 0%, ${palette.primary} 100%)`,
        color: '#FFFFFF',
        aspectRatio: cardLayout === 'lista' ? '1 / 1' : '4 / 3',
      }}
      aria-hidden="true"
    >
      <Sparkles className={compact ? 'h-6 w-6' : 'h-9 w-9'} />
      <span className="sr-only">Foto do produto {index + 1}</span>
    </div>
  );

  const productCard = (product: (typeof products)[number], index: number, featured = false) => (
    <div
      key={product.name}
      className={`${radius} overflow-hidden border ${cardLayout === 'lista' ? 'flex items-center gap-3 p-2' : 'p-2'}`}
      style={{ backgroundColor: palette.surface, borderColor: `${palette.primary}22` }}
    >
      <div className={cardLayout === 'lista' ? 'w-16 shrink-0' : featured ? '' : ''}>{productThumb(index)}</div>
      <div className={cardLayout === 'lista' ? 'min-w-0 flex-1' : 'pt-2'}>
        {product.tag && (
          <span
            className="inline-block rounded-full px-2 py-0.5 text-[11px] font-black"
            style={{ backgroundColor: palette.accent, color: '#FFFFFF' }}
          >
            {product.tag}
          </span>
        )}
        <p className={`font-black leading-tight ${compact ? 'text-sm' : 'text-base'}`} style={{ color: palette.text }}>
          {product.name}
        </p>
        <p className="flex items-center gap-1 text-xs font-bold" style={{ color: palette.primary }}>
          <Star className="h-3.5 w-3.5" aria-hidden="true" /> 4,9 · em estoque
        </p>
        <p className={`font-black ${compact ? 'text-base' : 'text-lg'}`} style={{ color: palette.primary }}>
          {formatMoney(product.priceCents)}
        </p>
        {cardLayout !== 'lista' && (
          <span
            className={`mt-1 flex min-h-9 items-center justify-center gap-1 text-sm font-black text-white ${radius}`}
            style={{ backgroundColor: palette.primary }}
          >
            <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Adicionar
          </span>
        )}
      </div>
      {cardLayout === 'lista' && <Heart className="h-5 w-5 shrink-0" style={{ color: palette.accent }} aria-hidden="true" />}
    </div>
  );

  return (
    <div
      className="w-full overflow-hidden rounded-3xl border-2 text-left shadow-[0_16px_40px_rgba(43,16,85,0.12)]"
      style={{ backgroundColor: palette.background, borderColor: `${palette.primary}33`, color: palette.text }}
      aria-label={`Prévia do modelo ${template.name}`}
    >
      {/* Barra da loja */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5" style={{ backgroundColor: palette.primary, color: '#FFFFFF' }}>
        <span className="flex min-w-0 items-center gap-2">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center bg-white/20 text-base font-black ${radius}`} aria-hidden="true">
            {name.trim().charAt(0).toUpperCase() || 'L'}
          </span>
          <span className={`truncate font-black ${compact ? 'text-base' : 'text-lg'}`}>{name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2" aria-hidden="true">
          <Search className="h-5 w-5" />
          <span className="relative">
            <ShoppingCart className="h-5 w-5" />
            <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-black" style={{ backgroundColor: palette.accent, color: '#FFFFFF' }}>
              2
            </span>
          </span>
        </span>
      </div>

      {/* Hero conforme heroStyle */}
      {heroStyle === 'split' ? (
        <div className="grid grid-cols-2 items-center gap-3 px-3 py-3">
          <div>
            <p className={`font-black leading-tight ${compact ? 'text-lg' : 'text-2xl'}`}>{hero.title}</p>
            <p className={`mt-1 leading-snug opacity-80 ${compact ? 'text-xs' : 'text-sm'}`}>{hero.subtitle}</p>
            <span className={`mt-2 inline-flex min-h-9 items-center px-3 text-sm font-black text-white ${radius}`} style={{ backgroundColor: palette.accent }}>
              {hero.cta}
            </span>
          </div>
          <div
            className={`${radius} flex items-center justify-center`}
            style={{ background: `linear-gradient(150deg, ${palette.primary}, ${palette.accent})`, color: '#FFFFFF', aspectRatio: '4 / 3' }}
            aria-hidden="true"
          >
            <Sparkles className={compact ? 'h-8 w-8' : 'h-12 w-12'} />
          </div>
        </div>
      ) : heroStyle === 'minimal' ? (
        <div className="px-3 py-4 text-center">
          <p className={`font-black leading-tight ${compact ? 'text-lg' : 'text-2xl'}`}>{hero.title}</p>
          <p className={`mx-auto mt-1 max-w-xs leading-snug opacity-80 ${compact ? 'text-xs' : 'text-sm'}`}>{hero.subtitle}</p>
          <span className={`mt-2 inline-flex min-h-9 items-center px-4 text-sm font-black text-white ${radius}`} style={{ backgroundColor: palette.primary }}>
            {hero.cta}
          </span>
        </div>
      ) : (
        <div
          className="px-3 py-4"
          style={{ background: `linear-gradient(120deg, ${palette.primary} 0%, ${palette.secondary} 70%, ${palette.accent} 130%)`, color: '#FFFFFF' }}
        >
          <p className={`max-w-[85%] font-black leading-tight ${compact ? 'text-lg' : 'text-2xl'}`}>{hero.title}</p>
          <p className={`mt-1 max-w-[85%] leading-snug text-white/90 ${compact ? 'text-xs' : 'text-sm'}`}>{hero.subtitle}</p>
          <span className={`mt-2 inline-flex min-h-9 items-center bg-white px-3 text-sm font-black ${radius}`} style={{ color: palette.primary }}>
            {hero.cta}
          </span>
        </div>
      )}

      {/* Categorias */}
      <div className="flex gap-1.5 overflow-hidden px-3 pt-3" aria-hidden="true">
        {categories.map((category, index) => (
          <span
            key={category}
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${index === 0 ? 'text-white' : ''}`}
            style={
              index === 0
                ? { backgroundColor: palette.primary }
                : { backgroundColor: palette.surface, color: palette.primary, border: `1.5px solid ${palette.primary}44` }
            }
          >
            {category}
          </span>
        ))}
      </div>

      {/* Produtos conforme cardLayout */}
      <div className="px-3 pb-3 pt-2">
        {cardLayout === 'destaque' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">{productCard(products[0], 0, true)}</div>
            {products.slice(1, 3).map((product, index) => productCard(product, index + 1))}
          </div>
        ) : cardLayout === 'lista' ? (
          <div className="space-y-2">{products.slice(0, 3).map((product, index) => productCard(product, index))}</div>
        ) : (
          <div className="grid grid-cols-2 gap-2">{products.slice(0, 4).map((product, index) => productCard(product, index))}</div>
        )}
      </div>

      {/* Rodapé da mini-loja */}
      <div className="flex items-center justify-between px-3 py-2 text-xs font-bold" style={{ backgroundColor: palette.surface, color: palette.primary }}>
        <span>Entrega hoje · Pix e cartão</span>
        <span>Frete grátis acima de {formatMoney(19900)}</span>
      </div>
    </div>
  );
}
