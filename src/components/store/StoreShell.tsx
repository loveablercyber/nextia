import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, CircleHelp, Crown, Home, LayoutGrid, Menu, UserRound, X, Zap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getWhatsAppLink } from '../../utils/whatsapp';
import { readStoredSegmentSlug } from '../../data/storeCatalog';
import { storeDemoHref, useStoreSegments } from '../../hooks/useStoreProducts';

export type StoreNavKey = 'inicio' | 'servicos' | 'loja' | 'ajuda' | 'perfil';

const BOTTOM_NAV: { key: StoreNavKey; label: string; to: string; icon: typeof Home }[] = [
  { key: 'inicio', label: 'Início', to: '/', icon: Home },
  { key: 'servicos', label: 'Meus Serviços', to: '/painel/meus-servicos', icon: LayoutGrid },
  { key: 'loja', label: 'Minha Loja', to: '/loja', icon: Crown },
  { key: 'ajuda', label: 'Ajuda', to: '/ajuda', icon: CircleHelp },
  { key: 'perfil', label: 'Perfil', to: '/painel', icon: UserRound },
];

// Menu da loja (decisões do Antonio 22/12): sem página de planos e sem
// links para o site antigo — tudo vive dentro da loja/painel/ajuda.
// "Sites" abre os segmentos (dropdown no desktop, lista no mobile) e
// "Modelos Premium" fica ao lado de "Sites". Planos (Start/Pro/Business)
// NÃO são itens de menu: só dentro do serviço/contratação.
const PREMIUM_HREF = '/loja?categoria=Modelos%20Premium#modelos-premium';
const DESKTOP_LINKS_AFTER: [string, string][] = [
  ['Loja', '/loja'],
  ['Meus Serviços', '/painel/meus-servicos'],
  ['Ajuda', '/ajuda'],
];
const NAV_LINK_CLASS =
  'flex min-h-11 items-center rounded-full px-4 text-base font-bold text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

interface StoreShellProps {
  children: ReactNode;
  activeNav?: StoreNavKey;
  /** Esconde a navegação inferior (páginas com barra de CTA fixa, ex.: detalhe/pedido). */
  hideBottomNav?: boolean;
  /** Esconde o rodapé (detalhe do item usa folha própria). */
  hideFooter?: boolean;
}

export default function StoreShell({ children, activeNav, hideBottomNav = false, hideFooter = false }: StoreShellProps) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { segments } = useStoreSegments();
  const [sitesOpen, setSitesOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const sitesMenuRef = useRef<HTMLDivElement>(null);

  // Fecha os menus ao navegar, ao clicar fora e com Escape.
  useEffect(() => {
    setSitesOpen(false);
    setMobileOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!sitesOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (sitesMenuRef.current && !sitesMenuRef.current.contains(event.target as Node)) setSitesOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSitesOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sitesOpen]);
  const current: StoreNavKey =
    activeNav ||
    (pathname === '/' ? 'inicio' : pathname.startsWith('/loja') ? 'loja' : pathname === '/ajuda' ? 'ajuda' : pathname.startsWith('/painel') ? 'perfil' : 'loja');

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-clip bg-[#FBF9FF] font-sans text-[#1D0B3D]">
      {/* Nas páginas da loja, a Nia flutuante sobe acima da navegação inferior/CTAs no mobile (widget intacto). */}
      <style>{`@media (max-width: 1023px) { [data-visual-agent-widget] { bottom: calc(88px + env(safe-area-inset-bottom)) !important; } }`}</style>
      {/* Menu mobile aberto: a Nia sai da frente dos segmentos */}
      {mobileOpen && <style>{`[data-visual-agent-widget] { display: none !important; }`}</style>}
      {/* Header roxo full-bleed (100% da largura) */}
      <header className="relative z-50 w-full bg-gradient-to-r from-[#3b0a8f] via-[#6d28d9] to-[#9333ea] text-white">
        <div className="flex w-full items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-10">
          <Link to="/" className="flex min-h-11 items-center gap-2" aria-label="Nextia — início da loja">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <Zap className="h-6 w-6 text-white" aria-hidden="true" />
            </span>
            <span className="text-2xl font-black tracking-tight">Nextia</span>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Navegação da loja">
            <Link to="/" className={NAV_LINK_CLASS}>Início</Link>
            {/* Sites: dropdown com os segmentos (clique, não só passar o mouse) */}
            <div className="relative" ref={sitesMenuRef}>
              <button
                type="button"
                onClick={() => setSitesOpen((open) => !open)}
                aria-expanded={sitesOpen}
                aria-haspopup="true"
                className={NAV_LINK_CLASS}
              >
                Sites
                <ChevronDown className={`ml-1 h-5 w-5 transition ${sitesOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {sitesOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-72 rounded-3xl border border-violet-100 bg-white p-2 text-[#1D0B3D] shadow-2xl" role="menu" aria-label="Segmentos de sites">
                  <p className="px-3 pb-1 pt-2 text-sm font-black uppercase tracking-wide text-[#7b2ff7]">Site para o seu segmento</p>
                  {segments.map((segment) => (
                    <Link
                      key={segment.slug}
                      to={`/loja/segmentos/${segment.slug}`}
                      role="menuitem"
                      className="flex min-h-11 items-center rounded-2xl px-3 text-base font-bold text-slate-700 transition hover:bg-violet-50 hover:text-[#4c1d95]"
                    >
                      {segment.label}
                    </Link>
                  ))}
                  <Link
                    to="/loja?categoria=Sites"
                    role="menuitem"
                    className="mt-1 flex min-h-11 items-center rounded-2xl border-t border-violet-100 px-3 text-base font-black text-[#7b2ff7] transition hover:bg-violet-50"
                  >
                    Ver todos os sites
                  </Link>
                </div>
              )}
            </div>
            <Link to={PREMIUM_HREF} className={NAV_LINK_CLASS}>Modelos Premium</Link>
            {DESKTOP_LINKS_AFTER.map(([label, to]) => (
              <Link key={to} to={to} className={NAV_LINK_CLASS}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/40 text-white transition hover:bg-white/15 lg:hidden"
            >
              {mobileOpen ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
            </button>
            <Link
              to={storeDemoHref({ segmentSlug: readStoredSegmentSlug() })}
              className="hidden min-h-11 items-center rounded-full bg-white px-4 text-base font-black text-[#6d28d9] transition hover:bg-violet-50 sm:inline-flex"
            >
              Teste grátis 7 dias
            </Link>
            <Link
              to={user ? '/painel' : '/login'}
              className="inline-flex min-h-11 items-center rounded-full border border-white/40 px-4 text-base font-bold text-white transition hover:bg-white/15"
            >
              {user ? 'Meu painel' : 'Entrar'}
            </Link>
          </div>
        </div>
        {/* Menu mobile: Sites com os segmentos + Modelos Premium ao lado */}
        {mobileOpen && (
          <nav className="w-full border-t border-white/20 px-4 pb-5 pt-2 lg:hidden" aria-label="Menu da loja">
            <Link to="/" className="flex min-h-12 items-center rounded-2xl px-3 text-lg font-bold text-white hover:bg-white/15">Início</Link>
            <p className="px-3 pb-1 pt-3 text-sm font-black uppercase tracking-wide text-white/70">Sites por segmento</p>
            <div className="grid grid-cols-1 gap-1 min-[480px]:grid-cols-2">
              {segments.map((segment) => (
                <Link
                  key={segment.slug}
                  to={`/loja/segmentos/${segment.slug}`}
                  className="flex min-h-12 items-center rounded-2xl bg-white/10 px-3 text-base font-bold text-white transition hover:bg-white/20"
                >
                  {segment.label}
                </Link>
              ))}
            </div>
            <Link to="/loja?categoria=Sites" className="mt-2 flex min-h-12 items-center rounded-2xl px-3 text-lg font-black text-white hover:bg-white/15">
              Ver todos os sites
            </Link>
            <Link to={PREMIUM_HREF} className="flex min-h-12 items-center rounded-2xl px-3 text-lg font-black text-amber-200 hover:bg-white/15">
              Modelos Premium
            </Link>
            <Link to="/loja" className="flex min-h-12 items-center rounded-2xl px-3 text-lg font-bold text-white hover:bg-white/15">Loja</Link>
            <Link to="/painel/meus-servicos" className="flex min-h-12 items-center rounded-2xl px-3 text-lg font-bold text-white hover:bg-white/15">Meus Serviços</Link>
            <Link to="/ajuda" className="flex min-h-12 items-center rounded-2xl px-3 text-lg font-bold text-white hover:bg-white/15">Ajuda</Link>
          </nav>
        )}
      </header>

      {/* Conteúdo em largura total; padding inferior reserva espaço p/ navegação inferior e Nia */}
      <main className={`w-full flex-1 ${hideBottomNav ? '' : 'pb-24 lg:pb-10'}`}>{children}</main>

      {!hideFooter && (
        <footer className="w-full border-t border-violet-100 bg-white">
          <div className="grid w-full gap-8 px-4 py-10 sm:px-6 md:grid-cols-3 lg:px-10">
            <div>
              <p className="text-xl font-black text-[#2A1454]">Nextia</p>
              <p className="mt-2 max-w-sm text-base leading-6 text-slate-600">
                Sua loja de serviços prontos para o seu negócio: site que agenda sozinho, presença no Google e produtos para divulgar sua marca.
              </p>
            </div>
            <nav aria-label="Links institucionais">
              <p className="text-base font-black uppercase tracking-wide text-[#7b2ff7]">A Nextia</p>
              <ul className="mt-3 space-y-2 text-base font-semibold text-slate-700">
                <li><Link to="/loja" className="hover:text-[#7b2ff7]">Loja de serviços</Link></li>
                <li><Link to={storeDemoHref({ segmentSlug: readStoredSegmentSlug() })} className="hover:text-[#7b2ff7]">Teste grátis por 7 dias</Link></li>
                <li><Link to="/painel/meus-servicos" className="hover:text-[#7b2ff7]">Meus Serviços</Link></li>
                <li><Link to="/ajuda" className="hover:text-[#7b2ff7]">Ajuda</Link></li>
              </ul>
            </nav>
            <div>
              <p className="text-base font-black uppercase tracking-wide text-[#7b2ff7]">Fale com a gente</p>
              <ul className="mt-3 space-y-2 text-base font-semibold text-slate-700">
                <li>
                  <a href={getWhatsAppLink('geral')} target="_blank" rel="noreferrer" className="hover:text-[#7b2ff7]">
                    WhatsApp: (14) 99640-5496
                  </a>
                </li>
                <li><Link to="/termos" className="hover:text-[#7b2ff7]">Termos de uso</Link></li>
                <li><Link to="/privacidade" className="hover:text-[#7b2ff7]">Privacidade</Link></li>
              </ul>
            </div>
          </div>
        </footer>
      )}

      {/* Navegação inferior mobile — largura total */}
      {!hideBottomNav && (
        <nav
          className="fixed inset-x-0 bottom-0 z-40 w-full border-t border-violet-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
          aria-label="Navegação principal da loja"
        >
          <ul className="grid w-full grid-cols-5">
            {BOTTOM_NAV.map((entry) => {
              const Icon = entry.icon;
              const active = entry.key === current;
              return (
                <li key={entry.key}>
                  <Link
                    to={entry.to}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 text-[13px] font-bold ${active ? 'text-[#7b2ff7]' : 'text-slate-500'}`}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                    <span className="leading-tight">{entry.label}</span>
                    {active && <span className="h-1 w-8 rounded-full bg-[#7b2ff7]" aria-hidden="true" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
