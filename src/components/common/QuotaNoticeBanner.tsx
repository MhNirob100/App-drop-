import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GlassButton, GlassSurface } from './GlassComponents';

export function QuotaNoticeBanner() {
  const { quotaStatus, reconnectFirestore, isAdmin } = useApp();

  if (!quotaStatus.exceeded) return null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3">
      <GlassSurface
        radius="input"
        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-[var(--lg-warning)]/30"
      >
        <div className="flex items-center gap-3 text-[13px] text-[var(--lg-ink)] min-w-0">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--lg-warning)]" strokeWidth={1.9} />
          <p className="truncate">
            Cloud database daily quota reached ({quotaStatus.dayKey}). Running seamlessly on local and Express storage fallback.
          </p>
        </div>
        {isAdmin && (
          <GlassButton size="sm" variant="secondary" onClick={() => void reconnectFirestore()}>
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.9} />
            Reconnect
          </GlassButton>
        )}
      </GlassSurface>
    </div>
  );
}
