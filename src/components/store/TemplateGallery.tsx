import { Link, useNavigate } from 'react-router-dom';
import { Eye, LayoutTemplate, Palette, Shapes, Zap } from 'lucide-react';
import type { StoreSegment, StoreTemplate } from '../../data/storeCatalog';
import { beginTemplateDemo, useStoreTemplates } from '../../hooks/useStoreProducts';
import SiteRenderer from './SiteRenderer';

const CARD_LAYOUT_LABELS: Record<StoreTemplate['cardLayout'], string> = {
  grade: 'Serviços em grade',
  lista: 'Serviços em lista',
  destaque: 'Serviço em destaque',
  mosaico: 'Serviços em mosaico',
};

const ICON_SET_LABELS: Record<StoreTemplate['iconSet'], string> = {
  classico: 'Ícones clássicos',
  moderno: 'Ícones modernos',
  minimalista: 'Ícones minimalistas',
  premium: 'Ícones premium',
};

const HERO_LABELS: Record<StoreTemplate['heroStyle'], string> = {
  foto: 'Capa com foto',
  gradiente: 'Capa em gradiente',
  dividido: 'Capa dividida',
  centralizado: 'Capa centralizada',
};

interface TemplateGalleryProps {
  segment: StoreSegment;
  /** Add-ons marcados (detalhe do serviço) — seguem para a demonstração. */
  selectedAddonCodes?: string[];
  /** Modelo em destaque (ex.: escolhido na página) — recebe anel de seleção. */
  selectedTemplateSlug?: string;
  onSelectTemplate?: (template: StoreTemplate) => void;
  title?: string;
}

export default function TemplateGallery({ segment, selectedAddonCodes = [], selectedTemplateSlug, onSelectTemplate, title }: TemplateGalleryProps) {
  const { templates, source, loading } = useStoreTemplates(segment.slug);
  const navigate = useNavigate();

  function handleTest(template: StoreTemplate) {
    onSelectTemplate?.(template);
    navigate(beginTemplateDemo(template, selectedAddonCodes));
  }

  return (
    <section aria-label={title || `Modelos para ${segment.label}`} className="w-full">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
          <LayoutTemplate className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" />
          {title || `Modelos para ${segment.label}`}
        </h3>
        {source === 'fallback' && !loading && <span className="text-sm font-semibold text-slate-500">Modelos do catálogo local</span>}
      </div>
      <p className="mt-1 text-base leading-6 text-slate-600">
        Cada prévia abaixo é o site de verdade renderizado — cores, capa e serviços mudam de modelo para modelo. Toque em “Ver prévia” para abrir em tela cheia.
      </p>

      {loading ? (
        <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4" aria-label="Carregando modelos">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="animate-pulse overflow-hidden rounded-3xl border border-violet-100 bg-white" aria-hidden="true">
              <div className="h-56 bg-violet-100" />
              <div className="space-y-3 p-5">
                <div className="h-5 w-3/4 rounded bg-violet-100" />
                <div className="h-4 w-full rounded bg-violet-50" />
                <div className="h-11 rounded-full bg-violet-100" />
              </div>
            </div>
          ))}
        </div>
      ) : templates.length === 0 ? (
        <p className="mt-5 rounded-3xl border border-violet-100 bg-white p-6 text-center text-lg font-semibold text-slate-600">
          Nenhum modelo disponível para este segmento por enquanto.
        </p>
      ) : (
        <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {templates.map((template) => {
            const selected = selectedTemplateSlug === template.slug;
            return (
              <article
                key={template.slug}
                className={`flex h-full flex-col overflow-hidden rounded-3xl border-2 bg-white shadow-[0_10px_30px_rgba(43,16,85,0.08)] ${selected ? 'border-[#7b2ff7] ring-2 ring-violet-200' : 'border-violet-100'}`}
              >
                {/* Prévia real em miniatura: renderiza o site em escala reduzida */}
                <div className="relative h-56 overflow-hidden bg-slate-100" aria-hidden="true">
                  <div className="pointer-events-none absolute left-0 top-0 w-[200%] origin-top-left scale-50">
                    <SiteRenderer template={template} segment={segment} compact showExampleBadge={false} />
                  </div>
                  <span className="absolute bottom-3 right-3 rounded-full bg-[#2A1454]/85 px-3 py-1 text-xs font-bold text-white">Prévia real</span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h4 className="text-xl font-black leading-snug text-[#1D0B3D]">{template.name}</h4>
                  <p className="mt-1 text-base leading-6 text-slate-600">{template.description}</p>

                  <p className="mt-3 flex items-center gap-2" aria-label="Cores do modelo">
                    <Palette className="h-5 w-5 text-slate-400" aria-hidden="true" />
                    {[template.palette.primary, template.palette.secondary, template.palette.accent, template.palette.surface].map((color) => (
                      <span key={color} className="h-6 w-6 rounded-full border border-slate-200" style={{ backgroundColor: color }} title={color} />
                    ))}
                  </p>
                  <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-slate-500">
                    <Shapes className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {HERO_LABELS[template.heroStyle]} · {CARD_LAYOUT_LABELS[template.cardLayout]} · {ICON_SET_LABELS[template.iconSet]}
                  </p>

                  <div className="mt-auto flex flex-col gap-2 pt-4">
                    {onSelectTemplate && (
                      <button
                        type="button"
                        onClick={() => onSelectTemplate(template)}
                        aria-pressed={selected}
                        className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 px-5 text-base font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                          selected ? 'border-[#7b2ff7] bg-violet-100 text-[#4c1d95]' : 'border-violet-200 text-[#4c1d95] hover:border-violet-400 hover:bg-violet-50'
                        }`}
                      >
                        {selected ? 'Modelo escolhido' : 'Usar este modelo'}
                      </button>
                    )}
                    <Link
                      to={`/loja/modelos/${template.slug}`}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-[#7b2ff7] px-5 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
                    >
                      <Eye className="h-5 w-5" aria-hidden="true" /> Ver prévia
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleTest(template)}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 text-base font-black text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                    >
                      <Zap className="h-5 w-5" aria-hidden="true" /> Testar este modelo
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
