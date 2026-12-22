import { useCallback, useEffect, useMemo, useState } from "react";
import { storePhoto } from '../../data/storePhotos';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  ExternalLink,
  FileImage,
  ImageOff,
  Layers,
  Loader2,
  MapPin,
  Receipt,
  Save,
  Search,
  Star,
  Truck,
  XCircle,
} from "lucide-react";
import { requestJson } from "../../lib/appData";

type OrderStatus =
  | "aguardando_pagamento"
  | "recebido"
  | "repassado"
  | "producao"
  | "enviado"
  | "entregue"
  | "cancelado";

interface StatusHistoryEntry {
  status: string;
  at?: string;
  createdAt?: string;
  note?: string;
  notes?: string;
}

interface TimelineEntry {
  key: string;
  label: string;
  at?: string | null;
  ref?: string | null;
  url?: string | null;
  urlIsShortcut?: boolean;
  trackingCode?: string | null;
}

interface OrderSummaryItem {
  groupLabel: string;
  label: string;
}

interface OrderBreakdownItem {
  label: string;
  amountCents: number;
}

interface SupplierOrder {
  id: string;
  publicCode: string;
  productName: string;
  productSlug: string;
  photoUrl: string;
  salePriceCents: number;
  costCents: number;
  marginCents: number;
  quantity: number;
  status: OrderStatus | string;
  paymentStatus: string;
  trackingCode: string;
  supplierReference: string;
  supplier: string;
  customerName: string;
  customerEmail: string;
  deliveryAddress: unknown;
  notes: string;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusHistoryEntry[];
  selections?: unknown;
  summary?: OrderSummaryItem[];
  breakdown?: OrderBreakdownItem[];
  artMode?: string | null;
  artFilename?: string | null;
  artHasFile?: boolean;
  artBriefing?: { businessName?: string; colors?: string; textInfo?: string } | null;
  areaM2?: number | null;
  licenseStatus?: string | null;
  licenseOrderRef?: string | null;
  licensePurchasedAt?: string | null;
  licenseNote?: string | null;
  purchaseMode?: string | null;
  purchaseStatus?: string | null;
  purchaseRef?: string | null;
  purchaseAt?: string | null;
  purchaseNote?: string | null;
  supplierOrderUrl?: string | null;
  productSourceUrl?: string | null;
  supplierOrdersAreaUrl?: string | null;
  supplierOrderLink?: string | null;
  supplierOrderLinkIsShortcut?: boolean;
  timeline?: TimelineEntry[];
  rating?: number | null;
  ratingComment?: string | null;
  ratingHidden?: boolean;
  refundStatus?: string | null;
  modelChange?: {
    status: string;
    productName?: string | null;
    priceDiffCents?: number | null;
    note?: string | null;
  } | null;
}

interface OrderDraft {
  trackingCode: string;
  supplierReference: string;
  supplierOrderUrl: string;
  notes: string;
}

const STATUS_LABELS: Record<string, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  repassado: "Repassado ao fornecedor",
  producao: "Em produção",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const STATUS_CLASSES: Record<string, string> = {
  aguardando_pagamento: "bg-amber-100 text-amber-800",
  recebido: "bg-blue-100 text-blue-800",
  repassado: "bg-violet-100 text-violet-800",
  producao: "bg-orange-100 text-orange-800",
  enviado: "bg-cyan-100 text-cyan-800",
  entregue: "bg-emerald-100 text-emerald-800",
  cancelado: "bg-red-100 text-red-700",
};

const STATUS_ORDER: OrderStatus[] = [
  "aguardando_pagamento",
  "recebido",
  "repassado",
  "producao",
  "enviado",
  "entregue",
  "cancelado",
];

/** Próximo passo do fluxo de repasse (aguardando_pagamento avança pelo pagamento, não manualmente). */
const NEXT_STATUS: Partial<Record<string, OrderStatus>> = {
  recebido: "repassado",
  repassado: "producao",
  producao: "enviado",
  enviado: "entregue",
};

const NEXT_ACTION_LABELS: Partial<Record<string, string>> = {
  recebido: "Repassar ao fornecedor",
  repassado: "Marcar em produção",
  producao: "Marcar como enviado",
  enviado: "Marcar como entregue",
};

const PAYMENT_LABELS: Record<string, string> = {
  pago: "Pago",
  paid: "Pago",
  pendente: "Pendente",
  pending: "Pendente",
  aguardando_pagamento: "Aguardando pagamento",
  payment_pending: "Aguardando pagamento",
  aguardando: "Aguardando pagamento",
  pendente_manual: "Estorno pendente manual",
  estornado: "Estornado",
  refunded: "Estornado",
  cancelado: "Cancelado",
  cancelled: "Cancelado",
  falhou: "Falhou",
  failed: "Falhou",
};

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatMoney(cents?: number | null) {
  return money.format(Number(cents || 0) / 100);
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isPaid(order: SupplierOrder) {
  return ["pago", "paid"].includes(String(order.paymentStatus || "").toLowerCase());
}

const ART_MODE_LABELS: Record<string, string> = {
  upload: "Arquivo enviado pelo cliente",
  uploaded: "Arquivo enviado pelo cliente",
  cliente: "Arquivo enviado pelo cliente",
  enviar: "Arquivo enviado pelo cliente",
  "logo-do-site": "Usar a logo do site Nextia do cliente (já cadastrada)",
  "site-logo": "Usar a logo do site Nextia do cliente (já cadastrada)",
  "criar-com-minha-logo": "Criar a arte para o cliente",
  "create-with-logo": "Criar a arte para o cliente",
  template: "Modelo da Nextia",
  modelo: "Modelo da Nextia",
  criar: "Criar arte com a Nextia",
  criacao: "Criar arte com a Nextia",
  "criação": "Criar arte com a Nextia",
  none: "Sem arte",
  nenhuma: "Sem arte",
};

function artModeLabel(order: SupplierOrder) {
  const mode = String(order.artMode || "").toLowerCase();
  if (mode && ART_MODE_LABELS[mode]) return ART_MODE_LABELS[mode];
  if (mode) return order.artMode as string;
  return order.artFilename ? "Arquivo enviado pelo cliente" : "Sem arte informada";
}

function formatArea(areaM2?: number | null) {
  if (areaM2 === null || areaM2 === undefined) return "";
  const value = Number(areaM2);
  if (!Number.isFinite(value) || value <= 0) return "";
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
}

function normalizeSummary(order: SupplierOrder): OrderSummaryItem[] {
  if (Array.isArray(order.summary) && order.summary.length) {
    return order.summary
      .map((item) => ({
        groupLabel: String(item?.groupLabel || "").trim(),
        label: String(item?.label || "").trim(),
      }))
      .filter((item) => item.label || item.groupLabel);
  }
  // Fallback: deriva do campo selections quando o backend não manda summary.
  const selections = order.selections;
  if (Array.isArray(selections)) {
    return selections
      .map((item) => {
        if (item && typeof item === "object") {
          const record = item as Record<string, unknown>;
          return {
            groupLabel: String(record.groupLabel || record.group || record.label || "").trim(),
            label: String(record.label || record.optionLabel || record.value || record.option || "").trim(),
          };
        }
        return { groupLabel: "", label: String(item || "").trim() };
      })
      .filter((item) => item.label);
  }
  if (selections && typeof selections === "object") {
    return Object.entries(selections as Record<string, unknown>).map(([key, value]) => ({
      groupLabel: key,
      label: Array.isArray(value) ? value.join(", ") : String(value ?? ""),
    }));
  }
  return [];
}

function normalizeBreakdown(order: SupplierOrder): OrderBreakdownItem[] {
  if (!Array.isArray(order.breakdown)) return [];
  return order.breakdown
    .map((item) => ({
      label: String(item?.label || "").trim(),
      amountCents: Number(item?.amountCents || 0),
    }))
    .filter((item) => item.label);
}

/** Endereço pode vir como texto ou objeto — formata os dois jeitos sem quebrar. */
function formatAddress(address: unknown): string[] {
  if (!address) return [];
  if (typeof address === "string") return address.trim() ? [address.trim()] : [];
  if (typeof address === "object") {
    const record = address as Record<string, unknown>;
    const pick = (...keys: string[]) => {
      for (const key of keys) {
        const value = record[key];
        if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
      }
      return "";
    };
    const street = pick("street", "logradouro", "rua", "address", "endereco");
    const number = pick("number", "numero", "num");
    const complement = pick("complement", "complemento");
    const neighborhood = pick("neighborhood", "bairro");
    const city = pick("city", "cidade");
    const state = pick("state", "uf", "estado");
    const zip = pick("zip", "cep", "zipCode", "postalCode");
    const lines: string[] = [];
    const line1 = [street, number].filter(Boolean).join(", ");
    if (line1) lines.push(line1);
    if (complement) lines.push(complement);
    const line3 = [neighborhood, [city, state].filter(Boolean).join("/")].filter(Boolean).join(" · ");
    if (line3) lines.push(line3);
    if (zip) lines.push(`CEP ${zip}`);
    if (!lines.length) {
      return Object.entries(record)
        .filter(([, value]) => value !== undefined && value !== null && String(value).trim())
        .map(([key, value]) => `${key}: ${String(value)}`);
    }
    return lines;
  }
  return [String(address)];
}

export default function AdminSupplierOrdersPage() {
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, OrderDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<{ orderId: string; status: OrderStatus } | null>(null);
  const [downloadingArtId, setDownloadingArtId] = useState<string | null>(null);
  const [purchaseDrafts, setPurchaseDrafts] = useState<Record<string, { ref: string; note: string; url: string }>>({});
  const [purchaseSavingId, setPurchaseSavingId] = useState<string | null>(null);
  const [artError, setArtError] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await requestJson<{ orders: SupplierOrder[] }>("/api/admin/store/supplier-orders");
      setOrders(data.orders || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os pedidos de fornecedor.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const byStatus = new Map<string, number>();
    for (const order of orders) {
      byStatus.set(order.status, (byStatus.get(order.status) || 0) + 1);
    }
    return byStatus;
  }, [orders]);

  const awaitingHandoff = useMemo(
    () => orders.filter((order) => order.status === "recebido" && isPaid(order)),
    [orders],
  );

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter && order.status !== statusFilter) return false;
      if (!term) return true;
      return [order.publicCode, order.productName, order.customerName, order.customerEmail, order.supplier]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [orders, statusFilter, search]);

  const draftFor = (order: SupplierOrder): OrderDraft =>
    drafts[order.id] || {
      trackingCode: order.trackingCode || "",
      supplierReference: order.supplierReference || "",
      supplierOrderUrl: order.supplierOrderUrl || "",
      notes: order.notes || "",
    };

  const purchaseDraftFor = (order: SupplierOrder) =>
    purchaseDrafts[order.id] || {
      ref: order.purchaseRef || order.licenseOrderRef || "",
      note: order.purchaseNote || order.licenseNote || "",
      url: order.supplierOrderUrl || "",
    };

  const updateDraft = (order: SupplierOrder, patch: Partial<OrderDraft>) => {
    setDrafts((current) => ({ ...current, [order.id]: { ...draftFor(order), ...patch } }));
  };

  const replaceOrder = (updated: SupplierOrder) => {
    setOrders((current) => current.map((order) => (order.id === updated.id ? updated : order)));
    setDrafts((current) => {
      const next = { ...current };
      delete next[updated.id];
      return next;
    });
    setPurchaseDrafts((current) => {
      const next = { ...current };
      delete next[updated.id];
      return next;
    });
  };

  const saveDetails = async (order: SupplierOrder) => {
    const draft = draftFor(order);
    setSavingId(order.id);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ order: SupplierOrder }>(`/api/admin/store/supplier-orders/${order.id}`, {
        method: "PUT",
        body: JSON.stringify({
          trackingCode: draft.trackingCode.trim(),
          supplierReference: draft.supplierReference.trim(),
          supplierOrderUrl: draft.supplierOrderUrl.trim(),
          notes: draft.notes.trim(),
        }),
      });
      replaceOrder(data.order);
      setSuccess(`Pedido ${data.order.publicCode}: rastreio, referência, link do fornecedor e notas salvos.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar os dados do pedido.");
    } finally {
      setSavingId(null);
    }
  };

  const changeStatus = async (order: SupplierOrder, status: OrderStatus) => {
    setSavingId(order.id);
    setError("");
    setSuccess("");
    try {
      const draft = draftFor(order);
      const data = await requestJson<{ order: SupplierOrder }>(`/api/admin/store/supplier-orders/${order.id}`, {
        method: "PUT",
        body: JSON.stringify({
          status,
          trackingCode: draft.trackingCode.trim(),
          supplierReference: draft.supplierReference.trim(),
          supplierOrderUrl: draft.supplierOrderUrl.trim(),
          notes: draft.notes.trim(),
        }),
      });
      replaceOrder(data.order);
      setPendingAction(null);
      setSuccess(`Pedido ${data.order.publicCode} agora está "${STATUS_LABELS[status] || status}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível atualizar o status do pedido.");
    } finally {
      setSavingId(null);
    }
  };

  const runOrderEndpoint = async (
    order: SupplierOrder,
    endpoint: "refund" | "rating" | "model-change",
    payload: Record<string, unknown>,
    successMessage: string,
    method = "POST",
  ) => {
    setSavingId(order.id);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ order: SupplierOrder; message?: string; refundStatus?: string }>(
        `/api/admin/store/supplier-orders/${order.id}/${endpoint}`,
        { method, body: JSON.stringify(payload) },
      );
      replaceOrder(data.order);
      setSuccess(
        data.message ||
          (endpoint === "refund"
            ? `Pedido ${data.order.publicCode}: estorno ${data.refundStatus === "estornado" ? "confirmado" : "pendente manual"}.`
            : `Pedido ${data.order.publicCode}: ${successMessage}`),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir a ação.");
    } finally {
      setSavingId(null);
    }
  };

  const savePurchase = async (order: SupplierOrder, status: string) => {
    const draft = purchaseDraftFor(order);
    setPurchaseSavingId(order.id);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ order: SupplierOrder }>(`/api/admin/store/supplier-orders/${order.id}/purchase`, {
        method: "PUT",
        body: JSON.stringify({
          purchaseStatus: status,
          purchaseRef: draft.ref.trim(),
          purchaseNote: draft.note.trim(),
          supplierOrderUrl: draft.url.trim(),
        }),
      });
      replaceOrder(data.order);
      setSuccess(
        status === "comprado"
          ? `Pedido ${data.order.publicCode}: compra no fornecedor registrada.`
          : status === "entregue"
            ? `Pedido ${data.order.publicCode}: entrega registrada.`
            : `Pedido ${data.order.publicCode}: compra voltou para pendente.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível registrar a compra no fornecedor.");
    } finally {
      setPurchaseSavingId(null);
    }
  };

  const downloadArt = async (order: SupplierOrder) => {
    setDownloadingArtId(order.id);
    setArtError((current) => ({ ...current, [order.id]: "" }));
    try {
      const response = await fetch(`/api/admin/store/supplier-orders/${order.id}/art`, {
        credentials: "include",
        cache: "no-store",
      });
      if (response.status === 404) {
        setArtError((current) => ({
          ...current,
          [order.id]: "Nenhum arquivo de arte foi encontrado para este pedido. O cliente pode não ter enviado a arte ainda — peça o arquivo antes de repassar ao fornecedor.",
        }));
        return;
      }
      if (!response.ok) {
        let message = "Não foi possível baixar a arte deste pedido.";
        try {
          const data = await response.json();
          if (data?.error) message = data.error;
        } catch {
          // mantém a mensagem padrão
        }
        setArtError((current) => ({ ...current, [order.id]: message }));
        return;
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const filenameMatch = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
      const filename = filenameMatch
        ? decodeURIComponent(filenameMatch[1].replace(/"$/, ""))
        : order.artFilename || `arte-${order.publicCode}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setArtError((current) => ({
        ...current,
        [order.id]: "Falha de conexão ao baixar a arte. Verifique sua internet e tente de novo.",
      }));
    } finally {
      setDownloadingArtId(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <h1 className="text-3xl font-black">Pedidos de Fornecedor</h1>
      <p className="mt-1 text-slate-500">
        Pedidos da loja para repassar, acompanhar a produção e a entrega. Pedidos pagos aguardando repasse aparecem destacados.
      </p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Contadores por status">
        <button
          onClick={() => setStatusFilter("")}
          className={`min-h-11 rounded-full px-4 text-sm font-bold ${
            statusFilter === "" ? "bg-[#07162B] text-white" : "bg-white text-slate-700"
          }`}
        >
          Todos · {orders.length}
        </button>
        {STATUS_ORDER.map((status) => (
          <button
            key={status}
            onClick={() => setStatusFilter(statusFilter === status ? "" : status)}
            className={`min-h-11 rounded-full px-4 text-sm font-bold ${
              statusFilter === status ? "bg-[#07162B] text-white" : STATUS_CLASSES[status]
            }`}
          >
            {STATUS_LABELS[status]} · {counts.get(status) || 0}
          </button>
        ))}
      </div>

      {awaitingHandoff.length > 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 font-bold text-amber-900">
          <Truck className="mt-0.5 h-5 w-5 shrink-0" />
          {awaitingHandoff.length === 1
            ? "1 pedido pago aguardando repasse ao fornecedor."
            : `${awaitingHandoff.length} pedidos pagos aguardando repasse ao fornecedor.`}
        </p>
      )}

      <div className="mt-4 rounded-2xl border bg-white p-4">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código, produto, cliente ou fornecedor…"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
      </div>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {error}
        </p>
      )}
      {success && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> {success}
        </p>
      )}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center gap-3 text-slate-500">
          <Loader2 className="animate-spin" /> Carregando pedidos…
        </div>
      ) : !shown.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <ClipboardList className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Nenhum pedido neste filtro.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {orders.length
              ? "Troque o status ou limpe a busca para ver os demais pedidos."
              : "Quando um cliente comprar na loja, o pedido aparece aqui para repasse ao fornecedor."}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {shown.map((order) => {
            const quantity = Math.max(1, Number(order.quantity) || 1);
            const summaryItems = normalizeSummary(order);
            const breakdownItems = normalizeBreakdown(order);
            const breakdownTotal = breakdownItems.reduce((sum, item) => sum + item.amountCents, 0);
            // V2: com breakdown, salePriceCents/costCents já são os totais do pedido configurado
            // e o breakdown soma esse total. Sem breakdown (pedidos antigos), vale o unitário × qtd.
            const totalSale = breakdownTotal > 0 ? breakdownTotal : order.salePriceCents * quantity;
            const totalCost = breakdownTotal > 0 ? order.costCents : order.costCents * quantity;
            // Backend: marginCents já é a margem TOTAL do pedido configurado.
            const totalMargin = order.marginCents ?? totalSale - totalCost;
            const areaLabel = formatArea(order.areaM2);
            const highlighted = order.status === "recebido" && isPaid(order);
            const expanded = expandedId === order.id;
            const draft = draftFor(order);
            const nextStatus = NEXT_STATUS[order.status];
            const canCancel = !["entregue", "cancelado"].includes(order.status);
            const addressLines = formatAddress(order.deliveryAddress);
            const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
            return (
              <article
                key={order.id}
                className={`overflow-hidden rounded-2xl border bg-white ${
                  highlighted ? "border-amber-400 ring-2 ring-amber-200" : ""
                }`}
              >
                <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                  {order.photoUrl ? (
                    <img src={storePhoto(order.photoUrl)} alt="" className="h-14 w-14 shrink-0 rounded-xl border object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border bg-slate-50 text-slate-300">
                      <ImageOff className="h-6 w-6" />
                    </span>
                  )}
                  <div className="min-w-[220px] flex-1">
                    <p className="font-black text-slate-900">
                      {order.publicCode} · {order.productName}
                      {quantity > 1 ? ` × ${quantity}` : ""}
                    </p>
                    <p className="text-sm text-slate-500">
                      {order.customerName || "Cliente"}
                      {order.customerEmail ? ` · ${order.customerEmail}` : ""}
                    </p>
                    <p className="text-sm text-slate-500">
                      {formatDateTime(order.createdAt)}
                      {order.supplier ? ` · Fornecedor: ${order.supplier}` : ""}
                    </p>
                    {(summaryItems.length > 0 || areaLabel) && (
                      <p className="mt-1 flex flex-wrap gap-1.5">
                        {summaryItems.slice(0, 3).map((item, index) => (
                          <span
                            key={`${item.label}-${index}`}
                            className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800"
                          >
                            {item.groupLabel ? `${item.groupLabel}: ` : ""}
                            {item.label}
                          </span>
                        ))}
                        {summaryItems.length > 3 && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                            +{summaryItems.length - 3} atributos
                          </span>
                        )}
                        {areaLabel && (
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                            {areaLabel}
                          </span>
                        )}
                        {order.artFilename && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            arte enviada
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-black">{formatMoney(totalSale)}</p>
                    <p className={`text-sm font-bold ${totalMargin < 0 ? "text-red-600" : "text-emerald-700"}`}>
                      Margem {formatMoney(totalMargin)}
                    </p>
                    <p className="text-xs text-slate-500">
                      Pagamento: {PAYMENT_LABELS[String(order.paymentStatus || "").toLowerCase()] || order.paymentStatus || "—"}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_CLASSES[order.status] || "bg-slate-100 text-slate-700"}`}>
                      {STATUS_LABELS[order.status] || order.status}
                    </span>
                    {highlighted && (
                      <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-black text-white">
                        Pago — aguardando repasse
                      </span>
                    )}
                  </div>
                  {order.supplierOrderLink && (
                    <a
                      href={order.supplierOrderLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800"
                      title={
                        order.supplierOrderLinkIsShortcut
                          ? "Atalho para a área de pedidos do fornecedor — cole o link direto do pedido no detalhe para abrir exatamente este pedido"
                          : "Abre este pedido no painel do fornecedor"
                      }
                    >
                      <ExternalLink className="h-4 w-4" />
                      {order.supplierOrderLinkIsShortcut ? "Pedidos no fornecedor" : "Abrir pedido no fornecedor"}
                    </a>
                  )}
                  {order.productSourceUrl && (
                    <a
                      href={order.productSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-violet-300 px-4 font-bold text-violet-800 hover:bg-violet-50"
                      title="Abre a página deste produto no fornecedor para fazer a compra"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Abrir produto no fornecedor
                    </a>
                  )}
                  <button
                    onClick={() => setExpandedId(expanded ? null : order.id)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 font-bold hover:bg-slate-50"
                    aria-expanded={expanded}
                  >
                    Detalhe {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>

                {expanded && (
                  <div className="border-t bg-slate-50/60 p-4 sm:p-5">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="rounded-xl border bg-white p-4">
                        <h3 className="flex items-center gap-2 font-black">
                          <MapPin className="h-4 w-4" /> Entrega e cliente
                        </h3>
                        {addressLines.length ? (
                          <address className="mt-2 text-sm leading-6 text-slate-700 not-italic">
                            {addressLines.map((line) => (
                              <span key={line} className="block">
                                {line}
                              </span>
                            ))}
                          </address>
                        ) : (
                          <p className="mt-2 text-sm text-slate-500">Endereço de entrega não informado neste pedido.</p>
                        )}
                        <dl className="mt-3 space-y-1 text-sm text-slate-600">
                          <div className="flex justify-between gap-3">
                            <dt>Produto</dt>
                            <dd className="font-bold text-slate-800">
                              {order.productName} (/loja/{order.productSlug})
                            </dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt>Quantidade</dt>
                            <dd className="font-bold text-slate-800">{quantity}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt>{breakdownTotal > 0 ? "Total configurado" : "Venda (unitário × qtd.)"}</dt>
                            <dd className="font-bold text-slate-800">
                              {breakdownTotal > 0
                                ? formatMoney(totalSale)
                                : `${formatMoney(order.salePriceCents)} × ${quantity} = ${formatMoney(totalSale)}`}
                            </dd>
                          </div>
                          {breakdownTotal > 0 && quantity > 1 && (
                            <div className="flex justify-between gap-3">
                              <dt>Preço configurado por unidade</dt>
                              <dd className="font-bold text-slate-800">{formatMoney(Math.round(totalSale / quantity))}</dd>
                            </div>
                          )}
                          {areaLabel && (
                            <div className="flex justify-between gap-3">
                              <dt>Área</dt>
                              <dd className="font-bold text-slate-800">{areaLabel}</dd>
                            </div>
                          )}
                          <div className="flex justify-between gap-3">
                            <dt>Custo do pedido configurado</dt>
                            <dd className="font-bold text-slate-800">{formatMoney(totalCost)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt>Margem</dt>
                            <dd className={`font-bold ${totalMargin < 0 ? "text-red-600" : "text-emerald-700"}`}>
                              {formatMoney(totalMargin)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt>Atualizado em</dt>
                            <dd className="font-bold text-slate-800">{formatDateTime(order.updatedAt)}</dd>
                          </div>
                        </dl>

                        <h3 className="mt-5 flex items-center gap-2 font-black">
                          <Layers className="h-4 w-4" /> Configuração escolhida pelo cliente
                        </h3>
                        {summaryItems.length ? (
                          <ul className="mt-2 space-y-1.5">
                            {summaryItems.map((item, index) => (
                              <li
                                key={`${item.groupLabel}-${item.label}-${index}`}
                                className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                              >
                                <span className="font-bold text-slate-500">{item.groupLabel || "Atributo"}</span>
                                <span className="font-bold text-slate-800">{item.label}</span>
                              </li>
                            ))}
                            {areaLabel && (
                              <li className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                                <span className="font-bold text-slate-500">Área</span>
                                <span className="font-bold text-slate-800">{areaLabel}</span>
                              </li>
                            )}
                          </ul>
                        ) : (
                          <p className="mt-2 text-sm text-slate-500">
                            Este pedido não tem atributos configurados (produto de preço fixo ou pedido antigo).
                          </p>
                        )}

                        <h3 className="mt-5 flex items-center gap-2 font-black">
                          <Receipt className="h-4 w-4" /> Composição do preço
                        </h3>
                        {breakdownItems.length ? (
                          <dl className="mt-2 space-y-1 text-sm">
                            {breakdownItems.map((item, index) => (
                              <div key={`${item.label}-${index}`} className="flex justify-between gap-3">
                                <dt className="text-slate-600">{item.label}</dt>
                                <dd className="font-bold text-slate-800">{formatMoney(item.amountCents)}</dd>
                              </div>
                            ))}
                            <div className="flex justify-between gap-3 border-t pt-2">
                              <dt className="font-black">Total</dt>
                              <dd className="font-black">{formatMoney(breakdownTotal)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-600">Custo do fornecedor</dt>
                              <dd className="font-bold text-slate-800">{formatMoney(totalCost)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-600">Margem Nextia</dt>
                              <dd className={`font-bold ${totalMargin < 0 ? "text-red-600" : "text-emerald-700"}`}>
                                {formatMoney(totalMargin)}
                              </dd>
                            </div>
                          </dl>
                        ) : (
                          <p className="mt-2 text-sm text-slate-500">
                            Sem composição detalhada neste pedido. Total: {formatMoney(totalSale)} · Custo:{" "}
                            {formatMoney(totalCost)} · Margem: {formatMoney(totalMargin)}.
                          </p>
                        )}

                        <h3 className="mt-5 flex items-center gap-2 font-black">
                          <FileImage className="h-4 w-4" /> Arte do pedido
                        </h3>
                        <div className="mt-2 rounded-xl border bg-slate-50 p-3">
                          <p className="text-sm">
                            <span className="font-bold text-slate-600">Modo: </span>
                            <span className="font-bold text-slate-800">{artModeLabel(order)}</span>
                          </p>
                          {order.artFilename && (
                            <p className="mt-1 break-all text-sm">
                              <span className="font-bold text-slate-600">Arquivo: </span>
                              <span className="font-mono text-slate-800">{order.artFilename}</span>
                            </p>
                          )}
                          {order.artBriefing && (order.artBriefing.businessName || order.artBriefing.colors || order.artBriefing.textInfo) && (
                            <div className="mt-2 rounded-lg border border-violet-200 bg-white p-3 text-sm">
                              <p className="font-bold text-slate-700">Briefing para criar a arte:</p>
                              {order.artBriefing.businessName && (
                                <p className="mt-1"><span className="font-bold text-slate-600">Negócio: </span>{order.artBriefing.businessName}</p>
                              )}
                              {order.artBriefing.colors && (
                                <p className="mt-1"><span className="font-bold text-slate-600">Cores: </span>{order.artBriefing.colors}</p>
                              )}
                              {order.artBriefing.textInfo && (
                                <p className="mt-1 whitespace-pre-wrap"><span className="font-bold text-slate-600">Texto: </span>{order.artBriefing.textInfo}</p>
                              )}
                            </div>
                          )}
                          <button
                            onClick={() => void downloadArt(order)}
                            disabled={downloadingArtId === order.id}
                            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                          >
                            {downloadingArtId === order.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                            {downloadingArtId === order.id ? "Baixando…" : "Baixar arte"}
                          </button>
                          {artError[order.id] && (
                            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-900">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {artError[order.id]}
                            </p>
                          )}
                          {!order.artFilename && !artError[order.id] && (
                            <p className="mt-2 text-xs text-slate-500">
                              Se o cliente enviou a arte, o botão baixa o arquivo. Se não houver arquivo, avisamos aqui.
                            </p>
                          )}
                        </div>

                        <h3 className="mt-5 font-black">Compra no fornecedor (sob demanda)</h3>
                        <div className="mt-2 rounded-xl border bg-slate-50 p-3">
                          <p className="text-sm">
                            <span className="font-bold text-slate-600">Etapa: </span>
                            <span className="font-bold text-slate-800">
                              {order.purchaseStatus === "comprado" ? "Comprado no fornecedor" : order.purchaseStatus === "entregue" ? "Entregue" : "Comprar no fornecedor"}
                            </span>
                            {order.purchaseMode && (
                              <span className="text-slate-600"> · Forma de compra: {order.purchaseMode === "com-instalacao" ? "Modelo + instalação Nextia" : "Só o modelo"}</span>
                            )}
                          </p>
                          {order.purchaseAt && (
                            <p className="mt-1 text-sm text-slate-600">Comprado em {new Date(order.purchaseAt).toLocaleString("pt-BR")}{order.purchaseRef ? ` · ref. ${order.purchaseRef}` : ""}</p>
                          )}
                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            <input
                              value={purchaseDraftFor(order).ref}
                              onChange={(event) => setPurchaseDrafts((current) => ({ ...current, [order.id]: { ...purchaseDraftFor(order), ref: event.target.value } }))}
                              placeholder="Nº do pedido no fornecedor"
                              className="min-h-11 rounded-xl border border-slate-300 px-3 text-base"
                            />
                            <input
                              value={purchaseDraftFor(order).note}
                              onChange={(event) => setPurchaseDrafts((current) => ({ ...current, [order.id]: { ...purchaseDraftFor(order), note: event.target.value } }))}
                              placeholder="Observação (licença usada, lote etc.)"
                              className="min-h-11 rounded-xl border border-slate-300 px-3 text-base"
                            />
                          </div>
                          <label className="mt-2 block">
                            <span className="text-sm font-bold text-slate-600">Link do pedido no fornecedor</span>
                            <input
                              type="url"
                              inputMode="url"
                              value={purchaseDraftFor(order).url}
                              onChange={(event) => setPurchaseDrafts((current) => ({ ...current, [order.id]: { ...purchaseDraftFor(order), url: event.target.value } }))}
                              placeholder="Cole o link da página deste pedido no fornecedor (https://…)"
                              className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-base"
                            />
                          </label>
                          {order.supplierOrderUrl ? (
                            <a
                              href={order.supplierOrderUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800"
                            >
                              <ExternalLink className="h-4 w-4" /> Abrir pedido no fornecedor
                            </a>
                          ) : order.supplierOrdersAreaUrl ? (
                            <p className="mt-2 text-sm text-slate-600">
                              Sem link direto ainda.{" "}
                              <a href={order.supplierOrdersAreaUrl} target="_blank" rel="noreferrer" className="font-bold text-violet-700 underline">
                                Abrir a área de pedidos do fornecedor
                              </a>{" "}
                              e cole acima o link deste pedido para abrir direto daqui nas próximas vezes.
                            </p>
                          ) : null}
                          {order.productSourceUrl && (
                            <a
                              href={order.productSourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-violet-300 px-4 font-bold text-violet-800 hover:bg-violet-50"
                              title="Abre a página deste produto no fornecedor para fazer a compra"
                            >
                              <ExternalLink className="h-4 w-4" /> Abrir produto no fornecedor
                            </a>
                          )}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" disabled={purchaseSavingId === order.id} onClick={() => void savePurchase(order, "comprado")} className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800 disabled:opacity-60">
                              Registrar compra
                            </button>
                            <button type="button" disabled={purchaseSavingId === order.id} onClick={() => void savePurchase(order, "entregue")} className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
                              Entregue
                            </button>
                            <button type="button" disabled={purchaseSavingId === order.id} onClick={() => void savePurchase(order, "pendente")} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                              Voltar para pendente
                            </button>
                          </div>
                        </div>

                        {order.licenseStatus && (
                          <>
                            <h3 className="mt-5 font-black">Licença do modelo premium</h3>
                            <div className="mt-2 rounded-xl border bg-violet-50 p-3">
                              <p className="text-sm">
                                <span className="font-bold text-slate-600">Etapa: </span>
                                <span className="font-bold text-violet-900">
                                  {order.licenseStatus === "comprada" ? "Licença comprada" : order.licenseStatus === "entregue" ? "Site entregue" : "Comprar licença na fonte"}
                                </span>
                              </p>
                              {order.licenseOrderRef && (
                                <p className="mt-1 text-sm">
                                  <span className="font-bold text-slate-600">Nº do pedido na fonte: </span>
                                  <span className="font-mono text-slate-800">{order.licenseOrderRef}</span>
                                </p>
                              )}
                              {order.licensePurchasedAt && (
                                <p className="mt-1 text-sm">
                                  <span className="font-bold text-slate-600">Comprada em: </span>
                                  <span className="text-slate-800">{new Date(order.licensePurchasedAt).toLocaleString("pt-BR")}</span>
                                </p>
                              )}
                              {order.licenseNote && (
                                <p className="mt-1 text-sm">
                                  <span className="font-bold text-slate-600">Licença usada no projeto: </span>
                                  <span className="text-slate-800">{order.licenseNote}</span>
                                </p>
                              )}
                              {order.supplierOrderUrl && (
                                <p className="mt-2">
                                  <a
                                    href={order.supplierOrderUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800"
                                  >
                                    <ExternalLink className="h-4 w-4" /> Abrir pedido na conta do cliente
                                  </a>
                                </p>
                              )}
                              <p className="mt-2 text-xs text-slate-500">
                                Registre a compra e a entrega em Loja — Modelos Premium. Nunca entregue os arquivos-fonte do modelo ao cliente.
                              </p>
                            </div>
                          </>
                        )}

                        <h3 className="mt-5 font-black">Linha do tempo do pedido</h3>
                        {Array.isArray(order.timeline) && order.timeline.length ? (
                          <ol className="mt-2 space-y-2">
                            {order.timeline.map((entry, index) => (
                              <li key={`${entry.key}-${index}`} className="flex flex-wrap items-center gap-2 text-sm">
                                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_CLASSES[entry.key] || (entry.key === "compra" ? "bg-violet-100 text-violet-800" : entry.key === "pagamento" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700")}`}>
                                  {entry.label}
                                </span>
                                <span className="text-slate-500">{formatDateTime(entry.at)}</span>
                                {entry.ref && <span className="font-mono text-slate-700">nº {entry.ref}</span>}
                                {entry.trackingCode && <span className="font-mono text-slate-700">rastreio {entry.trackingCode}</span>}
                                {entry.url && (
                                  <a
                                    href={entry.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-bold text-violet-700 underline"
                                    title={entry.urlIsShortcut ? "Atalho para a área de pedidos do fornecedor" : "Abre este pedido no painel do fornecedor"}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    {entry.urlIsShortcut ? "área de pedidos do fornecedor" : "abrir pedido no fornecedor"}
                                  </a>
                                )}
                              </li>
                            ))}
                          </ol>
                        ) : history.length ? (
                          <ol className="mt-2 space-y-2">
                            {history.map((entry, index) => (
                              <li key={`${entry.status}-${index}`} className="flex flex-wrap items-center gap-2 text-sm">
                                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_CLASSES[entry.status] || "bg-slate-100 text-slate-700"}`}>
                                  {STATUS_LABELS[entry.status] || entry.status}
                                </span>
                                <span className="text-slate-500">{formatDateTime(entry.at || entry.createdAt)}</span>
                                {(entry.note || entry.notes) && <span className="text-slate-600">{entry.note || entry.notes}</span>}
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="mt-2 text-sm text-slate-500">
                            Status atual: {STATUS_LABELS[order.status] || order.status} desde {formatDateTime(order.updatedAt || order.createdAt)}.
                          </p>
                        )}
                        <p className="mt-2 text-xs text-slate-500">
                          Linha do tempo interna: o cliente vê só o acompanhamento da Nextia, sem link nem nome do fornecedor.
                        </p>
                      </div>

                      <div className="rounded-xl border bg-white p-4">
                        <h3 className="font-black">Repasse e rastreio</h3>
                        <label className="mt-3 block">
                          <span className="text-sm font-bold text-slate-600">Código de rastreio</span>
                          <input
                            value={draft.trackingCode}
                            onChange={(e) => updateDraft(order, { trackingCode: e.target.value })}
                            placeholder="Ex.: BR123456789BR"
                            className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <label className="mt-3 block">
                          <span className="text-sm font-bold text-slate-600">Referência do fornecedor</span>
                          <input
                            value={draft.supplierReference}
                            onChange={(e) => updateDraft(order, { supplierReference: e.target.value })}
                            placeholder="Número do pedido no fornecedor"
                            className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <label className="mt-3 block">
                          <span className="text-sm font-bold text-slate-600">Link do pedido no fornecedor</span>
                          <input
                            type="url"
                            inputMode="url"
                            value={draft.supplierOrderUrl}
                            onChange={(e) => updateDraft(order, { supplierOrderUrl: e.target.value })}
                            placeholder="https://… (página deste pedido no fornecedor)"
                            className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                          <span className="mt-1 block text-xs text-slate-500">
                            Fica salvo no histórico do pedido — você abre exatamente este pedido no fornecedor, sem procurar na conta. O cliente nunca vê este link.
                          </span>
                        </label>
                        {order.supplierOrderLink && (
                          <a
                            href={order.supplierOrderLink}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-violet-700 px-5 font-bold text-white hover:bg-violet-800"
                            title={order.supplierOrderLinkIsShortcut ? "Atalho para a área de pedidos do fornecedor" : "Abre este pedido no painel do fornecedor"}
                          >
                            <ExternalLink className="h-5 w-5" />
                            {order.supplierOrderLinkIsShortcut ? "Abrir área de pedidos do fornecedor" : "Abrir pedido no fornecedor"}
                          </a>
                        )}
                        <label className="mt-3 block">
                          <span className="text-sm font-bold text-slate-600">Notas internas</span>
                          <textarea
                            value={draft.notes}
                            onChange={(e) => updateDraft(order, { notes: e.target.value })}
                            rows={3}
                            placeholder="Observações do repasse, prazo combinado, contato…"
                            className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <button
                          onClick={() => void saveDetails(order)}
                          disabled={savingId === order.id}
                          className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50 disabled:opacity-60"
                        >
                          {savingId === order.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
                          Salvar rastreio e notas
                        </button>

                        <div className="mt-5 border-t pt-4">
                          <h3 className="font-black">Avançar o pedido</h3>
                          {order.status === "aguardando_pagamento" && (
                            <p className="mt-2 text-sm text-slate-500">
                              Este pedido ainda aguarda o pagamento do cliente. Assim que o pagamento for confirmado, ele passa para
                              “Recebido” e pode ser repassado.
                            </p>
                          )}
                          {order.status === "entregue" && (
                            <p className="mt-2 text-sm font-bold text-emerald-700">Pedido entregue. Fluxo concluído.</p>
                          )}
                          {order.status === "cancelado" && (
                            <p className="mt-2 text-sm font-bold text-red-700">Pedido cancelado.</p>
                          )}
                          {pendingAction?.orderId === order.id ? (
                            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
                              <p className="font-bold text-amber-900">
                                {pendingAction.status === "cancelado"
                                  ? `Cancelar o pedido ${order.publicCode}? ${isPaid(order) ? "O valor pago será estornado automaticamente." : "O cliente verá o cancelamento no painel dele."}`
                                  : `Mudar ${order.publicCode} para "${STATUS_LABELS[pendingAction.status]}"? O cliente acompanha esse status no painel.`}
                              </p>
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button
                                  onClick={() => void changeStatus(order, pendingAction.status)}
                                  disabled={savingId === order.id}
                                  className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-bold text-white disabled:opacity-60 ${
                                    pendingAction.status === "cancelado" ? "bg-red-600" : "bg-[#1677FF]"
                                  }`}
                                >
                                  {savingId === order.id && <Loader2 className="h-4 w-4 animate-spin" />}
                                  Sim, confirmar
                                </button>
                                <button onClick={() => setPendingAction(null)} className="min-h-11 rounded-xl border bg-white px-4 font-bold">
                                  Voltar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {nextStatus && (
                                <button
                                  onClick={() => setPendingAction({ orderId: order.id, status: nextStatus })}
                                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
                                >
                                  {NEXT_ACTION_LABELS[order.status] || `Avançar para ${STATUS_LABELS[nextStatus]}`}
                                  <ArrowRight className="h-5 w-5" />
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  onClick={() => setPendingAction({ orderId: order.id, status: "cancelado" })}
                                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-red-50 px-5 font-bold text-red-700 hover:bg-red-100"
                                >
                                  <XCircle className="h-5 w-5" /> Cancelar pedido
                                </button>
                              )}
                            </div>
                          )}
                          {nextStatus === "enviado" && !draft.trackingCode.trim() && (
                            <p className="mt-2 text-sm text-slate-500">
                              Dica: preencha o código de rastreio acima antes de marcar como enviado — ele vai junto na confirmação.
                            </p>
                          )}
                        </div>

                        <div className="mt-5 border-t pt-4">
                          <h3 className="font-black">Estorno, avaliação e troca de modelo</h3>
                          <p className="mt-2 text-sm font-bold text-slate-600">
                            Pagamento: {PAYMENT_LABELS[String(order.paymentStatus || "").toLowerCase()] || order.paymentStatus}
                            {order.refundStatus ? ` · Estorno: ${order.refundStatus === "estornado" ? "confirmado" : order.refundStatus === "chargeback" ? "chargeback" : "pendente manual"}` : ""}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {(isPaid(order) || order.paymentStatus === "pendente_manual") && (
                              <button
                                onClick={() => void runOrderEndpoint(order, "refund", {}, "Estorno processado.")}
                                disabled={savingId === order.id}
                                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-red-600 px-5 font-bold text-white hover:bg-red-700 disabled:opacity-60"
                              >
                                <XCircle className="h-5 w-5" /> Estornar e cancelar
                              </button>
                            )}
                          </div>

                          {order.rating ? (
                            <div className="mt-4 rounded-xl bg-amber-50 p-4">
                              <p className="flex flex-wrap items-center gap-2 font-bold text-amber-900">
                                <span className="inline-flex" aria-label={`${order.rating} de 5 estrelas`}>
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <Star key={star} className={`h-6 w-6 ${star <= (order.rating || 0) ? "fill-amber-500 text-amber-500" : "text-slate-300"}`} />
                                  ))}
                                </span>
                                Avaliação do cliente{order.ratingHidden ? " (oculta na vitrine)" : ""}
                              </p>
                              {order.ratingComment && <p className="mt-1 text-base text-slate-700">“{order.ratingComment}”</p>}
                              <button
                                onClick={() => void runOrderEndpoint(order, "rating", { hidden: !order.ratingHidden }, order.ratingHidden ? "Avaliação exibida na vitrine." : "Avaliação ocultada da vitrine.", "PATCH")}
                                disabled={savingId === order.id}
                                className="mt-3 inline-flex min-h-11 items-center rounded-xl border bg-white px-4 font-bold hover:bg-slate-50 disabled:opacity-60"
                              >
                                {order.ratingHidden ? "Exibir avaliação" : "Ocultar avaliação"}
                              </button>
                            </div>
                          ) : (
                            <p className="mt-3 text-sm text-slate-500">Sem avaliação do cliente ainda.</p>
                          )}

                          {order.modelChange && (
                            <div className="mt-4 rounded-xl bg-violet-50 p-4">
                              <p className="font-bold text-violet-900">
                                Troca de modelo: {order.modelChange.status}
                                {order.modelChange.productName ? ` → ${order.modelChange.productName}` : ""}
                                {typeof order.modelChange.priceDiffCents === "number"
                                  ? ` · diferença ${formatMoney(order.modelChange.priceDiffCents)}`
                                  : ""}
                              </p>
                              {order.modelChange.note && <p className="mt-1 text-sm text-slate-600">{order.modelChange.note}</p>}
                              {order.modelChange.status === "solicitada" && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  <button
                                    onClick={() => void runOrderEndpoint(order, "model-change", { action: "approve" }, "Troca de modelo aprovada.")}
                                    disabled={savingId === order.id}
                                    className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800 disabled:opacity-60"
                                  >
                                    Aprovar troca
                                  </button>
                                  <button
                                    onClick={() => void runOrderEndpoint(order, "model-change", { action: "reject" }, "Troca de modelo recusada.")}
                                    disabled={savingId === order.id}
                                    className="inline-flex min-h-11 items-center rounded-xl border bg-white px-4 font-bold hover:bg-slate-50 disabled:opacity-60"
                                  >
                                    Recusar
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
