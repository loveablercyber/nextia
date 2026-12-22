import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Minus, Zap } from 'lucide-react';
import { formatBRL, type PlansDetail, type StoreTemplate } from '../../data/storeCatalog';
import { beginTemplateDemo, saveChosenTemplate, storeDemoHref, usePlansDetail } from '../../hooks/useStoreProducts';

interface PlanComparisonProps {
  /** Comparativo vindo de fora; quando ausente, busca em /api/store/plans-detail. */
  detail?: PlansDetail;
  /** Add-ons marcados (dentro do detalhe do serviço) — seguem no CTA de contratar. */
  selectedAddonCodes?: string[];
  /** Modelo escolhido na vitrine — segue para demo/checkout. */
  chosenTemplate?: StoreTemplate | null;
  /** Segmento atual (para a oferta de salões ir ao funil com o contexto certo). */
  segmentSlug?: string;
  title?: string;
  /** Esconde Testar/Contratar (dentro da seleção de plano/checkout, onde o CTA já existe). */
  hideCtas?: boolean;
}

function checkoutHref(planId: string, addonCodes: string[], template?: StoreTemplate | null): string {
  const params = new URLSearchParams({ service: 'sites-prontos', plan: planId });
  if (addonCodes.length > 0) params.set('options', addonCodes.join(','));
  if (template) params.set('template', template.slug);
  return `/checkout?${params.toString()}`;
}

export default function PlanComparison({ detail: detailProp, selectedAddonCodes = [], chosenTemplate, segmentSlug, title, hideCtas = false }: PlanComparisonProps) {
  const fetched = usePlansDetail();
  const detail = detailProp ?? fetched.detail;
  const source = detailProp ? 'api' : fetched.source;
  const navigate = useNavigate();
  const [openPlan, setOpenPlan] = useState<string | null>(null);

  const features = [...detail.features].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  function handleTrial() {
    if (chosenTemplate) {
      navigate(beginTemplateDemo(chosenTemplate, selectedAddonCodes));
      return;
    }
    navigate(storeDemoHref({ segmentSlug, addonCodes: selectedAddonCodes }));
  }

  function handleContract(planId: string) {
    if (chosenTemplate) saveChosenTemplate(chosenTemplate, selectedAddonCodes);
    if (planId === 'salao') {
      // Oferta de salões (R$ 49 + R$ 197): contratação pelo fluxo interno da
      // loja (demonstração com o modelo escolhido → checkout interno).
      navigate(storeDemoHref({
        segmentSlug,
        templateSlug: chosenTemplate?.slug,
        planId: 'salao',
        addonCodes: selectedAddonCodes,
        mode: 'contratar',
      }));
      return;
    }
    navigate(checkoutHref(planId, selectedAddonCodes, chosenTemplate));
  }

  function columnHighlight(columnId: string): string {
    if (columnId === 'pro') return 'bg-violet-50 ring-2 ring-inset ring-[#7b2ff7]';
    if (columnId === 'salao') return 'bg-pink-50 ring-2 ring-inset ring-pink-400';
    return '';
  }

  function renderValue(planId: string, featureKey: string) {
    const feature = features.find((entry) => entry.key === featureKey);
    const value = feature?.values[planId];
    if (!value) return <Minus className="mx-auto h-5 w-5 text-slate-300" aria-label="Não incluído" />;
    if (value.note && value.included) return <span className="text-base font-bold text-[#1D0B3D]">{value.note}</span>;
    if (value.included) return <Check className="mx-auto h-6 w-6 text-emerald-600" aria-label="Incluído" />;
    return (
      <span className="inline-flex flex-col items-center">
        <Minus className="h-5 w-5 text-slate-300" aria-label="Não incluído" />
        {value.note && <span className="text-xs font-semibold text-slate-500">{value.note}</span>}
      </span>
    );
  }

  function columnCtas(planId: string) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={handleTrial}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-600 px-4 text-base font-black text-white transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          Testar 7 dias
        </button>
        <button
          type="button"
          onClick={() => handleContract(planId)}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#7b2ff7] px-4 text-base font-black text-white transition hover:bg-[#6825d6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
        >
          <Zap className="h-4 w-4" aria-hidden="true" /> Contratar
        </button>
      </div>
    );
  }

  return (
    <section aria-label={title || 'Compare os planos'} className="rounded-3xl border border-violet-100 bg-white p-5">
      <h3 className="text-2xl font-black text-[#1D0B3D]">{title || 'Compare os planos'}</h3>
      <p className="mt-1 text-base leading-6 text-slate-600">
        Todos incluem site profissional, hospedagem e teste grátis de 7 dias.
        {source === 'fallback' && <span className="font-semibold text-slate-500"> (preços do catálogo local; confirmados no pagamento)</span>}
        {segmentSlug === 'saloes' && <span className="font-semibold text-pink-600"> A oferta de salões já inclui agendamento online.</span>}
      </p>

      {/* Desktop: tabela completa (rolável no mobile) */}
      <div className="mt-4 hidden overflow-x-auto md:block">
        <table className="w-full min-w-[640px] border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 bg-white p-3 text-base font-bold text-slate-500">Recurso</th>
              {detail.columns.map((column) => (
                <th key={column.id} scope="col" className={`min-w-40 p-3 align-top ${columnHighlight(column.id)}`}>
                  {column.badge && (
                    <span className={`mb-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-black uppercase tracking-wide ${column.id === 'salao' ? 'bg-pink-500 text-white' : 'bg-[#7b2ff7] text-white'}`}>
                      {column.badge}
                    </span>
                  )}
                  <span className="block text-lg font-black text-[#1D0B3D]">{column.name}</span>
                  <span className="block text-2xl font-black text-[#7b2ff7]">
                    {formatBRL(column.monthlyCents)}
                    <span className="text-sm font-semibold text-slate-500">/mês</span>
                  </span>
                  <span className="block text-sm font-semibold text-slate-500">+ {formatBRL(column.activationCents)} de ativação</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {features.map((feature) => (
              <tr key={feature.key} className="border-t border-violet-50">
                <th scope="row" className="sticky left-0 bg-white p-3 text-base font-bold text-slate-700">{feature.label}</th>
                {detail.columns.map((column) => (
                  <td key={column.id} className={`p-3 text-center ${columnHighlight(column.id)}`}>
                    {renderValue(column.id, feature.key)}
                  </td>
                ))}
              </tr>
            ))}
            {!hideCtas && (
              <tr className="border-t border-violet-100">
                <td className="sticky left-0 bg-white p-3" />
                {detail.columns.map((column) => (
                  <td key={column.id} className={`p-3 align-top ${columnHighlight(column.id)}`}>
                    {columnCtas(column.id)}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile: acordeão por plano */}
      <div className="mt-4 space-y-3 md:hidden">
        {detail.columns.map((column) => {
          const open = openPlan === column.id;
          return (
            <div key={column.id} className={`rounded-2xl border border-violet-100 ${columnHighlight(column.id)}`}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenPlan(open ? null : column.id)}
                className="flex min-h-14 w-full items-center gap-3 p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
              >
                <span className="min-w-0 flex-1">
                  {column.badge && (
                    <span className={`mb-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-black uppercase tracking-wide ${column.id === 'salao' ? 'bg-pink-500 text-white' : 'bg-[#7b2ff7] text-white'}`}>
                      {column.badge}
                    </span>
                  )}
                  <span className="block text-lg font-black text-[#1D0B3D]">{column.name}</span>
                  <span className="block text-base font-bold text-[#7b2ff7]">
                    {formatBRL(column.monthlyCents)}/mês <span className="font-semibold text-slate-500">+ {formatBRL(column.activationCents)} ativação</span>
                  </span>
                </span>
                <ChevronDown className={`h-6 w-6 shrink-0 text-[#7b2ff7] transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {open && (
                <div className="border-t border-violet-100 p-4 pt-3">
                  <ul className="space-y-2">
                    {features.map((feature) => {
                      const value = feature.values[column.id];
                      return (
                        <li key={feature.key} className="flex items-center gap-2 text-base">
                          {value?.included ? (
                            <Check className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Minus className="h-5 w-5 shrink-0 text-slate-300" aria-hidden="true" />
                          )}
                          <span className={value?.included ? 'font-semibold text-slate-800' : 'text-slate-400'}>
                            {feature.label}
                            {value?.note && <span className="font-bold text-[#1D0B3D]"> — {value.note}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {!hideCtas && <div className="mt-4">{columnCtas(column.id)}</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>

    </section>
  );
}


/**
 * O que está incluso em UM plano (selecionado na demonstração/checkout):
 * lista completa e legível, com o que não está incluso marcado — a
 * diferença entre planos fica clara sem sair da tela. Preços do catálogo.
 */
export function PlanIncludedList({ detail: detailProp, planId }: { detail?: PlansDetail; planId: string }) {
  const fetched = usePlansDetail();
  const detail = detailProp ?? fetched.detail;
  const column = detail.columns.find((entry) => entry.id === planId) || detail.columns[0];
  if (!column) return null;
  const features = [...detail.features].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return (
    <div className="rounded-3xl border border-violet-100 bg-white p-5 sm:p-6" aria-label={`O que está incluso no plano ${column.name}`}>
      <h3 className="text-xl font-black text-[#1D0B3D]">
        O que está incluso no {column.name}
        <span className="ml-2 text-lg font-black text-[#7b2ff7]">
          {formatBRL(column.monthlyCents)}/mês
          <span className="text-base font-semibold text-slate-500"> + {formatBRL(column.activationCents)} de ativação</span>
        </span>
      </h3>
      <ul className="mt-4 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
        {features.map((feature) => {
          const value = feature.values[column.id];
          return (
            <li key={feature.key} className="flex items-start gap-2.5 text-base leading-6">
              {value?.included ? (
                <Check className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <Minus className="mt-0.5 h-6 w-6 shrink-0 text-slate-300" aria-hidden="true" />
              )}
              <span className={value?.included ? 'font-semibold text-slate-800' : 'text-slate-400'}>
                {feature.label}
                {value?.note && <span className="font-black text-[#1D0B3D]"> — {value.note}</span>}
                {!value?.included && <span className="sr-only"> (não incluído neste plano)</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
