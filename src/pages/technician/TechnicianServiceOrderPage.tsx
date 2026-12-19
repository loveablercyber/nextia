// @ts-nocheck
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Loader2,
  Pause,
  Play,
  Plus,
  Save,
  Timer,
  Trash2,
  XCircle,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import TechnicianBottomNav from "../../components/technician/TechnicianBottomNav";
import {
  SERVICE_ORDER_STATUS_CLASSES,
  SERVICE_ORDER_STATUS_LABELS,
  TIME_ENTRY_TYPE_LABELS,
  formatClock,
  formatDateTime,
  formatMinutes,
  serviceOrderLabel,
  toDatetimeLocalValue,
} from "../../lib/serviceOrder";

type Part = {
  id?: string;
  name: string;
  description?: string;
  quantity: number;
  estimatedPriceCents: number;
  approval_status?: string;
};

const APPROVAL_LABELS: Record<string, string> = {
  PENDING: "Aguardando cliente",
  APPROVED: "Aprovada pelo cliente",
  REJECTED: "Recusada pelo cliente",
};

export default function TechnicianServiceOrderPage() {
  const { ticketId = "" } = useParams();
  const [ticket, setTicket] = useState<any>(null);
  const [order, setOrder] = useState<any>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [timeEntries, setTimeEntries] = useState<any[]>([]);
  const [totalMinutes, setTotalMinutes] = useState(0);
  const [openEntry, setOpenEntry] = useState<any>(null);
  const [form, setForm] = useState({
    problem: "",
    diagnosis: "",
    servicePerformed: "",
    materials: "",
    notes: "",
    travelKm: "",
    travelCostCents: "",
    status: "DRAFT",
  });
  const [manual, setManual] = useState({
    startedAt: "",
    endedAt: "",
    entryType: "SERVICE",
    notes: "",
    billable: true,
  });
  const [loading, setLoading] = useState(true);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());

  const applyBundle = useCallback((data: any) => {
    setNow(Date.now());
    if (data.ticket) setTicket(data.ticket);
    setOrder(data.order || null);
    setParts(
      (data.parts || []).map((p: any) => ({
        id: p.id,
        name: p.name || "",
        description: p.description || "",
        quantity: Number(p.quantity || 1),
        estimatedPriceCents: Number(p.estimated_price_cents || 0),
        approval_status: p.approval_status,
      })),
    );
    setTimeEntries(data.timeEntries || []);
    setTotalMinutes(Number(data.totalMinutes || 0));
    setOpenEntry(data.openEntry || null);
    if (data.order) {
      setForm({
        problem: data.order.problem || "",
        diagnosis: data.order.diagnosis || "",
        servicePerformed: data.order.service_performed || "",
        materials: data.order.materials || "",
        notes: data.order.notes || "",
        travelKm: data.order.travel_km ?? "",
        travelCostCents: data.order.travel_cost_cents ?? "",
        status: ["DRAFT", "AWAITING_APPROVAL", "APPROVED"].includes(data.order.status)
          ? data.order.status
          : "DRAFT",
      });
    } else if (data.ticket) {
      setForm((current) => ({ ...current, problem: data.ticket.message || "" }));
    }
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await fetch(`/api/technician/service-order/detail?ticketId=${ticketId}`, {
        credentials: "include",
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Falha ao carregar a OS");
      applyBundle(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar a OS");
    } finally {
      setLoading(false);
    }
  }, [ticketId, applyBundle]);

  useEffect(() => {
    void load();
  }, [load]);

  // O apontamento aberto pode vir em openEntry ou apenas na lista (ex.:
  // cronômetro iniciado pelo dashboard antes da OS existir). A OS em
  // execução também conta como cronômetro rodando, com started_at da OS
  // como reserva, para a tela nunca mostrar "parado" com o timer ativo.
  const effectiveOpenEntry = useMemo(
    () => openEntry || timeEntries.find((entry) => !entry.ended_at) || null,
    [openEntry, timeEntries],
  );
  const timerRunning = Boolean(effectiveOpenEntry) || order?.status === "IN_PROGRESS";
  const timerStartedAt = effectiveOpenEntry?.started_at || (order?.status === "IN_PROGRESS" ? order?.started_at : null);

  useEffect(() => {
    if (!timerRunning) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [timerRunning, timerStartedAt]);

  const closedMinutes = useMemo(
    () =>
      timeEntries
        .filter((entry) => entry.ended_at)
        .reduce((sum, entry) => sum + Number(entry.duration_minutes || 0), 0),
    [timeEntries],
  );
  const openSeconds = timerStartedAt
    ? Math.max(0, Math.floor((now - new Date(timerStartedAt).getTime()) / 1000))
    : 0;
  const liveTotalMinutes = closedMinutes + Math.floor(openSeconds / 60);

  const request = async (url: string, body: any, successMessage: string) => {
    setError("");
    setMessage("");
    const r = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || "Falha na operação");
    if (d.order !== undefined || d.timeEntries) applyBundle({ ...d, ticket });
    setMessage(successMessage);
    return d;
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha na operação");
    } finally {
      setBusy("");
    }
  };

  const createOrder = () =>
    run("create", async () => {
      await request(
        "/api/technician/service-order",
        { ticketId, problem: form.problem || ticket?.message || "", status: "DRAFT", parts: [] },
        "OS gerada. Inicie o cronômetro quando começar o atendimento.",
      );
      await load();
    });

  const saveOrder = () =>
    run("save", async () => {
      await request(
        "/api/technician/service-order",
        {
          ticketId,
          problem: form.problem,
          diagnosis: form.diagnosis,
          servicePerformed: form.servicePerformed,
          materials: form.materials,
          notes: form.notes,
          travelKm: form.travelKm === "" ? null : Number(form.travelKm),
          travelCostCents: form.travelCostCents === "" ? null : Number(form.travelCostCents),
          status: order && ["IN_PROGRESS", "PAUSED"].includes(order.status) ? order.status : form.status,
          parts: parts.filter((p) => p.name.trim()),
        },
        "OS salva.",
      );
      await load();
    });

  const orderAction = (action: string) =>
    run(action, async () => {
      const messages: Record<string, string> = {
        START: "Cronômetro iniciado.",
        RESUME: "Atendimento retomado.",
        PAUSE: "Cronômetro pausado.",
        COMPLETE: "OS concluída e chamado finalizado. O cliente já pode avaliar.",
        CANCEL: "OS cancelada.",
      };
      await request(
        "/api/technician/service-order/action",
        {
          ticketId,
          action,
          solution: form.servicePerformed,
          diagnosis: form.diagnosis,
          materials: form.materials,
          notes: form.notes,
        },
        messages[action] || "OS atualizada.",
      );
      await load();
    });

  const addManualEntry = () =>
    run("manual", async () => {
      if (!manual.startedAt || !manual.endedAt) throw Error("Informe o início e o fim do apontamento.");
      await request(
        "/api/technician/time-entry",
        {
          ticketId,
          action: "MANUAL",
          startedAt: new Date(manual.startedAt).toISOString(),
          endedAt: new Date(manual.endedAt).toISOString(),
          entryType: manual.entryType,
          notes: manual.notes,
          billable: manual.billable,
        },
        "Tempo apontado.",
      );
      setManual({ startedAt: "", endedAt: "", entryType: "SERVICE", notes: "", billable: true });
      await load();
    });

  const deleteEntry = (entryId: string) =>
    run(`delete-${entryId}`, async () => {
      await request("/api/technician/time-entry", { action: "DELETE", entryId }, "Apontamento removido.");
      await load();
    });

  const status = order?.status || "";
  const isClosed = ["COMPLETED", "CANCELLED"].includes(status);
  const canEditApprovalStatus = ["DRAFT", "AWAITING_APPROVAL", "APPROVED"].includes(status);

  return (
    <main className="min-h-screen bg-[#F4F8FC] px-5 pb-24 pt-8 text-[#07162B]">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/tecnico/chamados" className="flex items-center gap-2 font-bold">
            <ArrowLeft className="h-4 w-4" /> Chamados
          </Link>
          <Link to="/tecnico/os" className="font-bold text-[#1677FF]">
            Minhas OS
          </Link>
        </div>

        <h1 className="mt-5 text-3xl font-black">
          {order ? serviceOrderLabel(order) : "Ordem de serviço"}
        </h1>
        {ticket && (
          <p className="mt-1 text-slate-600">
            {ticket.subject} · {ticket.name}
            {ticket.company ? ` · ${ticket.company}` : ""}
          </p>
        )}

        {error && (
          <div className="mt-5 flex gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="mt-5 flex gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-green-800">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {loading ? (
          <div className="flex min-h-64 items-center justify-center">
            <Loader2 className="animate-spin" />
          </div>
        ) : !order ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border bg-white p-8 text-center">
            <ClipboardList className="h-12 w-12 text-slate-300" />
            <p className="mt-3 text-lg font-black">Este chamado ainda não tem OS.</p>
            <p className="mt-1 max-w-md text-slate-500">
              Gere a ordem de serviço para registrar diagnóstico, solução, peças e o tempo de atendimento.
            </p>
            <button
              onClick={createOrder}
              disabled={busy === "create"}
              className="mt-5 flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-6 font-bold text-white disabled:opacity-60"
            >
              {busy === "create" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
              Gerar OS
            </button>
          </div>
        ) : (
          <>
            <section className="mt-6 rounded-2xl border bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${SERVICE_ORDER_STATUS_CLASSES[status] || "bg-slate-100"}`}>
                  {SERVICE_ORDER_STATUS_LABELS[status] || status}
                </span>
                <span className="text-sm text-slate-500">
                  Aberta em {formatDateTime(order.opened_at || order.created_at)}
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4 text-center">
                  <p className="flex items-center justify-center gap-1 text-sm font-bold text-slate-500">
                    <Timer className="h-4 w-4" /> Cronômetro
                  </p>
                  <p className="mt-1 text-3xl font-black tabular-nums">{formatClock(openSeconds)}</p>
                  <p className="text-xs font-bold text-slate-500">
                    {timerRunning ? (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-green-800">em andamento</span>
                    ) : (
                      "parado"
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 text-center">
                  <p className="flex items-center justify-center gap-1 text-sm font-bold text-slate-500">
                    <Clock3 className="h-4 w-4" /> Tempo total
                  </p>
                  <p className="mt-1 text-3xl font-black">{formatMinutes(liveTotalMinutes)}</p>
                  <p className="text-xs text-slate-500">{timeEntries.length} apontamento(s)</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 text-center">
                  <p className="text-sm font-bold text-slate-500">Início / conclusão</p>
                  <p className="mt-2 text-sm font-bold">{formatDateTime(order.started_at)}</p>
                  <p className="text-sm text-slate-500">{formatDateTime(order.finished_at)}</p>
                </div>
              </div>

              {!isClosed && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {!timerRunning && (
                    <button
                      onClick={() => orderAction(status === "PAUSED" ? "RESUME" : "START")}
                      disabled={Boolean(busy)}
                      className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 px-4 font-bold text-white disabled:opacity-60 sm:flex-none sm:px-6"
                    >
                      <Play className="h-5 w-5" /> {status === "PAUSED" ? "Retomar" : "Iniciar cronômetro"}
                    </button>
                  )}
                  {timerRunning && (
                    <button
                      onClick={() => orderAction("PAUSE")}
                      disabled={Boolean(busy)}
                      className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 font-bold text-white disabled:opacity-60 sm:flex-none sm:px-6"
                    >
                      <Pause className="h-5 w-5" /> Pausar
                    </button>
                  )}
                  <button
                    onClick={() => orderAction("COMPLETE")}
                    disabled={Boolean(busy)}
                    className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white disabled:opacity-60 sm:flex-none sm:px-6"
                  >
                    <CheckCircle2 className="h-5 w-5" /> Concluir OS
                  </button>
                  {!confirmingCancel ? (
                    <button
                      onClick={() => setConfirmingCancel(true)}
                      disabled={Boolean(busy)}
                      className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-red-300 px-4 font-bold text-red-600 disabled:opacity-60"
                    >
                      <XCircle className="h-5 w-5" /> Cancelar
                    </button>
                  ) : (
                    <span className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmar cancelamento da OS">
                      <span className="text-sm font-bold text-red-700">Cancelar a OS? O chamado continua aberto.</span>
                      <button
                        onClick={() => {
                          setConfirmingCancel(false);
                          orderAction("CANCEL");
                        }}
                        disabled={Boolean(busy)}
                        className="flex min-h-12 items-center gap-2 rounded-xl bg-red-600 px-4 font-bold text-white disabled:opacity-60"
                      >
                        <XCircle className="h-5 w-5" /> Cancelar OS
                      </button>
                      <button
                        onClick={() => setConfirmingCancel(false)}
                        disabled={Boolean(busy)}
                        className="flex min-h-12 items-center rounded-xl border px-4 font-bold disabled:opacity-60"
                      >
                        Voltar
                      </button>
                    </span>
                  )}
                </div>
              )}
              {isClosed && (
                <p className="mt-5 rounded-xl bg-slate-50 p-4 font-bold text-slate-600">
                  {status === "COMPLETED"
                    ? `OS concluída em ${formatDateTime(order.finished_at)} · tempo total ${formatMinutes(totalMinutes)}. O chamado foi finalizado e o cliente pode avaliar.`
                    : "OS cancelada. O chamado continua aberto e uma nova OS pode ser gerada a partir dele."}
                </p>
              )}
            </section>

            <section className="mt-6 rounded-2xl border bg-white p-6">
              <h2 className="text-xl font-black">Apontamentos de tempo</h2>
              {!timeEntries.length ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-slate-500">
                  Nenhum tempo apontado ainda. Use o cronômetro ou lance um período manual abaixo.
                </p>
              ) : (
                <ul className="mt-4 divide-y">
                  {timeEntries.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-bold">
                          {TIME_ENTRY_TYPE_LABELS[entry.entry_type] || entry.entry_type}
                          {entry.source === "MANUAL" ? " · manual" : " · cronômetro"}
                          {!entry.ended_at && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">aberto</span>}
                        </p>
                        <p className="text-sm text-slate-500">
                          {formatDateTime(entry.started_at)} → {entry.ended_at ? formatDateTime(entry.ended_at) : "agora"}
                          {entry.notes ? ` · ${entry.notes}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-black">
                          {entry.ended_at ? formatMinutes(entry.duration_minutes) : formatClock(openSeconds)}
                        </span>
                        {entry.source === "MANUAL" && !isClosed && (
                          <button
                            onClick={() => deleteEntry(entry.id)}
                            disabled={Boolean(busy)}
                            aria-label="Remover apontamento"
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-red-200 text-red-600 disabled:opacity-60"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {!isClosed && (
                <div className="mt-5 rounded-xl border bg-slate-50 p-4">
                  <p className="font-black">Lançamento manual</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1 text-sm font-bold text-slate-600">
                      Início
                      <input
                        type="datetime-local"
                        value={manual.startedAt}
                        onChange={(e) => setManual({ ...manual, startedAt: e.target.value })}
                        className="min-h-12 rounded-xl border bg-white p-3 font-normal text-[#07162B]"
                      />
                    </label>
                    <label className="grid gap-1 text-sm font-bold text-slate-600">
                      Fim
                      <input
                        type="datetime-local"
                        value={manual.endedAt}
                        onChange={(e) => setManual({ ...manual, endedAt: e.target.value })}
                        className="min-h-12 rounded-xl border bg-white p-3 font-normal text-[#07162B]"
                      />
                    </label>
                    <label className="grid gap-1 text-sm font-bold text-slate-600">
                      Tipo
                      <select
                        value={manual.entryType}
                        onChange={(e) => setManual({ ...manual, entryType: e.target.value })}
                        className="min-h-12 rounded-xl border bg-white p-3 font-normal text-[#07162B]"
                      >
                        <option value="SERVICE">Serviço</option>
                        <option value="TRAVEL">Deslocamento</option>
                        <option value="ADMIN">Administrativo</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-bold text-slate-600">
                      Observação
                      <input
                        value={manual.notes}
                        onChange={(e) => setManual({ ...manual, notes: e.target.value })}
                        placeholder="Ex.: troca do roteador"
                        className="min-h-12 rounded-xl border bg-white p-3 font-normal text-[#07162B]"
                      />
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <label className="flex min-h-11 items-center gap-2 font-bold">
                      <input
                        type="checkbox"
                        checked={manual.billable}
                        onChange={(e) => setManual({ ...manual, billable: e.target.checked })}
                        className="h-5 w-5"
                      />
                      Faturável
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const end = new Date();
                        const start = new Date(end.getTime() - 30 * 60000);
                        setManual({ ...manual, startedAt: toDatetimeLocalValue(start), endedAt: toDatetimeLocalValue(end) });
                      }}
                      className="min-h-11 rounded-xl border bg-white px-4 font-bold"
                    >
                      Últimos 30 min
                    </button>
                    <button
                      onClick={addManualEntry}
                      disabled={busy === "manual"}
                      className="flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" /> Apontar tempo
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="mt-6 grid gap-4 rounded-2xl border bg-white p-6">
              <h2 className="text-xl font-black">Dados do atendimento</h2>
              <label className="grid gap-1 font-bold text-slate-600">
                Problema relatado
                <textarea
                  value={form.problem}
                  onChange={(e) => setForm({ ...form, problem: e.target.value })}
                  rows={3}
                  disabled={isClosed}
                  className="rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                />
              </label>
              <label className="grid gap-1 font-bold text-slate-600">
                Diagnóstico
                <textarea
                  value={form.diagnosis}
                  onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
                  rows={3}
                  disabled={isClosed}
                  placeholder="O que foi identificado na análise"
                  className="rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                />
              </label>
              <label className="grid gap-1 font-bold text-slate-600">
                Solução / serviço realizado <span className="text-red-600">(obrigatório para concluir)</span>
                <textarea
                  value={form.servicePerformed}
                  onChange={(e) => setForm({ ...form, servicePerformed: e.target.value })}
                  rows={3}
                  disabled={isClosed}
                  placeholder="O que foi feito para resolver"
                  className="rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                />
              </label>
              <label className="grid gap-1 font-bold text-slate-600">
                Materiais utilizados
                <textarea
                  value={form.materials}
                  onChange={(e) => setForm({ ...form, materials: e.target.value })}
                  rows={2}
                  disabled={isClosed}
                  placeholder="Ex.: cabo de rede 3m, conector RJ45"
                  className="rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 font-bold text-slate-600">
                  Deslocamento (km)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={form.travelKm}
                    onChange={(e) => setForm({ ...form, travelKm: e.target.value })}
                    disabled={isClosed}
                    className="min-h-12 rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                  />
                </label>
                <label className="grid gap-1 font-bold text-slate-600">
                  Custo de deslocamento (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.travelCostCents === "" ? "" : Number(form.travelCostCents) / 100}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        travelCostCents: e.target.value === "" ? "" : String(Math.round(Number(e.target.value) * 100)),
                      })
                    }
                    disabled={isClosed}
                    className="min-h-12 rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                  />
                </label>
              </div>
              <label className="grid gap-1 font-bold text-slate-600">
                Observações
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={2}
                  disabled={isClosed}
                  className="rounded-xl border p-3 font-normal text-[#07162B] disabled:bg-slate-50"
                />
              </label>
              {canEditApprovalStatus && (
                <label className="grid gap-1 font-bold text-slate-600">
                  Situação da OS
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="min-h-12 rounded-xl border p-3 font-normal text-[#07162B]"
                  >
                    <option value="DRAFT">Aberta</option>
                    <option value="AWAITING_APPROVAL">Aguardando aprovação do cliente</option>
                    <option value="APPROVED">Aprovada</option>
                  </select>
                </label>
              )}

              <h3 className="mt-2 text-lg font-black">Peças e materiais</h3>
              {!parts.length && <p className="text-slate-500">Nenhuma peça registrada.</p>}
              {parts.map((part, i) => (
                <div key={part.id || `new-${i}`} className="grid gap-2 rounded-xl border bg-slate-50 p-3 sm:grid-cols-[1fr_90px_130px_auto]">
                  <input
                    placeholder="Peça"
                    value={part.name}
                    disabled={isClosed}
                    onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    className="min-h-11 rounded-xl border bg-white p-3 disabled:bg-slate-50"
                  />
                  <input
                    type="number"
                    min="1"
                    aria-label="Quantidade"
                    value={part.quantity}
                    disabled={isClosed}
                    onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))}
                    className="min-h-11 rounded-xl border bg-white p-3 disabled:bg-slate-50"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label="Valor em reais"
                    placeholder="R$"
                    value={part.estimatedPriceCents ? part.estimatedPriceCents / 100 : ""}
                    disabled={isClosed}
                    onChange={(e) =>
                      setParts(parts.map((x, j) => (j === i ? { ...x, estimatedPriceCents: Math.round(Number(e.target.value || 0) * 100) } : x)))
                    }
                    className="min-h-11 rounded-xl border bg-white p-3 disabled:bg-slate-50"
                  />
                  {!isClosed && part.approval_status !== "APPROVED" ? (
                    <button
                      type="button"
                      aria-label="Remover peça"
                      onClick={() => setParts(parts.filter((_, j) => j !== i))}
                      className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-red-200 bg-white text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : (
                    <span className="flex items-center text-xs font-bold text-slate-500">
                      {APPROVAL_LABELS[part.approval_status || "PENDING"] || ""}
                    </span>
                  )}
                  {part.approval_status && (
                    <span className="text-xs font-bold text-slate-500 sm:col-span-4">
                      {APPROVAL_LABELS[part.approval_status] || part.approval_status}
                    </span>
                  )}
                </div>
              ))}
              {!isClosed && (
                <button
                  type="button"
                  onClick={() => setParts([...parts, { name: "", quantity: 1, estimatedPriceCents: 0 }])}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl border font-bold"
                >
                  <Plus className="h-4 w-4" /> Adicionar peça
                </button>
              )}

              {!isClosed && (
                <button
                  onClick={saveOrder}
                  disabled={busy === "save"}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] font-bold text-white disabled:opacity-60"
                >
                  {busy === "save" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
                  Salvar OS
                </button>
              )}
            </section>
          </>
        )}
      </div>
      <TechnicianBottomNav />
    </main>
  );
}
