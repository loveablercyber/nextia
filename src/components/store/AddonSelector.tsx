import { Bot, CalendarCheck, FilePlus2, Mail, MapPin, Newspaper, PenTool, Share2, ShieldCheck, ShoppingCart, Sparkles } from 'lucide-react';
import { formatBRL, type StoreAddon } from '../../data/storeCatalog';
import { useStoreAddons } from '../../hooks/useStoreProducts';

const ADDON_ICONS: Record<string, typeof Bot> = {
  bot: Bot,
  'shopping-cart': ShoppingCart,
  'calendar-check': CalendarCheck,
  'map-pin': MapPin,
  'pen-tool': PenTool,
  'share-2': Share2,
  mail: Mail,
  'shield-check': ShieldCheck,
  'file-plus-2': FilePlus2,
  newspaper: Newspaper,
};

export interface AddonTotals {
  oneTimeCents: number;
  monthlyCents: number;
}

export function computeAddonTotals(addons: StoreAddon[], selectedCodes: string[]): AddonTotals {
  return addons
    .filter((addon) => selectedCodes.includes(addon.code))
    .reduce<AddonTotals>(
      (totals, addon) => {
        if (addon.billingCycle === 'monthly') totals.monthlyCents += addon.amountCents;
        else totals.oneTimeCents += addon.amountCents;
        return totals;
      },
      { oneTimeCents: 0, monthlyCents: 0 },
    );
}

interface AddonSelectorProps {
  /** Add-ons a exibir; quando ausente, busca em /api/store/addons (fallback local). */
  addons?: StoreAddon[];
  selectedCodes: string[];
  onChange: (codes: string[]) => void;
  /** Base do plano para os totais ao vivo ("Hoje" e "Mensal"). */
  baseMonthlyCents?: number;
  baseActivationCents?: number;
  title?: string;
}

export default function AddonSelector({ addons: addonsProp, selectedCodes, onChange, baseMonthlyCents, baseActivationCents, title }: AddonSelectorProps) {
  const fetched = useStoreAddons();
  const addons = addonsProp ?? fetched.addons;
  const source = addonsProp ? 'api' : fetched.source;
  const totals = computeAddonTotals(addons, selectedCodes);
  const showTotals = typeof baseMonthlyCents === 'number' || typeof baseActivationCents === 'number';

  function toggle(code: string) {
    onChange(selectedCodes.includes(code) ? selectedCodes.filter((entry) => entry !== code) : [...selectedCodes, code]);
  }

  return (
    <section aria-label={title || 'Recursos opcionais'} className="rounded-3xl border border-violet-100 bg-[#FBF9FF] p-5">
      <h3 className="flex items-center gap-2 text-xl font-black text-[#1D0B3D]">
        <Sparkles className="h-6 w-6 text-[#7b2ff7]" aria-hidden="true" />
        {title || 'Turbine seu site'}
      </h3>
      <p className="mt-1 text-base leading-6 text-slate-600">
        Marque os recursos extras que você quer. Você pode mudar antes de pagar.
        {source === 'fallback' && <span className="font-semibold text-slate-500"> (valores do catálogo local; o total final é confirmado no pagamento)</span>}
      </p>

      <ul className="mt-4 space-y-3">
        {addons.map((addon) => {
          const Icon = ADDON_ICONS[addon.iconName || ''] || Sparkles;
          const checked = selectedCodes.includes(addon.code);
          const inputId = `addon-${addon.code}`;
          return (
            <li key={addon.code}>
              <label
                htmlFor={inputId}
                className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition ${
                  checked ? 'border-[#7b2ff7] bg-violet-50' : 'border-violet-100 bg-white hover:border-violet-300'
                }`}
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(addon.code)}
                  className="mt-1 h-6 w-6 shrink-0 cursor-pointer accent-[#7b2ff7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]"
                />
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-[#7b2ff7]" aria-hidden="true">
                  <Icon className="h-6 w-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-black leading-snug text-[#1D0B3D]">{addon.name}</span>
                  <span className="mt-0.5 block text-base leading-6 text-slate-600">{addon.description}</span>
                  <span className="mt-1 block text-base font-black text-[#7b2ff7]">
                    {formatBRL(addon.amountCents)}
                    <span className="font-semibold text-slate-500">{addon.billingCycle === 'monthly' ? '/mês' : ' uma vez'}</span>
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      {showTotals && (
        <div className="mt-4 grid gap-3 rounded-2xl bg-[#2A1454] p-4 text-white sm:grid-cols-2" aria-live="polite">
          <p>
            <span className="block text-sm font-bold uppercase tracking-wide text-white/70">Hoje (ativação + únicos)</span>
            <span className="text-2xl font-black">{formatBRL((baseActivationCents ?? 0) + totals.oneTimeCents)}</span>
          </p>
          <p>
            <span className="block text-sm font-bold uppercase tracking-wide text-white/70">Mensal (plano + mensais)</span>
            <span className="text-2xl font-black">
              {formatBRL((baseMonthlyCents ?? 0) + totals.monthlyCents)}
              <span className="text-base font-semibold text-white/70">/mês</span>
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
