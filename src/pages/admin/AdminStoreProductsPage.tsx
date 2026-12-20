import { useCallback, useEffect, useMemo, useState } from "react";
import { storePhoto } from '../../data/storePhotos';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImageOff,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  Power,
  ExternalLink,
  PowerOff,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { requestJson } from "../../lib/appData";

interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  salePriceCents: number;
  costCents: number;
  marginCents: number;
  supplier: string;
  photoUrl: string;
  deliveryDays: number;
  kind: string;
  recurring: boolean;
  badge: string;
  active: boolean;
  sortOrder: number;
  pricingMode?: string | null;
  marginPercent?: number | null;
  minMarginPercent?: number | null;
  baseQuantity?: number | null;
  productionDays?: number | null;
  costPending?: boolean | null;
  supplierFeePercent?: number | null;
  supplierFeeFixedCents?: number | null;
  supplierFeeCents?: number | null;
  netProfitCents?: number | null;
  sourceUrl?: string | null;
  saleRounding?: string | null;
  costMatrix?: Record<string, Record<string, number>> | null;
  matrixGroupKey?: string | null;
}

interface ProductForm {
  slug: string;
  name: string;
  category: string;
  description: string;
  salePrice: string;
  cost: string;
  supplier: string;
  photoUrl: string;
  deliveryDays: string;
  kind: string;
  recurring: boolean;
  badge: string;
  sortOrder: string;
  pricingMode: string;
  marginPercent: string;
  minMarginPercent: string;
  baseQuantity: string;
  productionDays: string;
  costPending: boolean;
  supplierFeePercent: string;
  supplierFeeFixed: string;
  saleRounding: string;
  costMatrix: string;
  matrixGroupKey: string;
  sourceUrl: string;
}

interface ProductOption {
  id: string;
  optionKey: string;
  label: string;
  costDeltaCents: number;
  costScope: string;
  quantityValue?: number | null;
  marginPercent?: number | null;
  isDefault: boolean;
  sortOrder: number;
  active: boolean;
}

interface OptionGroup {
  id: string;
  groupKey: string;
  label: string;
  inputType: string;
  required: boolean;
  sortOrder: number;
  active: boolean;
  minValue?: number | null;
  maxValue?: number | null;
  options: ProductOption[];
}

interface GroupForm {
  groupKey: string;
  label: string;
  inputType: string;
  required: boolean;
  active: boolean;
  sortOrder: string;
  minValue: string;
  maxValue: string;
}

interface OptionForm {
  optionKey: string;
  label: string;
  costDelta: string;
  costScope: string;
  quantityValue: string;
  marginPercent: string;
  isDefault: boolean;
  active: boolean;
  sortOrder: string;
}

const KIND_OPTIONS = [
  { value: "produto", label: "Produto físico" },
  { value: "servico", label: "Serviço" },
  { value: "digital", label: "Digital / assinatura" },
];

const SUGGESTED_CATEGORIES = [
  "Salão e beleza",
  "Gráfica e papelaria",
  "Equipamentos",
  "Móveis",
  "Digital",
  "Serviços",
];

const PRICING_MODE_OPTIONS = [
  { value: "fixed", label: "Fixo" },
  { value: "per_unit", label: "Por unidade" },
  { value: "per_m2", label: "Por m²" },
  { value: "matrix", label: "Matriz (variação × quantidade)" },
];

const PRICING_MODE_LABELS: Record<string, string> = {
  fixed: "Fixo",
  fixo: "Fixo",
  per_unit: "Por unidade",
  por_unidade: "Por unidade",
  unit: "Por unidade",
  per_m2: "Por m²",
  por_m2: "Por m²",
  m2: "Por m²",
  area: "Por m²",
  matrix: "Matriz (variação × quantidade)",
  matriz: "Matriz (variação × quantidade)",
};

const INPUT_TYPE_OPTIONS = [
  { value: "select", label: "Seleção (lista de opções)" },
  { value: "quantity", label: "Quantidade livre (número)" },
  { value: "quantity_select", label: "Quantidade em faixas (opções)" },
  { value: "dimensions", label: "Medidas (largura × altura)" },
  { value: "art", label: "Arte (envio de arquivo)" },
  { value: "toggle", label: "Sim / Não (liga/desliga)" },
];

const INPUT_TYPE_LABELS: Record<string, string> = {
  select: "Seleção",
  quantity: "Quantidade livre",
  quantidade: "Quantidade livre",
  quantity_select: "Quantidade em faixas",
  dimensions: "Medidas",
  art: "Arte",
  toggle: "Sim / Não",
  number: "Número",
  boolean: "Sim / Não",
  text: "Texto livre",
};

const COST_SCOPE_OPTIONS = [
  { value: "unit", label: "Por unidade" },
  { value: "total", label: "No total do pedido" },
];

const COST_SCOPE_LABELS: Record<string, string> = {
  unit: "por unidade",
  unidade: "por unidade",
  per_unit: "por unidade",
  total: "no total",
};

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatMoney(cents?: number | null) {
  return money.format(Number(cents || 0) / 100);
}

function centsToInput(cents?: number | null) {
  return (Number(cents || 0) / 100).toFixed(2).replace(".", ",");
}

/** Converte um valor digitado em R$ ("49,90", "49.90", "1.234,56") para centavos. Retorna null se inválido. */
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

/** Como parseBRLToCents, mas aceita valor negativo (desconto de opção). */
function parseSignedBRLToCents(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const negative = trimmed.startsWith("-");
  const parsed = parseBRLToCents(trimmed.replace(/^-/, ""));
  if (parsed === null) return null;
  return negative ? -parsed : parsed;
}

function signedCentsToInput(cents?: number | null) {
  const value = Number(cents || 0);
  const formatted = (Math.abs(value) / 100).toFixed(2).replace(".", ",");
  return value < 0 ? `-${formatted}` : formatted;
}

/** Número digitado com vírgula ou ponto ("1,5", "100"). Retorna null se vazio/inválido. */
function parseDecimal(value: string): number | null {
  const cleaned = value.trim().replace(/\./g, (match, _offset: number, whole: string) =>
    whole.includes(",") ? "" : match,
  );
  const normalized = cleaned.replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function decimalToInput(value?: number | null) {
  if (value === null || value === undefined) return "";
  return String(value).replace(".", ",");
}

function formatPercent(value: number) {
  return `${value.toFixed(1).replace(".", ",")}%`;
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function marginPercent(saleCents: number, marginCents: number) {
  if (!saleCents) return 0;
  return (marginCents / saleCents) * 100;
}

const emptyForm: ProductForm = {
  slug: "",
  name: "",
  category: "",
  description: "",
  salePrice: "",
  cost: "",
  supplier: "",
  photoUrl: "",
  deliveryDays: "7",
  kind: "produto",
  recurring: false,
  badge: "",
  sortOrder: "0",
  pricingMode: "fixed",
  marginPercent: "40",
  minMarginPercent: "25",
  baseQuantity: "1",
  productionDays: "0",
  costPending: false,
  supplierFeePercent: "0",
  supplierFeeFixed: "0,00",
  saleRounding: "none",
  costMatrix: "",
  matrixGroupKey: "",
  sourceUrl: "",
};

const emptyGroupForm: GroupForm = {
  groupKey: "",
  label: "",
  inputType: "select",
  required: false,
  active: true,
  sortOrder: "0",
  minValue: "",
  maxValue: "",
};

const emptyOptionForm: OptionForm = {
  optionKey: "",
  label: "",
  costDelta: "0,00",
  costScope: "unit",
  quantityValue: "",
  marginPercent: "",
  isDefault: false,
  active: true,
  sortOrder: "0",
};

export default function AdminStoreProductsPage() {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [toggleConfirmId, setToggleConfirmId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Atributos e opções do produto em edição
  const [attributesOpen, setAttributesOpen] = useState(true);
  const [optionGroups, setOptionGroups] = useState<OptionGroup[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState("");
  const [optionsSuccess, setOptionsSuccess] = useState("");
  const [groupFormOpen, setGroupFormOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState<GroupForm>(emptyGroupForm);
  const [groupKeyTouched, setGroupKeyTouched] = useState(false);
  const [groupErrors, setGroupErrors] = useState<string[]>([]);
  const [groupSaving, setGroupSaving] = useState(false);
  const [optionFormTarget, setOptionFormTarget] = useState<{ groupId: string; optionId: string | null } | null>(null);
  const [optionForm, setOptionForm] = useState<OptionForm>(emptyOptionForm);
  const [optionKeyTouched, setOptionKeyTouched] = useState(false);
  const [optionErrors, setOptionErrors] = useState<string[]>([]);
  const [optionSaving, setOptionSaving] = useState(false);
  const [deleteOptionConfirmId, setDeleteOptionConfirmId] = useState<string | null>(null);
  const [deletingOptionId, setDeletingOptionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await requestJson<{ products: StoreProduct[] }>("/api/admin/store/products");
      setProducts(data.products || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os produtos da loja.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const fromProducts = products.map((p) => p.category).filter(Boolean);
    return [...new Set([...fromProducts, ...SUGGESTED_CATEGORIES])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [products]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter && p.category !== categoryFilter) return false;
      if (!term) return true;
      return [p.name, p.slug, p.category, p.supplier, p.badge]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [products, search, categoryFilter]);

  const activeCount = products.filter((p) => p.active).length;

  const formSaleCents = parseBRLToCents(form.salePrice) ?? 0;
  const formCostCents = parseBRLToCents(form.cost) ?? 0;
  const formMarginCents = formSaleCents - formCostCents;
  const formMarginPct = marginPercent(formSaleCents, formMarginCents);
  const formMarkupPct = formCostCents > 0 ? (formMarginCents / formCostCents) * 100 : 0;
  const formMarginPercentValue = parseDecimal(form.marginPercent) ?? 0;
  const formMinMarginPercentValue = parseDecimal(form.minMarginPercent) ?? 0;
  const belowMinMargin =
    formCostCents > 0 && formMinMarginPercentValue > 0 && formMarkupPct < formMinMarginPercentValue;

  const loadOptions = useCallback(async (productId: string) => {
    setOptionsLoading(true);
    setOptionsError("");
    try {
      const data = await requestJson<{ groups: OptionGroup[] }>(`/api/admin/store/products/${productId}/options`);
      setOptionGroups(
        (data.groups || []).map((group) => ({ ...group, options: group.options || [] })),
      );
    } catch (e) {
      setOptionGroups([]);
      setOptionsError(e instanceof Error ? e.message : "Não foi possível carregar os atributos deste produto.");
    } finally {
      setOptionsLoading(false);
    }
  }, []);

  const resetOptionsState = () => {
    setOptionGroups([]);
    setOptionsError("");
    setOptionsSuccess("");
    setGroupFormOpen(false);
    setEditingGroupId(null);
    setGroupForm(emptyGroupForm);
    setGroupErrors([]);
    setOptionFormTarget(null);
    setOptionForm(emptyOptionForm);
    setOptionErrors([]);
    setDeleteOptionConfirmId(null);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setSlugTouched(false);
    setFormErrors([]);
    resetOptionsState();
    setFormOpen(true);
  };

  const openEdit = (product: StoreProduct) => {
    setEditingId(product.id);
    setForm({
      slug: product.slug || "",
      name: product.name || "",
      category: product.category || "",
      description: product.description || "",
      salePrice: centsToInput(product.salePriceCents),
      cost: centsToInput(product.costCents),
      supplier: product.supplier || "",
      photoUrl: product.photoUrl || "",
      deliveryDays: String(product.deliveryDays ?? 0),
      kind: product.kind || "produto",
      recurring: Boolean(product.recurring),
      badge: product.badge || "",
      sortOrder: String(product.sortOrder ?? 0),
      pricingMode: product.pricingMode || "fixed",
      marginPercent: decimalToInput(product.marginPercent ?? 40),
      minMarginPercent: decimalToInput(product.minMarginPercent ?? 25),
      baseQuantity: decimalToInput(product.baseQuantity ?? 1),
      productionDays: String(product.productionDays ?? 0),
      costPending: Boolean(product.costPending),
      supplierFeePercent: String(product.supplierFeePercent ?? 0),
      supplierFeeFixed: centsToInput(product.supplierFeeFixedCents ?? 0),
      saleRounding: product.saleRounding || "none",
      costMatrix: product.costMatrix ? JSON.stringify(product.costMatrix, null, 2) : "",
      matrixGroupKey: product.matrixGroupKey || "",
      sourceUrl: product.sourceUrl || "",
    });
    setSlugTouched(true);
    setFormErrors([]);
    resetOptionsState();
    setAttributesOpen(true);
    setFormOpen(true);
    void loadOptions(product.id);
  };

  const updateForm = (patch: Partial<ProductForm>) => {
    setForm((current) => {
      const next = { ...current, ...patch };
      if (patch.name !== undefined && !editingId && !slugTouched) {
        next.slug = slugify(patch.name);
      }
      return next;
    });
  };

  const validateForm = (): string[] => {
    const errors: string[] = [];
    const slug = form.slug.trim();
    if (!form.name.trim()) errors.push("Informe o nome do produto.");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      errors.push("O slug deve ser kebab-case: só letras minúsculas, números e hífens (ex.: kit-sala-de-espera).");
    } else if (products.some((p) => p.slug === slug && p.id !== editingId)) {
      errors.push(`Já existe um produto com o slug "${slug}". Escolha outro.`);
    }
    if (!form.category.trim()) errors.push("Informe a categoria.");
    const sale = parseBRLToCents(form.salePrice);
    if (sale === null || sale <= 0) errors.push("Informe um preço de venda válido, maior que zero.");
    const cost = parseBRLToCents(form.cost);
    if (cost === null) errors.push("Informe o custo do fornecedor (use 0,00 se não houver custo).");
    const photo = form.photoUrl.trim();
    if (photo && !photo.startsWith("/loja/") && !/^https?:\/\//i.test(photo)) {
      errors.push("A foto deve ser um caminho da loja (começando com /loja/) ou uma URL completa (https://…).");
    }
    const days = Number(form.deliveryDays);
    if (!Number.isInteger(days) || days < 0) errors.push("O prazo de entrega deve ser um número inteiro de dias (0 ou mais).");
    const order = Number(form.sortOrder);
    if (!Number.isInteger(order) || order < 0) errors.push("A ordem de exibição deve ser um número inteiro (0 ou mais).");
    const marginPct = parseDecimal(form.marginPercent);
    if (marginPct === null || marginPct < 0 || marginPct > 1000) {
      errors.push("Informe a margem aplicada sobre o custo (%) — um número de 0 a 1000.");
    }
    const minMarginPct = parseDecimal(form.minMarginPercent);
    if (minMarginPct === null || minMarginPct < 0 || minMarginPct > 1000) {
      errors.push("Informe a margem mínima (%) do Margin Guard — um número de 0 a 1000.");
    }
    const baseQty = parseDecimal(form.baseQuantity);
    if (baseQty === null || baseQty < 0) {
      errors.push("Informe a quantidade base (0 ou mais). Use 1 para preço fixo simples.");
    }
    return errors;
  };

  const saveProduct = async () => {
    const errors = validateForm();
    setFormErrors(errors);
    if (errors.length) return;
    setSaving(true);
    setError("");
    setSuccess("");
    const payload = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      salePriceCents: parseBRLToCents(form.salePrice) ?? 0,
      costCents: parseBRLToCents(form.cost) ?? 0,
      supplier: form.supplier.trim(),
      photoUrl: form.photoUrl.trim(),
      deliveryDays: Number(form.deliveryDays),
      kind: form.kind,
      recurring: form.recurring,
      badge: form.badge.trim(),
      sortOrder: Number(form.sortOrder),
      pricingMode: form.pricingMode,
      marginPercent: parseDecimal(form.marginPercent) ?? 0,
      minMarginPercent: parseDecimal(form.minMarginPercent) ?? 0,
      baseQuantity: parseDecimal(form.baseQuantity) ?? 1,
      productionDays: Number(form.productionDays) || 0,
      costPending: form.costPending,
      supplierFeePercent: Number(String(form.supplierFeePercent).replace(",", ".")) || 0,
      supplierFeeFixedCents: parseBRLToCents(form.supplierFeeFixed) ?? 0,
      saleRounding: form.saleRounding,
      costMatrix: (() => {
        const raw = form.costMatrix.trim();
        if (!raw) return null;
        try { return JSON.parse(raw); } catch { return raw; }
      })(),
      matrixGroupKey: form.matrixGroupKey.trim() || null,
      sourceUrl: form.sourceUrl.trim() || null,
    };
    try {
      const data = editingId
        ? await requestJson<{ product: StoreProduct }>(`/api/admin/store/products/${editingId}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          })
        : await requestJson<{ product: StoreProduct }>("/api/admin/store/products", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      const saved = data.product;
      if (!saved) {
        await load();
        setSuccess(editingId ? "Produto atualizado." : "Produto criado.");
        setFormOpen(false);
        return;
      }
      setProducts((current) =>
        editingId ? current.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...current],
      );
      if (!editingId) {
        // Produto recém-criado: mantém o formulário aberto em modo edição para configurar atributos.
        setEditingId(saved.id);
        setSuccess(`Produto "${saved.name}" criado. Agora você pode configurar os atributos e opções abaixo.`);
        setAttributesOpen(true);
        void loadOptions(saved.id);
      } else {
        setSuccess(`Produto "${saved.name}" atualizado.`);
        setFormOpen(false);
      }
    } catch (e) {
      // Erros do servidor (incl. Margin Guard) aparecem aqui, sem fechar o formulário.
      setFormErrors([e instanceof Error ? e.message : "Não foi possível salvar o produto. Tente novamente."]);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (product: StoreProduct) => {
    setTogglingId(product.id);
    setError("");
    setSuccess("");
    try {
      const data = await requestJson<{ product: StoreProduct }>(`/api/admin/store/products/${product.id}`, {
        method: "PUT",
        body: JSON.stringify({
          slug: product.slug,
          name: product.name,
          category: product.category,
          description: product.description,
          salePriceCents: product.salePriceCents,
          costCents: product.costCents,
          supplier: product.supplier,
          photoUrl: product.photoUrl,
          deliveryDays: product.deliveryDays,
          kind: product.kind,
          recurring: product.recurring,
          badge: product.badge,
          sortOrder: product.sortOrder,
          pricingMode: product.pricingMode || "fixed",
          marginPercent: product.marginPercent ?? 40,
          minMarginPercent: product.minMarginPercent ?? 25,
          baseQuantity: product.baseQuantity ?? 1,
          productionDays: product.productionDays ?? 0,
          costPending: Boolean(product.costPending),
          supplierFeePercent: product.supplierFeePercent ?? 0,
          supplierFeeFixedCents: product.supplierFeeFixedCents ?? 0,
          saleRounding: product.saleRounding || "none",
          costMatrix: product.costMatrix ?? null,
          matrixGroupKey: product.matrixGroupKey ?? null,
          active: !product.active,
        }),
      });
      const updated = data.product || { ...product, active: !product.active };
      setProducts((current) => current.map((p) => (p.id === updated.id ? updated : p)));
      setSuccess(updated.active ? `"${updated.name}" está ativo na loja.` : `"${updated.name}" foi pausado e saiu da loja.`);
      setToggleConfirmId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível alterar o status do produto.");
    } finally {
      setTogglingId(null);
    }
  };

  // ---------- Atributos e opções ----------

  const optionSaleCents = (costDeltaCents: number) =>
    Math.round(costDeltaCents * (1 + formMarginPercentValue / 100));

  const openCreateGroup = () => {
    setEditingGroupId(null);
    setGroupForm({ ...emptyGroupForm, sortOrder: String(optionGroups.length) });
    setGroupKeyTouched(false);
    setGroupErrors([]);
    setGroupFormOpen(true);
  };

  const openEditGroup = (group: OptionGroup) => {
    setEditingGroupId(group.id);
    setGroupForm({
      groupKey: group.groupKey || "",
      label: group.label || "",
      inputType: group.inputType || "select",
      required: Boolean(group.required),
      active: group.active !== false,
      sortOrder: String(group.sortOrder ?? 0),
      minValue: decimalToInput(group.minValue),
      maxValue: decimalToInput(group.maxValue),
    });
    setGroupKeyTouched(true);
    setGroupErrors([]);
    setGroupFormOpen(true);
  };

  const updateGroupForm = (patch: Partial<GroupForm>) => {
    setGroupForm((current) => {
      const next = { ...current, ...patch };
      if (patch.label !== undefined && !editingGroupId && !groupKeyTouched) {
        next.groupKey = slugify(patch.label);
      }
      return next;
    });
  };

  const validateGroupForm = (): string[] => {
    const errors: string[] = [];
    if (!groupForm.label.trim()) errors.push("Informe o nome do atributo (ex.: Papel).");
    if (!editingGroupId) {
      const key = groupForm.groupKey.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)) {
        errors.push("A chave do atributo deve ser kebab-case (ex.: tipo-de-papel).");
      } else if (optionGroups.some((g) => g.groupKey === key)) {
        errors.push(`Já existe um atributo com a chave "${key}" neste produto.`);
      }
    }
    const order = Number(groupForm.sortOrder);
    if (!Number.isInteger(order) || order < 0) errors.push("A ordem do atributo deve ser um número inteiro (0 ou mais).");
    const min = groupForm.minValue.trim() ? parseDecimal(groupForm.minValue) : null;
    const max = groupForm.maxValue.trim() ? parseDecimal(groupForm.maxValue) : null;
    if (groupForm.minValue.trim() && min === null) errors.push("O valor mínimo deve ser um número.");
    if (groupForm.maxValue.trim() && max === null) errors.push("O valor máximo deve ser um número.");
    if (min !== null && max !== null && min > max) errors.push("O valor mínimo não pode ser maior que o máximo.");
    return errors;
  };

  const saveGroup = async () => {
    if (!editingId) return;
    const errors = validateGroupForm();
    setGroupErrors(errors);
    if (errors.length) return;
    setGroupSaving(true);
    setOptionsError("");
    setOptionsSuccess("");
    const minValue = groupForm.minValue.trim() ? parseDecimal(groupForm.minValue) : null;
    const maxValue = groupForm.maxValue.trim() ? parseDecimal(groupForm.maxValue) : null;
    try {
      if (editingGroupId) {
        await requestJson(`/api/admin/store/option-groups/${editingGroupId}`, {
          method: "PUT",
          body: JSON.stringify({
            label: groupForm.label.trim(),
            required: groupForm.required,
            active: groupForm.active,
            sortOrder: Number(groupForm.sortOrder),
            minValue,
            maxValue,
          }),
        });
        setOptionsSuccess(`Atributo "${groupForm.label.trim()}" atualizado.`);
      } else {
        await requestJson(`/api/admin/store/products/${editingId}/option-groups`, {
          method: "POST",
          body: JSON.stringify({
            groupKey: groupForm.groupKey.trim(),
            label: groupForm.label.trim(),
            inputType: groupForm.inputType,
            required: groupForm.required,
            sortOrder: Number(groupForm.sortOrder),
            minValue,
            maxValue,
          }),
        });
        setOptionsSuccess(`Atributo "${groupForm.label.trim()}" criado. Adicione as opções dele abaixo.`);
      }
      setGroupFormOpen(false);
      await loadOptions(editingId);
    } catch (e) {
      setGroupErrors([e instanceof Error ? e.message : "Não foi possível salvar o atributo."]);
    } finally {
      setGroupSaving(false);
    }
  };

  const openCreateOption = (group: OptionGroup) => {
    setOptionFormTarget({ groupId: group.id, optionId: null });
    setOptionForm({
      ...emptyOptionForm,
      costScope: group.inputType === "quantity_select" ? "total" : "unit",
      sortOrder: String(group.options.length),
    });
    setOptionKeyTouched(false);
    setOptionErrors([]);
    setDeleteOptionConfirmId(null);
  };

  const openEditOption = (group: OptionGroup, option: ProductOption) => {
    setOptionFormTarget({ groupId: group.id, optionId: option.id });
    setOptionForm({
      optionKey: option.optionKey || "",
      label: option.label || "",
      costDelta: signedCentsToInput(option.costDeltaCents),
      costScope: option.costScope || "unit",
      quantityValue: decimalToInput(option.quantityValue),
      marginPercent: option.marginPercent == null ? "" : decimalToInput(option.marginPercent),
      isDefault: Boolean(option.isDefault),
      active: option.active !== false,
      sortOrder: String(option.sortOrder ?? 0),
    });
    setOptionKeyTouched(true);
    setOptionErrors([]);
    setDeleteOptionConfirmId(null);
  };

  const updateOptionForm = (patch: Partial<OptionForm>) => {
    setOptionForm((current) => {
      const next = { ...current, ...patch };
      if (patch.label !== undefined && !optionFormTarget?.optionId && !optionKeyTouched) {
        next.optionKey = slugify(patch.label);
      }
      return next;
    });
  };

  const validateOptionForm = (group: OptionGroup): string[] => {
    const errors: string[] = [];
    if (!optionForm.label.trim()) errors.push("Informe o nome da opção (ex.: Couché 300g).");
    if (!optionFormTarget?.optionId) {
      const key = optionForm.optionKey.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)) {
        errors.push("A chave da opção deve ser kebab-case (ex.: couche-300g).");
      } else if (group.options.some((o) => o.optionKey === key)) {
        errors.push(`Já existe uma opção com a chave "${key}" neste atributo.`);
      }
    }
    if (parseSignedBRLToCents(optionForm.costDelta) === null) {
      errors.push("Informe o custo adicional em R$ (use 0,00 para opção sem custo extra; negativo para desconto).");
    }
    const order = Number(optionForm.sortOrder);
    if (!Number.isInteger(order) || order < 0) errors.push("A ordem da opção deve ser um número inteiro (0 ou mais).");
    const quantity = optionForm.quantityValue.trim() ? parseDecimal(optionForm.quantityValue) : null;
    if (optionForm.quantityValue.trim() && (quantity === null || quantity <= 0)) {
      errors.push("A quantidade da opção deve ser um número maior que zero.");
    }
    if (group.inputType === "quantity_select" && quantity === null) {
      errors.push("Em atributo de quantidade em faixas, informe a quantidade desta faixa (ex.: 500).");
    }
    return errors;
  };

  const saveOption = async (group: OptionGroup) => {
    if (!editingId || !optionFormTarget) return;
    const errors = validateOptionForm(group);
    setOptionErrors(errors);
    if (errors.length) return;
    setOptionSaving(true);
    setOptionsError("");
    setOptionsSuccess("");
    const quantityValue = optionForm.quantityValue.trim() ? parseDecimal(optionForm.quantityValue) : null;
    const marginPercent = optionForm.marginPercent.trim() ? parseDecimal(optionForm.marginPercent) : null;
    const costDeltaCents = parseSignedBRLToCents(optionForm.costDelta) ?? 0;
    try {
      if (optionFormTarget.optionId) {
        await requestJson(`/api/admin/store/options/${optionFormTarget.optionId}`, {
          method: "PUT",
          body: JSON.stringify({
            label: optionForm.label.trim(),
            costDeltaCents,
            costScope: optionForm.costScope,
            quantityValue,
            marginPercent,
            isDefault: optionForm.isDefault,
            active: optionForm.active,
            sortOrder: Number(optionForm.sortOrder),
          }),
        });
        setOptionsSuccess(`Opção "${optionForm.label.trim()}" atualizada.`);
      } else {
        await requestJson(`/api/admin/store/option-groups/${group.id}/options`, {
          method: "POST",
          body: JSON.stringify({
            optionKey: optionForm.optionKey.trim(),
            label: optionForm.label.trim(),
            costDeltaCents,
            costScope: optionForm.costScope,
            quantityValue,
            marginPercent,
            isDefault: optionForm.isDefault,
            sortOrder: Number(optionForm.sortOrder),
          }),
        });
        setOptionsSuccess(`Opção "${optionForm.label.trim()}" criada em "${group.label}".`);
      }
      setOptionFormTarget(null);
      await loadOptions(editingId);
    } catch (e) {
      setOptionErrors([e instanceof Error ? e.message : "Não foi possível salvar a opção."]);
    } finally {
      setOptionSaving(false);
    }
  };

  const deleteOption = async (option: ProductOption) => {
    if (!editingId) return;
    setDeletingOptionId(option.id);
    setOptionsError("");
    setOptionsSuccess("");
    try {
      await requestJson(`/api/admin/store/options/${option.id}`, { method: "DELETE" });
      setOptionsSuccess(`Opção "${option.label}" excluída.`);
      setDeleteOptionConfirmId(null);
      if (optionFormTarget?.optionId === option.id) setOptionFormTarget(null);
      await loadOptions(editingId);
    } catch (e) {
      setOptionsError(e instanceof Error ? e.message : "Não foi possível excluir a opção.");
    } finally {
      setDeletingOptionId(null);
    }
  };

  const kindOptions = useMemo(() => {
    const options = [...KIND_OPTIONS];
    if (form.kind && !options.some((o) => o.value === form.kind)) {
      options.push({ value: form.kind, label: form.kind });
    }
    return options;
  }, [form.kind]);

  const pricingModeOptions = useMemo(() => {
    const options = [...PRICING_MODE_OPTIONS];
    if (form.pricingMode && !options.some((o) => o.value === form.pricingMode)) {
      options.push({ value: form.pricingMode, label: PRICING_MODE_LABELS[form.pricingMode] || form.pricingMode });
    }
    return options;
  }, [form.pricingMode]);

  const inputTypeOptions = useMemo(() => {
    const options = [...INPUT_TYPE_OPTIONS];
    if (groupForm.inputType && !options.some((o) => o.value === groupForm.inputType)) {
      options.push({ value: groupForm.inputType, label: INPUT_TYPE_LABELS[groupForm.inputType] || groupForm.inputType });
    }
    return options;
  }, [groupForm.inputType]);

  const costScopeOptions = useMemo(() => {
    const options = [...COST_SCOPE_OPTIONS];
    if (optionForm.costScope && !options.some((o) => o.value === optionForm.costScope)) {
      options.push({ value: optionForm.costScope, label: COST_SCOPE_LABELS[optionForm.costScope] || optionForm.costScope });
    }
    return options;
  }, [optionForm.costScope]);

  const priceUnitLabel =
    form.pricingMode === "per_unit" || form.pricingMode === "por_unidade"
      ? "por unidade"
      : form.pricingMode === "per_m2" || form.pricingMode === "por_m2"
        ? "por m²"
        : "";

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 text-[#07162B]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black">Catálogo da Loja</h1>
          <p className="mt-1 text-slate-500">
            Produtos e serviços vendidos na loja Nextia, com custo do fornecedor e margem calculada.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white shadow-sm hover:bg-blue-600"
        >
          <Plus className="h-5 w-5" /> Novo produto
        </button>
      </div>

      <div className="mt-6 grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-[1fr_260px]">
        <label className="flex min-h-12 items-center gap-2 rounded-xl border px-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, slug, fornecedor…"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-12 rounded-xl border bg-white px-3 font-bold"
          aria-label="Filtrar por categoria"
        >
          <option value="">Todas as categorias</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-sm font-bold text-slate-600">
        <span className="rounded-full bg-white px-3 py-1">{shown.length} no filtro</span>
        <span className="rounded-full bg-white px-3 py-1">{activeCount} ativos na loja</span>
        <span className="rounded-full bg-white px-3 py-1">{products.length - activeCount} pausados</span>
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
          <Loader2 className="animate-spin" /> Carregando produtos…
        </div>
      ) : !shown.length ? (
        <div className="mt-8 flex min-h-64 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
          <Package className="h-10 w-10 text-slate-300" />
          <p className="mt-3 font-bold">Nenhum produto encontrado.</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {products.length
              ? "Ajuste a busca ou a categoria para ampliar o filtro."
              : "A loja ainda não tem produtos. Cadastre o primeiro com o botão Novo produto."}
          </p>
          {!products.length && (
            <button
              onClick={openCreate}
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white"
            >
              <Plus className="h-5 w-5" /> Cadastrar primeiro produto
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-4">Produto</th>
                  <th className="p-4">Categoria</th>
                  <th className="p-4">Venda</th>
                  <th className="p-4">Custo</th>
                  <th className="p-4">Margem</th>
                  <th className="p-4">Fornecedor</th>
                  <th className="p-4">Prazo</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((product) => {
                  const margin = product.marginCents ?? product.salePriceCents - product.costCents;
                  const pct = marginPercent(product.salePriceCents, margin);
                  const confirming = toggleConfirmId === product.id;
                  return (
                    <tr key={product.id} className={product.active ? undefined : "bg-slate-50/70 text-slate-500"}>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          {product.photoUrl ? (
                            <img
                              src={storePhoto(product.photoUrl)}
                              alt=""
                              className="h-12 w-12 shrink-0 rounded-xl border object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border bg-slate-50 text-slate-300">
                              <ImageOff className="h-5 w-5" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-black text-slate-900">{product.name}</p>
                            <p className="text-xs text-slate-500">
                              /loja/{product.slug}
                              {product.badge ? ` · ${product.badge}` : ""}
                              {product.recurring ? " · recorrente" : ""}
                            </p>
                            <p className="mt-1 flex flex-wrap gap-1">
                              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                                {PRICING_MODE_LABELS[product.pricingMode || "fixed"] || product.pricingMode || "Fixo"}
                              </span>
                              {product.costPending && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">custo aguardando cadastro</span>
                              )}
                              {product.marginPercent != null && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                                  margem {formatPercent(Number(product.marginPercent))}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4">{product.category || "—"}</td>
                      <td className="p-4 font-bold">{formatMoney(product.salePriceCents)}</td>
                      <td className="p-4">{formatMoney(product.costCents)}</td>
                      <td className="p-4">
                        <span className={`font-bold ${margin < 0 ? "text-red-600" : "text-emerald-700"}`}>
                          {formatMoney(margin)}
                        </span>
                        <span className="block text-xs text-slate-500">{pct.toFixed(1).replace(".", ",")}% da venda</span>
                        {Number(product.supplierFeePercent || 0) > 0 && (
                          <span className="block text-xs font-bold text-violet-700">
                            líquido {formatMoney(Number(product.netProfitCents ?? margin))} após taxa do fornecedor
                          </span>
                        )}
                      </td>
                      <td className="p-4">{product.supplier || "—"}</td>
                      <td className="p-4">{product.deliveryDays ? `${product.deliveryDays} dias` : "—"}</td>
                      <td className="p-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            product.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {product.active ? "Ativo" : "Pausado"}
                        </span>
                      </td>
                      <td className="p-4">
                        {confirming ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">
                              {product.active ? "Pausar e tirar da loja?" : "Reativar na loja?"}
                            </span>
                            <button
                              onClick={() => void toggleActive(product)}
                              disabled={togglingId === product.id}
                              className="min-h-10 rounded-lg bg-[#1677FF] px-3 text-xs font-bold text-white disabled:opacity-60"
                            >
                              {togglingId === product.id ? "Salvando…" : "Sim, confirmar"}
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
                              onClick={() => openEdit(product)}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50"
                            >
                              <Pencil className="h-4 w-4" /> Editar
                            </button>
                            {product.sourceUrl && (
                              <a
                                href={product.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-violet-700 px-3 text-xs font-bold text-white hover:bg-violet-800"
                                title="Abre a página deste produto no fornecedor (link interno, o cliente não vê)"
                              >
                                <ExternalLink className="h-4 w-4" /> Abrir produto no fornecedor
                              </a>
                            )}
                            <button
                              onClick={() => setToggleConfirmId(product.id)}
                              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
                                product.active
                                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                  : "bg-green-100 text-green-800 hover:bg-green-200"
                              }`}
                            >
                              {product.active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                              {product.active ? "Pausar" : "Ativar"}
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
                <h2 className="text-2xl font-black">{editingId ? "Editar produto" : "Novo produto"}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Preços em reais. A margem é calculada na hora: venda menos custo do fornecedor.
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
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Nome do produto *</span>
                <input
                  value={form.name}
                  onChange={(e) => updateForm({ name: e.target.value })}
                  placeholder="Ex.: Kit Sala de Espera Completo"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Slug (endereço na loja) *</span>
                <input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    updateForm({ slug: e.target.value });
                  }}
                  placeholder="kit-sala-de-espera"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">Fica /loja/{form.slug || "seu-slug"}</span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Categoria *</span>
                <input
                  value={form.category}
                  onChange={(e) => updateForm({ category: e.target.value })}
                  list="store-categories"
                  placeholder="Ex.: Salão e beleza"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <datalist id="store-categories">
                  {categories.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Descrição</span>
                <textarea
                  value={form.description}
                  onChange={(e) => updateForm({ description: e.target.value })}
                  rows={3}
                  placeholder="O que o cliente recebe, para quem serve, o que está incluído…"
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Modo de preço</span>
                <select
                  value={form.pricingMode}
                  onChange={(e) => updateForm({ pricingMode: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  {pricingModeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-slate-500">
                  Fixo: um preço só. Por unidade: multiplica pela quantidade. Por m²: multiplica pela área.
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Quantidade base</span>
                <input
                  value={form.baseQuantity}
                  onChange={(e) => updateForm({ baseQuantity: e.target.value })}
                  inputMode="decimal"
                  placeholder="1"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Quantidade (ou m²) já incluída no preço base. Ex.: 100 cartões ou 1 m².
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">
                  Preço de venda (R$){priceUnitLabel ? ` ${priceUnitLabel}` : ""} *
                </span>
                <input
                  value={form.salePrice}
                  onChange={(e) => updateForm({ salePrice: e.target.value })}
                  inputMode="decimal"
                  placeholder="199,90"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">
                  Custo do fornecedor (R$){priceUnitLabel ? ` ${priceUnitLabel}` : ""} *
                </span>
                <input
                  value={form.cost}
                  onChange={(e) => updateForm({ cost: e.target.value })}
                  inputMode="decimal"
                  placeholder="120,00"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Margem aplicada sobre o custo (%)</span>
                <input
                  value={form.marginPercent}
                  onChange={(e) => updateForm({ marginPercent: e.target.value })}
                  inputMode="decimal"
                  placeholder="40"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Calcula o preço das opções: custo adicional × (1 + margem).
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Margem mínima — Margin Guard (%)</span>
                <input
                  value={form.minMarginPercent}
                  onChange={(e) => updateForm({ minMarginPercent: e.target.value })}
                  inputMode="decimal"
                  placeholder="25"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">
                  O servidor bloqueia salvar se a margem ficar abaixo deste mínimo.
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Prazo de produção (dias úteis)</span>
                <input
                  value={form.productionDays}
                  onChange={(e) => updateForm({ productionDays: e.target.value })}
                  inputMode="numeric"
                  placeholder="1"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">Tempo de produção do fornecedor, sem o frete.</span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Arredondamento do preço</span>
                <select
                  value={form.saleRounding}
                  onChange={(e) => updateForm({ saleRounding: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  <option value="none">Sem arredondamento</option>
                  <option value="90">Terminar em ,90</option>
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Taxa do fornecedor sobre o lucro (%)</span>
                <input
                  value={form.supplierFeePercent}
                  onChange={(e) => updateForm({ supplierFeePercent: e.target.value })}
                  inputMode="decimal"
                  placeholder="18"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Ex.: Uma Penca cobra 18% do lucro. O Margin Guard passa a garantir a margem mínima no lucro líquido.
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Taxa fixa do fornecedor por peça (R$)</span>
                <input
                  value={form.supplierFeeFixed}
                  onChange={(e) => updateForm({ supplierFeeFixed: e.target.value })}
                  inputMode="decimal"
                  placeholder="1,00"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">Ex.: R$ 1,00/peça do projeto social da Uma Penca.</span>
              </label>
              <label className="flex min-h-12 items-center gap-3 rounded-xl border px-3 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.costPending}
                  onChange={(e) => updateForm({ costPending: e.target.checked })}
                  className="h-5 w-5"
                />
                <span className="text-sm font-bold text-slate-600">
                  Custo aguardando cadastro no fornecedor (provisório — revisar quando o custo real entrar)
                </span>
              </label>
              {form.pricingMode === "matrix" && (
                <>
                  <label className="block">
                    <span className="text-sm font-bold text-slate-600">Grupo dimensão da matriz</span>
                    <input
                      value={form.matrixGroupKey}
                      onChange={(e) => updateForm({ matrixGroupKey: e.target.value })}
                      placeholder="papel, tamanho ou tamanho+papel"
                      className="mt-1 min-h-12 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF]"
                    />
                    <span className="mt-1 block text-xs text-slate-500">Chave do grupo de variação (ex.: papel, tamanho). Composta com + (ex.: tamanho+papel): as chaves da matriz juntam as opções com | (ex.: mini|kraft-240-1x0).</span>
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-sm font-bold text-slate-600">Matriz de custos (JSON, em centavos)</span>
                    <textarea
                      value={form.costMatrix}
                      onChange={(e) => updateForm({ costMatrix: e.target.value })}
                      rows={6}
                      placeholder={'{"couche-250-4x0":{"q100":3900,"q500":4700}}'}
                      className="mt-1 w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none focus:border-[#1677FF]"
                    />
                    <span className="mt-1 block text-xs text-slate-500">
                      Custo exato por variação × quantidade. Combinação fora da matriz fica indisponível na loja.
                    </span>
                  </label>
                </>
              )}
              <div
                className={`rounded-xl border p-4 sm:col-span-2 ${
                  formMarginCents < 0 || belowMinMargin
                    ? "border-red-200 bg-red-50"
                    : "border-emerald-200 bg-emerald-50"
                }`}
                aria-live="polite"
              >
                <p className="text-sm font-bold text-slate-600">
                  Margem da Nextia (venda − custo){priceUnitLabel ? ` ${priceUnitLabel}` : ""}
                </p>
                <p className={`mt-1 text-2xl font-black ${formMarginCents < 0 ? "text-red-700" : "text-emerald-800"}`}>
                  {formatMoney(formMarginCents)}
                  <span className="ml-2 text-base font-bold">
                    ({formatPercent(formMarginPct)} da venda · {formatPercent(formMarkupPct)} sobre o custo)
                  </span>
                </p>
                {formMarginCents < 0 && (
                  <p className="mt-1 text-sm font-bold text-red-700">
                    Atenção: o custo está maior que o preço de venda. A Nextia teria prejuízo neste produto.
                  </p>
                )}
                {formMarginCents >= 0 && belowMinMargin && (
                  <p className="mt-1 text-sm font-bold text-red-700">
                    Margin Guard: a margem sobre o custo ({formatPercent(formMarkupPct)}) está abaixo do mínimo de{" "}
                    {formatPercent(formMinMarginPercentValue)}. O servidor vai bloquear o salvamento — aumente o preço ou
                    reduza o custo/mínimo.
                  </p>
                )}
              </div>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Fornecedor</span>
                <input
                  value={form.supplier}
                  onChange={(e) => updateForm({ supplier: e.target.value })}
                  placeholder="Ex.: Gráfica Parceira"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Link do produto no fornecedor (interno — o cliente não vê)</span>
                <input
                  value={form.sourceUrl}
                  onChange={(e) => updateForm({ sourceUrl: e.target.value })}
                  placeholder="https://… página deste produto no site do fornecedor"
                  inputMode="url"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                <span className="mt-1 block text-xs text-slate-500">Usado pelo botão "Abrir produto no fornecedor" para comprar sem procurar no catálogo do fornecedor.</span>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Prazo de entrega (dias)</span>
                <input
                  value={form.deliveryDays}
                  onChange={(e) => updateForm({ deliveryDays: e.target.value })}
                  inputMode="numeric"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-bold text-slate-600">Foto (caminho /loja/… ou URL)</span>
                <input
                  value={form.photoUrl}
                  onChange={(e) => updateForm({ photoUrl: e.target.value })}
                  placeholder="/loja/kit-sala-de-espera.jpg"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                />
                {form.photoUrl.trim() && (
                  <img
                    src={storePhoto(form.photoUrl.trim())}
                    alt="Prévia da foto do produto"
                    className="mt-2 h-28 w-28 rounded-xl border object-cover"
                  />
                )}
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Tipo</span>
                <select
                  value={form.kind}
                  onChange={(e) => updateForm({ kind: e.target.value })}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-white px-3 font-bold"
                >
                  {kindOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-600">Selo (badge)</span>
                <input
                  value={form.badge}
                  onChange={(e) => updateForm({ badge: e.target.value })}
                  placeholder="Ex.: Mais vendido"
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
                <span className="mt-1 block text-xs text-slate-500">Menor número aparece primeiro na loja.</span>
              </label>
              <label className="flex min-h-12 items-center gap-3 self-end rounded-xl border px-3">
                <input
                  type="checkbox"
                  checked={form.recurring}
                  onChange={(e) => updateForm({ recurring: e.target.checked })}
                  className="h-5 w-5"
                />
                <span className="font-bold">Cobrança recorrente (mensal)</span>
              </label>
            </div>

            {/* Atributos e opções */}
            <section className="mt-6 rounded-2xl border bg-slate-50/70 p-4" aria-label="Atributos e opções do produto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-lg font-black">
                  <Layers className="h-5 w-5 text-[#1677FF]" /> Atributos e opções
                </h3>
                {editingId && (
                  <button
                    onClick={() => setAttributesOpen((open) => !open)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-bold"
                    aria-expanded={attributesOpen}
                  >
                    {attributesOpen ? "Recolher" : "Expandir"}
                    {attributesOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                )}
              </div>
              {!editingId ? (
                <p className="mt-2 text-sm text-slate-600">
                  Salve o produto primeiro. Depois, aqui você configura os atributos que o cliente escolhe na loja
                  (ex.: papel, quantidade, acabamento), cada um com suas opções e custos adicionais.
                </p>
              ) : attributesOpen ? (
                <div className="mt-3">
                  <p className="text-sm text-slate-600">
                    O preço de venda de cada opção é calculado com a margem do produto: custo adicional × (1 +{" "}
                    {formatPercent(formMarginPercentValue)}). Salvar um atributo ou opção afeta só aquele item.
                  </p>
                  {optionsError && (
                    <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {optionsError}
                    </p>
                  )}
                  {optionsSuccess && (
                    <p className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {optionsSuccess}
                    </p>
                  )}

                  {groupFormOpen ? (
                    <div className="mt-4 rounded-xl border bg-white p-4">
                      <h4 className="font-black">{editingGroupId ? "Editar atributo" : "Novo atributo"}</h4>
                      {groupErrors.length > 0 && (
                        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                          <ul className="list-disc pl-5">
                            {groupErrors.map((message) => (
                              <li key={message}>{message}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="text-sm font-bold text-slate-600">Nome do atributo *</span>
                          <input
                            value={groupForm.label}
                            onChange={(e) => updateGroupForm({ label: e.target.value })}
                            placeholder="Ex.: Papel"
                            className="mt-1 min-h-11 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-sm font-bold text-slate-600">Chave (slug)</span>
                          <input
                            value={groupForm.groupKey}
                            onChange={(e) => {
                              setGroupKeyTouched(true);
                              updateGroupForm({ groupKey: e.target.value });
                            }}
                            disabled={Boolean(editingGroupId)}
                            placeholder="papel"
                            className="mt-1 min-h-11 w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[#1677FF] disabled:bg-slate-100"
                          />
                          {editingGroupId && (
                            <span className="mt-1 block text-xs text-slate-500">A chave não muda depois de criada.</span>
                          )}
                        </label>
                        <label className="block">
                          <span className="text-sm font-bold text-slate-600">Tipo</span>
                          <select
                            value={groupForm.inputType}
                            onChange={(e) => updateGroupForm({ inputType: e.target.value })}
                            disabled={Boolean(editingGroupId)}
                            className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 font-bold disabled:bg-slate-100"
                          >
                            {inputTypeOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-sm font-bold text-slate-600">Ordem</span>
                          <input
                            value={groupForm.sortOrder}
                            onChange={(e) => updateGroupForm({ sortOrder: e.target.value })}
                            inputMode="numeric"
                            className="mt-1 min-h-11 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-sm font-bold text-slate-600">Valor mínimo (opcional)</span>
                          <input
                            value={groupForm.minValue}
                            onChange={(e) => updateGroupForm({ minValue: e.target.value })}
                            inputMode="decimal"
                            placeholder="Ex.: 100"
                            className="mt-1 min-h-11 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-sm font-bold text-slate-600">Valor máximo (opcional)</span>
                          <input
                            value={groupForm.maxValue}
                            onChange={(e) => updateGroupForm({ maxValue: e.target.value })}
                            inputMode="decimal"
                            placeholder="Ex.: 10000"
                            className="mt-1 min-h-11 w-full rounded-xl border px-3 outline-none focus:border-[#1677FF]"
                          />
                        </label>
                        <label className="flex min-h-11 items-center gap-3 rounded-xl border px-3">
                          <input
                            type="checkbox"
                            checked={groupForm.required}
                            onChange={(e) => updateGroupForm({ required: e.target.checked })}
                            className="h-5 w-5"
                          />
                          <span className="font-bold">Obrigatório para o cliente</span>
                        </label>
                        {editingGroupId && (
                          <label className="flex min-h-11 items-center gap-3 rounded-xl border px-3">
                            <input
                              type="checkbox"
                              checked={groupForm.active}
                              onChange={(e) => updateGroupForm({ active: e.target.checked })}
                              className="h-5 w-5"
                            />
                            <span className="font-bold">Atributo ativo na loja</span>
                          </label>
                        )}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          onClick={() => void saveGroup()}
                          disabled={groupSaving}
                          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white disabled:opacity-60"
                        >
                          {groupSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                          {editingGroupId ? "Salvar atributo" : "Criar atributo"}
                        </button>
                        <button
                          onClick={() => setGroupFormOpen(false)}
                          className="min-h-11 rounded-xl border px-4 font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={openCreateGroup}
                      className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white hover:bg-blue-600"
                    >
                      <Plus className="h-4 w-4" /> Novo atributo
                    </button>
                  )}

                  {optionsLoading ? (
                    <div className="mt-4 flex min-h-24 items-center justify-center gap-2 text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin" /> Carregando atributos…
                    </div>
                  ) : !optionGroups.length ? (
                    <p className="mt-4 rounded-xl border border-dashed bg-white p-4 text-sm text-slate-600">
                      Este produto ainda não tem atributos. Crie o primeiro (ex.: Papel, Quantidade, Acabamento) e
                      depois adicione as opções de cada um.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-4">
                      {optionGroups.map((group) => (
                        <div key={group.id} className="rounded-xl border bg-white p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-black">
                                {group.label}{" "}
                                <span className="font-mono text-xs font-normal text-slate-400">{group.groupKey}</span>
                              </p>
                              <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-600">
                                  {INPUT_TYPE_LABELS[group.inputType] || group.inputType}
                                </span>
                                {group.required && (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                                    obrigatório
                                  </span>
                                )}
                                <span
                                  className={`rounded-full px-2 py-0.5 font-bold ${
                                    group.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
                                  }`}
                                >
                                  {group.active ? "ativo" : "pausado"}
                                </span>
                                {(group.minValue != null || group.maxValue != null) && (
                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-600">
                                    {group.minValue != null ? `mín. ${decimalToInput(group.minValue)}` : ""}
                                    {group.minValue != null && group.maxValue != null ? " · " : ""}
                                    {group.maxValue != null ? `máx. ${decimalToInput(group.maxValue)}` : ""}
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                onClick={() => openEditGroup(group)}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-bold hover:bg-slate-50"
                              >
                                <Pencil className="h-4 w-4" /> Editar atributo
                              </button>
                              <button
                                onClick={() => openCreateOption(group)}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#1677FF] px-3 text-sm font-bold text-white hover:bg-blue-600"
                              >
                                <Plus className="h-4 w-4" /> Nova opção
                              </button>
                            </div>
                          </div>

                          {optionFormTarget?.groupId === group.id && (
                            <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                              <h4 className="font-black">
                                {optionFormTarget.optionId ? "Editar opção" : `Nova opção em "${group.label}"`}
                              </h4>
                              {optionErrors.length > 0 && (
                                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                                  <ul className="list-disc pl-5">
                                    {optionErrors.map((message) => (
                                      <li key={message}>{message}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">Nome da opção *</span>
                                  <input
                                    value={optionForm.label}
                                    onChange={(e) => updateOptionForm({ label: e.target.value })}
                                    placeholder="Ex.: Couché 300g"
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 outline-none focus:border-[#1677FF]"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">Chave (slug)</span>
                                  <input
                                    value={optionForm.optionKey}
                                    onChange={(e) => {
                                      setOptionKeyTouched(true);
                                      updateOptionForm({ optionKey: e.target.value });
                                    }}
                                    disabled={Boolean(optionFormTarget.optionId)}
                                    placeholder="couche-300g"
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 font-mono text-sm outline-none focus:border-[#1677FF] disabled:bg-slate-100"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">Custo adicional (R$) *</span>
                                  <input
                                    value={optionForm.costDelta}
                                    onChange={(e) => updateOptionForm({ costDelta: e.target.value })}
                                    inputMode="decimal"
                                    placeholder="12,50"
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 outline-none focus:border-[#1677FF]"
                                  />
                                  <span className="mt-1 block text-xs text-slate-600">
                                    Venda calculada:{" "}
                                    <strong>
                                      {formatMoney(optionSaleCents(parseSignedBRLToCents(optionForm.costDelta) ?? 0))}
                                    </strong>{" "}
                                    (custo × (1 + {formatPercent(formMarginPercentValue)}))
                                  </span>
                                </label>
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">O custo vale</span>
                                  <select
                                    value={optionForm.costScope}
                                    onChange={(e) => updateOptionForm({ costScope: e.target.value })}
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 font-bold"
                                  >
                                    {costScopeOptions.map((option) => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">
                                    Quantidade da faixa{group.inputType === "quantity_select" ? " *" : " (se houver)"}
                                  </span>
                                  <input
                                    value={optionForm.quantityValue}
                                    onChange={(e) => updateOptionForm({ quantityValue: e.target.value })}
                                    inputMode="decimal"
                                    placeholder="Ex.: 500"
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 outline-none focus:border-[#1677FF]"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">Ordem</span>
                                  <input
                                    value={optionForm.sortOrder}
                                    onChange={(e) => updateOptionForm({ sortOrder: e.target.value })}
                                    inputMode="numeric"
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 outline-none focus:border-[#1677FF]"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-sm font-bold text-slate-600">Margem desta opção (%)</span>
                                  <input
                                    value={optionForm.marginPercent}
                                    onChange={(e) => updateOptionForm({ marginPercent: e.target.value })}
                                    inputMode="decimal"
                                    placeholder="Vazio = margem do produto"
                                    className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 outline-none focus:border-[#1677FF]"
                                  />
                                  <span className="mt-1 block text-xs text-slate-500">
                                    Sobrescreve a margem do produto quando esta opção é escolhida (ex.: margem por quantidade).
                                  </span>
                                </label>
                                <label className="flex min-h-11 items-center gap-3 rounded-xl border bg-white px-3">
                                  <input
                                    type="checkbox"
                                    checked={optionForm.isDefault}
                                    onChange={(e) => updateOptionForm({ isDefault: e.target.checked })}
                                    className="h-5 w-5"
                                  />
                                  <span className="font-bold">Opção padrão (pré-selecionada)</span>
                                </label>
                                {optionFormTarget.optionId && (
                                  <label className="flex min-h-11 items-center gap-3 rounded-xl border bg-white px-3">
                                    <input
                                      type="checkbox"
                                      checked={optionForm.active}
                                      onChange={(e) => updateOptionForm({ active: e.target.checked })}
                                      className="h-5 w-5"
                                    />
                                    <span className="font-bold">Opção ativa na loja</span>
                                  </label>
                                )}
                              </div>
                              <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                  onClick={() => void saveOption(group)}
                                  disabled={optionSaving}
                                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white disabled:opacity-60"
                                >
                                  {optionSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                  {optionFormTarget.optionId ? "Salvar opção" : "Criar opção"}
                                </button>
                                <button
                                  onClick={() => setOptionFormTarget(null)}
                                  className="min-h-11 rounded-xl border bg-white px-4 font-bold"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}

                          {!group.options.length ? (
                            <p className="mt-3 text-sm text-slate-500">
                              Nenhuma opção ainda. Use "Nova opção" para adicionar a primeira.
                            </p>
                          ) : (
                            <div className="mt-3 overflow-x-auto">
                              <table className="w-full min-w-[640px] text-left text-sm">
                                <thead className="text-slate-500">
                                  <tr>
                                    <th className="py-2 pr-3">Opção</th>
                                    <th className="py-2 pr-3">Custo adicional</th>
                                    <th className="py-2 pr-3">Venda calculada</th>
                                    <th className="py-2 pr-3">Qtd.</th>
                                    <th className="py-2 pr-3">Status</th>
                                    <th className="py-2">Ações</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y">
                                  {group.options.map((option) => (
                                    <tr key={option.id} className={option.active ? undefined : "text-slate-400"}>
                                      <td className="py-2 pr-3">
                                        <span className="font-bold text-slate-800">{option.label}</span>
                                        <span className="block font-mono text-xs text-slate-400">{option.optionKey}</span>
                                        {option.isDefault && (
                                          <span className="mt-0.5 inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                                            padrão
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 pr-3">
                                        {formatMoney(option.costDeltaCents)}
                                        <span className="block text-xs text-slate-500">
                                          {COST_SCOPE_LABELS[option.costScope] || option.costScope}
                                        </span>
                                      </td>
                                      <td className="py-2 pr-3 font-bold text-emerald-700">
                                        {formatMoney(optionSaleCents(option.costDeltaCents))}
                                      </td>
                                      <td className="py-2 pr-3">
                                        {option.quantityValue != null ? decimalToInput(option.quantityValue) : "—"}
                                      </td>
                                      <td className="py-2 pr-3">
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                            option.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
                                          }`}
                                        >
                                          {option.active ? "Ativa" : "Pausada"}
                                        </span>
                                      </td>
                                      <td className="py-2">
                                        {deleteOptionConfirmId === option.id ? (
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-bold text-red-700">
                                              Excluir "{option.label}"?
                                            </span>
                                            <button
                                              onClick={() => void deleteOption(option)}
                                              disabled={deletingOptionId === option.id}
                                              className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-bold text-white disabled:opacity-60"
                                            >
                                              {deletingOptionId === option.id ? "Excluindo…" : "Sim, excluir"}
                                            </button>
                                            <button
                                              onClick={() => setDeleteOptionConfirmId(null)}
                                              className="min-h-9 rounded-lg border px-3 text-xs font-bold"
                                            >
                                              Voltar
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="flex flex-wrap gap-2">
                                            <button
                                              onClick={() => openEditOption(group, option)}
                                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50"
                                            >
                                              <Pencil className="h-3.5 w-3.5" /> Editar
                                            </button>
                                            <button
                                              onClick={() => setDeleteOptionConfirmId(option.id)}
                                              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" /> Excluir
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </section>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button onClick={() => setFormOpen(false)} className="min-h-12 rounded-xl border px-5 font-bold">
                Fechar
              </button>
              <button
                onClick={() => void saveProduct()}
                disabled={saving}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-6 font-bold text-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-5 w-5 animate-spin" />}
                {editingId ? "Salvar alterações" : "Criar produto"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
