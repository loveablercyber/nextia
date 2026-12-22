import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  CheckCircle2,
  Eye,
  ImageOff,
  LayoutTemplate,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Ticket,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import StoreTemplatePreview from '../../components/loja-virtual/StoreTemplatePreview';
import WalletPanel from '../../components/loja-virtual/WalletPanel';
import { productPhotoSrc } from '../../components/loja-virtual/ProductCard';
import {
  ConfirmInline,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingBlock,
  SuccessBanner,
  Tabs,
  Toggle,
  btnPrimary,
  btnSecondary,
  cardCls,
  inputCls,
  selectCls,
} from '../../components/loja-virtual/ui';
import { useAuth } from '../../context/AuthContext';
import {
  LvApiError,
  activateCommercialAddon,
  centsToInput,
  createMyStore,
  deleteMyCategory,
  deleteMyCoupon,
  deleteMyProduct,
  fetchBusinessTypes,
  fetchAbandonedCarts,
  fetchMyAddons,
  fetchWhatsappOutbox,
  markWhatsappSent,
  fetchMyCategories,
  fetchMyCoupons,
  fetchMyProducts,
  fetchMyStore,
  fetchStoreOrders,
  fetchStoreReport,
  fetchTemplates,
  formatDate,
  formatDateTime,
  formatMoney,
  loginRedirectUrl,
  lvErrorMessage,
  normalizeOrderStatus,
  orderStatusLabel,
  parseBRLToCents,
  parseSignedBRLToCents,
  paymentStatusLabel,
  resolvePalette,
  saveMyCategory,
  saveMyCoupon,
  saveMyProduct,
  signedCentsToInput,
  slugify,
  updateMyAddon,
  updateMyStore,
  updateStoreOrderStatus,
  type LvAddonState,
  type LvBusinessType,
  type LvCategory,
  type LvAbandonedCart,
  type LvCoupon,
  type LvEntitlement,
  type LvWhatsappMessage,
  type LvOrder,
  type LvPalette,
  type LvProduct,
  type LvReport,
  type LvStore,
  type LvTemplate,
  type LvVariation,
} from '../../hooks/useVirtualStore';

// /painel/minha-loja — painel do dono: produtos, pedidos, relatórios,
// carteira (saque Pix), add-ons e configurações da loja.

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

function readPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Escolha um arquivo de imagem (JPG, PNG ou WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a foto. Tente outra imagem.'));
    reader.onload = () => {
      const original = String(reader.result || '');
      // Comprime no aparelho (máx. 1400px, JPEG) para caber inteira no
      // servidor — a foto nunca é cortada/truncada no meio.
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('canvas');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          if (compressed.length <= MAX_PHOTO_BYTES * 1.4) {
            resolve(compressed);
            return;
          }
          throw new Error('grande');
        } catch {
          if (file.size <= MAX_PHOTO_BYTES) resolve(original);
          else reject(new Error('A foto continua grande demais (limite 2 MB). Escolha uma imagem menor.'));
        }
      };
      img.onerror = () => {
        if (file.size <= MAX_PHOTO_BYTES) resolve(original);
        else reject(new Error('A foto passa de 2 MB. Escolha uma imagem menor.'));
      };
      img.src = original;
    };
    reader.readAsDataURL(file);
  });
}

function PhotoField({ value, onChange, label }: { value: string; onChange: (next: string) => void; label: string }) {
  const [photoError, setPhotoError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError('');
    try {
      onChange(await readPhotoFile(file));
    } catch (err) {
      setPhotoError(lvErrorMessage(err, 'Não foi possível usar esta foto.'));
    }
  };

  return (
    <div>
      <span className="block text-base font-black text-[#2A1454]">{label}</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-3">
        {value ? (
          <img src={productPhotoSrc(value)} alt="" className="h-20 w-20 rounded-2xl border border-violet-100 object-cover" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl border border-violet-100 bg-violet-50 text-violet-300">
            <ImageOff className="h-8 w-8" aria-hidden="true" />
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className={btnSecondary}>
            <Upload className="h-5 w-5" aria-hidden="true" /> Enviar foto (até 2 MB)
          </button>
          {value && (
            <button type="button" onClick={() => onChange('')} className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-base font-black text-red-600 hover:bg-red-50">
              <Trash2 className="h-5 w-5" aria-hidden="true" /> Remover
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="sr-only" aria-label={label} onChange={(event) => void handleFile(event.target.files?.[0])} />
      </div>
      <input
        value={value.startsWith('data:') ? '' : value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="…ou cole o endereço (URL) da foto"
        className={`${inputCls} mt-2`}
        aria-label={`${label} — URL`}
      />
      {value.startsWith('data:') && <p className="mt-1 text-sm font-bold text-emerald-700">Foto enviada do aparelho, pronta para salvar.</p>}
      {photoError && <p className="mt-1 text-base font-bold text-red-700" role="alert">{photoError}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Criação da loja (quando o usuário ainda não tem loja)
// ---------------------------------------------------------------------------

function CreateStoreFlow({ entitlement, onCreated }: { entitlement: LvEntitlement | null; onCreated: (store: LvStore) => void }) {
  const [types, setTypes] = useState<LvBusinessType[]>([]);
  const [selectedType, setSelectedType] = useState('');
  const [templates, setTemplates] = useState<LvTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<LvTemplate | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [gateBlocked, setGateBlocked] = useState(entitlement ? !entitlement.entitled : false);
  const [activating, setActivating] = useState(false);

  const activateStoreAddon = async () => {
    setActivating(true);
    setError('');
    try {
      const result = await activateCommercialAddon('addon-loja-virtual');
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setGateBlocked(false);
      setError('');
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível contratar a Loja Virtual agora.'));
    } finally {
      setActivating(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchBusinessTypes(controller.signal)
      .then((result) => {
        setTypes(result.types);
        setSelectedType(result.types[0]?.slug || '');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedType) return;
    const controller = new AbortController();
    fetchTemplates(selectedType, controller.signal).then((result) => {
      setTemplates(result.templates);
      setSelectedTemplate(result.templates[0] || null);
    });
    return () => controller.abort();
  }, [selectedType]);

  const submit = async () => {
    if (!selectedTemplate) {
      setError('Escolha um modelo para a sua loja.');
      return;
    }
    if (name.trim().length < 2) {
      setError('Dê um nome para a sua loja (ex.: Loja da Ana).');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const store = await createMyStore({ name: name.trim(), businessType: selectedType, templateSlug: selectedTemplate.slug });
      onCreated(store);
    } catch (err) {
      if (err instanceof LvApiError && err.status === 402) setGateBlocked(true);
      setError(lvErrorMessage(err, 'Não foi possível criar sua loja agora.'));
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <LoadingBlock label="Carregando modelos de loja…" />;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-[#3b0a8f] via-[#6d28d9] to-[#b5179e] p-6 text-white sm:p-8">
        <h2 className="text-3xl font-black sm:text-4xl">Crie sua loja virtual</h2>
        <p className="mt-2 max-w-2xl text-lg text-white/90">Em três passos sua loja está no ar: escolha o tipo, o modelo e o nome. Depois é só cadastrar produtos e vender.</p>
        <p className="mt-2 max-w-2xl text-base font-bold text-white/85">
          A Loja Virtual custa R$ 79,00/mês (add-on) ou já vem incluída no plano Business. A taxa por venda é de 8% e o valor cai na sua carteira em D+7.
        </p>
      </div>

      {gateBlocked && (
        <div className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-6" role="alert">
          <h3 className="text-2xl font-black text-amber-950">Falta ativar a Loja Virtual</h3>
          <p className="mt-2 max-w-2xl text-lg font-semibold text-amber-900">
            {entitlement?.addonStatus
              ? 'Sua assinatura da Loja Virtual não está ativa (pausada, cancelada ou aguardando pagamento). Ative para criar e abrir sua loja — seus dados ficam guardados.'
              : 'Para criar sua loja, ative o add-on Loja Virtual (R$ 79,00/mês) ou assine o plano Business, que já inclui a loja.'}
          </p>
          <button type="button" onClick={() => void activateStoreAddon()} disabled={activating} className={`${btnPrimary} mt-4`}>
            <Rocket className="h-5 w-5" aria-hidden="true" />
            {activating ? 'Contratando…' : 'Ativar Loja Virtual — R$ 79,00/mês'}
          </button>
          <ErrorBanner message={error} />
        </div>
      )}

      <section aria-label="Tipo de negócio">
        <h3 className="text-2xl font-black text-[#1D0B3D]">1. O que você vende?</h3>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Tipo de negócio">
          {types.map((type) => (
            <button
              key={type.slug}
              type="button"
              role="tab"
              aria-selected={selectedType === type.slug}
              onClick={() => setSelectedType(type.slug)}
              className={`min-h-12 rounded-full px-5 text-base font-black transition ${selectedType === type.slug ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border-2 border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'}`}
            >
              {type.label}
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Modelo da loja">
        <h3 className="text-2xl font-black text-[#1D0B3D]">2. Escolha o modelo</h3>
        <div className="mt-3 grid w-full gap-5 lg:grid-cols-3">
          {templates.map((template) => (
            <article key={template.slug} className={`${cardCls} p-4 ${selectedTemplate?.slug === template.slug ? 'ring-4 ring-[#7b2ff7]/40' : ''}`}>
              <StoreTemplatePreview template={template} compact />
              <h4 className="mt-3 text-xl font-black text-[#1D0B3D]">{template.name}</h4>
              {template.description && <p className="mt-1 text-base leading-6 text-slate-600">{template.description}</p>}
              <button type="button" onClick={() => setSelectedTemplate(template)} className={`${selectedTemplate?.slug === template.slug ? btnPrimary : btnSecondary} mt-4 w-full`}>
                <LayoutTemplate className="h-5 w-5" aria-hidden="true" />
                {selectedTemplate?.slug === template.slug ? 'Modelo escolhido' : 'Usar este modelo'}
              </button>
            </article>
          ))}
        </div>
      </section>

      <section aria-label="Nome da loja" className={`${cardCls} p-5 sm:p-6`}>
        <h3 className="text-2xl font-black text-[#1D0B3D]">3. Nome da loja</h3>
        <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_360px]">
          <div>
            <Field label="Nome da loja" hint="É o nome que seus clientes veem na vitrine.">
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Loja da Ana" className={inputCls} />
            </Field>
            <div className="mt-3">
              <ErrorBanner message={error} />
            </div>
            <button type="button" onClick={() => void submit()} disabled={creating} className={`${btnPrimary} mt-4`}>
              <Rocket className="h-5 w-5" aria-hidden="true" />
              {creating ? 'Criando sua loja…' : 'Criar minha loja agora'}
            </button>
          </div>
          {selectedTemplate && <StoreTemplatePreview template={selectedTemplate} storeName={name.trim() || undefined} compact />}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba Produtos (+ categorias)
// ---------------------------------------------------------------------------

interface VariationDraft {
  name: string;
  options: { label: string; priceDelta: string; stock: string }[];
}

interface CombinationDraft {
  label: string;
  selections: { group: string; label: string }[];
  stock: string;
  priceDelta: string;
}

interface ProductFormState {
  id?: string;
  name: string;
  slug: string;
  description: string;
  price: string;
  cost: string;
  stock: string;
  categoryId: string;
  photoUrl: string;
  extraPhotos: string;
  active: boolean;
  variations: VariationDraft[];
  combinations: CombinationDraft[];
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  name: '',
  slug: '',
  description: '',
  price: '',
  cost: '',
  stock: '0',
  categoryId: '',
  photoUrl: '',
  extraPhotos: '',
  active: true,
  variations: [],
  combinations: [],
};

function productToForm(product: LvProduct): ProductFormState {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description || '',
    price: centsToInput(product.priceCents),
    cost: centsToInput(product.costCents || 0),
    stock: String(product.stock ?? 0),
    categoryId: product.categoryId || '',
    photoUrl: product.photoUrl || product.photos?.[0] || '',
    extraPhotos: (product.photos || []).slice(1).join('\n'),
    active: product.active !== false,
    variations: (product.variations || []).map((variation) => ({
      name: variation.name,
      options: variation.options.map((option) => ({
        label: option.label,
        priceDelta: signedCentsToInput(option.priceDeltaCents),
        stock: typeof option.stock === 'number' ? String(option.stock) : '',
      })),
    })),
    combinations: (product.variationCombinations || []).map((combo) => ({
      label: combo.selections.map((entry) => `${entry.group}: ${entry.label}`).join(' · '),
      selections: combo.selections,
      stock: typeof combo.stock === 'number' ? String(combo.stock) : '',
      priceDelta: signedCentsToInput(combo.priceDeltaCents || 0),
    })),
  };
}

function generateCombinations(variations: VariationDraft[]): CombinationDraft[] {
  const groups = variations
    .map((variation) => ({
      name: variation.name.trim(),
      options: variation.options.map((option) => option.label.trim()).filter(Boolean),
    }))
    .filter((group) => group.name && group.options.length > 0);
  if (groups.length < 2) return [];
  let combos: { group: string; label: string }[][] = [[]];
  for (const group of groups) {
    combos = combos.flatMap((partial) =>
      group.options.map((label) => [...partial, { group: group.name, label }]));
  }
  return combos.slice(0, 200).map((selections) => ({
    label: selections.map((entry) => `${entry.group}: ${entry.label}`).join(' · '),
    selections,
    stock: '',
    priceDelta: '0,00',
  }));
}

function ProductsTab() {
  const [products, setProducts] = useState<LvProduct[]>([]);
  const [categories, setCategories] = useState<LvCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<ProductFormState | null>(null);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState<{ id?: string; name: string } | null>(null);
  const [categoryError, setCategoryError] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [deleteCategoryId, setDeleteCategoryId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [productList, categoryList] = await Promise.all([fetchMyProducts(), fetchMyCategories()]);
      setProducts(productList);
      setCategories(categoryList);
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar seus produtos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return products;
    return products.filter((product) => `${product.name} ${product.slug}`.toLowerCase().includes(term));
  }, [products, search]);

  const categoryName = (categoryId?: string) => categories.find((category) => category.id === categoryId)?.name || 'Sem categoria';

  const saveProduct = async () => {
    if (!form) return;
    const errors: string[] = [];
    if (!form.name.trim()) errors.push('Informe o nome do produto.');
    const priceCents = parseBRLToCents(form.price);
    if (priceCents === null || priceCents <= 0) errors.push('Informe um preço de venda válido, maior que zero.');
    const costCents = form.cost.trim() ? parseBRLToCents(form.cost) : 0;
    if (costCents === null) errors.push('O custo deve ser um valor em reais (ex.: 25,00).');
    const stock = Number(form.stock);
    if (!Number.isInteger(stock) || stock < 0) errors.push('O estoque deve ser um número inteiro (0 ou mais).');
    const variations: LvVariation[] = [];
    for (const variation of form.variations) {
      if (!variation.name.trim()) {
        errors.push('Toda variação precisa de um nome (ex.: Tamanho).');
        continue;
      }
      const options = [];
      for (const option of variation.options) {
        if (!option.label.trim()) {
          errors.push(`A variação "${variation.name}" tem uma opção sem nome.`);
          continue;
        }
        const delta = option.priceDelta.trim() ? parseSignedBRLToCents(option.priceDelta) : 0;
        if (delta === null) {
          errors.push(`A opção "${option.label}" tem preço adicional inválido.`);
          continue;
        }
        const optionStock = option.stock.trim() ? Number(option.stock) : null;
        if (optionStock !== null && (!Number.isInteger(optionStock) || optionStock < 0)) {
          errors.push(`A opção "${option.label}" tem estoque inválido.`);
          continue;
        }
        options.push({ label: option.label.trim(), priceDeltaCents: delta, stock: optionStock });
      }
      if (options.length === 0) errors.push(`A variação "${variation.name}" precisa de pelo menos uma opção.`);
      else variations.push({ name: variation.name.trim(), options });
    }
    const variationCombinations = [];
    for (const combo of form.combinations) {
      const comboStock = combo.stock.trim() ? Number(combo.stock) : null;
      if (comboStock !== null && (!Number.isInteger(comboStock) || comboStock < 0)) {
        errors.push(`A combinação "${combo.label}" tem estoque inválido.`);
        continue;
      }
      const comboDelta = combo.priceDelta.trim() ? parseSignedBRLToCents(combo.priceDelta) : 0;
      if (comboDelta === null) {
        errors.push(`A combinação "${combo.label}" tem preço adicional inválido.`);
        continue;
      }
      variationCombinations.push({ selections: combo.selections, stock: comboStock, priceDeltaCents: comboDelta });
    }
    setFormErrors(errors);
    if (errors.length > 0) return;

    const photos = [form.photoUrl.trim(), ...form.extraPhotos.split('\n').map((line) => line.trim())].filter(Boolean);
    setSaving(true);
    try {
      const saved = await saveMyProduct({
        id: form.id,
        name: form.name.trim(),
        slug: form.slug.trim() || slugify(form.name),
        description: form.description.trim(),
        priceCents: priceCents || 0,
        costCents: costCents || 0,
        stock,
        categoryId: form.categoryId || undefined,
        photoUrl: photos[0] || '',
        photos,
        variations,
        variationCombinations,
        active: form.active,
      });
      setSuccess(form.id ? `Produto "${saved.name}" atualizado.` : `Produto "${saved.name}" criado e já está na sua vitrine.`);
      setForm(null);
      await load();
    } catch (err) {
      setFormErrors([lvErrorMessage(err, 'Não foi possível salvar o produto.')]);
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (product: LvProduct) => {
    setDeletingId(product.id);
    try {
      await deleteMyProduct(product.id);
      setSuccess(`Produto "${product.name}" excluído.`);
      setDeleteId(null);
      await load();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível excluir o produto.'));
    } finally {
      setDeletingId(null);
    }
  };

  const saveCategory = async () => {
    if (!categoryForm) return;
    if (!categoryForm.name.trim()) {
      setCategoryError('Informe o nome da categoria.');
      return;
    }
    setSavingCategory(true);
    setCategoryError('');
    try {
      await saveMyCategory({ id: categoryForm.id, name: categoryForm.name.trim(), slug: slugify(categoryForm.name) });
      setCategoryForm(null);
      setSuccess('Categoria salva.');
      await load();
    } catch (err) {
      setCategoryError(lvErrorMessage(err, 'Não foi possível salvar a categoria.'));
    } finally {
      setSavingCategory(false);
    }
  };

  const deleteCategory = async (category: LvCategory) => {
    try {
      await deleteMyCategory(category.id);
      setDeleteCategoryId(null);
      setSuccess(`Categoria "${category.name}" excluída.`);
      await load();
    } catch (err) {
      setCategoryError(lvErrorMessage(err, 'Não foi possível excluir a categoria.'));
    }
  };

  if (loading) return <LoadingBlock label="Carregando seus produtos…" />;

  return (
    <div className="space-y-5">
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {/* Categorias */}
      <section className={`${cardCls} p-5`} aria-label="Categorias da loja">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-black text-[#1D0B3D]">Categorias</h3>
          <button type="button" onClick={() => { setCategoryForm({ name: '' }); setCategoryError(''); }} className={btnSecondary}>
            <Plus className="h-5 w-5" aria-hidden="true" /> Nova categoria
          </button>
        </div>
        <ErrorBanner message={categoryError} />
        {categoryForm && (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <Field label="Nome da categoria">
                <input value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} placeholder="Ex.: Vestidos" className={inputCls} />
              </Field>
            </div>
            <button type="button" onClick={() => void saveCategory()} disabled={savingCategory} className={btnPrimary}>
              {savingCategory ? 'Salvando…' : 'Salvar categoria'}
            </button>
            <button type="button" onClick={() => setCategoryForm(null)} className={btnSecondary}>
              Voltar
            </button>
          </div>
        )}
        {categories.length === 0 ? (
          <p className="mt-3 text-base font-semibold text-slate-500">Nenhuma categoria ainda. Crie categorias para organizar sua vitrine (ex.: Novidades, Promoções).</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {categories.map((category) => (
              <li key={category.id} className="flex items-center gap-1 rounded-full bg-violet-50 py-1 pl-4 pr-1">
                <span className="text-base font-black text-[#2A1454]">{category.name}</span>
                <button type="button" aria-label={`Editar categoria ${category.name}`} onClick={() => setCategoryForm({ id: category.id, name: category.name })} className="flex h-11 w-11 items-center justify-center rounded-full text-[#7b2ff7] hover:bg-white">
                  <Pencil className="h-5 w-5" aria-hidden="true" />
                </button>
                {deleteCategoryId === category.id ? (
                  <span className="flex items-center gap-1">
                    <button type="button" onClick={() => void deleteCategory(category)} className="min-h-11 rounded-full bg-red-600 px-3 text-sm font-black text-white">
                      Excluir?
                    </button>
                    <button type="button" onClick={() => setDeleteCategoryId(null)} className="min-h-11 rounded-full px-3 text-sm font-black text-slate-600">
                      Voltar
                    </button>
                  </span>
                ) : (
                  <button type="button" aria-label={`Excluir categoria ${category.name}`} onClick={() => setDeleteCategoryId(category.id)} className="flex h-11 w-11 items-center justify-center rounded-full text-red-600 hover:bg-white">
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Lista de produtos */}
      <section aria-label="Produtos da loja">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-2xl font-black text-[#1D0B3D]">Produtos ({products.length})</h3>
          <button type="button" onClick={() => { setForm({ ...EMPTY_PRODUCT_FORM, categoryId: categories[0]?.id || '' }); setFormErrors([]); }} className={btnPrimary}>
            <Plus className="h-5 w-5" aria-hidden="true" /> Novo produto
          </button>
        </div>
        <label className="mt-4 flex min-h-12 w-full items-center gap-2 rounded-2xl border-2 border-violet-100 bg-white px-4">
          <Search className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="sr-only">Buscar produto</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar produto pelo nome…" className="min-w-0 flex-1 bg-transparent text-base font-semibold outline-none" />
        </label>

        {shown.length === 0 ? (
          <div className="mt-5">
            <EmptyState
              title={products.length === 0 ? 'Sua vitrine está vazia' : 'Nenhum produto com essa busca'}
              text={products.length === 0 ? 'Cadastre seu primeiro produto com foto, preço e estoque para começar a vender.' : 'Tente outro nome ou limpe a busca.'}
            >
              {products.length === 0 && (
                <button type="button" onClick={() => setForm({ ...EMPTY_PRODUCT_FORM })} className={btnPrimary}>
                  <Plus className="h-5 w-5" aria-hidden="true" /> Cadastrar primeiro produto
                </button>
              )}
            </EmptyState>
          </div>
        ) : (
          <ul className="mt-5 space-y-3">
            {shown.map((product) => {
              const photo = productPhotoSrc(product.photoUrl || product.photos?.[0]);
              return (
                <li key={product.id} className={`${cardCls} p-4`}>
                  <div className="flex flex-wrap items-center gap-4">
                    {photo ? (
                      <img src={photo} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
                    ) : (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-300">
                        <Package className="h-7 w-7" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-48 flex-1">
                      <p className="text-lg font-black text-[#1D0B3D]">{product.name}</p>
                      <p className="text-base font-semibold text-slate-500">
                        {categoryName(product.categoryId)} · Estoque: {product.stock}
                        {(product.variations || []).length > 0 ? ` · ${(product.variations || []).length} variação(ões)` : ''}
                      </p>
                      <p className="text-base font-bold">
                        <span className="text-[#7b2ff7]">{formatMoney(product.priceCents)}</span>
                        {typeof product.costCents === 'number' && product.costCents > 0 && (
                          <span className="ml-2 text-slate-500">custo {formatMoney(product.costCents)} · margem {formatMoney(product.priceCents - product.costCents)}</span>
                        )}
                      </p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-sm font-black ${product.active === false ? 'bg-slate-200 text-slate-600' : product.stock <= 0 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {product.active === false ? 'Pausado' : product.stock <= 0 ? 'Esgotado' : 'À venda'}
                    </span>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => { setForm(productToForm(product)); setFormErrors([]); }} className={btnSecondary}>
                        <Pencil className="h-5 w-5" aria-hidden="true" /> Editar
                      </button>
                      <button type="button" onClick={() => setDeleteId(product.id)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-5 text-base font-black text-red-700 hover:bg-red-50">
                        <Trash2 className="h-5 w-5" aria-hidden="true" /> Excluir
                      </button>
                    </div>
                  </div>
                  {deleteId === product.id && (
                    <div className="mt-3">
                      <ConfirmInline
                        question={`Excluir "${product.name}" da sua loja?`}
                        confirmLabel="Sim, excluir"
                        busy={deletingId === product.id}
                        onConfirm={() => void deleteProduct(product)}
                        onCancel={() => setDeleteId(null)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Formulário de produto */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={form.id ? 'Editar produto' : 'Novo produto'}>
          <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-2xl font-black text-[#1D0B3D]">{form.id ? 'Editar produto' : 'Novo produto'}</h3>
              <button type="button" onClick={() => setForm(null)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-violet-100 text-slate-600">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {formErrors.length > 0 && (
              <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
                <p className="font-black">Confira antes de salvar:</p>
                <ul className="mt-1 list-disc pl-5 text-base font-bold">
                  {formErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Nome do produto *">
                  <input
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value, slug: form.id ? form.slug : slugify(event.target.value) })}
                    placeholder="Ex.: Vestido Midi Floral"
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="Endereço do produto (slug)" hint={form.slug ? `Fica /produto/${form.slug}` : 'Gerado pelo nome'}>
                <input value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} className={inputCls} />
              </Field>
              <Field label="Categoria">
                <select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} className={selectCls}>
                  <option value="">Sem categoria</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Descrição">
                  <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} placeholder="Conte o que o cliente recebe: material, tamanho, cuidados…" className="w-full rounded-2xl border-2 border-violet-100 bg-white px-4 py-3 text-base outline-none focus:border-[#7b2ff7]" />
                </Field>
              </div>
              <Field label="Preço de venda (R$) *">
                <input value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} inputMode="decimal" placeholder="Ex.: 89,90" className={inputCls} />
              </Field>
              <Field label="Seu custo (R$)" hint="Só você vê. Ajuda a calcular sua margem.">
                <input value={form.cost} onChange={(event) => setForm({ ...form, cost: event.target.value })} inputMode="decimal" placeholder="Ex.: 40,00" className={inputCls} />
              </Field>
              <Field label="Estoque *">
                <input value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} inputMode="numeric" className={inputCls} />
              </Field>
              <div className="flex items-center gap-3">
                <Toggle checked={form.active} onChange={(next) => setForm({ ...form, active: next })} label="Produto ativo na vitrine" />
                <span className="text-base font-black text-[#2A1454]">{form.active ? 'Ativo na vitrine' : 'Pausado (fora da vitrine)'}</span>
              </div>
              <div className="sm:col-span-2">
                <PhotoField value={form.photoUrl} onChange={(next) => setForm({ ...form, photoUrl: next })} label="Foto principal" />
              </div>
              <div className="sm:col-span-2">
                <Field label="Fotos extras (uma URL por linha)">
                  <textarea value={form.extraPhotos} onChange={(event) => setForm({ ...form, extraPhotos: event.target.value })} rows={2} placeholder="https://…" className="w-full rounded-2xl border-2 border-violet-100 bg-white px-4 py-3 text-base outline-none focus:border-[#7b2ff7]" />
                </Field>
              </div>
            </div>

            {/* Variações */}
            <div className="mt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-xl font-black text-[#1D0B3D]">Variações (tamanho, cor…)</h4>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, variations: [...form.variations, { name: '', options: [{ label: '', priceDelta: '0,00', stock: '' }] }] })}
                  className={btnSecondary}
                >
                  <Plus className="h-5 w-5" aria-hidden="true" /> Adicionar variação
                </button>
              </div>
              {form.variations.length === 0 && <p className="mt-2 text-base font-semibold text-slate-500">Sem variações: o cliente compra direto pelo preço e estoque acima.</p>}
              <div className="mt-3 space-y-4">
                {form.variations.map((variation, variationIndex) => (
                  <div key={variationIndex} className="rounded-2xl border-2 border-violet-100 p-4">
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="min-w-48 flex-1">
                        <Field label="Nome da variação">
                          <input
                            value={variation.name}
                            onChange={(event) => {
                              const next = [...form.variations];
                              next[variationIndex] = { ...variation, name: event.target.value };
                              setForm({ ...form, variations: next });
                            }}
                            placeholder="Ex.: Tamanho"
                            className={inputCls}
                          />
                        </Field>
                      </div>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, variations: form.variations.filter((_, index) => index !== variationIndex) })}
                        className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-base font-black text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-5 w-5" aria-hidden="true" /> Remover variação
                      </button>
                    </div>
                    <div className="mt-3 space-y-2">
                      {variation.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="grid gap-2 sm:grid-cols-[1fr_150px_130px_auto]">
                          <input
                            value={option.label}
                            onChange={(event) => {
                              const next = [...form.variations];
                              const options = [...variation.options];
                              options[optionIndex] = { ...option, label: event.target.value };
                              next[variationIndex] = { ...variation, options };
                              setForm({ ...form, variations: next });
                            }}
                            placeholder="Opção (ex.: M)"
                            className={inputCls}
                            aria-label="Nome da opção"
                          />
                          <input
                            value={option.priceDelta}
                            onChange={(event) => {
                              const next = [...form.variations];
                              const options = [...variation.options];
                              options[optionIndex] = { ...option, priceDelta: event.target.value };
                              next[variationIndex] = { ...variation, options };
                              setForm({ ...form, variations: next });
                            }}
                            placeholder="+ R$ 0,00"
                            inputMode="decimal"
                            className={inputCls}
                            aria-label="Preço adicional da opção"
                          />
                          <input
                            value={option.stock}
                            onChange={(event) => {
                              const next = [...form.variations];
                              const options = [...variation.options];
                              options[optionIndex] = { ...option, stock: event.target.value };
                              next[variationIndex] = { ...variation, options };
                              setForm({ ...form, variations: next });
                            }}
                            placeholder="Estoque"
                            inputMode="numeric"
                            className={inputCls}
                            aria-label="Estoque da opção"
                          />
                          <button
                            type="button"
                            aria-label="Remover opção"
                            onClick={() => {
                              const next = [...form.variations];
                              next[variationIndex] = { ...variation, options: variation.options.filter((_, index) => index !== optionIndex) };
                              setForm({ ...form, variations: next });
                            }}
                            className="flex h-12 w-12 items-center justify-center rounded-full text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...form.variations];
                          next[variationIndex] = { ...variation, options: [...variation.options, { label: '', priceDelta: '0,00', stock: '' }] };
                          setForm({ ...form, variations: next });
                        }}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-base font-black text-[#7b2ff7] hover:bg-violet-50"
                      >
                        <Plus className="h-5 w-5" aria-hidden="true" /> Adicionar opção
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {form.variations.length >= 2 && (
                <div className="mt-5 rounded-2xl border-2 border-violet-100 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h4 className="text-xl font-black text-[#1D0B3D]">Estoque por combinação</h4>
                    <button
                      type="button"
                      className={btnSecondary}
                      onClick={() => {
                        const generated = generateCombinations(form.variations);
                        const merged = generated.map((combo) => {
                          const existing = form.combinations.find((entry) => entry.label === combo.label);
                          return existing ? { ...combo, stock: existing.stock, priceDelta: existing.priceDelta } : combo;
                        });
                        setForm({ ...form, combinations: merged });
                      }}
                    >
                      Gerar combinações (tamanho × cor…)
                    </button>
                  </div>
                  <p className="mt-1 text-base font-semibold text-slate-600">
                    Com 2 ou mais variações, defina o estoque de cada combinação (ex.: M + Azul = 3). Vazio = usa o estoque das opções.
                  </p>
                  {form.combinations.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {form.combinations.map((combo, comboIndex) => (
                        <div key={combo.label} className="grid items-center gap-2 sm:grid-cols-[1fr_150px_130px]">
                          <span className="text-base font-bold text-[#2A1454]">{combo.label}</span>
                          <input
                            value={combo.priceDelta}
                            onChange={(event) => {
                              const next = [...form.combinations];
                              next[comboIndex] = { ...combo, priceDelta: event.target.value };
                              setForm({ ...form, combinations: next });
                            }}
                            placeholder="+ R$ 0,00"
                            inputMode="decimal"
                            className={inputCls}
                            aria-label={`Preço adicional de ${combo.label}`}
                          />
                          <input
                            value={combo.stock}
                            onChange={(event) => {
                              const next = [...form.combinations];
                              next[comboIndex] = { ...combo, stock: event.target.value };
                              setForm({ ...form, combinations: next });
                            }}
                            placeholder="Estoque"
                            inputMode="numeric"
                            className={inputCls}
                            aria-label={`Estoque de ${combo.label}`}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={() => void saveProduct()} disabled={saving} className={btnPrimary}>
                <Save className="h-5 w-5" aria-hidden="true" /> {saving ? 'Salvando…' : form.id ? 'Salvar alterações' : 'Criar produto'}
              </button>
              <button type="button" onClick={() => setForm(null)} className={btnSecondary}>
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba Pedidos
// ---------------------------------------------------------------------------

const ORDER_FILTERS = [
  { key: 'todos', label: 'Todos' },
  { key: 'aguardando_pagamento', label: 'Aguardando pagamento' },
  { key: 'recebido', label: 'Recebidos' },
  { key: 'separando', label: 'Separando' },
  { key: 'enviado', label: 'Enviados' },
  { key: 'entregue', label: 'Entregues' },
  { key: 'cancelado', label: 'Cancelados' },
];

const NEXT_STATUS: Record<string, { status: string; label: string } | undefined> = {
  // aguardando_pagamento não avança: só pedido pago separa/envia/entrega.
  recebido: { status: 'separando', label: 'Começar a separar' },
  separando: { status: 'enviado', label: 'Marcar como enviado' },
  enviado: { status: 'entregue', label: 'Marcar como entregue' },
};

function OrdersTab() {
  const [filter, setFilter] = useState('todos');
  const [orders, setOrders] = useState<LvOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [trackingDraft, setTrackingDraft] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOrders(await fetchStoreOrders(filter === 'todos' ? undefined : filter));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os pedidos.'));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = async (order: LvOrder, status: string) => {
    setUpdatingId(order.id);
    setError('');
    setSuccess('');
    try {
      const tracking = trackingDraft[order.id]?.trim() || order.trackingCode || undefined;
      if (status === 'enviado' && !tracking) {
        setError(`Informe o código de rastreio do pedido ${order.publicCode} antes de marcar como enviado.`);
        setUpdatingId(null);
        return;
      }
      await updateStoreOrderStatus(order.id, status, tracking);
      setSuccess(`Pedido ${order.publicCode}: ${orderStatusLabel(status)}. O cliente já vê a atualização.`);
      await load();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível atualizar o pedido.'));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-2xl font-black text-[#1D0B3D]">Pedidos da loja</h3>
        <button type="button" onClick={() => void load()} className={btnSecondary}>
          <RefreshCw className="h-5 w-5" aria-hidden="true" /> Atualizar
        </button>
      </div>
      <div className="flex w-full gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filtrar pedidos por status">
        {ORDER_FILTERS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={filter === entry.key}
            onClick={() => setFilter(entry.key)}
            className={`min-h-12 shrink-0 rounded-full px-5 text-base font-black transition ${filter === entry.key ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border-2 border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'}`}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {loading ? (
        <LoadingBlock label="Carregando pedidos…" />
      ) : orders.length === 0 ? (
        <EmptyState title="Nenhum pedido aqui" text="Quando um cliente comprar na sua vitrine, o pedido aparece nesta lista para você separar e enviar.">
          <Link to="/loja-virtual" className={btnPrimary}>
            Ver minha vitrine
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const normalized = normalizeOrderStatus(order.status);
            const next = NEXT_STATUS[normalized];
            const deliveryAddress = typeof order.delivery?.address === 'object' ? order.delivery.address : null;
            return (
              <article key={order.id} className={`${cardCls} p-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="text-xl font-black text-[#1D0B3D]">
                      Pedido {order.publicCode}
                      {(order.buyerName || order.customerName) && <span className="ml-2 text-base font-bold text-slate-500">· {order.buyerName || order.customerName}</span>}
                    </h4>
                    <p className="mt-1 text-base font-semibold text-slate-500">
                      {formatDateTime(order.createdAt)} · Pagamento: {paymentStatusLabel(order.paymentStatus)}
                      {order.delivery?.mode ? ` · ${order.delivery.mode === 'retirada' ? 'Retirada na loja' : 'Entrega'}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-black text-[#7b2ff7]">{formatMoney(order.totalCents)}</p>
                    <span className={`mt-1 inline-block rounded-full px-3 py-1 text-sm font-black ${normalized === 'cancelado' ? 'bg-red-100 text-red-800' : normalized === 'entregue' ? 'bg-emerald-100 text-emerald-800' : 'bg-violet-100 text-[#4c1d95]'}`}>
                      {orderStatusLabel(order.status)}
                    </span>
                  </div>
                </div>

                <ul className="mt-4 space-y-1 text-base font-semibold text-slate-700">
                  {(order.items || []).map((item, index) => (
                    <li key={`${order.id}-${index}`}>
                      {item.qty}× {item.name || 'Produto'}
                      {item.variationLabel ? <span className="text-slate-500"> ({item.variationLabel})</span> : ''}
                    </li>
                  ))}
                </ul>
                {deliveryAddress && (
                  <p className="mt-2 text-base font-semibold text-slate-500">
                    Entregar em: {[deliveryAddress.street, deliveryAddress.number, deliveryAddress.complement, deliveryAddress.district, deliveryAddress.city, deliveryAddress.state, deliveryAddress.cep].filter(Boolean).join(', ')}
                  </p>
                )}
                {order.trackingCode && <p className="mt-2 text-base font-bold text-[#2A1454]">Rastreio: {order.trackingCode}</p>}
                {normalized === 'aguardando_pagamento' && (
                  <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-base font-bold text-amber-900" role="status">
                    Aguardando o pagamento do cliente — não separe nem envie ainda. Assim que pagar, o pedido avança sozinho.
                  </p>
                )}
                {order.refundManual && (
                  <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-base font-bold text-red-900" role="status">
                    Estorno em análise pela Nextia (cancelamento ou estorno parcial). Acompanhe pela sua carteira.
                  </p>
                )}

                {normalized !== 'cancelado' && normalized !== 'entregue' && (
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    {(normalized === 'separando' || normalized === 'enviado') && (
                      <div className="min-w-56 flex-1">
                        <Field label="Código de rastreio">
                          <input
                            value={trackingDraft[order.id] ?? order.trackingCode ?? ''}
                            onChange={(event) => setTrackingDraft({ ...trackingDraft, [order.id]: event.target.value })}
                            placeholder="Ex.: BR123456789BR"
                            className={inputCls}
                          />
                        </Field>
                      </div>
                    )}
                    {next && (
                      <button type="button" onClick={() => void changeStatus(order, next.status)} disabled={updatingId === order.id} className={btnPrimary}>
                        <Truck className="h-5 w-5" aria-hidden="true" />
                        {updatingId === order.id ? 'Atualizando…' : next.label}
                      </button>
                    )}
                    {normalized === 'enviado' && (
                      <button type="button" onClick={() => void changeStatus(order, 'enviado')} disabled={updatingId === order.id} className={btnSecondary}>
                        Salvar rastreio
                      </button>
                    )}
                    {cancelId !== order.id && (
                      <button type="button" onClick={() => setCancelId(order.id)} className="inline-flex min-h-12 items-center rounded-full border-2 border-red-200 bg-white px-6 text-base font-black text-red-700 hover:bg-red-50">
                        Cancelar pedido
                      </button>
                    )}
                  </div>
                )}
                {cancelId === order.id && (
                  <div className="mt-4">
                    <ConfirmInline
                      question={`Cancelar o pedido ${order.publicCode}? O cliente será avisado.`}
                      confirmLabel="Sim, cancelar"
                      busy={updatingId === order.id}
                      onConfirm={() => {
                        setCancelId(null);
                        void changeStatus(order, 'cancelado');
                      }}
                      onCancel={() => setCancelId(null)}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba Relatórios
// ---------------------------------------------------------------------------

function ReportsTab() {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<LvReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReport(await fetchStoreReport(days));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os relatórios.'));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxSeries = useMemo(() => Math.max(1, ...(report?.series || []).map((entry) => entry.salesCents)), [report]);
  const maxTop = useMemo(() => Math.max(1, ...(report?.topProducts || []).map((entry) => entry.revenueCents)), [report]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <BarChart3 className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> Relatórios de vendas
        </h3>
        <div className="flex gap-2" role="tablist" aria-label="Período do relatório">
          {[7, 30, 90].map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={days === option}
              onClick={() => setDays(option)}
              className={`min-h-12 rounded-full px-5 text-base font-black transition ${days === option ? 'bg-[#7b2ff7] text-white' : 'border-2 border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'}`}
            >
              {option} dias
            </button>
          ))}
        </div>
      </div>
      <ErrorBanner message={error} />
      {loading ? (
        <LoadingBlock label="Calculando suas vendas…" />
      ) : report ? (
        <>
          <div className="grid w-full gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Vendas no período', value: formatMoney(report.salesCents) },
              { label: 'Pedidos', value: String(report.ordersCount) },
              { label: 'Ticket médio', value: formatMoney(report.avgTicketCents) },
              { label: 'Clientes', value: String(report.customersCount) },
            ].map((card) => (
              <div key={card.label} className={`${cardCls} p-5`}>
                <p className="text-base font-black text-slate-500">{card.label}</p>
                <p className="mt-2 text-3xl font-black text-[#1D0B3D]">{card.value}</p>
              </div>
            ))}
          </div>

          <div className={`${cardCls} p-5 sm:p-6`}>
            <h4 className="text-xl font-black text-[#1D0B3D]">Vendas por dia</h4>
            {report.series.length === 0 ? (
              <p className="mt-3 text-base font-semibold text-slate-500">Sem vendas neste período ainda. Compartilhe sua vitrine para começar a vender!</p>
            ) : (
              <>
                <div className="mt-5 flex h-48 w-full items-end gap-1.5" role="img" aria-label={`Gráfico de vendas dos últimos ${days} dias`}>
                  {report.series.map((entry) => (
                    <div key={entry.date} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${formatDate(entry.date)}: ${formatMoney(entry.salesCents)} (${entry.orders} pedidos)`}>
                      <span className="w-full rounded-t-lg bg-gradient-to-t from-[#7b2ff7] to-[#b5179e]" style={{ height: `${Math.max(3, (entry.salesCents / maxSeries) * 100)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex w-full justify-between text-sm font-bold text-slate-400">
                  <span>{formatDate(report.series[0]?.date)}</span>
                  <span>{formatDate(report.series[report.series.length - 1]?.date)}</span>
                </div>
              </>
            )}
          </div>

          <div className={`${cardCls} p-5 sm:p-6`}>
            <h4 className="text-xl font-black text-[#1D0B3D]">Produtos mais vendidos</h4>
            {report.topProducts.length === 0 ? (
              <p className="mt-3 text-base font-semibold text-slate-500">Nenhum produto vendido neste período ainda.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {report.topProducts.map((product) => (
                  <li key={product.name}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-lg font-black text-[#2A1454]">{product.name}</span>
                      <span className="text-base font-bold text-slate-500">
                        {product.qty} vendidos · <span className="font-black text-[#7b2ff7]">{formatMoney(product.revenueCents)}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-3.5 w-full overflow-hidden rounded-full bg-violet-100" aria-hidden="true">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#7b2ff7] to-[#b5179e]" style={{ width: `${Math.max(2, (product.revenueCents / maxTop) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba Add-ons (cupons, frete grátis, recuperação de carrinho, bot WhatsApp)
// ---------------------------------------------------------------------------

interface AddonDef {
  code: string;
  match: string[];
  title: string;
  description: string;
  icon: typeof Ticket;
}

const ADDON_DEFS: AddonDef[] = [
  { code: 'coupons', match: ['coupon', 'cupon'], title: 'Cupons de desconto', description: 'Crie cupons como BEMVINDO10 para atrair clientes e aumentar o ticket médio.', icon: Ticket },
  { code: 'free_shipping', match: ['free_shipping', 'frete'], title: 'Frete grátis acima de um valor', description: 'Ofereça frete grátis em pedidos acima do valor que você definir.', icon: Truck },
  { code: 'cart_recovery', match: ['cart', 'carrinho', 'recovery', 'recuperacao'], title: 'Recuperação de carrinho', description: 'O carrinho do cliente logado fica salvo no servidor: quem não finalizou recebe um lembrete na Nextia e você vê os carrinhos abandonados aqui.', icon: ShoppingBag },
  { code: 'whatsapp_bot', match: ['whatsapp', 'bot'], title: 'Avisos no WhatsApp da loja', description: 'Botão de contato na vitrine e avisos de pedido preparados numa fila para você enviar com um toque. O envio automático entra quando o número da loja for conectado.', icon: Bot },
];

function findAddonState(addons: LvAddonState[], def: AddonDef): LvAddonState | undefined {
  return addons.find((addon) => def.match.some((token) => addon.addonCode.toLowerCase().includes(token)));
}

function AddonsTab() {
  const [addons, setAddons] = useState<LvAddonState[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [activationOffer, setActivationOffer] = useState<{ def: AddonDef; commercialCode: string } | null>(null);
  const [activating, setActivating] = useState(false);

  const [abandonedCount, setAbandonedCount] = useState(0);
  const [whatsappPendingCount, setWhatsappPendingCount] = useState(0);
  const [abandonedCarts, setAbandonedCarts] = useState<LvAbandonedCart[] | null>(null);
  const [whatsappQueue, setWhatsappQueue] = useState<LvWhatsappMessage[] | null>(null);
  const [freeAboveInput, setFreeAboveInput] = useState('');
  const [recoveryHours, setRecoveryHours] = useState('2');
  const [whatsappPhone, setWhatsappPhone] = useState('');

  const [coupons, setCoupons] = useState<LvCoupon[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponForm, setCouponForm] = useState<{ id?: string; code: string; discountType: string; value: string; minSubtotal: string; maxUses: string; expiresAt: string; active: boolean } | null>(null);
  const [couponErrors, setCouponErrors] = useState<string[]>([]);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [deleteCouponId, setDeleteCouponId] = useState<string | null>(null);

  const loadAddons = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchMyAddons();
      const list = result.addons;
      setAddons(list);
      setAbandonedCount(result.abandonedCartsCount);
      setWhatsappPendingCount(result.whatsappPendingCount);
      const freeShipping = findAddonState(list, ADDON_DEFS[1]);
      const freeAbove = Number(freeShipping?.config?.freeAboveCents);
      if (Number.isFinite(freeAbove) && freeAbove > 0) setFreeAboveInput(centsToInput(freeAbove));
      const recovery = findAddonState(list, ADDON_DEFS[2]);
      if (recovery?.config?.delayHours) setRecoveryHours(String(recovery.config.delayHours));
      const bot = findAddonState(list, ADDON_DEFS[3]);
      if (bot?.config?.phone) setWhatsappPhone(String(bot.config.phone));
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os add-ons da loja.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCoupons = useCallback(async () => {
    setCouponsLoading(true);
    try {
      setCoupons(await fetchMyCoupons());
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível carregar os cupons.'));
    } finally {
      setCouponsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAddons();
  }, [loadAddons]);

  const couponsState = findAddonState(addons, ADDON_DEFS[0]);
  const couponsEnabled = Boolean(couponsState && (couponsState.enabled || couponsState.active));

  useEffect(() => {
    if (couponsEnabled) void loadCoupons();
  }, [couponsEnabled, loadCoupons]);

  const applyAddon = async (def: AddonDef, enabled: boolean, config?: Record<string, unknown>) => {
    const state = findAddonState(addons, def);
    const addonCode = state?.addonCode || def.code;
    setBusyCode(def.code);
    setError('');
    setSuccess('');
    try {
      const updated = await updateMyAddon({ addonCode, enabled, config: { ...(state?.config || {}), ...(config || {}) } });
      setAddons((current) => {
        const exists = current.some((addon) => addon.addonCode === updated.addonCode);
        return exists ? current.map((addon) => (addon.addonCode === updated.addonCode ? updated : addon)) : [...current, updated];
      });
      setSuccess(enabled ? `"${def.title}" ativado na sua loja.` : `"${def.title}" desativado.`);
    } catch (err) {
      if (err instanceof LvApiError && (err.status === 402 || err.code === 'ADDON_NOT_ACTIVE')) {
        setActivationOffer({ def, commercialCode: err.commercialCode || def.code });
        return;
      }
      setError(lvErrorMessage(err, `Não foi possível atualizar "${def.title}".`));
    } finally {
      setBusyCode(null);
    }
  };

  const activateOffer = async () => {
    if (!activationOffer) return;
    setActivating(true);
    setError('');
    try {
      const result = await activateCommercialAddon(activationOffer.commercialCode);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setSuccess(`Add-on "${activationOffer.def.title}" ativado! Agora você já pode usá-lo.`);
      setActivationOffer(null);
      await loadAddons();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível ativar este add-on agora.'));
    } finally {
      setActivating(false);
    }
  };

  const saveCoupon = async () => {
    if (!couponForm) return;
    const errors: string[] = [];
    const code = couponForm.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) errors.push('O código deve ter de 3 a 30 letras/números (ex.: BEMVINDO10).');
    let valuePercent: number | null = null;
    let valueCents: number | null = null;
    if (couponForm.discountType === 'percent') {
      const percent = Number(couponForm.value.replace(',', '.'));
      if (!Number.isFinite(percent) || percent <= 0 || percent > 100) errors.push('O desconto percentual deve ser de 1 a 100.');
      else valuePercent = percent;
    } else {
      valueCents = parseBRLToCents(couponForm.value);
      if (valueCents === null || valueCents <= 0) errors.push('Informe o valor do desconto em reais (ex.: 15,00).');
    }
    const minSubtotalCents = couponForm.minSubtotal.trim() ? parseBRLToCents(couponForm.minSubtotal) : null;
    if (couponForm.minSubtotal.trim() && minSubtotalCents === null) errors.push('O pedido mínimo deve ser um valor em reais.');
    const maxUses = couponForm.maxUses.trim() ? Number(couponForm.maxUses) : null;
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses <= 0)) errors.push('O limite de usos deve ser um número inteiro maior que zero.');
    setCouponErrors(errors);
    if (errors.length > 0) return;
    setSavingCoupon(true);
    try {
      await saveMyCoupon({
        id: couponForm.id,
        code,
        type: couponForm.discountType,
        discountType: couponForm.discountType,
        value: couponForm.discountType === 'percent' ? valuePercent : valueCents,
        valuePercent,
        valueCents,
        minOrderCents: minSubtotalCents,
        minSubtotalCents,
        maxUses,
        expiresAt: couponForm.expiresAt ? `${couponForm.expiresAt}T23:59:59` : null,
        active: couponForm.active,
      });
      setSuccess(`Cupom ${code} salvo. Compartilhe com seus clientes!`);
      setCouponForm(null);
      await loadCoupons();
    } catch (err) {
      setCouponErrors([lvErrorMessage(err, 'Não foi possível salvar o cupom.')]);
    } finally {
      setSavingCoupon(false);
    }
  };

  const deleteCoupon = async (coupon: LvCoupon) => {
    try {
      await deleteMyCoupon(coupon.id);
      setDeleteCouponId(null);
      setSuccess(`Cupom ${coupon.code} excluído.`);
      await loadCoupons();
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível excluir o cupom.'));
    }
  };

  const couponValueLabel = (coupon: LvCoupon) => {
    const percent = coupon.valuePercent ?? coupon.discountPercent;
    if (typeof percent === 'number' && percent > 0) return `${String(percent).replace('.', ',')}% de desconto`;
    const cents = coupon.valueCents ?? coupon.discountCents;
    if (typeof cents === 'number' && cents > 0) return `${formatMoney(cents)} de desconto`;
    return 'Desconto';
  };

  if (loading) return <LoadingBlock label="Carregando add-ons…" />;

  return (
    <div className="space-y-5">
      <h3 className="text-2xl font-black text-[#1D0B3D]">Add-ons da loja</h3>
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {activationOffer && (
        <div className="rounded-3xl bg-gradient-to-br from-[#2A1454] to-[#6d28d9] p-6 text-white" role="alertdialog" aria-label="Ativar add-on">
          <h4 className="text-2xl font-black">Ative “{activationOffer.def.title}” para usar</h4>
          <p className="mt-2 max-w-2xl text-lg text-white/85">
            Este recurso faz parte de um add-on pago da Nextia. Ative agora para liberar na sua loja — o pagamento é feito com segurança e você pode cancelar quando quiser.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => void activateOffer()} disabled={activating} className="inline-flex min-h-13 items-center gap-2 rounded-full bg-white px-6 py-3 text-lg font-black text-[#6d28d9] disabled:opacity-60">
              <Rocket className="h-5 w-5" aria-hidden="true" /> {activating ? 'Ativando…' : 'Ativar este add-on'}
            </button>
            <button type="button" onClick={() => setActivationOffer(null)} className={btnSecondary}>
              Agora não
            </button>
          </div>
        </div>
      )}

      <div className="grid w-full gap-4 lg:grid-cols-2">
        {ADDON_DEFS.map((def) => {
          const state = findAddonState(addons, def);
          const enabled = Boolean(state && (state.enabled || state.active));
          const Icon = def.icon;
          return (
            <article key={def.code} className={`${cardCls} p-5`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-[#7b2ff7]" aria-hidden="true">
                    <Icon className="h-6 w-6" />
                  </span>
                  <div>
                    <h4 className="text-xl font-black text-[#1D0B3D]">{def.title}</h4>
                    <p className="mt-1 text-base leading-6 text-slate-600">{def.description}</p>
                  </div>
                </div>
                <Toggle checked={enabled} disabled={busyCode === def.code} onChange={(next) => void applyAddon(def, next)} label={`${enabled ? 'Desativar' : 'Ativar'} ${def.title}`} />
              </div>
              <p className={`mt-3 text-base font-black ${enabled ? 'text-emerald-700' : 'text-slate-500'}`}>
                {enabled ? 'Ativo na sua loja' : 'Desativado'}
                {state?.commercial ? ` · ${formatMoney(state.commercial.amount_cents)}/mês` : state?.free ? ' · incluído' : ''}
                {def.code === 'cart_recovery' && abandonedCount > 0 ? ` · ${abandonedCount} carrinho(s) abandonado(s)` : ''}
                {def.code === 'whatsapp_bot' && whatsappPendingCount > 0 ? ` · ${whatsappPendingCount} aviso(s) na fila` : ''}
              </p>

              {def.code === 'free_shipping' && enabled && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="min-w-48 flex-1">
                    <Field label="Frete grátis em pedidos acima de (R$)">
                      <input value={freeAboveInput} onChange={(event) => setFreeAboveInput(event.target.value)} inputMode="decimal" placeholder="Ex.: 199,00" className={inputCls} />
                    </Field>
                  </div>
                  <button
                    type="button"
                    disabled={busyCode === def.code}
                    onClick={() => {
                      const cents = parseBRLToCents(freeAboveInput);
                      if (cents === null || cents <= 0) {
                        setError('Informe um valor válido para o frete grátis (ex.: 199,00).');
                        return;
                      }
                      void applyAddon(def, true, { freeAboveCents: cents });
                    }}
                    className={btnPrimary}
                  >
                    <Save className="h-5 w-5" aria-hidden="true" /> Salvar valor
                  </button>
                </div>
              )}

              {def.code === 'cart_recovery' && enabled && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="min-w-48 flex-1">
                    <Field label="Lembrar o cliente após (horas)">
                      <input value={recoveryHours} onChange={(event) => setRecoveryHours(event.target.value)} inputMode="numeric" className={inputCls} />
                    </Field>
                  </div>
                  <button
                    type="button"
                    disabled={busyCode === def.code}
                    onClick={() => {
                      const hours = Number(recoveryHours);
                      if (!Number.isInteger(hours) || hours < 1 || hours > 72) {
                        setError('O tempo de recuperação deve ser de 1 a 72 horas.');
                        return;
                      }
                      void applyAddon(def, true, { delayHours: hours });
                    }}
                    className={btnPrimary}
                  >
                    <Save className="h-5 w-5" aria-hidden="true" /> Salvar
                  </button>
                </div>
              )}

              {def.code === 'cart_recovery' && enabled && (
                <div className="mt-3">
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      void fetchAbandonedCarts()
                        .then(setAbandonedCarts)
                        .catch((err) => setError(lvErrorMessage(err, 'Não foi possível listar os carrinhos.')));
                    }}
                  >
                    Ver carrinhos abandonados{abandonedCount > 0 ? ` (${abandonedCount})` : ''}
                  </button>
                  {abandonedCarts && (
                    abandonedCarts.length === 0 ? (
                      <p className="mt-2 text-base font-semibold text-slate-500">Nenhum carrinho abandonado agora.</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {abandonedCarts.map((cartEntry) => (
                          <li key={cartEntry.id} className="rounded-2xl border border-violet-100 px-4 py-3 text-base font-semibold text-slate-700">
                            <strong className="font-black text-[#2A1454]">{cartEntry.buyerName || cartEntry.buyerEmail || 'Cliente'}</strong>
                            {' · '}{formatMoney(cartEntry.subtotalCents)}
                            {' · '}{(cartEntry.items || []).map((item) => `${item.qty}× ${item.name}`).join(', ')}
                            {cartEntry.status === 'lembrado' ? ' · lembrete enviado' : ''}
                          </li>
                        ))}
                      </ul>
                    )
                  )}
                </div>
              )}

              {def.code === 'whatsapp_bot' && enabled && (
                <div className="mt-3">
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      void fetchWhatsappOutbox()
                        .then(setWhatsappQueue)
                        .catch((err) => setError(lvErrorMessage(err, 'Não foi possível listar os avisos.')));
                    }}
                  >
                    Ver avisos preparados{whatsappPendingCount > 0 ? ` (${whatsappPendingCount})` : ''}
                  </button>
                  {whatsappQueue && (
                    whatsappQueue.length === 0 ? (
                      <p className="mt-2 text-base font-semibold text-slate-500">Nenhum aviso na fila. Quando entrar um pedido pago, o aviso aparece aqui.</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {whatsappQueue.map((message) => (
                          <li key={message.id} className="rounded-2xl border border-violet-100 px-4 py-3 text-base font-semibold text-slate-700">
                            <span className="block">{message.message}</span>
                            <span className="mt-2 flex flex-wrap gap-2">
                              <a href={message.waLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-500 px-4 font-black text-white hover:bg-emerald-600">
                                <MessageCircle className="h-5 w-5" aria-hidden="true" /> Enviar no WhatsApp
                              </a>
                              {message.status === 'pendente' && (
                                <button
                                  type="button"
                                  className={btnSecondary}
                                  onClick={() => {
                                    void markWhatsappSent(message.id)
                                      .then(() => fetchWhatsappOutbox())
                                      .then(setWhatsappQueue)
                                      .catch((err) => setError(lvErrorMessage(err, 'Não foi possível marcar como enviado.')));
                                  }}
                                >
                                  Marcar enviado
                                </button>
                              )}
                              {message.status !== 'pendente' && <span className="font-black text-emerald-700">Enviado</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )
                  )}
                </div>
              )}

              {def.code === 'whatsapp_bot' && enabled && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="min-w-56 flex-1">
                    <Field label="WhatsApp da loja (com DDD)">
                      <input value={whatsappPhone} onChange={(event) => setWhatsappPhone(event.target.value)} inputMode="tel" placeholder="Ex.: (14) 99640-5496" className={inputCls} />
                    </Field>
                  </div>
                  <button
                    type="button"
                    disabled={busyCode === def.code}
                    onClick={() => {
                      if (whatsappPhone.replace(/\D/g, '').length < 10) {
                        setError('Informe um WhatsApp válido com DDD.');
                        return;
                      }
                      void applyAddon(def, true, { phone: whatsappPhone.trim() });
                    }}
                    className={btnPrimary}
                  >
                    <MessageCircle className="h-5 w-5" aria-hidden="true" /> Salvar número
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Cupons */}
      <section className={`${cardCls} p-5 sm:p-6`} aria-label="Cupons de desconto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
            <Ticket className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" /> Meus cupons
          </h4>
          {couponsEnabled && (
            <button type="button" onClick={() => { setCouponForm({ code: '', discountType: 'percent', value: '', minSubtotal: '', maxUses: '', expiresAt: '', active: true }); setCouponErrors([]); }} className={btnPrimary}>
              <Plus className="h-5 w-5" aria-hidden="true" /> Novo cupom
            </button>
          )}
        </div>
        {!couponsEnabled ? (
          <p className="mt-3 text-base font-semibold text-slate-600">
            Ative o add-on <strong className="font-black">Cupons de desconto</strong> acima para criar cupons e compartilhá-los com seus clientes.
          </p>
        ) : (
          <>
            {couponForm && (
              <div className="mt-4 rounded-2xl border-2 border-violet-100 p-4">
                {couponErrors.length > 0 && (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
                    <ul className="list-disc pl-5 text-base font-bold">
                      {couponErrors.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Código do cupom *">
                    <input value={couponForm.code} onChange={(event) => setCouponForm({ ...couponForm, code: event.target.value.toUpperCase() })} placeholder="Ex.: BEMVINDO10" className={inputCls} />
                  </Field>
                  <Field label="Tipo de desconto">
                    <select value={couponForm.discountType} onChange={(event) => setCouponForm({ ...couponForm, discountType: event.target.value })} className={selectCls}>
                      <option value="percent">Percentual (%)</option>
                      <option value="fixed">Valor fixo (R$)</option>
                    </select>
                  </Field>
                  <Field label={couponForm.discountType === 'percent' ? 'Desconto (%) *' : 'Desconto (R$) *'}>
                    <input value={couponForm.value} onChange={(event) => setCouponForm({ ...couponForm, value: event.target.value })} inputMode="decimal" placeholder={couponForm.discountType === 'percent' ? 'Ex.: 10' : 'Ex.: 15,00'} className={inputCls} />
                  </Field>
                  <Field label="Pedido mínimo (R$)">
                    <input value={couponForm.minSubtotal} onChange={(event) => setCouponForm({ ...couponForm, minSubtotal: event.target.value })} inputMode="decimal" placeholder="Ex.: 100,00" className={inputCls} />
                  </Field>
                  <Field label="Limite de usos (vazio = sem limite)">
                    <input value={couponForm.maxUses} onChange={(event) => setCouponForm({ ...couponForm, maxUses: event.target.value })} inputMode="numeric" placeholder="Ex.: 50" className={inputCls} />
                  </Field>
                  <Field label="Validade (vazio = sem validade)">
                    <input type="date" value={couponForm.expiresAt} onChange={(event) => setCouponForm({ ...couponForm, expiresAt: event.target.value })} className={inputCls} />
                  </Field>
                  <div className="flex items-center gap-3">
                    <Toggle checked={couponForm.active} onChange={(next) => setCouponForm({ ...couponForm, active: next })} label="Cupom ativo" />
                    <span className="text-base font-black text-[#2A1454]">{couponForm.active ? 'Cupom ativo' : 'Cupom pausado'}</span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="button" onClick={() => void saveCoupon()} disabled={savingCoupon} className={btnPrimary}>
                    <Save className="h-5 w-5" aria-hidden="true" /> {savingCoupon ? 'Salvando…' : 'Salvar cupom'}
                  </button>
                  <button type="button" onClick={() => setCouponForm(null)} className={btnSecondary}>
                    Voltar
                  </button>
                </div>
              </div>
            )}
            {couponsLoading ? (
              <LoadingBlock label="Carregando cupons…" />
            ) : coupons.length === 0 ? (
              <p className="mt-3 text-base font-semibold text-slate-500">Nenhum cupom criado ainda. Crie o primeiro e compartilhe no WhatsApp e nas redes sociais da loja.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {coupons.map((coupon) => (
                  <li key={coupon.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-violet-100 px-4 py-3">
                    <span className="rounded-xl bg-[#7b2ff7] px-3 py-1.5 text-base font-black tracking-wide text-white">{coupon.code}</span>
                    <span className="text-base font-bold text-[#2A1454]">{couponValueLabel(coupon)}</span>
                    {typeof coupon.minSubtotalCents === 'number' && coupon.minSubtotalCents > 0 && <span className="text-base font-semibold text-slate-500">acima de {formatMoney(coupon.minSubtotalCents)}</span>}
                    {typeof coupon.maxUses === 'number' && <span className="text-base font-semibold text-slate-500">{coupon.usedCount || 0}/{coupon.maxUses} usos</span>}
                    <span className={`rounded-full px-3 py-1 text-sm font-black ${coupon.active === false ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'}`}>{coupon.active === false ? 'Pausado' : 'Ativo'}</span>
                    <span className="ml-auto flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCouponForm({
                            id: coupon.id,
                            code: coupon.code,
                            discountType: typeof (coupon.valuePercent ?? coupon.discountPercent) === 'number' && (coupon.valuePercent ?? coupon.discountPercent ?? 0) > 0 ? 'percent' : 'fixed',
                            value:
                              typeof (coupon.valuePercent ?? coupon.discountPercent) === 'number' && (coupon.valuePercent ?? coupon.discountPercent ?? 0) > 0
                                ? String(coupon.valuePercent ?? coupon.discountPercent).replace('.', ',')
                                : centsToInput(coupon.valueCents ?? coupon.discountCents ?? 0),
                            minSubtotal: coupon.minSubtotalCents ? centsToInput(coupon.minSubtotalCents) : '',
                            maxUses: coupon.maxUses ? String(coupon.maxUses) : '',
                            expiresAt: coupon.expiresAt ? String(coupon.expiresAt).slice(0, 10) : '',
                            active: coupon.active !== false,
                          })
                        }
                        className={btnSecondary}
                      >
                        <Pencil className="h-5 w-5" aria-hidden="true" /> Editar
                      </button>
                      {deleteCouponId === coupon.id ? (
                        <span className="flex items-center gap-2">
                          <button type="button" onClick={() => void deleteCoupon(coupon)} className="min-h-12 rounded-full bg-red-600 px-4 text-base font-black text-white">
                            Excluir?
                          </button>
                          <button type="button" onClick={() => setDeleteCouponId(null)} className="min-h-12 rounded-full px-3 text-base font-black text-slate-600">
                            Voltar
                          </button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setDeleteCouponId(coupon.id)} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-red-200 bg-white px-5 text-base font-black text-red-700 hover:bg-red-50">
                          <Trash2 className="h-5 w-5" aria-hidden="true" /> Excluir
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aba Configurações
// ---------------------------------------------------------------------------

const COLOR_FIELDS: { key: keyof LvPalette; label: string }[] = [
  { key: 'primary', label: 'Cor principal' },
  { key: 'secondary', label: 'Cor secundária' },
  { key: 'accent', label: 'Cor de destaque' },
  { key: 'background', label: 'Fundo da loja' },
  { key: 'surface', label: 'Fundo dos cards' },
  { key: 'text', label: 'Texto' },
];

function SettingsTab({ store, onSaved }: { store: LvStore; onSaved: (store: LvStore) => void }) {
  const [name, setName] = useState(store.name);
  const [description, setDescription] = useState(store.description || '');
  const [logoUrl, setLogoUrl] = useState(store.logoUrl || '');
  const [colors, setColors] = useState<LvPalette>(() => resolvePalette(store));
  const [deliveryFee, setDeliveryFee] = useState(centsToInput(store.deliveryConfig.deliveryFeeCents));
  const [pickupEnabled, setPickupEnabled] = useState(Boolean(store.deliveryConfig.pickupEnabled));
  const [hours, setHours] = useState(store.deliveryConfig.hours || '');
  const [pixKey, setPixKey] = useState(store.pixKey || '');
  const [status, setStatus] = useState(store.status || 'active');
  const [templates, setTemplates] = useState<LvTemplate[]>([]);
  const [templateSlug, setTemplateSlug] = useState(store.templateSlug || '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchTemplates(store.businessType, controller.signal).then((result) => setTemplates(result.templates));
    return () => controller.abort();
  }, [store.businessType]);

  const selectedTemplate = templates.find((template) => template.slug === templateSlug);

  const applyTemplateColors = (template: LvTemplate) => {
    setTemplateSlug(template.slug);
    setColors(template.palette);
  };

  const save = async () => {
    setError('');
    setSuccess('');
    if (name.trim().length < 2) {
      setError('O nome da loja precisa ter pelo menos 2 letras.');
      return;
    }
    const deliveryFeeCents = parseBRLToCents(deliveryFee);
    if (deliveryFeeCents === null) {
      setError('Informe a taxa de entrega em reais (use 0,00 para entrega grátis).');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateMyStore({
        name: name.trim(),
        description: description.trim(),
        logoUrl,
        colors,
        templateSlug: templateSlug || store.templateSlug,
        status,
        pixKey: pixKey.trim(),
        deliveryConfig: { deliveryFeeCents, pickupEnabled, hours: hours.trim() },
      });
      onSaved(updated);
      setSuccess('Configurações salvas! Sua vitrine já está com o visual novo.');
    } catch (err) {
      setError(lvErrorMessage(err, 'Não foi possível salvar as configurações.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
        <Settings className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> Configurações da loja
      </h3>
      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      <section className={`${cardCls} p-5 sm:p-6`} aria-label="Identidade da loja">
        <h4 className="text-xl font-black text-[#1D0B3D]">Identidade</h4>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nome da loja *">
            <input value={name} onChange={(event) => setName(event.target.value)} className={inputCls} />
          </Field>
          <Field label="Situação da loja">
            <select value={status} onChange={(event) => setStatus(event.target.value)} className={selectCls}>
              <option value="active">Aberta (vendendo)</option>
              <option value="paused">Pausada (sem novos pedidos)</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descrição da loja">
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} placeholder="Conte para o cliente o que sua loja vende e o que a torna especial…" className="w-full rounded-2xl border-2 border-violet-100 bg-white px-4 py-3 text-base outline-none focus:border-[#7b2ff7]" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <PhotoField value={logoUrl} onChange={setLogoUrl} label="Logo da loja" />
          </div>
        </div>
      </section>

      <section className={`${cardCls} p-5 sm:p-6`} aria-label="Modelo e cores">
        <h4 className="text-xl font-black text-[#1D0B3D]">Modelo e cores da vitrine</h4>
        <p className="mt-1 text-base font-semibold text-slate-600">Troque o modelo quando quiser: a prévia mostra como sua loja fica. As cores abaixo valem para a vitrine inteira.</p>
        {templates.length > 0 && (
          <div className="mt-4 grid w-full gap-4 lg:grid-cols-3">
            {templates.map((template) => (
              <article key={template.slug} className={`rounded-3xl border-2 p-3 ${templateSlug === template.slug ? 'border-[#7b2ff7] ring-4 ring-[#7b2ff7]/25' : 'border-violet-100'}`}>
                <StoreTemplatePreview template={template} storeName={name.trim() || store.name} compact />
                <button type="button" onClick={() => applyTemplateColors(template)} className={`${templateSlug === template.slug ? btnPrimary : btnSecondary} mt-3 w-full`}>
                  {templateSlug === template.slug ? 'Modelo atual' : `Usar ${template.name}`}
                </button>
              </article>
            ))}
          </div>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {COLOR_FIELDS.map((field) => (
            <div key={field.key}>
              <span className="block text-base font-black text-[#2A1454]">{field.label}</span>
              <span className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(colors[field.key]) ? colors[field.key] : '#7B2FF7'}
                  onChange={(event) => setColors({ ...colors, [field.key]: event.target.value })}
                  className="h-12 w-14 shrink-0 cursor-pointer rounded-xl border-2 border-violet-100 bg-white p-1"
                  aria-label={`${field.label} — seletor de cor`}
                />
                <input
                  value={colors[field.key]}
                  onChange={(event) => setColors({ ...colors, [field.key]: event.target.value })}
                  className={inputCls}
                  aria-label={`${field.label} — código da cor`}
                />
              </span>
            </div>
          ))}
        </div>
        {selectedTemplate && (
          <div className="mt-5 max-w-md">
            <p className="mb-2 text-base font-black text-[#2A1454]">Prévia com suas cores</p>
            <StoreTemplatePreview template={{ ...selectedTemplate, palette: colors }} storeName={name.trim() || store.name} compact />
          </div>
        )}
      </section>

      <section className={`${cardCls} p-5 sm:p-6`} aria-label="Entrega e recebimento">
        <h4 className="text-xl font-black text-[#1D0B3D]">Entrega e recebimento</h4>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Taxa de entrega (R$)" hint="Use 0,00 para entrega grátis sempre.">
            <input value={deliveryFee} onChange={(event) => setDeliveryFee(event.target.value)} inputMode="decimal" className={inputCls} />
          </Field>
          <div className="rounded-2xl bg-violet-50 px-4 py-3">
            <p className="text-base font-black text-[#2A1454]">Frete grátis acima de um valor</p>
            <p className="mt-1 text-base font-semibold text-slate-600">
              Fica na aba <strong>Add-ons</strong> (fonte única: o valor que você define lá é o que a vitrine promete e o carrinho cobra).
            </p>
          </div>
          <Field label="Horário de funcionamento">
            <input value={hours} onChange={(event) => setHours(event.target.value)} placeholder="Ex.: Seg a Sáb, 9h às 18h" className={inputCls} />
          </Field>
          <Field label="Chave Pix para receber saques" hint="CPF, e-mail, telefone ou chave aleatória.">
            <input value={pixKey} onChange={(event) => setPixKey(event.target.value)} placeholder="Sua chave Pix" className={inputCls} />
          </Field>
          <div className="flex items-center gap-3">
            <Toggle checked={pickupEnabled} onChange={setPickupEnabled} label="Permitir retirada na loja" />
            <span className="text-base font-black text-[#2A1454]">Retirada na loja {pickupEnabled ? 'permitida' : 'desativada'}</span>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => void save()} disabled={saving} className={btnPrimary}>
          <Save className="h-5 w-5" aria-hidden="true" /> {saving ? 'Salvando…' : 'Salvar configurações'}
        </button>
        <Link to={`/loja-virtual/${store.slug}`} className={btnSecondary}>
          <Eye className="h-5 w-5" aria-hidden="true" /> Ver minha vitrine
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Painel principal
// ---------------------------------------------------------------------------

const OWNER_TABS = [
  { key: 'produtos', label: 'Produtos' },
  { key: 'pedidos', label: 'Pedidos' },
  { key: 'relatorios', label: 'Relatórios' },
  { key: 'carteira', label: 'Carteira' },
  { key: 'addons', label: 'Add-ons' },
  { key: 'configuracoes', label: 'Configurações' },
];

export default function OwnerPanelPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [store, setStore] = useState<LvStore | null>(null);
  const [entitlement, setEntitlement] = useState<LvEntitlement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('produtos');

  useEffect(() => {
    document.title = 'Minha loja — Painel Nextia';
  }, []);

  const loadStore = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchMyStore();
      setStore(result.store);
      setEntitlement(result.entitlement);
    } catch (err) {
      if (err instanceof LvApiError && err.status === 401) {
        navigate(loginRedirectUrl('/painel/minha-loja'));
        return;
      }
      setError(lvErrorMessage(err, 'Não foi possível carregar sua loja agora.'));
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (user) void loadStore();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadStore]);

  return (
    <main className="w-full px-4 py-6 sm:px-6 lg:px-8">
      {authLoading || loading ? (
        <LoadingBlock label="Carregando o painel da sua loja…" />
      ) : !user ? (
        <EmptyState title="Entre para gerenciar sua loja" text="O painel da loja virtual fica na sua conta Nextia.">
          <Link to={loginRedirectUrl('/painel/minha-loja')} className={btnPrimary}>
            Entrar na minha conta
          </Link>
        </EmptyState>
      ) : error ? (
        <div className="space-y-4">
          <ErrorBanner message={error} />
          <button type="button" onClick={() => void loadStore()} className={btnPrimary}>
            <RefreshCw className="h-5 w-5" aria-hidden="true" /> Tentar de novo
          </button>
        </div>
      ) : !store ? (
        <CreateStoreFlow entitlement={entitlement} onCreated={(created) => setStore(created)} />
      ) : (
        <div className="space-y-5">
          <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#3b0a8f] via-[#6d28d9] to-[#9333ea] p-5 text-white sm:p-6">
            <div className="flex items-center gap-4">
              {store.logoUrl ? (
                <img src={productPhotoSrc(store.logoUrl)} alt="" className="h-16 w-16 rounded-2xl border-2 border-white/30 object-cover" />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15" aria-hidden="true">
                  <Store className="h-8 w-8" />
                </span>
              )}
              <div>
                <h1 className="text-3xl font-black leading-tight">{store.name}</h1>
                <p className="text-base font-semibold text-white/85">
                  nextia.dev.br/loja-virtual/{store.slug}
                  {store.status && !['active', 'ativa', 'ativo'].includes(store.status.toLowerCase()) ? ' · loja pausada' : ' · loja aberta'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to={`/loja-virtual/${store.slug}`} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-5 text-base font-black text-[#6d28d9] transition hover:bg-violet-50">
                <Eye className="h-5 w-5" aria-hidden="true" /> Ver minha vitrine
              </Link>
              <button type="button" onClick={() => setTab('carteira')} className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-white/40 px-5 text-base font-black text-white transition hover:bg-white/10">
                <Wallet className="h-5 w-5" aria-hidden="true" /> Minha carteira
              </button>
            </div>
          </header>

          {entitlement && !entitlement.entitled && (
            <div className="rounded-3xl border-2 border-red-300 bg-red-50 p-5" role="alert">
              <h2 className="text-2xl font-black text-red-950">Loja suspensa — vitrine fora do ar</h2>
              <p className="mt-1 max-w-3xl text-lg font-semibold text-red-900">
                A assinatura da Loja Virtual não está ativa{entitlement.addonStatus ? ` (situação: ${entitlement.addonStatus})` : ''}.
                Seus produtos, pedidos e carteira estão preservados; ao pagar/reativar, a vitrine volta sozinha.
              </p>
              <button
                type="button"
                className={`${btnPrimary} mt-3`}
                onClick={() => {
                  void activateCommercialAddon('addon-loja-virtual')
                    .then((result) => {
                      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
                      else void loadStore();
                    })
                    .catch((err) => setError(lvErrorMessage(err, 'Não foi possível reativar agora.')));
                }}
              >
                <Rocket className="h-5 w-5" aria-hidden="true" /> Reativar Loja Virtual
              </button>
            </div>
          )}

          <Tabs tabs={OWNER_TABS} active={tab} onChange={setTab} ariaLabel="Painel da loja" />

          {tab === 'produtos' && <ProductsTab />}
          {tab === 'pedidos' && <OrdersTab />}
          {tab === 'relatorios' && <ReportsTab />}
          {tab === 'carteira' && <WalletPanel pixKey={store.pixKey} onGoSettings={() => setTab('configuracoes')} />}
          {tab === 'addons' && <AddonsTab />}
          {tab === 'configuracoes' && <SettingsTab store={store} onSaved={setStore} />}

          <p className="flex items-center gap-2 pt-2 text-base font-semibold text-slate-500">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            Dica: compartilhe o link da sua vitrine no WhatsApp e nas redes sociais para receber pedidos.
          </p>
        </div>
      )}
    </main>
  );
}
