import { useMemo, useState } from 'react';
import { Check, Eye, Palette, PenTool, Sparkles } from 'lucide-react';
import {
  LOGO_BRIEFING_QUESTIONS,
  LOGO_EXAMPLES,
  LOGO_FLOW_STEPS,
  LOGO_INCLUDED,
  LOGO_PALETTES,
  LOGO_PREVIEW_NOTE,
  LOGO_STYLES,
  ONE_OFF_BRIEFING_KEY,
  buildLogoConcepts,
  logoBriefingSummary,
  logoMonogram,
  type LogoBriefing,
  type LogoConcept,
  type LogoConceptLayout,
  type LogoPaletteKey,
  type LogoStyleKey,
} from '../../data/storeCatalog';

/** Desenha um conceito de logo em SVG (prévia ilustrativa, sem custo). */
export function LogoConceptArt({
  businessName,
  layout,
  paletteKey,
  watermark,
}: {
  businessName: string;
  layout: LogoConceptLayout;
  paletteKey: LogoPaletteKey;
  watermark?: boolean;
}) {
  const palette = LOGO_PALETTES.find((entry) => entry.key === paletteKey) || LOGO_PALETTES[0];
  const monogram = logoMonogram(businessName);
  const name = businessName.trim() || 'Seu Negócio';
  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={`Prévia de logo para ${name}`} className="h-auto w-full">
      <rect width="320" height="200" fill={palette.background} />
      {layout === 'monograma' && (
        <g>
          <circle cx="160" cy="78" r="42" fill={palette.primary} />
          <text x="160" y="92" textAnchor="middle" fontSize="34" fontWeight="900" fill="#FFFFFF" fontFamily="Arial, sans-serif">
            {monogram}
          </text>
          <text x="160" y="152" textAnchor="middle" fontSize="22" fontWeight="800" fill={palette.secondary} fontFamily="Arial, sans-serif">
            {name}
          </text>
        </g>
      )}
      {layout === 'nome' && (
        <g>
          <rect x="56" y="58" width="208" height="6" rx="3" fill={palette.secondary} />
          <text x="160" y="112" textAnchor="middle" fontSize="30" fontWeight="900" fill={palette.primary} fontFamily="Arial, sans-serif">
            {name}
          </text>
          <rect x="56" y="128" width="208" height="6" rx="3" fill={palette.secondary} />
          <text x="160" y="156" textAnchor="middle" fontSize="13" fontWeight="700" fill={palette.secondary} fontFamily="Arial, sans-serif">
            {monogram} · MARCA DO SEU NEGÓCIO
          </text>
        </g>
      )}
      {layout === 'emblema' && (
        <g>
          <circle cx="160" cy="100" r="62" fill="none" stroke={palette.primary} strokeWidth="5" />
          <circle cx="160" cy="100" r="50" fill="none" stroke={palette.secondary} strokeWidth="2" />
          <text x="160" y="96" textAnchor="middle" fontSize="30" fontWeight="900" fill={palette.primary} fontFamily="Arial, sans-serif">
            {monogram}
          </text>
          <text x="160" y="122" textAnchor="middle" fontSize="15" fontWeight="800" fill={palette.secondary} fontFamily="Arial, sans-serif">
            {name}
          </text>
        </g>
      )}
      {watermark && (
        <g opacity="0.35">
          <text
            x="160"
            y="108"
            textAnchor="middle"
            fontSize="26"
            fontWeight="900"
            fill="#7b2ff7"
            fontFamily="Arial, sans-serif"
            transform="rotate(-18 160 100)"
          >
            Nextia · prévia
          </text>
        </g>
      )}
    </svg>
  );
}

export default function LogoBriefingFlow({ orderHref }: { orderHref: string }) {
  const [briefing, setBriefing] = useState<LogoBriefing>({ businessName: '', style: 'moderno', palette: 'roxo-rosa' });
  const [showConcepts, setShowConcepts] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const [chosenConcept, setChosenConcept] = useState<LogoConcept | null>(null);

  const concepts = useMemo(() => buildLogoConcepts(briefing), [briefing]);
  const nameReady = briefing.businessName.trim().length >= 2;

  function updateBriefing(patch: Partial<LogoBriefing>) {
    setBriefing((current) => ({ ...current, ...patch }));
    setChosenConcept(null);
  }

  function orderLogo() {
    try {
      window.sessionStorage.setItem(ONE_OFF_BRIEFING_KEY, logoBriefingSummary(briefing, chosenConcept?.title));
    } catch {
      // sem sessionStorage: o pedido segue sem o resumo (a equipe pede de novo)
    }
    window.location.href = orderHref;
  }

  return (
    <section id="fluxo-logo" className="mt-8 scroll-mt-6" aria-label="Criar minha logo">
      <h2 className="flex items-center gap-2 text-2xl font-black text-[#1D0B3D]">
        <PenTool className="h-7 w-7 text-[#7b2ff7]" aria-hidden="true" /> Criar minha logo
      </h2>
      <p className="mt-2 text-lg leading-7 text-slate-700">
        Logo não tem demonstração de site — tem prévia de verdade: responda 3 perguntas e veja conceitos da sua logo aqui na tela,
        <strong> sem pagar nada</strong>. Só paga se gostar.
      </p>

      <ol className="mt-4 space-y-2.5 text-lg leading-7 text-slate-700">
        {LOGO_FLOW_STEPS.map((step, index) => (
          <li key={step} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7b2ff7] text-base font-black text-white">{index + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setShowExamples((current) => !current)}
          aria-expanded={showExamples}
          className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-violet-200 px-5 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
        >
          <Eye className="h-5 w-5" aria-hidden="true" /> Ver exemplos
        </button>
        <a
          href="#briefing-logo"
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-black text-white transition hover:bg-[#6825d6]"
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" /> Pedir minha logo
        </a>
      </div>

      {showExamples && (
        <div className="mt-5">
          <h3 className="text-xl font-black text-[#1D0B3D]">Exemplos de logos</h3>
          <p className="mt-1 text-base leading-6 text-slate-600">Marcas de exemplo criadas pela Nextia para você imaginar o resultado no seu negócio.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {LOGO_EXAMPLES.map((example) => (
              <figure key={example.businessName} className="overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-sm">
                <LogoConceptArt businessName={example.businessName} layout={example.layout} paletteKey={example.palette} />
                <figcaption className="px-4 py-3 text-base font-bold text-slate-700">
                  {example.businessName} <span className="font-semibold text-slate-500">· {example.segment}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      <div id="briefing-logo" className="mt-7 scroll-mt-6 rounded-3xl border border-violet-200 bg-[#FBF9FF] p-5">
        <h3 className="text-xl font-black text-[#1D0B3D]">Responda rapidinho</h3>

        <label className="mt-5 block">
          <span className="text-lg font-black text-[#2A1454]">1. {LOGO_BRIEFING_QUESTIONS[0].label}</span>
          <span className="block text-base font-semibold text-slate-600">{LOGO_BRIEFING_QUESTIONS[0].hint}</span>
          <input
            type="text"
            value={briefing.businessName}
            onChange={(event) => updateBriefing({ businessName: event.target.value })}
            placeholder="Ex.: Studio Bella"
            maxLength={40}
            className="mt-2 min-h-14 w-full rounded-2xl border-2 border-violet-200 bg-white px-4 text-lg font-semibold text-slate-900 outline-none transition focus:border-[#7b2ff7]"
          />
        </label>

        <fieldset className="mt-6">
          <legend className="text-lg font-black text-[#2A1454]">2. {LOGO_BRIEFING_QUESTIONS[1].label}</legend>
          <p className="text-base font-semibold text-slate-600">{LOGO_BRIEFING_QUESTIONS[1].hint}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Estilo da logo">
            {LOGO_STYLES.map((style) => (
              <button
                key={style.key}
                type="button"
                role="radio"
                aria-checked={briefing.style === style.key}
                onClick={() => updateBriefing({ style: style.key as LogoStyleKey })}
                className={`rounded-2xl border-2 p-4 text-left transition ${briefing.style === style.key ? 'border-[#7b2ff7] bg-violet-50 shadow-md shadow-violet-600/10' : 'border-slate-200 bg-white hover:border-violet-300'}`}
              >
                <span className="block text-lg font-black text-[#1D0B3D]">{style.label}</span>
                <span className="mt-1 block text-base leading-6 text-slate-600">{style.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="flex items-center gap-2 text-lg font-black text-[#2A1454]">
            <Palette className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" /> 3. {LOGO_BRIEFING_QUESTIONS[2].label}
          </legend>
          <p className="text-base font-semibold text-slate-600">{LOGO_BRIEFING_QUESTIONS[2].hint}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Cores da logo">
            {LOGO_PALETTES.map((palette) => (
              <button
                key={palette.key}
                type="button"
                role="radio"
                aria-checked={briefing.palette === palette.key}
                onClick={() => updateBriefing({ palette: palette.key })}
                className={`flex items-center gap-3 rounded-2xl border-2 p-4 text-left transition ${briefing.palette === palette.key ? 'border-[#7b2ff7] bg-violet-50 shadow-md shadow-violet-600/10' : 'border-slate-200 bg-white hover:border-violet-300'}`}
              >
                <span className="flex shrink-0 -space-x-2" aria-hidden="true">
                  <span className="h-8 w-8 rounded-full border-2 border-white" style={{ backgroundColor: palette.primary }} />
                  <span className="h-8 w-8 rounded-full border-2 border-white" style={{ backgroundColor: palette.secondary }} />
                </span>
                <span className="text-lg font-black text-[#1D0B3D]">{palette.label}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          disabled={!nameReady}
          onClick={() => setShowConcepts(true)}
          className="mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 text-lg font-black text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" /> Ver prévia dos conceitos (grátis)
        </button>
        {!nameReady && <p className="mt-2 text-center text-base font-semibold text-slate-600">Escreva o nome do seu negócio para gerar a prévia.</p>}

        {showConcepts && (
          <div className="mt-6">
            <h4 className="text-xl font-black text-[#1D0B3D]">Prévia dos conceitos para {briefing.businessName.trim()}</h4>
            <p className="mt-1 text-base leading-6 text-slate-600">{LOGO_PREVIEW_NOTE}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {concepts.map((concept) => (
                <button
                  key={concept.id}
                  type="button"
                  onClick={() => setChosenConcept(concept)}
                  aria-pressed={chosenConcept?.id === concept.id}
                  className={`overflow-hidden rounded-3xl border-2 text-left transition ${chosenConcept?.id === concept.id ? 'border-[#7b2ff7] shadow-lg shadow-violet-600/20' : 'border-violet-100 hover:border-violet-300'}`}
                >
                  <LogoConceptArt businessName={concept.businessName} layout={concept.layout} paletteKey={concept.palette.key} watermark />
                  <span className="block px-4 py-3">
                    <span className="flex items-center gap-2 text-base font-black text-[#1D0B3D]">
                      {chosenConcept?.id === concept.id && <Check className="h-5 w-5 text-emerald-600" aria-hidden="true" />}
                      {concept.title}
                    </span>
                    <span className="mt-0.5 block text-sm font-semibold text-slate-600">
                      {concept.styleLabel} · {concept.palette.label}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-base leading-6 text-slate-600">
              Toque no conceito que você mais gostou. A logo final é desenhada pela equipe Nextia a partir dele — a prévia é só para você
              imaginar o caminho.
            </p>
            <button
              type="button"
              onClick={orderLogo}
              className="mt-4 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-violet-600/25 transition hover:bg-[#6825d6]"
            >
              <PenTool className="h-5 w-5" aria-hidden="true" /> Gostei — pedir minha logo por R$ 99,90
            </button>
          </div>
        )}
      </div>

      <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-5">
        <h3 className="text-xl font-black text-slate-800">O que você recebe</h3>
        <ul className="mt-3 space-y-2 text-lg leading-7 text-slate-700">
          {LOGO_INCLUDED.map((entry) => (
            <li key={entry} className="flex gap-2">
              <Check className="mt-1 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> {entry}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
