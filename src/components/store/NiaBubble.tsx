import { MessageCircle } from 'lucide-react';

/**
 * Abre o chat da Nia (VisualAgentWidget existente).
 * O widget não expõe API pública de abertura; ele renderiza um botão dentro de
 * [data-visual-agent-widget]. Clicamos nesse botão; se o widget não estiver
 * montado (ex.: desativado no admin), caímos para a página de suporte.
 */
export function openNiaChat(): boolean {
  const widget = document.querySelector('[data-visual-agent-widget]');
  const button = widget?.querySelector<HTMLButtonElement>('button[aria-label^="Abrir conversa"], button[aria-label="Abrir assistente"]');
  if (button) {
    button.click();
    return true;
  }
  return false;
}

interface NiaBubbleProps {
  message: string;
  ctaLabel?: string;
}

export default function NiaBubble({ message, ctaLabel = 'Falar com a Nia' }: NiaBubbleProps) {
  function handleClick() {
    if (!openNiaChat()) {
      // Visitante não cai em login: a página de ajuda tem WhatsApp e FAQ.
      window.location.href = '/ajuda';
    }
  }

  return (
    <div className="flex items-start gap-3 rounded-3xl border border-violet-100 bg-[#F6F1FF] p-4 sm:p-5">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7b2ff7] to-[#b5179e] text-lg font-black text-white" aria-hidden="true">
        N
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-black text-[#2A1454]">Nia, sua assistente</p>
        <p className="mt-1 text-base leading-6 text-slate-700">{message}</p>
        <button
          type="button"
          onClick={handleClick}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#7b2ff7] px-5 text-base font-bold text-white transition hover:bg-[#6825d6]"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          {ctaLabel}
        </button>
      </div>
    </div>
  );
}
