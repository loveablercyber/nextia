import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Eye,
  Globe2,
  ImagePlus,
  Loader2,
  MessageCircle,
  Palette,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { requestJson } from "../../lib/appData";
import SiteRenderer, { type SiteContent as RendererSiteContent } from "../../components/store/SiteRenderer";
import SiteLifecyclePanel from "../../components/store/SiteLifecyclePanel";
import SiteOperationsPanel from "../../components/store/SiteOperationsPanel";
import type {
  StoreTemplate as RendererTemplate,
  StoreTemplateCardLayout,
  StoreTemplateHeroStyle,
  StoreTemplateIconSet,
} from "../../data/storeCatalog";

// ---------------------------------------------------------------------------
// Tipos do contrato /api/store/my-site, /api/store/templates e relatórios
// ---------------------------------------------------------------------------

interface TemplatePalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
}

interface SiteTemplate {
  id?: string;
  slug: string;
  segmentSlug?: string;
  name: string;
  description?: string;
  palette?: Partial<TemplatePalette> | null;
  cardLayout?: string;
  iconSet?: string;
  heroStyle?: string;
  coverPhotoUrl?: string;
  sortOrder?: number;
  active?: boolean;
}

interface SiteService {
  name: string;
  price: string;
  description: string;
}

interface SiteHour {
  day: string;
  open: string;
  close: string;
}

interface SiteContent {
  headline: string;
  about: string;
  services: SiteService[];
  hours: SiteHour[];
  phone: string;
  whatsapp: string;
  address: string;
  photos: string[];
  logoUrl: string;
  primaryColorOverride: string;
}

interface MySite {
  segmentSlug?: string;
  templateSlug?: string;
  template?: SiteTemplate | null;
  businessName?: string;
  content?: Partial<SiteContent> | null;
  status: "demo" | "ativo" | "sem_site" | string;
  demoUrl?: string;
  expiresAt?: string | null;
  subdomainUrl?: string | null;
  publicUrl?: string | null;
  lifecycleStatus?: string;
  demoExpired?: boolean;
}

interface MyReports {
  periodDays?: number;
  totals?: {
    visitas?: number;
    agendamentos?: number;
    pedidos?: number;
    contatos?: number;
    whatsappClicks?: number;
  };
  series?: Array<{ date: string; visitas: number; agendamentos: number; pedidos: number; contatos: number }>;
  recentContacts?: Array<Record<string, unknown>>;
  orders?: { total?: number; paidCents?: number };
}

interface PlanContract {
  id: string;
  plan_name: string;
  monthly_amount_cents: number;
  activation_amount_cents: number;
  status: string;
  activation_checkout_url: string | null;
  subscription_checkout_url: string | null;
  billing_cycle?: string;
  created_at: string;
}

interface CommerceOrder {
  id: string;
  item_name?: string;
  service_name_snapshot?: string;
  amount_cents?: number;
  total_cents?: number;
  status: string;
  checkout_url: string | null;
  created_at: string;
}

interface MyAddon {
  id: string;
  addonCode: string;
  addonName: string;
  billingCycle: string;
  amountCents: number;
  status: string;
}

const DAY_LABELS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numberFormat = new Intl.NumberFormat("pt-BR");

function formatMoney(cents?: number | null) {
  return money.format(Number(cents || 0) / 100);
}

function formatNumber(value?: number | null) {
  return numberFormat.format(Number(value || 0));
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatShortDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function isValidHexColor(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(String(value || "").trim());
}

function safeColor(value: string | undefined, fallback: string) {
  return value && isValidHexColor(value) ? value : fallback;
}

function normalizePalette(palette?: Partial<TemplatePalette> | null): TemplatePalette {
  return {
    primary: safeColor(palette?.primary, "#1677FF"),
    secondary: safeColor(palette?.secondary, "#7C3AED"),
    accent: safeColor(palette?.accent, "#DB2777"),
    background: safeColor(palette?.background, "#FFFFFF"),
    surface: safeColor(palette?.surface, "#F8FAFC"),
    text: safeColor(palette?.text, "#07162B"),
  };
}

function priceLabel(price: string) {
  const trimmed = String(price || "").trim();
  if (!trimmed) return "";
  return /^\d/.test(trimmed) ? `R$ ${trimmed}` : trimmed;
}

function normalizeContent(content?: Partial<SiteContent> | null): SiteContent {
  const services = Array.isArray(content?.services)
    ? content.services.map((service) => ({
        name: String(service?.name || ""),
        price:
          typeof service?.price === "number"
            ? String(service.price).replace(".", ",")
            : String(service?.price || ""),
        description: String(service?.description || ""),
      }))
    : [];
  const loadedHours = Array.isArray(content?.hours) ? content.hours : [];
  const hours: SiteHour[] = DAY_LABELS.map((label, index) => {
    const found =
      loadedHours[index] ||
      loadedHours.find((hour) => String(hour?.day || "").toLowerCase().startsWith(label.slice(0, 3).toLowerCase()));
    return {
      day: String(found?.day || label),
      open: String(found?.open || ""),
      close: String(found?.close || ""),
    };
  });
  return {
    headline: String(content?.headline || ""),
    about: String(content?.about || ""),
    services,
    hours,
    phone: String(content?.phone || ""),
    whatsapp: String(content?.whatsapp || ""),
    address: String(content?.address || ""),
    photos: Array.isArray(content?.photos) ? content.photos.map((photo) => String(photo)).slice(0, MAX_PHOTOS) : [],
    logoUrl: String(content?.logoUrl || ""),
    primaryColorOverride: String(content?.primaryColorOverride || ""),
  };
}

function daysUntil(value?: string | null) {
  if (!value) return null;
  const diff = new Date(value).getTime() - Date.now();
  if (Number.isNaN(diff)) return null;
  return Math.ceil(diff / 86_400_000);
}

function isMonthlyCycle(cycle: string) {
  return ["monthly", "mensal"].includes(String(cycle || "").toLowerCase());
}

// ---------------------------------------------------------------------------
// Prévia do site: SiteRenderer real da vitrine (template + content, compact).
// O fallback local abaixo cobre apenas o caso de nenhum modelo carregado.
// ---------------------------------------------------------------------------

const CARD_LAYOUT_MAP: Record<string, StoreTemplateCardLayout> = {
  grade: "grade",
  grid: "grade",
  lista: "lista",
  list: "lista",
  destaque: "destaque",
  featured: "destaque",
  mosaico: "mosaico",
  mosaic: "mosaico",
};

const ICON_SET_MAP: Record<string, StoreTemplateIconSet> = {
  classico: "classico",
  classic: "classico",
  moderno: "moderno",
  modern: "moderno",
  minimalista: "minimalista",
  minimal: "minimalista",
  premium: "premium",
};

const HERO_STYLE_MAP: Record<string, StoreTemplateHeroStyle> = {
  foto: "foto",
  photo: "foto",
  gradiente: "gradiente",
  gradient: "gradiente",
  dividido: "dividido",
  split: "dividido",
  centralizado: "centralizado",
  centered: "centralizado",
};

function toRendererTemplate(
  template: SiteTemplate,
  content: SiteContent,
  segmentSlug?: string,
): RendererTemplate {
  const palette = normalizePalette(template.palette);
  return {
    slug: template.slug,
    segmentSlug: template.segmentSlug || segmentSlug || "",
    name: template.name,
    description: template.description || "",
    palette: {
      ...palette,
      primary: safeColor(content.primaryColorOverride, palette.primary),
    },
    cardLayout: CARD_LAYOUT_MAP[String(template.cardLayout || "").toLowerCase()] || "grade",
    iconSet: ICON_SET_MAP[String(template.iconSet || "").toLowerCase()] || "moderno",
    heroStyle: HERO_STYLE_MAP[String(template.heroStyle || "").toLowerCase()] || "foto",
    // A primeira foto do cliente vira a capa na prévia (o renderer usa a capa do modelo).
    coverPhotoUrl: content.photos[0] || template.coverPhotoUrl || "",
    sortOrder: template.sortOrder,
  };
}

function toRendererContent(businessName: string, content: SiteContent): Partial<RendererSiteContent> {
  const rendererContent: Partial<RendererSiteContent> = {};
  if (businessName.trim()) rendererContent.businessName = businessName.trim();
  if (content.headline.trim()) rendererContent.headline = content.headline.trim();
  if (content.about.trim()) {
    rendererContent.about = content.about.trim();
    const firstSentence = content.about.trim().split(/(?<=[.!?])\s+/)[0];
    rendererContent.subheadline =
      firstSentence.length > 140 ? `${firstSentence.slice(0, 137)}…` : firstSentence;
  }
  const services = content.services
    .filter((service) => service.name.trim())
    .map((service) => ({
      name: service.name.trim(),
      description: service.description.trim(),
      priceLabel: priceLabel(service.price) || "Sob consulta",
    }));
  if (services.length) rendererContent.services = services;

  // Agrupa dias seguidos com o mesmo horário (ex.: Segunda a sexta · 9h às 18h).
  const groups: Array<{ days: string; time: string }> = [];
  let current: { start: number; end: number; time: string } | null = null;
  const flush = () => {
    if (!current) return;
    const label =
      current.start === current.end
        ? DAY_LABELS[current.start]
        : `${DAY_LABELS[current.start]} a ${DAY_LABELS[current.end].toLowerCase()}`;
    groups.push({ days: label, time: current.time });
    current = null;
  };
  content.hours.forEach((hour, index) => {
    const time = hour.open && hour.close ? `${hour.open} às ${hour.close}` : "";
    if (!time) {
      flush();
      return;
    }
    if (current && current.time === time && current.end === index - 1) {
      current.end = index;
    } else {
      flush();
      current = { start: index, end: index, time };
    }
  });
  flush();
  rendererContent.hours = groups.length ? groups : [{ days: "Todos os dias", time: "Fechado" }];

  const phone = content.whatsapp.trim() || content.phone.trim();
  if (phone) rendererContent.phone = phone;
  if (content.address.trim()) rendererContent.address = content.address.trim();
  return rendererContent;
}

function FallbackSitePreview({
  template,
  businessName,
  content,
}: {
  template: SiteTemplate | null;
  businessName: string;
  content: SiteContent;
}) {
  const palette = normalizePalette(template?.palette);
  const primary = safeColor(content.primaryColorOverride, palette.primary);
  const heroStyle = String(template?.heroStyle || "photo").toLowerCase();
  const cardLayout = String(template?.cardLayout || "grid").toLowerCase();
  const cover = content.photos[0] || template?.coverPhotoUrl || "";
  const centered = heroStyle === "centered" || heroStyle === "centralizado";
  const split = heroStyle === "split" || heroStyle === "dividido";

  const heroBackground =
    heroStyle === "gradient" || heroStyle === "gradiente"
      ? `linear-gradient(135deg, ${primary}, ${palette.accent})`
      : primary;

  return (
    <div
      className="overflow-hidden rounded-2xl border text-left shadow-sm"
      style={{ backgroundColor: palette.background, color: palette.text }}
      aria-label="Prévia do seu site"
    >
      <div
        className={`px-5 py-6 ${centered ? "text-center" : ""} ${split ? "grid gap-4 sm:grid-cols-2" : ""}`}
        style={{ background: heroBackground, color: "#FFFFFF" }}
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-widest opacity-80">{businessName || "Seu negócio"}</p>
          <p className="mt-1 text-2xl font-black leading-tight">
            {content.headline || "O título do seu site aparece aqui"}
          </p>
          {content.whatsapp && (
            <span className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-bold text-white">
              <MessageCircle className="h-4 w-4" /> Chamar no WhatsApp
            </span>
          )}
        </div>
        {split && cover && (
          <img src={cover} alt="" className="h-36 w-full rounded-xl object-cover" loading="lazy" />
        )}
      </div>

      {!split && cover && (heroStyle === "photo" || heroStyle === "foto") && (
        <img src={cover} alt="" className="h-44 w-full object-cover" loading="lazy" />
      )}

      <div className="px-5 py-5">
        {content.about && <p className="text-base leading-7">{content.about}</p>}

        {content.services.length > 0 && (
          <div
            className={`mt-4 grid gap-3 ${
              cardLayout === "list" || cardLayout === "lista" ? "grid-cols-1" : "sm:grid-cols-2"
            }`}
          >
            {content.services.map((service, index) => (
              <div
                key={`${service.name}-${index}`}
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: palette.surface,
                  borderColor: cardLayout === "featured" || cardLayout === "destaque" ? primary : undefined,
                }}
              >
                <span className="block h-2 w-10 rounded-full" style={{ backgroundColor: palette.secondary }} />
                <p className="mt-2 font-black">{service.name || "Serviço"}</p>
                {service.description && <p className="mt-1 text-sm leading-6 opacity-80">{service.description}</p>}
                {service.price && (
                  <p className="mt-2 font-black" style={{ color: primary }}>
                    {priceLabel(service.price)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {content.photos.length > 1 && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {content.photos.slice(1, 4).map((photo, index) => (
              <img key={index} src={photo} alt="" className="h-20 w-full rounded-lg object-cover" loading="lazy" />
            ))}
          </div>
        )}

        <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border p-3" style={{ backgroundColor: palette.surface }}>
            <p className="font-black">Horários</p>
            <ul className="mt-1 space-y-0.5">
              {content.hours.map((hour, index) => (
                <li key={`${hour.day}-${index}`} className="flex justify-between gap-2">
                  <span>{DAY_LABELS[index] || hour.day}</span>
                  <span className="font-bold">
                    {hour.open && hour.close ? `${hour.open}–${hour.close}` : "Fechado"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border p-3" style={{ backgroundColor: palette.surface }}>
            <p className="font-black">Contato</p>
            <ul className="mt-1 space-y-0.5">
              {content.phone && <li>Telefone: {content.phone}</li>}
              {content.whatsapp && <li>WhatsApp: {content.whatsapp}</li>}
              {content.address && <li>{content.address}</li>}
              {!content.phone && !content.whatsapp && !content.address && (
                <li className="opacity-70">Preencha telefone e endereço no editor.</li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export default function MySitePage() {
  const location = useLocation();
  const reportsRef = useRef<HTMLElement | null>(null);

  const [site, setSite] = useState<MySite | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [content, setContent] = useState<SiteContent>(() => normalizeContent(null));
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [photoUrlInput, setPhotoUrlInput] = useState("");
  const [photoError, setPhotoError] = useState("");

  const [templates, setTemplates] = useState<SiteTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState("");
  const [pendingTemplate, setPendingTemplate] = useState<SiteTemplate | null>(null);
  const [switchingTemplate, setSwitchingTemplate] = useState(false);

  const [reportDays, setReportDays] = useState(30);
  const [reports, setReports] = useState<MyReports | null>(null);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState("");

  const [contracts, setContracts] = useState<PlanContract[]>([]);
  const [commerceOrders, setCommerceOrders] = useState<CommerceOrder[]>([]);
  const [myAddons, setMyAddons] = useState<MyAddon[]>([]);
  const [planLoading, setPlanLoading] = useState(false);

  const applySite = useCallback((nextSite: MySite) => {
    setSite(nextSite);
    setBusinessName(nextSite.businessName || "");
    const normalized = normalizeContent(nextSite.content);
    setContent(normalized);
    setSavedSnapshot(JSON.stringify({ businessName: nextSite.businessName || "", content: normalized }));
  }, []);

  const loadSite = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await requestJson<{ site: MySite }>("/api/store/my-site");
      applySite(data.site || { status: "sem_site" });
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar o seu site.");
    } finally {
      setLoading(false);
    }
  }, [applySite]);

  useEffect(() => {
    void loadSite();
  }, [loadSite]);

  const loadTemplates = useCallback(async (segmentSlug?: string) => {
    setTemplatesLoading(true);
    setTemplatesError("");
    try {
      const query = segmentSlug ? `?segment=${encodeURIComponent(segmentSlug)}` : "";
      const data = await requestJson<{ templates: SiteTemplate[] }>(`/api/store/templates${query}`);
      setTemplates([...(data.templates || [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
    } catch (e) {
      setTemplatesError(e instanceof Error ? e.message : "Não foi possível carregar os modelos.");
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (site && site.status !== "sem_site") void loadTemplates(site.segmentSlug);
  }, [site, loadTemplates]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError("");
    try {
      const data = await requestJson<MyReports>(`/api/store/my-reports?days=${reportDays}`);
      setReports(data);
    } catch (e) {
      setReportsError(e instanceof Error ? e.message : "Não foi possível carregar os relatórios.");
    } finally {
      setReportsLoading(false);
    }
  }, [reportDays]);

  useEffect(() => {
    if (site && site.status !== "sem_site") void loadReports();
  }, [site, loadReports]);

  const loadPlan = useCallback(async () => {
    setPlanLoading(true);
    const guard = async <T,>(promise: Promise<T>, fallback: T): Promise<T> => {
      try {
        return await promise;
      } catch {
        return fallback;
      }
    };
    const [contractData, orderData, addonData] = await Promise.all([
      guard(requestJson<{ contracts: PlanContract[] }>("/api/commerce/plan-contracts"), { contracts: [] }),
      guard(requestJson<{ orders: CommerceOrder[] }>("/api/commerce/orders"), { orders: [] }),
      guard(requestJson<{ addons: MyAddon[] }>("/api/store/my-addons"), { addons: [] }),
    ]);
    setContracts(contractData.contracts || []);
    setCommerceOrders(orderData.orders || []);
    setMyAddons(addonData.addons || []);
    setPlanLoading(false);
  }, []);

  useEffect(() => {
    if (site && site.status !== "sem_site") void loadPlan();
  }, [site, loadPlan]);

  useEffect(() => {
    if (location.hash === "#relatorios" && !loading && site && site.status !== "sem_site") {
      const timer = window.setTimeout(() => {
        reportsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [location.hash, loading, site]);

  const currentTemplate: SiteTemplate | null = useMemo(() => {
    if (!site) return null;
    if (site.template) return site.template;
    return templates.find((template) => template.slug === site.templateSlug) || null;
  }, [site, templates]);

  const isDirty = useMemo(
    () => JSON.stringify({ businessName, content }) !== savedSnapshot && savedSnapshot !== "",
    [businessName, content, savedSnapshot],
  );

  const updateContent = (patch: Partial<SiteContent>) => {
    setContent((current) => ({ ...current, ...patch }));
    setSaveSuccess("");
  };

  const updateService = (index: number, patch: Partial<SiteService>) => {
    setContent((current) => ({
      ...current,
      services: current.services.map((service, i) => (i === index ? { ...service, ...patch } : service)),
    }));
    setSaveSuccess("");
  };

  const updateHour = (index: number, patch: Partial<SiteHour>) => {
    setContent((current) => ({
      ...current,
      hours: current.hours.map((hour, i) => (i === index ? { ...hour, ...patch } : hour)),
    }));
    setSaveSuccess("");
  };

  const addPhotoUrl = () => {
    const url = photoUrlInput.trim();
    setPhotoError("");
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && !url.startsWith("/") && !url.startsWith("data:image/")) {
      setPhotoError("Cole um endereço de imagem válido (começando com https://).");
      return;
    }
    if (content.photos.length >= MAX_PHOTOS) {
      setPhotoError(`Você já tem ${MAX_PHOTOS} fotos, o máximo permitido. Remova uma para adicionar outra.`);
      return;
    }
    updateContent({ photos: [...content.photos, url] });
    setPhotoUrlInput("");
  };

  const addPhotoFile = (file: File | null) => {
    setPhotoError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoError("Escolha um arquivo de imagem (JPG, PNG ou WebP).");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError("Esta foto tem mais de 2 MB. Escolha uma versão menor da imagem.");
      return;
    }
    if (content.photos.length >= MAX_PHOTOS) {
      setPhotoError(`Você já tem ${MAX_PHOTOS} fotos, o máximo permitido. Remova uma para adicionar outra.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      if (result) {
        setContent((current) => ({
          ...current,
          photos: [...current.photos, result].slice(0, MAX_PHOTOS),
        }));
        setSaveSuccess("");
      }
    };
    reader.onerror = () => setPhotoError("Não foi possível ler esta foto. Tente outra imagem.");
    reader.readAsDataURL(file);
  };

  const saveSite = async () => {
    setSaving(true);
    setSaveError("");
    setSaveSuccess("");
    const payload = {
      businessName: businessName.trim(),
      content: {
        headline: content.headline.trim(),
        about: content.about.trim(),
        services: content.services
          .map((service) => ({
            name: service.name.trim(),
            price: service.price.trim(),
            description: service.description.trim(),
          }))
          .filter((service) => service.name || service.description || service.price),
        hours: content.hours.map((hour) => ({
          day: hour.day,
          open: hour.open || "",
          close: hour.close || "",
        })),
        phone: content.phone.trim(),
        whatsapp: content.whatsapp.trim(),
        address: content.address.trim(),
        photos: content.photos.slice(0, MAX_PHOTOS),
        logoUrl: content.logoUrl.trim(),
        primaryColorOverride: content.primaryColorOverride.trim(),
      },
    };
    try {
      const data = await requestJson<{ site?: MySite }>("/api/store/my-site", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      if (data.site) {
        applySite(data.site);
      } else {
        setSavedSnapshot(JSON.stringify({ businessName, content }));
      }
      setSaveSuccess("Site salvo! As alterações já valem para quem visitar sua página.");
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Não foi possível salvar. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };

  const switchTemplate = async (template: SiteTemplate) => {
    setSwitchingTemplate(true);
    setTemplatesError("");
    setSaveError("");
    try {
      const data = await requestJson<{ site?: MySite }>("/api/store/my-site", {
        method: "PUT",
        body: JSON.stringify({ templateSlug: template.slug }),
      });
      if (data.site) {
        // Mantém os textos em edição na tela; só o modelo muda.
        setSite((current) =>
          current
            ? {
                ...current,
                templateSlug: data.site?.templateSlug || template.slug,
                template: data.site?.template || template,
              }
            : current,
        );
      } else {
        setSite((current) =>
          current ? { ...current, templateSlug: template.slug, template } : current,
        );
      }
      setPendingTemplate(null);
      setSaveSuccess(`Modelo trocado para "${template.name}". Seus textos e fotos foram mantidos.`);
    } catch (e) {
      setTemplatesError(e instanceof Error ? e.message : "Não foi possível trocar o modelo.");
    } finally {
      setSwitchingTemplate(false);
    }
  };

  const activeContract = useMemo(
    () =>
      contracts.find((contract) => contract.status === "active") ||
      contracts.find((contract) => contract.status !== "cancelled") ||
      null,
    [contracts],
  );

  const planMonthlyCents = useMemo(() => {
    if (!activeContract) return 0;
    return activeContract.billing_cycle === "annual"
      ? Math.round(Number(activeContract.monthly_amount_cents || 0) / 12)
      : Number(activeContract.monthly_amount_cents || 0);
  }, [activeContract]);

  const addonsMonthlyCents = useMemo(
    () =>
      myAddons
        .filter((addon) => String(addon.status).toLowerCase() === "active" && isMonthlyCycle(addon.billingCycle))
        .reduce((sum, addon) => sum + Number(addon.amountCents || 0), 0),
    [myAddons],
  );

  const activeAddons = useMemo(
    () => myAddons.filter((addon) => String(addon.status).toLowerCase() === "active"),
    [myAddons],
  );

  const recentOrders = useMemo(() => commerceOrders.slice(0, 5), [commerceOrders]);

  const seriesMax = useMemo(() => {
    const series = reports?.series || [];
    return Math.max(1, ...series.map((point) => Math.max(Number(point.visitas || 0), Number(point.contatos || 0))));
  }, [reports]);

  const labelEvery = useMemo(() => {
    const length = reports?.series?.length || 0;
    if (length <= 10) return 1;
    if (length <= 31) return 5;
    return 15;
  }, [reports]);

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-base text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando seu site…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-red-700">
        <p className="flex items-start gap-2 text-base font-bold">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {loadError}
        </p>
        <button
          onClick={() => void loadSite()}
          className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 font-bold text-red-700 shadow-sm"
        >
          <RefreshCw className="h-5 w-5" /> Tentar de novo
        </button>
      </div>
    );
  }

  if (!site || site.status === "sem_site") {
    return (
      <div className="space-y-6 text-slate-900">
        <header>
          <h2 className="text-2xl font-black">Meu site</h2>
          <p className="mt-1 text-base text-slate-600">Edite textos, fotos e modelo do seu site por aqui.</p>
        </header>
        <div className="flex flex-col items-center rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <Globe2 className="h-12 w-12 text-slate-300" />
          <p className="mt-3 text-lg font-bold">Você ainda não tem um site.</p>
          <p className="mt-1 max-w-md text-base text-slate-500">
            Crie uma demonstração grátis de 7 dias, veja como fica com a cara do seu negócio e só contrate se gostar.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/loja/testar"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
            >
              <Sparkles className="h-5 w-5" /> Criar site grátis
            </Link>
            <Link
              to="/loja"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 font-bold hover:bg-slate-50"
            >
              <ShoppingBag className="h-5 w-5" /> Conhecer a loja
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const demoDaysLeft = site.status === "demo" ? daysUntil(site.expiresAt) : null;
  const palette = normalizePalette(currentTemplate?.palette);
  const previewPrimary = safeColor(content.primaryColorOverride, palette.primary);

  const reportCards = [
    { label: "Visitas", value: formatNumber(reports?.totals?.visitas), icon: Eye, className: "bg-blue-50 text-blue-700" },
    { label: "Agendamentos", value: formatNumber(reports?.totals?.agendamentos), icon: CalendarCheck, className: "bg-violet-50 text-violet-700" },
    { label: "Pedidos", value: formatNumber(reports?.totals?.pedidos), icon: ShoppingBag, className: "bg-amber-50 text-amber-700" },
    { label: "Contatos", value: formatNumber(reports?.totals?.contatos), icon: MessageCircle, className: "bg-emerald-50 text-emerald-700" },
    { label: "Cliques no WhatsApp", value: formatNumber(reports?.totals?.whatsappClicks), icon: MessageCircle, className: "bg-green-50 text-green-700" },
  ];

  return (
    <div className="space-y-6 text-slate-900">
      <header>
        <h2 className="text-2xl font-black">Meu site</h2>
        <p className="mt-1 text-base text-slate-600">
          Edite os textos e fotos, troque o modelo e acompanhe os resultados. A prévia mostra tudo na hora.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {site.status === "demo" ? (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-800">
              Demonstração
              {demoDaysLeft !== null
                ? demoDaysLeft <= 0
                  ? " — expira hoje"
                  : ` — expira em ${demoDaysLeft} ${demoDaysLeft === 1 ? "dia" : "dias"} (${formatDate(site.expiresAt)})`
                : ""}
            </span>
          ) : (
            <span className="rounded-full bg-green-100 px-3 py-1 text-sm font-bold text-green-800">Site ativo</span>
          )}
          {currentTemplate && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-700">
              Modelo: {currentTemplate.name}
            </span>
          )}
          {isDirty && (
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-800">
              Alterações não salvas
            </span>
          )}
          {site.demoUrl && (
            <a
              href={site.demoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm font-bold text-[#1677FF]"
            >
              Abrir meu site <ArrowRight className="h-4 w-4" />
            </a>
          )}
        </div>
        {site.status === "demo" && (
          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-base font-bold text-amber-900">
            Você está no período de demonstração. Contrate para manter o site no ar depois do prazo.{" "}
            <Link to="/painel/meus-servicos" className="text-[#1677FF] underline">
              Contratar meu site
            </Link>
          </p>
        )}
      </header>

      {saveError && (
        <p className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 font-bold text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> {saveError}
        </p>
      )}
      {saveSuccess && (
        <p className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> {saveSuccess}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Editor */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6" aria-label="Editor do site">
          <h3 className="text-lg font-black">Editar conteúdo</h3>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="text-base font-bold text-slate-700">Nome do negócio</span>
              <input
                value={businessName}
                onChange={(e) => {
                  setBusinessName(e.target.value);
                  setSaveSuccess("");
                }}
                placeholder="Ex.: Salão da Ana"
                className="mt-1 min-h-12 w-full rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
              />
            </label>
            <label className="block">
              <span className="text-base font-bold text-slate-700">Título principal</span>
              <input
                value={content.headline}
                onChange={(e) => updateContent({ headline: e.target.value })}
                placeholder="Ex.: Beleza com hora marcada, sem espera"
                className="mt-1 min-h-12 w-full rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
              />
            </label>
            <label className="block">
              <span className="text-base font-bold text-slate-700">Sobre o negócio</span>
              <textarea
                value={content.about}
                onChange={(e) => updateContent({ about: e.target.value })}
                rows={4}
                placeholder="Conte em poucas linhas o que você faz e por que os clientes escolhem você…"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-base outline-none focus:border-[#1677FF]"
              />
            </label>

            <div>
              <p className="text-base font-bold text-slate-700">Serviços</p>
              <div className="mt-2 space-y-3">
                {content.services.map((service, index) => (
                  <div key={index} className="rounded-2xl border bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-[1fr_130px_auto]">
                      <input
                        value={service.name}
                        onChange={(e) => updateService(index, { name: e.target.value })}
                        placeholder="Nome do serviço"
                        aria-label={`Nome do serviço ${index + 1}`}
                        className="min-h-11 rounded-xl border bg-white px-3 text-base outline-none focus:border-[#1677FF]"
                      />
                      <input
                        value={service.price}
                        onChange={(e) => updateService(index, { price: e.target.value })}
                        placeholder="Preço (ex.: 50,00)"
                        aria-label={`Preço do serviço ${index + 1}`}
                        className="min-h-11 rounded-xl border bg-white px-3 text-base outline-none focus:border-[#1677FF]"
                      />
                      <button
                        onClick={() =>
                          updateContent({ services: content.services.filter((_, i) => i !== index) })
                        }
                        className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-red-50 px-3 font-bold text-red-700 hover:bg-red-100"
                        aria-label={`Remover serviço ${index + 1}`}
                      >
                        <Trash2 className="h-4 w-4" /> Remover
                      </button>
                    </div>
                    <input
                      value={service.description}
                      onChange={(e) => updateService(index, { description: e.target.value })}
                      placeholder="Descrição curta (opcional)"
                      aria-label={`Descrição do serviço ${index + 1}`}
                      className="mt-2 min-h-11 w-full rounded-xl border bg-white px-3 text-base outline-none focus:border-[#1677FF]"
                    />
                  </div>
                ))}
                {!content.services.length && (
                  <p className="rounded-xl border border-dashed p-3 text-base text-slate-500">
                    Nenhum serviço ainda. Adicione os serviços que você oferece.
                  </p>
                )}
                <button
                  onClick={() =>
                    updateContent({
                      services: [...content.services, { name: "", price: "", description: "" }],
                    })
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-bold hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" /> Adicionar serviço
                </button>
              </div>
            </div>

            <div>
              <p className="text-base font-bold text-slate-700">Horários de funcionamento</p>
              <div className="mt-2 space-y-2">
                {content.hours.map((hour, index) => {
                  const isOpen = Boolean(hour.open && hour.close);
                  return (
                    <div key={`${hour.day}-${index}`} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2">
                      <span className="w-20 font-bold">{DAY_LABELS[index] || hour.day}</span>
                      <label className="flex items-center gap-2 font-bold">
                        <input
                          type="checkbox"
                          checked={isOpen}
                          onChange={(e) =>
                            updateHour(index, e.target.checked ? { open: "09:00", close: "18:00" } : { open: "", close: "" })
                          }
                          className="h-5 w-5"
                        />
                        Aberto
                      </label>
                      {isOpen ? (
                        <>
                          <input
                            type="time"
                            value={hour.open}
                            onChange={(e) => updateHour(index, { open: e.target.value })}
                            aria-label={`Abertura de ${DAY_LABELS[index] || hour.day}`}
                            className="min-h-11 rounded-xl border px-2 text-base outline-none focus:border-[#1677FF]"
                          />
                          <span className="text-slate-500">até</span>
                          <input
                            type="time"
                            value={hour.close}
                            onChange={(e) => updateHour(index, { close: e.target.value })}
                            aria-label={`Fechamento de ${DAY_LABELS[index] || hour.day}`}
                            className="min-h-11 rounded-xl border px-2 text-base outline-none focus:border-[#1677FF]"
                          />
                        </>
                      ) : (
                        <span className="font-bold text-slate-400">Fechado</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-base font-bold text-slate-700">Telefone</span>
                <input
                  value={content.phone}
                  onChange={(e) => updateContent({ phone: e.target.value })}
                  placeholder="(14) 3000-0000"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
                />
              </label>
              <label className="block">
                <span className="text-base font-bold text-slate-700">WhatsApp</span>
                <input
                  value={content.whatsapp}
                  onChange={(e) => updateContent({ whatsapp: e.target.value })}
                  placeholder="(14) 90000-0000"
                  className="mt-1 min-h-12 w-full rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-base font-bold text-slate-700">Endereço</span>
              <input
                value={content.address}
                onChange={(e) => updateContent({ address: e.target.value })}
                placeholder="Rua, número, bairro, cidade"
                className="mt-1 min-h-12 w-full rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
              />
            </label>

            <div>
              <p className="text-base font-bold text-slate-700">
                Fotos ({content.photos.length} de {MAX_PHOTOS})
              </p>
              {photoError && <p className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 font-bold text-red-700">{photoError}</p>}
              {content.photos.length > 0 && (
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {content.photos.map((photo, index) => (
                    <div key={index} className="relative">
                      <img src={photo} alt={`Foto ${index + 1} do seu site`} className="h-24 w-full rounded-xl border object-cover" />
                      <button
                        onClick={() => updateContent({ photos: content.photos.filter((_, i) => i !== index) })}
                        className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white"
                        aria-label={`Remover foto ${index + 1}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                      {index === 0 && (
                        <span className="absolute bottom-1 left-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-bold text-white">
                          capa
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  value={photoUrlInput}
                  onChange={(e) => setPhotoUrlInput(e.target.value)}
                  placeholder="Cole o endereço (URL) de uma foto…"
                  className="min-h-12 flex-1 rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
                />
                <button onClick={addPhotoUrl} className="min-h-12 rounded-xl border px-4 font-bold hover:bg-slate-50">
                  Adicionar foto
                </button>
                <label className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white hover:bg-blue-600">
                  <ImagePlus className="h-5 w-5" /> Enviar foto
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      addPhotoFile(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              <p className="mt-1 text-sm text-slate-500">Até {MAX_PHOTOS} fotos, cada uma com no máximo 2 MB. A primeira foto é a capa.</p>
            </div>

            <div>
              <p className="flex items-center gap-2 text-base font-bold text-slate-700">
                <Palette className="h-5 w-5 text-[#1677FF]" /> Logo do negócio
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {content.logoUrl && (
                  <img src={content.logoUrl} alt="Logo do negócio" className="h-14 w-14 rounded-xl border object-contain bg-white p-1" />
                )}
                <input
                  value={content.logoUrl}
                  onChange={(e) => updateContent({ logoUrl: e.target.value })}
                  placeholder="Endereço da imagem da sua logo (https://...)"
                  className="min-h-12 min-w-64 flex-1 rounded-xl border px-3 text-base outline-none focus:border-[#1677FF]"
                />
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Com a logo cadastrada aqui, você pode usar a opção "Usar a logo do meu site Nextia" ao pedir cartões, panfletos e outros produtos na loja.
              </p>
            </div>

            <div>
              <p className="flex items-center gap-2 text-base font-bold text-slate-700">
                <Palette className="h-5 w-5 text-[#1677FF]" /> Cor principal
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={previewPrimary.toLowerCase()}
                  onChange={(e) => updateContent({ primaryColorOverride: e.target.value.toUpperCase() })}
                  className="h-12 w-16 cursor-pointer rounded-xl border"
                  aria-label="Escolher cor principal"
                />
                <input
                  value={content.primaryColorOverride}
                  onChange={(e) => updateContent({ primaryColorOverride: e.target.value })}
                  placeholder={palette.primary}
                  className="min-h-12 w-36 rounded-xl border px-3 font-mono text-base outline-none focus:border-[#1677FF]"
                />
                {content.primaryColorOverride && (
                  <button
                    onClick={() => updateContent({ primaryColorOverride: "" })}
                    className="min-h-12 rounded-xl border px-4 font-bold hover:bg-slate-50"
                  >
                    Usar a cor do modelo
                  </button>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-500">
                A cor principal muda botões e destaques dentro do modelo escolhido.
              </p>
            </div>

            <button
              onClick={() => void saveSite()}
              disabled={saving}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-6 text-base font-bold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
              {saving ? "Salvando…" : "Salvar meu site"}
            </button>
          </div>
        </section>

        {/* Prévia */}
        <section className="lg:sticky lg:top-4" aria-label="Prévia do site">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-black">Prévia ao vivo</h3>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-600">
                Atualiza enquanto você edita
              </span>
            </div>
            <div className="mt-4">
              {currentTemplate ? (
                <SiteRenderer
                  template={toRendererTemplate(currentTemplate, content, site.segmentSlug)}
                  segment={null}
                  content={toRendererContent(businessName, content)}
                  compact
                  showExampleBadge={false}
                />
              ) : (
                <FallbackSitePreview template={currentTemplate} businessName={businessName} content={content} />
              )}
            </div>
            {content.photos.length > 1 && (
              <p className="mt-3 text-sm text-slate-500">
                A prévia mostra a primeira foto como capa. As demais fotos aparecem na galeria do site publicado.
              </p>
            )}
          </div>

          {/* Trocar de modelo */}
          <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-lg font-black">Trocar de modelo</h3>
            <p className="mt-1 text-base text-slate-600">
              Modelos do seu segmento. Ao trocar, seus textos e fotos são mantidos — muda só o visual.
            </p>
            {templatesError && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 font-bold text-red-700">{templatesError}</p>
            )}
            {pendingTemplate && (
              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <p className="text-base font-bold text-amber-900">
                  Trocar para o modelo "{pendingTemplate.name}"? Seus textos, fotos e horários continuam os mesmos.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => void switchTemplate(pendingTemplate)}
                    disabled={switchingTemplate}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white disabled:opacity-60"
                  >
                    {switchingTemplate && <Loader2 className="h-4 w-4 animate-spin" />}
                    Sim, trocar de modelo
                  </button>
                  <button
                    onClick={() => setPendingTemplate(null)}
                    className="min-h-11 rounded-xl border bg-white px-4 font-bold"
                  >
                    Voltar
                  </button>
                </div>
              </div>
            )}
            {templatesLoading ? (
              <div className="mt-4 flex min-h-24 items-center justify-center gap-3 text-base text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando modelos…
              </div>
            ) : !templates.length ? (
              <p className="mt-4 rounded-xl border border-dashed p-4 text-base text-slate-600">
                Nenhum modelo disponível para o seu segmento no momento.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {templates.map((template) => {
                  const templatePalette = normalizePalette(template.palette);
                  const isCurrent = template.slug === site.templateSlug;
                  return (
                    <article
                      key={template.slug}
                      className={`overflow-hidden rounded-2xl border ${isCurrent ? "border-[#1677FF] ring-2 ring-blue-100" : ""}`}
                    >
                      <div
                        className="flex h-20 items-end p-3"
                        style={{
                          background: template.coverPhotoUrl
                            ? undefined
                            : `linear-gradient(135deg, ${templatePalette.primary}, ${templatePalette.accent})`,
                        }}
                      >
                        {template.coverPhotoUrl && (
                          <img src={template.coverPhotoUrl} alt="" className="-m-3 h-20 w-[calc(100%+24px)] object-cover" loading="lazy" />
                        )}
                      </div>
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-black">{template.name}</p>
                          {isCurrent && (
                            <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-sm font-bold text-green-800">
                              atual
                            </span>
                          )}
                        </div>
                        {template.description && (
                          <p className="mt-1 text-base text-slate-600">{template.description}</p>
                        )}
                        <span className="mt-2 flex items-center gap-1" aria-label="Paleta do modelo">
                          {(["primary", "secondary", "accent", "background", "surface", "text"] as const).map((key) => (
                            <span
                              key={key}
                              className="h-5 w-5 rounded-md border border-slate-200"
                              style={{ backgroundColor: templatePalette[key] }}
                            />
                          ))}
                        </span>
                        {!isCurrent && (
                          <button
                            onClick={() => setPendingTemplate(template)}
                            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1677FF] px-4 font-bold text-white hover:bg-blue-600"
                          >
                            Usar este modelo
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Relatórios */}
      <section
        ref={reportsRef}
        id="relatorios"
        className="scroll-mt-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"
        aria-label="Relatórios do meu site"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-black">
              <BarChart3 className="h-5 w-5 text-[#1677FF]" /> Resultados do meu site
            </h3>
            <p className="mt-1 text-base text-slate-600">Visitas, agendamentos, pedidos e contatos do período.</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Período dos relatórios">
            {[7, 30, 90].map((option) => (
              <button
                key={option}
                onClick={() => setReportDays(option)}
                className={`min-h-11 rounded-xl px-4 font-bold ${
                  reportDays === option ? "bg-[#1677FF] text-white" : "border hover:bg-slate-50"
                }`}
                aria-pressed={reportDays === option}
              >
                {option} dias
              </button>
            ))}
          </div>
        </div>

        {reportsError && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-700">
            <p className="font-bold">{reportsError}</p>
            <button
              onClick={() => void loadReports()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-bold text-red-700 shadow-sm"
            >
              <RefreshCw className="h-4 w-4" /> Tentar de novo
            </button>
          </div>
        )}

        {reportsLoading ? (
          <div className="mt-4 flex min-h-32 items-center justify-center gap-3 text-base text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando relatórios…
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {reportCards.map((card) => (
                <div key={card.label} className="rounded-2xl border bg-slate-50 p-4">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.className}`}>
                    <card.icon className="h-5 w-5" />
                  </span>
                  <p className="mt-2 text-sm font-bold text-slate-500">{card.label}</p>
                  <p className="mt-1 text-2xl font-black">{card.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <p className="font-black">Visitas × contatos por dia</p>
              <div className="mt-2 flex flex-wrap gap-4 text-sm font-bold">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-[#1677FF]" /> Visitas
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-emerald-500" /> Contatos
                </span>
              </div>
              {!reports?.series?.length ? (
                <p className="mt-3 rounded-xl border border-dashed p-4 text-base text-slate-600">
                  Ainda não há visitas registradas neste período. Compartilhe o link do seu site para começar a receber visitas.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <div className="flex min-w-[560px] items-end gap-1.5" role="img" aria-label="Gráfico de visitas e contatos por dia">
                    {reports.series.map((point, index) => (
                      <div key={`${point.date}-${index}`} className="flex flex-1 flex-col items-center gap-1">
                        <div className="flex h-36 w-full items-end justify-center gap-0.5">
                          <span
                            className="w-2.5 rounded-t bg-[#1677FF]"
                            style={{ height: `${Math.max(2, (Number(point.visitas || 0) / seriesMax) * 100)}%` }}
                            title={`${formatShortDate(point.date)}: ${formatNumber(point.visitas)} visitas`}
                          />
                          <span
                            className="w-2.5 rounded-t bg-emerald-500"
                            style={{ height: `${Math.max(2, (Number(point.contatos || 0) / seriesMax) * 100)}%` }}
                            title={`${formatShortDate(point.date)}: ${formatNumber(point.contatos)} contatos`}
                          />
                        </div>
                        <span className="text-[11px] font-bold text-slate-500">
                          {index % labelEvery === 0 ? formatShortDate(point.date) : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border bg-slate-50 p-4">
                <p className="font-black">Últimos contatos recebidos</p>
                {!reports?.recentContacts?.length ? (
                  <p className="mt-2 text-base text-slate-600">
                    Nenhum contato ainda neste período. Quando alguém chamar pelo site, aparece aqui.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {reports.recentContacts.slice(0, 5).map((contact, index) => {
                      const name = String(contact.name || contact.nome || contact.customerName || "Contato do site");
                      const message = String(contact.message || contact.mensagem || contact.text || contact.note || "");
                      const phone = String(contact.phone || contact.whatsapp || contact.telefone || "");
                      const when = String(contact.createdAt || contact.at || contact.date || "");
                      return (
                        <li key={index} className="rounded-xl bg-white p-3">
                          <p className="font-bold">
                            {name}
                            {when && <span className="ml-2 text-sm font-bold text-slate-500">{formatDate(when)}</span>}
                          </p>
                          {message && <p className="mt-1 text-base text-slate-600">{message}</p>}
                          {phone && <p className="mt-1 text-base font-bold text-slate-800">{phone}</p>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div className="rounded-2xl border bg-slate-50 p-4">
                <p className="font-black">Pedidos pagos no período</p>
                <p className="mt-2 text-3xl font-black">
                  {formatNumber(reports?.orders?.total)}{" "}
                  <span className="text-base font-bold text-slate-500">
                    {Number(reports?.orders?.total || 0) === 1 ? "pedido" : "pedidos"}
                  </span>
                </p>
                <p className="mt-1 text-base text-slate-600">
                  Total recebido: <strong>{formatMoney(reports?.orders?.paidCents)}</strong> nos últimos {reportDays} dias.
                </p>
                <Link
                  to="/painel/meus-servicos"
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 font-bold hover:bg-slate-50"
                >
                  <ShoppingBag className="h-4 w-4" /> Ver meus pedidos da loja
                </Link>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Plano e faturas */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6" aria-label="Plano e faturas">
        <h3 className="flex items-center gap-2 text-lg font-black">
          <Wallet className="h-5 w-5 text-[#1677FF]" /> Plano e faturas
        </h3>
        {planLoading ? (
          <div className="mt-4 flex min-h-24 items-center justify-center gap-3 text-base text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#1677FF]" /> Carregando seu plano…
          </div>
        ) : !activeContract && !recentOrders.length ? (
          <div className="mt-4 rounded-2xl border border-dashed p-4">
            <p className="text-base font-bold">Você ainda não tem um plano contratado.</p>
            <p className="mt-1 text-base text-slate-600">
              {site.status === "demo"
                ? "Contrate para manter o site no ar depois da demonstração."
                : "Contrate um plano para manter seu site no ar."}
            </p>
            <Link
              to="/painel/meus-servicos"
              className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
            >
              <CreditCard className="h-5 w-5" /> Contratar meu site
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border bg-slate-50 p-4">
              {activeContract ? (
                <>
                  <p className="text-base font-bold text-slate-500">Plano atual</p>
                  <p className="mt-1 text-2xl font-black">Plano {activeContract.plan_name}</p>
                  <dl className="mt-3 space-y-1.5 text-base">
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">Plano</dt>
                      <dd className="font-bold">{formatMoney(planMonthlyCents)}/mês</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">
                        Add-ons ativos{activeAddons.length ? ` (${activeAddons.length})` : ""}
                      </dt>
                      <dd className="font-bold">{formatMoney(addonsMonthlyCents)}/mês</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-slate-200 pt-2">
                      <dt className="font-black">Total mensal</dt>
                      <dd className="font-black">{formatMoney(planMonthlyCents + addonsMonthlyCents)}/mês</dd>
                    </div>
                  </dl>
                  {activeContract.billing_cycle === "annual" && (
                    <p className="mt-2 text-sm text-slate-500">
                      Plano anual de {formatMoney(activeContract.monthly_amount_cents)} (equivalente mensal acima).
                    </p>
                  )}
                  {activeContract.status !== "active" && (
                    <p className="mt-3 rounded-lg bg-amber-50 p-3 text-base font-bold text-amber-800">
                      {activeContract.status === "activation_pending"
                        ? "Falta pagar a taxa de ativação para o site entrar no ar."
                        : activeContract.status === "subscription_pending"
                          ? "Falta autorizar a mensalidade para manter o site ativo."
                          : `Status do plano: ${activeContract.status}`}
                    </p>
                  )}
                  {(activeContract.activation_checkout_url || activeContract.subscription_checkout_url) &&
                    activeContract.status !== "active" && (
                      <a
                        href={
                          activeContract.status === "activation_pending"
                            ? activeContract.activation_checkout_url || "#"
                            : activeContract.subscription_checkout_url || "#"
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#1677FF] px-5 font-bold text-white hover:bg-blue-600"
                      >
                        <CreditCard className="h-5 w-5" />
                        {activeContract.status === "activation_pending" ? "Pagar ativação" : "Autorizar mensalidade"}
                      </a>
                    )}
                </>
              ) : (
                <p className="text-base text-slate-600">Nenhum plano ativo encontrado.</p>
              )}
              <Link
                to="/painel/meus-servicos"
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 font-bold hover:bg-slate-50"
              >
                <Sparkles className="h-4 w-4" /> Gerenciar add-ons em Meus Serviços
              </Link>
            </div>

            <div className="rounded-2xl border bg-slate-50 p-4">
              <p className="flex items-center gap-2 font-black">
                <Receipt className="h-4 w-4 text-[#1677FF]" /> Pedidos e faturas recentes
              </p>
              {!recentOrders.length ? (
                <p className="mt-2 text-base text-slate-600">Nenhuma fatura ainda.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {recentOrders.map((order) => {
                    const pending = ["payment_pending", "pending"].includes(order.status);
                    const paid = ["paid", "active"].includes(order.status);
                    return (
                      <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
                        <div className="min-w-0">
                          <p className="font-bold">{order.service_name_snapshot || order.item_name || "Pedido"}</p>
                          <p className="text-sm text-slate-500">
                            {formatDate(order.created_at)} · {formatMoney(order.total_cents ?? order.amount_cents)}
                          </p>
                        </div>
                        {pending && order.checkout_url ? (
                          <a
                            href={order.checkout_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1677FF] px-3 text-sm font-bold text-white hover:bg-blue-600"
                          >
                            <CreditCard className="h-4 w-4" /> Pagar agora
                          </a>
                        ) : (
                          <span
                            className={`rounded-full px-3 py-1 text-sm font-bold ${
                              paid ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {paid ? "Pago" : order.status}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link
                to="/painel/pedidos"
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 font-bold hover:bg-slate-50"
              >
                Ver todas as faturas <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        )}
      </section>

      <SiteOperationsPanel subdomainUrl={site?.subdomainUrl || null} />
      <SiteLifecyclePanel onRestored={() => { void loadSite(); }} />
    </div>
  );
}
