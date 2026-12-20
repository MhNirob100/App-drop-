import type { AppRecord, VersionRecord } from '../types';

export function sanitizeOriginalApkFileName(rawName: string): string {
  const cleaned = (rawName || 'app-release.apk')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'app-release.apk';
  return cleaned.toLowerCase().endsWith('.apk') ? cleaned : `${cleaned}.apk`;
}

export function formatApkDownloadFileName(appName: string, versionName: string): string {
  const safeApp = (appName || 'App')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const safeVersion = (versionName || '1.0.0').replace(/[^a-zA-Z0-9._-]+/g, '');
  return `${safeApp || 'App'}-v${safeVersion || '1.0.0'}.apk`;
}

export function resolveApkDownloadFileName(
  app: Pick<AppRecord, 'name'>,
  version: Pick<VersionRecord, 'versionName' | 'originalFileName'>
): string {
  if (version.originalFileName && version.originalFileName.trim().length > 0) {
    return sanitizeOriginalApkFileName(version.originalFileName);
  }
  return formatApkDownloadFileName(app.name, version.versionName);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function estimateDownloadDuration(sizeBytes: number): {
  wifiEta: string;
  lteEta: string;
} {
  const formatSeconds = (sec: number) => {
    if (sec < 1) return '< 1s';
    if (sec < 60) return `~${Math.ceil(sec)}s`;
    const mins = Math.floor(sec / 60);
    const rem = Math.ceil(sec % 60);
    return rem > 0 ? `~${mins}m ${rem}s` : `~${mins}m`;
  };
  const wifiBytesPerSec = 7.5 * 1024 * 1024; // ~60 Mbps
  const lteBytesPerSec = 2.25 * 1024 * 1024; // ~18 Mbps
  return {
    wifiEta: formatSeconds(sizeBytes / wifiBytesPerSec),
    lteEta: formatSeconds(sizeBytes / lteBytesPerSec),
  };
}

export function resolveImmediateDownloadHref(
  version: Pick<VersionRecord, 'id' | 'downloadUrl'>,
  fileName: string,
  backendAvailable: boolean,
  apiBasePath = ''
): string | null {
  if (
    version.downloadUrl &&
    /^https:\/\//i.test(version.downloadUrl) &&
    !version.downloadUrl.includes('/api/apks/')
  ) {
    return version.downloadUrl;
  }
  if (backendAvailable) {
    const prefix = apiBasePath.replace(/\/$/, '');
    return `${prefix}/api/apks/${encodeURIComponent(version.id)}/download?filename=${encodeURIComponent(fileName)}`;
  }
  return null;
}

export function triggerBrowserDownload(blobOrUrl: Blob | string, fileName: string): void {
  const link = document.createElement('a');
  let objectUrl: string | null = null;
  if (typeof blobOrUrl === 'string') {
    if (!/^https?:\/\//i.test(blobOrUrl) && !blobOrUrl.startsWith('/') && !blobOrUrl.startsWith('blob:')) {
      return;
    }
    link.href = blobOrUrl;
  } else {
    objectUrl = URL.createObjectURL(blobOrUrl);
    link.href = objectUrl;
  }
  link.download = sanitizeOriginalApkFileName(fileName);
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (objectUrl) {
    setTimeout(() => URL.revokeObjectURL(objectUrl!), 30_000);
  }
}
