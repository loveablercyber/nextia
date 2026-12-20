import { Check, Copy, Truck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { ORDER_STEPS, normalizeOrderStatus, orderStatusLabel, orderStepIndex } from '../../hooks/useVirtualStore';

// Barra de rastreio: recebido -> separando -> enviado -> entregue.

export default function OrderStatusBar({ status, trackingCode }: { status: string; trackingCode?: string }) {
  const normalized = normalizeOrderStatus(status);
  const [copied, setCopied] = useState(false);

  if (normalized === 'cancelado') {
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-base font-black text-red-800">
        <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" /> Pedido cancelado
      </p>
    );
  }

  const currentIndex = normalized === 'aguardando_pagamento' ? -1 : orderStepIndex(status);

  const copyTracking = async () => {
    if (!trackingCode) return;
    try {
      await navigator.clipboard.writeText(trackingCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      {normalized === 'aguardando_pagamento' && (
        <p className="mb-3 rounded-2xl bg-amber-50 px-4 py-2 text-base font-black text-amber-900">
          Aguardando confirmação do pagamento
        </p>
      )}
      <ol className="flex w-full items-start" aria-label={`Status do pedido: ${orderStatusLabel(status)}`}>
        {ORDER_STEPS.map((step, index) => {
          const done = index < currentIndex;
          const current = index === currentIndex;
          return (
            <li key={step.key} className="relative flex flex-1 flex-col items-center text-center">
              {index > 0 && (
                <span
                  className={`absolute left-[-50%] top-5 h-1.5 w-full rounded-full ${index <= currentIndex ? 'bg-[#7b2ff7]' : 'bg-violet-100'}`}
                  aria-hidden="true"
                />
              )}
              <span
                className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 text-base font-black ${
                  done || current ? 'border-[#7b2ff7] bg-[#7b2ff7] text-white' : 'border-violet-200 bg-white text-slate-400'
                }`}
                aria-hidden="true"
              >
                {done ? <Check className="h-5 w-5" /> : index + 1}
              </span>
              <span className={`mt-1.5 px-1 text-[13px] font-black leading-tight ${current ? 'text-[#7b2ff7]' : done ? 'text-[#2A1454]' : 'text-slate-400'}`}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
      {trackingCode && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-violet-50 px-4 py-2.5">
          <Truck className="h-5 w-5 text-[#7b2ff7]" aria-hidden="true" />
          <span className="text-base font-bold text-[#2A1454]">
            Código de rastreio: <strong className="font-black">{trackingCode}</strong>
          </span>
          <button type="button" onClick={() => void copyTracking()} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-base font-black text-[#7b2ff7] hover:bg-white">
            <Copy className="h-4 w-4" aria-hidden="true" /> {copied ? 'Copiado!' : 'Copiar'}
          </button>
        </div>
      )}
    </div>
  );
}
