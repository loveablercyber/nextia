import { Link } from 'react-router-dom';
import { Eye, LayoutTemplate, Palette, Shapes } from 'lucide-react';
import type { StoreSegment, StoreTemplate } from '../../data/storeCatalog';
import { saveChosenTemplate, useStoreTemplates } from '../../hooks/useStoreProducts';
import CardCarousel from './CardCarousel';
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
  // Modelo + add-ons marcados ficam salvos para o teste de 7 dias da prévia.
  const previewHref = (template: StoreTemplate) => `/loja/modelos/${template.slug}`;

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
        Cada prévia abaixo é o site de verdade renderizado — cores, capa e serviços mudam de modelo para modelo. Use as setas para ver um modelo de cada vez e toque no botão para abrir a prévia viva e testar grátis por 7 dias.
      </p>

      {loading ? (
        <div className="mx-auto mt-5 max-w-[760px]" aria-label="Carregando modelos">
          {Array.from({ length: 1 }).map((_, index) => (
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
        <div className="mt-5">
          <CardCarousel label={title || `Modelos para ${segment.label}`}>
          {templates.map((template) => {
            const selected = selectedTemplateSlug === template.slug;
            return (
              <article
                key={template.slug}
                className={`flex h-full flex-col overflow-hidden rounded-3xl border-2 bg-white shadow-[0_10px_30px_rgba(43,16,85,0.08)] ${selected ? 'border-[#7b2ff7] ring-2 ring-violet-200' : 'border-violet-100'}`}
              >
                {/* Prévia real em miniatura: renderiza o site em escala reduzida */}
                <div className="relative h-72 overflow-hidden bg-slate-100 sm:h-80" aria-hidden="true">
                  <div className="pointer-events-none absolute left-0 top-0 w-[200%] origin-top-left scale-50">
                    <SiteRenderer template={template} segment={segment} compact showExampleBadge={false} />
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h4 className="text-2xl font-black leading-snug text-[#1D0B3D]">{template.name}</h4>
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
                    {/* Botão único (Antonio 22/12): abre a prévia viva do modelo,
                        onde o teste grátis de 7 dias fica a um toque. */}
                    <Link
                      to={previewHref(template)}
                      onClick={() => saveChosenTemplate(template, selectedAddonCodes)}
                      className="inline-flex min-h-13 items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 text-lg font-black text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                    >
                      <Eye className="h-6 w-6" aria-hidden="true" /> Ver prévia e testar grátis 7 dias
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
          </CardCarousel>
        </div>
      )}
    </section>
  );
}
