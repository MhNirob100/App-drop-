import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { RouteName } from '../../types';
import { GlassIconButton, GlassSurface } from '../common/GlassComponents';

const NAV_ITEMS: Array<{ label: string; route: RouteName }> = [
  { label: 'Catalog', route: 'home' },
  { label: 'Categories', route: 'categories' },
  { label: 'Install Guide', route: 'install-guide' },
  { label: 'About', route: 'about' },
];

export function Navbar() {
  const { currentRoute, navigateTo, theme, toggleTheme } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (route: RouteName) => {
    setMobileOpen(false);
    navigateTo(route);
  };

  return (
    <header className="sticky top-3 z-40 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <GlassSurface
        variant="floating"
        radius="capsule"
        className="h-16 sm:h-[72px] px-4 sm:px-6 flex items-center justify-between gap-6"
      >
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="text-xl font-extrabold tracking-tight text-[var(--lg-ink)] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
        >
          <span
            aria-hidden="true"
            className="inline-flex w-8 h-8 rounded-[10px] items-center justify-center glass-accent-bg text-[14px] font-extrabold"
          >
            A
          </span>
          <span>AppDrop</span>
        </button>

        {/* Zone 2: Clean single-line nav links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active =
              currentRoute === item.route ||
              (item.route === 'home' && currentRoute === 'app-details');
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors pb-0.5 ${
                  active
                    ? 'text-[var(--lg-accent-start)] border-b-2 border-[var(--lg-accent-start)]'
                    : 'text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)] border-b-2 border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme toggle & mobile menu */}
        <div className="flex items-center gap-2.5 shrink-0">
          <GlassIconButton
            label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
            className="w-11 h-11 min-w-[44px] min-h-[44px]"
          >
            {theme === 'dark' ? (
              <Sun className="w-[18px] h-[18px]" strokeWidth={1.9} />
            ) : (
              <Moon className="w-[18px] h-[18px]" strokeWidth={1.9} />
            )}
          </GlassIconButton>

          <GlassIconButton
            label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden w-11 h-11 min-w-[44px] min-h-[44px]"
          >
            {mobileOpen ? (
              <X className="w-[18px] h-[18px]" strokeWidth={1.9} />
            ) : (
              <Menu className="w-[18px] h-[18px]" strokeWidth={1.9} />
            )}
          </GlassIconButton>
        </div>
      </GlassSurface>

      {mobileOpen && (
        <GlassSurface
          variant="dialog"
          radius="card"
          className="md:hidden mt-2 p-4 flex flex-col gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`w-full text-left px-4 py-3 rounded-[16px] text-[15px] font-semibold cursor-pointer ${
                  active
                    ? 'glass-accent-bg'
                    : 'text-[var(--lg-ink)] hover:bg-[var(--lg-surface-subtle)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </GlassSurface>
      )}
    </header>
  );
}
