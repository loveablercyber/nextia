import { Link } from 'react-router-dom';
import { storePhoto } from '../../data/storePhotos';
import { BellRing, Bot, Calculator, CalendarCheck, Clapperboard, Gauge, Globe, LayoutGrid, LayoutTemplate, Link2, List, MapPin, Megaphone, MessageCircle, Package, Palette, PenTool, Play, Printer, QrCode, Rocket, Search, Share2, Shirt, ShoppingBag, Star, Truck, Wrench, Zap } from 'lucide-react';
import { deliveryLabel, resolvePrice, type StoreItem } from '../../data/storeCatalog';
import type { Plan } from '../../data/plans';

const ICONS = {
  calendar: CalendarCheck,
  link: Link2,
  globe: Globe,
  'map-pin': MapPin,
  'pen-tool': PenTool,
  wrench: Wrench,
  printer: Printer,
  shirt: Shirt,
  layout: LayoutTemplate,
  package: Package,
  'share-2': Share2,
  clapperboard: Clapperboard,
  'layout-grid': LayoutGrid,
  youtube: Play,
  'message-circle': MessageCircle,
  bot: Bot,
  megaphone: Megaphone,
  list: List,
  'qr-code': QrCode,
  palette: Palette,
  star: Star,
  search: Search,
  rocket: Rocket,
  'shopping-bag': ShoppingBag,
  gauge: Gauge,
  'bell-ring': BellRing,
  calculator: Calculator,
} as const;

interface StoreCardProps {
  item: StoreItem;
  plans: Plan[];
  /** Título alternativo (ex.: flagship adaptado ao segmento escolhido). */
  displayName?: string;
  /** Preço alternativo (ex.: oferta do segmento no card principal de site). */
  displayPrice?: { main: string; detail?: string };
}

export default function StoreCard({ item, plans, displayName, displayPrice }: StoreCardProps) {
  const Icon = ICONS[item.icon] || Package;
  const price = displayPrice || resolvePrice(item, plans);
  const isProduct = item.kind === 'produto';

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-[0_10px_30px_rgba(43,16,85,0.08)]">
      <Link to={`/loja/${item.slug}`} className="relative block" aria-label={`Ver detalhes de ${item.name}`}>
        <img
          src={storePhoto(item.photoUrl)}
          alt={item.name}
          loading="lazy"
          className="aspect-[4/3] w-full object-cover"
        />
        <span className="absolute left-3 top-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#7b2ff7] shadow-md" aria-hidden="true">
          <Icon className="h-6 w-6" />
        </span>
        {item.badge && (
          <span className="absolute bottom-3 left-3 rounded-full bg-[#2A1454]/85 px-3 py-1 text-sm font-bold text-white">
            {item.badge}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3 className="text-xl font-black leading-snug text-[#1D0B3D]">{displayName || item.name}</h3>
        <p className="mt-1.5 text-base leading-6 text-slate-600">{item.shortDescription}</p>
        {isProduct && typeof item.deliveryDays === 'number' && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500">
            <Truck className="h-4 w-4" aria-hidden="true" />
            Produção parceira · {deliveryLabel(item)}
          </p>
        )}
        <p className="mt-auto pt-4">
          <span className="text-2xl font-black text-[#7b2ff7] sm:text-[28px]">{price.main}</span>
          {price.detail && <span className="ml-1.5 text-base font-semibold text-slate-500">{price.detail}</span>}
        </p>
        <Link
          to={`/loja/${item.slug}`}
          className="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7b2ff7] to-[#9d4edd] px-5 text-base font-bold text-white shadow-md shadow-violet-600/25 transition hover:brightness-110"
        >
          <Zap className="h-5 w-5" aria-hidden="true" />
          {isProduct || item.serviceFlow === 'own-service' ? 'Pedir agora' : 'Ativar agora'}
        </Link>
      </div>
    </article>
  );
}
