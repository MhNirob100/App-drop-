import React from 'react';
import { useApp } from '../../context/AppContext';
import { GlassSurface, GlassTag } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function ActivityLogView() {
  const { auditLogs, deploymentEvents } = useApp();

  return (
    <AdminLayout
      activeRoute="admin-activity"
      title="Activity"
      subtitle="Append-only administrative audit trail and CI/CD dispatch events."
    >
      <GlassSurface radius="card" className="p-6">
        <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Audit log</h2>
        {auditLogs.length === 0 ? (
          <p className="mt-4 text-[14px] text-[var(--lg-ink-muted)]">No admin actions recorded yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--lg-hairline)]">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--lg-ink)]">{log.action}</span>
                    <GlassTag tone={log.result === 'success' ? 'success' : 'error'}>
                      {log.result}
                    </GlassTag>
                  </div>
                  <p className="mt-1 text-[var(--lg-ink-muted)]">{log.details}</p>
                </div>
                <div className="text-[12px] text-[var(--lg-ink-muted)] tabular-nums shrink-0 text-right">
                  <div>{log.actorEmail}</div>
                  <div>{new Date(log.createdAt).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassSurface>

      <GlassSurface radius="card" className="p-6">
        <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Deployment events</h2>
        {deploymentEvents.length === 0 ? (
          <p className="mt-4 text-[14px] text-[var(--lg-ink-muted)]">
            Trigger a manual rebuild from Settings to record a pipeline dispatch.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--lg-hairline)]">
            {deploymentEvents.map((ev) => (
              <div key={ev.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--lg-ink)]">{ev.event}</span>
                    <GlassTag
                      tone={
                        ev.status === 'triggered' || ev.status === 'completed'
                          ? 'success'
                          : ev.status === 'failed'
                            ? 'error'
                            : 'info'
                      }
                    >
                      {ev.status}
                    </GlassTag>
                  </div>
                  <p className="mt-1 text-[var(--lg-ink-muted)]">{ev.details}</p>
                </div>
                <span className="text-[12px] text-[var(--lg-ink-muted)] tabular-nums shrink-0">
                  {new Date(ev.triggeredAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </GlassSurface>
    </AdminLayout>
  );
}
