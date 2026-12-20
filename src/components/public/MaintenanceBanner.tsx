import React from 'react';
import { Wrench } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GlassSurface } from '../common/GlassComponents';

export function MaintenanceBanner() {
  const { systemConfig, isAdmin } = useApp();

  if (!systemConfig.maintenanceMode) return null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
      <GlassSurface
        radius="input"
        className="px-5 py-3.5 flex items-center gap-3 border-[var(--lg-warning)]/30"
      >
        <div className="w-9 h-9 rounded-full bg-[var(--lg-warning-bg)] text-[var(--lg-warning)] flex items-center justify-center shrink-0">
          <Wrench className="w-4 h-4" strokeWidth={1.9} />
        </div>
        <div className="text-[14px] text-[var(--lg-ink)] min-w-0">
          <span className="font-bold">Maintenance Notice</span>
          <span className="mx-2 text-[var(--lg-ink-muted)]" aria-hidden="true">·</span>
          <span className="text-[var(--lg-ink-muted)]">{systemConfig.maintenanceMessage}</span>
          {isAdmin && (
            <span className="ml-2 font-semibold text-[var(--lg-warning)]">
              (Admin access active)
            </span>
          )}
        </div>
      </GlassSurface>
    </div>
  );
}
