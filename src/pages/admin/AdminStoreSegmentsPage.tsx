import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Search,
  X,
} from "lucide-react";
import { requestJson } from "../../lib/appData";

interface StoreSegment {
  id: string;
  slug: string;
  label: string;
  heroTitle: string;
  heroSubtitle: string;
  accentColor: string;
  iconName: string;
  demoPath: string;
  templateSlug: string;
  offerMonthlyCents?: number | null;
  offerActivationCents?: number | null;
  sortOrder: number;
  active: boolean;
}

interface SegmentForm {
  slug: string;
  label: string;
  heroTitle: string;
  heroSubtitle: string;
  accentColor: string;
  iconName: string;
  demoPath: string;
  templateSlug: string;
  offerMonthly: string;
  offerActivation: string;
  sortOrder: string;
  active: boolean;
}

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatMoney(cents?: number | null) {
  if (cents === null || cents === undefined) return "—";
  return money.format(Number(cents) / 100);
}

function centsToInput(cents?: number | null) {
  if (cents === null || cents === undefined) return "";
  return (Number(cents) / 100).toFixed(2).replace(".", ",");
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

function isValidHexColor(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

const emptyForm: SegmentForm = {
  slug: "",
  label: "",
  heroTitle: "",
  heroSubtitle: "",
  accentColor: "#1677FF",
  iconName: "",
  demoPath: "",
  templateSlug: "",
  offerMonthly: "",
  offerActivation: "",
  sortOrder: "0",
  active: true,
};

export default function AdminStoreSegmentsPage() {
  const [segments, setSegments] = useState<StoreSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SegmentForm>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [toggleConfirmId, setToggleConfirmId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await requestJson<{ segments: StoreSegment[] }>("/api/admin/store/segments");
      setSegments([...(data.segments || [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os segmentos da loja.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return segments;
    return segments.filter((segment) =>
      [segment.label, segment.slug, segment.heroTitle, segment.templateSlug]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [segments, search]);

  const activeCount = segments.filter((segment) => segment.active).length;

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, sortOrder: String(segments.length) });
    setSlugTouched(false);
    setFormErrors([]);
    setFormOpen(true);
  };

  const openEdit = (segment: StoreSegment) => {
    setEditingId(segment.id);
    setForm({
      slug: segment.slug || "",
      label: segment.label || "",
      heroTitle: segment.heroTitle || "",
      heroSubtitle: segment.heroSubtitle || "",
      accentColor: isValidHexColor(segment.accentColor || "") ? segment.accentColor : "#1677FF",
      iconName: segment.iconName || "",
      demoPath: segment.demoPath || "",
      templateSlug: segment.templateSlug || "",
      offerMonthly: centsToInput(segment.offerMonthlyCents),
      offerActivation: centsToInput(segment.offerActivationCents),
      sortOrder: String(segment.sortOrder ?? 0),
      active: segment.active !== false,
    });
    setSlugTouched(true);
    setFormErrors([]);
    setFormOpen(true);
  };

  const updateForm = (patch: Partial<SegmentForm>) => {
    setForm((current) => {
      const next = { ...current, ...patch };
      if (patch.label !== undefined && !editingId && !slugTouched) {
        next.slug = slugify(patch.label);
      }
      return next;
    });
  };

  const validateForm = (): string[] => {
    const errors: string[] = [];
    if (!form.label.trim()) errors.push("Informe o nome do segmento (ex.: Advocacia).");
    const slug = form.slug.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      errors.push("O slug deve ser kebab-case: só letras minúsculas, números e hífens (ex.: salao-de-beleza).");
    } else if (segments.some((segment) => segment.slug === slug && segment.id !== editingId)) {
      errors.push(`Já existe um segmento com o slug "${slug}". Escolha outro.`);
    }
    if (!form.heroTitle.trim()) errors.push("Informe o título principal (hero) do segmento.");
    if (!isValidHexColor(form.accentColor)) {
      errors.push("A cor de destaque deve ser um hexadecimal válido (ex.: #1677FF).");
    }
    const demoPath = form.demoPath.trim();
    if (demoPath && !demoPath.startsWith("/") && !/^https?:\/\//i.test(demoPath)) {
      errors.push("O caminho da demonstração deve começar com / (ex.: /demo/advocacia) ou ser uma URL completa.");
    }
    if (form.offerMonthly.trim() && parseBRLToCents(form.offerMonthly) === null) {
      errors.push("A oferta mensal deve ser um valor válido em R$ (ou deixe vazio para usar o preço padrão).");
    }
    if (form.offerActivation.trim() && parseBRLToCents(form.offerActivation) === null) {
      errors.push("A oferta de ativação deve ser um valor válido em R$ (ou deixe vazio).");
    }
    const order = Number(form.sortOrder);
    if (!Number.isInteger(order) || order < 0) errors.push("A ordem de exibição deve ser um número inteiro (0 ou mais).");
    return errors;
  };

  const buildPayload = (activeOverride?: boolean) => ({
    slug: form.slug.trim(),
    label: form.label.trim(),
    heroTitle: form.heroTitle.trim(),
    heroSubtitle: form.heroSubtitle.trim(),
    accentColor: form.accentColor.trim(),
    iconName: form.iconName.trim(),
    demoPath: form.demoPath.trim(),
    templateSlug: form.templateSlug.trim(),
    offerMonthlyCents: form.offerMonthly.trim() ? parseBRLToCents(form.offerMonthly) : null,
    offerActivationCents: form.offerActivation.trim() ? parseBRLToCents(form.offerActivation) : null,
    sortOrder: Number(form.sortOrder),
    active: activeOverride ?? form.active,
  });

  const saveSegment = async () => {
    const errors = validateForm();
    setFormErrors(errors);
    if (errors.length) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const data = editingId
        ? await requestJson<{ segment?: StoreSegment }>(`/api/admin/store/segments/${editingId}`, {
            method: "PUT",
            body: JSON.stringify(buildPayload()),
          })
        : await requestJson<{ segment?: StoreSegment }>("/api/admin/store/segments", {
            method: "POST",
            body: JSON.stringify(buildPayload()),
          });
      if (data.segment) {
        const saved = data.segment;
        setSegments((current) => {
          const next = editingId
            ? current.map((segment) => (segment.id === saved.id ? saved : segment))
            : [...current, saved];
          return next.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        });
        setSuccess(editingId ? `Segmento "${saved.label}" atualizado.` : `Segmento "${saved.label}" criado.`);
      } else {
        await load();
        setSuccess(editingId ? "Segmento atualizado." : "Segmento criado.");
      }
      setFormOpen(false);
    } catch (e) {
      setFormErrors([e instanceof Error ? e.message : "Não foi possível salvar o segmento. Tente novamente."]);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (segment: StoreSegment) => {
    setTogglingId(segment.id);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ segment?: StoreSegment }>(`/api/admin/store/segments/${segment.id}`, {
        method: "PUT",
        body: JSON.stringify({
          slug: segment.slug,
          label: segment.label,
          heroTitle: segment.heroTitle,
          heroSubtitle: segment.heroSubtitle,
          accentColor: segment.accentColor,
          iconName: segment.iconName,
          demoPath: segment.demoPath,
          templateSlug: segment.templateSlug,
          offerMonthlyCents: segment.offerMonthlyCents ?? null,
          offerActivationCents: segment.offerActivationCents ?? null,
          sortOrder: segment.sortOrder,
          active: !segment.active,
        }),
      });
      const updated = data.segment || { ...segment, active: !segment.active };
      setSegments((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSuccess(
        updated.active
          ? `"${updated.label}" está ativo na loja.`
          : `"${updated.label}" foi pausado e saiu da vitrine.`,
      );
      setToggleConfirmId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível alterar o status do segmento.");
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black">Segmentos da Loja</h1>
          <p className="mt-1 text-slate-500">
            Os segmentos exibidos na vitrine (salão, advocacia, clínica…), com texto, cor, demonstração e oferta de cada um.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white shadow-sm hover:bg-blue-600"
        >
          <Plus className="h-5 w-5" /> Novo segmento
        </button>
      </div>

      <div className="mt-6 rounded-2xl border bg-white p-4">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, slug ou modelo…"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-sm font-bold text-slate-600">
        <span className="rounded-full bg-white px-3 py-1">{shown.length} no filtro</span>
        <span className="rounded-full bg-white px-3 py-1">{activeCount} ativos na loja</span>
        <span className="rounded-full bg-white px-3 py-1">{segments.length - activeCount} pausados</span>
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
          <Loader2 className="animate-spin" /> Carregando segmentos…
        </div>
      ) : !shown.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <LayoutGrid className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Nenhum segmento encontrado.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {segments.length
              ? "Ajuste a busca para ampliar o filtro."
              : "A loja ainda não tem segmentos. Cadastre o primeiro com o botão Novo segmento."}
          </p>
          {!segments.length && (
            <button
              onClick={openCreate}
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white"
            >
              <Plus className="h-5 w-5" /> Cadastrar primeiro segmento
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-4">Segmento</th>
                  <th className="p-4">Demonstração</th>
                  <th className="p-4">Modelo</th>
                  <th className="p-4">Oferta</th>
                  <th className="p-4">Ordem</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((segment) => {
                  const confirming = toggleConfirmId === segment.id;
                  return (
                    <tr key={segment.id} className={segment.active ? undefined : "bg-slate-50/70 text-slate-500"}>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-black text-white"
                            style={{ backgroundColor: isValidHexColor(segment.accentColor || "") ? segment.accentColor : "#1677FF" }}
                            aria-hidden="true"
                          >
                            {(segment.label || "?").slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="font-black text-slate-900">{segment.label}</p>
                            <p className="text-xs text-slate-500">
                              /{segment.slug}
                              {segment.iconName ? ` · ícone: ${segment.iconName}` : ""}
                            </p>
                            {segment.heroTitle && (
                              <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500">{segment.heroTitle}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4">{segment.demoPath || "—"}</td>
                      <td className="p-4">{segment.templateSlug || "—"}</td>
                      <td className="p-4">
                        {segment.offerMonthlyCents != null || segment.offerActivationCents != null ? (
                          <>
                            <span className="font-bold">{formatMoney(segment.offerMonthlyCents)}/mês</span>
                            <span className="block text-xs text-slate-500">
                              ativação {formatMoney(segment.offerActivationCents)}
                            </span>
                          </>
                        ) : (
                          "Padrão da loja"
                        )}
                      </td>
                      <td className="p-4">{segment.sortOrder ?? 0}</td>
                      <td className="p-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            segment.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {segment.active ? "Ativo" : "Pausado"}
                        </span>
                      </td>
                      <td className="p-4">
                        {confirming ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">
                              {segment.active ? "Pausar e tirar da vitrine?" : "Reativar na vitrine?"}
                            </span>
                            <button
                              onClick={() => void toggleActive(segment)}
                              disabled={togglingId === segment.id}
                              className="min-h-10 rounded-lg bg-[#1677FF] px-3 text-xs font-bold text-white disabled:opacity-60"
                            >
                              {togglingId === segment.id ? "Salvando…" : "Sim, confirmar"}
                            </button>
                            <button
                              onClick={() => setToggleConfirmId(null)}
                              className="min-h-10 rounded-lg border px-3 text-xs font-bold"
                            >
                              Voltar
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => openEdit(segment)}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50"
                            >
                              <Pencil className="h-4 w-4" /> Editar
                            </button>
                            <button
                              onClick={() => setToggleConfirmId(segment.id)}
                              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
                                segment.active
                                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                  : "bg-green-100 text-green-800 hover:bg-green-200"
                              }`}
                            >
                              {segment.active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                              {segment.active ? "Pausar" : "Ativar"}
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

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black">{editingId ? "Editar segmento" : "Novo segmento"}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  O texto e a cor aparecem na vitrine da loja e na página do segmento.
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
                <span className="text-sm font-bold text-slate-600">Nome do segmento *</span>
                <input
                  value={form.label}
                  onChange={(e) => updateForm({ label: e.target.value })}
                  placeholder="Ex.: Advocacia"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Slug (endereço) *</span>
                <input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    updateForm({ slug: e.target.value });
                  }}
                  placeholder="advocacia"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Título principal (hero) *</span>
                <input
                  value={form.heroTitle}
                  onChange={(e) => updateForm({ heroTitle: e.target.value })}
                  placeholder="Ex.: Site para escritórios de advocacia que agenda consultas sozinho"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Subtítulo</span>
                <textarea
                  value={form.heroSubtitle}
                  onChange={(e) => updateForm({ heroSubtitle: e.target.value })}
                  rows={2}
                  placeholder="Frase curta que explica o benefício para este segmento…"
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:border-[#1677FF]"
                />
              </label>
              <div className="block">
                <span className="text-sm font-bold text-slate-600">Cor de destaque</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={isValidHexColor(form.accentColor) ? form.accentColor : "#1677ff"}
                    onChange={(e) => updateForm({ accentColor: e.target.value.toUpperCase() })}
                    className="h-12 w-16 shrink-0 cursor-pointer rounded-xl border"
                    aria-label="Escolher cor de destaque"
                  />
                  <input
                    value={form.accentColor}
                    onChange={(e) => updateForm({ accentColor: e.target.value })}
                    placeholder="#1677FF"
                    className="min-h-12 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF]"
                  />
                </div>
              </div>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Ícone (nome)</span>
                <input
                  value={form.iconName}
                  onChange={(e) => updateForm({ iconName: e.target.value })}
                  placeholder="Ex.: scale, scissors, stethoscope"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Caminho da demonstração</span>
                <input
                  value={form.demoPath}
                  onChange={(e) => updateForm({ demoPath: e.target.value })}
                  placeholder="/demo/advocacia"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Modelo (template) padrão</span>
                <input
                  value={form.templateSlug}
                  onChange={(e) => updateForm({ templateSlug: e.target.value })}
                  placeholder="Ex.: advocacia-classico"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Oferta mensal (R$, opcional)</span>
                <input
                  value={form.offerMonthly}
                  onChange={(e) => updateForm({ offerMonthly: e.target.value })}
                  inputMode="decimal"
                  placeholder="49,00"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">Vazio = usa o preço padrão da loja.</span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Oferta de ativação (R$, opcional)</span>
                <input
                  value={form.offerActivation}
                  onChange={(e) => updateForm({ offerActivation: e.target.value })}
                  inputMode="decimal"
                  placeholder="197,00"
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
                <span className="mt-1 block text-xs text-slate-500">Menor número aparece primeiro.</span>
              </label>
              <label className="flex min-h-12 items-center gap-3 self-end rounded-xl border px-3">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => updateForm({ active: e.target.checked })}
                  className="h-5 w-5"
                />
                <span className="font-bold">Segmento ativo na loja</span>
              </label>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button onClick={() => setFormOpen(false)} className="min-h-12 rounded-xl border px-5 font-bold">
                Cancelar
              </button>
              <button
                onClick={() => void saveSegment()}
                disabled={saving}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-6 font-bold text-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-5 w-5 animate-spin" />}
                {editingId ? "Salvar alterações" : "Criar segmento"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
