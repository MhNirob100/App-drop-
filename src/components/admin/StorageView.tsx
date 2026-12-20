import React, { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getLocalBinaryStats } from '../../lib/binaryStorage';
import { formatBytes } from '../../lib/downloadHelper';
import { isFirebaseConfigured } from '../../lib/firebase';
import { GlassButton, GlassSurface, GlassTag } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function StorageView() {
  const { backendStatus, quotaStatus, reconnectFirestore, purgeAllStorage } = useApp();
  const [localStats, setLocalStats] = useState({ count: 0, totalBytes: 0 });
  const [serverStats, setServerStats] = useState<{ fileCount: number; totalBytes: number } | null>(null);
  const [confirmPurge, setConfirmPurge] = useState(false);

  const loadStats = async () => {
    const local = await getLocalBinaryStats();
    setLocalStats(local);
    if (backendStatus.available) {
      try {
        const prefix = backendStatus.apiBasePath.replace(/\/$/, '');
        const res = await fetch(`${prefix}/api/apks/stats`);
        if (res.ok) {
          const data = (await res.json()) as { fileCount: number; totalBytes: number };
          setServerStats(data);
        }
      } catch {
        setServerStats(null);
      }
    }
  };

  useEffect(() => {
    void loadStats();
  }, [backendStatus.available]);

  return (
    <AdminLayout
      activeRoute="admin-storage"
      title="Storage"
      subtitle="Inspect local browser cache, Express disk usage, and Firebase quota health."
      actions={
        <GlassButton size="sm" variant="secondary" onClick={() => void loadStats()}>
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </GlassButton>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassSurface radius="card" className="p-6">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold text-[var(--lg-ink)]">Browser IndexedDB</span>
            <GlassTag tone="success">Active</GlassTag>
          </div>
          <div className="mt-4 text-[28px] font-extrabold text-[var(--lg-ink)] tabular-nums">
            {formatBytes(localStats.totalBytes)}
          </div>
          <div className="mt-1 text-[13px] text-[var(--lg-ink-muted)] tabular-nums">
            {localStats.count} cached APK(s)
          </div>
        </GlassSurface>

        <GlassSurface radius="card" className="p-6">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold text-[var(--lg-ink)]">Express Disk Store</span>
            <GlassTag tone={backendStatus.available ? 'success' : 'neutral'}>
              {backendStatus.available ? 'Connected' : 'Offline'}
            </GlassTag>
          </div>
          <div className="mt-4 text-[28px] font-extrabold text-[var(--lg-ink)] tabular-nums">
            {serverStats ? formatBytes(serverStats.totalBytes) : '—'}
          </div>
          <div className="mt-1 text-[13px] text-[var(--lg-ink-muted)] tabular-nums">
            {serverStats ? `${serverStats.fileCount} disk APK(s)` : 'Optional backend'}
          </div>
        </GlassSurface>

        <GlassSurface radius="card" className="p-6">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold text-[var(--lg-ink)]">Firebase Cloud</span>
            <GlassTag
              tone={!isFirebaseConfigured ? 'warning' : quotaStatus.exceeded ? 'error' : 'success'}
            >
              {!isFirebaseConfigured
                ? 'Placeholder'
                : quotaStatus.exceeded
                  ? 'Quota paused'
                  : 'Connected'}
            </GlassTag>
          </div>
          <p className="mt-4 text-[13px] leading-[20px] text-[var(--lg-ink-muted)]">
            {quotaStatus.exceeded
              ? `Circuit breaker tripped on ${quotaStatus.dayKey}.`
              : isFirebaseConfigured
                ? 'Firestore and Storage mirror are configured.'
                : 'Add credentials in .env or firebase-applet-config.json.'}
          </p>
          {quotaStatus.exceeded && (
            <div className="mt-3">
              <GlassButton size="sm" variant="secondary" onClick={() => void reconnectFirestore()}>
                Reconnect Firestore
              </GlassButton>
            </div>
          )}
        </GlassSurface>
      </div>

      <GlassSurface radius="card" className="p-6">
        <div className="flex items-center gap-2 text-[var(--lg-ink)] font-bold">
          <HardDrive className="w-5 h-5 text-[var(--lg-error)]" strokeWidth={1.9} />
          Purge local & server storage
        </div>
        <p className="mt-2 text-[14px] text-[var(--lg-ink-muted)]">
          Clears cached APK binaries in IndexedDB, Cache API, and the Express uploads directory, and resets the catalog cache.
        </p>
        <div className="mt-4 flex items-center gap-3">
          {confirmPurge ? (
            <>
              <GlassButton
                size="sm"
                variant="danger"
                onClick={() => {
                  void purgeAllStorage().then(() => {
                    setConfirmPurge(false);
                    void loadStats();
                  });
                }}
              >
                Confirm Purge All
              </GlassButton>
              <GlassButton size="sm" variant="secondary" onClick={() => setConfirmPurge(false)}>
                Cancel
              </GlassButton>
            </>
          ) : (
            <GlassButton size="sm" variant="danger" onClick={() => setConfirmPurge(true)}>
              <Trash2 className="w-3.5 h-3.5" />
              Purge All Binaries
            </GlassButton>
          )}
        </div>
      </GlassSurface>
    </AdminLayout>
  );
}
