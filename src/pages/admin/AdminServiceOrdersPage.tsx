// @ts-nocheck
import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Loader2, Search, Star, Timer, X } from "lucide-react";
import {
  SERVICE_ORDER_STATUS_CLASSES,
  SERVICE_ORDER_STATUS_LABELS,
  TIME_ENTRY_TYPE_LABELS,
  formatDateTime,
  formatMinutes,
  serviceOrderLabel,
} from "../../lib/serviceOrder";

const STATUS_OPTIONS = [
  { value: "", label: "Todos os status" },
  { value: "DRAFT", label: "Aberta" },
  { value: "AWAITING_APPROVAL", label: "Aguardando aprovação" },
  { value: "APPROVED", label: "Aprovada" },
  { value: "IN_PROGRESS", label: "Em execução" },
  { value: "PAUSED", label: "Pausada" },
  { value: "COMPLETED", label: "Concluída" },
  { value: "CANCELLED", label: "Cancelada" },
];

const PART_APPROVAL_LABELS: Record<string, string> = {
  PENDING: "Aguardando cliente",
  APPROVED: "Aprovada",
  REJECTED: "Recusada",
};

function money(cents?: number | null) {
  return (Number(cents || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function AdminServiceOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (technicianId) params.set("technicianId", technicianId);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const r = await fetch(`/api/admin/service-orders?${params.toString()}`, {
        credentials: "include",
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Falha ao carregar as OS");
      setOrders(d.orders || []);
      setTechnicians(d.technicians || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar as OS");
    } finally {
      setLoading(false);
    }
  }, [status, technicianId, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (orderId: string) => {
    setDetailLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/admin/service-order/detail?id=${orderId}`, {
        credentials: "include",
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Falha ao carregar o detalhe da OS");
      setDetail(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar o detalhe da OS");
    } finally {
      setDetailLoading(false);
    }
  };

  const term = search.trim().toLowerCase();
  const shown = orders.filter((o) => {
    if (!term) return true;
    return [serviceOrderLabel(o), o.ticket_subject, o.customer_name, o.customer_company, o.technician_name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  const totalMinutesAll = shown.reduce((sum, o) => sum + Number(o.total_minutes || 0), 0);

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <h1 className="text-3xl font-black">Ordens de Serviço</h1>
      <p className="mt-1 text-slate-500">
        Acompanhe as OS dos técnicos, os tempos apontados e as soluções registradas.
      </p>

      <div className="mt-6 grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-2 xl:grid-cols-5">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3 xl:col-span-1">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar OS, cliente, técnico…"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-12 rounded-xl border bg-white px-3 font-bold">
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select value={technicianId} onChange={(e) => setTechnicianId(e.target.value)} className="min-h-12 rounded-xl border bg-white px-3 font-bold">
          <option value="">Todos os técnicos</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm font-bold text-slate-600">
          De
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm font-bold text-slate-600">
          Até
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-sm font-bold text-slate-600">
        <span className="rounded-full bg-white px-3 py-1">{shown.length} OS no filtro</span>
        <span className="rounded-full bg-white px-3 py-1">Tempo total: {formatMinutes(totalMinutesAll)}</span>
        <span className="rounded-full bg-white px-3 py-1">
          Em execução agora: {orders.filter((o) => o.timer_running).length}
        </span>
      </div>

      {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center">
          <Loader2 className="animate-spin" />
        </div>
      ) : !shown.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <ClipboardList className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Nenhuma ordem de serviço encontrada.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            As OS aparecem aqui quando um técnico gera a ordem a partir de um chamado atribuído. Ajuste os filtros para ampliar a busca.
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-4">OS</th>
                  <th className="p-4">Chamado / cliente</th>
                  <th className="p-4">Técnico</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Tempo</th>
                  <th className="p-4">Aberta em</th>
                  <th className="p-4" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((o) => (
                  <tr key={o.id} className={detail?.order?.id === o.id ? "bg-blue-50/60" : undefined}>
                    <td className="p-4 font-black">{serviceOrderLabel(o)}</td>
                    <td className="p-4">
                      <p className="font-bold">{o.ticket_subject}</p>
                      <p className="text-slate-500">
                        {o.customer_name}
                        {o.customer_company ? ` · ${o.customer_company}` : ""}
                      </p>
                    </td>
                    <td className="p-4">{o.technician_name || "—"}</td>
                    <td className="p-4">
                      <span className={`rounded-full px-3 py-1 font-bold ${SERVICE_ORDER_STATUS_CLASSES[o.status] || "bg-slate-100"}`}>
                        {SERVICE_ORDER_STATUS_LABELS[o.status] || o.status}
                      </span>
                      {o.timer_running && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">cronômetro ativo</span>}
                    </td>
                    <td className="p-4 font-bold">{formatMinutes(o.total_minutes)}</td>
                    <td className="p-4">{formatDateTime(o.opened_at || o.created_at)}</td>
                    <td className="p-4">
                      <button
                        onClick={() => openDetail(o.id)}
                        disabled={detailLoading}
                        className="min-h-11 rounded-xl bg-[#1677FF] px-4 font-bold text-white disabled:opacity-60"
                      >
                        Detalhe
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {detailLoading && (
        <div className="mt-6 flex items-center gap-2 rounded-2xl border bg-white p-5 font-bold text-slate-500">
          <Loader2 className="animate-spin" /> Carregando detalhe…
        </div>
      )}

      {detail?.order && !detailLoading && (
        <section className="mt-6 rounded-2xl border bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black">{serviceOrderLabel(detail.order)}</h2>
              <p className="text-slate-500">
                {detail.order.ticket_subject} · {detail.order.customer_name}
                {detail.order.customer_company ? ` · ${detail.order.customer_company}` : ""}
              </p>
              <p className="text-sm text-slate-500">
                Técnico: {detail.order.technician_name || "—"} · Cliente: {detail.order.customer_email || "—"}
                {detail.order.customer_phone ? ` · ${detail.order.customer_phone}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${SERVICE_ORDER_STATUS_CLASSES[detail.order.status] || "bg-slate-100"}`}>
                {SERVICE_ORDER_STATUS_LABELS[detail.order.status] || detail.order.status}
              </span>
              <button onClick={() => setDetail(null)} aria-label="Fechar detalhe" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-4">
            {[
              ["Aberta", formatDateTime(detail.order.opened_at || detail.order.created_at)],
              ["Iniciada", formatDateTime(detail.order.started_at)],
              ["Concluída", formatDateTime(detail.order.finished_at)],
              ["Tempo total", formatMinutes(detail.totalMinutes)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm font-bold text-slate-500">{label}</p>
                <p className="mt-1 font-black">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border p-4">
              <h3 className="font-black">Problema relatado</h3>
              <p className="mt-2 whitespace-pre-wrap leading-7 text-slate-700">{detail.order.problem || detail.order.ticket_message || "—"}</p>
              <h3 className="mt-4 font-black">Diagnóstico</h3>
              <p className="mt-2 whitespace-pre-wrap leading-7 text-slate-700">{detail.order.diagnosis || "Não registrado."}</p>
              <h3 className="mt-4 font-black">Solução / serviço realizado</h3>
              <p className="mt-2 whitespace-pre-wrap leading-7 text-slate-700">{detail.order.service_performed || "Não registrada."}</p>
              <h3 className="mt-4 font-black">Materiais</h3>
              <p className="mt-2 whitespace-pre-wrap leading-7 text-slate-700">{detail.order.materials || "Não registrados."}</p>
              <p className="mt-4 text-sm text-slate-500">
                Deslocamento: {detail.order.travel_km ?? "—"} km · {money(detail.order.travel_cost_cents)}
              </p>
              {detail.order.notes && <p className="mt-2 text-sm text-slate-500">Observações: {detail.order.notes}</p>}
              {detail.review && (
                <p className="mt-4 flex items-center gap-2 font-bold text-amber-700">
                  <Star className="h-4 w-4" /> Avaliação do cliente: {detail.review.rating}/5
                  {detail.review.comment ? ` — ${detail.review.comment}` : ""}
                </p>
              )}
            </div>

            <div className="rounded-xl border p-4">
              <h3 className="flex items-center gap-2 font-black">
                <Timer className="h-4 w-4" /> Apontamentos de tempo
              </h3>
              {!detail.timeEntries?.length ? (
                <p className="mt-2 text-slate-500">Nenhum tempo apontado.</p>
              ) : (
                <ul className="mt-3 divide-y">
                  {detail.timeEntries.map((entry: any) => (
                    <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span>
                        <b>{TIME_ENTRY_TYPE_LABELS[entry.entry_type] || entry.entry_type}</b>
                        {entry.source === "MANUAL" ? " · manual" : " · cronômetro"} · {formatDateTime(entry.started_at)} → {entry.ended_at ? formatDateTime(entry.ended_at) : "aberto"}
                        {entry.notes ? ` · ${entry.notes}` : ""}
                      </span>
                      <b>{entry.ended_at ? formatMinutes(entry.duration_minutes) : "em andamento"}</b>
                    </li>
                  ))}
                </ul>
              )}
              <h3 className="mt-5 font-black">Peças e materiais</h3>
              {!detail.parts?.length ? (
                <p className="mt-2 text-slate-500">Nenhuma peça registrada.</p>
              ) : (
                <ul className="mt-3 divide-y">
                  {detail.parts.map((part: any) => (
                    <li key={part.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span>
                        <b>{part.name}</b> × {part.quantity}
                        {part.description ? ` · ${part.description}` : ""}
                      </span>
                      <span className="font-bold">
                        {money(part.estimated_price_cents)} · {PART_APPROVAL_LABELS[part.approval_status] || part.approval_status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
