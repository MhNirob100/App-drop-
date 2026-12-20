import React, { useState } from 'react';
import { ArrowUpRight, Download, ShieldCheck } from 'lucide-react';
import type { AppRecord, VersionRecord } from '../../types';
import { useApp } from '../../context/AppContext';
import { useAds } from '../../context/AdContext';
import { formatBytes } from '../../lib/downloadHelper';
import { GlassButton, GlassSurface } from '../common/GlassComponents';

interface AppCardProps {
  app: AppRecord;
  latestVersion: VersionRecord | null;
  downloadCount: number;
}

export function AppCard({ app, latestVersion, downloadCount }: AppCardProps) {
  const { navigateTo, downloadApk } = useApp();
  const { showInterstitialVideo } = useAds();
  const [imgError, setImgError] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const initials = app.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!latestVersion || downloading) return;
    showInterstitialVideo(() => {
      setDownloading(true);
      void downloadApk(app, latestVersion).finally(() => {
        setTimeout(() => setDownloading(false), 600);
      });
    });
  };

  return (
    <GlassSurface
      radius="card"
      className="p-5 flex flex-col gap-4 glass-pressable cursor-pointer group"
      onClick={() => navigateTo('app-details', app.id)}
      role="article"
    >
      <div className="flex items-start gap-4">
        <div className="w-16 h-16 rounded-[18px] overflow-hidden shrink-0 shadow-sm bg-[var(--lg-accent-start)]/15 flex items-center justify-center">
          {!imgError && app.iconPath ? (
            <img
              src={app.iconPath}
              alt={`${app.name} icon`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-lg font-extrabold text-[var(--lg-accent-start)]">{initials}</span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[18px] leading-[24px] font-bold text-[var(--lg-ink)] truncate group-hover:text-[var(--lg-accent-start)] transition-colors">
              {app.name}
            </h3>
            <ArrowUpRight
              className="w-4 h-4 shrink-0 text-[var(--lg-ink-muted)] group-hover:text-[var(--lg-accent-start)] transition-colors mt-1"
              strokeWidth={1.9}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[var(--lg-ink-muted)]">
            <span>{app.category}</span>
            {latestVersion && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">v{latestVersion.versionName}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatBytes(latestVersion.apkSizeBytes)}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <p className="text-[14px] leading-[21px] text-[var(--lg-ink-muted)] line-clamp-2 flex-1">
        {app.shortDescription}
      </p>

      <div className="pt-3 border-t border-[var(--lg-hairline)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--lg-success)] min-w-0 truncate">
          <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.9} />
          <span className="truncate">
            SHA-256 verified
            {downloadCount > 0 && (
              <span className="text-[var(--lg-ink-muted)] font-medium tabular-nums">
                {' '}· {downloadCount.toLocaleString()} downloads
              </span>
            )}
          </span>
        </div>

        <GlassButton
          size="sm"
          variant="primary"
          disabled={!latestVersion || downloading}
          onClick={handleDownload}
        >
          <Download className="w-3.5 h-3.5" strokeWidth={2} />
          {downloading ? 'Preparing…' : 'Get APK'}
        </GlassButton>
      </div>
    </GlassSurface>
  );
}
