import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/hooks/useAuth';
import { Badge, Button } from '../../shared/components';
import {
  Calendar,
  ClipboardList,
  LayoutDashboard,
  Users,
  LogOut,
  Menu,
  X,
  Shield,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../../shared/utils/formatters';

export function EmployeeLayout() {
  const { account, isLoading, signOut: authSignOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const modality = account?.modality ?? 'pilates';
  const controlItem = modality === 'karate'
    ? { path: '/employee/karate', label: 'Chamada Karatê', icon: ClipboardList, iconSrc: '/icones_new/estrela.png' }
    : modality === 'kick'
      ? { path: '/employee/kick', label: 'Chamada Kickbox', icon: ClipboardList, iconSrc: '/icones_new/estrela.png' }
      : null;
  const navItems = [
    { path: '/employee/overview', label: 'Visão Geral', icon: LayoutDashboard, iconSrc: '/icones_new/casa.png' },
    ...(modality === 'pilates' ? [{ path: '/employee/schedule', label: 'Minha Agenda', icon: Calendar, iconSrc: '/icones_new/cardapio.png' }] : []),
    { path: '/employee/students', label: 'Alunos', icon: Users, iconSrc: '/icones_new/usuario.png' },
    ...(controlItem ? [controlItem] : []),
  ];
  const modalityLabel = modality === 'karate' ? 'Karatê' : modality === 'kick' ? 'Kickbox' : 'Pilates';
  const modalityPage = controlItem?.path ?? '/employee/overview';
  const theme = modality === 'karate'
    ? {
        logo: 'bg-orange-100',
        active: 'bg-orange-50 text-orange-800',
        text: 'text-orange-700',
        header: 'border-t-4 border-t-orange-500',
        badge: 'bg-orange-100 text-orange-800',
      }
    : modality === 'kick'
      ? {
          logo: 'bg-red-100',
          active: 'bg-red-50 text-red-800',
          text: 'text-red-700',
          header: 'border-t-4 border-t-red-500',
          badge: 'bg-red-100 text-red-800',
        }
      : {
          logo: 'bg-teal-100',
          active: 'bg-teal-50 text-teal-800',
          text: 'text-teal-700',
          header: 'border-t-4 border-t-teal-500',
          badge: 'bg-teal-100 text-teal-800',
        };

  useEffect(() => {
    if (isLoading) return;
    if (!account) {
      navigate('/', { replace: true });
    } else if (account.role === 'admin') {
      navigate('/admin/dashboard', { replace: true });
    } else if (
      location.pathname !== '/employee/overview'
      && location.pathname !== '/employee/schedule'
      && location.pathname !== '/employee/students'
      && location.pathname !== modalityPage
    ) {
      navigate('/employee/overview', { replace: true });
    }
  }, [account, isLoading, location.pathname, modality, modalityPage, navigate]);

  const handleSignOut = () => {
    authSignOut();
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen bg-surface-50 flex" data-modality={modality}>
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
              className={cn('h-10 w-10 flex-shrink-0 rounded-xl bg-no-repeat', theme.logo)}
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
              <p className="text-xs text-surface-500">Professor</p>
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
          {navItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  isActive
                    ? theme.active
                    : 'text-surface-600 hover:bg-surface-100 hover:text-surface-900'
                )}
              >
                {'iconSrc' in item
                  ? <img src={item.iconSrc} alt="" className="h-5 w-5 flex-shrink-0 object-contain" />
                  : null}
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        {/* Footer da Sidebar */}
        <div className="p-4 border-t border-surface-200">
          <div className="flex items-center gap-3 px-3 py-2 mb-3">
            <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center">
              <Shield className="h-4 w-4 text-surface-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-surface-900 truncate">{account?.name}</p>
              <p className="text-xs text-surface-500">Professor</p>
              {modalityLabel && <p className={cn('text-xs font-medium', theme.text)}>{modalityLabel}</p>}
              <p className="text-xs text-primary-600">Comissão: {account?.commission_pct}%</p>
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
        <header className={cn('sticky top-0 z-30 bg-white border-b border-surface-200', theme.header)}>
          <div className="flex items-center justify-between h-16 px-4 lg:px-6">
            <button
              className="lg:hidden p-2 rounded-lg hover:bg-surface-100"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menu"
            >
              <Menu className="h-6 w-6" />
            </button>

            <div className="flex flex-1 items-center gap-3 lg:flex-none">
              <h2 className="text-lg font-semibold text-surface-900">
                {navItems.find((i) => location.pathname.startsWith(i.path))?.label || 'Agenda'}
              </h2>
              <span className={cn('rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide', theme.badge)}>
                {modalityLabel}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <Badge variant="warning" className="hidden sm:inline-flex">
                Versão de Teste
              </Badge>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}