import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, FileUp, Loader2, Minus, Plus, UploadCloud, Zap } from 'lucide-react';
import {
  MIN_AREA_M2,
  computeAreaM2,
  formatBRL,
  type StoreArtMode,
  type StoreArtSelection,
  type StoreItem,
  type StoreOption,
  type StoreOptionGroup,
  type StoreOrderDraft,
  type StoreQuote,
} from '../../data/storeCatalog';
import { requestQuote } from '../../hooks/useStoreProducts';

const MAX_ART_BYTES = 5 * 1024 * 1024;
const ART_ACCEPT = '.png,.jpg,.jpeg,.svg,.pdf';
const ART_EXTENSIONS = ['png', 'jpg', 'jpeg', 'svg', 'pdf'];

const ART_MODES: { mode: StoreArtMode; label: string; description: string; needsFile: boolean }[] = [
  { mode: 'upload', label: 'Enviar minha arte', description: 'Você já tem o arquivo pronto (PNG, JPG, SVG ou PDF).', needsFile: true },
  { mode: 'site-logo', label: 'Usar a logo do meu site', description: 'Usamos a logo do seu site Nextia, sem enviar nada.', needsFile: false },
  { mode: 'create-with-logo', label: 'Criar com minha logo', description: 'Nossa equipe monta a arte a partir da sua logo.', needsFile: true },
];

function defaultSelections(groups: StoreOptionGroup[], draft?: StoreOrderDraft | null): Record<string, string> {
  const selections: Record<string, string> = {};
  for (const group of groups) {
    if (group.inputType === 'select' || group.inputType === 'quantity_select') {
      const chosen = group.options.find((option) => option.isDefault) || group.options[0];
      if (chosen) selections[group.key] = chosen.key;
    } else if (group.inputType === 'quantity') {
      const defaultOption = group.options.find((option) => option.isDefault);
      const initial = defaultOption?.quantityValue ?? group.minValue ?? 0;
      selections[group.key] = String(initial);
    } else if (group.inputType === 'toggle') {
      const defaultOption = group.options.find((option) => option.isDefault);
      if (defaultOption) selections[group.key] = defaultOption.key;
    } else if (group.inputType === 'art') {
      selections[group.key] = 'site-logo';
    }
  }
  return { ...selections, ...(draft?.selections || {}) };
}

function deltaLabel(option: StoreOption): string | null {
  if (!option.saleDeltaCents) return null;
  const sign = option.saleDeltaCents > 0 ? '+' : '−';
  const scope = option.costScope === 'unit' ? ' por unidade' : '';
  return `${sign} ${formatBRL(Math.abs(option.saleDeltaCents))}${scope}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

interface ProductConfiguratorProps {
  product: StoreItem;
  /** Rascunho salvo (volta de "Voltar e ajustar") — restaura as seleções. */
  initialDraft?: StoreOrderDraft | null;
  onOrder: (draft: StoreOrderDraft) => void;
}

export default function ProductConfigurator({ product, initialDraft, onOrder }: ProductConfiguratorProps) {
  const groups = useMemo(() => product.optionGroups || [], [product.optionGroups]);
  const pricingMode = product.pricingMode || 'fixed';
  const hasDimensionsGroup = groups.some((group) => group.inputType === 'dimensions');
  const needsDimensions = pricingMode === 'per_m2' || hasDimensionsGroup;
  const artGroup = groups.find((group) => group.inputType === 'art');

  const [selections, setSelections] = useState<Record<string, string>>(() => defaultSelections(groups, initialDraft));
  const [quantity, setQuantity] = useState<number>(() => Math.max(1, initialDraft?.quantity || product.baseQuantity || 1));
  const [widthText, setWidthText] = useState<string>(() => (initialDraft?.widthM ? String(initialDraft.widthM).replace('.', ',') : ''));
  const [heightText, setHeightText] = useState<string>(() => (initialDraft?.heightM ? String(initialDraft.heightM).replace('.', ',') : ''));
  const [art, setArt] = useState<StoreArtSelection>(() => initialDraft?.art || { mode: 'site-logo' });
  const [artError, setArtError] = useState('');
  const [quote, setQuote] = useState<StoreQuote | null>(initialDraft?.quote || null);
  const [quoteErrors, setQuoteErrors] = useState<string[]>([]);
  const [quoting, setQuoting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const widthM = Number(widthText.replace(',', '.')) || 0;
  const heightM = Number(heightText.replace(',', '.')) || 0;
  const areaM2 = computeAreaM2(widthM, heightM);

  // Fonte única da quantidade: grupo 'quantity'/'quantity_select' manda;
  // o stepper genérico só existe para produtos sem grupo de quantidade.
  const quantityGroup = groups.find((group) => group.inputType === 'quantity');
  const quantitySelectGroup = groups.find((group) => group.inputType === 'quantity_select');
  const showGenericQuantity = !quantityGroup && !quantitySelectGroup && !needsDimensions;
  const effectiveQuantity = quantityGroup
    ? Math.max(quantityGroup.minValue ?? 1, Number(selections[quantityGroup.key] || quantityGroup.minValue || 1))
    : quantitySelectGroup
      ? (quantitySelectGroup.options.find((option) => option.key === selections[quantitySelectGroup.key])?.quantityValue ?? product.baseQuantity ?? 1)
      : quantity;

  const quoteRequest = useMemo(
    () => ({
      productSlug: product.slug,
      selections,
      quantity: effectiveQuantity,
      widthM: needsDimensions && widthM > 0 ? widthM : undefined,
      heightM: needsDimensions && heightM > 0 ? heightM : undefined,
    }),
    [product.slug, selections, effectiveQuantity, needsDimensions, widthM, heightM],
  );

  // Preço ao vivo com debounce de 300ms.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuoting(true);
      requestQuote(product, quoteRequest)
        .then((result) => {
          if (result.errors) {
            setQuoteErrors(result.errors);
          } else {
            setQuoteErrors([]);
            if (result.quote) setQuote(result.quote);
          }
        })
        .finally(() => setQuoting(false));
    }, 300);
    return () => window.clearTimeout(timer);
    // product é estável por slug nesta tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteRequest]);

  const blockingReason = useMemo((): string | null => {
    for (const group of groups) {
      if (!group.required) continue;
      if (group.inputType === 'select' || group.inputType === 'quantity_select') {
        if (!selections[group.key]) return `Escolha uma opção em "${group.label}".`;
      }
      if (group.inputType === 'quantity') {
        const value = Number(selections[group.key] || 0);
        if (value < (group.minValue ?? 0)) return `"${group.label}" precisa de pelo menos ${group.minValue}.`;
      }
    }
    if (needsDimensions && (widthM <= 0 || heightM <= 0)) return 'Informe a largura e a altura em metros.';
    if (artGroup) {
      const mode = ART_MODES.find((entry) => entry.mode === art.mode);
      if (mode?.needsFile && !art.dataBase64) return art.mode === 'upload' ? 'Envie o arquivo da sua arte para continuar.' : 'Envie o arquivo da sua logo para continuarmos.';
      if (artError) return artError;
    }
    if (quoteErrors.length > 0) return 'Confira os avisos acima para continuar.';
    return null;
  }, [groups, selections, needsDimensions, widthM, heightM, artGroup, art, artError, quoteErrors]);

  function setSelection(groupKey: string, value: string | undefined) {
    setSelections((current) => {
      const next = { ...current };
      if (value === undefined) delete next[groupKey];
      else next[groupKey] = value;
      return next;
    });
  }

  async function handleArtFile(file: File | undefined) {
    setArtError('');
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ART_EXTENSIONS.includes(extension)) {
      setArtError('Formato não aceito. Envie PNG, JPG, SVG ou PDF.');
      return;
    }
    if (file.size > MAX_ART_BYTES) {
      setArtError(`O arquivo tem ${formatFileSize(file.size)} e o limite é 5 MB. Envie uma versão menor.`);
      return;
    }
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('leitura'));
        reader.readAsDataURL(file);
      });
      setArt((current) => ({ ...current, fileName: file.name, mime: file.type || `image/${extension}`, dataBase64 }));
    } catch {
      setArtError('Não foi possível ler o arquivo. Tente enviar de novo.');
    }
  }

  function handleOrder() {
    if (blockingReason) return;
    const finalSelections = { ...selections };
    if (needsDimensions) {
      const dimensionsGroup = groups.find((group) => group.inputType === 'dimensions');
      if (dimensionsGroup) finalSelections[dimensionsGroup.key] = 'custom';
    }
    if (artGroup) finalSelections[artGroup.key] = art.mode;
    onOrder({
      slug: product.slug,
      selections: finalSelections,
      quantity: effectiveQuantity,
      widthM: needsDimensions ? widthM : undefined,
      heightM: needsDimensions ? heightM : undefined,
      art: artGroup ? art : undefined,
      quote: quote || undefined,
    });
  }

  const chipClass = (selected: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 py-2 text-base font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
      selected ? 'border-[#7b2ff7] bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border-violet-200 bg-white text-[#4c1d95] hover:border-violet-400 hover:bg-violet-50'
    }`;

  function renderStepper(label: string, value: number, min: number, max: number, onChange: (next: number) => void, idPrefix: string) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-violet-200 text-[#7b2ff7] transition hover:bg-violet-50 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
          aria-label={`Diminuir ${label}`}
        >
          <Minus className="h-5 w-5" aria-hidden="true" />
        </button>
        <label className="sr-only" htmlFor={`${idPrefix}-input`}>{label}</label>
        <input
          id={`${idPrefix}-input`}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(event) => {
            const parsed = Math.floor(Number(event.target.value) || min);
            onChange(Math.min(max, Math.max(min, parsed)));
          }}
          className="min-h-11 w-24 rounded-2xl border-2 border-violet-200 px-3 text-center text-lg font-black text-[#1D0B3D] outline-none focus:border-[#7b2ff7] focus:ring-2 focus:ring-violet-200"
        />
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-violet-200 text-[#7b2ff7] transition hover:bg-violet-50 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
          aria-label={`Aumentar ${label}`}
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>
        <span className="text-base font-semibold text-slate-500">
          {min}–{max.toLocaleString('pt-BR')}
        </span>
      </div>
    );
  }

  function renderGroup(group: StoreOptionGroup) {
    if (group.inputType === 'dimensions') return null; // renderizado no bloco de medidas
    if (group.inputType === 'art') return null; // renderizado no bloco de arte

    return (
      <fieldset key={group.key} className="rounded-3xl border border-violet-100 bg-[#FBF9FF] p-5">
        <legend className="px-1 text-lg font-black text-[#1D0B3D]">
          {group.label}
          {group.required && <span className="ml-1 text-base font-bold text-pink-600">(obrigatório)</span>}
        </legend>

        {(group.inputType === 'select' || group.inputType === 'quantity_select') && (
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={group.label}>
            {group.options.map((option) => {
              const selected = selections[group.key] === option.key;
              const delta = deltaLabel(option);
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setSelection(group.key, option.key)}
                  className={chipClass(selected)}
                >
                  {selected && <Check className="h-5 w-5" aria-hidden="true" />}
                  <span>
                    {option.label}
                    {group.inputType === 'quantity_select' && typeof option.quantityValue === 'number' && (
                      <span className="font-semibold opacity-80"> · {option.quantityValue.toLocaleString('pt-BR')} un.</span>
                    )}
                  </span>
                  {delta && <span className={`text-sm font-black ${selected ? 'text-white/90' : 'text-[#7b2ff7]'}`}>{delta}</span>}
                </button>
              );
            })}
          </div>
        )}

        {group.inputType === 'quantity' &&
          renderStepper(
            group.label,
            Number(selections[group.key] || 0),
            group.minValue ?? 0,
            group.maxValue ?? 10000,
            (next) => setSelection(group.key, String(next)),
            `qty-${group.key}`,
          )}

        {group.inputType === 'toggle' && (
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(selections[group.key])}
              aria-label={group.label}
              onClick={() => setSelection(group.key, selections[group.key] ? undefined : group.options[0]?.key || 'on')}
              className={`relative h-9 w-16 shrink-0 rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${selections[group.key] ? 'bg-[#7b2ff7]' : 'bg-slate-300'}`}
            >
              <span className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${selections[group.key] ? 'left-8' : 'left-1'}`} aria-hidden="true" />
            </button>
            <span className="text-base font-bold text-slate-700">{selections[group.key] ? 'Sim, incluir' : 'Não incluir'}</span>
            {group.options[0] && deltaLabel(group.options[0]) && <span className="text-base font-black text-[#7b2ff7]">{deltaLabel(group.options[0])}</span>}
          </div>
        )}
      </fieldset>
    );
  }

  const breakdownTotal = quote ? quote.breakdown.reduce((sum, line) => sum + line.amountCents, 0) : 0;

  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-black text-[#1D0B3D]">Monte do seu jeito</h2>

      {groups.map((group) => renderGroup(group))}

      {needsDimensions && (
        <fieldset className="rounded-3xl border border-violet-100 bg-[#FBF9FF] p-5">
          <legend className="px-1 text-lg font-black text-[#1D0B3D]">Medidas</legend>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-width" className="mb-1.5 block text-base font-bold text-[#2A1454]">Largura (metros)</label>
              <input
                id="cfg-width"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={widthText}
                onChange={(event) => setWidthText(event.target.value)}
                placeholder="Ex.: 2,5"
                className="min-h-12 w-full rounded-2xl border-2 border-violet-200 px-4 text-lg font-bold text-[#1D0B3D] outline-none focus:border-[#7b2ff7] focus:ring-2 focus:ring-violet-200"
              />
            </div>
            <div>
              <label htmlFor="cfg-height" className="mb-1.5 block text-base font-bold text-[#2A1454]">Altura (metros)</label>
              <input
                id="cfg-height"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={heightText}
                onChange={(event) => setHeightText(event.target.value)}
                placeholder="Ex.: 1,2"
                className="min-h-12 w-full rounded-2xl border-2 border-violet-200 px-4 text-lg font-bold text-[#1D0B3D] outline-none focus:border-[#7b2ff7] focus:ring-2 focus:ring-violet-200"
              />
            </div>
          </div>
          <p className="mt-3 text-lg font-bold text-[#2A1454]" aria-live="polite">
            Área: {areaM2.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} m²
          </p>
          {areaM2 > 0 && areaM2 < MIN_AREA_M2 && (
            <p className="mt-2 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-semibold text-amber-900" role="status">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              A área mínima de produção é 0,5 m² — o preço considera 0,5 m² mesmo com medidas menores.
            </p>
          )}
        </fieldset>
      )}

      {artGroup && (
        <fieldset className="rounded-3xl border border-violet-100 bg-[#FBF9FF] p-5">
          <legend className="px-1 text-lg font-black text-[#1D0B3D]">{artGroup.label || 'Arte'}</legend>
          <div className="mt-2 space-y-3" role="radiogroup" aria-label="Como enviar a arte">
            {ART_MODES.map((entry) => {
              const selected = art.mode === entry.mode;
              return (
                <button
                  key={entry.mode}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setArt((current) => ({ ...current, mode: entry.mode }));
                    setSelection(artGroup.key, entry.mode);
                  }}
                  className={`flex min-h-14 w-full items-start gap-3 rounded-2xl border-2 p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7] ${
                    selected ? 'border-[#7b2ff7] bg-violet-50' : 'border-violet-100 bg-white hover:border-violet-300'
                  }`}
                >
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-[#7b2ff7] bg-[#7b2ff7] text-white' : 'border-slate-300 text-transparent'}`} aria-hidden="true">
                    <Check className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-lg font-black text-[#1D0B3D]">{entry.label}</span>
                    <span className="block text-base leading-6 text-slate-600">{entry.description}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {ART_MODES.find((entry) => entry.mode === art.mode)?.needsFile && (
            <div className="mt-4">
              <input
                ref={fileInputRef}
                id="cfg-art-file"
                type="file"
                accept={ART_ACCEPT}
                className="sr-only"
                onChange={(event) => void handleArtFile(event.target.files?.[0])}
              />
              <label
                htmlFor="cfg-art-file"
                className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-white px-4 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
              >
                <UploadCloud className="h-6 w-6" aria-hidden="true" />
                {art.fileName ? 'Trocar arquivo' : art.mode === 'upload' ? 'Enviar minha arte' : 'Enviar minha logo'}
                <span className="font-semibold text-slate-500">(PNG, JPG, SVG ou PDF · até 5 MB)</span>
              </label>
              {art.fileName && art.dataBase64 && (
                <p className="mt-2 flex items-center gap-2 text-base font-bold text-emerald-700" role="status">
                  <FileUp className="h-5 w-5" aria-hidden="true" />
                  {art.fileName}
                  <span className="font-semibold text-slate-500">({formatFileSize(Math.floor((art.dataBase64.length * 3) / 4))})</span>
                </p>
              )}
              {artError && (
                <p className="mt-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base font-semibold text-red-800" role="alert">
                  {artError}
                </p>
              )}
            </div>
          )}
        </fieldset>
      )}

      {showGenericQuantity && (
        <fieldset className="rounded-3xl border border-violet-100 bg-[#FBF9FF] p-5">
          <legend className="px-1 text-lg font-black text-[#1D0B3D]">Quantidade</legend>
          <div className="mt-2">{renderStepper('Quantidade', quantity, 1, 10000, setQuantity, 'cfg-quantity')}</div>
          {pricingMode === 'per_unit' && product.baseQuantity && product.baseQuantity > 1 && (
            <p className="mt-2 text-base font-semibold text-slate-500">Preço base para {product.baseQuantity.toLocaleString('pt-BR')} unidades; quantidades maiores escalam proporcionalmente.</p>
          )}
        </fieldset>
      )}

      {/* Preço ao vivo */}
      <section className="rounded-3xl bg-[#2A1454] p-5 text-white" aria-label="Preço do produto configurado" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-black">Seu preço</h3>
          {quoting && (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/70">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Calculando...
            </span>
          )}
        </div>

        {quoteErrors.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-2xl border border-red-300/40 bg-red-500/15 px-4 py-3 text-base font-semibold text-red-100" role="alert">
            {quoteErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}

        {quote ? (
          <>
            <ul className="mt-3 space-y-1.5 border-b border-white/15 pb-3">
              {quote.breakdown.map((line, index) => (
                <li key={`${line.label}-${index}`} className="flex items-baseline justify-between gap-3 text-base">
                  <span className="text-white/85">{line.label}</span>
                  <span className="font-bold">{formatBRL(line.amountCents)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-baseline justify-between gap-3">
              <span className="text-lg font-bold">Total</span>
              <span className="text-4xl font-black text-amber-300">{formatBRL(quote.saleCents)}</span>
            </p>
            {breakdownTotal !== quote.saleCents && (
              <p className="mt-1 text-sm font-semibold text-white/60">Total confirmado pelo servidor no pedido.</p>
            )}
            {quote.summary.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label="Resumo das suas escolhas">
                {quote.summary.map((line) => (
                  <li key={line.groupKey} className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold text-white/90">
                    {line.groupLabel}: {line.label}
                  </li>
                ))}
              </ul>
            )}
            {quote.estimated && (
              <p className="mt-3 text-sm font-semibold text-amber-200">Estimativa calculada aqui no aparelho — o valor final é confirmado pelo servidor ao fechar o pedido.</p>
            )}
          </>
        ) : (
          <p className="mt-3 text-base font-semibold text-white/70">Escolha as opções para ver o preço.</p>
        )}

        <button
          type="button"
          onClick={handleOrder}
          disabled={Boolean(blockingReason)}
          className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#7b2ff7] px-6 text-lg font-black text-white shadow-lg shadow-black/20 transition hover:bg-[#6825d6] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Zap className="h-5 w-5" aria-hidden="true" /> Pedir agora
        </button>
        {blockingReason && <p className="mt-2 text-center text-base font-semibold text-amber-200">{blockingReason}</p>}
      </section>
    </div>
  );
}
