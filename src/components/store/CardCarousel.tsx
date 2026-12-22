import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Carrossel de cards da vitrine (decisão do Antonio 22/12): UM item por
// visualização, grande e legível, com setas anterior/próximo funcionais no
// desktop e no mobile — nada de espremer vários cards na janela. Desliza
// com toque, arrastar do mouse, setas e teclado (foco na fileira).

interface CardCarouselProps {
  children: ReactNode;
  /** Rótulo acessível da fileira (ex.: "Serviços em destaque"). */
  label: string;
  /** Largura máxima do card no desktop (item grande, sem espremer). */
  maxCardWidthClass?: string;
}

export default function CardCarousel({ children, label, maxCardWidthClass = 'max-w-[760px]' }: CardCarouselProps) {
  const items = Children.toArray(children);
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const dragRef = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);

  const goTo = useCallback((next: number) => {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    track.scrollTo?.({ left: clamped * track.clientWidth, behavior: 'smooth' });
    setIndex(clamped);
  }, [items.length]);

  // Quando a lista muda (filtro/busca), volta ao primeiro item.
  useEffect(() => {
    setIndex(0);
    trackRef.current?.scrollTo?.({ left: 0 });
  }, [items.length]);

  function handleScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    setIndex(Math.round(track.scrollLeft / track.clientWidth));
  }

  // Arrastar com o mouse no desktop (o toque já desliza nativamente).
  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    const track = trackRef.current;
    if (!track) return;
    dragRef.current = { startX: event.clientX, startScroll: track.scrollLeft, moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 6) drag.moved = true;
    if (drag.moved) track.scrollLeft = drag.startScroll - delta;
  }
  function onPointerUp() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.moved) {
      // Encaixa no item mais próximo e evita o clique acidental do arrastar.
      const track = trackRef.current;
      if (track) goTo(Math.round(track.scrollLeft / track.clientWidth));
      const suppress = (clickEvent: MouseEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      };
      window.addEventListener('click', suppress, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', suppress, { capture: true }), 50);
    }
  }

  if (items.length === 0) return null;

  const arrowClass =
    'flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-violet-200 bg-white text-[#4c1d95] shadow-md transition hover:border-[#7b2ff7] hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]';

  return (
    <div className="w-full" role="region" aria-roledescription="carrossel" aria-label={label}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-black text-[#4c1d95]" aria-live="polite">
          {index + 1} de {items.length}
          <span className="ml-2 font-semibold text-slate-500">use as setas para ver o próximo</span>
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} className={arrowClass} aria-label={`${label}: anterior`}>
            <ChevronLeft className="h-7 w-7" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => goTo(index + 1)} disabled={index >= items.length - 1} className={arrowClass} aria-label={`${label}: próximo`}>
            <ChevronRight className="h-7 w-7" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div
        ref={trackRef}
        onScroll={handleScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        tabIndex={0}
        aria-label={`${label} — deslize ou use as setas do teclado`}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') { event.preventDefault(); goTo(index + 1); }
          if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(index - 1); }
        }}
        className="mt-3 flex w-full snap-x snap-mandatory overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, itemIndex) => (
          <div
            key={itemIndex}
            role="group"
            aria-roledescription="item"
            aria-label={`${itemIndex + 1} de ${items.length}`}
            className="flex w-full min-w-full snap-center justify-center px-0.5"
          >
            <div className={`w-full ${maxCardWidthClass}`}>{item}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Fileira rolável de chips (segmentos/categorias): no desktop a barra de
// rolagem fica escondida e não há toque — por isso setas visíveis e
// arrastar com o mouse. No mobile o deslize por toque continua igual.
export function ScrollRow({ children, label, dark = false }: { children: ReactNode; label: string; dark?: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const dragRef = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);

  const updateArrows = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setCanPrev(track.scrollLeft > 4);
    setCanNext(track.scrollLeft < track.scrollWidth - track.clientWidth - 4);
  }, []);

  useEffect(() => {
    updateArrows();
    window.addEventListener('resize', updateArrows);
    return () => window.removeEventListener('resize', updateArrows);
  }, [updateArrows, children]);

  function slide(direction: 1 | -1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy?.({ left: direction * Math.max(240, track.clientWidth * 0.7), behavior: 'smooth' });
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    const track = trackRef.current;
    if (!track) return;
    dragRef.current = { startX: event.clientX, startScroll: track.scrollLeft, moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 6) drag.moved = true;
    if (drag.moved) track.scrollLeft = drag.startScroll - delta;
  }
  function onPointerUp() {
    const moved = dragRef.current?.moved;
    dragRef.current = null;
    if (moved) {
      const suppress = (clickEvent: MouseEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      };
      window.addEventListener('click', suppress, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', suppress, { capture: true }), 50);
    }
  }

  const arrowClass = dark
    ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/50 bg-white/15 text-white backdrop-blur transition hover:bg-white/30 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
    : 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-violet-200 bg-white text-[#4c1d95] shadow-sm transition hover:border-[#7b2ff7] hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7b2ff7]';

  return (
    <div className="flex w-full items-center gap-2">
      <button type="button" onClick={() => slide(-1)} disabled={!canPrev} className={arrowClass} aria-label={`${label}: anterior`}>
        <ChevronLeft className="h-6 w-6" aria-hidden="true" />
      </button>
      <div
        ref={trackRef}
        onScroll={updateArrows}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="tablist"
        aria-label={label}
        className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      <button type="button" onClick={() => slide(1)} disabled={!canNext} className={arrowClass} aria-label={`${label}: próximo`}>
        <ChevronRight className="h-6 w-6" aria-hidden="true" />
      </button>
    </div>
  );
}
