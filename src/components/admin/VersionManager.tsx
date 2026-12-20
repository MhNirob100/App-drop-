import React, { useState } from 'react';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBytes } from '../../lib/downloadHelper';
import { GlassButton, GlassSurface, GlassTag } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function VersionManager() {
  const { apps, versions, rollbackVersion, archiveVersion, restoreVersion, deleteVersion } = useApp();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleRollback = (appId: string, versionId: string) => {
    const res = rollbackVersion(appId, versionId);
    setFeedback(
      res.ok
        ? { tone: 'success', message: 'Active release updated successfully.' }
        : { tone: 'error', message: res.error ?? 'Rollback failed.' }
    );
  };

  const handleDelete = async (versionId: string, label: string) => {
    setDeletingId(versionId);
    setFeedback(null);
    const res = await deleteVersion(versionId);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.ok) {
      setFeedback({ tone: 'success', message: `Permanently deleted ${label}.` });
    } else {
      setFeedback({ tone: 'error', message: res.error ?? 'Failed to delete version.' });
    }
  };

  return (
    <AdminLayout
      activeRoute="admin-versions"
      title="Versions"
      subtitle="Review uploaded builds, archive outdated releases, roll back, or permanently delete APK versions."
    >
      {feedback && (
        <GlassSurface
          radius="input"
          className={`px-5 py-3 flex items-center justify-between text-[14px] ${
            feedback.tone === 'error' ? 'text-[var(--lg-error)]' : 'text-[var(--lg-ink)]'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold text-[var(--lg-accent-start)] cursor-pointer shrink-0 ml-4"
          >
            Dismiss
          </button>
        </GlassSurface>
      )}

      <GlassSurface radius="card" className="p-6">
        {versions.length === 0 ? (
          <p className="py-8 text-center text-[15px] text-[var(--lg-ink-muted)]">
            No APK versions uploaded yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--lg-hairline)]">
            {versions.map((ver) => {
              const app = apps.find((a) => a.id === ver.appId);
              const isLatest = app?.latestPublishedVersionId === ver.id;
              const confirming = confirmDeleteId === ver.id;
              const isDeleting = deletingId === ver.id;
              const label = `${app?.name ?? ver.appId} v${ver.versionName}`;
              return (
                <div key={ver.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--lg-ink)]">
                        {app?.name ?? ver.appId}
                      </span>
                      <span className="text-[var(--lg-ink-muted)] font-semibold tabular-nums">
                        v{ver.versionName}
                      </span>
                      <span className="text-[12px] font-mono text-[var(--lg-ink-muted)] tabular-nums">
                        code {ver.versionCode}
                      </span>
                      {isLatest && <GlassTag tone="success">Active latest</GlassTag>}
                      {ver.status === 'archived' && <GlassTag tone="warning">Archived</GlassTag>}
                    </div>
                    <p className="mt-1 text-[12px] text-[var(--lg-ink-muted)] tabular-nums truncate">
                      {ver.originalFileName ? `${ver.originalFileName} · ` : ''}
                      {formatBytes(ver.apkSizeBytes)} · SHA-256 {ver.sha256.slice(0, 16)}…
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isLatest && ver.status === 'published' && app && (
                      <GlassButton
                        size="sm"
                        variant="primary"
                        disabled={isDeleting}
                        onClick={() => handleRollback(app.id, ver.id)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Set as Latest
                      </GlassButton>
                    )}
                    {ver.status === 'archived' ? (
                      <GlassButton
                        size="sm"
                        variant="secondary"
                        disabled={isDeleting}
                        onClick={() => restoreVersion(ver.id)}
                      >
                        Restore
                      </GlassButton>
                    ) : (
                      !isLatest && (
                        <GlassButton
                          size="sm"
                          variant="secondary"
                          disabled={isDeleting}
                          onClick={() => archiveVersion(ver.id)}
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Archive
                        </GlassButton>
                      )
                    )}
                    {confirming ? (
                      <div className="flex items-center gap-2">
                        <GlassButton
                          size="sm"
                          variant="danger"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(ver.id, label)}
                        >
                          {isDeleting ? 'Deleting…' : 'Confirm Delete'}
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          variant="ghost"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </GlassButton>
                      </div>
                    ) : (
                      <GlassButton
                        size="sm"
                        variant="danger"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(ver.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </GlassButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassSurface>
    </AdminLayout>
  );
}
