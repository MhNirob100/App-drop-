import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { computeDownloadAggregates } from '../../lib/analyticsTracker';
import { GlassSurface } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function AnalyticsView() {
  const { apps, downloadStats } = useApp();
  const aggregates = useMemo(() => computeDownloadAggregates(downloadStats), [downloadStats]);

  const topApps = useMemo(
    () =>
      apps
        .map((app) => ({ app, count: aggregates.byApp[app.id] ?? 0 }))
        .sort((a, b) => b.count - a.count),
    [aggregates.byApp, apps]
  );

  const maxCount = Math.max(1, ...topApps.map((t) => t.count));

  return (
    <AdminLayout
      activeRoute="admin-analytics"
      title="Analytics"
      subtitle="Daily aggregate download metrics tracked idempotently per release."
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <GlassSurface radius="card" className="p-5">
          <div className="text-[13px] font-semibold text-[var(--lg-ink-muted)]">Total downloads</div>
          <div className="mt-2 text-[32px] font-extrabold text-[var(--lg-ink)] tabular-nums">
            {aggregates.totalDownloads.toLocaleString()}
          </div>
        </GlassSurface>
        <GlassSurface radius="card" className="p-5">
          <div className="text-[13px] font-semibold text-[var(--lg-ink-muted)]">Tracked apps</div>
          <div className="mt-2 text-[32px] font-extrabold text-[var(--lg-ink)] tabular-nums">
            {Object.keys(aggregates.byApp).length}
          </div>
        </GlassSurface>
        <GlassSurface radius="card" className="p-5">
          <div className="text-[13px] font-semibold text-[var(--lg-ink-muted)]">Active days</div>
          <div className="mt-2 text-[32px] font-extrabold text-[var(--lg-ink)] tabular-nums">
            {aggregates.dailyTrends.length}
          </div>
        </GlassSurface>
      </div>

      <GlassSurface radius="card" className="p-6">
        <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Downloads by application</h2>
        {topApps.length === 0 ? (
          <p className="mt-4 text-[14px] text-[var(--lg-ink-muted)]">No download records yet.</p>
        ) : (
          <div className="mt-4 space-y-4">
            {topApps.map(({ app, count }) => (
              <div key={app.id}>
                <div className="flex items-center justify-between text-[13px] mb-1.5">
                  <span className="font-semibold text-[var(--lg-ink)]">{app.name}</span>
                  <span className="font-bold text-[var(--lg-ink-muted)] tabular-nums">
                    {count.toLocaleString()}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[var(--lg-surface-subtle)] overflow-hidden">
                  <div
                    className="h-full glass-accent-bg rounded-full"
                    style={{ width: `${Math.round((count / maxCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassSurface>

      <GlassSurface radius="card" className="p-6">
        <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Daily breakdown</h2>
        {aggregates.dailyTrends.length === 0 ? (
          <p className="mt-4 text-[14px] text-[var(--lg-ink-muted)]">Daily stats appear once a visitor downloads an APK.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-[14px] text-left">
              <thead>
                <tr className="border-b border-[var(--lg-hairline)] text-[var(--lg-ink-muted)] text-[12px]">
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="py-2.5 text-right font-semibold">Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--lg-hairline)]">
                {aggregates.dailyTrends.map((row) => (
                  <tr key={row.date}>
                    <td className="py-3 pr-4 tabular-nums text-[var(--lg-ink)]">{row.date}</td>
                    <td className="py-3 text-right font-bold tabular-nums text-[var(--lg-ink)]">
                      {row.count.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassSurface>
    </AdminLayout>
  );
}
