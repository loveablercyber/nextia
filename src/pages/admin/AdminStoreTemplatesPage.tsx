import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ImageOff,
  LayoutTemplate,
  Loader2,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Search,
  X,
} from "lucide-react";
import { requestJson } from "../../lib/appData";

interface TemplatePalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
}

interface StoreTemplate {
  id: string;
  slug: string;
  segmentSlug: string;
  name: string;
  description: string;
  palette: TemplatePalette;
  cardLayout: string;
  iconSet: string;
  heroStyle: string;
  coverPhotoUrl: string;
  sortOrder: number;
  active: boolean;
}

interface SegmentOption {
  slug: string;
  label: string;
}

interface TemplateForm {
  slug: string;
  segmentSlug: string;
  name: string;
  description: string;
  palette: TemplatePalette;
  cardLayout: string;
  iconSet: string;
  heroStyle: string;
  coverPhotoUrl: string;
  sortOrder: string;
  active: boolean;
}

const CARD_LAYOUT_OPTIONS = [
  { value: "grade", label: "Grade" },
  { value: "lista", label: "Lista" },
  { value: "destaque", label: "Destaque" },
  { value: "mosaico", label: "Mosaico" },
];

const CARD_LAYOUT_LABELS: Record<string, string> = {
  grid: "Grade",
  grade: "Grade",
  list: "Lista",
  lista: "Lista",
  featured: "Destaque",
  destaque: "Destaque",
  mosaic: "Mosaico",
  mosaico: "Mosaico",
};

const ICON_SET_OPTIONS = [
  { value: "classico", label: "Clássico" },
  { value: "moderno", label: "Moderno" },
  { value: "minimalista", label: "Minimalista" },
  { value: "premium", label: "Premium" },
];

const ICON_SET_LABELS: Record<string, string> = {
  classic: "Clássico",
  classico: "Clássico",
  "clássico": "Clássico",
  modern: "Moderno",
  moderno: "Moderno",
  minimal: "Minimalista",
  minimalista: "Minimalista",
  premium: "Premium",
};

const HERO_STYLE_OPTIONS = [
  { value: "foto", label: "Foto" },
  { value: "gradiente", label: "Gradiente" },
  { value: "dividido", label: "Dividido" },
  { value: "centralizado", label: "Centralizado" },
];

const HERO_STYLE_LABELS: Record<string, string> = {
  photo: "Foto",
  foto: "Foto",
  gradient: "Gradiente",
  gradiente: "Gradiente",
  split: "Dividido",
  dividido: "Dividido",
  centered: "Centralizado",
  centralizado: "Centralizado",
};

const PALETTE_FIELDS: Array<{ key: keyof TemplatePalette; label: string }> = [
  { key: "primary", label: "Primária" },
  { key: "secondary", label: "Secundária" },
  { key: "accent", label: "Destaque" },
  { key: "background", label: "Fundo" },
  { key: "surface", label: "Superfície (cards)" },
  { key: "text", label: "Texto" },
];

const MIN_ACTIVE_PER_SEGMENT = 3;

function isValidHexColor(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(String(value || "").trim());
}

function safeColor(value: string, fallback = "#1677FF") {
  return isValidHexColor(value) ? value : fallback;
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizePalette(palette?: Partial<TemplatePalette> | null): TemplatePalette {
  return {
    primary: safeColor(palette?.primary || "#1677FF"),
    secondary: safeColor(palette?.secondary || "#7C3AED"),
    accent: safeColor(palette?.accent || "#DB2777"),
    background: safeColor(palette?.background || "#FFFFFF"),
    surface: safeColor(palette?.surface || "#F8FAFC"),
    text: safeColor(palette?.text || "#07162B"),
  };
}

const emptyForm: TemplateForm = {
  slug: "",
  segmentSlug: "",
  name: "",
  description: "",
  palette: normalizePalette(null),
  cardLayout: "grade",
  iconSet: "moderno",
  heroStyle: "foto",
  coverPhotoUrl: "",
  sortOrder: "0",
  active: true,
};

function PaletteSwatches({ palette, size = "md" }: { palette: TemplatePalette; size?: "sm" | "md" }) {
  const normalized = normalizePalette(palette);
  const dimension = size === "sm" ? "h-5 w-5" : "h-7 w-7";
  return (
    <span className="flex items-center gap-1" aria-label="Paleta de cores do modelo">
      {PALETTE_FIELDS.map((field) => (
        <span
          key={field.key}
          className={`${dimension} rounded-md border border-slate-200`}
          style={{ backgroundColor: normalized[field.key] }}
          title={`${field.label}: ${normalized[field.key]}`}
        />
      ))}
    </span>
  );
}

export default function AdminStoreTemplatesPage() {
  const [templates, setTemplates] = useState<StoreTemplate[]>([]);
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [segmentFilter, setSegmentFilter] = useState("");
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [toggleConfirmId, setToggleConfirmId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [templatesData, segmentsData] = await Promise.all([
        requestJson<{ templates: StoreTemplate[] }>("/api/admin/store/templates"),
        requestJson<{ segments: Array<{ slug: string; label: string }> }>("/api/admin/store/segments").catch(
          () => ({ segments: [] as Array<{ slug: string; label: string }> }),
        ),
      ]);
      const loadedTemplates = (templatesData.templates || []).map((template) => ({
        ...template,
        palette: normalizePalette(template.palette),
      }));
      setTemplates(loadedTemplates.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
      const fromApi = (segmentsData.segments || []).map((segment) => ({
        slug: segment.slug,
        label: segment.label || segment.slug,
      }));
      if (fromApi.length) {
        setSegments(fromApi);
      } else {
        const derived = [...new Set(loadedTemplates.map((template) => template.segmentSlug).filter(Boolean))].map(
          (slug) => ({ slug, label: slug }),
        );
        setSegments(derived);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os modelos da loja.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const segmentLabel = useCallback(
    (slug: string) => segments.find((segment) => segment.slug === slug)?.label || slug,
    [segments],
  );

  const countsBySegment = useMemo(() => {
    const counts = new Map<string, { total: number; active: number }>();
    for (const segment of segments) counts.set(segment.slug, { total: 0, active: 0 });
    for (const template of templates) {
      const current = counts.get(template.segmentSlug) || { total: 0, active: 0 };
      current.total += 1;
      if (template.active) current.active += 1;
      counts.set(template.segmentSlug, current);
    }
    return counts;
  }, [segments, templates]);

  const segmentsBelowMinimum = useMemo(
    () =>
      segments.filter(
        (segment) => (countsBySegment.get(segment.slug)?.active || 0) < MIN_ACTIVE_PER_SEGMENT,
      ),
    [segments, countsBySegment],
  );

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return templates.filter((template) => {
      if (segmentFilter && template.segmentSlug !== segmentFilter) return false;
      if (!term) return true;
      return [template.name, template.slug, template.description, segmentLabel(template.segmentSlug)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [templates, segmentFilter, search, segmentLabel]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      palette: normalizePalette(null),
      segmentSlug: segmentFilter || segments[0]?.slug || "",
      sortOrder: String(
        templates.filter((template) => template.segmentSlug === (segmentFilter || segments[0]?.slug)).length,
      ),
    });
    setSlugTouched(false);
    setFormErrors([]);
    setFormOpen(true);
  };

  const openEdit = (template: StoreTemplate) => {
    setEditingId(template.id);
    setForm({
      slug: template.slug || "",
      segmentSlug: template.segmentSlug || "",
      name: template.name || "",
      description: template.description || "",
      palette: normalizePalette(template.palette),
      cardLayout: template.cardLayout || "grade",
      iconSet: template.iconSet || "moderno",
      heroStyle: template.heroStyle || "foto",
      coverPhotoUrl: template.coverPhotoUrl || "",
      sortOrder: String(template.sortOrder ?? 0),
      active: template.active !== false,
    });
    setSlugTouched(true);
    setFormErrors([]);
    setFormOpen(true);
  };

  const updateForm = (patch: Partial<TemplateForm>) => {
    setForm((current) => {
      const next = { ...current, ...patch };
      if (patch.name !== undefined && !editingId && !slugTouched) {
        next.slug = slugify(patch.name);
      }
      return next;
    });
  };

  const updatePalette = (key: keyof TemplatePalette, value: string) => {
    setForm((current) => ({ ...current, palette: { ...current.palette, [key]: value } }));
  };

  const validateForm = (): string[] => {
    const errors: string[] = [];
    if (!form.name.trim()) errors.push("Informe o nome do modelo.");
    if (!form.segmentSlug) errors.push("Escolha o segmento deste modelo.");
    if (!editingId) {
      const slug = form.slug.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        errors.push("O slug deve ser kebab-case: só letras minúsculas, números e hífens (ex.: advocacia-classico).");
      } else if (templates.some((template) => template.slug === slug)) {
        errors.push(`Já existe um modelo com o slug "${slug}". Escolha outro.`);
      }
    }
    for (const field of PALETTE_FIELDS) {
      if (!isValidHexColor(form.palette[field.key])) {
        errors.push(`A cor "${field.label}" deve ser um hexadecimal válido (ex.: #1677FF).`);
      }
    }
    const cover = form.coverPhotoUrl.trim();
    if (cover && !cover.startsWith("/") && !/^https?:\/\//i.test(cover) && !cover.startsWith("data:image/")) {
      errors.push("A foto de capa deve ser um caminho (começando com /) ou uma URL completa (https://…).");
    }
    const order = Number(form.sortOrder);
    if (!Number.isInteger(order) || order < 0) errors.push("A ordem de exibição deve ser um número inteiro (0 ou mais).");
    return errors;
  };

  const buildPayload = (activeOverride?: boolean) => ({
    slug: form.slug.trim(),
    segmentSlug: form.segmentSlug,
    name: form.name.trim(),
    description: form.description.trim(),
    palette: { ...form.palette },
    cardLayout: form.cardLayout,
    iconSet: form.iconSet,
    heroStyle: form.heroStyle,
    coverPhotoUrl: form.coverPhotoUrl.trim(),
    sortOrder: Number(form.sortOrder),
    active: activeOverride ?? form.active,
  });

  const saveTemplate = async () => {
    const errors = validateForm();
    setFormErrors(errors);
    if (errors.length) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const data = editingId
        ? await requestJson<{ template?: StoreTemplate }>(`/api/admin/store/templates/${editingId}`, {
            method: "PUT",
            body: JSON.stringify(buildPayload()),
          })
        : await requestJson<{ template?: StoreTemplate }>("/api/admin/store/templates", {
            method: "POST",
            body: JSON.stringify(buildPayload()),
          });
      if (data.template) {
        const saved = { ...data.template, palette: normalizePalette(data.template.palette) };
        setTemplates((current) => {
          const next = editingId
            ? current.map((template) => (template.id === saved.id ? saved : template))
            : [...current, saved];
          return next.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        });
        setSuccess(editingId ? `Modelo "${saved.name}" atualizado.` : `Modelo "${saved.name}" criado.`);
      } else {
        await load();
        setSuccess(editingId ? "Modelo atualizado." : "Modelo criado.");
      }
      setFormOpen(false);
    } catch (e) {
      setFormErrors([e instanceof Error ? e.message : "Não foi possível salvar o modelo. Tente novamente."]);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (template: StoreTemplate) => {
    setTogglingId(template.id);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ template?: StoreTemplate }>(`/api/admin/store/templates/${template.id}`, {
        method: "PUT",
        body: JSON.stringify({
          slug: template.slug,
          segmentSlug: template.segmentSlug,
          name: template.name,
          description: template.description,
          palette: { ...normalizePalette(template.palette) },
          cardLayout: template.cardLayout,
          iconSet: template.iconSet,
          heroStyle: template.heroStyle,
          coverPhotoUrl: template.coverPhotoUrl,
          sortOrder: template.sortOrder,
          active: !template.active,
        }),
      });
      const updated = data.template
        ? { ...data.template, palette: normalizePalette(data.template.palette) }
        : { ...template, active: !template.active };
      setTemplates((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSuccess(
        updated.active
          ? `"${updated.name}" está ativo para os clientes de ${segmentLabel(updated.segmentSlug)}.`
          : `"${updated.name}" foi pausado.`,
      );
      setToggleConfirmId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível alterar o status do modelo.");
    } finally {
      setTogglingId(null);
    }
  };

  const cardLayoutOptions = useMemo(() => {
    const options = [...CARD_LAYOUT_OPTIONS];
    if (form.cardLayout && !options.some((option) => option.value === form.cardLayout)) {
      options.push({ value: form.cardLayout, label: CARD_LAYOUT_LABELS[form.cardLayout] || form.cardLayout });
    }
    return options;
  }, [form.cardLayout]);

  const iconSetOptions = useMemo(() => {
    const options = [...ICON_SET_OPTIONS];
    if (form.iconSet && !options.some((option) => option.value === form.iconSet)) {
      options.push({ value: form.iconSet, label: ICON_SET_LABELS[form.iconSet] || form.iconSet });
    }
    return options;
  }, [form.iconSet]);

  const heroStyleOptions = useMemo(() => {
    const options = [...HERO_STYLE_OPTIONS];
    if (form.heroStyle && !options.some((option) => option.value === form.heroStyle)) {
      options.push({ value: form.heroStyle, label: HERO_STYLE_LABELS[form.heroStyle] || form.heroStyle });
    }
    return options;
  }, [form.heroStyle]);

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black">Modelos da Loja</h1>
          <p className="mt-1 text-slate-500">
            Modelos de site por segmento: paleta de cores, layout dos cards, ícones e estilo do topo. O cliente escolhe no painel dele.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white shadow-sm hover:bg-blue-600"
        >
          <Plus className="h-5 w-5" /> Novo modelo
        </button>
      </div>

      {/* Contador por segmento */}
      <div className="mt-6 rounded-2xl border bg-white p-4">
        <p className="text-sm font-bold text-slate-600">Modelos por segmento</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {segments.map((segment) => {
            const counts = countsBySegment.get(segment.slug) || { total: 0, active: 0 };
            const below = counts.active < MIN_ACTIVE_PER_SEGMENT;
            return (
              <button
                key={segment.slug}
                onClick={() => setSegmentFilter(segmentFilter === segment.slug ? "" : segment.slug)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-bold ${
                  segmentFilter === segment.slug
                    ? "bg-[#07162B] text-white"
                    : below
                      ? "bg-amber-100 text-amber-900"
                      : "bg-slate-100 text-slate-700"
                }`}
                title={below ? `Menos de ${MIN_ACTIVE_PER_SEGMENT} modelos ativos neste segmento` : undefined}
              >
                {below && <AlertTriangle className="h-4 w-4" />}
                {segment.label}: {counts.active} {counts.active === 1 ? "modelo" : "modelos"}
                {counts.total !== counts.active ? ` (${counts.total} no total)` : ""}
              </button>
            );
          })}
          {!segments.length && <span className="text-sm text-slate-500">Nenhum segmento carregado ainda.</span>}
        </div>
        {segmentsBelowMinimum.length > 0 && (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {segmentsBelowMinimum.length === 1
              ? `O segmento ${segmentsBelowMinimum[0].label} tem menos de ${MIN_ACTIVE_PER_SEGMENT} modelos ativos. Crie ou ative modelos para o cliente ter escolha.`
              : `${segmentsBelowMinimum.length} segmentos têm menos de ${MIN_ACTIVE_PER_SEGMENT} modelos ativos: ${segmentsBelowMinimum.map((segment) => segment.label).join(", ")}.`}
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-[1fr_280px]">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, slug ou descrição…"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <select
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value)}
          className="min-h-12 rounded-xl border bg-white px-3 font-bold"
          aria-label="Filtrar por segmento"
        >
          <option value="">Todos os segmentos</option>
          {segments.map((segment) => (
            <option key={segment.slug} value={segment.slug}>
              {segment.label}
            </option>
          ))}
        </select>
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
          <Loader2 className="animate-spin" /> Carregando modelos…
        </div>
      ) : !shown.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <LayoutTemplate className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Nenhum modelo encontrado.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {templates.length
              ? "Ajuste o segmento ou a busca para ampliar o filtro."
              : "Ainda não há modelos. Crie o primeiro com o botão Novo modelo."}
          </p>
          {!templates.length && (
            <button
              onClick={openCreate}
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white"
            >
              <Plus className="h-5 w-5" /> Criar primeiro modelo
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-4">Modelo</th>
                  <th className="p-4">Segmento</th>
                  <th className="p-4">Paleta</th>
                  <th className="p-4">Layout / Ícones / Topo</th>
                  <th className="p-4">Ordem</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((template) => {
                  const confirming = toggleConfirmId === template.id;
                  const palette = normalizePalette(template.palette);
                  return (
                    <tr key={template.id} className={template.active ? undefined : "bg-slate-50/70 text-slate-500"}>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          {template.coverPhotoUrl ? (
                            <img
                              src={template.coverPhotoUrl}
                              alt=""
                              className="h-12 w-16 shrink-0 rounded-xl border object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span
                              className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl border text-slate-400"
                              style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.accent})` }}
                            >
                              <ImageOff className="h-5 w-5 text-white/80" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-black text-slate-900">{template.name}</p>
                            <p className="font-mono text-xs text-slate-500">{template.slug}</p>
                            {template.description && (
                              <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500">{template.description}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4">{segmentLabel(template.segmentSlug)}</td>
                      <td className="p-4">
                        <PaletteSwatches palette={palette} size="sm" />
                      </td>
                      <td className="p-4">
                        {CARD_LAYOUT_LABELS[template.cardLayout] || template.cardLayout}
                        <span className="block text-xs text-slate-500">
                          Ícones {ICON_SET_LABELS[template.iconSet] || template.iconSet} · Topo{" "}
                          {HERO_STYLE_LABELS[template.heroStyle] || template.heroStyle}
                        </span>
                      </td>
                      <td className="p-4">{template.sortOrder ?? 0}</td>
                      <td className="p-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            template.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {template.active ? "Ativo" : "Pausado"}
                        </span>
                      </td>
                      <td className="p-4">
                        {confirming ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">
                              {template.active ? "Pausar este modelo?" : "Reativar este modelo?"}
                            </span>
                            <button
                              onClick={() => void toggleActive(template)}
                              disabled={togglingId === template.id}
                              className="min-h-10 rounded-lg bg-[#1677FF] px-3 text-xs font-bold text-white disabled:opacity-60"
                            >
                              {togglingId === template.id ? "Salvando…" : "Sim, confirmar"}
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
                              onClick={() => openEdit(template)}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50"
                            >
                              <Pencil className="h-4 w-4" /> Editar
                            </button>
                            <button
                              onClick={() => setToggleConfirmId(template.id)}
                              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
                                template.active
                                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                  : "bg-green-100 text-green-800 hover:bg-green-200"
                              }`}
                            >
                              {template.active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                              {template.active ? "Pausar" : "Ativar"}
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
                <h2 className="text-2xl font-black">{editingId ? "Editar modelo" : "Novo modelo"}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  A paleta e os estilos definem como o site do cliente aparece com este modelo.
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

            {/* Prévia rápida da paleta */}
            <div
              className="mt-5 overflow-hidden rounded-2xl border"
              style={{ backgroundColor: safeColor(form.palette.background, "#FFFFFF") }}
              aria-label="Prévia da paleta"
            >
              <div
                className="flex items-center justify-between px-4 py-3"
                style={{
                  background:
                    form.heroStyle === "gradient" || form.heroStyle === "gradiente"
                      ? `linear-gradient(90deg, ${safeColor(form.palette.primary)}, ${safeColor(form.palette.accent)})`
                      : safeColor(form.palette.primary),
                }}
              >
                <span className="font-black text-white">{form.name.trim() || "Nome do modelo"}</span>
                <PaletteSwatches palette={form.palette} size="sm" />
              </div>
              <div className="grid gap-2 p-4 sm:grid-cols-3">
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="rounded-xl border p-3"
                    style={{ backgroundColor: safeColor(form.palette.surface, "#F8FAFC") }}
                  >
                    <span
                      className="block h-2 w-10 rounded-full"
                      style={{ backgroundColor: safeColor(form.palette.secondary) }}
                    />
                    <span className="mt-2 block text-sm font-bold" style={{ color: safeColor(form.palette.text, "#07162B") }}>
                      Serviço {item}
                    </span>
                    <span className="text-xs" style={{ color: safeColor(form.palette.text, "#07162B") }}>
                      Texto de exemplo do card.
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Nome do modelo *</span>
                <input
                  value={form.name}
                  onChange={(e) => updateForm({ name: e.target.value })}
                  placeholder="Ex.: Advocacia Clássico"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Slug</span>
                <input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    updateForm({ slug: e.target.value });
                  }}
                  disabled={Boolean(editingId)}
                  placeholder="advocacia-classico"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF] disabled:bg-slate-100"
                />
                {editingId && (
                  <span className="mt-1 block text-xs text-slate-500">O slug não muda depois de criado.</span>
                )}
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Segmento *</span>
                <select
                  value={form.segmentSlug}
                  onChange={(e) => updateForm({ segmentSlug: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  <option value="">Escolha o segmento…</option>
                  {segments.map((segment) => (
                    <option key={segment.slug} value={segment.slug}>
                      {segment.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Foto de capa (caminho ou URL)</span>
                <input
                  value={form.coverPhotoUrl}
                  onChange={(e) => updateForm({ coverPhotoUrl: e.target.value })}
                  placeholder="/loja/modelos/advocacia-classico.jpg"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Descrição</span>
                <textarea
                  value={form.description}
                  onChange={(e) => updateForm({ description: e.target.value })}
                  rows={2}
                  placeholder="Para quem este modelo combina, qual o clima visual…"
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:border-[#1677FF]"
                />
              </label>

              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-bold text-slate-600">Paleta de cores</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {PALETTE_FIELDS.map((field) => (
                    <div key={field.key} className="block">
                      <span className="text-sm font-bold text-slate-600">{field.label}</span>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          type="color"
                          value={safeColor(form.palette[field.key], "#1677ff").toLowerCase()}
                          onChange={(e) => updatePalette(field.key, e.target.value.toUpperCase())}
                          className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border"
                          aria-label={`Escolher cor ${field.label}`}
                        />
                        <input
                          value={form.palette[field.key]}
                          onChange={(e) => updatePalette(field.key, e.target.value)}
                          placeholder="#1677FF"
                          className="min-h-11 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </fieldset>

              <label className="block">
                <span className="text-sm font-bold text-slate-600">Layout dos cards</span>
                <select
                  value={form.cardLayout}
                  onChange={(e) => updateForm({ cardLayout: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  {cardLayoutOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Conjunto de ícones</span>
                <select
                  value={form.iconSet}
                  onChange={(e) => updateForm({ iconSet: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  {iconSetOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Estilo do topo (hero)</span>
                <select
                  value={form.heroStyle}
                  onChange={(e) => updateForm({ heroStyle: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  {heroStyleOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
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
                <span className="font-bold">Modelo ativo para os clientes</span>
              </label>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button onClick={() => setFormOpen(false)} className="min-h-12 rounded-xl border px-5 font-bold">
                Cancelar
              </button>
              <button
                onClick={() => void saveTemplate()}
                disabled={saving}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-6 font-bold text-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-5 w-5 animate-spin" />}
                {editingId ? "Salvar alterações" : "Criar modelo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
