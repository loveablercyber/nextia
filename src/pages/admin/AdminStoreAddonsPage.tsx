import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  PowerOff,
  Search,
  Sparkles,
  UserSearch,
  X,
  XCircle,
} from "lucide-react";
import { requestJson } from "../../lib/appData";
import AdminServiceQueue from "../../components/admin/AdminServiceQueue";

interface StoreAddon {
  code: string;
  name: string;
  description: string;
  amountCents: number;
  costCents: number;
  billingCycle: string;
  active: boolean;
  sortOrder: number;
  iconName: string;
}

interface AddonForm {
  code: string;
  name: string;
  description: string;
  amount: string;
  cost: string;
  billingCycle: string;
  iconName: string;
  sortOrder: string;
  active: boolean;
}

interface ClientAddon {
  id: string;
  addonCode: string;
  addonName: string;
  billingCycle: string;
  amountCents: number;
  status: string;
  startedAt?: string | null;
  pausedAt?: string | null;
  cancelledAt?: string | null;
  createdAt?: string;
}

interface ClientAddonsResponse {
  client: { id: string; name: string; email: string };
  addons: ClientAddon[];
  contract?: {
    planName?: string;
    plan_name?: string;
    monthlyCents?: number;
    monthly_amount_cents?: number;
    contractMonthlyCents?: number;
    status?: string;
  } | null;
}

const CYCLE_OPTIONS = [
  { value: "monthly", label: "Mensal" },
  { value: "one_time", label: "Único (uma vez)" },
];

const CYCLE_LABELS: Record<string, string> = {
  monthly: "Mensal",
  mensal: "Mensal",
  one_time: "Único",
  unico: "Único",
  "único": "Único",
  once: "Único",
};

const CLIENT_ADDON_STATUS: Record<string, { label: string; className: string }> = {
  active: { label: "Ativo", className: "bg-green-100 text-green-800" },
  ativo: { label: "Ativo", className: "bg-green-100 text-green-800" },
  paused: { label: "Pausado", className: "bg-amber-100 text-amber-800" },
  pausado: { label: "Pausado", className: "bg-amber-100 text-amber-800" },
  cancelled: { label: "Cancelado", className: "bg-red-100 text-red-700" },
  canceled: { label: "Cancelado", className: "bg-red-100 text-red-700" },
  cancelado: { label: "Cancelado", className: "bg-red-100 text-red-700" },
  pendente: { label: "Pendente", className: "bg-blue-100 text-blue-800" },
  pending: { label: "Pendente", className: "bg-blue-100 text-blue-800" },
};

const MIN_MARGIN_PERCENT = 25;

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatMoney(cents?: number | null) {
  return money.format(Number(cents || 0) / 100);
}

function centsToInput(cents?: number | null) {
  return (Number(cents || 0) / 100).toFixed(2).replace(".", ",");
}

function parseBRLToCents(value: string): number | null {
  const cleaned = value.replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return null;
  let normalized = cleaned;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Margem como % do preço de venda (mesma convenção da página de produtos). */
function marginPercentOfSale(amountCents: number, costCents: number) {
  if (!amountCents) return 0;
  return ((amountCents - costCents) / amountCents) * 100;
}

function formatPercent(value: number) {
  return `${value.toFixed(1).replace(".", ",")}%`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function isMonthlyCycle(cycle: string) {
  return ["monthly", "mensal"].includes(String(cycle || "").toLowerCase());
}

const emptyForm: AddonForm = {
  code: "",
  name: "",
  description: "",
  amount: "",
  cost: "",
  billingCycle: "monthly",
  iconName: "",
  sortOrder: "0",
  active: true,
};

export default function AdminStoreAddonsPage() {
  const [addons, setAddons] = useState<StoreAddon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<AddonForm>(emptyForm);
  const [codeTouched, setCodeTouched] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [toggleConfirmCode, setToggleConfirmCode] = useState<string | null>(null);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  // Add-ons por cliente
  const [clientQuery, setClientQuery] = useState("");
  const [clientLoading, setClientLoading] = useState(false);
  const [clientError, setClientError] = useState("");
  const [clientSuccess, setClientSuccess] = useState("");
  const [clientData, setClientData] = useState<ClientAddonsResponse | null>(null);
  const [clientAction, setClientAction] = useState<{ addonId: string; action: "pause" | "resume" | "cancel" } | null>(null);
  const [clientActingId, setClientActingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await requestJson<{ addons: StoreAddon[] }>("/api/admin/store/addons");
      setAddons([...(data.addons || [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os add-ons da loja.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return addons;
    return addons.filter((addon) =>
      [addon.name, addon.code, addon.description].filter(Boolean).join(" ").toLowerCase().includes(term),
    );
  }, [addons, search]);

  const activeAddons = useMemo(() => addons.filter((addon) => addon.active), [addons]);
  const monthlyPotentialCents = useMemo(
    () =>
      activeAddons
        .filter((addon) => isMonthlyCycle(addon.billingCycle))
        .reduce((sum, addon) => sum + Number(addon.amountCents || 0), 0),
    [activeAddons],
  );

  const formAmountCents = parseBRLToCents(form.amount) ?? 0;
  const formCostCents = parseBRLToCents(form.cost) ?? 0;
  const formMarginCents = formAmountCents - formCostCents;
  const formMarginPct = marginPercentOfSale(formAmountCents, formCostCents);
  const formBelowMinMargin = formAmountCents > 0 && formMarginPct < MIN_MARGIN_PERCENT;

  const openCreate = () => {
    setEditingCode(null);
    setForm({ ...emptyForm, sortOrder: String(addons.length) });
    setCodeTouched(false);
    setFormErrors([]);
    setFormOpen(true);
  };

  const openEdit = (addon: StoreAddon) => {
    setEditingCode(addon.code);
    setForm({
      code: addon.code || "",
      name: addon.name || "",
      description: addon.description || "",
      amount: centsToInput(addon.amountCents),
      cost: centsToInput(addon.costCents),
      billingCycle: isMonthlyCycle(addon.billingCycle) ? "monthly" : "one_time",
      iconName: addon.iconName || "",
      sortOrder: String(addon.sortOrder ?? 0),
      active: addon.active !== false,
    });
    setCodeTouched(true);
    setFormErrors([]);
    setFormOpen(true);
  };

  const updateForm = (patch: Partial<AddonForm>) => {
    setForm((current) => {
      const next = { ...current, ...patch };
      if (patch.name !== undefined && !editingCode && !codeTouched) {
        next.code = slugify(patch.name);
      }
      return next;
    });
  };

  const validateForm = (): string[] => {
    const errors: string[] = [];
    if (!form.name.trim()) errors.push("Informe o nome do add-on.");
    if (!editingCode) {
      const code = form.code.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) {
        errors.push("O código deve ser kebab-case: só letras minúsculas, números e hífens (ex.: agenda-avancada).");
      } else if (addons.some((addon) => addon.code === code)) {
        errors.push(`Já existe um add-on com o código "${code}". Escolha outro.`);
      }
    }
    const amount = parseBRLToCents(form.amount);
    if (amount === null || amount <= 0) errors.push("Informe um preço válido, maior que zero.");
    if (parseBRLToCents(form.cost) === null) errors.push("Informe o custo (use 0,00 se não houver custo).");
    const order = Number(form.sortOrder);
    if (!Number.isInteger(order) || order < 0) errors.push("A ordem de exibição deve ser um número inteiro (0 ou mais).");
    return errors;
  };

  const saveAddon = async () => {
    const errors = validateForm();
    setFormErrors(errors);
    if (errors.length) return;
    setSaving(true);
    setError("");
    setSuccess("");
    const basePayload = {
      name: form.name.trim(),
      description: form.description.trim(),
      amountCents: parseBRLToCents(form.amount) ?? 0,
      costCents: parseBRLToCents(form.cost) ?? 0,
      billingCycle: form.billingCycle,
      active: form.active,
      sortOrder: Number(form.sortOrder),
      iconName: form.iconName.trim(),
    };
    try {
      const data = editingCode
        ? await requestJson<{ addon?: StoreAddon }>(`/api/admin/store/addons/${encodeURIComponent(editingCode)}`, {
            method: "PUT",
            body: JSON.stringify(basePayload),
          })
        : await requestJson<{ addon?: StoreAddon }>("/api/admin/store/addons", {
            method: "POST",
            body: JSON.stringify({ code: form.code.trim(), ...basePayload }),
          });
      if (data.addon) {
        const saved = data.addon;
        setAddons((current) => {
          const next = editingCode
            ? current.map((addon) => (addon.code === saved.code ? saved : addon))
            : [...current, saved];
          return next.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        });
        setSuccess(editingCode ? `Add-on "${saved.name}" atualizado.` : `Add-on "${saved.name}" criado.`);
      } else {
        await load();
        setSuccess(editingCode ? "Add-on atualizado." : "Add-on criado.");
      }
      setFormOpen(false);
    } catch (e) {
      // Inclui o bloqueio do Margin Guard (preço abaixo de custo + margem mínima).
      setFormErrors([e instanceof Error ? e.message : "Não foi possível salvar o add-on. Tente novamente."]);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (addon: StoreAddon) => {
    setTogglingCode(addon.code);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ addon?: StoreAddon }>(
        `/api/admin/store/addons/${encodeURIComponent(addon.code)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            name: addon.name,
            description: addon.description,
            amountCents: addon.amountCents,
            costCents: addon.costCents,
            billingCycle: addon.billingCycle,
            active: !addon.active,
            sortOrder: addon.sortOrder,
            iconName: addon.iconName,
          }),
        },
      );
      const updated = data.addon || { ...addon, active: !addon.active };
      setAddons((current) => current.map((item) => (item.code === updated.code ? updated : item)));
      setSuccess(updated.active ? `"${updated.name}" está ativo na loja.` : `"${updated.name}" foi pausado.`);
      setToggleConfirmCode(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível alterar o status do add-on.");
    } finally {
      setTogglingCode(null);
    }
  };

  // ---------- Add-ons por cliente ----------

  const searchClient = async () => {
    const query = clientQuery.trim();
    if (!query) {
      setClientError("Digite o e-mail ou o ID do cliente para buscar.");
      return;
    }
    setClientLoading(true);
    setClientError("");
    setClientSuccess("");
    setClientAction(null);
    try {
      const param = query.includes("@")
        ? `email=${encodeURIComponent(query)}`
        : `userId=${encodeURIComponent(query)}`;
      const data = await requestJson<ClientAddonsResponse>(`/api/admin/store/client-addons?${param}`);
      setClientData({ ...data, addons: data.addons || [] });
    } catch (e) {
      setClientData(null);
      setClientError(e instanceof Error ? e.message : "Não foi possível buscar os add-ons deste cliente.");
    } finally {
      setClientLoading(false);
    }
  };

  const runClientAction = async (addon: ClientAddon, action: "pause" | "resume" | "cancel") => {
    setClientActingId(addon.id);
    setClientError("");
    setClientSuccess("");
    try {
      const data = await requestJson<{
        addon?: ClientAddon;
        contract?: ClientAddonsResponse["contract"];
        contractMonthlyCents?: number;
      }>(`/api/admin/store/client-addons/${addon.id}/${action}`, { method: "POST" });
      const actionLabel =
        action === "pause" ? "pausado" : action === "resume" ? "retomado" : "cancelado";
      setClientSuccess(`Add-on "${addon.addonName}" ${actionLabel} para ${clientData?.client.name || "o cliente"}.`);
      setClientAction(null);
      // Recarrega do servidor para refletir estado e contrato atualizados.
      const query = clientQuery.trim();
      const param = query.includes("@")
        ? `email=${encodeURIComponent(query)}`
        : `userId=${encodeURIComponent(clientData?.client.id || query)}`;
      try {
        const refreshed = await requestJson<ClientAddonsResponse>(`/api/admin/store/client-addons?${param}`);
        setClientData({ ...refreshed, addons: refreshed.addons || [] });
      } catch {
        if (data.addon) {
          setClientData((current) =>
            current
              ? {
                  ...current,
                  addons: current.addons.map((item) => (item.id === data.addon!.id ? data.addon! : item)),
                  contract: data.contract ?? current.contract,
                }
              : current,
          );
        }
      }
    } catch (e) {
      setClientError(e instanceof Error ? e.message : "Não foi possível concluir a ação neste add-on.");
    } finally {
      setClientActingId(null);
    }
  };

  const contractMonthlyCents = clientData?.contract
    ? Number(
        clientData.contract.contractMonthlyCents ??
          clientData.contract.monthlyCents ??
          clientData.contract.monthly_amount_cents ??
          0,
      )
    : null;
  const contractPlanName = clientData?.contract?.planName || clientData?.contract?.plan_name || "";

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black">Add-ons da Loja</h1>
          <p className="mt-1 text-slate-500">
            Recursos extras que o cliente ativa no site dele (agenda avançada, loja virtual…), com preço, custo e margem.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white shadow-sm hover:bg-blue-600"
        >
          <Plus className="h-5 w-5" /> Novo add-on
        </button>
      </div>

      <AdminServiceQueue />

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border bg-white p-5">
          <p className="text-sm font-bold text-slate-500">Add-ons ativos</p>
          <p className="mt-1 text-3xl font-black">{activeAddons.length}</p>
          <p className="mt-1 text-sm text-slate-500">de {addons.length} cadastrados</p>
        </div>
        <div className="rounded-2xl border bg-white p-5">
          <p className="text-sm font-bold text-slate-500">Receita mensal potencial</p>
          <p className="mt-1 text-3xl font-black">{formatMoney(monthlyPotentialCents)}<span className="text-base font-bold text-slate-500">/mês</span></p>
          <p className="mt-1 text-sm text-slate-500">Soma dos add-ons mensais ativos (se um cliente ativar todos).</p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border bg-white p-4">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou código…"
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
          <Loader2 className="animate-spin" /> Carregando add-ons…
        </div>
      ) : !shown.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <Sparkles className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Nenhum add-on encontrado.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {addons.length
              ? "Ajuste a busca para ampliar o filtro."
              : "A loja ainda não tem add-ons. Cadastre o primeiro com o botão Novo add-on."}
          </p>
          {!addons.length && (
            <button
              onClick={openCreate}
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white"
            >
              <Plus className="h-5 w-5" /> Cadastrar primeiro add-on
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-4">Add-on</th>
                  <th className="p-4">Preço</th>
                  <th className="p-4">Custo</th>
                  <th className="p-4">Margem</th>
                  <th className="p-4">Ciclo</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((addon) => {
                  const marginCents = addon.amountCents - addon.costCents;
                  const marginPct = marginPercentOfSale(addon.amountCents, addon.costCents);
                  const lowMargin = addon.amountCents > 0 && marginPct < MIN_MARGIN_PERCENT;
                  const confirming = toggleConfirmCode === addon.code;
                  return (
                    <tr key={addon.code} className={addon.active ? undefined : "bg-slate-50/70 text-slate-500"}>
                      <td className="p-4">
                        <p className="font-black text-slate-900">{addon.name}</p>
                        <p className="font-mono text-xs text-slate-500">{addon.code}</p>
                        {addon.description && (
                          <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500">{addon.description}</p>
                        )}
                      </td>
                      <td className="p-4 font-bold">
                        {formatMoney(addon.amountCents)}
                        {isMonthlyCycle(addon.billingCycle) && <span className="text-xs text-slate-500">/mês</span>}
                      </td>
                      <td className="p-4">{formatMoney(addon.costCents)}</td>
                      <td className="p-4">
                        <span className={`font-bold ${marginCents < 0 ? "text-red-600" : lowMargin ? "text-amber-700" : "text-emerald-700"}`}>
                          {formatMoney(marginCents)}
                        </span>
                        <span className="block text-xs text-slate-500">{formatPercent(marginPct)} da venda</span>
                        {lowMargin && (
                          <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            abaixo de {MIN_MARGIN_PERCENT}%
                          </span>
                        )}
                      </td>
                      <td className="p-4">{CYCLE_LABELS[String(addon.billingCycle || "").toLowerCase()] || addon.billingCycle}</td>
                      <td className="p-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            addon.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {addon.active ? "Ativo" : "Pausado"}
                        </span>
                      </td>
                      <td className="p-4">
                        {confirming ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">
                              {addon.active ? "Pausar este add-on?" : "Reativar este add-on?"}
                            </span>
                            <button
                              onClick={() => void toggleActive(addon)}
                              disabled={togglingCode === addon.code}
                              className="min-h-10 rounded-lg bg-[#1677FF] px-3 text-xs font-bold text-white disabled:opacity-60"
                            >
                              {togglingCode === addon.code ? "Salvando…" : "Sim, confirmar"}
                            </button>
                            <button
                              onClick={() => setToggleConfirmCode(null)}
                              className="min-h-10 rounded-lg border px-3 text-xs font-bold"
                            >
                              Voltar
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => openEdit(addon)}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50"
                            >
                              <Pencil className="h-4 w-4" /> Editar
                            </button>
                            <button
                              onClick={() => setToggleConfirmCode(addon.code)}
                              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
                                addon.active
                                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                  : "bg-green-100 text-green-800 hover:bg-green-200"
                              }`}
                            >
                              {addon.active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                              {addon.active ? "Pausar" : "Ativar"}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add-ons por cliente */}
      <section className="mt-10 rounded-2xl border bg-white p-5" aria-label="Add-ons por cliente">
        <h2 className="flex items-center gap-2 text-xl font-black">
          <UserSearch className="h-5 w-5 text-[#1677FF]" /> Add-ons por cliente
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Busque um cliente para ver os add-ons dele e pausar, retomar ou cancelar quando ele pedir.
        </p>
        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void searchClient();
          }}
        >
          <label className="flex min-h-12 flex-1 items-center gap-2 rounded-xl border px-3">
            <Search className="h-5 w-5 shrink-0 text-slate-400" />
            <input
              value={clientQuery}
              onChange={(e) => setClientQuery(e.target.value)}
              placeholder="E-mail ou ID do cliente…"
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={clientLoading}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white disabled:opacity-60"
          >
            {clientLoading && <Loader2 className="h-5 w-5 animate-spin" />} Buscar cliente
          </button>
        </form>

        {clientError && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {clientError}
          </p>
        )}
        {clientSuccess && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> {clientSuccess}
          </p>
        )}

        {clientData && (
          <div className="mt-5">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-slate-50 p-4">
              <div>
                <p className="font-black">{clientData.client.name}</p>
                <p className="text-sm text-slate-500">
                  {clientData.client.email} · ID {clientData.client.id}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-slate-500">Contrato atual</p>
                <p className="font-black">
                  {contractPlanName ? `Plano ${contractPlanName}` : "Sem plano informado"}
                  {contractMonthlyCents !== null && contractMonthlyCents > 0
                    ? ` · ${formatMoney(contractMonthlyCents)}/mês`
                    : ""}
                </p>
                {clientData.contract?.status && (
                  <p className="text-xs text-slate-500">Status: {clientData.contract.status}</p>
                )}
              </div>
            </div>

            {!clientData.addons.length ? (
              <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-slate-600">
                Este cliente ainda não tem add-ons. Ele pode ativar pelo painel dele, em Meus Serviços.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Add-on</th>
                      <th className="py-2 pr-3">Preço</th>
                      <th className="py-2 pr-3">Estado</th>
                      <th className="py-2 pr-3">Desde</th>
                      <th className="py-2">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {clientData.addons.map((addon) => {
                      const status = CLIENT_ADDON_STATUS[String(addon.status || "").toLowerCase()] || {
                        label: addon.status,
                        className: "bg-slate-100 text-slate-700",
                      };
                      const normalizedStatus = String(addon.status || "").toLowerCase();
                      const isActive = ["active", "ativo"].includes(normalizedStatus);
                      const isPaused = ["paused", "pausado"].includes(normalizedStatus);
                      const isCancelled = ["cancelled", "canceled", "cancelado"].includes(normalizedStatus);
                      const pending = clientAction?.addonId === addon.id ? clientAction : null;
                      return (
                        <tr key={addon.id}>
                          <td className="py-3 pr-3">
                            <p className="font-bold text-slate-900">{addon.addonName}</p>
                            <p className="font-mono text-xs text-slate-500">{addon.addonCode}</p>
                          </td>
                          <td className="py-3 pr-3 font-bold">
                            {formatMoney(addon.amountCents)}
                            {isMonthlyCycle(addon.billingCycle) && <span className="text-xs text-slate-500">/mês</span>}
                          </td>
                          <td className="py-3 pr-3">
                            <span className={`rounded-full px-3 py-1 text-xs font-bold ${status.className}`}>
                              {status.label}
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-slate-600">
                            {formatDate(addon.startedAt || addon.createdAt)}
                          </td>
                          <td className="py-3">
                            {pending ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-slate-700">
                                  {pending.action === "pause" && "Pausar este add-on?"}
                                  {pending.action === "resume" && "Retomar este add-on?"}
                                  {pending.action === "cancel" &&
                                    "Cancelar? Ele sai da próxima mensalidade do cliente."}
                                </span>
                                <button
                                  onClick={() => void runClientAction(addon, pending.action)}
                                  disabled={clientActingId === addon.id}
                                  className={`min-h-9 rounded-lg px-3 text-xs font-bold text-white disabled:opacity-60 ${
                                    pending.action === "cancel" ? "bg-red-600" : "bg-[#1677FF]"
                                  }`}
                                >
                                  {clientActingId === addon.id ? "Salvando…" : "Sim, confirmar"}
                                </button>
                                <button
                                  onClick={() => setClientAction(null)}
                                  className="min-h-9 rounded-lg border px-3 text-xs font-bold"
                                >
                                  Voltar
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {isActive && (
                                  <button
                                    onClick={() => setClientAction({ addonId: addon.id, action: "pause" })}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-100 px-3 text-xs font-bold text-amber-800 hover:bg-amber-200"
                                  >
                                    <Pause className="h-3.5 w-3.5" /> Pausar
                                  </button>
                                )}
                                {isPaused && (
                                  <button
                                    onClick={() => setClientAction({ addonId: addon.id, action: "resume" })}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-green-100 px-3 text-xs font-bold text-green-800 hover:bg-green-200"
                                  >
                                    <Play className="h-3.5 w-3.5" /> Retomar
                                  </button>
                                )}
                                {!isCancelled && (
                                  <button
                                    onClick={() => setClientAction({ addonId: addon.id, action: "cancel" })}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100"
                                  >
                                    <XCircle className="h-3.5 w-3.5" /> Cancelar
                                  </button>
                                )}
                                {isCancelled && <span className="text-xs text-slate-400">Sem ações</span>}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black">{editingCode ? "Editar add-on" : "Novo add-on"}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  O servidor bloqueia preços com margem abaixo de {MIN_MARGIN_PERCENT}% (Margin Guard).
                </p>
              </div>
              <button
                onClick={() => setFormOpen(false)}
                aria-label="Fechar formulário"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formErrors.length > 0 && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
                <p className="font-bold">Confira antes de salvar:</p>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {formErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Nome do add-on *</span>
                <input
                  value={form.name}
                  onChange={(e) => updateForm({ name: e.target.value })}
                  placeholder="Ex.: Agenda Avançada"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Código (slug)</span>
                <input
                  value={form.code}
                  onChange={(e) => {
                    setCodeTouched(true);
                    updateForm({ code: e.target.value });
                  }}
                  disabled={Boolean(editingCode)}
                  placeholder="agenda-avancada"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF] disabled:bg-slate-100"
                />
                {editingCode && (
                  <span className="mt-1 block text-xs text-slate-500">O código não muda depois de criado.</span>
                )}
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Descrição</span>
                <textarea
                  value={form.description}
                  onChange={(e) => updateForm({ description: e.target.value })}
                  rows={3}
                  placeholder="O que o cliente ganha com este add-on…"
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Preço (R$) *</span>
                <input
                  value={form.amount}
                  onChange={(e) => updateForm({ amount: e.target.value })}
                  inputMode="decimal"
                  placeholder="19,90"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Custo (R$) *</span>
                <input
                  value={form.cost}
                  onChange={(e) => updateForm({ cost: e.target.value })}
                  inputMode="decimal"
                  placeholder="5,00"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <div
                className={`rounded-xl border p-4 sm:col-span-2 ${
                  formBelowMinMargin ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"
                }`}
                aria-live="polite"
              >
                <p className="text-sm font-bold text-slate-600">Margem (preço − custo)</p>
                <p className={`mt-1 text-2xl font-black ${formMarginCents < 0 ? "text-red-700" : "text-emerald-800"}`}>
                  {formatMoney(formMarginCents)}
                  <span className="ml-2 text-base font-bold">({formatPercent(formMarginPct)} do preço)</span>
                </p>
                {formBelowMinMargin && (
                  <p className="mt-1 text-sm font-bold text-amber-800">
                    Atenção: margem abaixo de {MIN_MARGIN_PERCENT}%. O Margin Guard do servidor vai bloquear o
                    salvamento — aumente o preço ou reduza o custo.
                  </p>
                )}
              </div>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Ciclo de cobrança</span>
                <select
                  value={form.billingCycle}
                  onChange={(e) => updateForm({ billingCycle: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  {CYCLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Ícone (nome)</span>
                <input
                  value={form.iconName}
                  onChange={(e) => updateForm({ iconName: e.target.value })}
                  placeholder="Ex.: calendar, shopping-bag"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Ordem de exibição</span>
                <input
                  value={form.sortOrder}
                  onChange={(e) => updateForm({ sortOrder: e.target.value })}
                  inputMode="numeric"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="flex min-h-12 items-center gap-3 self-end rounded-xl border px-3">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => updateForm({ active: e.target.checked })}
                  className="h-5 w-5"
                />
                <span className="font-bold">Add-on ativo na loja</span>
              </label>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button onClick={() => setFormOpen(false)} className="min-h-12 rounded-xl border px-5 font-bold">
                Cancelar
              </button>
              <button
                onClick={() => void saveAddon()}
                disabled={saving}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-6 font-bold text-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-5 w-5 animate-spin" />}
                {editingCode ? "Salvar alterações" : "Criar add-on"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
