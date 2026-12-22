import { useCallback, useEffect, useState } from 'react';

// ============================================================================
// Loja Virtual (vitrine multi-loja) — tipos, cliente de API, fallbacks locais
// e carrinho. Contrato (backend em paralelo):
//   GET  /api/loja-virtual/types
//   GET  /api/loja-virtual/templates?type=<slug>
//   GET  /api/loja-virtual/stores/:slug
//   GET  /api/loja-virtual/stores/:slug/products/:productSlug
//   POST /api/loja-virtual/orders            (sessão; 401 -> login com retorno)
//   GET  /api/loja-virtual/my-orders · POST /api/loja-virtual/my-orders/:id/cancel
//   CRUD /api/loja-virtual/my-addresses[/:id] · /my-favorites[/:productId]
//   POST/GET/PUT /api/loja-virtual/my-store
//   CRUD /api/loja-virtual/my-store/products|categories|coupons[/:id]
//   GET  /api/loja-virtual/my-store/orders?status= · PUT .../orders/:id/status
//   GET  /api/loja-virtual/my-store/reports?days= · /wallet · POST /withdrawals
//   GET/PUT /api/loja-virtual/my-store/addons (402 ADDON_NOT_ACTIVE)
//   Admin: /api/admin/loja-virtual/settings|fee-rules|withdrawals|reports|types|templates
// Fallbacks locais (API fora do ar): 6 tipos, 3 modelos por tipo e 1 loja de
// exemplo completa — sempre rotulados como "dados de exemplo" na interface.
// O checkout NUNCA simula pagamento: sem API, o erro é exibido como está.
// ============================================================================

export interface LvPalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
}

export interface LvBusinessType {
  slug: string;
  label: string;
  iconName?: string;
  sortOrder?: number;
  active?: boolean;
}

export interface LvTemplate {
  slug: string;
  businessType: string;
  name: string;
  description?: string;
  palette: LvPalette;
  cardLayout?: string; // 'grade' | 'lista' | 'destaque'
  iconSet?: string; // 'rounded' | 'outline' | 'bold'
  heroStyle?: string; // 'banner' | 'split' | 'minimal'
  coverPhotoUrl?: string;
  active?: boolean;
  sortOrder?: number;
}

export interface LvDeliveryConfig {
  deliveryFeeCents: number;
  freeAboveCents?: number | null;
  pickupEnabled?: boolean;
  hours?: string;
}

export interface LvStore {
  slug: string;
  name: string;
  businessType: string;
  templateSlug?: string;
  logoUrl?: string;
  colors?: Partial<LvPalette>;
  description?: string;
  deliveryConfig: LvDeliveryConfig;
  status?: string;
  pixKey?: string;
  isDemo?: boolean;
}

export interface LvEntitlement {
  entitled: boolean;
  via?: string | null;
  addonStatus?: string | null;
  planId?: string | null;
  commercialCode?: string;
}

export interface LvCategory {
  id: string;
  name: string;
  slug: string;
}

export interface LvVariationOption {
  label: string;
  priceDeltaCents: number;
  stock?: number | null;
}

export interface LvVariation {
  name: string;
  options: LvVariationOption[];
}

export interface LvProduct {
  id: string;
  categoryId?: string;
  name: string;
  slug: string;
  description?: string;
  priceCents: number;
  costCents?: number;
  stock: number;
  photoUrl?: string;
  photos?: string[];
  variations?: LvVariation[];
  variationCombinations?: LvVariationCombination[];
  active?: boolean;
}

export interface LvVariationSelection {
  group: string;
  label: string;
}

export interface LvVariationCombination {
  key?: string;
  selections: LvVariationSelection[];
  stock?: number | null;
  priceDeltaCents?: number;
}

export interface LvStorefront {
  store: LvStore;
  categories: LvCategory[];
  products: LvProduct[];
  addons?: { couponsEnabled?: boolean; freeAboveCents?: number | null; whatsappPhone?: string };
}

export interface LvOrderItem {
  productId?: string;
  name?: string;
  variationLabel?: string;
  variationSelections?: LvVariationSelection[];
  qty: number;
  priceCents?: number;
  totalCents?: number;
}

export interface LvStatusEntry {
  status: string;
  at?: string;
  createdAt?: string;
  by?: string;
  note?: string;
  trackingCode?: string;
}

export interface LvOrder {
  id: string;
  publicCode: string;
  storeName?: string;
  storeSlug?: string;
  customerName?: string;
  buyerName?: string;
  buyerEmail?: string;
  refundManual?: boolean;
  items: LvOrderItem[];
  subtotalCents?: number;
  discountCents?: number;
  deliveryFeeCents?: number;
  totalCents: number;
  status: string;
  paymentStatus?: string;
  trackingCode?: string;
  statusHistory?: LvStatusEntry[];
  createdAt: string;
  delivery?: { mode?: string; address?: LvAddress | string };
  couponCode?: string;
}

export interface LvAddress {
  id?: string;
  label?: string;
  recipient?: string;
  cep?: string;
  street?: string;
  number?: string;
  complement?: string;
  district?: string;
  city?: string;
  state?: string;
  isDefault?: boolean;
}

export interface LvFavorite {
  productId: string;
  storeSlug?: string;
  storeName?: string;
  product?: LvProduct;
  name?: string;
  priceCents?: number;
  photoUrl?: string;
  slug?: string;
}

export interface LvCoupon {
  id: string;
  code: string;
  discountType?: string; // 'percent' | 'fixed'
  type?: string;
  value?: number | null;
  valuePercent?: number | null;
  valueCents?: number | null;
  discountPercent?: number | null;
  discountCents?: number | null;
  minOrderCents?: number | null;
  minSubtotalCents?: number | null;
  maxUses?: number | null;
  usedCount?: number;
  active?: boolean;
  expiresAt?: string | null;
}

export interface LvReport {
  salesCents: number;
  ordersCount: number;
  avgTicketCents: number;
  topProducts: { name: string; qty: number; revenueCents: number }[];
  customersCount: number;
  series: { date: string; salesCents: number; orders: number }[];
}

export interface LvWalletEntry {
  id: string;
  type: string;
  amountCents: number;
  status?: string;
  releaseAt?: string | null;
  description?: string;
  provider?: string | null;
  pspFeeCents?: number;
  createdAt: string;
}

export interface LvWithdrawal {
  id: string;
  amountCents: number;
  status: string;
  pixKey?: string;
  requestedAt?: string;
  createdAt?: string;
  adminNote?: string;
  proofReference?: string | null;
  proofNote?: string | null;
  paidAt?: string | null;
  storeName?: string;
  storeSlug?: string;
}

export interface LvWallet {
  balances: {
    availableCents: number;
    pendingCents: number;
    reservedCents: number;
    withdrawableCents: number;
    debtCents?: number;
  };
  fee?: { feePercent: number; releaseDays: number; mpFeePercent?: number; planId?: string | null };
  withdrawalsFrozen?: boolean;
  frozenReason?: string | null;
  withdrawalFeeCents?: number;
  minWithdrawalCents?: number;
  entries: LvWalletEntry[];
  withdrawals: LvWithdrawal[];
}

export interface LvAddonState {
  addonCode: string;
  enabled: boolean;
  active?: boolean;
  config?: Record<string, unknown>;
  commercialCode?: string | null;
  commercial?: { code: string; name: string; amount_cents: number; billing_cycle: string } | null;
  clientAddonStatus?: string | null;
  free?: boolean;
}

export type LvDataSource = 'api' | 'fallback';

// ---------------------------------------------------------------------------
// Erro de API com status/código (401, 402 ADDON_NOT_ACTIVE, 404...)
// ---------------------------------------------------------------------------

export class LvApiError extends Error {
  status: number;
  code?: string;
  commercialCode?: string;
  errors?: string[];

  constructor(message: string, status: number, extra?: { code?: string; commercialCode?: string; errors?: string[] }) {
    super(message);
    this.name = 'LvApiError';
    this.status = status;
    this.code = extra?.code;
    this.commercialCode = extra?.commercialCode;
    this.errors = extra?.errors;
  }
}

export async function lvFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json', ...(init.headers || {}) } : init?.headers,
    });
  } catch {
    throw new LvApiError('Sem conexão com o servidor. Confira sua internet e tente de novo.', 0);
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const errors = Array.isArray(data.errors) ? (data.errors as string[]) : undefined;
    const message =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      (errors && errors.length > 0 ? errors.join(' ') : '') ||
      `Não foi possível concluir a operação (${response.status}).`;
    throw new LvApiError(message, response.status, {
      code: typeof data.code === 'string' ? data.code : undefined,
      commercialCode: typeof data.commercialCode === 'string' ? data.commercialCode : undefined,
      errors,
    });
  }
  return data as T;
}

export function lvErrorMessage(err: unknown, fallback = 'Algo deu errado. Tente de novo em instantes.'): string {
  if (err instanceof LvApiError) return err.errors && err.errors.length > 0 ? err.errors.join(' ') : err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

// ---------------------------------------------------------------------------
// Dinheiro / texto
// ---------------------------------------------------------------------------

const moneyFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatMoney(cents?: number | null): string {
  return moneyFmt.format((Number(cents) || 0) / 100);
}

export function centsToInput(cents?: number | null): string {
  return ((Number(cents) || 0) / 100).toFixed(2).replace('.', ',');
}

/** "49,90" / "49.90" / "1.234,56" -> centavos. Null se inválido. */
export function parseBRLToCents(value: string): number | null {
  const cleaned = value.replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

export function parseSignedBRLToCents(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const negative = trimmed.startsWith('-');
  const parsed = parseBRLToCents(trimmed.replace(/^-/, ''));
  if (parsed === null) return null;
  return negative ? -parsed : parsed;
}

export function signedCentsToInput(cents?: number | null): string {
  const value = Number(cents) || 0;
  const formatted = (Math.abs(value) / 100).toFixed(2).replace('.', ',');
  return value < 0 ? `-${formatted}` : formatted;
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ---------------------------------------------------------------------------
// Status de pedido / pagamento / carteira (tolerante PT e EN do backend)
// ---------------------------------------------------------------------------

export const ORDER_STEPS = [
  { key: 'recebido', label: 'Pedido recebido' },
  { key: 'separando', label: 'Separando' },
  { key: 'enviado', label: 'Enviado' },
  { key: 'entregue', label: 'Entregue' },
] as const;

export function normalizeOrderStatus(status?: string | null): string {
  const value = String(status || '').toLowerCase().trim();
  if (['received', 'recebido', 'new', 'novo', 'confirmed', 'confirmado', 'paid', 'pago'].includes(value)) return 'recebido';
  if (['preparing', 'separando', 'processing', 'producao', 'em_separacao', 'preparando'].includes(value)) return 'separando';
  if (['shipped', 'enviado', 'sent', 'in_transit', 'a_caminho'].includes(value)) return 'enviado';
  if (['delivered', 'entregue', 'completed', 'concluido'].includes(value)) return 'entregue';
  if (['cancelled', 'canceled', 'cancelado'].includes(value)) return 'cancelado';
  if (['pending_payment', 'aguardando_pagamento', 'pending', 'pendente', 'awaiting_payment'].includes(value)) return 'aguardando_pagamento';
  return value || 'recebido';
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  recebido: 'Pedido recebido',
  separando: 'Separando',
  enviado: 'Enviado',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
  aguardando_pagamento: 'Aguardando pagamento',
};

export function orderStatusLabel(status?: string | null): string {
  const normalized = normalizeOrderStatus(status);
  return ORDER_STATUS_LABELS[normalized] || status || '—';
}

export function orderStepIndex(status?: string | null): number {
  const normalized = normalizeOrderStatus(status);
  const index = ORDER_STEPS.findIndex((step) => step.key === normalized);
  return index >= 0 ? index : 0;
}

export function canCancelOrder(status?: string | null): boolean {
  const normalized = normalizeOrderStatus(status);
  return normalized === 'recebido' || normalized === 'separando' || normalized === 'aguardando_pagamento';
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  paid: 'Pago',
  pago: 'Pago',
  approved: 'Pago',
  pending: 'Aguardando pagamento',
  pendente: 'Aguardando pagamento',
  aguardando_pagamento: 'Aguardando pagamento',
  refunded: 'Estornado',
  estornado: 'Estornado',
  cancelled: 'Cancelado',
  cancelado: 'Cancelado',
  rejected: 'Pagamento recusado',
  recusado: 'Pagamento recusado',
};

export function paymentStatusLabel(status?: string | null): string {
  if (!status) return '—';
  return PAYMENT_STATUS_LABELS[String(status).toLowerCase()] || status;
}

export const WALLET_ENTRY_LABELS: Record<string, string> = {
  sale: 'Venda',
  venda: 'Venda',
  fee: 'Taxa da plataforma',
  taxa: 'Taxa da plataforma',
  platform_fee: 'Taxa da plataforma',
  release: 'Liberação de saldo',
  liberacao: 'Liberação de saldo',
  withdrawal: 'Saque',
  saque: 'Saque',
  refund: 'Estorno',
  estorno: 'Estorno',
  estorno_taxa: 'Estorno da taxa Nextia',
  taxa_psp: 'Taxa do Mercado Pago',
  estorno_taxa_psp: 'Estorno da taxa do Mercado Pago',
  reserve: 'Reserva',
  reserva: 'Reserva',
  adjustment: 'Ajuste',
  ajuste: 'Ajuste',
  chargeback: 'Contestação',
  chargeback_reversao: 'Contestação vencida',
};

export function walletEntryLabel(type?: string | null): string {
  if (!type) return 'Movimentação';
  return WALLET_ENTRY_LABELS[String(type).toLowerCase()] || type;
}

export const WITHDRAWAL_STATUS_LABELS: Record<string, string> = {
  solicitado: 'Em análise',
  pending: 'Em análise',
  pendente: 'Em análise',
  requested: 'Em análise',
  approved: 'Aprovado',
  aprovado: 'Aprovado',
  paid: 'Pago',
  pago: 'Pago',
  refused: 'Recusado',
  recusado: 'Recusado',
  rejected: 'Recusado',
  cancelled: 'Cancelado',
  cancelado: 'Cancelado',
};

export function withdrawalStatusLabel(status?: string | null): string {
  if (!status) return '—';
  return WITHDRAWAL_STATUS_LABELS[String(status).toLowerCase()] || status;
}

// ---------------------------------------------------------------------------
// Fallbacks locais — tipos, modelos e loja de exemplo (dados de exemplo)
// ---------------------------------------------------------------------------

// Slugs idênticos aos do banco (migração 0039): fallback nunca inventa slug.
export const FALLBACK_TYPES: LvBusinessType[] = [
  { slug: 'moda-vestuario', label: 'Moda & Vestuário', iconName: 'shirt', sortOrder: 10 },
  { slug: 'beleza-cosmeticos', label: 'Beleza & Cosméticos', iconName: 'sparkles', sortOrder: 20 },
  { slug: 'alimentos-delivery', label: 'Alimentos & Delivery', iconName: 'utensils', sortOrder: 30 },
  { slug: 'artesanato-presentes', label: 'Artesanato & Presentes', iconName: 'gift', sortOrder: 40 },
  { slug: 'acessorios-eletronicos', label: 'Acessórios & Eletrônicos', iconName: 'smartphone', sortOrder: 50 },
  { slug: 'pet-shop', label: 'Pet Shop', iconName: 'paw-print', sortOrder: 60 },
];

function tpl(
  slug: string,
  businessType: string,
  name: string,
  description: string,
  palette: LvPalette,
  cardLayout: string,
  heroStyle: string,
  iconSet: string,
  sortOrder: number,
): LvTemplate {
  return { slug, businessType, name, description, palette, cardLayout, heroStyle, iconSet, sortOrder, active: true };
}

export const FALLBACK_TEMPLATES: LvTemplate[] = [
  tpl('moda-boutique', 'moda-vestuario', 'Boutique Elegante', 'Vitrine refinada com fotos grandes e grade espaçosa para coleções.', { primary: '#7C2D4E', secondary: '#C98A9B', accent: '#D4A853', background: '#FDF7F5', surface: '#FFFFFF', text: '#2B1A20' }, 'grade', 'banner', 'rounded', 1),
  tpl('moda-street', 'moda-vestuario', 'Street Urbano', 'Visual forte e direto, com cards em destaque para lançamentos.', { primary: '#111827', secondary: '#374151', accent: '#F59E0B', background: '#F9FAFB', surface: '#FFFFFF', text: '#111827' }, 'destaque', 'split', 'bold', 2),
  tpl('moda-minimal', 'moda-vestuario', 'Minimal Chic', 'Limpo e leve, lista elegante para catálogos enxutos.', { primary: '#57534E', secondary: '#A8A29E', accent: '#B45309', background: '#FAFAF9', surface: '#FFFFFF', text: '#1C1917' }, 'lista', 'minimal', 'outline', 3),
  tpl('beleza-glam', 'beleza-cosmeticos', 'Glam Rosé', 'Rosa dourado com hero em banner para kits e lançamentos.', { primary: '#BE185D', secondary: '#F9A8D4', accent: '#D4A853', background: '#FFF7FA', surface: '#FFFFFF', text: '#3B0A24' }, 'grade', 'banner', 'rounded', 1),
  tpl('beleza-natural', 'beleza-cosmeticos', 'Natural Verde', 'Tons botânicos e lista calma para cosméticos naturais.', { primary: '#166534', secondary: '#86EFAC', accent: '#CA8A04', background: '#F7FDF8', surface: '#FFFFFF', text: '#14261A' }, 'lista', 'minimal', 'outline', 2),
  tpl('beleza-luxo', 'beleza-cosmeticos', 'Luxo Dourado', 'Preto e dourado com destaque grande para linhas premium.', { primary: '#1C1917', secondary: '#44403C', accent: '#D4A853', background: '#FFFBEB', surface: '#FFFFFF', text: '#1C1917' }, 'destaque', 'split', 'bold', 3),
  tpl('alimentacao-fresh', 'alimentos-delivery', 'Fresh Saudável', 'Verde vivo e grade apetitosa para marmitas e produtos frescos.', { primary: '#15803D', secondary: '#4ADE80', accent: '#F97316', background: '#F7FEE7', surface: '#FFFFFF', text: '#1A2E05' }, 'grade', 'banner', 'rounded', 1),
  tpl('alimentacao-gourmet', 'alimentos-delivery', 'Gourmet Escuro', 'Fundo quente e destaque para pratos e combos especiais.', { primary: '#7C2D12', secondary: '#C2410C', accent: '#FACC15', background: '#FFF7ED', surface: '#FFFFFF', text: '#2B1608' }, 'destaque', 'split', 'bold', 2),
  tpl('alimentacao-doce', 'alimentos-delivery', 'Doce Confeitaria', 'Rosa suave em lista para bolos, doces e encomendas.', { primary: '#DB2777', secondary: '#FBCFE8', accent: '#7C3AED', background: '#FDF2F8', surface: '#FFFFFF', text: '#3B0A24' }, 'lista', 'minimal', 'rounded', 3),
  tpl('eletronicos-tech', 'acessorios-eletronicos', 'Tech Azul', 'Azul elétrico e grade técnica para gadgets e acessórios.', { primary: '#1D4ED8', secondary: '#60A5FA', accent: '#06B6D4', background: '#EFF6FF', surface: '#FFFFFF', text: '#0B1F4B' }, 'grade', 'split', 'outline', 1),
  tpl('eletronicos-dark', 'acessorios-eletronicos', 'Dark Gamer', 'Preto com neon e destaque para itens de alta performance.', { primary: '#0F172A', secondary: '#334155', accent: '#22D3EE', background: '#F1F5F9', surface: '#FFFFFF', text: '#0F172A' }, 'destaque', 'banner', 'bold', 2),
  tpl('eletronicos-clean', 'acessorios-eletronicos', 'Clean Store', 'Branco e violeta em lista direta para comparar acessórios.', { primary: '#6D28D9', secondary: '#A78BFA', accent: '#F59E0B', background: '#F5F3FF', surface: '#FFFFFF', text: '#2E1065' }, 'lista', 'minimal', 'rounded', 3),
  tpl('casa-aconchego', 'artesanato-presentes', 'Aconchego', 'Terracota quente e grade acolhedora para o lar.', { primary: '#9A3412', secondary: '#FDBA74', accent: '#65A30D', background: '#FFF7ED', surface: '#FFFFFF', text: '#2B1608' }, 'grade', 'banner', 'rounded', 1),
  tpl('casa-nordico', 'artesanato-presentes', 'Nórdico Claro', 'Bege e madeira em lista serena para decoração escandinava.', { primary: '#78716C', secondary: '#D6D3D1', accent: '#B45309', background: '#FAFAF9', surface: '#FFFFFF', text: '#1C1917' }, 'lista', 'minimal', 'outline', 2),
  tpl('casa-moderno', 'artesanato-presentes', 'Moderno Grafite', 'Grafite e verde com destaque para peças de design.', { primary: '#27272A', secondary: '#52525B', accent: '#84CC16', background: '#F4F4F5', surface: '#FFFFFF', text: '#18181B' }, 'destaque', 'split', 'bold', 3),
  tpl('artesanato-feitoamao', 'artesanato-presentes', 'Feito à Mão', 'Laranja artesanal e grade calorosa para peças únicas.', { primary: '#C2410C', secondary: '#FDBA74', accent: '#15803D', background: '#FFFBEB', surface: '#FFFFFF', text: '#2B1608' }, 'grade', 'banner', 'rounded', 1),
  tpl('artesanato-boho', 'artesanato-presentes', 'Boho Natural', 'Areia e oliva em lista para o estilo boho e rústico.', { primary: '#854D0E', secondary: '#FDE68A', accent: '#9A3412', background: '#FEFCE8', surface: '#FFFFFF', text: '#2B1D05' }, 'lista', 'minimal', 'outline', 2),
  tpl('artesanato-presentes', 'artesanato-presentes', 'Presentes Criativos', 'Violeta festivo com destaque para kits presenteáveis.', { primary: '#7B2FF7', secondary: '#C4B5FD', accent: '#EC4899', background: '#F5F3FF', surface: '#FFFFFF', text: '#2E1065' }, 'destaque', 'split', 'bold', 3),
];

export function fallbackTemplatesForType(typeSlug: string): LvTemplate[] {
  return FALLBACK_TEMPLATES.filter((template) => template.businessType === typeSlug).sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
  );
}

export function findFallbackTemplate(slug?: string | null): LvTemplate | undefined {
  if (!slug) return undefined;
  return FALLBACK_TEMPLATES.find((template) => template.slug === slug);
}

export const DEFAULT_PALETTE: LvPalette = {
  primary: '#7B2FF7',
  secondary: '#9D4EDD',
  accent: '#EC4899',
  background: '#FBF9FF',
  surface: '#FFFFFF',
  text: '#1D0B3D',
};

export function resolvePalette(store?: LvStore | null, template?: LvTemplate | null): LvPalette {
  const base = template?.palette || findFallbackTemplate(store?.templateSlug)?.palette || DEFAULT_PALETTE;
  return { ...base, ...(store?.colors || {}) };
}

/** Produtos de exemplo por tipo, usados na prévia real dos modelos. */
export const EXAMPLE_PRODUCTS_BY_TYPE: Record<string, { name: string; priceCents: number; tag?: string }[]> = {
  'moda-vestuario': [
    { name: 'Vestido Midi Floral', priceCents: 18990, tag: 'Novo' },
    { name: 'Camiseta Básica Premium', priceCents: 5990 },
    { name: 'Calça Jeans Skinny', priceCents: 15990, tag: '-20%' },
    { name: 'Bolsa Transversal Couro', priceCents: 22990 },
  ],
  'beleza-cosmeticos': [
    { name: 'Sérum Vitamina C 30ml', priceCents: 8990, tag: 'Mais vendido' },
    { name: 'Kit Skincare Completo', priceCents: 19990 },
    { name: 'Batom Matte Longa Duração', priceCents: 3490 },
    { name: 'Máscara Capilar Reconstrução', priceCents: 5490, tag: 'Novo' },
  ],
  'alimentos-delivery': [
    { name: 'Marmita Fit Frango 400g', priceCents: 2490, tag: 'Hoje' },
    { name: 'Bolo de Cenoura com Chocolate', priceCents: 4590 },
    { name: 'Suco Natural Laranja 1L', priceCents: 1490 },
    { name: 'Combo Família 4 pessoas', priceCents: 8990, tag: 'Combo' },
  ],
  'acessorios-eletronicos': [
    { name: 'Fone Bluetooth Pro', priceCents: 24990, tag: 'Top' },
    { name: 'Carregador Turbo 65W', priceCents: 8990 },
    { name: 'Capa Antichoque Premium', priceCents: 4990 },
    { name: 'Smartwatch Série 8', priceCents: 59990, tag: 'Novo' },
  ],
  'pet-shop': [
    { name: 'Luminária de Mesa Madeira', priceCents: 12990, tag: 'Novo' },
    { name: 'Jogo de Cama Queen 4 peças', priceCents: 19990 },
    { name: 'Vaso Decorativo Cerâmica', priceCents: 5990 },
    { name: 'Poltrona Confort Veludo', priceCents: 89990, tag: '-15%' },
  ],
  'artesanato-presentes': [
    { name: 'Vela Artesanal Lavanda', priceCents: 3990, tag: 'Feito à mão' },
    { name: 'Bolsa de Crochê Colorida', priceCents: 11990 },
    { name: 'Quadro Bordado Floral', priceCents: 8990 },
    { name: 'Kit Presente Spa em Casa', priceCents: 14990, tag: 'Presente' },
  ],
};

export const EXAMPLE_STORE_SLUG = 'loja-exemplo-moda';

export const FALLBACK_EXAMPLE_STORE: LvStorefront = {
  store: {
    slug: EXAMPLE_STORE_SLUG,
    name: 'Ateliê Aurora Moda',
    businessType: 'moda-vestuario',
    templateSlug: 'moda-boutique',
    logoUrl: '',
    colors: { primary: '#7C2D4E', secondary: '#C98A9B', accent: '#D4A853', background: '#FDF7F5', surface: '#FFFFFF', text: '#2B1A20' },
    description: 'Moda feminina feita para o seu dia a dia: peças confortáveis, tecidos de qualidade e troca fácil em até 7 dias.',
    deliveryConfig: { deliveryFeeCents: 1200, freeAboveCents: 19900, pickupEnabled: true, hours: 'Seg a Sáb, 9h às 18h' },
    status: 'active',
  },
  categories: [
    { id: 'cat-vestidos', name: 'Vestidos', slug: 'vestidos' },
    { id: 'cat-blusas', name: 'Blusas e camisetas', slug: 'blusas' },
    { id: 'cat-acessorios', name: 'Acessórios', slug: 'acessorios' },
  ],
  products: [
    {
      id: 'ex-vestido-midi',
      categoryId: 'cat-vestidos',
      name: 'Vestido Midi Floral',
      slug: 'vestido-midi-floral',
      description: 'Vestido midi em viscose leve, com caimento solto e estampa floral exclusiva. Ideal para o dia a dia e ocasiões especiais.',
      priceCents: 18990,
      stock: 14,
      photoUrl: '/loja/itens/demo-vestido-midi-floral.jpg',
      photos: ['/loja/itens/demo-vestido-midi-floral.jpg'],
      variations: [
        {
          name: 'Tamanho',
          options: [
            { label: 'P', priceDeltaCents: 0, stock: 5 },
            { label: 'M', priceDeltaCents: 0, stock: 6 },
            { label: 'G', priceDeltaCents: 1000, stock: 3 },
            { label: 'GG', priceDeltaCents: 1000, stock: 0 },
          ],
        },
        {
          name: 'Cor',
          options: [
            { label: 'Rosa floral', priceDeltaCents: 0, stock: 8 },
            { label: 'Azul floral', priceDeltaCents: 0, stock: 6 },
          ],
        },
      ],
    },
    {
      id: 'ex-camiseta-basica',
      categoryId: 'cat-blusas',
      name: 'Camiseta Básica Premium',
      slug: 'camiseta-basica-premium',
      description: 'Camiseta 100% algodão penteado, gola reforçada e modelagem que não deforma na lavagem.',
      priceCents: 5990,
      stock: 40,
      photoUrl: '/loja/itens/demo-camiseta-basica-premium.jpg',
      photos: ['/loja/itens/demo-camiseta-basica-premium.jpg'],
      variations: [
        {
          name: 'Tamanho',
          options: [
            { label: 'P', priceDeltaCents: 0, stock: 12 },
            { label: 'M', priceDeltaCents: 0, stock: 15 },
            { label: 'G', priceDeltaCents: 0, stock: 13 },
          ],
        },
      ],
    },
    {
      id: 'ex-calca-jeans',
      categoryId: 'cat-blusas',
      name: 'Calça Jeans Skinny',
      slug: 'calca-jeans-skinny',
      description: 'Jeans com elastano de alta recuperação, cintura média e lavagem escura que combina com tudo.',
      priceCents: 15990,
      stock: 4,
      photoUrl: '/loja/itens/demo-calca-jeans-skinny.jpg',
      photos: ['/loja/itens/demo-calca-jeans-skinny.jpg'],
      variations: [
        {
          name: 'Numeração',
          options: [
            { label: '38', priceDeltaCents: 0, stock: 2 },
            { label: '40', priceDeltaCents: 0, stock: 2 },
            { label: '42', priceDeltaCents: 2000, stock: 0 },
          ],
        },
      ],
    },
    {
      id: 'ex-bolsa-couro',
      categoryId: 'cat-acessorios',
      name: 'Bolsa Transversal Couro Sintético',
      slug: 'bolsa-transversal-couro',
      description: 'Bolsa transversal com alça regulável, bolso interno com zíper e acabamento premium.',
      priceCents: 22990,
      stock: 9,
      photoUrl: '/loja/itens/demo-bolsa-transversal-couro.jpg',
      photos: ['/loja/itens/demo-bolsa-transversal-couro.jpg'],
      variations: [
        {
          name: 'Cor',
          options: [
            { label: 'Caramelo', priceDeltaCents: 0, stock: 5 },
            { label: 'Preto', priceDeltaCents: 0, stock: 4 },
          ],
        },
      ],
    },
    {
      id: 'ex-blusa-trico',
      categoryId: 'cat-blusas',
      name: 'Blusa de Tricô Manga Longa',
      slug: 'blusa-trico-manga-longa',
      description: 'Tricô macio e quentinho para os dias frios, com gola redonda e punho canelado.',
      priceCents: 11990,
      stock: 0,
      photoUrl: '/loja/itens/demo-blusa-trico-manga-longa.jpg',
      photos: ['/loja/itens/demo-blusa-trico-manga-longa.jpg'],
      variations: [
        {
          name: 'Tamanho',
          options: [
            { label: 'M', priceDeltaCents: 0, stock: 0 },
            { label: 'G', priceDeltaCents: 0, stock: 0 },
          ],
        },
      ],
    },
    {
      id: 'ex-brinco-dourado',
      categoryId: 'cat-acessorios',
      name: 'Brinco Argola Dourado',
      slug: 'brinco-argola-dourado',
      description: 'Argola banhada a ouro 18k, antialérgica, com fecho click seguro.',
      priceCents: 4990,
      stock: 25,
      photoUrl: '/loja/itens/demo-brinco-argola-dourado.jpg',
      photos: ['/loja/itens/demo-brinco-argola-dourado.jpg'],
      variations: [],
    },
  ],
};

// ---------------------------------------------------------------------------
// Variações / preço / estoque
// ---------------------------------------------------------------------------

export function productMinPriceCents(product: LvProduct): number {
  let min = product.priceCents;
  for (const variation of product.variations || []) {
    const deltas = variation.options.map((option) => option.priceDeltaCents || 0);
    if (deltas.length > 0) min += Math.min(...deltas);
  }
  return min;
}

export function productHasVariationDeltas(product: LvProduct): boolean {
  return (product.variations || []).some((variation) => variation.options.some((option) => (option.priceDeltaCents || 0) !== 0));
}

export function productEffectiveStock(product: LvProduct): number {
  const variations = product.variations || [];
  if (variations.length === 0) return Math.max(0, product.stock);
  // Esgotado quando algum grupo de variação não tem nenhuma opção com estoque.
  let groupAvailable: number | null = null;
  for (const variation of variations) {
    const stocks = variation.options.map((option) => option.stock).filter((stock): stock is number => typeof stock === 'number');
    if (stocks.length === 0) continue;
    const sum = stocks.reduce((acc, stock) => acc + Math.max(0, stock), 0);
    if (sum === 0) return 0;
    groupAvailable = groupAvailable === null ? sum : Math.min(groupAvailable, sum);
  }
  if (groupAvailable === null) return Math.max(0, product.stock);
  return product.stock > 0 ? Math.min(product.stock, groupAvailable) : groupAvailable;
}

export function buildVariationLabel(product: LvProduct, selections: Record<string, string>): string {
  return (product.variations || [])
    .map((variation) => {
      const label = selections[variation.name];
      return label ? `${variation.name}: ${label}` : '';
    })
    .filter(Boolean)
    .join(' · ');
}

export function selectionsList(
  product: LvProduct,
  selections: Record<string, string>,
): LvVariationSelection[] {
  return (product.variations || [])
    .filter((variation) => selections[variation.name])
    .map((variation) => ({ group: variation.name, label: selections[variation.name] }));
}

export function findCombination(
  product: LvProduct,
  selections: Record<string, string>,
): LvVariationCombination | undefined {
  const combos = product.variationCombinations || [];
  if (!combos.length) return undefined;
  const wanted = selectionsList(product, selections);
  if (wanted.length !== (product.variations || []).length) return undefined;
  return combos.find((combo) =>
    combo.selections.length === wanted.length
    && wanted.every((entry) =>
      combo.selections.some((c) => c.group === entry.group && c.label === entry.label)));
}

export function priceWithSelections(product: LvProduct, selections: Record<string, string>): number {
  let total = product.priceCents;
  for (const variation of product.variations || []) {
    const option = variation.options.find((entry) => entry.label === selections[variation.name]);
    if (option) total += option.priceDeltaCents || 0;
  }
  const combo = findCombination(product, selections);
  if (combo) total += combo.priceDeltaCents || 0;
  return total;
}

export function stockWithSelections(product: LvProduct, selections: Record<string, string>): number {
  const combo = findCombination(product, selections);
  if (combo && typeof combo.stock === 'number') return Math.max(0, Math.min(product.stock, combo.stock));
  if ((product.variationCombinations || []).length > 0
    && selectionsList(product, selections).length === (product.variations || []).length
    && !combo) return 0;
  let stock = product.stock;
  let constrained = false;
  for (const variation of product.variations || []) {
    const option = variation.options.find((entry) => entry.label === selections[variation.name]);
    if (option && typeof option.stock === 'number') {
      stock = constrained ? Math.min(stock, option.stock) : option.stock;
      constrained = true;
    }
  }
  return Math.max(0, stock);
}

// ---------------------------------------------------------------------------
// Carrinho (localStorage por loja: 'lv-cart-<slug>')
// ---------------------------------------------------------------------------

export interface LvCartItem {
  productId: string;
  productSlug: string;
  name: string;
  photoUrl?: string;
  priceCents: number; // preço unitário já com delta da variação
  variationLabel?: string;
  variationSelections?: LvVariationSelection[];
  qty: number;
  stock?: number;
}

export function cartKey(storeSlug: string): string {
  return `lv-cart-${storeSlug}`;
}

export function readCart(storeSlug: string): LvCartItem[] {
  try {
    const raw = window.localStorage.getItem(cartKey(storeSlug));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LvCartItem[];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.productId === 'string' && item.qty > 0) : [];
  } catch {
    return [];
  }
}

export function writeCart(storeSlug: string, items: LvCartItem[]): void {
  try {
    window.localStorage.setItem(cartKey(storeSlug), JSON.stringify(items));
  } catch {
    // localStorage indisponível: o carrinho segue em memória na tela atual.
  }
}

export function cartCount(items: LvCartItem[]): number {
  return items.reduce((sum, item) => sum + item.qty, 0);
}

export function cartSubtotal(items: LvCartItem[]): number {
  return items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
}

export function addItemToCart(items: LvCartItem[], next: LvCartItem): LvCartItem[] {
  const index = items.findIndex(
    (item) => item.productId === next.productId && (item.variationLabel || '') === (next.variationLabel || ''),
  );
  if (index >= 0) {
    const merged = [...items];
    const limit = next.stock && next.stock > 0 ? next.stock : Number.MAX_SAFE_INTEGER;
    merged[index] = { ...merged[index], qty: Math.min(limit, merged[index].qty + next.qty), priceCents: next.priceCents };
    return merged;
  }
  return [...items, next];
}

export function useCart(storeSlug: string) {
  const [items, setItems] = useState<LvCartItem[]>(() => readCart(storeSlug));

  useEffect(() => {
    setItems(readCart(storeSlug));
  }, [storeSlug]);

  const update = useCallback(
    (next: LvCartItem[]) => {
      setItems(next);
      writeCart(storeSlug, next);
    },
    [storeSlug],
  );

  const add = useCallback(
    (item: LvCartItem) => {
      setItems((current) => {
        const next = addItemToCart(current, item);
        writeCart(storeSlug, next);
        return next;
      });
    },
    [storeSlug],
  );

  const setQty = useCallback(
    (index: number, qty: number) => {
      setItems((current) => {
        const next = current
          .map((item, itemIndex) => (itemIndex === index ? { ...item, qty } : item))
          .filter((item) => item.qty > 0);
        writeCart(storeSlug, next);
        return next;
      });
    },
    [storeSlug],
  );

  const removeAt = useCallback(
    (index: number) => {
      setItems((current) => {
        const next = current.filter((_, itemIndex) => itemIndex !== index);
        writeCart(storeSlug, next);
        return next;
      });
    },
    [storeSlug],
  );

  const clear = useCallback(() => update([]), [update]);

  return { items, add, setQty, removeAt, clear, update, count: cartCount(items), subtotalCents: cartSubtotal(items) };
}

// ---------------------------------------------------------------------------
// Fetch com fallback rotulado
// ---------------------------------------------------------------------------

export async function fetchBusinessTypes(signal?: AbortSignal): Promise<{ types: LvBusinessType[]; source: LvDataSource }> {
  try {
    const data = await lvFetch<{ types?: LvBusinessType[] }>('/api/loja-virtual/types', { signal });
    if (Array.isArray(data.types) && data.types.length > 0) {
      return { types: [...data.types].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)), source: 'api' };
    }
    throw new LvApiError('Tipos vazios', 0);
  } catch {
    return { types: FALLBACK_TYPES, source: 'fallback' };
  }
}

export async function fetchTemplates(typeSlug: string, signal?: AbortSignal): Promise<{ templates: LvTemplate[]; source: LvDataSource }> {
  try {
    const data = await lvFetch<{ templates?: LvTemplate[] }>(`/api/loja-virtual/templates?type=${encodeURIComponent(typeSlug)}`, { signal });
    if (Array.isArray(data.templates) && data.templates.length > 0) {
      return { templates: data.templates, source: 'api' };
    }
    throw new LvApiError('Modelos vazios', 0);
  } catch {
    return { templates: fallbackTemplatesForType(typeSlug), source: 'fallback' };
  }
}

export interface StorefrontResult {
  data: LvStorefront | null;
  source: LvDataSource;
  notFound: boolean;
  error: string;
}

export async function fetchStorefront(storeSlug: string, signal?: AbortSignal): Promise<StorefrontResult> {
  try {
    const data = await lvFetch<Partial<LvStorefront>>(`/api/loja-virtual/stores/${encodeURIComponent(storeSlug)}`, { signal });
    if (data.store) {
      return {
        data: {
          store: data.store,
          categories: Array.isArray(data.categories) ? data.categories : [],
          products: Array.isArray(data.products) ? data.products : [],
          addons: data.addons,
        },
        source: 'api',
        notFound: false,
        error: '',
      };
    }
    throw new LvApiError('Loja não encontrada', 404);
  } catch (err) {
    // Sem vitrine inventada: loja de exemplo é real no servidor (isDemo,
    // compra bloqueada). 404 é 404, inclusive para ela.
    if (err instanceof LvApiError && err.status === 404) {
      return { data: null, source: 'api', notFound: true, error: '' };
    }
    return { data: null, source: 'api', notFound: false, error: lvErrorMessage(err, 'Não foi possível carregar esta loja agora.') };
  }
}

export function useStorefront(storeSlug: string) {
  const [result, setResult] = useState<StorefrontResult>({ data: null, source: 'api', notFound: false, error: '' });
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchStorefront(storeSlug, controller.signal)
      .then((next) => setResult(next))
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [storeSlug, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  return { ...result, loading, reload };
}

export function useStoreProductDetail(storeSlug: string, productSlug: string) {
  const storefront = useStorefront(storeSlug);
  const [product, setProduct] = useState<LvProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    lvFetch<{ product?: LvProduct }>(
      `/api/loja-virtual/stores/${encodeURIComponent(storeSlug)}/products/${encodeURIComponent(productSlug)}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (data.product) setProduct(data.product);
        else setNotFound(true);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        // Sem API: tenta achar o produto na vitrine (inclui a loja de exemplo).
        if (storefront.data) {
          const found = storefront.data.products.find((entry) => entry.slug === productSlug);
          if (found) setProduct(found);
          else setNotFound(true);
        } else if (storefront.notFound) {
          setNotFound(true);
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
    // storefront.data entra como fonte de fallback; reexecutar quando ela chega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeSlug, productSlug, storefront.data]);

  return { storefront, product, loading: loading || storefront.loading, notFound };
}

// ---------------------------------------------------------------------------
// API do cliente da loja
// ---------------------------------------------------------------------------

export interface CreateOrderResult {
  orderId: string;
  publicCode?: string;
  checkoutUrl?: string;
  totalCents?: number;
}

export interface LvCartQuote {
  subtotalCents: number;
  discountCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  couponCode?: string | null;
  freeAboveCents?: number | null;
  isDemo?: boolean;
}

export async function quoteCart(payload: {
  storeSlug: string;
  items: { productId: string; variationLabel?: string; variationSelections?: LvVariationSelection[]; qty: number }[];
  couponCode?: string;
  deliveryMode: string;
}): Promise<LvCartQuote> {
  const { storeSlug, ...body } = payload;
  return lvFetch<LvCartQuote>(`/api/loja-virtual/stores/${encodeURIComponent(storeSlug)}/quote`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function createOrder(payload: {
  storeSlug: string;
  items: { productId: string; variationLabel?: string; variationSelections?: LvVariationSelection[]; qty: number }[];
  couponCode?: string;
  delivery: { mode: string; address?: LvAddress | null };
}): Promise<CreateOrderResult> {
  return lvFetch<CreateOrderResult>('/api/loja-virtual/orders', { method: 'POST', body: JSON.stringify(payload) });
}

/** Carrinho persistido no servidor (recuperação): sincroniza logado. */
export async function syncServerCart(storeSlug: string, items: LvCartItem[]): Promise<void> {
  await lvFetch('/api/loja-virtual/my-cart', {
    method: 'POST',
    body: JSON.stringify({ storeSlug, items }),
  });
}

export async function fetchServerCart(storeSlug: string): Promise<LvCartItem[] | null> {
  const data = await lvFetch<{ cart?: { items?: LvCartItem[] } | null }>(
    `/api/loja-virtual/my-cart?storeSlug=${encodeURIComponent(storeSlug)}`,
  );
  return data.cart?.items?.length ? data.cart.items : null;
}

export async function fetchMyOrders(): Promise<LvOrder[]> {
  const data = await lvFetch<{ orders?: LvOrder[] }>('/api/loja-virtual/my-orders');
  return Array.isArray(data.orders) ? data.orders : [];
}

export async function cancelMyOrder(orderId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', body: JSON.stringify({}) });
}

export async function fetchMyAddresses(): Promise<LvAddress[]> {
  const data = await lvFetch<{ addresses?: (LvAddress & { address?: LvAddress })[] }>('/api/loja-virtual/my-addresses');
  if (!Array.isArray(data.addresses)) return [];
  return data.addresses.map((entry) => ({
    ...(entry.address || {}),
    ...entry,
    cep: entry.cep || (entry as { zip?: string }).zip || entry.address?.cep || '',
  }));
}

export async function saveMyAddress(address: LvAddress): Promise<LvAddress> {
  if (address.id) {
    const data = await lvFetch<{ address?: LvAddress }>(`/api/loja-virtual/my-addresses/${encodeURIComponent(address.id)}`, {
      method: 'PUT',
      body: JSON.stringify(address),
    });
    return data.address || address;
  }
  const data = await lvFetch<{ address?: LvAddress }>('/api/loja-virtual/my-addresses', {
    method: 'POST',
    body: JSON.stringify(address),
  });
  return data.address || address;
}

export async function deleteMyAddress(addressId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-addresses/${encodeURIComponent(addressId)}`, { method: 'DELETE' });
}

export function normalizeFavorite(raw: unknown): LvFavorite | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Record<string, unknown>;
  const product = (entry.product as LvProduct | undefined) || undefined;
  const productId = String(entry.productId || product?.id || entry.id || '');
  if (!productId) return null;
  return {
    productId,
    storeSlug: (entry.storeSlug as string) || undefined,
    storeName: (entry.storeName as string) || undefined,
    product,
    name: (entry.name as string) || product?.name,
    priceCents: typeof entry.priceCents === 'number' ? entry.priceCents : product?.priceCents,
    photoUrl: (entry.photoUrl as string) || product?.photoUrl,
    slug: (entry.slug as string) || product?.slug,
  };
}

export async function fetchMyFavorites(): Promise<LvFavorite[]> {
  const data = await lvFetch<{ favorites?: unknown[]; products?: unknown[] }>('/api/loja-virtual/my-favorites');
  const list = Array.isArray(data.favorites) ? data.favorites : Array.isArray(data.products) ? data.products : [];
  return list.map(normalizeFavorite).filter((entry): entry is LvFavorite => entry !== null);
}

export async function addFavorite(productId: string): Promise<void> {
  await lvFetch('/api/loja-virtual/my-favorites', { method: 'POST', body: JSON.stringify({ productId }) });
}

export async function removeFavorite(productId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-favorites/${encodeURIComponent(productId)}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------------------
// API do dono da loja
// ---------------------------------------------------------------------------

export async function fetchMyStore(): Promise<{ store: LvStore | null; entitlement: LvEntitlement | null }> {
  try {
    const data = await lvFetch<{ store?: LvStore | null; entitlement?: LvEntitlement }>('/api/loja-virtual/my-store');
    return { store: data.store || null, entitlement: data.entitlement || null };
  } catch (err) {
    if (err instanceof LvApiError && err.status === 404) return { store: null, entitlement: null };
    throw err;
  }
}

export async function createMyStore(payload: { name: string; businessType: string; templateSlug: string }): Promise<LvStore> {
  const data = await lvFetch<{ store?: LvStore }>('/api/loja-virtual/my-store', { method: 'POST', body: JSON.stringify(payload) });
  if (!data.store) throw new LvApiError('A loja foi criada, mas o servidor não devolveu os dados dela. Recarregue a página.', 0);
  return data.store;
}

export async function updateMyStore(payload: Partial<LvStore> & Record<string, unknown>): Promise<LvStore> {
  const data = await lvFetch<{ store?: LvStore }>('/api/loja-virtual/my-store', { method: 'PUT', body: JSON.stringify(payload) });
  return data.store || (payload as LvStore);
}

export async function fetchMyProducts(): Promise<LvProduct[]> {
  const data = await lvFetch<{ products?: LvProduct[] }>('/api/loja-virtual/my-store/products');
  return Array.isArray(data.products) ? data.products : [];
}

export async function saveMyProduct(product: Partial<LvProduct> & Record<string, unknown>): Promise<LvProduct> {
  if (product.id) {
    const data = await lvFetch<{ product?: LvProduct }>(`/api/loja-virtual/my-store/products/${encodeURIComponent(String(product.id))}`, {
      method: 'PUT',
      body: JSON.stringify(product),
    });
    return data.product || (product as LvProduct);
  }
  const data = await lvFetch<{ product?: LvProduct }>('/api/loja-virtual/my-store/products', {
    method: 'POST',
    body: JSON.stringify(product),
  });
  return data.product || (product as LvProduct);
}

export async function deleteMyProduct(productId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-store/products/${encodeURIComponent(productId)}`, { method: 'DELETE' });
}

export async function fetchMyCategories(): Promise<LvCategory[]> {
  const data = await lvFetch<{ categories?: LvCategory[] }>('/api/loja-virtual/my-store/categories');
  return Array.isArray(data.categories) ? data.categories : [];
}

export async function saveMyCategory(category: Partial<LvCategory>): Promise<LvCategory> {
  if (category.id) {
    const data = await lvFetch<{ category?: LvCategory }>(`/api/loja-virtual/my-store/categories/${encodeURIComponent(category.id)}`, {
      method: 'PUT',
      body: JSON.stringify(category),
    });
    return data.category || (category as LvCategory);
  }
  const data = await lvFetch<{ category?: LvCategory }>('/api/loja-virtual/my-store/categories', {
    method: 'POST',
    body: JSON.stringify(category),
  });
  return data.category || (category as LvCategory);
}

export async function deleteMyCategory(categoryId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-store/categories/${encodeURIComponent(categoryId)}`, { method: 'DELETE' });
}

export async function fetchMyCoupons(): Promise<LvCoupon[]> {
  const data = await lvFetch<{ coupons?: LvCoupon[] }>('/api/loja-virtual/my-store/coupons');
  return Array.isArray(data.coupons) ? data.coupons : [];
}

export async function saveMyCoupon(coupon: Partial<LvCoupon> & Record<string, unknown>): Promise<LvCoupon> {
  if (coupon.id) {
    const data = await lvFetch<{ coupon?: LvCoupon }>(`/api/loja-virtual/my-store/coupons/${encodeURIComponent(String(coupon.id))}`, {
      method: 'PUT',
      body: JSON.stringify(coupon),
    });
    return data.coupon || (coupon as LvCoupon);
  }
  const data = await lvFetch<{ coupon?: LvCoupon }>('/api/loja-virtual/my-store/coupons', {
    method: 'POST',
    body: JSON.stringify(coupon),
  });
  return data.coupon || (coupon as LvCoupon);
}

export async function deleteMyCoupon(couponId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-store/coupons/${encodeURIComponent(couponId)}`, { method: 'DELETE' });
}

export async function fetchStoreOrders(status?: string): Promise<LvOrder[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await lvFetch<{ orders?: LvOrder[] }>(`/api/loja-virtual/my-store/orders${query}`);
  return Array.isArray(data.orders) ? data.orders : [];
}

export async function updateStoreOrderStatus(orderId: string, status: string, trackingCode?: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-store/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status, trackingCode: trackingCode || undefined }),
  });
}

export async function fetchStoreReport(days: number): Promise<LvReport> {
  const data = await lvFetch<Partial<LvReport>>(`/api/loja-virtual/my-store/reports?days=${days}`);
  return {
    salesCents: data.salesCents || 0,
    ordersCount: data.ordersCount || 0,
    avgTicketCents: data.avgTicketCents || 0,
    topProducts: Array.isArray(data.topProducts) ? data.topProducts : [],
    customersCount: data.customersCount || 0,
    series: Array.isArray(data.series) ? data.series : [],
  };
}

export async function fetchWallet(): Promise<LvWallet> {
  const data = await lvFetch<Partial<LvWallet>>('/api/loja-virtual/my-store/wallet');
  return {
    balances: {
      availableCents: data.balances?.availableCents || 0,
      pendingCents: data.balances?.pendingCents || 0,
      reservedCents: data.balances?.reservedCents || 0,
      withdrawableCents: data.balances?.withdrawableCents || 0,
      debtCents: data.balances?.debtCents || 0,
    },
    fee: data.fee,
    withdrawalsFrozen: data.withdrawalsFrozen === true,
    frozenReason: data.frozenReason || null,
    withdrawalFeeCents: data.withdrawalFeeCents || 0,
    minWithdrawalCents: data.minWithdrawalCents,
    entries: Array.isArray(data.entries) ? data.entries : [],
    withdrawals: Array.isArray(data.withdrawals) ? data.withdrawals : [],
  };
}

export async function requestWithdrawal(amountCents: number): Promise<void> {
  await lvFetch('/api/loja-virtual/my-store/withdrawals', { method: 'POST', body: JSON.stringify({ amountCents }) });
}

export interface LvAddonsResult {
  addons: LvAddonState[];
  abandonedCartsCount: number;
  whatsappPendingCount: number;
}

export async function fetchMyAddons(): Promise<LvAddonsResult> {
  const data = await lvFetch<Partial<LvAddonsResult>>('/api/loja-virtual/my-store/addons');
  return {
    addons: Array.isArray(data.addons) ? data.addons : [],
    abandonedCartsCount: Number(data.abandonedCartsCount) || 0,
    whatsappPendingCount: Number(data.whatsappPendingCount) || 0,
  };
}

export interface LvAbandonedCart {
  id: string;
  items: LvCartItem[];
  subtotalCents: number;
  status: string;
  buyerName?: string;
  buyerEmail?: string;
  updatedAt?: string;
}

export async function fetchAbandonedCarts(): Promise<LvAbandonedCart[]> {
  const data = await lvFetch<{ carts?: LvAbandonedCart[] }>('/api/loja-virtual/my-store/abandoned-carts');
  return Array.isArray(data.carts) ? data.carts : [];
}

export interface LvWhatsappMessage {
  id: string;
  phone: string;
  message: string;
  kind: string;
  status: string;
  createdAt?: string;
  waLink: string;
}

export async function fetchWhatsappOutbox(): Promise<LvWhatsappMessage[]> {
  const data = await lvFetch<{ messages?: LvWhatsappMessage[] }>('/api/loja-virtual/my-store/whatsapp-outbox');
  return Array.isArray(data.messages) ? data.messages : [];
}

export async function markWhatsappSent(messageId: string): Promise<void> {
  await lvFetch(`/api/loja-virtual/my-store/whatsapp-outbox/${encodeURIComponent(messageId)}/sent`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function updateMyAddon(payload: { addonCode: string; enabled: boolean; config?: Record<string, unknown> }): Promise<LvAddonState> {
  const data = await lvFetch<{ addon?: LvAddonState }>('/api/loja-virtual/my-store/addons', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.addon || { addonCode: payload.addonCode, enabled: payload.enabled, config: payload.config };
}

/** Ativação comercial existente da loja Nextia (pode devolver checkoutUrl do MP). */
export async function activateCommercialAddon(addonCode: string): Promise<{ checkoutUrl?: string; activated?: boolean }> {
  return lvFetch<{ checkoutUrl?: string; activated?: boolean }>('/api/store/addons/activate', {
    method: 'POST',
    body: JSON.stringify({ addonCode }),
  });
}

// ---------------------------------------------------------------------------
// API Admin
// ---------------------------------------------------------------------------

export interface LvAdminSettings {
  defaultFeePercent: number;
  minFeeCents: number;
  releaseDays: number;
  mpFeePercent: number;
  minMarginCents: number;
  withdrawalFeeCents: number;
}

export interface LvFeeRule {
  id: string;
  plan?: string;
  planId?: string | null;
  planCode?: string;
  businessType?: string;
  feePercent: number;
  minFeeCents?: number;
  releaseDays?: number | null;
  active?: boolean;
  priority?: number;
}

export interface LvAdminStore extends LvStore {
  id: string;
  ownerName?: string;
  ownerEmail?: string;
  productsCount?: number;
  paidOrdersCount?: number;
  gmvCents?: number;
  entitlement?: LvEntitlement;
  suspended?: boolean;
  withdrawalsFrozen?: boolean;
  frozenReason?: string | null;
  payoutHoldDays?: number | null;
  balances?: LvWallet['balances'];
}

export async function fetchAdminStores(search?: string): Promise<LvAdminStore[]> {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  const data = await lvFetch<{ stores?: LvAdminStore[] }>(`/api/admin/loja-virtual/stores${query}`);
  return Array.isArray(data.stores) ? data.stores : [];
}

export async function updateAdminStore(
  storeId: string,
  payload: { status?: string; withdrawalsFrozen?: boolean; frozenReason?: string; payoutHoldDays?: number | null },
): Promise<void> {
  await lvFetch(`/api/admin/loja-virtual/stores/${encodeURIComponent(storeId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminOrders(params?: {
  status?: string; paymentStatus?: string; search?: string; refundManual?: boolean;
}): Promise<LvOrder[]> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.paymentStatus) query.set('paymentStatus', params.paymentStatus);
  if (params?.search) query.set('search', params.search);
  if (params?.refundManual) query.set('refundManual', '1');
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const data = await lvFetch<{ orders?: LvOrder[] }>(`/api/admin/loja-virtual/orders${suffix}`);
  return Array.isArray(data.orders) ? data.orders : [];
}

export async function adminRefundOrder(
  orderId: string,
  payload: { mode: 'mp' | 'manual'; note?: string; force?: boolean },
): Promise<{ refunded: boolean; mpRefunded?: boolean }> {
  return lvFetch(`/api/admin/loja-virtual/orders/${encodeURIComponent(orderId)}/refund`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface LvReconcileResult {
  checked: number;
  confirmed: number;
  mirrored?: number;
  pending?: number;
  note?: string;
  orders?: { id: string; publicCode: string; result?: string }[];
}

export async function adminReconcile(): Promise<LvReconcileResult> {
  return lvFetch<LvReconcileResult>('/api/admin/loja-virtual/reconcile', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface LvAdminMetrics {
  custodyCents: number;
  custodyPendingCents: number;
  custodyAvailableCents: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsCents: number;
  pendingWithdrawalsOldestAt?: string | null;
  storesTotal: number;
  storesActive: number;
  storesPaused: number;
  storesDemo: number;
  cartsCount: number;
  cartsConverted: number;
  cartConversionPercent: number | null;
  ordersCreated: number;
  refundManualPending: number;
  chargebacksCount: number;
  refundsCount: number;
  activeStoreAddons: Record<string, number>;
}

export interface LvAdminReport {
  gmvCents: number;
  feesCents: number;
  ordersCount: number;
  storesCount?: number;
  metrics?: LvAdminMetrics;
  byStore: { storeName: string; storeSlug?: string; businessType?: string; gmvCents: number; feesCents: number; orders: number }[];
  byType: { businessType: string; label?: string; gmvCents: number; feesCents: number; orders: number }[];
  series?: { date: string; salesCents: number; orders: number }[];
}

export async function fetchAdminSettings(): Promise<LvAdminSettings> {
  const data = await lvFetch<{ settings?: Partial<LvAdminSettings> } & Partial<LvAdminSettings>>('/api/admin/loja-virtual/settings');
  const settings = data.settings || data;
  return {
    defaultFeePercent: Number(settings.defaultFeePercent) || 0,
    minFeeCents: Number(settings.minFeeCents) || 0,
    releaseDays: Number(settings.releaseDays) || 0,
    mpFeePercent: Number(settings.mpFeePercent ?? 4.99),
    minMarginCents: Number(settings.minMarginCents ?? 50),
    withdrawalFeeCents: Number(settings.withdrawalFeeCents ?? 0),
  };
}

export async function updateAdminSettings(settings: LvAdminSettings): Promise<void> {
  await lvFetch('/api/admin/loja-virtual/settings', { method: 'PUT', body: JSON.stringify(settings) });
}

export async function fetchFeeRules(): Promise<LvFeeRule[]> {
  const data = await lvFetch<{ rules?: LvFeeRule[]; feeRules?: LvFeeRule[] }>('/api/admin/loja-virtual/fee-rules');
  return Array.isArray(data.rules) ? data.rules : Array.isArray(data.feeRules) ? data.feeRules : [];
}

export async function saveFeeRule(rule: Partial<LvFeeRule>): Promise<LvFeeRule> {
  if (rule.id) {
    const data = await lvFetch<{ rule?: LvFeeRule }>(`/api/admin/loja-virtual/fee-rules/${encodeURIComponent(rule.id)}`, {
      method: 'PUT',
      body: JSON.stringify(rule),
    });
    return data.rule || (rule as LvFeeRule);
  }
  const data = await lvFetch<{ rule?: LvFeeRule }>('/api/admin/loja-virtual/fee-rules', {
    method: 'POST',
    body: JSON.stringify(rule),
  });
  return data.rule || (rule as LvFeeRule);
}

export async function deleteFeeRule(ruleId: string): Promise<void> {
  await lvFetch(`/api/admin/loja-virtual/fee-rules/${encodeURIComponent(ruleId)}`, { method: 'DELETE' });
}

export async function fetchAdminWithdrawals(status?: string): Promise<LvWithdrawal[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await lvFetch<{ withdrawals?: LvWithdrawal[] }>(`/api/admin/loja-virtual/withdrawals${query}`);
  return Array.isArray(data.withdrawals) ? data.withdrawals : [];
}

export async function adminWithdrawalAction(
  withdrawalId: string,
  action: 'approve' | 'pay' | 'refuse',
  note?: string,
  proof?: { proofReference: string; proofNote?: string },
): Promise<void> {
  await lvFetch(`/api/admin/loja-virtual/withdrawals/${encodeURIComponent(withdrawalId)}/${action}`, {
    method: 'POST',
    body: JSON.stringify({
      note: note || undefined,
      proofReference: proof?.proofReference || undefined,
      proofNote: proof?.proofNote || undefined,
    }),
  });
}

export async function fetchAdminReport(days: number, type?: string): Promise<LvAdminReport> {
  const params = new URLSearchParams({ days: String(days) });
  if (type) params.set('type', type);
  const data = await lvFetch<Record<string, unknown>>(`/api/admin/loja-virtual/reports?${params.toString()}`);
  const byStoreRaw = (Array.isArray(data.byStore) ? data.byStore : Array.isArray(data.stores) ? data.stores : []) as Record<string, unknown>[];
  const byTypeRaw = (Array.isArray(data.byType) ? data.byType : Array.isArray(data.types) ? data.types : []) as Record<string, unknown>[];
  return {
    gmvCents: Number(data.gmvCents ?? data.salesCents) || 0,
    feesCents: Number(data.feesCents ?? data.feeCents) || 0,
    ordersCount: Number(data.ordersCount ?? data.orders) || 0,
    storesCount: typeof data.storesCount === 'number' ? data.storesCount : undefined,
    metrics: (data.metrics as LvAdminMetrics | undefined) || undefined,
    byStore: byStoreRaw.map((entry) => ({
      storeName: String(entry.storeName || entry.name || entry.storeSlug || 'Loja'),
      storeSlug: typeof entry.storeSlug === 'string' ? entry.storeSlug : undefined,
      businessType: typeof entry.businessType === 'string' ? entry.businessType : undefined,
      gmvCents: Number(entry.gmvCents ?? entry.salesCents) || 0,
      feesCents: Number(entry.feesCents ?? entry.feeCents) || 0,
      orders: Number(entry.orders ?? entry.ordersCount) || 0,
    })),
    byType: byTypeRaw.map((entry) => ({
      businessType: String(entry.businessType || entry.type || entry.slug || ''),
      label: typeof entry.label === 'string' ? entry.label : undefined,
      gmvCents: Number(entry.gmvCents ?? entry.salesCents) || 0,
      feesCents: Number(entry.feesCents ?? entry.feeCents) || 0,
      orders: Number(entry.orders ?? entry.ordersCount) || 0,
    })),
    series: Array.isArray(data.series) ? (data.series as LvAdminReport['series']) : undefined,
  };
}

export async function fetchAdminTypes(): Promise<LvBusinessType[]> {
  const data = await lvFetch<{ types?: LvBusinessType[] }>('/api/admin/loja-virtual/types');
  return Array.isArray(data.types) ? data.types : [];
}

export async function saveAdminType(type: Partial<LvBusinessType> & { id?: string }): Promise<void> {
  const key = type.id || type.slug;
  if (type.id) {
    await lvFetch(`/api/admin/loja-virtual/types/${encodeURIComponent(String(key))}`, { method: 'PUT', body: JSON.stringify(type) });
  } else {
    await lvFetch('/api/admin/loja-virtual/types', { method: 'POST', body: JSON.stringify(type) });
  }
}

export async function deleteAdminType(typeKey: string): Promise<void> {
  await lvFetch(`/api/admin/loja-virtual/types/${encodeURIComponent(typeKey)}`, { method: 'DELETE' });
}

export async function fetchAdminTemplates(): Promise<LvTemplate[]> {
  const data = await lvFetch<{ templates?: LvTemplate[] }>('/api/admin/loja-virtual/templates');
  return Array.isArray(data.templates) ? data.templates : [];
}

export async function saveAdminTemplate(template: Partial<LvTemplate> & { id?: string }): Promise<void> {
  if (template.id) {
    await lvFetch(`/api/admin/loja-virtual/templates/${encodeURIComponent(String(template.id))}`, {
      method: 'PUT',
      body: JSON.stringify(template),
    });
  } else {
    await lvFetch('/api/admin/loja-virtual/templates', { method: 'POST', body: JSON.stringify(template) });
  }
}

export async function deleteAdminTemplate(templateKey: string): Promise<void> {
  await lvFetch(`/api/admin/loja-virtual/templates/${encodeURIComponent(templateKey)}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------------------
// Login com retorno (o LoginPage aceita ?redirect=)
// ---------------------------------------------------------------------------

export function loginRedirectUrl(returnTo: string): string {
  return `/login?redirect=${encodeURIComponent(returnTo)}`;
}

export const LV_CREATE_INTENT_KEY = 'lv-create-intent';

export function saveCreateIntent(intent: { businessType: string; templateSlug: string }): void {
  try {
    window.sessionStorage.setItem(LV_CREATE_INTENT_KEY, JSON.stringify(intent));
  } catch {
    // segue sem persistência; a URL de retorno carrega tipo/modelo
  }
}

export function readCreateIntent(): { businessType: string; templateSlug: string } | null {
  try {
    const raw = window.sessionStorage.getItem(LV_CREATE_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { businessType?: string; templateSlug?: string };
    return parsed.businessType && parsed.templateSlug ? { businessType: parsed.businessType, templateSlug: parsed.templateSlug } : null;
  } catch {
    return null;
  }
}
