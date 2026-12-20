import React, { useMemo } from 'react';
import { BarChart3, HardDrive, History, Package, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeDownloadAggregates } from '../../lib/analyticsTracker';
import { formatBytes } from '../../lib/downloadHelper';
import { isFirebaseConfigured } from '../../lib/firebase';
import { GlassButton, GlassSurface, GlassTag } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function AdminDashboard() {
  const { apps, versions, downloadStats, auditLogs, backendStatus, navigateTo } = useApp();

  const stats = useMemo(() => {
    const publishedApps = apps.filter((a) => a.status === 'published').length;
    const totalBytes = versions.reduce((sum, v) => sum + (v.apkSizeBytes || 0), 0);
    const downloads = computeDownloadAggregates(downloadStats).totalDownloads;
    return { publishedApps, totalApps: apps.length, totalVersions: versions.length, totalBytes, downloads };
  }, [apps, downloadStats, versions]);

  return (
    <AdminLayout
      activeRoute="admin-dashboard"
      title="Overview"
      subtitle="Manage Android packages, inspect checksums, and monitor release activity."
      actions={
        <GlassButton size="sm" variant="primary" onClick={() => navigateTo('admin-upload')}>
          <Upload className="w-4 h-4" strokeWidth={2} />
          Upload APK
        </GlassButton>
      }
    >
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Published apps', value: stats.publishedApps.toString(), sub: `${stats.totalApps} total`, icon: Package },
          { label: 'Total versions', value: stats.totalVersions.toString(), sub: 'Rollback ready', icon: History },
          { label: 'Downloads', value: stats.downloads.toLocaleString(), sub: 'All time', icon: BarChart3 },
          { label: 'Package storage', value: formatBytes(stats.totalBytes), sub: 'Tracked APKs', icon: HardDrive },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <GlassSurface key={kpi.label} radius="card" className="p-5">
              <div className="flex items-center justify-between text-[var(--lg-ink-muted)]">
                <span className="text-[13px] font-semibold">{kpi.label}</span>
                <Icon className="w-4 h-4" strokeWidth={1.9} />
              </div>
              <div className="mt-3 text-[28px] font-extrabold text-[var(--lg-ink)] tabular-nums leading-none">
                {kpi.value}
              </div>
              <div className="mt-1.5 text-[12px] text-[var(--lg-ink-muted)]">{kpi.sub}</div>
            </GlassSurface>
          );
        })}
      </div>

      {/* Persistence Tiers Summary */}
      <GlassSurface radius="card" className="p-6">
        <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Active persistence tiers</h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px]">
          <div className="p-4 rounded-[18px] bg-[var(--lg-surface-subtle)] border border-[var(--lg-glass-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--lg-ink)]">Browser Cache</span>
              <GlassTag tone="success">Ready</GlassTag>
            </div>
            <p className="mt-1.5 text-[var(--lg-ink-muted)]">
              IndexedDB and Cache API store uploaded APKs for instant offline inspection and downloads.
            </p>
          </div>

          <div className="p-4 rounded-[18px] bg-[var(--lg-surface-subtle)] border border-[var(--lg-glass-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--lg-ink)]">Express Server</span>
              <GlassTag tone={backendStatus.available ? 'success' : 'neutral'}>
                {backendStatus.available ? 'Connected' : 'Offline'}
              </GlassTag>
            </div>
            <p className="mt-1.5 text-[var(--lg-ink-muted)]">
              Disk-backed chunked APK store and JSON catalog mirror via <code className="font-mono text-[11px]">/api/*</code>.
            </p>
          </div>

          <div className="p-4 rounded-[18px] bg-[var(--lg-surface-subtle)] border border-[var(--lg-glass-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--lg-ink)]">Firebase Cloud</span>
              <GlassTag tone={isFirebaseConfigured ? 'success' : 'warning'}>
                {isFirebaseConfigured ? 'Configured' : 'Placeholder'}
              </GlassTag>
            </div>
            <p className="mt-1.5 text-[var(--lg-ink-muted)]">
              {isFirebaseConfigured
                ? 'Firestore real-time sync and Auth are active.'
                : 'Fill .env or firebase-applet-config.json to connect your project.'}
            </p>
          </div>
        </div>
      </GlassSurface>

      {/* Recent Activity */}
      <GlassSurface radius="card" className="p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Recent activity</h2>
          <button
            type="button"
            onClick={() => navigateTo('admin-activity')}
            className="text-[13px] font-semibold text-[var(--lg-accent-start)] hover:underline cursor-pointer"
          >
            View all
          </button>
        </div>

        {auditLogs.length === 0 ? (
          <p className="mt-4 text-[14px] text-[var(--lg-ink-muted)]">
            No actions logged yet. Create an app or upload an APK to populate the audit trail.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--lg-hairline)]">
            {auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--lg-ink)]">{log.details}</span>
                  <div className="text-[12px] text-[var(--lg-ink-muted)] mt-0.5">
                    {log.action} · {log.actorEmail}
                  </div>
                </div>
                <span className="text-[12px] text-[var(--lg-ink-muted)] tabular-nums shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </GlassSurface>
    </AdminLayout>
  );
}
