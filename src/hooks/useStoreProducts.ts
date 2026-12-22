import { useEffect, useState } from 'react';
import {
  FALLBACK_OWN_SERVICES,
  OWN_SERVICE_CATEGORY_LABELS,
  type OwnServiceData,
} from '../data/ownServices';
import { ownServicePriceLabel } from '../components/store/OwnServicePreview';
import {
  API_CATEGORY_LABELS,
  FALLBACK_ADDONS,
  FALLBACK_PLANS_DETAIL,
  FALLBACK_SEGMENTS,
  estimateLocalQuote,
  fallbackTemplatesForSegment,
  findFallbackTemplate,
  type PlansDetail,
  type StoreAddon,
  type StoreItem,
  type StoreOptionGroup,
  type StoreOrderDraft,
  type StorePricingMode,
  type StoreQuote,
  type StoreQuoteRequest,
  type StoreQuoteSummaryLine,
  type StoreSegment,
  type StoreTemplate,
} from '../data/storeCatalog';

// Contrato da API da loja (backend):
// GET /api/store/products → { products: [{ id, slug, name, category, description,
//   salePriceCents, supplier, photoUrl, deliveryDays, kind, recurring, badge, sortOrder,
//   pricingMode, baseQuantity, optionGroups }] }
// GET /api/store/products/:slug → { product }
// POST /api/store/quote → { saleCents, breakdown, summary, ... } | 400 { error, errors }
// GET /api/store/segments · GET /api/store/addons · GET /api/store/plans-detail
// GET /api/store/templates?segment=<slug> · GET /api/store/templates/:slug
// Quando a API não responde, usamos os fallbacks locais de storeCatalog e a
// interface rotula a origem ('api' | 'fallback') honestamente.

export interface ApiStoreProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  salePriceCents: number;
  supplier?: string;
  photoUrl?: string;
  deliveryDays?: number;
  productionDays?: number;
  deliveryByCep?: boolean;
  defectExchangeDays?: number;
  isPremiumModel?: boolean;
  kind: 'produto' | 'servico';
  recurring?: boolean;
  badge?: string;
  sortOrder?: number;
  pricingMode?: StorePricingMode;
  source?: string | null;
  segment?: string | null;
  installFeeCents?: number;
  installFeePercent?: number;
  premiumPrices?: { licenseSaleCents: number; installFeeCents: number; withInstallCents: number };
  avgRating?: number | null;
  ratings?: number;
  reviews?: { rating: number; comment?: string | null; ratedAt?: string | null }[];
  baseQuantity?: number;
  optionGroups?: StoreOptionGroup[];
  matrixPrices?: { prices: Record<string, number>; dimGroupKeys: string[]; quantityGroupKey: string } | null;
}

export type StoreDataSource = 'api' | 'fallback';

// ---------------------------------------------------------------------------
// Serviços próprios estilo Fiverr — GET /api/store/own-services com fallback.
// ---------------------------------------------------------------------------

export function mapOwnServiceToStoreItem(service: OwnServiceData): StoreItem {
  const price = ownServicePriceLabel(service);
  return {
    slug: service.slug,
    name: service.name,
    shortDescription: service.shortDescription,
    description: service.description,
    category: OWN_SERVICE_CATEGORY_LABELS[service.category] || service.category,
    kind: 'servico',
    photoUrl: service.photoUrl,
    icon: (service.icon || 'package') as StoreItem['icon'],
    priceLabel: price.main,
    priceDetail: price.detail,
    badge: service.badge || undefined,
    benefits: service.benefits,
    deliveryDays: service.deliveryDays,
    recurring: service.billingType === 'recurring',
    sortOrder: service.sortOrder,
    serviceFlow: 'own-service',
    ownService: service,
  };
}

export async function fetchOwnServices(signal?: AbortSignal): Promise<{ services: StoreItem[]; source: StoreDataSource }> {
  try {
    const data = await fetchJson<{ services?: OwnServiceData[] }>('/api/store/own-services', signal);
    if (Array.isArray(data.services)) {
      // Lista vazia da API é verdade (Admin desligou tudo): sem fallback.
      const services = data.services.map(mapOwnServiceToStoreItem).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return { services, source: 'api' };
    }
    throw new Error('Serviços próprios vazios');
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') throw err;
    return { services: FALLBACK_OWN_SERVICES.map(mapOwnServiceToStoreItem), source: 'fallback' };
  }
}

export async function fetchOwnService(slug: string, signal?: AbortSignal): Promise<{ service: OwnServiceData | null; source: StoreDataSource }> {
  try {
    const response = await fetch(`/api/store/own-services/${encodeURIComponent(slug)}`, {
      signal, credentials: 'include', cache: 'no-store',
    });
    // B-08: 404 = serviço desligado/inexistente no Admin. Fallback local
    // nunca ressuscita serviço desativado nem preço antigo.
    if (response.status === 404) return { service: null, source: 'api' };
    if (!response.ok) throw new Error(`API indisponível (${response.status})`);
    const data = (await response.json()) as { service?: OwnServiceData };
    if (data.service) return { service: data.service, source: 'api' };
    return { service: null, source: 'api' };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') throw err;
    // Só falha de rede/5xx usa o fallback local rotulado.
    const fallback = FALLBACK_OWN_SERVICES.find((entry) => entry.slug === slug);
    return { service: fallback || null, source: 'fallback' };
  }
}

function iconForCategory(category: string): StoreItem['icon'] {
  if (category === 'grafica') return 'printer';
  if (category === 'personalizados') return 'shirt';
  if (category === 'modelos') return 'layout';
  return 'package';
}

export function mapApiProduct(product: ApiStoreProduct): StoreItem {
  const isService = product.kind === 'servico';
  return {
    slug: product.slug,
    name: product.name,
    shortDescription: product.description?.split('.')[0] ? `${product.description.split('.')[0]}.` : product.description || '',
    description: product.description || '',
    category: API_CATEGORY_LABELS[product.category] || product.category,
    kind: isService ? 'servico' : 'produto',
    photoUrl: product.photoUrl || '/loja/premium.jpg',
    icon: iconForCategory(product.category),
    priceCents: product.salePriceCents,
    badge: product.badge,
    benefits: [],
    // Serviços da loja usam o fluxo interno de demonstração/contratação.
    activateHref: isService ? '/loja/testar?modo=contratar' : undefined,
    trialHref: isService ? '/loja/testar' : undefined,
    deliveryDays: product.deliveryDays,
    productionDays: product.productionDays,
    deliveryByCep: product.deliveryByCep,
    defectExchangeDays: product.defectExchangeDays,
    isPremiumModel: product.isPremiumModel,
    supplier: product.supplier,
    recurring: product.recurring,
    sortOrder: product.sortOrder,
    pricingMode: product.pricingMode,
    baseQuantity: product.baseQuantity,
    source: product.source || null,
    segment: product.segment || null,
    installFeeCents: product.installFeeCents,
    installFeePercent: product.installFeePercent,
    premiumPrices: product.premiumPrices,
    avgRating: product.avgRating ?? null,
    ratings: product.ratings || 0,
    reviews: Array.isArray(product.reviews) ? product.reviews : undefined,
    optionGroups: Array.isArray(product.optionGroups) ? product.optionGroups : undefined,
    matrixPrices: product.matrixPrices?.prices || null,
    matrixDimGroupKeys: product.matrixPrices?.dimGroupKeys || undefined,
    matrixQuantityGroupKey: product.matrixPrices?.quantityGroupKey || null,
  };
}

interface UseStoreProductsResult {
  products: StoreItem[];
  loading: boolean;
  error: boolean;
}

export function useStoreProducts(): UseStoreProductsResult {
  const [products, setProducts] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/store/products', { signal: controller.signal, credentials: 'include' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Produtos indisponíveis'))))
      .then((data: { products?: ApiStoreProduct[] }) => {
        const list = Array.isArray(data.products) ? data.products.map(mapApiProduct) : [];
        list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setProducts(list);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(true);
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return { products, loading, error };
}

interface UseStoreProductResult {
  product: StoreItem | null;
  loading: boolean;
  notFound: boolean;
  /** Falha de rede/5xx (≠ 404): fallback local pode ser usado, rotulado. */
  error: boolean;
}

export function useStoreProduct(slug: string | undefined): UseStoreProductResult {
  const [product, setProduct] = useState<StoreItem | null>(null);
  const [loading, setLoading] = useState(Boolean(slug));
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/store/products/${encodeURIComponent(slug)}`, { signal: controller.signal, credentials: 'include' })
      .then((response) => {
        if (response.status === 404) {
          setNotFound(true);
          setLoading(false);
          return null;
        }
        return response.ok ? response.json() : Promise.reject(new Error('Produto indisponível'));
      })
      .then((data: { product?: ApiStoreProduct } | null) => {
        if (!data) return;
        if (data.product) setProduct(mapApiProduct(data.product));
        else setNotFound(true);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(true);
        setLoading(false);
      });
    return () => controller.abort();
  }, [slug]);

  return { product, loading, notFound, error };
}

// ---------------------------------------------------------------------------
// Segmentos, add-ons, planos e modelos — fetch com fallback local rotulado.
// ---------------------------------------------------------------------------

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: 'include', cache: 'no-store' });
  if (!response.ok) throw new Error(`API indisponível (${response.status})`);
  return (await response.json()) as T;
}

export async function fetchSegments(signal?: AbortSignal): Promise<{ segments: StoreSegment[]; source: StoreDataSource }> {
  try {
    const data = await fetchJson<{ segments?: StoreSegment[] }>('/api/store/segments', signal);
    if (Array.isArray(data.segments) && data.segments.length > 0) {
      const segments = [...data.segments].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return { segments, source: 'api' };
    }
    throw new Error('Segmentos vazios');
  } catch {
    return { segments: FALLBACK_SEGMENTS, source: 'fallback' };
  }
}

export async function fetchAddons(signal?: AbortSignal): Promise<{ addons: StoreAddon[]; source: StoreDataSource }> {
  try {
    const data = await fetchJson<{ addons?: StoreAddon[] }>('/api/store/addons', signal);
    if (Array.isArray(data.addons) && data.addons.length > 0) {
      const addons = [...data.addons].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return { addons, source: 'api' };
    }
    throw new Error('Add-ons vazios');
  } catch {
    return { addons: FALLBACK_ADDONS, source: 'fallback' };
  }
}

export async function fetchPlansDetail(signal?: AbortSignal): Promise<{ detail: PlansDetail; source: StoreDataSource }> {
  try {
    const data = await fetchJson<PlansDetail>('/api/store/plans-detail', signal);
    if (Array.isArray(data.columns) && data.columns.length > 0 && Array.isArray(data.features)) {
      return { detail: data, source: 'api' };
    }
    throw new Error('Comparativo vazio');
  } catch {
    return { detail: FALLBACK_PLANS_DETAIL, source: 'fallback' };
  }
}

export async function fetchTemplates(segmentSlug: string, signal?: AbortSignal): Promise<{ templates: StoreTemplate[]; source: StoreDataSource }> {
  try {
    const data = await fetchJson<{ templates?: StoreTemplate[] }>(`/api/store/templates?segment=${encodeURIComponent(segmentSlug)}`, signal);
    if (Array.isArray(data.templates) && data.templates.length > 0) {
      const templates = [...data.templates].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return { templates, source: 'api' };
    }
    throw new Error('Modelos vazios');
  } catch {
    return { templates: fallbackTemplatesForSegment(segmentSlug), source: 'fallback' };
  }
}

export async function fetchTemplate(slug: string, signal?: AbortSignal): Promise<{ template: StoreTemplate | null; source: StoreDataSource }> {
  try {
    const data = await fetchJson<{ template?: StoreTemplate }>(`/api/store/templates/${encodeURIComponent(slug)}`, signal);
    if (data.template) return { template: data.template, source: 'api' };
    throw new Error('Modelo não encontrado');
  } catch {
    return { template: findFallbackTemplate(slug) || null, source: 'fallback' };
  }
}

export function useStoreSegments(): { segments: StoreSegment[]; source: StoreDataSource; loading: boolean } {
  const [segments, setSegments] = useState<StoreSegment[]>(FALLBACK_SEGMENTS);
  const [source, setSource] = useState<StoreDataSource>('fallback');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetchSegments(controller.signal)
      .then((result) => {
        setSegments(result.segments);
        setSource(result.source);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);
  return { segments, source, loading };
}

export function useStoreAddons(): { addons: StoreAddon[]; source: StoreDataSource; loading: boolean } {
  const [addons, setAddons] = useState<StoreAddon[]>(FALLBACK_ADDONS);
  const [source, setSource] = useState<StoreDataSource>('fallback');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetchAddons(controller.signal)
      .then((result) => {
        setAddons(result.addons);
        setSource(result.source);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);
  return { addons, source, loading };
}

export function usePlansDetail(): { detail: PlansDetail; source: StoreDataSource; loading: boolean } {
  const [detail, setDetail] = useState<PlansDetail>(FALLBACK_PLANS_DETAIL);
  const [source, setSource] = useState<StoreDataSource>('fallback');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetchPlansDetail(controller.signal)
      .then((result) => {
        setDetail(result.detail);
        setSource(result.source);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);
  return { detail, source, loading };
}

export function useStoreTemplates(segmentSlug: string): { templates: StoreTemplate[]; source: StoreDataSource; loading: boolean } {
  const [templates, setTemplates] = useState<StoreTemplate[]>(() => fallbackTemplatesForSegment(segmentSlug));
  const [source, setSource] = useState<StoreDataSource>('fallback');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchTemplates(segmentSlug, controller.signal)
      .then((result) => {
        setTemplates(result.templates);
        setSource(result.source);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [segmentSlug]);
  return { templates, source, loading };
}

// ---------------------------------------------------------------------------
// Quote do configurador: servidor é a autoridade; 400 devolve os erros para
// exibição; falha de rede/5xx cai para a estimativa local rotulada.
// ---------------------------------------------------------------------------

export interface QuoteResult {
  quote?: StoreQuote;
  errors?: string[];
  /** Combinação da matriz inexistente (sem total). */
  unavailable?: boolean;
  /** Combinação escolhida (para orientar a troca quando indisponível). */
  summary?: StoreQuoteSummaryLine[];
}

export async function requestQuote(product: StoreItem, request: StoreQuoteRequest): Promise<QuoteResult> {
  try {
    const response = await fetch('/api/store/quote', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    const data = (await response.json().catch(() => ({}))) as Partial<StoreQuote> & { error?: string; errors?: string[]; unavailable?: boolean };
    if (response.status === 400) {
      const errors = Array.isArray(data.errors) && data.errors.length > 0 ? data.errors : [data.error || 'Confira as opções escolhidas.'];
      return { errors, unavailable: data.unavailable === true, summary: Array.isArray(data.summary) ? data.summary : [] };
    }
    if (!response.ok || typeof data.saleCents !== 'number') throw new Error('Quote indisponível');
    return {
      quote: {
        saleCents: data.saleCents,
        marginPercent: data.marginPercent,
        units: data.units,
        quantity: data.quantity,
        areaM2: data.areaM2,
        breakdown: Array.isArray(data.breakdown) ? data.breakdown : [{ label: 'Produto', amountCents: data.saleCents }],
        summary: Array.isArray(data.summary) ? data.summary : [],
        estimated: false,
        unavailable: false,
      },
    };
  } catch {
    return {
      quote: estimateLocalQuote(
        {
          salePriceCents: product.priceCents ?? 0,
          pricingMode: product.pricingMode,
          baseQuantity: product.baseQuantity,
          optionGroups: product.optionGroups,
          matrixPrices: product.matrixPrices,
          matrixDimGroupKeys: product.matrixDimGroupKeys,
          matrixQuantityGroupKey: product.matrixQuantityGroupKey,
          name: product.name,
        },
        request,
      ),
    };
  }
}

// ---------------------------------------------------------------------------
// Rascunho do pedido configurado (sessionStorage).
// ---------------------------------------------------------------------------

export const ORDER_DRAFT_KEY = 'nextia-store-order-draft';

export function saveOrderDraft(draft: StoreOrderDraft): void {
  try {
    window.sessionStorage.setItem(ORDER_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // sessionStorage indisponível (ex.: arte muito grande): segue sem rascunho.
  }
}

export function readOrderDraft(): StoreOrderDraft | null {
  try {
    const raw = window.sessionStorage.getItem(ORDER_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoreOrderDraft;
    return parsed && typeof parsed.slug === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function clearOrderDraft(): void {
  try {
    window.sessionStorage.removeItem(ORDER_DRAFT_KEY);
  } catch {
    // sem persistência disponível
  }
}

// ---------------------------------------------------------------------------
// Modelo escolhido → demonstração interna da loja (/loja/testar) e checkout.
//
// O CTA de 7 dias da loja inicia a solicitação interna com o modelo já
// pré-selecionado (query params + sessionStorage 'nextia-chosen-template',
// que o checkout lê para incluir o modelo no preview de preços). A página
// institucional /crie-seu-site continua existindo para SEO, mas nenhum CTA
// da loja aponta para ela.
// ---------------------------------------------------------------------------

export const FUNNEL_TEMPLATE_KEY = 'nextia-funnel-template';
export const CHOSEN_TEMPLATE_KEY = 'nextia-chosen-template';

export interface ChosenTemplateContext {
  segmentSlug: string;
  templateSlug: string;
  palette: StoreTemplate['palette'];
  addonCodes?: string[];
}

export interface StoreDemoParams {
  segmentSlug?: string;
  templateSlug?: string;
  planId?: string;
  serviceSlug?: string;
  addonCodes?: string[];
  mode?: 'demo' | 'contratar';
}

/** URL do fluxo interno de demonstração/contratação da loja. */
export function storeDemoHref(params: StoreDemoParams = {}): string {
  const query = new URLSearchParams();
  if (params.segmentSlug) query.set('segmento', params.segmentSlug);
  if (params.templateSlug) query.set('modelo', params.templateSlug);
  if (params.planId) query.set('plano', params.planId);
  if (params.serviceSlug) query.set('servico', params.serviceSlug);
  if (params.addonCodes && params.addonCodes.length > 0) query.set('addons', params.addonCodes.join(','));
  if (params.mode === 'contratar') query.set('modo', 'contratar');
  const suffix = query.toString();
  return suffix ? `/loja/testar?${suffix}` : '/loja/testar';
}

export function beginTemplateDemo(template: StoreTemplate, addonCodes?: string[]): string {
  const context: ChosenTemplateContext = {
    segmentSlug: template.segmentSlug,
    templateSlug: template.slug,
    palette: template.palette,
    addonCodes: addonCodes && addonCodes.length > 0 ? addonCodes : undefined,
  };
  try {
    window.sessionStorage.setItem(FUNNEL_TEMPLATE_KEY, JSON.stringify(context));
    window.sessionStorage.setItem(CHOSEN_TEMPLATE_KEY, JSON.stringify(context));
  } catch {
    // segue para o fluxo interno mesmo sem persistência (os params levam o modelo)
  }
  return storeDemoHref({ segmentSlug: template.segmentSlug, templateSlug: template.slug, addonCodes });
}

export function saveChosenTemplate(template: StoreTemplate, addonCodes?: string[]): void {
  const context: ChosenTemplateContext = {
    segmentSlug: template.segmentSlug,
    templateSlug: template.slug,
    palette: template.palette,
    addonCodes: addonCodes && addonCodes.length > 0 ? addonCodes : undefined,
  };
  try {
    window.sessionStorage.setItem(CHOSEN_TEMPLATE_KEY, JSON.stringify(context));
    window.sessionStorage.setItem(FUNNEL_TEMPLATE_KEY, JSON.stringify(context));
  } catch {
    // sem persistência disponível
  }
}

export function readChosenTemplate(): ChosenTemplateContext | null {
  try {
    const raw = window.sessionStorage.getItem(CHOSEN_TEMPLATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChosenTemplateContext;
    return parsed && typeof parsed.templateSlug === 'string' ? parsed : null;
  } catch {
    return null;
  }
}
