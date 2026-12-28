import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowLeftRight,
  BarChart3,
  Bot,
  Briefcase,
  ChevronRight,
  FileText,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { healthApi } from '@/services/api';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'WORKSPACE',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
      { to: '/accounts', label: 'Accounts', icon: Landmark },
      { to: '/network', label: 'Graph Explorer', icon: Network },
      { to: '/risk-analytics', label: 'Risk Analytics', icon: BarChart3 },
    ],
  },
  {
    title: 'INVESTIGATION',
    items: [
      { to: '/alerts', label: 'Alerts', icon: AlertOctagon },
      { to: '/investigations', label: 'Investigations', icon: Briefcase },
      { to: '/copilot', label: 'AI Copilot', icon: Bot },
      { to: '/reports', label: 'Reports', icon: FileText },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { to: '/import', label: 'Data Import', icon: Upload },
      { to: '/audit-logs', label: 'Audit Logs', icon: Shield, adminOnly: true },
      { to: '/users', label: 'User Management', icon: Users, adminOnly: true },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Investigation Overview',
  '/transactions': 'Transactions',
  '/accounts': 'Account Intelligence',
  '/network': 'Graph Explorer',
  '/risk-analytics': 'Risk Analytics',
  '/alerts': 'Suspicious Alerts',
  '/investigations': 'Investigations',
  '/copilot': 'AI Investigation Copilot',
  '/reports': 'Reports',
  '/import': 'Data Import',
  '/audit-logs': 'Audit Logs',
  '/users': 'User Management',
};

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [healthStatus, setHealthStatus] = useState<'ok' | 'degraded' | 'checking'>('checking');

  useEffect(() => {
    let active = true;
    healthApi
      .check()
      .then((res) => {
        if (active) setHealthStatus(res.status === 'ok' ? 'ok' : 'degraded');
      })
      .catch(() => {
        if (active) setHealthStatus('degraded');
      });
    return () => {
      active = false;
    };
  }, []);

  const currentTitle = useMemo(() => {
    return ROUTE_TITLES[location.pathname] || 'TraceX';
  }, [location.pathname]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalQuery.trim();
    if (!q) return;
    navigate(`/transactions?search=${encodeURIComponent(q)}`);
    setGlobalQuery('');
  };

  const initials = useMemo(() => {
    const parts = (user?.full_name || 'TX').split(' ');
    return parts
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();
  }, [user?.full_name]);

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex overflow-x-hidden">
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky lg:top-0 lg:h-screen inset-y-0 left-0 z-40 bg-sidebar border-r border-border flex flex-col transition-all duration-200 shrink-0 ${
          collapsed ? 'lg:w-[68px]' : 'lg:w-[232px]'
        } ${mobileOpen ? 'translate-x-0 w-[232px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-border-subtle">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 text-olive"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="6" cy="6" r="2.5" />
                <circle cx="18" cy="6" r="2.5" />
                <circle cx="12" cy="18" r="2.5" />
                <path d="M8.2 7.2L15.8 7.2M7.3 8.1L10.8 15.6M16.7 8.1L13.2 15.6" />
              </svg>
            </div>
            {!collapsed && (
              <div className="leading-tight truncate">
                <span className="font-semibold text-[15px] tracking-tight text-ink-primary block">
                  TraceX
                </span>
                <span className="text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                  AML Intelligence
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            className="lg:hidden text-ink-muted hover:text-ink-primary"
            onClick={() => setMobileOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav aria-label="Primary" className="flex-1 px-2.5 py-3 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.adminOnly || user?.role === 'ADMIN'
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title}>
                {!collapsed && (
                  <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    {group.title}
                  </p>
                )}
                <div className="space-y-0.5">
                  {visibleItems.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      title={collapsed ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition duration-150 ${
                          collapsed ? 'justify-center' : ''
                        } ${
                          isActive
                            ? 'bg-olive-deep text-ink-primary border border-olive/30'
                            : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-hover border border-transparent'
                        }`
                      }
                    >
                      <item.icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom User & Collapse */}
        <div className="p-2.5 border-t border-border-subtle space-y-2">
          {!collapsed && (
            <div className="px-2.5 py-2 rounded-lg bg-surface border border-border-subtle flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full bg-olive-deep border border-olive/30 flex items-center justify-center text-[11px] font-semibold text-olive shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-ink-primary truncate">{user?.full_name}</p>
                <p className="text-[10px] text-ink-muted uppercase tracking-wider">{user?.role}</p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              aria-label="Sign Out"
              className="flex-1 flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] text-ink-secondary hover:text-risk-critical hover:bg-surface-alert border border-border-subtle transition duration-150"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-hover border border-border-subtle transition duration-150"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 sticky top-0 z-20 bg-canvas/95 backdrop-blur border-b border-border-subtle px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              className="lg:hidden text-ink-secondary hover:text-ink-primary"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12px] truncate">
              <span className="text-ink-muted hidden sm:inline">TraceX</span>
              <ChevronRight className="w-3.5 h-3.5 text-ink-muted hidden sm:inline" />
              <span className="text-ink-primary font-medium truncate">{currentTitle}</span>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleGlobalSearch} className="hidden md:block relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-2.5" />
              <input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search tx ID or account..."
                aria-label="Global transaction or account search"
                className="input-fintech pl-8 py-1.5 w-56 text-[12px]"
              />
            </form>

            <div
              title={`Backend API: ${healthStatus}`}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface border border-border-subtle text-[11px] text-ink-secondary"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  healthStatus === 'ok'
                    ? 'bg-risk-success'
                    : healthStatus === 'degraded'
                    ? 'bg-risk-high'
                    : 'bg-ink-muted'
                }`}
              />
              <span>{healthStatus === 'ok' ? 'API Connected' : healthStatus === 'degraded' ? 'API Degraded' : 'Checking'}</span>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto page-fade">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
