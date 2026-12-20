import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, PackageSearch } from 'lucide-react';

// Primitivas visuais compartilhadas da Loja Virtual.
// Padrão: claro, violeta Nextia, texto grande, alvos >= 44px, 100% largura.

export const btnPrimary =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7b2ff7] to-[#9d4edd] px-6 text-base font-black text-white shadow-md shadow-violet-600/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60';
export const btnSecondary =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-violet-200 bg-white px-6 text-base font-black text-[#4c1d95] transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-60';
export const btnGhost =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base font-bold text-[#7b2ff7] transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-60';
export const btnDanger =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-red-600 px-5 text-base font-black text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60';
export const inputCls =
  'min-h-12 w-full rounded-2xl border-2 border-violet-100 bg-white px-4 text-base text-[#1D0B3D] outline-none transition placeholder:text-slate-400 focus:border-[#7b2ff7]';
export const selectCls =
  'min-h-12 w-full rounded-2xl border-2 border-violet-100 bg-white px-4 text-base font-semibold text-[#1D0B3D] outline-none transition focus:border-[#7b2ff7]';
export const labelCls = 'block text-base font-black text-[#2A1454]';
export const cardCls = 'rounded-3xl border border-violet-100 bg-white shadow-[0_10px_30px_rgba(43,16,85,0.06)]';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint && <span className="mt-1 block text-sm font-semibold text-slate-500">{hint}</span>}
    </label>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base font-bold text-red-800" role="alert">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function SuccessBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-900" role="status">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function InfoBanner({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-base font-semibold text-amber-900" role="status">
      {children}
    </p>
  );
}

export function ExampleDataChip() {
  return (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-sm font-black text-amber-900">
      Dados de exemplo
    </span>
  );
}

export function LoadingBlock({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-slate-600" role="status">
      <Loader2 className="h-9 w-9 animate-spin text-[#7b2ff7]" aria-hidden="true" />
      <p className="text-lg font-bold">{label}</p>
    </div>
  );
}

export function EmptyState({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-violet-100 bg-white px-6 py-12 text-center">
      <PackageSearch className="h-12 w-12 text-violet-300" aria-hidden="true" />
      <p className="mt-4 text-2xl font-black text-[#1D0B3D]">{title}</p>
      <p className="mt-2 max-w-md text-base leading-6 text-slate-600">{text}</p>
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

/** Confirmação inline em dois passos (sem confirm() nativo). */
export function ConfirmInline({
  question,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
  danger = true,
}: {
  question: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3" role="alertdialog" aria-label={question}>
      <span className="text-base font-black text-red-900">{question}</span>
      <button type="button" onClick={onConfirm} disabled={busy} className={danger ? btnDanger : btnPrimary}>
        {busy ? 'Aguarde…' : confirmLabel}
      </button>
      <button type="button" onClick={onCancel} disabled={busy} className={btnSecondary}>
        Voltar
      </button>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-11 w-[72px] shrink-0 items-center justify-center transition disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={`flex h-9 w-16 items-center rounded-full transition ${checked ? 'bg-[#7b2ff7]' : 'bg-slate-300'}`} aria-hidden="true">
        <span className={`inline-block h-7 w-7 transform rounded-full bg-white shadow transition ${checked ? 'translate-x-8' : 'translate-x-1'}`} />
      </span>
    </button>
  );
}

export interface TabDef {
  key: string;
  label: string;
}

export function Tabs({ tabs, active, onChange, ariaLabel }: { tabs: TabDef[]; active: string; onChange: (key: string) => void; ariaLabel: string }) {
  return (
    <div className="flex w-full gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onChange(tab.key)}
          className={`min-h-12 shrink-0 rounded-full px-5 text-base font-black transition ${
            active === tab.key ? 'bg-[#7b2ff7] text-white shadow-md shadow-violet-600/25' : 'border-2 border-violet-200 bg-white text-[#4c1d95] hover:bg-violet-50'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function QtyStepper({
  qty,
  onChange,
  max,
  label,
}: {
  qty: number;
  onChange: (qty: number) => void;
  max?: number;
  label: string;
}) {
  const limit = max && max > 0 ? max : 999;
  return (
    <div className="inline-flex items-center gap-1 rounded-full border-2 border-violet-200 bg-white p-1" aria-label={label}>
      <button
        type="button"
        aria-label="Diminuir quantidade"
        onClick={() => onChange(Math.max(0, qty - 1))}
        className="flex h-11 w-11 items-center justify-center rounded-full text-xl font-black text-[#7b2ff7] transition hover:bg-violet-50"
      >
        −
      </button>
      <span className="min-w-10 text-center text-lg font-black text-[#1D0B3D]" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        aria-label="Aumentar quantidade"
        onClick={() => onChange(Math.min(limit, qty + 1))}
        disabled={qty >= limit}
        className="flex h-11 w-11 items-center justify-center rounded-full text-xl font-black text-[#7b2ff7] transition hover:bg-violet-50 disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}
