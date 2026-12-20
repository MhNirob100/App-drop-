import type { AppRecord, SystemConfig, VersionRecord } from '../types';

export const APP_CATEGORIES = [
  'All',
  'Tools',
  'Productivity',
  'Personalization',
  'Media & Audio',
  'Utilities',
] as const;

export const DEFAULT_MAX_APK_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  maintenanceMode: false,
  maintenanceMessage:
    'AppDrop is undergoing scheduled maintenance. Downloads may briefly pause while packages are re-indexed.',
  maxUploadSizeBytes: DEFAULT_MAX_APK_SIZE_BYTES,
  updatedAt: new Date(0).toISOString(),
  deploymentConfig: {
    autoDeployOnMutation: false,
    githubRepo: '',
    deployHookUrl: '',
  },
};

export const INITIAL_APPS: AppRecord[] = [];
export const INITIAL_VERSIONS: VersionRecord[] = [];

const LEGACY_DEMO_IDS = new Set([
  'demo-app-1',
  'demo-app-2',
  'demo-app-3',
  'sample-app-1',
  'sample-notes',
  'sample-player',
  'sample-launcher',
]);

export function isLegacyDemoApp(app: Partial<AppRecord> | null | undefined): boolean {
  if (!app?.id) return false;
  return LEGACY_DEMO_IDS.has(app.id) || app.id.startsWith('demo-');
}

export function isLegacyDemoVersion(version: Partial<VersionRecord> | null | undefined): boolean {
  if (!version?.id) return false;
  return (
    LEGACY_DEMO_IDS.has(version.appId ?? '') ||
    version.id.startsWith('demo-') ||
    (version.appId?.startsWith('demo-') ?? false)
  );
}

export function sanitizeId(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(0, 96) || `item-${Date.now()}`;
}

export function generateAppIconDataUri(name: string, category = 'Tools'): string {
  const initials = (name || 'AP')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'AP';

  const palettes: Record<string, [string, string]> = {
    Tools: ['#4F5BD5', '#7B63E0'],
    Productivity: ['#0B5C73', '#2E86AB'],
    Personalization: ['#7B63E0', '#B06AB3'],
    'Media & Audio': ['#1E6B7B', '#4F5BD5'],
    Utilities: ['#2F4858', '#4F5BD5'],
  };
  const [c1, c2] = palettes[category] ?? palettes.Tools;
  const safeInitials = initials.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="128" height="128" rx="30" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif" font-weight="800" font-size="44" letter-spacing="-1">${safeInitials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
