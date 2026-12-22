import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Power,
  PowerOff,
  TicketCheck,
  X,
} from "lucide-react";
import { requestJson } from "../../lib/appData";
import { storePhoto } from "../../data/storePhotos";

// Modelos Premium vendidos na Nextia (decisão do Antonio, 20/12/2026):
// sem link de afiliado/demonstração. Preço Nextia = custo na fonte (US$)
// convertido pela taxa editável + margem (Margin Guard no servidor).
// O pedido gera a etapa "comprar licença": aqui o Admin registra a compra
// da licença do projeto na fonte e a entrega do site pronto.

const SOURCES = [
  { value: "templatemonster", label: "TemplateMonster" },
  { value: "codecanyon", label: "CodeCanyon (em breve)" },
  { value: "themeforest", label: "ThemeForest (em breve)" },
];

interface PremiumModel {
  id: string;
  slug: string;
  name: string;
  description: string;
  photoUrl: string;
  salePriceCents: number;
  costCents: number;
  costUsdCents: number;
  usdBrlRate: number;
  installFeeCents: number;
  installFeePercent: number;
  premiumPrices?: { licenseSaleCents: number; installFeeCents: number; withInstallCents: number; feeCents?: number; netProfitCents?: number };
  marginPercent: number;
  minMarginPercent: number;
  fxMarketRate?: number;
  fxUpdatedAt?: string | null;
  fxStale?: boolean;
  mpFeePercent?: number;
  taxReservePercent?: number;
  segment?: string | null;
  sourceProductRef?: string | null;
  sourceUrl?: string | null;
  sourceImageUrl?: string | null;
  source: string | null;
  active: boolean;
  sortOrder: number;
  deliveryDays: number;
}

interface Supplier {
  id: string;
  name: string;
  source: string;
  currency: string;
  avgLeadDays: number;
  active: boolean;
  notes: string;
}

interface SupplierOrder {
  id: string;
  publicCode: string;
  productSlug: string | null;
  productName: string;
  customerName: string;
  customerEmail: string | null;
  status: string;
  paymentStatus: string;
  licenseStatus: string | null;
  licenseOrderRef: string | null;
  licensePurchasedAt: string | null;
  licenseNote: string | null;
  purchaseMode?: string | null;
  tmConsent?: boolean;
  tmAccountEmail?: string | null;
  tmAccountStatus?: string | null;
  licenseType?: string;
  licenseCostUsdCents?: number | null;
  licenseCostBrlCents?: number | null;
  licenseProjectName?: string | null;
  supplierOrderUrl?: string | null;
  productSourceUrl?: string | null;
  supplierOrderLink?: string | null;
  supplierOrderLinkIsShortcut?: boolean;
  totalCents: number;
  createdAt: string;
  modelChange?: {
    status: string;
    productName?: string | null;
    priceDiffCents?: number | null;
    note?: string | null;
  } | null;
}

interface ModelForm {
  slug: string;
  name: string;
  description: string;
  photoUrl: string;
  source: string;
  segment: string;
  sourceProductRef: string;
  sourceUrl: string;
  sourceImageUrl: string;
  costUsd: string;
  usdBrlRate: string;
  fxMarketRate: string;
  mpFeePercent: string;
  taxReservePercent: string;
  installFee: string;
  installFeePercent: string;
  marginPercent: string;
  minMarginPercent: string;
  deliveryDays: string;
  sortOrder: string;
  active: boolean;
}

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function parseMoneyToCents(value: string): number {
  const normalized = value.replace(/\./g, "").replace(",", ".").trim();
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export default function AdminPremiumModelsPage() {
  const [models, setModels] = useState<PremiumModel[]>([]);
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [form, setForm] = useState<ModelForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [licenseDraft, setLicenseDraft] = useState<Record<string, { ref: string; note: string; tmEmail: string; costUsd: string; costBrl: string; projectName: string; url: string }>>({});
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierForm, setSupplierForm] = useState<{ id: string | null; name: string; source: string; currency: string; avgLeadDays: string; active: boolean; notes: string } | null>(null);
  const [licenseSaving, setLicenseSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [productsData, ordersData, suppliersData] = await Promise.all([
        requestJson<{ products: PremiumModel[] }>("/api/admin/store/products"),
        requestJson<{ orders: SupplierOrder[] }>("/api/admin/store/supplier-orders?premium=1"),
        requestJson<{ suppliers: Supplier[] }>("/api/admin/store/suppliers").catch(() => ({ suppliers: [] })),
      ]);
      setSuppliers(suppliersData.suppliers || []);
      setModels((productsData.products || []).filter((product) => product.source));
      setOrders((ordersData.orders || []).filter((order) => order.licenseStatus));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os modelos premium.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const computed = useMemo(() => {
    if (!form) return null;
    const costUsdCents = parseMoneyToCents(form.costUsd);
    const rate = Number(form.usdBrlRate.replace(",", ".")) || 0;
    const margin = Number(form.marginPercent.replace(",", ".")) || 0;
    const minMargin = Number(form.minMarginPercent.replace(",", ".")) || 0;
    const costBrlCents = Math.round(costUsdCents * rate);
    const effectiveMargin = Math.max(margin, minMargin);
    const mpFee = Number(form.mpFeePercent.replace(",", ".")) || 0;
    const taxReserve = Number(form.taxReservePercent.replace(",", ".")) || 0;
    const feeFactor = 1 - Math.min(90, Math.max(0, mpFee + taxReserve)) / 100;
    const guardFloor = Math.ceil(costBrlCents * (1 + minMargin / 100) / feeFactor);
    let saleCents = Math.max(100, Math.ceil(costBrlCents * (1 + effectiveMargin / 100) / feeFactor), guardFloor);
    const rest = ((saleCents % 100) + 100) % 100;
    saleCents = Math.max(rest === 90 ? saleCents : rest < 90 ? saleCents - rest + 90 : saleCents - rest + 190, guardFloor);
    const feeCents = Math.round(saleCents * (mpFee + taxReserve) / 100);
    const feePercent = Number(form.installFeePercent.replace(",", ".")) || 0;
    const installFeeCents = feePercent > 0 ? Math.ceil(saleCents * feePercent / 100) : parseMoneyToCents(form.installFee);
    return { costBrlCents, saleCents, effectiveMargin, guardApplied: margin < minMargin, installFeeCents, withInstallCents: saleCents + installFeeCents, feeCents, netProfitCents: saleCents - feeCents - costBrlCents };
  }, [form]);

  function openCreate() {
    setEditingId(null);
    setForm({
      slug: "", name: "", description: "", photoUrl: "/loja/premium.jpg", source: "templatemonster",
      segment: "", sourceProductRef: "", sourceUrl: "", sourceImageUrl: "",
      costUsd: "59,00", usdBrlRate: "6,05", fxMarketRate: "5,68", mpFeePercent: "4,99", taxReservePercent: "0",
      installFee: "199,00", installFeePercent: "0", marginPercent: "60", minMarginPercent: "25",
      deliveryDays: "7", sortOrder: "200", active: true,
    });
  }

  function openEdit(model: PremiumModel) {
    setEditingId(model.id);
    setForm({
      slug: model.slug, name: model.name, description: model.description, photoUrl: model.photoUrl,
      source: model.source || "templatemonster", segment: model.segment || "", sourceProductRef: model.sourceProductRef || "",
      sourceUrl: model.sourceUrl || "", sourceImageUrl: model.sourceImageUrl || "",
      costUsd: centsToInput(model.costUsdCents),
      usdBrlRate: String(model.usdBrlRate).replace(".", ","),
      fxMarketRate: String(model.fxMarketRate ?? 5.68).replace(".", ","),
      mpFeePercent: String(model.mpFeePercent ?? 4.99).replace(".", ","),
      taxReservePercent: String(model.taxReservePercent ?? 0).replace(".", ","),
      installFee: centsToInput(model.installFeeCents ?? 19900), installFeePercent: String(model.installFeePercent ?? 0),
      marginPercent: String(model.marginPercent),
      minMarginPercent: String(model.minMarginPercent), deliveryDays: String(model.deliveryDays || 7),
      sortOrder: String(model.sortOrder), active: model.active,
    });
  }

  async function saveModel() {
    if (!form) return;
    setSaving(true);
    setFeedback("");
    try {
      const payload = {
        slug: form.slug.trim().toLowerCase(),
        name: form.name.trim(),
        category: "modelos",
        description: form.description.trim(),
        photoUrl: form.photoUrl.trim(),
        kind: "produto",
        recurring: false,
        badge: "Site pronto com este modelo",
        supplier: "TemplateMonster (licença Personal na conta do cliente)",
        source: form.source,
        segment: form.segment.trim() || null,
        sourceProductRef: form.sourceProductRef.trim() || null,
        sourceUrl: form.sourceUrl.trim() || null,
        sourceImageUrl: form.sourceImageUrl.trim() || null,
        costUsdCents: parseMoneyToCents(form.costUsd),
        usdBrlRate: Number(form.usdBrlRate.replace(",", ".")) || 6.05,
        fxMarketRate: Number(form.fxMarketRate.replace(",", ".")) || 5.68,
        mpFeePercent: Number(form.mpFeePercent.replace(",", ".")) || 0,
        taxReservePercent: Number(form.taxReservePercent.replace(",", ".")) || 0,
        saleRounding: "90",
        installFeeCents: parseMoneyToCents(form.installFee),
        installFeePercent: Number(form.installFeePercent.replace(",", ".")) || 0,
        marginPercent: Number(form.marginPercent.replace(",", ".")) || 0,
        minMarginPercent: Number(form.minMarginPercent.replace(",", ".")) || 0,
        deliveryDays: Number(form.deliveryDays) || 7,
        sortOrder: Number(form.sortOrder) || 0,
        active: form.active,
        pricingMode: "fixed",
        baseQuantity: 1,
      };
      if (editingId) {
        await requestJson(`/api/admin/store/products/${editingId}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await requestJson("/api/admin/store/products", { method: "POST", body: JSON.stringify(payload) });
      }
      setForm(null);
      setFeedback("Modelo premium salvo. O preço Nextia foi recalculado pelo servidor (custo Personal em dólar × câmbio efetivo, margem já descontando a taxa MP).");
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível salvar o modelo.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(model: PremiumModel) {
    try {
      await requestJson(`/api/admin/store/products/${model.id}`, {
        method: "PUT",
        body: JSON.stringify({ active: !model.active }),
      });
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível alterar o modelo.");
    }
  }

  async function saveSupplier() {
    if (!supplierForm) return;
    try {
      const payload = {
        name: supplierForm.name.trim(),
        source: supplierForm.source.trim().toLowerCase(),
        currency: supplierForm.currency,
        avgLeadDays: Number(supplierForm.avgLeadDays) || 0,
        active: supplierForm.active,
        notes: supplierForm.notes.trim(),
      };
      if (supplierForm.id) {
        await requestJson(`/api/admin/store/suppliers/${supplierForm.id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await requestJson("/api/admin/store/suppliers", { method: "POST", body: JSON.stringify(payload) });
      }
      setSupplierForm(null);
      setFeedback("Fornecedor salvo.");
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível salvar o fornecedor.");
    }
  }

  async function saveLicense(order: SupplierOrder, status: string) {
    const draft = licenseDraft[order.id] || {
      ref: order.licenseOrderRef || "", note: order.licenseNote || "",
      tmEmail: order.tmAccountEmail || "", costUsd: order.licenseCostUsdCents ? centsToInput(order.licenseCostUsdCents) : "",
      costBrl: order.licenseCostBrlCents ? centsToInput(order.licenseCostBrlCents) : "",
      projectName: order.licenseProjectName || "",
      url: order.supplierOrderUrl || "",
    };
    setLicenseSaving(order.id);
    setFeedback("");
    try {
      await requestJson(`/api/admin/store/supplier-orders/${order.id}/license`, {
        method: "PUT",
        body: JSON.stringify({
          licenseStatus: status,
          licenseOrderRef: draft.ref,
          licenseNote: draft.note,
          tmAccountEmail: draft.tmEmail,
          licenseCostUsdCents: draft.costUsd ? parseMoneyToCents(draft.costUsd) : null,
          licenseCostBrlCents: draft.costBrl ? parseMoneyToCents(draft.costBrl) : null,
          licenseProjectName: draft.projectName,
          supplierOrderUrl: draft.url.trim(),
        }),
      });
      setFeedback(
        status === "conta_criada"
          ? `Conta TemplateMonster do cliente registrada no pedido ${order.publicCode}. Aguarde ele ativar e definir a senha.`
          : status === "comprada"
            ? `Licença Personal registrada como comprada na conta do cliente (pedido ${order.publicCode}).`
            : status === "entregue"
              ? `Pedido ${order.publicCode} marcado como entregue.`
              : `Pedido ${order.publicCode} voltou para licença pendente.`,
      );
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível registrar a licença.");
    } finally {
      setLicenseSaving(null);
    }
  }

  async function decideModelChange(order: SupplierOrder, action: "approve" | "reject") {
    setLicenseSaving(order.id);
    setFeedback("");
    try {
      const data = await requestJson<{ message?: string }>(
        `/api/admin/store/supplier-orders/${order.id}/model-change`,
        { method: "POST", body: JSON.stringify({ action }) },
      );
      setFeedback(data.message || (action === "approve" ? "Troca de modelo aprovada." : "Troca de modelo recusada."));
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Não foi possível decidir a troca de modelo.");
    } finally {
      setLicenseSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 p-6 text-lg font-semibold text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> Carregando modelos premium…
      </div>
    );
  }

  const pendingLicenses = orders.filter((order) => (order.licenseStatus === "pendente" || order.licenseStatus === "conta_criada") && (order.paymentStatus === "pago" || order.paymentStatus === "aprovado"));

  return (
    <div className="space-y-8 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-slate-900">Modelos Premium — licenças</h1>
          <p className="mt-2 max-w-3xl text-lg leading-7 text-slate-600">
            Modelos vendidos na Nextia com checkout próprio. A licença Personal é comprada na conta
            TemplateMonster do próprio cliente (conta criada com o e-mail dele, com consentimento no
            checkout; ele define a senha — a Nextia nunca a guarda). Fluxo: pagamento confirmado → criar a
            conta → cliente ativa → comprar a licença na conta dele → entregar o acesso ou instalar e
            entregar. Nada é comprado antes da venda.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800">
          <Plus className="h-5 w-5" aria-hidden="true" /> Novo modelo
        </button>
      </header>

      {error && (
        <p className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-lg font-semibold text-red-800">
          <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
      {feedback && (
        <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-lg font-semibold text-emerald-900">
          <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" /> {feedback}
        </p>
      )}

      <section aria-label="Fila de licenças">
        <h2 className="flex items-center gap-2 text-2xl font-black text-slate-900">
          <TicketCheck className="h-7 w-7 text-violet-700" aria-hidden="true" />
          Licenças na conta do cliente {pendingLicenses.length > 0 && <span className="rounded-full bg-amber-100 px-3 py-1 text-base font-black text-amber-800">{pendingLicenses.length} aguardando</span>}
        </h2>
        {orders.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-slate-200 bg-white p-5 text-lg text-slate-600">Nenhum pedido de modelo premium ainda.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {orders.map((order) => {
              const draft = licenseDraft[order.id] || {
                ref: order.licenseOrderRef || "", note: order.licenseNote || "",
                tmEmail: order.tmAccountEmail || "",
                costUsd: order.licenseCostUsdCents ? centsToInput(order.licenseCostUsdCents) : "",
                costBrl: order.licenseCostBrlCents ? centsToInput(order.licenseCostBrlCents) : "",
                projectName: order.licenseProjectName || "",
                url: order.supplierOrderUrl || "",
              };
              const nextStep = order.licenseStatus === "entregue"
                ? "Entregue"
                : order.licenseStatus === "comprada"
                  ? order.purchaseMode === "com-instalacao" ? "Instalar no subdomínio e entregar" : "Entregar acesso da conta + comprovante"
                  : order.licenseStatus === "conta_criada"
                    ? "Aguardar o cliente ativar a conta e definir a senha; depois comprar a licença"
                    : "Criar a conta TemplateMonster do cliente";
              return (
                <article key={order.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-black text-slate-900">{order.productName}</h3>
                      <p className="mt-1 text-base font-semibold text-slate-500">
                        Pedido {order.publicCode} · {order.customerName}{order.customerEmail ? ` · ${order.customerEmail}` : ""} · {formatBRL(order.totalCents)}
                      </p>
                      <p className="mt-1 text-base text-slate-500">
                        Pagamento: <strong>{order.paymentStatus}</strong> · Status: <strong>{order.status}</strong>
                        {order.purchaseMode && <> · Modo: <strong>{order.purchaseMode === "com-instalacao" ? "Modelo + instalação" : "Só o modelo"}</strong></>}
                        {order.licensePurchasedAt && <> · Licença comprada em {new Date(order.licensePurchasedAt).toLocaleString("pt-BR")}</>}
                      </p>
                      <p className="mt-1 text-base text-slate-500">
                        Consentimento da conta: <strong>{order.tmConsent ? "registrado no checkout" : "não registrado"}</strong>
                        {order.tmAccountEmail && <> · Conta TM: <strong>{order.tmAccountEmail}</strong></>}
                        {order.licenseCostBrlCents ? <> · Custo real da licença: <strong>{formatBRL(order.licenseCostBrlCents)}</strong></> : null}
                      </p>
                      <p className="mt-1 text-base font-bold text-violet-800">Próximo passo: {nextStep}</p>
                      {order.productSourceUrl && (
                        <a
                          href={order.productSourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-700 px-4 font-bold text-white hover:bg-violet-800"
                          title="Abre a página deste modelo no fornecedor para comprar a licença"
                        >
                          <ExternalLink className="h-4 w-4" /> Abrir modelo no fornecedor
                        </a>
                      )}
                    </div>
                    <span className={`rounded-full px-4 py-2 text-base font-black ${order.licenseStatus === "comprada" ? "bg-sky-100 text-sky-800" : order.licenseStatus === "entregue" ? "bg-emerald-100 text-emerald-800" : order.licenseStatus === "conta_criada" ? "bg-violet-100 text-violet-800" : "bg-amber-100 text-amber-800"}`}>
                      {order.licenseStatus === "comprada" ? "Licença comprada" : order.licenseStatus === "entregue" ? "Entregue" : order.licenseStatus === "conta_criada" ? "Conta criada — aguardando ativação" : "Criar conta do cliente"}
                    </span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-base font-bold text-slate-700">E-mail da conta TemplateMonster do cliente</span>
                      <input
                        value={draft.tmEmail}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, tmEmail: event.target.value } }))}
                        placeholder="cliente@email.com"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                    </label>
                    <label className="block">
                      <span className="text-base font-bold text-slate-700">Nº do pedido TemplateMonster</span>
                      <input
                        value={draft.ref}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, ref: event.target.value } }))}
                        placeholder="Ex.: TM-123456"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                    </label>
                    <label className="block">
                      <span className="text-base font-bold text-slate-700">Custo real da licença (US$)</span>
                      <input
                        value={draft.costUsd}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, costUsd: event.target.value } }))}
                        inputMode="decimal"
                        placeholder="59,00"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                    </label>
                    <label className="block">
                      <span className="text-base font-bold text-slate-700">Custo real pago (R$)</span>
                      <input
                        value={draft.costBrl}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, costBrl: event.target.value } }))}
                        inputMode="decimal"
                        placeholder="356,95"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                    </label>
                    <label className="block">
                      <span className="text-base font-bold text-slate-700">Projeto/domínio da licença</span>
                      <input
                        value={draft.projectName}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, projectName: event.target.value } }))}
                        placeholder="Ex.: salao-elegancia.nextia.dev.br"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                    </label>
                    <label className="block">
                      <span className="text-base font-bold text-slate-700">Observação</span>
                      <input
                        value={draft.note}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, note: event.target.value } }))}
                        placeholder="Ex.: cliente ativou a conta e trocou a senha"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-base font-bold text-slate-700">Link do pedido na conta TemplateMonster do cliente</span>
                      <input
                        type="url"
                        inputMode="url"
                        value={draft.url}
                        onChange={(event) => setLicenseDraft((current) => ({ ...current, [order.id]: { ...draft, url: event.target.value } }))}
                        placeholder="Cole o link do pedido/downloads na conta do cliente (https://…)"
                        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg"
                      />
                      <span className="mt-1 block text-sm text-slate-500">
                        Fica salvo no histórico do pedido para abrir direto o pedido na conta do cliente.
                      </span>
                    </label>
                  </div>
                  {order.supplierOrderLink && (
                    <p className="mt-3">
                      <a
                        href={order.supplierOrderLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800"
                        title={order.supplierOrderLinkIsShortcut ? "Atalho para os downloads/pedidos da conta TemplateMonster" : "Abre o pedido na conta TemplateMonster do cliente"}
                      >
                        {order.supplierOrderLinkIsShortcut ? "Abrir pedidos/downloads da conta" : "Abrir pedido na conta do cliente"}
                      </a>
                    </p>
                  )}
                  {order.modelChange?.status === "solicitada" && (
                    <div className="mt-4 rounded-2xl bg-violet-50 p-4">
                      <p className="text-lg font-black text-violet-900">
                        Cliente pediu troca para {order.modelChange.productName || "outro modelo"}
                        {typeof order.modelChange.priceDiffCents === "number"
                          ? ` · diferença ${formatBRL(order.modelChange.priceDiffCents)}`
                          : ""}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" disabled={licenseSaving === order.id} onClick={() => void decideModelChange(order, "approve")} className="inline-flex min-h-12 items-center rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                          Aprovar troca
                        </button>
                        <button type="button" disabled={licenseSaving === order.id} onClick={() => void decideModelChange(order, "reject")} className="inline-flex min-h-12 items-center rounded-full border-2 border-slate-300 px-5 text-lg font-black text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
                          Recusar
                        </button>
                      </div>
                    </div>
                  )}
                  {order.modelChange?.status === "aguardando_diferenca" && (
                    <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-lg font-bold text-amber-900">
                      Troca aprovada aguardando o cliente pagar a diferença
                      {typeof order.modelChange.priceDiffCents === "number" ? ` de ${formatBRL(order.modelChange.priceDiffCents)}` : ""}.
                      A licença avança depois do pagamento.
                    </p>
                  )}
                  {order.paymentStatus !== "pago" ? (
                    <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-lg font-bold text-amber-900">
                      Aguardando pagamento confirmado — a licença só avança depois que o cliente pagar.
                    </p>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {order.licenseStatus === "pendente" && (
                        <button type="button" disabled={licenseSaving === order.id} onClick={() => void saveLicense(order, "conta_criada")} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                          Conta do cliente criada
                        </button>
                      )}
                      {order.licenseStatus === "conta_criada" && (
                        <button type="button" disabled={licenseSaving === order.id} onClick={() => void saveLicense(order, "comprada")} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                          <BadgeCheck className="h-5 w-5" aria-hidden="true" /> Registrar compra da licença
                        </button>
                      )}
                      {order.licenseStatus === "comprada" && (
                        <button type="button" disabled={licenseSaving === order.id} onClick={() => void saveLicense(order, "entregue")} className="inline-flex min-h-12 items-center rounded-full bg-emerald-600 px-5 text-lg font-black text-white transition hover:bg-emerald-700 disabled:opacity-60">
                          Entregue ao cliente
                        </button>
                      )}
                      {order.licenseStatus !== "entregue" && (
                        <button type="button" disabled={licenseSaving === order.id} onClick={() => void saveLicense(order, order.licenseStatus || "pendente")} className="inline-flex min-h-12 items-center rounded-full border-2 border-slate-300 px-5 text-lg font-black text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
                          Salvar dados da licença
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section aria-label="Fornecedores">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-black text-slate-900">Fornecedores (método unificado)</h2>
          <button type="button" onClick={() => setSupplierForm({ id: null, name: "", source: "", currency: "BRL", avgLeadDays: "5", active: true, notes: "" })} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-violet-200 px-4 text-base font-black text-violet-700 transition hover:bg-violet-50">
            <Plus className="h-5 w-5" aria-hidden="true" /> Novo fornecedor
          </button>
        </div>
        <p className="mt-2 max-w-3xl text-base leading-7 text-slate-600">
          Todos os fornecedores seguem o mesmo método: imagem hospedada na Nextia (canais oficiais — catálogos de
          revendedor, criativos de parceiro ou screenshot do produto adquirido para o projeto), texto curto próprio,
          custo + margem = preço Nextia, venda no checkout Nextia e compra sob demanda com a etapa registrada no pedido.
          Nunca raspagem em massa nem hotlink de imagens.
        </p>
        <div className="mt-4 grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]">
          {suppliers.map((supplier) => (
            <article key={supplier.id} className="rounded-3xl border border-slate-200 bg-white p-5">
              <h3 className="text-lg font-black text-slate-900">{supplier.name}</h3>
              <p className="mt-1 text-base font-semibold text-slate-500">
                Fonte: {supplier.source} · {supplier.currency} · prazo médio {supplier.avgLeadDays} dias · {supplier.active ? "Ativo" : "Inativo"}
              </p>
              {supplier.notes && <p className="mt-2 text-base leading-6 text-slate-600">{supplier.notes}</p>}
              <button type="button" onClick={() => setSupplierForm({ id: supplier.id, name: supplier.name, source: supplier.source, currency: supplier.currency, avgLeadDays: String(supplier.avgLeadDays), active: supplier.active, notes: supplier.notes })} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-violet-200 px-4 text-base font-black text-violet-700 transition hover:bg-violet-50">
                <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
              </button>
            </article>
          ))}
        </div>
        {supplierForm && (
          <div className="mt-4 rounded-3xl border border-violet-200 bg-violet-50 p-5">
            <h3 className="text-xl font-black text-slate-900">{supplierForm.id ? "Editar fornecedor" : "Novo fornecedor"}</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-base font-bold text-slate-700">Nome</span>
                <input value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Fonte (identificador)</span>
                <input value={supplierForm.source} disabled={Boolean(supplierForm.id)} onChange={(event) => setSupplierForm({ ...supplierForm, source: event.target.value })} placeholder="ex.: atualcard" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg disabled:bg-slate-100" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Moeda do custo</span>
                <select value={supplierForm.currency} onChange={(event) => setSupplierForm({ ...supplierForm, currency: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg">
                  <option value="BRL">Real (R$)</option>
                  <option value="USD">Dólar (US$)</option>
                </select></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Prazo médio (dias)</span>
                <input value={supplierForm.avgLeadDays} onChange={(event) => setSupplierForm({ ...supplierForm, avgLeadDays: event.target.value })} inputMode="numeric" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block sm:col-span-2"><span className="text-base font-bold text-slate-700">Observações (canal oficial de imagens/catálogo)</span>
                <input value={supplierForm.notes} onChange={(event) => setSupplierForm({ ...supplierForm, notes: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="flex items-center gap-3 text-lg font-bold text-slate-700">
                <input type="checkbox" checked={supplierForm.active} onChange={(event) => setSupplierForm({ ...supplierForm, active: event.target.checked })} className="h-6 w-6" /> Fornecedor ativo
              </label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void saveSupplier()} className="inline-flex min-h-12 items-center rounded-full bg-violet-700 px-5 text-lg font-black text-white transition hover:bg-violet-800">Salvar fornecedor</button>
              <button type="button" onClick={() => setSupplierForm(null)} className="inline-flex min-h-12 items-center rounded-full border-2 border-slate-300 px-5 text-lg font-black text-slate-700">Cancelar</button>
            </div>
          </div>
        )}
      </section>

      <section aria-label="Catálogo de modelos premium">
        <h2 className="text-2xl font-black text-slate-900">Catálogo ({models.length})</h2>
        <div className="mt-4 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
          {models.map((model) => (
            <article key={model.id} className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white">
              <img src={storePhoto(model.photoUrl)} alt={model.name} className="aspect-[16/10] w-full object-cover" loading="lazy" />
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-xl font-black leading-snug text-slate-900">{model.name}</h3>
                <p className="mt-1 text-base font-semibold text-slate-500">
                  {SOURCES.find((source) => source.value === model.source)?.label || model.source} · Personal US$ {(model.costUsdCents / 100).toFixed(2)} × {model.usdBrlRate.toLocaleString("pt-BR")} (efetivo) = {formatBRL(model.costCents)}
                  {model.segment ? ` · ${model.segment}` : ""}
                </p>
                <p className="mt-2 text-3xl font-black text-violet-700">{formatBRL(model.premiumPrices?.licenseSaleCents || model.salePriceCents)}</p>
                <p className="text-base font-semibold text-slate-500">
                  Só o modelo (na conta do cliente) · com instalação: {formatBRL(model.premiumPrices?.withInstallCents || model.salePriceCents + (model.installFeeCents ?? 19900))} (instalação {formatBRL(model.premiumPrices?.installFeeCents ?? model.installFeeCents ?? 19900)})
                </p>
                <p className="text-base font-semibold text-slate-500">
                  Margem {model.marginPercent}% (mínima {model.minMarginPercent}%) · taxa MP {model.mpFeePercent ?? 4.99}%
                  {model.premiumPrices?.netProfitCents !== undefined && <> · lucro líquido {formatBRL(model.premiumPrices.netProfitCents)}</>}
                  {" "}· {model.active ? "Ativo na loja" : "Pausado"}
                </p>
                {model.fxStale && (
                  <p className="mt-2 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-base font-bold text-amber-800">
                    <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> Câmbio desatualizado (mercado {model.fxMarketRate ?? 5.68}) — atualize o câmbio efetivo.
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => openEdit(model)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-violet-200 px-4 text-lg font-black text-violet-700 transition hover:bg-violet-50">
                    <Pencil className="h-5 w-5" aria-hidden="true" /> Editar
                  </button>
                  {model.sourceUrl && (
                    <a
                      href={model.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-4 text-lg font-black text-white transition hover:bg-violet-800"
                      title="Abre a página deste modelo no fornecedor"
                    >
                      <ExternalLink className="h-5 w-5" aria-hidden="true" /> Abrir modelo no fornecedor
                    </a>
                  )}
                  <button type="button" onClick={() => void toggleActive(model)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-slate-300 px-4 text-lg font-black text-slate-700 transition hover:bg-slate-50">
                    {model.active ? <PowerOff className="h-5 w-5" aria-hidden="true" /> : <Power className="h-5 w-5" aria-hidden="true" />}
                    {model.active ? "Pausar" : "Ativar"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={editingId ? "Editar modelo premium" : "Novo modelo premium"}>
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-6 sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-2xl font-black text-slate-900">{editingId ? "Editar modelo premium" : "Novo modelo premium"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="Fechar" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 text-slate-700">
                <X className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2"><span className="text-base font-bold text-slate-700">Nome</span>
                <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Slug</span>
                <input value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} placeholder="premium-advocacia-3" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Fonte</span>
                <select value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg">
                  {SOURCES.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
                </select></label>
              <label className="block sm:col-span-2"><span className="text-base font-bold text-slate-700">Texto curto (o que o cliente recebe)</span>
                <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-lg" /></label>
              <label className="block sm:col-span-2"><span className="text-base font-bold text-slate-700">Imagem exibida na loja (própria da Nextia; após a licença, troque pelo screenshot do site instalado)</span>
                <input value={form.photoUrl} onChange={(event) => setForm({ ...form, photoUrl: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Segmento</span>
                <input value={form.segment} onChange={(event) => setForm({ ...form, segment: event.target.value })} placeholder="saloes, barbearia…" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">ID na TemplateMonster</span>
                <input value={form.sourceProductRef} onChange={(event) => setForm({ ...form, sourceProductRef: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block sm:col-span-2"><span className="text-base font-bold text-slate-700">URL do modelo na TemplateMonster (referência interna — nunca exibida ao cliente)</span>
                <input value={form.sourceUrl} onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block sm:col-span-2"><span className="text-base font-bold text-slate-700">URL da imagem no CDN da TM (referência interna — não exibida, sem hotlink)</span>
                <input value={form.sourceImageUrl} onChange={(event) => setForm({ ...form, sourceImageUrl: event.target.value })} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Custo Personal na TM (US$)</span>
                <input value={form.costUsd} onChange={(event) => setForm({ ...form, costUsd: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Câmbio efetivo no cartão (R$ por US$ 1)</span>
                <input value={form.usdBrlRate} onChange={(event) => setForm({ ...form, usdBrlRate: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Câmbio de mercado (referência)</span>
                <input value={form.fxMarketRate} onChange={(event) => setForm({ ...form, fxMarketRate: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Taxa Mercado Pago (%)</span>
                <input value={form.mpFeePercent} onChange={(event) => setForm({ ...form, mpFeePercent: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Reserva de imposto (%)</span>
                <input value={form.taxReservePercent} onChange={(event) => setForm({ ...form, taxReservePercent: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Taxa de instalação fixa (R$)</span>
                <input value={form.installFee} onChange={(event) => setForm({ ...form, installFee: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">…ou taxa de instalação (%)</span>
                <input value={form.installFeePercent} onChange={(event) => setForm({ ...form, installFeePercent: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Margem (%)</span>
                <input value={form.marginPercent} onChange={(event) => setForm({ ...form, marginPercent: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Margem mínima — Margin Guard (%)</span>
                <input value={form.minMarginPercent} onChange={(event) => setForm({ ...form, minMarginPercent: event.target.value })} inputMode="decimal" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Prazo de entrega (dias úteis)</span>
                <input value={form.deliveryDays} onChange={(event) => setForm({ ...form, deliveryDays: event.target.value })} inputMode="numeric" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="block"><span className="text-base font-bold text-slate-700">Ordem</span>
                <input value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} inputMode="numeric" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg" /></label>
              <label className="flex items-center gap-3 text-lg font-bold text-slate-700 sm:col-span-2">
                <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} className="h-6 w-6" />
                Ativo na loja
              </label>
            </div>
            {computed && (
              <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-lg leading-8 text-violet-950">
                Custo convertido: <strong>{formatBRL(computed.costBrlCents)}</strong> · Só o modelo: <strong>{formatBRL(computed.saleCents)}</strong> · Com instalação: <strong>{formatBRL(computed.withInstallCents)}</strong> (instalação {formatBRL(computed.installFeeCents)}) · Lucro líquido após taxa: <strong>{formatBRL(computed.netProfitCents)}</strong>
                {computed.guardApplied && <span className="block font-bold text-amber-800">Margin Guard: a margem informada está abaixo da mínima; o servidor aplicará {computed.effectiveMargin}%.</span>}
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" disabled={saving} onClick={() => void saveModel()} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-violet-700 px-6 text-lg font-black text-white transition hover:bg-violet-800 disabled:opacity-60">
                {saving ? "Salvando…" : "Salvar modelo"}
              </button>
              <button type="button" onClick={() => setForm(null)} className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-slate-300 px-6 text-lg font-black text-slate-700">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
