import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Pencil, Plus, Power, PowerOff, Star, X } from "lucide-react";
import { requestJson } from "../../lib/appData";
import { formatBRL } from "../../data/storeCatalog";
import { OWN_SERVICE_CATEGORY_LABELS, type OwnServiceData } from "../../data/ownServices";

interface Metrics {
  ordersByStatus: Record<string, { total: number; revenueCents: number }>;
  subscriptionsByStatus: Record<string, number>;
  paidRevenueCents?: number;
  paidOrders?: number;
  mrrCents?: number;
  cyclesByStatus?: Record<string, number>;
  overdueOrders?: number;
}

interface ServiceForm {
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  description: string;
  photoUrl: string;
  icon: string;
  badge: string;
  billingType: string;
  price: string;
  monthly: string;
  oneTimePrice: string;
  oneTimeLabel: string;
  timeCost: string;
  monthlyTimeCost: string;
  oneTimeTimeCost: string;
  minMargin: string;
  mpFee: string;
  deliveryDays: string;
  adjustments: string;
  previewKind: string;
  benefits: string;
  monthlyIncludes: string;
  flowSteps: string;
  briefingSchema: string;
  addonCode: string;
  requiresSite: boolean;
  active: boolean;
  sortOrder: string;
}

const CATEGORY_OPTIONS = Object.entries(OWN_SERVICE_CATEGORY_LABELS).map(([value, label]) => ({ value, label }));

const PREVIEW_KINDS = [
  "posts-grid", "social-plan", "reels", "covers", "thumbnails", "whatsapp-catalog", "bot-chat",
  "promo-texts", "price-table", "menu", "identity", "ad-creatives", "google-card", "seo-report",
  "reviews", "campaign-page", "storefront", "speed-report", "ai-chat", "reminders", "video-ad",
  "finance-sheet", "generic",
];

const ICON_OPTIONS = [
  "share-2", "clapperboard", "layout-grid", "youtube", "message-circle", "bot", "megaphone",
  "list", "qr-code", "palette", "star", "search", "rocket", "shopping-bag", "gauge", "bell-ring",
  "calculator", "package",
];

function centsToInput(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function inputToCents(value: string) {
  const parsed = Number(String(value || "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : NaN;
}

function linesToList(value: string) {
  return value.split("\n").map((entry) => entry.trim()).filter(Boolean);
}

function emptyForm(): ServiceForm {
  return {
    slug: "", name: "", category: "redes-sociais", shortDescription: "", description: "",
    photoUrl: "/loja/premium.jpg", icon: "package", badge: "", billingType: "one_time",
    price: "", monthly: "", oneTimePrice: "", oneTimeLabel: "", timeCost: "", monthlyTimeCost: "",
    oneTimeTimeCost: "", minMargin: "25", mpFee: "4,99", deliveryDays: "5", adjustments: "2",
    previewKind: "generic", benefits: "", monthlyIncludes: "", flowSteps: "", briefingSchema: "",
    addonCode: "", requiresSite: false, active: true, sortOrder: "230",
  };
}

function formFromService(service: OwnServiceData): ServiceForm {
  return {
    slug: service.slug,
    name: service.name,
    category: service.category,
    shortDescription: service.shortDescription,
    description: service.description,
    photoUrl: service.photoUrl,
    icon: service.icon,
    badge: service.badge || "",
    billingType: service.billingType,
    price: centsToInput(service.priceCents),
    monthly: centsToInput(service.monthlyCents),
    oneTimePrice: centsToInput(service.oneTimePriceCents),
    oneTimeLabel: service.oneTimeLabel || "",
    timeCost: centsToInput(service.timeCostCents || 0),
    monthlyTimeCost: centsToInput(service.monthlyTimeCostCents || 0),
    oneTimeTimeCost: centsToInput(service.oneTimeTimeCostCents || 0),
    minMargin: String(service.minMarginPercent ?? 25).replace(".", ","),
    mpFee: String(service.mpFeePercent ?? 4.99).replace(".", ","),
    deliveryDays: String(service.deliveryDays),
    adjustments: String(service.adjustmentsIncluded),
    previewKind: service.previewKind,
    benefits: service.benefits.join("\n"),
    monthlyIncludes: service.monthlyIncludes.join("\n"),
    flowSteps: service.flowSteps.join("\n"),
    briefingSchema: JSON.stringify(service.briefingSchema, null, 2),
    addonCode: service.addonCode || "",
    requiresSite: service.requiresSite === true,
    active: service.active !== false,
    sortOrder: String(service.sortOrder ?? 0),
  };
}

export default function AdminOwnServicesPage() {
  const [services, setServices] = useState<OwnServiceData[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState<OwnServiceData | "new" | null>(null);
  const [form, setForm] = useState<ServiceForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await requestJson<{ services: OwnServiceData[]; metrics: Metrics }>("/api/admin/store/own-services");
      setServices(data.services || []);
      setMetrics(data.metrics || null);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os serviços próprios.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    if (!metrics) return { orders: 0, revenue: 0, activeSubs: 0, mrr: 0, pausedSubs: 0, cancelledSubs: 0, cyclesQueue: 0, overdue: 0 };
    const entries = Object.values(metrics.ordersByStatus);
    return {
      orders: entries.reduce((sum, entry) => sum + entry.total, 0),
      // Receita honesta: só pedidos pagos (backend), sem cancelados.
      revenue: metrics.paidRevenueCents ?? 0,
      activeSubs: metrics.subscriptionsByStatus.ativa || 0,
      mrr: metrics.mrrCents ?? 0,
      pausedSubs: metrics.subscriptionsByStatus.pausada || 0,
      cancelledSubs: metrics.subscriptionsByStatus.cancelada || 0,
      cyclesQueue: (metrics.cyclesByStatus?.aguardando_producao || 0) + (metrics.cyclesByStatus?.em_producao || 0),
      overdue: metrics.overdueOrders ?? 0,
    };
  }, [metrics]);

  // Margem estimada no formulário (mesma regra do servidor: líquido após a
  // taxa do MP precisa cobrir custo de tempo + margem mínima).
  const formMargin = useMemo(() => {
    const fee = Number(form.mpFee.replace(",", ".")) || 0;
    const minMargin = Number(form.minMargin.replace(",", ".")) || 0;
    const net = (cents: number) => Math.floor(cents * (100 - fee) / 100);
    const minPrice = (cost: number) => (cost > 0 ? Math.ceil(cost * (1 + minMargin / 100) / ((100 - fee) / 100)) : 0);
    const price = inputToCents(form.price) || 0;
    const monthly = inputToCents(form.monthly) || 0;
    const oneTime = inputToCents(form.oneTimePrice) || 0;
    const cost = inputToCents(form.timeCost) || 0;
    const monthlyCost = inputToCents(form.monthlyTimeCost) || 0;
    const oneTimeCost = inputToCents(form.oneTimeTimeCost) || 0;
    const problems: string[] = [];
    if (cost > 0 && net(price) < Math.ceil(cost * (1 + minMargin / 100))) problems.push(`Preço mínimo: ${formatBRL(minPrice(cost))}`);
    if (monthlyCost > 0 && net(monthly) < Math.ceil(monthlyCost * (1 + minMargin / 100))) problems.push(`Mensalidade mínima: ${formatBRL(minPrice(monthlyCost))}`);
    if (oneTime > 0 && oneTimeCost > 0 && net(oneTime) < Math.ceil(oneTimeCost * (1 + minMargin / 100))) problems.push(`Avulso mínimo: ${formatBRL(minPrice(oneTimeCost))}`);
    return {
      ok: problems.length === 0,
      problems,
      profit: net(price) - cost,
      profitMonthly: net(monthly) - monthlyCost,
      profitOneTime: net(oneTime) - oneTimeCost,
    };
  }, [form]);

  function openEdit(service: OwnServiceData) {
    setEditing(service);
    setForm(formFromService(service));
    setError("");
    setSuccess("");
  }

  function openNew() {
    setEditing("new");
    setForm(emptyForm());
    setError("");
    setSuccess("");
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    setSuccess("");
    let briefingSchema: unknown = [];
    try {
      briefingSchema = form.briefingSchema.trim() ? JSON.parse(form.briefingSchema) : [];
      if (!Array.isArray(briefingSchema)) throw new Error("not-array");
    } catch {
      setError("O briefing (JSON) está inválido. Confira as vírgulas e aspas.");
      setSaving(false);
      return;
    }
    const payload = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      category: form.category,
      shortDescription: form.shortDescription.trim(),
      description: form.description.trim(),
      photoUrl: form.photoUrl.trim(),
      icon: form.icon,
      badge: form.badge.trim(),
      billingType: form.billingType,
      priceCents: inputToCents(form.price),
      monthlyCents: inputToCents(form.monthly) || 0,
      oneTimePriceCents: inputToCents(form.oneTimePrice) || 0,
      oneTimeLabel: form.oneTimeLabel.trim(),
      timeCostCents: inputToCents(form.timeCost) || 0,
      monthlyTimeCostCents: inputToCents(form.monthlyTimeCost) || 0,
      oneTimeTimeCostCents: inputToCents(form.oneTimeTimeCost) || 0,
      minMarginPercent: Number(form.minMargin.replace(",", ".")),
      mpFeePercent: Number(form.mpFee.replace(",", ".")),
      deliveryDays: Number(form.deliveryDays),
      adjustmentsIncluded: Number(form.adjustments),
      previewKind: form.previewKind,
      benefits: linesToList(form.benefits),
      monthlyIncludes: linesToList(form.monthlyIncludes),
      flowSteps: linesToList(form.flowSteps),
      briefingSchema,
      addonCode: form.addonCode.trim(),
      requiresSite: form.requiresSite,
      active: form.active,
      sortOrder: Number(form.sortOrder) || 0,
    };
    try {
      if (editing === "new") {
        await requestJson("/api/admin/store/own-services", { method: "POST", body: JSON.stringify(payload) });
        setSuccess("Serviço criado e já disponível na vitrine.");
      } else if (editing) {
        await requestJson(`/api/admin/store/own-services/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        setSuccess("Serviço atualizado.");
      }
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o serviço.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(service: OwnServiceData) {
    if (!service.id) return;
    setTogglingId(service.id);
    setError("");
    try {
      await requestJson(`/api/admin/store/own-services/${service.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: service.active === false }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível alterar o serviço.");
    } finally {
      setTogglingId(null);
    }
  }

  const inputClass = "mt-1 min-h-11 w-full rounded-xl border-2 border-slate-200 px-3 text-base font-semibold text-slate-800 outline-none focus:border-[#7b2ff7]";
  const labelClass = "block text-sm font-black uppercase tracking-wide text-slate-500";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900">Serviços próprios (estilo Fiverr)</h2>
          <p className="mt-1 text-base font-semibold text-slate-600">Serviços entregues pela equipe Nextia. O custo é o seu tempo — o Margin Guard garante a margem mínima sobre ele.</p>
        </div>
        <button type="button" onClick={openNew} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6]">
          <Plus className="h-5 w-5" aria-hidden="true" /> Novo serviço
        </button>
      </div>

      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-700" role="alert">{error}</p>}
      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-800" role="status">{success}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-black uppercase tracking-wide text-slate-400">Pedidos de serviços</p>
          <p className="mt-1 text-3xl font-black text-slate-900">{totals.orders}</p>
          <p className="mt-1 text-sm font-semibold text-slate-500">Fila de ciclos: {totals.cyclesQueue} · atrasados: {totals.overdue}</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-black uppercase tracking-wide text-slate-400">Receita recebida (pagos)</p>
          <p className="mt-1 text-3xl font-black text-slate-900">{formatBRL(totals.revenue)}</p>
          <p className="mt-1 text-sm font-semibold text-slate-500">Sem cancelados e sem aguardando pagamento</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-black uppercase tracking-wide text-slate-400">MRR (assinaturas ativas)</p>
          <p className="mt-1 text-3xl font-black text-slate-900">{formatBRL(totals.mrr)}/mês</p>
          <p className="mt-1 text-sm font-semibold text-slate-500">{totals.activeSubs} ativa(s)</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-black uppercase tracking-wide text-slate-400">Assinaturas</p>
          <p className="mt-1 text-3xl font-black text-slate-900">{totals.activeSubs} ativas</p>
          <p className="mt-1 text-sm font-semibold text-slate-500">{totals.pausedSubs} pausada(s) · {totals.cancelledSubs} cancelada(s)</p>
        </div>
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-base font-semibold text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /> Carregando serviços…</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="border-b border-slate-100 text-sm font-black uppercase tracking-wide text-slate-400">
                <th className="px-4 py-3">Serviço</th>
                <th className="px-4 py-3">Preço</th>
                <th className="px-4 py-3">Custo de tempo</th>
                <th className="px-4 py-3">Lucro líquido*</th>
                <th className="px-4 py-3">Prazo</th>
                <th className="px-4 py-3">Avaliação</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {services.map((service) => (
                <tr key={service.id || service.slug} className="border-b border-slate-50 align-top last:border-0">
                  <td className="px-4 py-3">
                    <p className="text-base font-black text-slate-900">{service.name}</p>
                    <p className="text-sm font-semibold text-slate-500">{OWN_SERVICE_CATEGORY_LABELS[service.category] || service.category} · {service.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-base font-bold text-slate-800">
                    {service.billingType === "recurring" ? (
                      <>{formatBRL(service.monthlyCents)}/mês{service.priceCents > 0 ? <span className="block text-sm font-semibold text-slate-500">+ {formatBRL(service.priceCents)} montagem</span> : null}
                      {service.oneTimePriceCents > 0 ? <span className="block text-sm font-semibold text-slate-500">ou {formatBRL(service.oneTimePriceCents)} avulso</span> : null}</>
                    ) : (
                      formatBRL(service.priceCents)
                    )}
                  </td>
                  <td className="px-4 py-3 text-base font-semibold text-slate-700">
                    {service.billingType === "recurring" ? `${formatBRL(service.monthlyTimeCostCents || 0)}/mês` : formatBRL(service.timeCostCents || 0)}
                    {service.billingType === "recurring" && (service.timeCostCents || 0) > 0 ? <span className="block text-sm text-slate-500">+ {formatBRL(service.timeCostCents || 0)} montagem</span> : null}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-base font-black ${(service.billingType === "recurring" ? service.profitMonthlyCents : service.profitSetupCents) !== undefined && (service.billingType === "recurring" ? (service.profitMonthlyCents || 0) : (service.profitSetupCents || 0)) >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                      {formatBRL(service.billingType === "recurring" ? service.profitMonthlyCents || 0 : service.profitSetupCents || 0)}
                      {service.billingType === "recurring" ? "/mês" : ""}
                    </span>
                    {service.marginOk === false && (
                      <span className="mt-1 flex items-center gap-1 text-sm font-black text-red-600"><AlertTriangle className="h-4 w-4" /> Abaixo da margem mínima</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-base font-semibold text-slate-700">{service.deliveryDays} dias</td>
                  <td className="px-4 py-3 text-base font-semibold text-slate-700">
                    {service.avgRating ? <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 text-amber-400" fill="currentColor" /> {service.avgRating.toFixed(1)} ({service.ratings})</span> : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-3 py-1 text-sm font-black ${service.active !== false ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{service.active !== false ? "Ativo" : "Inativo"}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openEdit(service)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-violet-200 px-3 text-sm font-black text-[#7b2ff7] transition hover:bg-violet-50">
                        <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
                      </button>
                      <button type="button" disabled={togglingId === service.id} onClick={() => void toggleActive(service)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-slate-200 px-3 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">
                        {service.active !== false ? <><PowerOff className="h-4 w-4" aria-hidden="true" /> Desativar</> : <><Power className="h-4 w-4" aria-hidden="true" /> Ativar</>}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-3 text-sm font-semibold text-slate-500">* Lucro líquido = preço − taxa do Mercado Pago − custo de tempo. O Margin Guard bloqueia preços abaixo da margem mínima.</p>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label={editing === "new" ? "Novo serviço" : "Editar serviço"}>
          <div className="mx-auto my-6 w-full max-w-3xl rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-2xl font-black text-slate-900">{editing === "new" ? "Novo serviço" : `Editar: ${editing.name}`}</h3>
              <button type="button" onClick={() => setEditing(null)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Nome
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
              </label>
              <label className={labelClass}>Slug (endereço)
                <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className={inputClass} placeholder="ex.: posts-instagram" />
              </label>
              <label className={labelClass}>Categoria
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
                  {CATEGORY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className={labelClass}>Tipo de cobrança
                <select value={form.billingType} onChange={(e) => setForm({ ...form, billingType: e.target.value })} className={inputClass}>
                  <option value="one_time">Único (pagamento uma vez)</option>
                  <option value="recurring">Recorrente (mensal)</option>
                </select>
              </label>
              <label className={`${labelClass} sm:col-span-2`}>Descrição curta (card)
                <input value={form.shortDescription} onChange={(e) => setForm({ ...form, shortDescription: e.target.value })} className={inputClass} />
              </label>
              <label className={`${labelClass} sm:col-span-2`}>Descrição completa
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} className={`${inputClass} py-2`} />
              </label>
              <label className={labelClass}>Foto (caminho)
                <input value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} className={inputClass} />
              </label>
              <label className={labelClass}>Ícone
                <select value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} className={inputClass}>
                  {ICON_OPTIONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                </select>
              </label>
              <label className={labelClass}>Selo do card
                <input value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} className={inputClass} />
              </label>
              <label className={labelClass}>Prévia (tipo)
                <select value={form.previewKind} onChange={(e) => setForm({ ...form, previewKind: e.target.value })} className={inputClass}>
                  {PREVIEW_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                </select>
              </label>
            </div>

            <h4 className="mt-6 text-lg font-black text-slate-900">Preço, custo de tempo e margem</h4>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <label className={labelClass}>{form.billingType === "recurring" ? "Montagem (R$)" : "Preço (R$)"}
                <input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0,00" />
              </label>
              <label className={labelClass}>Mensalidade (R$)
                <input value={form.monthly} onChange={(e) => setForm({ ...form, monthly: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0,00" />
              </label>
              <label className={labelClass}>Opção avulsa (R$)
                <input value={form.oneTimePrice} onChange={(e) => setForm({ ...form, oneTimePrice: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0 = sem avulso" />
              </label>
              <label className={labelClass}>Rótulo do avulso
                <input value={form.oneTimeLabel} onChange={(e) => setForm({ ...form, oneTimeLabel: e.target.value })} className={inputClass} placeholder="Ex.: 1 vídeo avulso" />
              </label>
              <label className={labelClass}>Custo de tempo — montagem/único (R$)
                <input value={form.timeCost} onChange={(e) => setForm({ ...form, timeCost: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0,00" />
              </label>
              <label className={labelClass}>Custo de tempo — mensal (R$)
                <input value={form.monthlyTimeCost} onChange={(e) => setForm({ ...form, monthlyTimeCost: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0,00" />
              </label>
              <label className={labelClass}>Custo de tempo — avulso (R$)
                <input value={form.oneTimeTimeCost} onChange={(e) => setForm({ ...form, oneTimeTimeCost: e.target.value })} inputMode="decimal" className={inputClass} placeholder="0,00" />
              </label>
              <label className={labelClass}>Margem mínima (%)
                <input value={form.minMargin} onChange={(e) => setForm({ ...form, minMargin: e.target.value })} inputMode="decimal" className={inputClass} />
              </label>
              <label className={labelClass}>Taxa Mercado Pago (%)
                <input value={form.mpFee} onChange={(e) => setForm({ ...form, mpFee: e.target.value })} inputMode="decimal" className={inputClass} />
              </label>
            </div>
            <div className={`mt-3 rounded-2xl px-4 py-3 ${formMargin.ok ? "bg-emerald-50" : "bg-red-50"}`} role="status">
              {formMargin.ok ? (
                <p className="flex items-center gap-2 text-base font-bold text-emerald-800">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  Margem OK · lucro {formatBRL(formMargin.profit)} na montagem/único · {formatBRL(formMargin.profitMonthly)}/mês{inputToCents(form.oneTimePrice) > 0 ? ` · ${formatBRL(formMargin.profitOneTime)} no avulso` : ""}
                </p>
              ) : (
                <p className="flex items-center gap-2 text-base font-bold text-red-700">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" /> Abaixo da margem mínima — {formMargin.problems.join(" · ")}
                </p>
              )}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <label className={labelClass}>Prazo de entrega (dias)
                <input value={form.deliveryDays} onChange={(e) => setForm({ ...form, deliveryDays: e.target.value })} inputMode="numeric" className={inputClass} />
              </label>
              <label className={labelClass}>Ajustes inclusos
                <input value={form.adjustments} onChange={(e) => setForm({ ...form, adjustments: e.target.value })} inputMode="numeric" className={inputClass} />
              </label>
              <label className={labelClass}>Ordem na vitrine
                <input value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} inputMode="numeric" className={inputClass} />
              </label>
              <label className={labelClass}>Add-on ligado (opcional)
                <input value={form.addonCode} onChange={(e) => setForm({ ...form, addonCode: e.target.value })} className={inputClass} placeholder="Ex.: addon-bot-whatsapp" />
              </label>
              <label className="flex items-center gap-3 pt-6 text-base font-black text-slate-800">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-6 w-6 rounded accent-[#7b2ff7]" />
                Ativo na vitrine
              </label>
              <label className="flex items-center gap-3 pt-6 text-base font-black text-slate-800">
                <input type="checkbox" checked={form.requiresSite} onChange={(e) => setForm({ ...form, requiresSite: e.target.checked })} className="h-6 w-6 rounded accent-[#7b2ff7]" />
                Exige site Nextia (ex.: bot)
              </label>
            </div>

            <div className="mt-5 grid gap-4">
              <label className={labelClass}>Benefícios (um por linha)
                <textarea value={form.benefits} onChange={(e) => setForm({ ...form, benefits: e.target.value })} rows={4} className={`${inputClass} py-2`} />
              </label>
              <label className={labelClass}>O que entra todo mês (um por linha)
                <textarea value={form.monthlyIncludes} onChange={(e) => setForm({ ...form, monthlyIncludes: e.target.value })} rows={3} className={`${inputClass} py-2`} />
              </label>
              <label className={labelClass}>Passo a passo (um por linha)
                <textarea value={form.flowSteps} onChange={(e) => setForm({ ...form, flowSteps: e.target.value })} rows={4} className={`${inputClass} py-2`} />
              </label>
              <label className={labelClass}>Briefing (JSON — perguntas do cliente)
                <textarea value={form.briefingSchema} onChange={(e) => setForm({ ...form, briefingSchema: e.target.value })} rows={8} spellCheck={false} className={`${inputClass} py-2 font-mono text-sm`} />
              </label>
            </div>

            {error && <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-700" role="alert">{error}</p>}

            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" disabled={saving} onClick={() => void handleSave()} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-base font-black text-white transition hover:bg-[#6825d6] disabled:opacity-60">
                {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                Salvar serviço
              </button>
              <button type="button" onClick={() => setEditing(null)} className="inline-flex min-h-12 items-center rounded-full border-2 border-slate-200 px-6 text-base font-black text-slate-700 transition hover:bg-slate-50">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
