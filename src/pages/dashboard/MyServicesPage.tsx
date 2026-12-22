import { useCallback, useEffect, useMemo, useState } from "react";
import { storePhoto } from '../../data/storePhotos';
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileImage,
  Globe2,
  HelpCircle,
  ImageOff,
  Layers,
  Loader2,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  XCircle,
} from "lucide-react";
import { requestJson } from "../../lib/appData";
import OwnServicesPanel from "../../components/store/OwnServicesPanel";

interface Engagement {
  id: string;
  public_code?: string;
  service_slug: string;
  service_name_snapshot: string;
  service_category?: string;
  plan_name_snapshot?: string;
  template_name_snapshot?: string;
  status: string;
  activation_amount_cents?: number;
  monthly_amount_cents?: number;
  source_contract_id?: string;
  fqdn?: string;
  created_at?: string;
}

interface PlanContract {
  id: string;
  plan_name: string;
  monthly_amount_cents: number;
  activation_amount_cents: number;
  status: string;
  activation_checkout_url: string | null;
  subscription_checkout_url: string | null;
  billing_cycle?: string;
  created_at: string;
}

interface CommerceOrder {
  id: string;
  status: string;
  checkout_url: string | null;
}

interface Demo {
  business_name?: string;
  segment_slug?: string;
  expires_at: string;
  demo_status: string;
  engagement_id?: string;
  active: boolean;
  demoUrl?: string;
  checkoutUrl?: string;
  plan_name_snapshot?: string;
  activation_amount_cents?: number;
  monthly_amount_cents?: number;
}

interface OrderSummaryItem {
  groupLabel: string;
  label: string;
}

interface OrderBreakdownItem {
  label: string;
  amountCents: number;
}

interface OrderStatusEntry {
  status: string;
  at?: string;
  createdAt?: string;
  note?: string;
  notes?: string;
}

interface StoreOrder {
  id: string;
  publicCode: string;
  productSlug: string;
  productName: string;
  photoUrl: string;
  salePriceCents: number;
  totalCents?: number | null;
  quantity: number;
  status: string;
  paymentStatus: string;
  trackingCode: string;
  deliveryDays: number;
  createdAt: string;
  updatedAt: string;
  summary?: OrderSummaryItem[];
  breakdown?: OrderBreakdownItem[];
  artMode?: string | null;
  artFilename?: string | null;
  areaM2?: number | null;
  licenseStatus?: string | null;
  isPremiumModel?: boolean;
  purchaseMode?: string | null;
  rating?: number | null;
  ratingComment?: string | null;
  refundStatus?: string | null;
  checkoutUrl?: string | null;
  modelChange?: {
    status: string;
    productName?: string | null;
    priceDiffCents?: number | null;
    note?: string | null;
  } | null;
  statusHistory?: OrderStatusEntry[];
}

interface MyAddon {
  id: string;
  addonCode: string;
  addonName: string;
  billingCycle: string;
  amountCents: number;
  status: "pendente" | "active" | "paused" | "cancelled" | string;
  startedAt?: string | null;
  pausedAt?: string | null;
  cancelledAt?: string | null;
  createdAt?: string;
  statusLabel?: string;
  subscriptionCheckoutUrl?: string | null;
  creditCents?: number;
  refundStatus?: string | null;
  effect?: {
    label: string;
    applied: boolean;
    appliedOnSite: boolean;
    requestStatus?: string | null;
    serviceRequest?: {
      status: string; dueAt?: string | null; deliveryNote?: string | null;
      deliveryUrl?: string | null; deliveredAt?: string | null;
    } | null;
  } | null;
}

interface AvailableAddon {
  code: string;
  name: string;
  description: string;
  amountCents: number;
  billingCycle: string;
  iconName?: string;
  sortOrder?: number;
}

interface MySiteSummary {
  segmentSlug?: string;
  templateSlug?: string;
  template?: { name?: string; slug?: string } | null;
  businessName?: string;
  status: "demo" | "ativo" | "sem_site" | string;
  demoUrl?: string;
  expiresAt?: string | null;
}

interface StoreProduct {
  id?: string;
  slug: string;
  name: string;
  category?: string;
  description?: string;
  salePriceCents: number;
  photoUrl?: string;
  deliveryDays?: number;
  badge?: string;
  recurring?: boolean;
  active?: boolean;
  isPremiumModel?: boolean;
}

const ENGAGEMENT_STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "Aguardando pagamento",
  awaiting_onboarding: "Preparando seu serviço",
  demo_active: "Demonstração ativa",
  demo_expired: "Demonstração expirada",
  active: "Ativo",
  in_progress: "Em andamento",
  completed: "Concluído",
  suspended: "Suspenso",
  cancelled: "Cancelado",
};

const STORE_STATUS_LABELS: Record<string, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Pedido recebido",
  repassado: "Pedido recebido",
  producao: "Em produção",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatMoney(cents?: number | null) {
  return money.format(Number(cents || 0) / 100);
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Etapa visual do pedido: 0 aguardando pagamento, 1 pedido, 2 produção, 3 entregue. */
function storeOrderStage(status: string) {
  switch (status) {
    case "recebido":
    case "repassado":
      return 1;
    case "producao":
    case "enviado":
      return 2;
    case "entregue":
      return 3;
    default:
      return 0;
  }
}

function daysUntil(value: string) {
  const diff = new Date(value).getTime() - Date.now();
  return Math.ceil(diff / 86_400_000);
}

function estimatedDelivery(order: StoreOrder) {
  if (!order.deliveryDays) return "";
  const base = new Date(order.createdAt);
  if (Number.isNaN(base.getTime())) return "";
  const estimate = new Date(base.getTime() + order.deliveryDays * 86_400_000);
  return estimate.toLocaleDateString("pt-BR", { day: "2-digit", month: "long" });
}

function orderTotalCents(order: StoreOrder) {
  if (order.totalCents != null && Number(order.totalCents) > 0) return Number(order.totalCents);
  const breakdownTotal = (order.breakdown || []).reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
  if (breakdownTotal > 0) return breakdownTotal;
  return order.salePriceCents * Math.max(1, order.quantity || 1);
}

function formatArea(areaM2?: number | null) {
  if (areaM2 === null || areaM2 === undefined) return "";
  const value = Number(areaM2);
  if (!Number.isFinite(value) || value <= 0) return "";
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
}

const ART_MODE_LABELS: Record<string, string> = {
  upload: "arquivo que você enviou",
  uploaded: "arquivo que você enviou",
  cliente: "arquivo que você enviou",
  "logo-do-site": "logo do seu site Nextia",
  "site-logo": "logo do seu site Nextia",
  "criar-com-minha-logo": "arte criada pela nossa equipe",
  "create-with-logo": "arte criada pela nossa equipe",
  template: "modelo da Nextia",
  modelo: "modelo da Nextia",
  criar: "arte criada pela Nextia",
  criacao: "arte criada pela Nextia",
};

function artDescription(order: StoreOrder) {
  const mode = String(order.artMode || "").toLowerCase();
  if (order.artFilename) return `Arte enviada: ${order.artFilename}`;
  if (mode && ART_MODE_LABELS[mode]) return `Arte: ${ART_MODE_LABELS[mode]}`;
  if (mode) return `Arte: ${order.artMode}`;
  return "";
}

const ADDON_STATUS: Record<string, { label: string; className: string }> = {
  active: { label: "Ativo", className: "bg-green-100 text-green-800" },
  ativo: { label: "Ativo", className: "bg-green-100 text-green-800" },
  paused: { label: "Pausado", className: "bg-amber-100 text-amber-800" },
  pausado: { label: "Pausado", className: "bg-amber-100 text-amber-800" },
  cancelled: { label: "Cancelado", className: "bg-red-100 text-red-700" },
  canceled: { label: "Cancelado", className: "bg-red-100 text-red-700" },
  cancelado: { label: "Cancelado", className: "bg-red-100 text-red-700" },
  pendente: { label: "Pendente", className: "bg-blue-100 text-blue-800" },
  aguardando_autorizacao: { label: "Aguardando autorização", className: "bg-amber-100 text-amber-900" },
  suspenso: { label: "Suspenso por mensalidade", className: "bg-red-100 text-red-800" },
  pending: { label: "Pendente", className: "bg-blue-100 text-blue-800" },
};

function addonStatusInfo(status: string) {
  return ADDON_STATUS[String(status || "").toLowerCase()] || { label: status || "—", className: "bg-slate-100 text-slate-700" };
}

function isMonthlyCycle(cycle: string) {
  return ["monthly", "mensal"].includes(String(cycle || "").toLowerCase());
}

function cycleSuffix(cycle: string) {
  return isMonthlyCycle(cycle) ? "/mês" : " (único)";
}

export default function MyServicesPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [contracts, setContracts] = useState<PlanContract[]>([]);
  const [commerceOrders, setCommerceOrders] = useState<CommerceOrder[]>([]);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [storeOrders, setStoreOrders] = useState<StoreOrder[]>([]);
  const [storeProducts, setStoreProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [partialError, setPartialError] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderActionMsg, setOrderActionMsg] = useState<Record<string, string>>({});
  const [orderActingId, setOrderActingId] = useState<string | null>(null);
  const [ratingDraft, setRatingDraft] = useState<Record<string, { stars: number; comment: string }>>({});
  const [changeModelDraft, setChangeModelDraft] = useState<Record<string, string>>({});

  const [mySite, setMySite] = useState<MySiteSummary | null>(null);
  const [myAddons, setMyAddons] = useState<MyAddon[]>([]);
  const [addonsLoading, setAddonsLoading] = useState(true);
  const [addonsError, setAddonsError] = useState("");
  const [addonsSuccess, setAddonsSuccess] = useState("");
  const [addonAction, setAddonAction] = useState<{ addonId: string; action: "pause" | "resume" | "cancel" } | null>(null);
  const [addonActingId, setAddonActingId] = useState<string | null>(null);
  const [addAddonOpen, setAddAddonOpen] = useState(false);
  const [availableAddons, setAvailableAddons] = useState<AvailableAddon[]>([]);
  const [availableLoading, setAvailableLoading] = useState(false);
  const [availableError, setAvailableError] = useState("");
  const [activatingCode, setActivatingCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setPartialError(false);
    let failures = 0;
    const guard = async <T,>(promise: Promise<T>, fallback: T): Promise<T> => {
      try {
        return await promise;
      } catch {
        failures += 1;
        return fallback;
      }
    };
    const [engagementData, contractData, orderData, demoData, myOrdersData, productsData] = await Promise.all([
      guard(requestJson<{ engagements: Engagement[] }>("/api/app/engagements"), { engagements: [] }),
      guard(requestJson<{ contracts: PlanContract[] }>("/api/commerce/plan-contracts"), { contracts: [] }),
      guard(requestJson<{ orders: CommerceOrder[] }>("/api/commerce/orders"), { orders: [] }),
      guard(requestJson<{ demo: Demo | null }>("/api/acquisition/my-demo"), { demo: null }),
      guard(requestJson<{ orders: StoreOrder[] }>("/api/store/my-orders"), { orders: [] }),
      guard(requestJson<{ products: StoreProduct[] } | StoreProduct[]>("/api/store/products"), { products: [] }),
    ]);
    setEngagements(engagementData.engagements || []);
    setContracts(contractData.contracts || []);
    setCommerceOrders(orderData.orders || []);
    setDemo(demoData.demo || null);
    setStoreOrders(myOrdersData.orders || []);
    setStoreProducts(Array.isArray(productsData) ? productsData : productsData.products || []);
    setPartialError(failures > 0);
    setLoading(false);
  }, []);

  const runStoreOrderAction = useCallback(
    async (order: StoreOrder, action: "cancel" | "rate" | "change-model", payload: Record<string, unknown> = {}) => {
      setOrderActingId(order.id);
      try {
        const data = await requestJson<{ order: StoreOrder; message?: string }>(
          `/api/store/my-orders/${order.id}/${action}`,
          { method: "POST", body: JSON.stringify(payload) },
        );
        setStoreOrders((prev) => prev.map((item) => (item.id === order.id ? { ...item, ...data.order } : item)));
        setOrderActionMsg((prev) => ({
          ...prev,
          [order.id]:
            data.message ||
            (action === "cancel"
              ? "Pedido cancelado."
              : action === "rate"
                ? "Avaliação registrada. Obrigado!"
                : "Troca de modelo solicitada."),
        }));
      } catch (e) {
        setOrderActionMsg((prev) => ({
          ...prev,
          [order.id]: e instanceof Error ? e.message : "Não foi possível concluir agora. Tente de novo.",
        }));
      } finally {
        setOrderActingId(null);
      }
    },
    [],
  );

  const loadAddons = useCallback(async () => {
    setAddonsLoading(true);
    setAddonsError("");
    try {
      const data = await requestJson<{ addons: MyAddon[] }>("/api/store/my-addons");
      setMyAddons(data.addons || []);
    } catch (e) {
      setAddonsError(e instanceof Error ? e.message : "Não foi possível carregar os add-ons do seu site.");
    } finally {
      setAddonsLoading(false);
    }
  }, []);

  const loadMySite = useCallback(async () => {
    try {
      const data = await requestJson<{ site: MySiteSummary }>("/api/store/my-site");
      setMySite(data.site || null);
    } catch {
      setMySite(null);
    }
  }, []);

  useEffect(() => {
    void loadAddons();
    void loadMySite();
  }, [loadAddons, loadMySite]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasPendingCheckout = commerceOrders.some(
    (order) => ["payment_pending", "pending"].includes(order.status) && order.checkout_url,
  );

  const visibleEngagements = useMemo(
    () =>
      engagements.filter((engagement) => {
        if (engagement.status === "cancelled") return false;
        // A demonstração tem card próprio; não duplica o engagement dela aqui.
        if (demo?.engagement_id && engagement.id === demo.engagement_id) return false;
        if (engagement.status === "demo_active" || engagement.status === "demo_expired") return false;
        return true;
      }),
    [engagements, demo],
  );

  const visibleContracts = useMemo(() => {
    const represented = new Set(engagements.map((e) => e.source_contract_id).filter(Boolean));
    return contracts.filter((contract) => {
      if (contract.status === "cancelled") return false;
      if (represented.has(contract.id)) return false;
      return true;
    });
  }, [contracts, engagements]);

  const suggestions = useMemo(() => {
    const bought = new Set(
      storeOrders.filter((order) => order.status !== "cancelado").map((order) => order.productSlug),
    );
    return storeProducts
      .filter((product) => product.active !== false && product.slug && !bought.has(product.slug))
      .slice(0, 3);
  }, [storeProducts, storeOrders]);

  const runAddonAction = async (addon: MyAddon, action: "pause" | "resume" | "cancel") => {
    setAddonActingId(addon.id);
    setAddonsError("");
    setAddonsSuccess("");
    try {
      const data = await requestJson<{ addon?: MyAddon; contractMonthlyCents?: number }>(
        `/api/store/my-addons/${addon.id}/${action}`,
        { method: "POST" },
      );
      const actionLabel =
        action === "pause" ? "pausado" : action === "resume" ? "retomado" : "cancelado";
      let message = `Add-on "${addon.addonName}" ${actionLabel}.`;
      if (action === "cancel") message += " Ele sai da sua próxima mensalidade.";
      if (data.contractMonthlyCents != null) {
        message += ` Seu novo valor mensal do contrato é ${formatMoney(data.contractMonthlyCents)}.`;
      }
      setAddonsSuccess(message);
      setAddonAction(null);
      await loadAddons();
    } catch (e) {
      setAddonsError(e instanceof Error ? e.message : "Não foi possível concluir a ação. Tente de novo.");
    } finally {
      setAddonActingId(null);
    }
  };

  const openAddAddon = async () => {
    setAddAddonOpen(true);
    setAvailableLoading(true);
    setAvailableError("");
    try {
      const data = await requestJson<{ addons: AvailableAddon[] }>("/api/store/addons");
      setAvailableAddons([...(data.addons || [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
    } catch (e) {
      setAvailableError(e instanceof Error ? e.message : "Não foi possível carregar os add-ons disponíveis.");
    } finally {
      setAvailableLoading(false);
    }
  };

  const activateAddon = async (addon: AvailableAddon) => {
    setActivatingCode(addon.code);
    setAvailableError("");
    setAddonsError("");
    setAddonsSuccess("");
    try {
      const data = await requestJson<{
        activated?: boolean;
        addon?: MyAddon;
        checkoutUrl?: string;
        orderId?: string;
      }>("/api/store/addons/activate", {
        method: "POST",
        body: JSON.stringify({ addonCode: addon.code }),
      });
      if (data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      if (data.activated || data.addon) {
        setAddonsSuccess(`Add-on "${addon.name}" ativado no seu site.`);
        setAddAddonOpen(false);
        await loadAddons();
        return;
      }
      setAvailableError("Não foi possível ativar este add-on agora. Tente de novo em instantes.");
    } catch (e) {
      setAvailableError(e instanceof Error ? e.message : "Não foi possível ativar este add-on.");
    } finally {
      setActivatingCode(null);
    }
  };

  const myAddonByCode = useMemo(() => {
    const map = new Map<string, MyAddon>();
    for (const addon of myAddons) map.set(addon.addonCode, addon);
    return map;
  }, [myAddons]);

  const addonsMonthlyCents = useMemo(
    () =>
      myAddons
        .filter((addon) => String(addon.status).toLowerCase() === "active" && isMonthlyCycle(addon.billingCycle))
        .reduce((sum, addon) => sum + Number(addon.amountCents || 0), 0),
    [myAddons],
  );

  const niaMessages = useMemo(() => {
    const messages: string[] = [];
    const awaitingPayment = storeOrders.find((order) => order.status === "aguardando_pagamento");
    const inProduction = storeOrders.find((order) => order.status === "producao");
    const shipped = storeOrders.find((order) => order.status === "enviado");
    const delivered = storeOrders.find((order) => order.status === "entregue");
    if (demo?.active) {
      const days = daysUntil(demo.expires_at);
      if (days <= 2) {
        messages.push(
          days <= 0
            ? "Sua demonstração vence hoje. Contrate agora para manter seu site no ar sem interrupção."
            : `Sua demonstração vence em ${days} ${days === 1 ? "dia" : "dias"}. Contrate para manter seu site no ar.`,
        );
      }
    }
    if (awaitingPayment) {
      messages.push(`O pedido ${awaitingPayment.publicCode} (${awaitingPayment.productName}) está aguardando pagamento para entrar em produção.`);
    }
    if (inProduction) {
      messages.push(`Seu pedido ${inProduction.publicCode} está em produção. Avisamos aqui quando ele for enviado.`);
    }
    if (shipped) {
      messages.push(
        shipped.trackingCode
          ? `Seu pedido ${shipped.publicCode} foi enviado. Rastreio: ${shipped.trackingCode}.`
          : `Seu pedido ${shipped.publicCode} foi enviado e está a caminho.`,
      );
    }
    if (!messages.length && delivered) {
      messages.push(`Pedido ${delivered.publicCode} entregue. Que tal completar seu salão com as sugestões abaixo?`);
    }
    if (!messages.length) {
      messages.push(
        visibleEngagements.length || demo?.active
          ? "Está tudo em dia por aqui. Se precisar de qualquer coisa, é só chamar."
          : "Você ainda não tem serviços ativos. Comece por uma demonstração gratuita ou pela loja.",
      );
    }
    return messages.slice(0, 3);
  }, [demo, storeOrders, visibleEngagements]);

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-base text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando seus serviços…
      </div>
    );
  }

  const demoDays = demo?.active ? daysUntil(demo.expires_at) : 0;

  return (
    <div className="space-y-6 text-slate-900">
      <header>
        <h2 className="text-2xl font-black">Meus Serviços</h2>
        <p className="mt-1 text-base text-slate-600">
          Seus serviços ativos, sua demonstração e os pedidos da loja em um só lugar.
        </p>
      </header>

      {partialError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <p className="text-base font-bold">Algumas informações não carregaram agora. O restante está atualizado.</p>
          <button
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-bold text-amber-900 shadow-sm"
          >
            <RefreshCw className="h-4 w-4" /> Tentar de novo
          </button>
        </div>
      )}

      {/* Balão da Nia */}
      <section className="rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-50 to-pink-50 p-5 sm:p-6" aria-label="Avisos da Nia">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7c3aed] to-[#db2777] text-white">
            <Bot className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-black">Nia, sua assistente</p>
            <ul className="mt-1 space-y-1">
              {niaMessages.map((message) => (
                <li key={message} className="text-base leading-7 text-slate-700">
                  {message}
                </li>
              ))}
            </ul>
            <Link
              to="/painel/suporte"
              className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 font-bold text-violet-700 shadow-sm hover:bg-violet-100"
            >
              <HelpCircle className="h-5 w-5" /> Ajuda e suporte
            </Link>
          </div>
        </div>
      </section>

      {/* Meu site */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6" aria-label="Meu site">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-lg font-black">
              <Globe2 className="h-5 w-5 text-[#1677FF]" /> Meu site
            </p>
            {mySite?.status === "sem_site" || !mySite ? (
              <p className="mt-1 text-base text-slate-600">
                Você ainda não tem um site. Crie uma demonstração grátis e veja como fica com a sua cara.
              </p>
            ) : (
              <p className="mt-1 text-base text-slate-600">
                {mySite.businessName ? `${mySite.businessName} · ` : ""}
                Modelo {mySite.template?.name || mySite.templateSlug || "atual"}
                {mySite.status === "demo" && mySite.expiresAt
                  ? ` · demonstração até ${formatDate(mySite.expiresAt)}`
                  : ""}
              </p>
            )}
          </div>
          <span
            className={`rounded-full px-3 py-1 text-sm font-bold ${
              mySite?.status === "ativo"
                ? "bg-green-100 text-green-800"
                : mySite?.status === "demo"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-600"
            }`}
          >
            {mySite?.status === "ativo" ? "Ativo" : mySite?.status === "demo" ? "Demonstração" : "Sem site"}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {mySite && mySite.status !== "sem_site" ? (
            <>
              <Link
                to="/painel/meu-site"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
              >
                <Pencil className="h-5 w-5" /> Editar meu site
              </Link>
              <Link
                to="/painel/meu-site#relatorios"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50"
              >
                <BarChart3 className="h-5 w-5" /> Ver relatórios
              </Link>
              {mySite.demoUrl && (
                <a
                  href={mySite.demoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50"
                >
                  Abrir meu site <ArrowRight className="h-5 w-5" />
                </a>
              )}
            </>
          ) : (
            <>
              <Link
                to="/loja/testar"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
              >
                <Sparkles className="h-5 w-5" /> Criar site grátis
              </Link>
              <Link
                to="/loja"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50"
              >
                <ShoppingBag className="h-5 w-5" /> Ver a loja
              </Link>
            </>
          )}
        </div>
      </section>

      {/* Demonstração */}
      {demo && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-lg font-black">
                <Sparkles className="h-5 w-5 text-violet-600" /> Minha demonstração
              </p>
              <p className="mt-1 text-base text-slate-600">
                {demo.business_name ? `${demo.business_name} · ` : ""}
                {demo.active
                  ? demoDays <= 0
                    ? "Vence hoje"
                    : `${demoDays} ${demoDays === 1 ? "dia restante" : "dias restantes"} (até ${formatDate(demo.expires_at)})`
                  : "Demonstração expirada"}
              </p>
              {(demo.monthly_amount_cents || demo.activation_amount_cents) && (
                <p className="mt-1 text-base font-bold text-slate-800">
                  Para contratar: {formatMoney(demo.activation_amount_cents)} de ativação
                  {demo.monthly_amount_cents ? ` + ${formatMoney(demo.monthly_amount_cents)}/mês` : ""}
                  {demo.plan_name_snapshot ? ` · Plano ${demo.plan_name_snapshot}` : ""}
                </p>
              )}
            </div>
            <span
              className={`rounded-full px-3 py-1 text-sm font-bold ${
                demo.active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"
              }`}
            >
              {demo.active ? "Ativa" : "Expirada"}
            </span>
          </div>
          {demo.active && (
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#7c3aed] to-[#db2777]"
                style={{ width: `${Math.max(4, Math.min(100, (demoDays / 7) * 100))}%` }}
              />
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              to="/painel/demonstracao"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
            >
              {demo.active ? "Ver minha demonstração" : "Reativar demonstração"} <ArrowRight className="h-5 w-5" />
            </Link>
            {demo.checkoutUrl && (
              <a
                href={demo.checkoutUrl}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50"
              >
                <CreditCard className="h-5 w-5" /> Contratar meu site
              </a>
            )}
          </div>
        </section>
      )}

      {/* Serviços ativos */}
      <section aria-label="Serviços ativos">
        <h3 className="text-xl font-black">Serviços ativos</h3>
        {!visibleEngagements.length && !visibleContracts.length ? (
          <div className="mt-4 flex flex-col items-center rounded-3xl border border-slate-200 bg-white p-8 text-center">
            <Globe2 className="h-12 w-12 text-slate-300" />
            <p className="mt-3 text-lg font-bold">Você ainda não tem serviços ativos.</p>
            <p className="mt-1 max-w-md text-base text-slate-500">
              Comece com uma demonstração gratuita do seu site ou monte seu salão com produtos da loja.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                to="/loja"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
              >
                <ShoppingBag className="h-5 w-5" /> Conhecer a loja
              </Link>
              <Link
                to="/loja/testar"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50"
              >
                Criar demonstração grátis
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {visibleEngagements.map((engagement) => {
              const isSite =
                engagement.service_slug === "sites-prontos" || engagement.service_category === "digital";
              const href = isSite ? "/painel/meu-site" : `/painel/servicos/${engagement.public_code || engagement.id}`;
              return (
                <article key={engagement.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-black">{engagement.service_name_snapshot}</p>
                      <p className="mt-1 text-base text-slate-600">
                        {engagement.plan_name_snapshot ? `Plano ${engagement.plan_name_snapshot}` : "Serviço Nextia"}
                        {engagement.template_name_snapshot ? ` · ${engagement.template_name_snapshot}` : ""}
                      </p>
                      {engagement.fqdn && <p className="text-base text-slate-600">Domínio: {engagement.fqdn}</p>}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${
                        engagement.status === "active"
                          ? "bg-green-100 text-green-800"
                          : engagement.status === "awaiting_payment"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-blue-100 text-blue-800"
                      }`}
                    >
                      {ENGAGEMENT_STATUS_LABELS[engagement.status] || engagement.status}
                    </span>
                  </div>
                  {(engagement.monthly_amount_cents || engagement.activation_amount_cents) && (
                    <p className="mt-3 text-base font-bold text-slate-800">
                      {engagement.activation_amount_cents
                        ? `Ativação ${formatMoney(engagement.activation_amount_cents)}`
                        : ""}
                      {engagement.monthly_amount_cents
                        ? `${engagement.activation_amount_cents ? " · " : ""}${formatMoney(engagement.monthly_amount_cents)}/mês`
                        : ""}
                    </p>
                  )}
                  <Link
                    to={href}
                    className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-900 px-5 font-bold text-white hover:bg-slate-700"
                  >
                    {isSite ? "Gerenciar meu site" : "Abrir serviço"} <ArrowRight className="h-5 w-5" />
                  </Link>
                </article>
              );
            })}
            {visibleContracts.map((contract) => {
              const actionUrl =
                contract.status === "activation_pending"
                  ? contract.activation_checkout_url
                  : contract.status === "subscription_pending"
                    ? contract.subscription_checkout_url
                    : null;
              return (
                <article key={contract.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-black">Plano {contract.plan_name}</p>
                      <p className="mt-1 text-base text-slate-600">
                        Ativação {formatMoney(contract.activation_amount_cents)} ·{" "}
                        {contract.billing_cycle === "annual"
                          ? `${formatMoney(contract.monthly_amount_cents)}/ano`
                          : `${formatMoney(contract.monthly_amount_cents)}/mês`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${
                        contract.status === "active" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {contract.status === "activation_pending"
                        ? "Aguardando ativação"
                        : contract.status === "subscription_pending"
                          ? "Autorizar mensalidade"
                          : contract.status === "active"
                            ? "Ativo"
                            : contract.status}
                    </span>
                  </div>
                  {actionUrl ? (
                    <a
                      href={actionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
                    >
                      <CreditCard className="h-5 w-5" />
                      {contract.status === "activation_pending" ? "Pagar taxa de ativação" : "Autorizar mensalidade"}
                    </a>
                  ) : (
                    <Link
                      to="/painel/meu-site"
                      className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-900 px-5 font-bold text-white hover:bg-slate-700"
                    >
                      Gerenciar meu site <ArrowRight className="h-5 w-5" />
                    </Link>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Serviços próprios contratados (posts, vídeos, planilha...) */}
      <OwnServicesPanel />

      {/* Pedidos da loja */}
      <section aria-label="Pedidos da loja">
        <h3 className="text-xl font-black">Pedidos da loja</h3>
        {!storeOrders.length ? (
          <div className="mt-4 flex flex-col items-center rounded-3xl border border-slate-200 bg-white p-8 text-center">
            <Package className="h-12 w-12 text-slate-300" />
            <p className="mt-3 text-lg font-bold">Nenhum pedido da loja ainda.</p>
            <p className="mt-1 max-w-md text-base text-slate-500">
              Quando você comprar na loja, acompanha a produção e a entrega por aqui.
            </p>
            <Link
              to="/loja"
              className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
            >
              <ShoppingBag className="h-5 w-5" /> Ver produtos da loja
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {storeOrders.map((order) => {
              const stage = storeOrderStage(order.status);
              const cancelled = order.status === "cancelado";
              const awaitingPayment = order.status === "aguardando_pagamento";
              const estimate = estimatedDelivery(order);
              const steps = ["Pedido", "Produção", "Entrega"];
              return (
                <article key={order.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start gap-4">
                    {order.photoUrl ? (
                      <img src={storePhoto(order.photoUrl)} alt="" className="h-16 w-16 shrink-0 rounded-2xl border object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border bg-slate-50 text-slate-300">
                        <ImageOff className="h-7 w-7" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-black">
                        {order.productName}
                        {order.quantity > 1 ? ` × ${order.quantity}` : ""}
                      </p>
                      <p className="text-base text-slate-600">
                        Pedido {order.publicCode} · {formatDate(order.createdAt)} · {formatMoney(orderTotalCents(order))}
                      </p>
                      {(order.summary?.length || formatArea(order.areaM2)) && (
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {(order.summary || []).slice(0, 3).map((item, index) => (
                            <span
                              key={`${item.label}-${index}`}
                              className="rounded-full bg-violet-100 px-2 py-0.5 text-sm font-bold text-violet-800"
                            >
                              {item.groupLabel ? `${item.groupLabel}: ` : ""}
                              {item.label}
                            </span>
                          ))}
                          {(order.summary?.length || 0) > 3 && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-sm font-bold text-slate-600">
                              +{(order.summary?.length || 0) - 3} itens
                            </span>
                          )}
                          {formatArea(order.areaM2) && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-sm font-bold text-blue-800">
                              {formatArea(order.areaM2)}
                            </span>
                          )}
                        </p>
                      )}
                      <p
                        className={`mt-1 inline-flex rounded-full px-3 py-1 text-sm font-bold ${
                          cancelled
                            ? "bg-red-100 text-red-700"
                            : awaitingPayment
                              ? "bg-amber-100 text-amber-800"
                              : order.status === "entregue"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {STORE_STATUS_LABELS[order.status] || order.status}
                      </p>
                    </div>
                  </div>

                  {cancelled ? (
                    <p className="mt-4 rounded-2xl bg-red-50 p-4 text-base font-bold text-red-700">
                      {order.paymentStatus === "estornado" || order.refundStatus === "estornado"
                        ? "Pedido cancelado e valor estornado para a forma de pagamento original."
                        : order.paymentStatus === "pendente_manual" || order.refundStatus === "pendente_manual"
                          ? "Pedido cancelado. O estorno está sendo processado pela equipe Nextia."
                          : "Este pedido foi cancelado. Se precisar, fale com o suporte."}
                    </p>
                  ) : awaitingPayment ? (
                    <div className="mt-4 rounded-2xl bg-amber-50 p-4">
                      <p className="text-base font-bold text-amber-900">
                        Aguardando pagamento — o pedido entra em produção assim que o pagamento for confirmado.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {order.checkoutUrl ? (
                          <a
                            href={order.checkoutUrl}
                            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
                          >
                            <CreditCard className="h-5 w-5" /> Concluir pagamento
                          </a>
                        ) : (
                          <Link
                            to="/painel/pedidos"
                            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
                          >
                            <CreditCard className="h-5 w-5" />
                            {hasPendingCheckout ? "Concluir pagamento" : "Ver meus pedidos e faturas"}
                          </Link>
                        )}
                        <button
                          type="button"
                          disabled={orderActingId === order.id}
                          onClick={() => void runStoreOrderAction(order, "cancel")}
                          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-red-200 bg-white px-5 font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"
                        >
                          <XCircle className="h-5 w-5" /> Cancelar pedido
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="mt-5" aria-label={`Progresso: ${STORE_STATUS_LABELS[order.status] || order.status}`}>
                        <div className="flex items-center gap-2">
                          {steps.map((label, index) => {
                            const done = stage > index;
                            const current = stage === index + 1;
                            return (
                              <div key={label} className="flex flex-1 items-center gap-2 last:flex-none">
                                <span
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${
                                    done || current
                                      ? "bg-[#1677FF] text-white"
                                      : "bg-slate-100 text-slate-400"
                                  }`}
                                >
                                  {done ? <CheckCircle2 className="h-5 w-5" /> : index + 1}
                                </span>
                                <span className={`hidden text-base font-bold sm:block ${done || current ? "text-slate-900" : "text-slate-400"}`}>
                                  {label}
                                </span>
                                {index < steps.length - 1 && (
                                  <span className={`h-1.5 flex-1 rounded-full ${stage > index + 1 ? "bg-[#1677FF]" : "bg-slate-100"}`} />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-base text-slate-600 sm:hidden">
                          Etapa: {steps[Math.max(0, Math.min(2, stage - 1))]} — {STORE_STATUS_LABELS[order.status] || order.status}
                        </p>
                      </div>
                      <div className="mt-3 space-y-1 text-base text-slate-600">
                        {order.status === "enviado" && (
                          <p className="flex items-center gap-2 font-bold text-slate-800">
                            <Truck className="h-5 w-5 text-[#1677FF]" /> A caminho
                            {order.trackingCode ? ` · Rastreio: ${order.trackingCode}` : ""}
                          </p>
                        )}
                        {order.status !== "enviado" && order.trackingCode && (
                          <p className="font-bold text-slate-800">Rastreio: {order.trackingCode}</p>
                        )}
                        {order.status !== "entregue" && order.deliveryDays > 0 && (
                          <p className="flex items-center gap-2">
                            <CalendarClock className="h-5 w-5 text-slate-400" />
                            Prazo estimado: {order.deliveryDays} dias{estimate ? ` (por volta de ${estimate})` : ""}
                          </p>
                        )}
                        {order.status === "entregue" && (
                          <p className="flex items-center gap-2 font-bold text-emerald-700">
                            <CheckCircle2 className="h-5 w-5" /> Entregue. Obrigado pela compra!
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {/* Detalhes do pedido configurado */}
                  {((order.summary && order.summary.length > 0) ||
                    (order.breakdown && order.breakdown.length > 0) ||
                    artDescription(order) ||
                    formatArea(order.areaM2)) && (
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <button
                        onClick={() => setExpandedOrderId(expandedOrderId === order.id ? null : order.id)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 font-bold hover:bg-slate-50"
                        aria-expanded={expandedOrderId === order.id}
                      >
                        Detalhes do pedido
                        {expandedOrderId === order.id ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                      {expandedOrderId === order.id && (
                        <div className="mt-3 grid gap-4 rounded-2xl bg-slate-50 p-4 md:grid-cols-2">
                          <div>
                            <p className="flex items-center gap-2 font-black">
                              <Layers className="h-4 w-4 text-[#1677FF]" /> O que você escolheu
                            </p>
                            {order.summary?.length ? (
                              <ul className="mt-2 space-y-1.5">
                                {order.summary.map((item, index) => (
                                  <li
                                    key={`${item.groupLabel}-${item.label}-${index}`}
                                    className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-2 text-base"
                                  >
                                    <span className="font-bold text-slate-500">{item.groupLabel || "Item"}</span>
                                    <span className="font-bold text-slate-800">{item.label}</span>
                                  </li>
                                ))}
                                {formatArea(order.areaM2) && (
                                  <li className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-2 text-base">
                                    <span className="font-bold text-slate-500">Área</span>
                                    <span className="font-bold text-slate-800">{formatArea(order.areaM2)}</span>
                                  </li>
                                )}
                              </ul>
                            ) : (
                              <p className="mt-2 text-base text-slate-600">
                                {formatArea(order.areaM2)
                                  ? `Área: ${formatArea(order.areaM2)}`
                                  : "Produto sem opções configuradas."}
                              </p>
                            )}
                            {artDescription(order) && (
                              <p className="mt-3 flex items-start gap-2 rounded-lg bg-white px-3 py-2 text-base font-bold text-slate-800">
                                <FileImage className="mt-0.5 h-5 w-5 shrink-0 text-[#1677FF]" />
                                <span className="break-all">{artDescription(order)}</span>
                              </p>
                            )}
                            {order.licenseStatus && (
                              <p className="mt-3 rounded-lg bg-violet-50 px-3 py-2 text-base font-bold text-violet-900">
                                {order.purchaseMode === "so-modelo"
                                  ? order.licenseStatus === "entregue"
                                    ? "Licença entregue na sua conta TemplateMonster — baixe o modelo da sua conta e instale onde quiser."
                                    : order.licenseStatus === "comprada"
                                      ? "Licença do modelo comprada na sua conta TemplateMonster — preparando a entrega do acesso e do comprovante."
                                      : order.licenseStatus === "conta_criada"
                                        ? "Sua conta TemplateMonster foi criada: ative pelo link enviado ao seu e-mail e defina a sua senha para comprarmos a licença."
                                        : order.paymentStatus === "pago"
                                          ? "Pagamento confirmado: vamos criar a sua conta TemplateMonster e comprar a licença deste modelo em seu nome."
                                          : "Assim que o pagamento for confirmado, criamos a sua conta TemplateMonster e compramos a licença deste modelo em seu nome."
                                  : order.licenseStatus === "entregue"
                                    ? "Seu site com este modelo foi entregue e publicado."
                                    : order.licenseStatus === "comprada"
                                      ? "Licença do modelo comprada na sua conta TemplateMonster — estamos montando seu site."
                                      : order.licenseStatus === "conta_criada"
                                        ? "Sua conta TemplateMonster foi criada: ative pelo link enviado ao seu e-mail e defina a sua senha para comprarmos a licença e montarmos seu site."
                                        : order.paymentStatus === "pago"
                                          ? "Pagamento confirmado: vamos criar a sua conta TemplateMonster, comprar a licença em seu nome e montar seu site."
                                          : "Assim que o pagamento for confirmado, criamos a sua conta TemplateMonster, compramos a licença em seu nome e montamos seu site."}
                              </p>
                            )}
                          </div>
                          <div>
                            <p className="flex items-center gap-2 font-black">
                              <Receipt className="h-4 w-4 text-[#1677FF]" /> Como o preço foi montado
                            </p>
                            {order.breakdown?.length ? (
                              <dl className="mt-2 space-y-1.5 text-base">
                                {order.breakdown.map((item, index) => (
                                  <div key={`${item.label}-${index}`} className="flex justify-between gap-3">
                                    <dt className="text-slate-600">{item.label}</dt>
                                    <dd className="font-bold text-slate-800">{formatMoney(item.amountCents)}</dd>
                                  </div>
                                ))}
                                <div className="flex justify-between gap-3 border-t border-slate-200 pt-2">
                                  <dt className="font-black">Total</dt>
                                  <dd className="font-black">{formatMoney(orderTotalCents(order))}</dd>
                                </div>
                              </dl>
                            ) : (
                              <p className="mt-2 text-base text-slate-600">
                                Total do pedido: <strong>{formatMoney(orderTotalCents(order))}</strong>
                                {order.quantity > 1 ? ` (${order.quantity} unidades)` : ""}
                              </p>
                            )}
                            {order.statusHistory && order.statusHistory.length > 0 && (
                              <div className="mt-4">
                                <p className="font-black">Andamento</p>
                                <ol className="mt-2 space-y-1.5">
                                  {order.statusHistory.map((entry, index) => (
                                    <li key={`${entry.status}-${index}`} className="flex flex-wrap items-center gap-2 text-base">
                                      <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-sm font-bold text-blue-800">
                                        {STORE_STATUS_LABELS[entry.status] || entry.status}
                                      </span>
                                      <span className="text-slate-500">{formatDate(entry.at || entry.createdAt)}</span>
                                      {(entry.note || entry.notes) && (
                                        <span className="text-slate-600">{entry.note || entry.notes}</span>
                                      )}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {orderActionMsg[order.id] && (
                    <p className="mt-4 rounded-2xl bg-blue-50 p-4 text-base font-bold text-blue-900" role="status">
                      {orderActionMsg[order.id]}
                    </p>
                  )}

                  {order.modelChange && (
                    <p className="mt-4 rounded-2xl bg-violet-50 p-4 text-base font-bold text-violet-900">
                      {order.modelChange.status === "solicitada"
                        ? `Troca para ${order.modelChange.productName || "outro modelo"} aguardando aprovação da equipe.`
                        : order.modelChange.status === "aguardando_diferenca"
                          ? `Troca aprovada para ${order.modelChange.productName || "o novo modelo"}: pague a diferença de ${formatMoney(order.modelChange.priceDiffCents)} pelo link nas suas faturas para a licença avançar.`
                          : order.modelChange.status === "aprovada"
                            ? `Modelo trocado para ${order.modelChange.productName || "o novo modelo"}.`
                            : "A troca de modelo não foi aprovada; o modelo original segue valendo."}
                    </p>
                  )}

                  {order.isPremiumModel &&
                    !cancelled &&
                    order.licenseStatus !== "comprada" &&
                    order.licenseStatus !== "entregue" &&
                    order.modelChange?.status !== "solicitada" &&
                    order.modelChange?.status !== "aguardando_diferenca" && (
                      <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
                        <label className="min-w-56 flex-1">
                          <span className="text-base font-bold text-slate-700">
                            Trocar de modelo antes da compra da licença
                          </span>
                          <select
                            value={changeModelDraft[order.id] || ""}
                            onChange={(event) =>
                              setChangeModelDraft((prev) => ({ ...prev, [order.id]: event.target.value }))
                            }
                            className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold"
                          >
                            <option value="">Escolha outro modelo premium…</option>
                            {storeProducts
                              .filter((product) => product.isPremiumModel && product.slug !== order.productSlug)
                              .map((product) => (
                                <option key={product.slug} value={product.slug}>
                                  {product.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={!changeModelDraft[order.id] || orderActingId === order.id}
                          onClick={() =>
                            void runStoreOrderAction(order, "change-model", {
                              productSlug: changeModelDraft[order.id],
                            })
                          }
                          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-violet-700 px-5 font-bold text-white hover:bg-violet-800 disabled:opacity-50"
                        >
                          Solicitar troca
                        </button>
                      </div>
                    )}

                  {order.status === "entregue" && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      {order.rating ? (
                        <p className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-800">
                          <span className="inline-flex" aria-label={`Sua avaliação: ${order.rating} de 5`}>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`h-6 w-6 ${star <= (order.rating || 0) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                              />
                            ))}
                          </span>
                          Sua avaliação{order.ratingComment ? `: “${order.ratingComment}”` : ""}
                        </p>
                      ) : (
                        <div>
                          <p className="text-base font-black text-slate-900">Como foi sua compra?</p>
                          <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label="Avaliar de 1 a 5 estrelas">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                role="radio"
                                aria-checked={(ratingDraft[order.id]?.stars || 0) === star}
                                aria-label={`${star} estrela${star > 1 ? "s" : ""}`}
                                onClick={() =>
                                  setRatingDraft((prev) => ({
                                    ...prev,
                                    [order.id]: { stars: star, comment: prev[order.id]?.comment || "" },
                                  }))
                                }
                                className="rounded-lg p-1 hover:bg-amber-50"
                              >
                                <Star
                                  className={`h-9 w-9 ${star <= (ratingDraft[order.id]?.stars || 0) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                                />
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={ratingDraft[order.id]?.comment || ""}
                            onChange={(event) =>
                              setRatingDraft((prev) => ({
                                ...prev,
                                [order.id]: { stars: prev[order.id]?.stars || 0, comment: event.target.value },
                              }))
                            }
                            placeholder="Conte como foi (opcional)"
                            rows={2}
                            className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
                          />
                          <button
                            type="button"
                            disabled={!ratingDraft[order.id]?.stars || orderActingId === order.id}
                            onClick={() =>
                              void runStoreOrderAction(order, "rate", {
                                rating: ratingDraft[order.id]?.stars,
                                comment: ratingDraft[order.id]?.comment || "",
                              })
                            }
                            className="mt-2 inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-500 px-5 font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                          >
                            <Star className="h-5 w-5" /> Enviar avaliação
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Add-ons do meu site */}
      <section aria-label="Add-ons do meu site">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-black">Add-ons do meu site</h3>
            <p className="mt-1 text-base text-slate-600">
              Recursos extras do seu site. Você pode pausar, retomar ou cancelar quando quiser.
              {addonsMonthlyCents > 0 && (
                <> Hoje eles somam <strong>{formatMoney(addonsMonthlyCents)}/mês</strong> na sua mensalidade.</>
              )}
            </p>
          </div>
          <button
            onClick={() => (addAddonOpen ? setAddAddonOpen(false) : void openAddAddon())}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
            aria-expanded={addAddonOpen}
          >
            <Plus className="h-5 w-5" /> Adicionar add-on
          </button>
        </div>

        {addonsError && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-700">
            <p className="text-base font-bold">{addonsError}</p>
            <button
              onClick={() => void loadAddons()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-bold text-red-700 shadow-sm"
            >
              <RefreshCw className="h-4 w-4" /> Tentar de novo
            </button>
          </div>
        )}
        {addonsSuccess && (
          <p className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> {addonsSuccess}
          </p>
        )}

        {addonsLoading ? (
          <div className="mt-4 flex min-h-32 items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white text-base text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando seus add-ons…
          </div>
        ) : !myAddons.length ? (
          <div className="mt-4 flex flex-col items-center rounded-3xl border border-slate-200 bg-white p-8 text-center">
            <Sparkles className="h-12 w-12 text-slate-300" />
            <p className="mt-3 text-lg font-bold">Seu site ainda não tem add-ons.</p>
            <p className="mt-1 max-w-md text-base text-slate-500">
              Add-ons são recursos extras, como agenda avançada ou loja virtual. Ative só o que fizer sentido para você.
            </p>
            <button
              onClick={() => void openAddAddon()}
              className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
            >
              <Plus className="h-5 w-5" /> Ver add-ons disponíveis
            </button>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {myAddons.map((addon) => {
              const status = addonStatusInfo(addon.status);
              const normalized = String(addon.status || "").toLowerCase();
              const isActive = normalized === "active" || normalized === "ativo";
              const isPaused = normalized === "paused" || normalized === "pausado";
              const isPending = normalized === "pendente" || normalized === "pending";
              const isAwaiting = normalized === "aguardando_autorizacao";
              const isSuspended = normalized === "suspenso";
              const isCancelled = ["cancelled", "canceled", "cancelado"].includes(normalized);
              const pending = addonAction?.addonId === addon.id ? addonAction : null;
              return (
                <article key={addon.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-black">{addon.addonName}</p>
                      <p className="mt-1 text-base font-bold text-slate-800">
                        {formatMoney(addon.amountCents)}
                        <span className="font-bold text-slate-500">{cycleSuffix(addon.billingCycle)}</span>
                      </p>
                      <p className="mt-1 text-base text-slate-500">
                        {isActive && addon.startedAt && `Ativo desde ${formatDate(addon.startedAt)}`}
                        {isPaused && addon.pausedAt && `Pausado em ${formatDate(addon.pausedAt)}`}
                        {isCancelled && addon.cancelledAt && `Cancelado em ${formatDate(addon.cancelledAt)}`}
                        {isPending && "Aguardando confirmação do pagamento"}
                        {isAwaiting && "O valor já entrou na mensalidade a autorizar; o recurso liga após a autorização."}
                        {isSuspended && "Suspenso até a mensalidade ser regularizada."}
                        {Number(addon.creditCents || 0) > 0 && `Crédito disponível: ${formatMoney(Number(addon.creditCents))} — retomar não cobra de novo.`}
                      </p>
                      {addon.effect?.serviceRequest && (
                        <p className="mt-2 text-base font-bold text-slate-800">
                          Equipe Nextia: {addon.effect.serviceRequest.status.replace(/_/g, " ")}
                          {addon.effect.serviceRequest.dueAt && addon.effect.serviceRequest.status !== "entregue"
                            ? ` · prazo ${formatDate(addon.effect.serviceRequest.dueAt)}` : ""}
                          {addon.effect.serviceRequest.deliveryNote ? ` · ${addon.effect.serviceRequest.deliveryNote}` : ""}
                        </p>
                      )}
                      {addon.effect && !isPending && (
                        <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${addon.effect.applied ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {addon.effect.label}
                        </p>
                      )}
                    </div>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${status.className}`}>
                      {status.label}
                    </span>
                  </div>

                  {pending ? (
                    <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                      <p className="text-base font-bold text-amber-900">
                        {pending.action === "pause" &&
                          `Pausar "${addon.addonName}"? O recurso para de funcionar até você retomar.`}
                        {pending.action === "resume" && `Retomar "${addon.addonName}"? Ele volta a funcionar no seu site.`}
                        {pending.action === "cancel" &&
                          `Cancelar "${addon.addonName}"? Ele sai da sua próxima mensalidade e o recurso é desligado.`}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          onClick={() => void runAddonAction(addon, pending.action)}
                          disabled={addonActingId === addon.id}
                          className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-bold text-white disabled:opacity-60 ${
                            pending.action === "cancel" ? "bg-red-600" : "bg-[#1677FF]"
                          }`}
                        >
                          {addonActingId === addon.id && <Loader2 className="h-4 w-4 animate-spin" />}
                          Sim, confirmar
                        </button>
                        <button
                          onClick={() => setAddonAction(null)}
                          className="min-h-11 rounded-xl border bg-white px-4 font-bold"
                        >
                          Voltar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {isActive && (
                        <button
                          onClick={() => setAddonAction({ addonId: addon.id, action: "pause" })}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-100 px-4 font-bold text-amber-800 hover:bg-amber-200"
                        >
                          <Pause className="h-4 w-4" /> Pausar
                        </button>
                      )}
                      {(isPaused || isSuspended) && (
                        <button
                          onClick={() => setAddonAction({ addonId: addon.id, action: "resume" })}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-green-100 px-4 font-bold text-green-800 hover:bg-green-200"
                        >
                          <Play className="h-4 w-4" /> Retomar
                        </button>
                      )}
                      {!isCancelled && !isPending && (
                        <button
                          onClick={() => setAddonAction({ addonId: addon.id, action: "cancel" })}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-red-50 px-4 font-bold text-red-700 hover:bg-red-100"
                        >
                          <XCircle className="h-4 w-4" /> Cancelar
                        </button>
                      )}
                      {isAwaiting && addon.subscriptionCheckoutUrl && (
                        <a
                          href={addon.subscriptionCheckoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1677FF] px-4 font-bold text-white hover:bg-blue-600"
                        >
                          <CreditCard className="h-4 w-4" /> Autorizar mensalidade
                        </a>
                      )}
                      {isPending && (
                        <Link
                          to="/painel/pedidos"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1677FF] px-4 font-bold text-white hover:bg-blue-600"
                        >
                          <CreditCard className="h-4 w-4" /> Concluir pagamento
                        </Link>
                      )}
                      {isCancelled && (
                        <span className="text-base text-slate-500">
                          Cancelado. Você pode ativar de novo em "Adicionar add-on".
                        </span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {addAddonOpen && (
          <div className="mt-4 rounded-3xl border border-blue-200 bg-blue-50/50 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-black">Add-ons disponíveis</p>
                <p className="mt-1 text-base text-slate-600">
                  Ative um recurso novo para o seu site. Se precisar de pagamento, levamos você ao checkout seguro.
                </p>
              </div>
              <button
                onClick={() => setAddAddonOpen(false)}
                className="min-h-11 rounded-xl border bg-white px-4 font-bold"
              >
                Fechar
              </button>
            </div>
            {availableError && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 font-bold text-red-700">{availableError}</p>
            )}
            {availableLoading ? (
              <div className="mt-4 flex min-h-24 items-center justify-center gap-3 text-base text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando add-ons…
              </div>
            ) : (
              (() => {
                const available = availableAddons.filter((addon) => {
                  const mine = myAddonByCode.get(addon.code);
                  if (!mine) return true;
                  const status = String(mine.status || "").toLowerCase();
                  return !["active", "ativo", "pendente", "pending"].includes(status);
                });
                if (!available.length) {
                  return (
                    <p className="mt-4 rounded-xl border border-dashed bg-white p-4 text-base text-slate-600">
                      Você já tem todos os add-ons disponíveis ativos. Quando lançarmos um novo, ele aparece aqui.
                    </p>
                  );
                }
                return (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {available.map((addon) => {
                      const mine = myAddonByCode.get(addon.code);
                      const minePaused = mine && ["paused", "pausado"].includes(String(mine.status).toLowerCase());
                      return (
                        <article key={addon.code} className="rounded-2xl border bg-white p-4">
                          <p className="text-lg font-black">{addon.name}</p>
                          {addon.description && <p className="mt-1 text-base text-slate-600">{addon.description}</p>}
                          <p className="mt-2 text-lg font-black">
                            {formatMoney(addon.amountCents)}
                            <span className="text-base font-bold text-slate-500">{cycleSuffix(addon.billingCycle)}</span>
                          </p>
                          {minePaused ? (
                            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-base font-bold text-amber-800">
                              Este add-on está pausado no seu site. Use o botão "Retomar" no card dele acima.
                            </p>
                          ) : (
                            <button
                              onClick={() => void activateAddon(addon)}
                              disabled={activatingCode === addon.code}
                              className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                            >
                              {activatingCode === addon.code && <Loader2 className="h-4 w-4 animate-spin" />}
                              {activatingCode === addon.code ? "Ativando…" : "Ativar add-on"}
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        )}
      </section>

      {/* Sugestões */}
      {suggestions.length > 0 && (
        <section aria-label="Sugestões da loja">
          <h3 className="text-xl font-black">Complete seu salão</h3>
          <p className="mt-1 text-base text-slate-600">Produtos e serviços da loja que combinam com o seu negócio.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((product) => (
              <Link
                key={product.slug}
                to={`/loja/${product.slug}`}
                className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
              >
                {product.photoUrl ? (
                  <img src={storePhoto(product.photoUrl)} alt="" className="h-36 w-full object-cover" loading="lazy" />
                ) : (
                  <span className="flex h-36 w-full items-center justify-center bg-slate-50 text-slate-300">
                    <ImageOff className="h-8 w-8" />
                  </span>
                )}
                <div className="p-4">
                  {product.badge && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-bold text-amber-800">{product.badge}</span>
                  )}
                  <p className="mt-1 text-lg font-black group-hover:text-[#1677FF]">{product.name}</p>
                  {product.description && <p className="mt-1 line-clamp-2 text-base text-slate-600">{product.description}</p>}
                  <p className="mt-2 text-lg font-black text-slate-900">
                    {formatMoney(product.salePriceCents)}
                    {product.recurring ? <span className="text-base font-bold text-slate-500">/mês</span> : null}
                  </p>
                  <span className="mt-2 inline-flex items-center gap-1.5 font-bold text-[#1677FF]">
                    Ver na loja <ArrowRight className="h-5 w-5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
