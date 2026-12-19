// @ts-nocheck
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ClipboardList, Loader2, MapPin, Search } from "lucide-react";
import { Link } from "react-router-dom";
import TechnicianBottomNav from "../../components/technician/TechnicianBottomNav";

type Ticket = {
  id: string;
  name: string;
  company?: string;
  subject: string;
  message: string;
  status: string;
  priority: string;
  created_at: string;
  assignment_status: string;
  operational_status: string;
  service_mode?: string;
  service_city?: string;
  service_order_id?: string;
  service_order_number?: number;
  service_order_status?: string;
  timer_running?: boolean;
};

const priorities: Record<string, string> = {
  urgente: "bg-red-100 text-red-700",
  alta: "bg-orange-100 text-orange-700",
  normal: "bg-blue-50 text-blue-700",
  baixa: "bg-slate-100 text-slate-600",
};

const filters = [
  { id: "all", label: "Todos" },
  { id: "pending", label: "Aceite pendente" },
  { id: "active", label: "Em atendimento" },
];

const isFinishedTicket = (t: Ticket) =>
  t.operational_status === "FINISHED" || t.status === "fechado" || t.service_order_status === "COMPLETED";

export default function TechnicianTicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    const load = () =>
      fetch("/api/technician/tickets", { credentials: "include", cache: "no-store" })
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw Error(d.error || "Falha ao carregar chamados");
          return d;
        })
        .then((d) => setTickets(d.tickets || []))
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
    void load();
    // Recarrega ao voltar da tela da OS para refletir conclusões recentes.
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filter === "pending" && (t.assignment_status !== "ASSIGNED" || isFinishedTicket(t))) return false;
      if (filter === "active" && (isFinishedTicket(t) || (!["ACCEPTED", "IN_SERVICE", "PAUSED"].includes(t.assignment_status) && !["IN_SERVICE", "PAUSED"].includes(t.operational_status)))) return false;
      if (!term) return true;
      return [t.subject, t.name, t.company, t.message, t.service_city].filter(Boolean).join(" ").toLowerCase().includes(term);
    });
  }, [tickets, search, filter]);

  return (
    <main className="min-h-screen bg-[#F4F8FC] px-5 pb-24 pt-8 text-[#07162B]">
      <div className="mx-auto max-w-6xl">
        <Link to="/tecnico" className="flex items-center gap-2 font-bold">
          <ArrowLeft className="h-4 w-4" />
          Dashboard
        </Link>
        <h1 className="mt-5 text-3xl font-black">Chamados</h1>
        <p className="mt-1 text-slate-500">Chamados atribuídos a você e aguardando seu aceite.</p>

        <label className="mt-6 flex min-h-12 items-center gap-2 rounded-xl border bg-white px-4">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, assunto ou cidade"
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
          <div className="flex min-h-64 items-center justify-center"><Loader2 className="animate-spin" /></div>
        ) : !tickets.length ? (
          <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
            <ClipboardList className="h-10 w-10 text-slate-300" />
            <p className="mt-3 font-bold">Nenhum chamado atribuído a você.</p>
            <p className="mt-1 text-sm text-slate-500">Quando um chamado for atribuído ou aguardar seu aceite, ele aparece aqui.</p>
          </div>
        ) : !shown.length ? (
          <div className="mt-8 flex min-h-48 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
            <Search className="h-10 w-10 text-slate-300" />
            <p className="mt-3 font-bold">Nenhum chamado encontrado para esse filtro.</p>
            <p className="mt-1 text-sm text-slate-500">Limpe a busca ou escolha outro filtro para ver todos os chamados.</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {shown.map((t) => (
              <article key={t.id} className="rounded-2xl border bg-white p-5">
                <div className="flex justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-lg font-black">{t.subject}</h2>
                    <p className="text-sm text-slate-500">{t.name}{t.company && ` · ${t.company}`}</p>
                  </div>
                  <span className={`h-fit shrink-0 rounded-full px-3 py-1 text-sm font-bold ${priorities[t.priority] || priorities.normal}`}>{t.priority}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-xs font-bold text-slate-500">
                  <span>{isFinishedTicket(t) ? "Concluído" : t.assignment_status === "ASSIGNED" ? "Aceite pendente" : t.operational_status || t.status}</span>
                  {t.service_city && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{t.service_city}</span>}
                  <span>{new Date(t.created_at).toLocaleDateString("pt-BR")}</span>
                </div>
                <p className="mt-3 line-clamp-3 rounded-xl bg-slate-50 p-3 text-sm leading-6">{t.message}</p>
                <Link to={`/tecnico/os/${t.id}`} className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1677FF] font-bold text-white">
                  {t.service_order_id
                    ? `${t.service_order_status === "COMPLETED" ? "Ver" : "Abrir"} OS-${String(t.service_order_number).padStart(4, "0")}`
                    : "Gerar OS"}
                  {t.timer_running && (
                    <span className="rounded-full bg-green-500 px-2 py-0.5 text-xs font-bold">cronômetro ativo</span>
                  )}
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
