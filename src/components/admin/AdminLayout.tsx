import React from 'react';
import {
  Activity,
  BarChart3,
  HardDrive,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { RouteName } from '../../types';
import { GlassButton, GlassSurface } from '../common/GlassComponents';

interface NavEntry {
  route: RouteName;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const ADMIN_NAV: NavEntry[] = [
  { route: 'admin-dashboard', label: 'Overview', icon: LayoutDashboard },
  { route: 'admin-apps', label: 'Apps', icon: Package },
  { route: 'admin-upload', label: 'Upload APK', icon: Upload },
  { route: 'admin-versions', label: 'Versions', icon: History },
  { route: 'admin-analytics', label: 'Analytics', icon: BarChart3 },
  { route: 'admin-storage', label: 'Storage', icon: HardDrive },
  { route: 'admin-activity', label: 'Activity', icon: Activity },
  { route: 'admin-settings', label: 'Settings', icon: Settings },
];

export function AdminLayout({
  activeRoute,
  title,
  subtitle,
  actions,
  children,
}: {
  activeRoute: RouteName;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { navigateTo, user, signOutAdmin } = useApp();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-14 flex flex-col md:flex-row gap-6">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden md:block w-64 shrink-0">
        <GlassSurface radius="card" className="sticky top-24 p-4 flex flex-col gap-1">
          <div className="px-3 pt-1 pb-3 border-b border-[var(--lg-hairline)] mb-2">
            <p className="text-[12px] font-semibold text-[var(--lg-ink-muted)]">Signed in as</p>
            <p className="text-[14px] font-bold text-[var(--lg-ink)] truncate">{user?.email}</p>
          </div>

          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => navigateTo(item.route)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[16px] text-[14px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'glass-accent-bg'
                    : 'text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)] hover:bg-[var(--lg-surface-subtle)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.9} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="pt-3 mt-2 border-t border-[var(--lg-hairline)]">
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[16px] text-[14px] font-semibold text-[var(--lg-error)] hover:bg-[var(--lg-error-bg)] cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.9} />
              <span>Sign Out</span>
            </button>
          </div>
        </GlassSurface>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col gap-6">
        {/* Top Floating Header + Mobile Nav Strip */}
        <GlassSurface variant="floating" radius="card" className="p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[var(--lg-ink-muted)]">
                Portal / {title}
              </div>
              <h1 className="text-[24px] font-extrabold text-[var(--lg-ink)] truncate mt-0.5">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[14px] text-[var(--lg-ink-muted)] mt-0.5">{subtitle}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {actions}
              <GlassButton
                size="sm"
                variant="secondary"
                className="md:hidden"
                onClick={() => void signOutAdmin()}
              >
                <LogOut className="w-4 h-4" />
              </GlassButton>
            </div>
          </div>

          <nav
            className="md:hidden mt-4 pt-3 border-t border-[var(--lg-hairline)] flex items-center gap-2 overflow-x-auto no-scrollbar"
            aria-label="Admin sections"
          >
            {ADMIN_NAV.map((item) => {
              const active = activeRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => navigateTo(item.route)}
                  className={`px-3.5 py-2 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'glass-accent-bg'
                      : 'bg-[var(--lg-surface-subtle)] text-[var(--lg-ink-muted)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </GlassSurface>

        {children}
      </div>
    </div>
  );
}
