import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/hooks/useAuth';
import { Badge, Button } from '../../shared/components';
import {
  LayoutDashboard,
  ClipboardList,
  LogOut,
  Menu,
  X,
  Shield,
  ChevronDown,
  Users,
  Calendar,
  CreditCard,
  DollarSign,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../../shared/utils/formatters';

const navItems = [
  { path: '/admin/dashboard', label: 'Visão Geral', icon: LayoutDashboard, iconSrc: '/icones_new/casa.png' },
  { path: '/admin/accounts', label: 'Contas', icon: Shield, iconSrc: '/icones_new/usuario.png' },
];

const modalitySections = [
  {
    id: 'pilates',
    label: 'Pilates',
    path: '/admin/pilates',
    color: {
      active: 'bg-teal-50 text-teal-800',
      selected: 'bg-teal-100 text-teal-900',
      hover: 'hover:bg-teal-50 hover:text-teal-800',
      dot: 'bg-teal-500',
    },
    children: [
      { path: '/admin/pilates/overview', label: 'Visão Geral', icon: LayoutDashboard, iconSrc: '/icones_new/casa.png' },
      { path: '/admin/pilates/students', label: 'Alunos', icon: Users, iconSrc: '/icones_new/usuario.png' },
      { path: '/admin/pilates/schedule', label: 'Agenda', icon: Calendar, iconSrc: '/icones_new/cardapio.png' },
      { path: '/admin/pilates/finance', label: 'Financeiro', icon: CreditCard, iconSrc: '/icones_new/banco-dados.png' },
      { path: '/admin/pilates/prices', label: 'Valores', icon: DollarSign, iconSrc: '/icones_new/configuracoes.png' },
    ],
  },
  {
    id: 'karate',
    label: 'Karatê',
    path: '/admin/karate',
    color: {
      active: 'bg-orange-50 text-orange-800',
      selected: 'bg-orange-100 text-orange-900',
      hover: 'hover:bg-orange-50 hover:text-orange-800',
      dot: 'bg-orange-500',
    },
    children: [
      { path: '/admin/karate/overview', label: 'Visão Geral', icon: LayoutDashboard, iconSrc: '/icones_new/casa.png' },
      { path: '/admin/karate/students', label: 'Alunos', icon: Users, iconSrc: '/icones_new/usuario.png' },
      { path: '/admin/karate/finance', label: 'Financeiro', icon: CreditCard, iconSrc: '/icones_new/banco-dados.png' },
      { path: '/admin/karate/prices', label: 'Valores', icon: DollarSign, iconSrc: '/icones_new/configuracoes.png' },
    ],
  },
  {
    id: 'kickbox',
    label: 'Kickbox',
    path: '/admin/kickbox',
    color: {
      active: 'bg-red-50 text-red-800',
      selected: 'bg-red-100 text-red-900',
      hover: 'hover:bg-red-50 hover:text-red-800',
      dot: 'bg-red-500',
    },
    children: [
      { path: '/admin/kickbox/overview', label: 'Visão Geral', icon: LayoutDashboard, iconSrc: '/icones_new/casa.png' },
      { path: '/admin/kickbox/students', label: 'Alunos', icon: Users, iconSrc: '/icones_new/usuario.png' },
      { path: '/admin/kickbox/finance', label: 'Financeiro', icon: CreditCard, iconSrc: '/icones_new/banco-dados.png' },
      { path: '/admin/kickbox/prices', label: 'Valores', icon: DollarSign, iconSrc: '/icones_new/configuracoes.png' },
    ],
  },
] as const;

export function AdminLayout() {
  const { account, isLoading, signOut: authSignOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    pilates: location.pathname.startsWith('/admin/pilates'),
    karate: location.pathname.startsWith('/admin/karate'),
    kickbox: location.pathname.startsWith('/admin/kickbox'),
  });

  useEffect(() => {
    if (isLoading) return;
    if (!account) {
      navigate('/', { replace: true });
    } else if (account.role !== 'admin') {
      navigate('/employee/schedule', { replace: true });
    }
  }, [account, isLoading, navigate]);

  const handleSignOut = () => {
    authSignOut();
    navigate('/', { replace: true });
  };

  const activeSection = modalitySections.find((section) => location.pathname.startsWith(section.path));
  const activeSubItem = activeSection?.children.find((item) => item.path === location.pathname);
  const pageTitle = activeSubItem
    ? activeSubItem.label
    : activeSection
      ? activeSection.label
    : navItems.find((item) => item.path === location.pathname)?.label ?? 'Visão Geral';

  return (
    <div className="min-h-screen bg-surface-50 flex">
      {/* Sidebar Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white border-r border-surface-200',
          'transform transition-transform duration-200 ease-in-out',
          'flex flex-col',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Header da Sidebar */}
        <div className="p-4 border-b border-surface-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                'h-10 w-10 flex-shrink-0 rounded-xl bg-no-repeat',
                activeSection?.id === 'pilates'
                  ? 'bg-teal-100'
                  : activeSection?.id === 'karate'
                    ? 'bg-orange-100'
                    : activeSection?.id === 'kickbox'
                      ? 'bg-red-100'
                      : 'bg-primary-100'
              )}
              role="img"
              aria-label="Logo PowerStudio"
              style={{
                backgroundImage: "url('/icons/logo.jpg')",
                backgroundSize: '700% 700%',
                backgroundPosition: '14% center',
              }}
            />
            <div>
              <h1 className="font-bold text-surface-900">PowerStudio</h1>
              <p className="text-xs text-surface-500">Administrador</p>
            </div>
          </div>
          <button
            className="lg:hidden p-2 rounded-lg hover:bg-surface-100"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navegação */}
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto" aria-label="Navegação principal">
          {modalitySections.map((section) => {
            const isActive = location.pathname.startsWith(section.path);
            const isExpanded = expandedSections[section.id];
            return (
              <div key={section.id}>
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={`${section.id}-submenu`}
                  onClick={() => setExpandedSections((sections) => ({
                    ...sections,
                    [section.id]: !sections[section.id],
                  }))}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors',
                    isActive ? section.color.active : 'text-surface-700 hover:bg-surface-100'
                  )}
                >
                  <ClipboardList className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                  <span className="flex-1">{section.label}</span>
                  {isActive && <span className={`h-2 w-2 rounded-full ${section.color.dot}`} />}
                  <ChevronDown
                    className={cn('h-4 w-4 transition-transform', isExpanded && 'rotate-180')}
                    aria-hidden="true"
                  />
                </button>
                {isExpanded && (
                  <div id={`${section.id}-submenu`} className="ml-4 mt-1 space-y-1 border-l border-surface-200 pl-3">
                    {section.children.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          onClick={() => setSidebarOpen(false)}
                          className={({ isActive: childActive }) =>
                            cn(
                              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                              childActive
                                ? section.color.selected
                                : `text-surface-600 ${section.color.hover}`
                            )
                          }
                        >
                          {'iconSrc' in item
                            ? <img src={item.iconSrc} alt="" className="h-4 w-4 flex-shrink-0 object-contain" />
                            : <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />}
                          {item.label}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          <div className="my-3 border-t border-surface-100" />

          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-surface-600 hover:bg-surface-100 hover:text-surface-900'
                )
              }
            >
              <img src={item.iconSrc} alt="" className="h-5 w-5 flex-shrink-0 object-contain" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Footer da Sidebar */}
        <div className="p-4 border-t border-surface-200">
          <div className="flex items-center gap-3 px-3 py-2 mb-3">
            <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center">
              <Shield className="h-4 w-4 text-surface-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-surface-900 truncate">{account?.name}</p>
              <p className="text-xs text-surface-500">Administrador</p>
            </div>
          </div>
          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={handleSignOut}
          >
            <LogOut className="h-5 w-5" />
            Sair
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:ml-0">
        {/* Top Bar */}
        <header
          className={cn(
            'sticky top-0 z-30 bg-white border-b border-surface-200',
            activeSection?.id === 'pilates' && 'border-t-4 border-t-teal-500',
            activeSection?.id === 'karate' && 'border-t-4 border-t-orange-500',
            activeSection?.id === 'kickbox' && 'border-t-4 border-t-red-500',
          )}
        >
          <div className="flex items-center justify-between h-16 px-4 lg:px-6">
            <button
              className="lg:hidden p-2 rounded-lg hover:bg-surface-100"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menu"
            >
              <Menu className="h-6 w-6" />
            </button>

            <div className="flex-1 lg:flex-none">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold text-surface-900">{pageTitle}</h2>
                {activeSection && (
                  <span
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide',
                      activeSection.id === 'pilates'
                        ? 'bg-teal-100 text-teal-800'
                        : activeSection.id === 'karate'
                          ? 'bg-orange-100 text-orange-800'
                          : 'bg-red-100 text-red-800',
                    )}
                    aria-label={`Área ${activeSection.label}`}
                  >
                    {activeSection.label}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4">
              {/* Badge de versão de teste */}
              <Badge variant="warning" className="hidden sm:inline-flex">
                Versão de Teste
              </Badge>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main
          className="flex-1 p-4 lg:p-6 overflow-y-auto"
          data-modality={activeSection?.id}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}