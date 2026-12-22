import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Loader2, Paperclip, Star, X, XCircle } from "lucide-react";
import { requestJson } from "../../lib/appData";
import { formatBRL } from "../../data/storeCatalog";
import { storePhoto } from "../../data/storePhotos";

interface DeliveryFile {
  name: string;
  mime: string;
  dataBase64: string;
}

interface DeliveryPayload {
  message: string;
  links: Array<{ label: string; url: string }>;
  files: DeliveryFile[];
}

interface TimelineStep {
  key: string;
  label: string;
  reached: boolean;
  current: boolean;
}

interface AdminOwnOrder {
  id: string;
  publicCode: string;
  serviceSlug: string | null;
  serviceName: string;
  category: string | null;
  photoUrl: string | null;
  billingType: string;
  purchaseMode: string;
  priceCents: number;
  monthlyCents: number;
  totalCents: number;
  timeCostCents?: number;
  briefing: Record<string, unknown> & { _files?: DeliveryFile[] };
  briefingSummary: string;
  status: string;
  paymentStatus: string;
  preview: DeliveryPayload | null;
  delivery: DeliveryPayload | null;
  adjustmentsUsed: number;
  adjustmentsIncluded: number;
  adjustmentNotes: Array<{ note: string; at: string }>;
  rating: number | null;
  ratingComment: string | null;
  adminNotes: string | null;
  customerName: string | null;
  customerEmail: string | null;
  timeline: TimelineStep[];
  checkoutUrl?: string | null;
  refundStatus?: string | null;
  promisedDeliveryAt?: string | null;
  createdAt: string;
}

interface AdminOwnSubscription {
  id: string;
  orderId: string;
  status: string;
  monthlyCents: number;
  checkoutUrl: string | null;
  currentPeriodEnd: string | null;
  lastPaymentStatus?: string | null;
}

interface AdminOwnCycle {
  id: string;
  orderId: string;
  cycleNumber: number;
  periodStart: string;
  periodEnd: string;
  status: string;
  preview: DeliveryPayload | null;
  delivery: DeliveryPayload | null;
  adjustmentsUsed: number;
  adjustmentNotes: Array<{ note: string; at: string }>;
  rating?: number | null;
  promisedDeliveryAt?: string | null;
}

const STATUS_FILTERS = [
  { value: "", label: "Todos" },
  { value: "briefing_recebido", label: "Briefing recebido" },
  { value: "em_producao", label: "Em produção" },
  { value: "previa_pronta", label: "Prévia enviada" },
  { value: "ajuste_solicitado", label: "Ajuste solicitado" },
  { value: "previa_aprovada", label: "Prévia aprovada" },
  { value: "entregue", label: "Entregue" },
  { value: "aguardando_pagamento", label: "Aguardando pagamento" },
  { value: "cancelado", label: "Cancelado" },
];

const STATUS_LABELS: Record<string, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  briefing_recebido: "Briefing recebido",
  em_producao: "Em produção",
  previa_pronta: "Prévia enviada ao cliente",
  ajuste_solicitado: "Ajuste solicitado",
  previa_aprovada: "Prévia aprovada",
  entregue: "Entregue",
  cancelado: "Cancelado",
  aguardando_producao: "Aguardando produção do mês",
};

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIMES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "application/pdf", "application/zip", "video/mp4"];

function formatDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function downloadFile(file: DeliveryFile) {
  const link = document.createElement("a");
  link.href = `data:${file.mime};base64,${file.dataBase64}`;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

interface PayloadDraft {
  message: string;
  linksText: string;
  files: DeliveryFile[];
}

function emptyDraft(): PayloadDraft {
  return { message: "", linksText: "", files: [] };
}

function draftToPayload(draft: PayloadDraft): DeliveryPayload {
  const links = draft.linksText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, url] = line.split("|").map((part) => part.trim());
      return url ? { label: label || url, url } : { label: label, url: label };
    });
  return { message: draft.message.trim(), links, files: draft.files };
}

export default function AdminOwnServiceOrdersPage() {
  const [orders, setOrders] = useState<AdminOwnOrder[]>([]);
  const [cycles, setCycles] = useState<AdminOwnCycle[]>([]);
  const [subscriptions, setSubscriptions] = useState<AdminOwnSubscription[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [previewDraft, setPreviewDraft] = useState<PayloadDraft>(emptyDraft());
  const [deliveryDraft, setDeliveryDraft] = useState<PayloadDraft>(emptyDraft());
  const [adminNotes, setAdminNotes] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("q", search.trim());
      const query = params.toString() ? `?${params.toString()}` : "";
      const data = await requestJson<{ orders: AdminOwnOrder[]; cycles: AdminOwnCycle[]; subscriptions?: AdminOwnSubscription[] }>(`/api/admin/store/own-service-orders${query}`);
      setOrders(data.orders || []);
      setCycles(data.cycles || []);
      setSubscriptions(data.subscriptions || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar a fila de produção.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(() => orders.find((order) => order.id === selectedId) || null, [orders, selectedId]);
  const selectedCycles = useMemo(() => (selected ? cycles.filter((cycle) => cycle.orderId === selected.id) : []), [cycles, selected]);
  const selectedSubscription = useMemo(() => (selected ? subscriptions.find((sub) => sub.orderId === selected.id) || null : null), [subscriptions, selected]);
  const currentCycle = selectedCycles[0] || null;

  const queueCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const order of orders) counts[order.status] = (counts[order.status] || 0) + 1;
    return counts;
  }, [orders]);

  function openOrder(order: AdminOwnOrder) {
    setSelectedId(order.id);
    setPreviewDraft(emptyDraft());
    setDeliveryDraft(emptyDraft());
    setAdminNotes(order.adminNotes || "");
    setConfirmCancel(false);
    setError("");
    setSuccess("");
  }

  async function handleFiles(event: React.ChangeEvent<HTMLInputElement>, target: "preview" | "delivery") {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    const converted: DeliveryFile[] = [];
    for (const file of files.slice(0, 12)) {
      if (!ALLOWED_MIMES.includes(file.type)) {
        setError(`Arquivo "${file.name}": tipo não permitido. Use PNG, JPG, WEBP, SVG, PDF, ZIP ou MP4.`);
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`Arquivo "${file.name}" maior que 8 MB. Envie por link (Drive etc.) ou comprima.`);
        return;
      }
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
        reader.onerror = () => reject(new Error("read"));
        reader.readAsDataURL(file);
      });
      converted.push({ name: file.name, mime: file.type, dataBase64 });
    }
    const setter = target === "preview" ? setPreviewDraft : setDeliveryDraft;
    setter((current) => ({ ...current, files: [...current.files, ...converted].slice(0, 12) }));
    setError("");
  }

  async function runAction(action: string, extra: Record<string, unknown> = {}) {
    if (!selected) return;
    setActing(true);
    setError("");
    setSuccess("");
    try {
      await requestJson(`/api/admin/store/own-service-orders/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, adminNotes, ...extra }),
      });
      setSuccess("Pedido atualizado. O cliente foi avisado quando aplicável.");
      setConfirmCancel(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível atualizar o pedido.");
    } finally {
      setActing(false);
    }
  }

  const inputClass = "mt-1 min-h-11 w-full rounded-xl border-2 border-slate-200 px-3 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]";
  const labelClass = "block text-sm font-black uppercase tracking-wide text-slate-500";

  function renderPayloadForm(draft: PayloadDraft, setDraft: (draft: PayloadDraft) => void, target: "preview" | "delivery", title: string) {
    return (
      <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4">
        <p className="text-base font-black text-[#1D0B3D]">{title}</p>
        <label className={`${labelClass} mt-3`}>Mensagem para o cliente
          <textarea value={draft.message} onChange={(e) => setDraft({ ...draft, message: e.target.value })} rows={3} className={`${inputClass} py-2`} placeholder="Ex.: Prévia pronta! Confira as artes e aprove ou peça ajustes." />
        </label>
        <label className={`${labelClass} mt-3`}>Links (um por linha: nome | https://...)
          <textarea value={draft.linksText} onChange={(e) => setDraft({ ...draft, linksText: e.target.value })} rows={2} className={`${inputClass} py-2`} placeholder="Planilha no Google Sheets | https://..." />
        </label>
        <div className="mt-3">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-violet-200 bg-white px-4 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50">
            <Paperclip className="h-5 w-5" aria-hidden="true" /> Anexar arquivos (até 8 MB cada)
            <input type="file" multiple className="hidden" accept=".png,.jpg,.jpeg,.webp,.svg,.pdf,.zip,.mp4" onChange={(event) => void handleFiles(event, target)} />
          </label>
          {draft.files.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {draft.files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-base font-semibold text-slate-700">
                  <span className="truncate">{file.name}</span>
                  <button type="button" aria-label={`Remover ${file.name}`} onClick={() => setDraft({ ...draft, files: draft.files.filter((_, i) => i !== index) })} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200">
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  function renderExistingPayload(payload: DeliveryPayload | null, title: string) {
    if (!payload) return null;
    return (
      <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-base font-black text-slate-800">{title}</p>
        {payload.message && <p className="mt-1 whitespace-pre-line text-base leading-6 text-slate-600">{payload.message}</p>}
        {payload.files?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {payload.files.map((file) => (
              <button key={file.name} type="button" onClick={() => downloadFile(file)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-violet-200 bg-white px-3 text-sm font-black text-[#7b2ff7] transition hover:bg-violet-50">
                <Download className="h-4 w-4" aria-hidden="true" /> {file.name}
              </button>
            ))}
          </div>
        )}
        {payload.links?.map((link) => (
          <p key={link.url} className="mt-1 text-base font-semibold text-slate-600">{link.label}: <span className="break-all">{link.url}</span></p>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-black text-slate-900">Produção de serviços</h2>
        <p className="mt-1 text-base font-semibold text-slate-600">Fila dos serviços próprios: briefing → produção → prévia → entrega. O cliente aprova a prévia no painel dele.</p>
      </div>

      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-700" role="alert">{error}</p>}
      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-800" role="status">{success}</p>}

      <label className="block max-w-xl text-sm font-black uppercase tracking-wide text-slate-500">
        Buscar por código, serviço ou cliente
        <input value={search} onChange={(e) => setSearch(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border-2 border-slate-200 px-3 text-base font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-[#7b2ff7]" placeholder="Ex.: SRV-1234, posts, Maria, email@..." />
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por etapa">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.value || "todos"}
            type="button"
            onClick={() => setStatusFilter(filter.value)}
            className={`min-h-11 rounded-full px-4 text-base font-black transition ${statusFilter === filter.value ? "bg-[#7b2ff7] text-white" : "border-2 border-slate-200 bg-white text-slate-700 hover:border-violet-300"}`}
          >
            {filter.label}{filter.value && queueCounts[filter.value] ? ` (${queueCounts[filter.value]})` : ""}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-base font-semibold text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /> Carregando fila…</p>
      ) : !orders.length ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-lg font-bold text-slate-800">Nenhum pedido nesta etapa.</p>
          <p className="mt-1 text-base text-slate-500">Quando um cliente comprar um serviço próprio, ele aparece aqui.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-3">
            {orders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => openOrder(order)}
                className={`w-full rounded-3xl border-2 bg-white p-4 text-left transition ${selectedId === order.id ? "border-[#7b2ff7] shadow-lg shadow-violet-600/10" : "border-slate-200 hover:border-violet-300"}`}
              >
                <span className="flex items-start gap-3">
                  {order.photoUrl ? <img src={storePhoto(order.photoUrl)} alt="" className="h-14 w-14 shrink-0 rounded-2xl border object-cover" loading="lazy" /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-black text-slate-900">{order.serviceName}</span>
                    <span className="block text-sm font-semibold text-slate-500">{order.publicCode} · {order.customerName || order.customerEmail || "Cliente"} · {formatDate(order.createdAt)}</span>
                    <span className="mt-1.5 inline-flex rounded-full bg-violet-100 px-3 py-1 text-sm font-black text-violet-800">{STATUS_LABELS[order.status] || order.status}</span>
                    {order.promisedDeliveryAt && !["entregue", "cancelado"].includes(order.status) && (
                      <span className={`ml-2 inline-flex rounded-full px-3 py-1 text-sm font-black ${new Date(order.promisedDeliveryAt).getTime() < Date.now() ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700"}`}>
                        Prazo: {formatDate(order.promisedDeliveryAt)}{new Date(order.promisedDeliveryAt).getTime() < Date.now() ? " (atrasado)" : ""}
                      </span>
                    )}
                    {order.rating && (
                      <span className="ml-2 inline-flex items-center gap-1 text-sm font-black text-amber-500"><Star className="h-4 w-4" fill="currentColor" aria-hidden="true" /> {order.rating}/5</span>
                    )}
                  </span>
                  <span className="text-right text-base font-black text-slate-800">{formatBRL(order.totalCents)}{order.monthlyCents > 0 ? <span className="block text-sm font-semibold text-slate-500">+ {formatBRL(order.monthlyCents)}/mês</span> : null}</span>
                </span>
              </button>
            ))}
          </div>

          <div>
            {!selected ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
                <p className="text-lg font-bold text-slate-800">Selecione um pedido</p>
                <p className="mt-1 text-base text-slate-500">O briefing, a prévia e a entrega aparecem aqui.</p>
              </div>
            ) : (
              <article className="rounded-3xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-2xl font-black text-slate-900">{selected.serviceName}</h3>
                    <p className="mt-1 text-base font-semibold text-slate-600">
                      {selected.publicCode} · {selected.customerName || "Cliente"} ({selected.customerEmail || "sem e-mail"}) · {formatDate(selected.createdAt)}
                    </p>
                    <p className="mt-1 text-base font-semibold text-slate-600">
                      {formatBRL(selected.totalCents)}{selected.monthlyCents > 0 ? ` + ${formatBRL(selected.monthlyCents)}/mês` : ""} · pagamento: {selected.paymentStatus === "pago" ? "confirmado" : selected.paymentStatus}
                      {selected.purchaseMode === "avulso" ? " · compra avulsa" : selected.purchaseMode === "mensal" ? " · pacote mensal" : ""}
                      {selected.promisedDeliveryAt ? ` · prazo: ${formatDate(selected.promisedDeliveryAt)}` : ""}
                    </p>
                    {selectedSubscription && (
                      <p className="mt-1 text-base font-semibold text-slate-600">
                        Assinatura: {selectedSubscription.status} · {formatBRL(selectedSubscription.monthlyCents)}/mês
                        {selectedSubscription.currentPeriodEnd ? ` · período até ${formatDate(selectedSubscription.currentPeriodEnd)}` : ""}
                        {selectedSubscription.lastPaymentStatus && selectedSubscription.lastPaymentStatus !== "aprovado" ? ` · última cobrança: ${selectedSubscription.lastPaymentStatus}` : ""}
                      </p>
                    )}
                    {selected.refundStatus && (
                      <p className="mt-1 text-base font-bold text-amber-800">Estorno: {selected.refundStatus === "estornado" ? "concluído no Mercado Pago" : selected.refundStatus === "pendente_manual" ? "pendente — concluir no Mercado Pago" : selected.refundStatus}</p>
                    )}
                  </div>
                  <span className="rounded-full bg-violet-100 px-3 py-1.5 text-sm font-black text-violet-800">{STATUS_LABELS[selected.status] || selected.status}</span>
                </div>

                <ol className="mt-5 grid grid-cols-4 gap-2" aria-label="Andamento">
                  {selected.timeline.map((step) => (
                    <li key={step.key} className="text-center">
                      <span className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full border-2 ${step.reached ? "border-[#7b2ff7] bg-[#7b2ff7] text-white" : "border-slate-200 bg-white text-slate-300"}`}>
                        {step.reached ? <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> : <span className="h-2.5 w-2.5 rounded-full bg-current" />}
                      </span>
                      <span className={`mt-1 block text-xs font-black leading-tight ${step.current ? "text-[#7b2ff7]" : step.reached ? "text-slate-700" : "text-slate-400"}`}>{step.label}</span>
                    </li>
                  ))}
                </ol>

                <div className="mt-5 rounded-2xl bg-slate-50 p-4">
                  <p className="text-base font-black text-slate-800">Briefing do cliente</p>
                  <p className="mt-1 whitespace-pre-line text-base leading-6 text-slate-600">{selected.briefingSummary || "Sem briefing registrado."}</p>
                  {selected.briefing?._files && selected.briefing._files.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {selected.briefing._files.map((file) => (
                        <button key={file.name} type="button" onClick={() => downloadFile(file)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-violet-200 bg-white px-3 text-sm font-black text-[#7b2ff7] transition hover:bg-violet-50">
                          <Download className="h-4 w-4" aria-hidden="true" /> {file.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {selected.adjustmentNotes.length > 0 && (
                  <div className="mt-3 rounded-2xl bg-amber-50 p-4">
                    <p className="text-base font-black text-amber-900">Ajustes pedidos pelo cliente ({selected.adjustmentsUsed}/{selected.adjustmentsIncluded} usados)</p>
                    {selected.adjustmentNotes.map((entry, index) => (
                      <p key={index} className="mt-1 text-base font-semibold text-amber-800">• {entry.note} <span className="text-sm text-amber-600">({formatDate(entry.at)})</span></p>
                    ))}
                  </div>
                )}

                {renderExistingPayload(selected.preview, "Prévia enviada")}
                {renderExistingPayload(selected.delivery, "Entrega final enviada")}

                {selected.rating && (
                  <p className="mt-3 flex items-center gap-2 text-base font-bold text-slate-700">
                    <span className="flex gap-0.5 text-amber-400">{Array.from({ length: selected.rating }).map((_, index) => <Star key={index} className="h-5 w-5" fill="currentColor" aria-hidden="true" />)}</span>
                    Avaliação do cliente: {selected.rating}/5{selected.ratingComment ? ` — “${selected.ratingComment}”` : ""}
                  </p>
                )}

                {/* Ações do pedido (único ou primeiro mês) */}
                <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
                  {(selected.status === "briefing_recebido" || selected.status === "ajuste_solicitado") && (
                    <button type="button" disabled={acting} onClick={() => void runAction("iniciar_producao")} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-60">
                      {acting ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                      {selected.status === "ajuste_solicitado" ? "Retomar produção (ajuste)" : "Iniciar produção"}
                    </button>
                  )}

                  {selected.status === "em_producao" && (
                    <>
                      {renderPayloadForm(previewDraft, setPreviewDraft, "preview", "Enviar prévia para aprovação")}
                      <button type="button" disabled={acting} onClick={() => void runAction("enviar_previa", { preview: draftToPayload(previewDraft) })} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-60">
                        Enviar prévia ao cliente
                      </button>
                    </>
                  )}

                  {(selected.status === "previa_aprovada" || selected.status === "previa_pronta") && (
                    <>
                      {renderPayloadForm(deliveryDraft, setDeliveryDraft, "delivery", "Entrega final (arquivos/links)")}
                      <p className="text-sm font-semibold text-slate-500">Sem anexos novos, a entrega final usa a prévia aprovada.</p>
                      <button type="button" disabled={acting} onClick={() => void runAction("entregar", { delivery: draftToPayload(deliveryDraft) })} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white transition hover:bg-emerald-700 disabled:opacity-60">
                        <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Entregar ao cliente
                      </button>
                    </>
                  )}

                  {/* Ciclo mensal atual */}
                  {currentCycle && selected.billingType === "recurring" && (
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <p className="text-lg font-black text-slate-900">Mês {currentCycle.cycleNumber} · {STATUS_LABELS[currentCycle.status] || currentCycle.status}</p>
                      <p className="text-sm font-semibold text-slate-500">{formatDate(currentCycle.periodStart)} – {formatDate(currentCycle.periodEnd)}</p>
                      {currentCycle.adjustmentNotes.length > 0 && (
                        <div className="mt-2 rounded-xl bg-amber-50 p-3">
                          {currentCycle.adjustmentNotes.map((entry, index) => (
                            <p key={index} className="text-base font-semibold text-amber-800">• {entry.note}</p>
                          ))}
                        </div>
                      )}
                      {renderExistingPayload(currentCycle.preview, "Prévia do mês enviada")}
                      {renderExistingPayload(currentCycle.delivery, "Entrega do mês enviada")}
                      <div className="mt-3 space-y-3">
                        {(currentCycle.status === "aguardando_producao" || currentCycle.status === "ajuste_solicitado") && (
                          <button type="button" disabled={acting} onClick={() => void runAction("iniciar_producao", { cycleId: currentCycle.id })} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-60">
                            Iniciar produção do mês {currentCycle.cycleNumber}
                          </button>
                        )}
                        {currentCycle.status === "em_producao" && (
                          <>
                            {renderPayloadForm(previewDraft, setPreviewDraft, "preview", `Prévia do mês ${currentCycle.cycleNumber}`)}
                            <button type="button" disabled={acting} onClick={() => void runAction("enviar_previa", { cycleId: currentCycle.id, preview: draftToPayload(previewDraft) })} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-60">
                              Enviar prévia do mês
                            </button>
                          </>
                        )}
                        {currentCycle.status !== "entregue" && currentCycle.status !== "cancelado" && (
                          <button type="button" disabled={acting} onClick={() => void runAction("cancelar", { cycleId: currentCycle.id })} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-red-200 px-4 text-base font-black text-red-700 transition hover:bg-red-50 disabled:opacity-60">
                            <XCircle className="h-5 w-5" aria-hidden="true" /> Cancelar ciclo do mês {currentCycle.cycleNumber}
                          </button>
                        )}
                        {currentCycle.status === "previa_pronta" && (
                          <>
                            {renderPayloadForm(deliveryDraft, setDeliveryDraft, "delivery", `Entrega do mês ${currentCycle.cycleNumber}`)}
                            <button type="button" disabled={acting} onClick={() => void runAction("entregar", { cycleId: currentCycle.id, delivery: draftToPayload(deliveryDraft) })} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white transition hover:bg-emerald-700 disabled:opacity-60">
                              Entregar mês {currentCycle.cycleNumber}
                            </button>
                          </>
                        )}
                      </div>
                      {selectedCycles.length > 1 && (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-base font-black text-slate-700">Meses anteriores ({selectedCycles.length - 1})</summary>
                          <div className="mt-2 space-y-2">
                            {selectedCycles.slice(1).map((cycle) => (
                              <p key={cycle.id} className="text-base font-semibold text-slate-600">Mês {cycle.cycleNumber} · {STATUS_LABELS[cycle.status] || cycle.status} · {formatDate(cycle.periodStart)} – {formatDate(cycle.periodEnd)}</p>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  )}

                  <label className={labelClass}>Observações internas (só Admin)
                    <textarea value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} rows={2} className={`${inputClass} py-2`} placeholder="Ex.: cliente prefere artes às segundas" />
                  </label>
                  <button type="button" disabled={acting} onClick={() => void runAction("salvar_nota")} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-violet-200 px-4 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50 disabled:opacity-60">
                    Salvar observação
                  </button>

                  {selected.status !== "entregue" && selected.status !== "cancelado" && (
                    confirmCancel ? (
                      <div className="rounded-2xl bg-red-50 px-4 py-3" role="alertdialog" aria-label="Confirmar cancelamento">
                        <p className="text-base font-bold text-red-800">Cancelar este pedido? A assinatura e os recursos ligados são desligados, o cliente é avisado e, se já houve pagamento, o estorno é solicitado no Mercado Pago (se falhar, fica pendente aqui para concluir manualmente).</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" disabled={acting} onClick={() => void runAction("cancelar")} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-red-600 px-4 text-base font-black text-white transition hover:bg-red-700 disabled:opacity-60">
                            Sim, cancelar pedido
                          </button>
                          <button type="button" onClick={() => setConfirmCancel(false)} className="inline-flex min-h-11 items-center rounded-full border-2 border-slate-200 bg-white px-4 text-base font-bold text-slate-700">
                            Voltar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmCancel(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-red-200 px-4 text-base font-black text-red-700 transition hover:bg-red-50">
                        <XCircle className="h-5 w-5" aria-hidden="true" /> Cancelar pedido
                      </button>
                    )
                  )}
                </div>
              </article>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
