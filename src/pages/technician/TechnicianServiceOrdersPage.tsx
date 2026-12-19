// @ts-nocheck
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ClipboardList, Loader2, Search, Timer } from "lucide-react";
import { Link } from "react-router-dom";
import TechnicianBottomNav from "../../components/technician/TechnicianBottomNav";
import {
  SERVICE_ORDER_OPEN_STATUSES,
  SERVICE_ORDER_STATUS_CLASSES,
  SERVICE_ORDER_STATUS_LABELS,
  formatDateTime,
  formatMinutes,
  serviceOrderLabel,
} from "../../lib/serviceOrder";

const filters = [
  { id: "all", label: "Todas" },
  { id: "open", label: "Abertas" },
  { id: "running", label: "Em execução" },
  { id: "done", label: "Concluídas" },
];

export default function TechnicianServiceOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    fetch("/api/technician/service-orders", { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Falha ao carregar as OS");
        return d;
      })
      .then((d) => setOrders(d.orders || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === "open" && !SERVICE_ORDER_OPEN_STATUSES.includes(o.status)) return false;
      if (filter === "running" && !["IN_PROGRESS", "PAUSED"].includes(o.status)) return false;
      if (filter === "done" && o.status !== "COMPLETED") return false;
      if (!term) return true;
      return [serviceOrderLabel(o), o.ticket_subject, o.customer_name, o.customer_company, o.problem]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [orders, search, filter]);

  return (
    <main className="min-h-screen bg-[#F4F8FC] px-5 pb-24 pt-8 text-[#07162B]">
      <div className="mx-auto max-w-6xl">
        <Link to="/tecnico" className="flex items-center gap-2 font-bold">
          <ArrowLeft className="h-4 w-4" /> Dashboard
        </Link>
        <h1 className="mt-5 text-3xl font-black">Minhas OS</h1>
        <p className="mt-1 text-slate-500">Ordens de serviço dos seus atendimentos, com tempo apontado.</p>

        <label className="mt-6 flex min-h-12 items-center gap-2 rounded-xl border bg-white px-4">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por OS, cliente ou chamado"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>

        <div className="mt-4 flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`min-h-11 rounded-full px-4 font-bold ${filter === f.id ? "bg-[#1677FF] text-white" : "border bg-white"}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}

        {loading ? (
          <div className="flex min-h-64 items-center justify-center">
            <Loader2 className="animate-spin" />
          </div>
        ) : !orders.length ? (
          <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
            <ClipboardList className="h-10 w-10 text-slate-300" />
            <p className="mt-3 font-bold">Nenhuma OS gerada ainda.</p>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Abra um chamado atribuído e toque em “Gerar OS” para registrar diagnóstico, solução e tempo de atendimento.
            </p>
            <Link to="/tecnico/chamados" className="mt-5 flex min-h-11 items-center rounded-xl bg-[#1677FF] px-5 font-bold text-white">
              Ver chamados
            </Link>
          </div>
        ) : !shown.length ? (
          <div className="mt-8 flex min-h-48 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
            <Search className="h-10 w-10 text-slate-300" />
            <p className="mt-3 font-bold">Nenhuma OS encontrada para esse filtro.</p>
            <p className="mt-1 text-sm text-slate-500">Limpe a busca ou escolha outro filtro.</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {shown.map((o) => (
              <article key={o.id} className="rounded-2xl border bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-black">{serviceOrderLabel(o)}</h2>
                    <p className="truncate text-sm font-bold text-slate-700">{o.ticket_subject}</p>
                    <p className="text-sm text-slate-500">
                      {o.customer_name}
                      {o.customer_company ? ` · ${o.customer_company}` : ""}
                    </p>
                  </div>
                  <span className={`h-fit shrink-0 rounded-full px-3 py-1 text-sm font-bold ${SERVICE_ORDER_STATUS_CLASSES[o.status] || "bg-slate-100"}`}>
                    {SERVICE_ORDER_STATUS_LABELS[o.status] || o.status}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm font-bold text-slate-500">
                  <span className="flex items-center gap-1">
                    <Timer className="h-4 w-4" /> {formatMinutes(o.total_minutes)}
                  </span>
                  {o.timer_running && (
                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">cronômetro ativo</span>
                  )}
                  <span>Aberta em {formatDateTime(o.opened_at || o.created_at)}</span>
                </div>
                {o.problem && <p className="mt-3 line-clamp-2 rounded-xl bg-slate-50 p-3 text-sm leading-6">{o.problem}</p>}
                <Link
                  to={`/tecnico/os/${o.ticket_id}`}
                  className="mt-4 flex min-h-11 items-center justify-center rounded-xl bg-[#1677FF] font-bold text-white"
                >
                  Abrir {serviceOrderLabel(o)}
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
      <TechnicianBottomNav />
    </main>
  );
}
