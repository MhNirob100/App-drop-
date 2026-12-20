import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  History,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAds } from '../../context/AdContext';
import { estimateDownloadDuration, formatBytes } from '../../lib/downloadHelper';
import { detectDeviceBrand, DEVICE_INSTRUCTIONS } from '../../lib/mobileInstallHelper';
import { GlassButton, GlassSurface, GlassTag } from '../common/GlassComponents';

export function AppDetailsView() {
  const {
    selectedAppId,
    getAppById,
    getVersionsForApp,
    getLatestVersionForApp,
    navigateTo,
    downloadApk,
    pendingDownloadError,
    clearDownloadError,
  } = useApp();
  const { showInterstitialVideo } = useAds();

  const [copiedHash, setCopiedHash] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const app = getAppById(selectedAppId);
  const allVersions = useMemo(
    () => (app ? getVersionsForApp(app.id).filter((v) => v.status === 'published') : []),
    [app, getVersionsForApp]
  );
  const latestVersion = app ? getLatestVersionForApp(app) : null;
  const detectedBrand = useMemo(() => detectDeviceBrand(), []);
  const guide = DEVICE_INSTRUCTIONS[detectedBrand];

  if (!app) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-12">
        <GlassSurface radius="card" className="p-10 text-center">
          <h1 className="text-[24px] font-extrabold text-[var(--lg-ink)]">Application not found</h1>
          <p className="mt-2 text-[15px] text-[var(--lg-ink-muted)]">
            This release may have been archived or removed from the catalog.
          </p>
          <div className="mt-6">
            <GlassButton variant="primary" onClick={() => navigateTo('home')}>
              <ArrowLeft className="w-4 h-4" />
              Back to Catalog
            </GlassButton>
          </div>
        </GlassSurface>
      </main>
    );
  }

  const eta = latestVersion ? estimateDownloadDuration(latestVersion.apkSizeBytes) : null;

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Ignore clipboard denial
    }
  };

  const triggerDownload = (versionId: string) => {
    const ver = allVersions.find((v) => v.id === versionId);
    if (!ver) return;
    showInterstitialVideo(() => {
      setDownloadingId(versionId);
      void downloadApk(app, ver).finally(() => {
        setTimeout(() => setDownloadingId(null), 600);
      });
    });
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10">
      <button
        type="button"
        onClick={() => navigateTo('home')}
        className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.9} />
        Back to catalog
      </button>

      {/* Primary Hero Card */}
      <GlassSurface radius="card" className="p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start gap-6">
          <div className="w-24 h-24 rounded-[24px] overflow-hidden shrink-0 shadow-md bg-[var(--lg-accent-start)]/15 flex items-center justify-center">
            {!imgError && app.iconPath ? (
              <img
                src={app.iconPath}
                alt={`${app.name} icon`}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-3xl font-extrabold text-[var(--lg-accent-start)]">
                {app.name.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--lg-ink-muted)]">
              <span>{app.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[12px]">{app.packageName}</span>
            </div>
            <h1 className="mt-1 text-[28px] sm:text-[34px] leading-[1.15] font-extrabold tracking-[-0.025em] text-[var(--lg-ink)]">
              {app.name}
            </h1>
            <p className="mt-2.5 text-[15px] leading-[23px] text-[var(--lg-ink-muted)] max-w-2xl">
              {app.shortDescription}
            </p>

            {latestVersion && (
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <GlassButton
                  size="lg"
                  variant="primary"
                  disabled={downloadingId === latestVersion.id}
                  onClick={() => triggerDownload(latestVersion.id)}
                >
                  <Download className="w-5 h-5" strokeWidth={2} />
                  {downloadingId === latestVersion.id
                    ? 'Preparing APK…'
                    : `Download v${latestVersion.versionName}`}
                </GlassButton>
                <div className="text-[13px] text-[var(--lg-ink-muted)] tabular-nums">
                  {formatBytes(latestVersion.apkSizeBytes)}
                  {eta && ` · Wi-Fi ${eta.wifiEta} / LTE ${eta.lteEta}`}
                </div>
              </div>
            )}
          </div>
        </div>

        {pendingDownloadError && (
          <div className="mt-5 p-4 rounded-[16px] bg-[var(--lg-error-bg)] text-[var(--lg-error)] text-[14px] flex items-center justify-between gap-3">
            <span>{pendingDownloadError}</span>
            <button type="button" onClick={clearDownloadError} className="font-bold cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
      </GlassSurface>

      {/* Overview & Integrity Details */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col gap-6">
          <GlassSurface radius="card" className="p-6">
            <h2 className="text-[18px] font-bold text-[var(--lg-ink)]">About this app</h2>
            <p className="mt-3 text-[15px] leading-[24px] text-[var(--lg-ink-muted)] whitespace-pre-line">
              {app.description || app.shortDescription}
            </p>
            {latestVersion?.releaseNotes && (
              <div className="mt-6 pt-5 border-t border-[var(--lg-hairline)]">
                <h3 className="text-[15px] font-bold text-[var(--lg-ink)]">
                  What&apos;s new in v{latestVersion.versionName}
                </h3>
                <p className="mt-2 text-[14px] leading-[22px] text-[var(--lg-ink-muted)] whitespace-pre-line">
                  {latestVersion.releaseNotes}
                </p>
              </div>
            )}
          </GlassSurface>

          {/* Version History */}
          <GlassSurface radius="card" className="p-6">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-[var(--lg-accent-start)]" strokeWidth={1.9} />
              <h2 className="text-[18px] font-bold text-[var(--lg-ink)]">Release history</h2>
            </div>

            <div className="mt-4 divide-y divide-[var(--lg-hairline)]">
              {allVersions.map((ver) => (
                <div
                  key={ver.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--lg-ink)] tabular-nums">
                        v{ver.versionName}
                      </span>
                      <span className="text-[12px] text-[var(--lg-ink-muted)] font-mono tabular-nums">
                        code {ver.versionCode}
                      </span>
                      {ver.id === latestVersion?.id && (
                        <GlassTag tone="success">Latest</GlassTag>
                      )}
                    </div>
                    <p className="mt-1 text-[13px] text-[var(--lg-ink-muted)] tabular-nums">
                      {formatBytes(ver.apkSizeBytes)} ·{' '}
                      {ver.publishedAt ? new Date(ver.publishedAt).toLocaleDateString() : 'Published'}
                    </p>
                  </div>
                  <GlassButton
                    size="sm"
                    variant="secondary"
                    disabled={downloadingId === ver.id}
                    onClick={() => triggerDownload(ver.id)}
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.9} />
                    Download
                  </GlassButton>
                </div>
              ))}
            </div>
          </GlassSurface>
        </div>

        {/* Right Column: Verification & Quick Install */}
        <div className="flex flex-col gap-6">
          {latestVersion && (
            <GlassSurface radius="card" className="p-6">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[var(--lg-success)]" strokeWidth={1.9} />
                <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Verification</h2>
              </div>

              <div className="mt-4 space-y-4 text-[13px]">
                <div>
                  <span className="text-[var(--lg-ink-muted)] font-medium block">SHA-256 checksum</span>
                  <div className="mt-1.5 flex items-start gap-2">
                    <code className="flex-1 text-[11px] leading-[16px] break-all p-2.5 rounded-[12px] bg-[var(--lg-surface-subtle)] text-[var(--lg-ink)]">
                      {latestVersion.sha256}
                    </code>
                    <button
                      type="button"
                      aria-label="Copy SHA-256 checksum"
                      onClick={() => void handleCopyHash(latestVersion.sha256)}
                      className="w-9 h-9 rounded-[12px] glass-surface inline-flex items-center justify-center shrink-0 cursor-pointer text-[var(--lg-ink)]"
                    >
                      {copiedHash ? <Check className="w-4 h-4 text-[var(--lg-success)]" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[var(--lg-ink-muted)] font-medium block">Signing fingerprint</span>
                  <code className="mt-1 block text-[11px] break-all text-[var(--lg-ink)]">
                    {latestVersion.signingCertificateSha256}
                  </code>
                </div>
              </div>
            </GlassSurface>
          )}

          <GlassSurface radius="card" className="p-6">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-[var(--lg-accent-start)]" strokeWidth={1.9} />
              <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">{guide.label}</h2>
            </div>
            <ol className="mt-3 space-y-2 text-[13px] leading-[20px] text-[var(--lg-ink-muted)] list-decimal pl-4">
              {guide.steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
            <button
              type="button"
              onClick={() => navigateTo('install-guide')}
              className="mt-4 text-[13px] font-semibold text-[var(--lg-accent-start)] hover:underline cursor-pointer"
            >
              Full troubleshooting guide
            </button>
          </GlassSurface>
        </div>
      </div>
    </main>
  );
}
