import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, MessageSquare, CreditCard,
  Zap, Menu, ChevronRight, Bell, ExternalLink,
  FileText, Briefcase, HelpCircle, UserCog, Database, BarChart3, ChevronDown, Settings, Workflow, Bot, KeyRound, ClipboardList, Sparkles,
  ShoppingBag, Truck, Camera
} from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { hasPermission, roleLabel, type PermissionKey } from '../../config/permissions';

interface AdminLayoutProps {
  children: React.ReactNode;
  title?: string;
}

interface NavItem {
  to: string;
  icon: React.ElementType;
  label: string;
  exact?: boolean;
  permission?: PermissionKey | 'admin.full';
}

const essentialNavItems: NavItem[] = [
  { to: '/admin', icon: LayoutDashboard, label: 'Visão Geral', exact: true },
  { to: '/admin/crm/leads', icon: Users, label: 'Leads' },
  { to: '/admin/orcamentos', icon: FileText, label: 'Orçamentos (Quotes)' },
  { to: '/admin/pedidos', icon: Briefcase, label: 'Pedidos e Assinaturas' },
  { to: '/admin/clientes', icon: Users, label: 'Gerenciar Clientes' },
  { to: '/admin/suporte', icon: HelpCircle, label: 'Suporte / Tickets', permission: 'support.view' },
  { to: '/admin/ordens-servico', icon: ClipboardList, label: 'Ordens de Serviço', permission: 'support.view' },
  { to: '/admin/pagamentos', icon: CreditCard, label: 'Financeiro / Faturas', permission: 'finance.view' },
];

const moreToolsNavItems: NavItem[] = [
  { to: '/admin/loja/produtos', icon: ShoppingBag, label: 'Catálogo da Loja' },
  { to: '/admin/loja/pedidos-fornecedor', icon: Truck, label: 'Pedidos de Fornecedor' },
  { to: '/admin/loja/servicos-proprios', icon: Sparkles, label: 'Serviços Próprios (Fiverr)' },
  { to: '/admin/loja/producao-servicos', icon: ClipboardList, label: 'Produção de Serviços' },
  { to: '/admin/loja/segmentos', icon: LayoutDashboard, label: 'Segmentos da Loja' },
  { to: '/admin/loja/modelos', icon: FileText, label: 'Modelos da Loja' },
  { to: '/admin/loja/addons', icon: Zap, label: 'Add-ons da Loja' },
  { to: '/admin/loja/relatorios', icon: BarChart3, label: 'Relatórios da Loja' },
  { to: '/admin/loja-virtual', icon: BarChart3, label: 'Loja Virtual (taxas e saques)' },
  { to: '/admin/loja/modelos-premium', icon: BarChart3, label: 'Modelos Premium (licenças)' },
  { to: '/admin/loja/dominios', icon: BarChart3, label: 'Domínios dos clientes' },
  { to: '/admin/catalogo', icon: FileText, label: 'Catálogo Comercial' },
  { to: '/admin/planos', icon: CreditCard, label: 'Planos Digitais' },
  { to: '/admin/modelos', icon: FileText, label: 'Modelos de Sites' },
  { to: '/admin/crm/opportunities', icon: Zap, label: 'Oportunidades' },
  { to: '/admin/projetos', icon: Briefcase, label: 'Gerenciar Projetos' },
  { to: '/admin/solicitacoes', icon: MessageSquare, label: 'Solicitações' },
  { to: '/admin/usuarios/novo', icon: UserCog, label: 'Cadastrar Usuário' },
  { to: '/admin/permissoes', icon: KeyRound, label: 'Permissões de Usuários' },
  { to: '/admin/servicos-tecnicos', icon: Briefcase, label: 'Serviços Técnicos' },
  { to: '/admin/tecnicos', icon: UserCog, label: 'Técnicos' },
  { to: '/admin/automacoes', icon: Workflow, label: 'Automações', exact: true },
  { to: '/admin/automacoes/execucoes', icon: BarChart3, label: 'Execuções e erros' },
  { to: '/admin/whatsapp', icon: MessageSquare, label: 'WhatsApp e Marketing' },
  { to: '/admin/instagram', icon: Camera, label: 'Instagram e Messenger' },
  { to: '/admin/ia', icon: Bot, label: 'Inteligência Artificial' },
  { to: '/admin/servicos-contratados', icon: Briefcase, label: 'Serviços Contratados' },
  { to: '/admin/dominios', icon: Database, label: 'Gestor de Domínios' },
  { to: '/admin/backup', icon: Database, label: 'Backup & Restauração' },
];

const MORE_TOOLS_SESSION_KEY = 'nextia-admin-more-tools-open';

export default function AdminLayout({ children, title }: AdminLayoutProps) {
  const { user, logout } = useAuth();
  const { notifications, unreadCount, markAllAsRead, deleteNotification } = useNotification();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const visibleEssentialNavItems = essentialNavItems.filter((item) =>
    hasPermission(user, item.permission || 'admin.full')
  );
  const visibleMoreToolsNavItems = moreToolsNavItems.filter((item) =>
    hasPermission(user, item.permission || 'admin.full')
  );

  const matchesRoute = (to: string, exact?: boolean) => {
    if (exact) return location.pathname === to;
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  const isMoreToolsRoute = visibleMoreToolsNavItems.some((item) => matchesRoute(item.to, item.exact));

  const [moreToolsOpen, setMoreToolsOpen] = useState<boolean>(() => {
    if (isMoreToolsRoute) return true;
    try {
      return window.sessionStorage.getItem(MORE_TOOLS_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!isMoreToolsRoute) return;
    setMoreToolsOpen(true);
    try {
      window.sessionStorage.setItem(MORE_TOOLS_SESSION_KEY, 'true');
    } catch {
      // Session storage is only a convenience for remembering the menu state.
    }
  }, [isMoreToolsRoute, location.pathname]);

  const toggleMoreTools = () => {
    setMoreToolsOpen((current) => {
      const next = !current;
      try {
        window.sessionStorage.setItem(MORE_TOOLS_SESSION_KEY, String(next));
      } catch {
        // Session storage is only a convenience for remembering the menu state.
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const isActive = (to: string, exact?: boolean) => matchesRoute(to, exact);

  const renderNavItem = ({ to, icon: Icon, label, exact }: NavItem) => {
    const active = isActive(to, exact);
    return (
      <Link
        key={to}
        to={to}
        onClick={() => setMobileOpen(false)}
        className={clsx(
          'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200',
          active
            ? 'bg-gradient-to-r from-[#7c3aed]/20 to-[#db2777]/20 border-l-4 border-pink-500 text-white'
            : 'text-gray-400 hover:bg-gray-800 hover:text-white'
        )}
      >
        <Icon className="w-4 h-4 flex-shrink-0" />
        <span>{label}</span>
        {active && <ChevronRight className="w-3.5 h-3.5 ml-auto text-pink-500" />}
      </Link>
    );
  };

  const sidebar = (
    <aside className="flex flex-col h-full bg-[#111827] text-white">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-5 border-b border-gray-800">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#7c3aed] to-[#db2777] flex items-center justify-center flex-shrink-0">
          <Zap className="w-4 h-4 text-white" />
        </div>
        <span className="text-xl font-black text-white">Nextia</span>
        <span className="ml-auto text-[10px] font-bold text-white bg-pink-600 px-2 py-0.5 rounded-full">
          {user ? roleLabel(user.role) : 'Equipe'}
        </span>
      </div>

      {/* User card */}
      <div className="px-4 py-4 border-b border-gray-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#7c3aed] to-[#db2777] flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
            {user?.avatarInitials || 'AD'}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">{user?.name || 'Administrador'}</div>
            <div className="text-xs text-gray-400 truncate">{user?.email || 'admin@nextia.com.br'}</div>
          </div>
        </div>
      </div>

      {/* Essential navigation, with less frequent tools grouped below. */}
      <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
        <div className="space-y-1">
          {visibleEssentialNavItems.map(renderNavItem)}
        </div>

        {visibleMoreToolsNavItems.length > 0 && (
          <div className="space-y-1 border-t border-gray-800 pt-3">
            <button
              type="button"
              onClick={toggleMoreTools}
              aria-expanded={moreToolsOpen}
              className="flex items-center gap-3 w-full px-3 py-2 rounded-xl text-sm font-semibold text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
            >
              <Settings className="w-4 h-4 flex-shrink-0" />
              <span>Mais ferramentas</span>
              <ChevronDown
                className={clsx(
                  'w-4 h-4 ml-auto transition-transform duration-200',
                  !moreToolsOpen && '-rotate-90'
                )}
              />
            </button>
            {moreToolsOpen && (
              <div className="space-y-1">
                {visibleMoreToolsNavItems.map(renderNavItem)}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-gray-800 space-y-1">
        <Link
          to="/"
          className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          <span>Voltar ao Site</span>
        </Link>
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-3 py-2 w-full rounded-xl text-sm text-red-400 hover:bg-red-950/40 hover:text-red-300 transition-colors"
        >
          <Zap className="w-4 h-4 rotate-180" />
          <span>Sair</span>
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-[#0d1117] flex text-gray-100">
      {/* Desktop Sidebar */}
      <div className="hidden lg:block w-64 flex-shrink-0 border-r border-gray-800">
        {sidebar}
      </div>

      {/* Mobile Overlay Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-xs flex-1 z-10">
            {sidebar}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-50 text-slate-900">
        {/* Topbar */}
        <header className="h-16 border-b border-gray-800 bg-[#111827] px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-bold text-white truncate">{title || 'Painel de Administração'}</h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="p-2 rounded-xl text-gray-400 hover:bg-gray-800 hover:text-white transition-colors relative"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-pink-500 rounded-full animate-pulse" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#161e2e] border border-gray-800 rounded-2xl shadow-2xl z-50 overflow-hidden">
                  <div className="p-4 border-b border-gray-800 flex items-center justify-between">
                    <span className="font-bold text-sm text-white">Notificações</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllAsRead} className="text-xs text-pink-400 hover:underline">
                        Marcar todas como lidas
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-gray-800">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-gray-400 text-center">Nenhuma notificação</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={clsx('p-3 text-xs flex justify-between gap-2', !n.read && 'bg-purple-950/20')}>
                          <div>
                            <div className="font-bold text-gray-200">{n.title}</div>
                            <div className="text-gray-400 mt-0.5">{n.message}</div>
                          </div>
                          <button onClick={() => deleteNotification(n.id)} className="text-gray-500 hover:text-gray-300">
                            ×
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Admin Tag */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-800 border border-gray-700 text-xs font-bold text-gray-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              Modo {user ? roleLabel(user.role) : 'Equipe'}
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
