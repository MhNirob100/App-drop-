import React from 'react';
import { useApp } from '../../context/AppContext';
import type { RouteName } from '../../types';

const FOOTER_LINKS: Array<{ label: string; route: RouteName }> = [
  { label: 'Install Guide', route: 'install-guide' },
  { label: 'About', route: 'about' },
  { label: 'Privacy', route: 'privacy' },
  { label: 'Terms', route: 'terms' },
  { label: 'Contact', route: 'contact' },
];

export function Footer() {
  const { navigateTo, isAdmin } = useApp();

  return (
    <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10">
      <div className="border-t border-[var(--lg-hairline)] pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[var(--lg-ink-muted)]">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[var(--lg-ink)]">AppDrop</span>
          <span aria-hidden="true">·</span>
          <span>Direct Android APK Distribution</span>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-5" aria-label="Footer navigation">
          {FOOTER_LINKS.map((item) => (
            <button
              key={item.route}
              type="button"
              onClick={() => navigateTo(item.route)}
              className="font-medium hover:text-[var(--lg-ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => navigateTo(isAdmin ? 'admin-dashboard' : 'admin-login')}
            className="font-medium hover:text-[var(--lg-ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Portal
          </button>
        </nav>

        <p className="tabular-nums">© {new Date().getFullYear()} AppDrop</p>
      </div>
    </footer>
  );
}
