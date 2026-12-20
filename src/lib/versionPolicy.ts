import type {
  AppRecord,
  DeletedTombstones,
  VersionRecord,
  VersionStatus,
} from '../types';

const ALLOWED_TRANSITIONS: Record<VersionStatus, VersionStatus[]> = {
  uploading: ['validating', 'failed'],
  validating: ['validated', 'failed'],
  validated: ['publishing', 'failed'],
  publishing: ['published', 'failed'],
  published: ['archived'],
  failed: ['uploading'],
  archived: ['published'],
};

export function isAllowedVersionTransition(from: VersionStatus, to: VersionStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canRollbackToVersion(
  app: AppRecord,
  targetVersion: VersionRecord
): { allowed: boolean; reason?: string } {
  if (targetVersion.appId !== app.id) {
    return { allowed: false, reason: 'Version belongs to a different application.' };
  }
  if (targetVersion.status !== 'published') {
    return { allowed: false, reason: 'Only published versions can be restored as latest.' };
  }
  if (targetVersion.id === app.latestPublishedVersionId) {
    return { allowed: false, reason: 'This version is already the active latest release.' };
  }
  return { allowed: true };
}

export function applyRollback(
  app: AppRecord,
  targetVersionId: string,
  versions: VersionRecord[]
): { updatedApp: AppRecord; updatedVersions: VersionRecord[] } {
  const now = new Date().toISOString();
  const updatedApp: AppRecord = {
    ...app,
    latestPublishedVersionId: targetVersionId,
    updatedAt: now,
  };
  const updatedVersions = versions.map((v) =>
    v.appId === app.id ? { ...v, isLatest: v.id === targetVersionId } : v
  );
  return { updatedApp, updatedVersions };
}

export function isUpdateMandatoryForClient(
  app: AppRecord,
  clientVersionCode: number
): { updateRequired: boolean; minimumSupportedVersionCode: number | null } {
  if (!app.mandatoryUpdate || app.minimumSupportedVersionCode === null) {
    return { updateRequired: false, minimumSupportedVersionCode: app.minimumSupportedVersionCode };
  }
  return {
    updateRequired: clientVersionCode < app.minimumSupportedVersionCode,
    minimumSupportedVersionCode: app.minimumSupportedVersionCode,
  };
}

export function calculateDeletionImpact(
  app: AppRecord,
  allVersions: VersionRecord[]
): { versionCount: number; totalStorageBytes: number; latestVersionName: string | null } {
  const appVersions = allVersions.filter((v) => v.appId === app.id);
  const totalStorageBytes = appVersions.reduce((acc, v) => acc + (v.apkSizeBytes || 0), 0);
  const latest =
    appVersions.find((v) => v.id === app.latestPublishedVersionId) ??
    appVersions.find((v) => v.isLatest) ??
    null;
  return {
    versionCount: appVersions.length,
    totalStorageBytes,
    latestVersionName: latest?.versionName ?? null,
  };
}

export function collectCascadeVersionTargets(
  appId: string,
  versions: VersionRecord[]
): string[] {
  return Array.from(
    new Set(versions.filter((v) => v.appId === appId).map((v) => v.id))
  );
}

export function extractDeletedVersionIds(tombstones: DeletedTombstones): Set<string> {
  return new Set(Object.keys(tombstones.versionIds));
}

export function parseDeletedTombstones(raw: string | null): DeletedTombstones {
  if (!raw) return { appIds: {}, versionIds: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<DeletedTombstones>;
    return {
      appIds: typeof parsed.appIds === 'object' && parsed.appIds ? parsed.appIds : {},
      versionIds: typeof parsed.versionIds === 'object' && parsed.versionIds ? parsed.versionIds : {},
    };
  } catch {
    return { appIds: {}, versionIds: {} };
  }
}

export function mergeDeletedTombstones(
  base: DeletedTombstones,
  incoming: Partial<DeletedTombstones>
): DeletedTombstones {
  return {
    appIds: { ...base.appIds, ...(incoming.appIds ?? {}) },
    versionIds: { ...base.versionIds, ...(incoming.versionIds ?? {}) },
  };
}

export function removeDeletedTombstone(
  base: DeletedTombstones,
  appId?: string,
  versionId?: string
): DeletedTombstones {
  const next: DeletedTombstones = {
    appIds: { ...base.appIds },
    versionIds: { ...base.versionIds },
  };
  if (appId) delete next.appIds[appId];
  if (versionId) delete next.versionIds[versionId];
  return next;
}

export function filterOutDeletedAppRecords<T extends { id: string; appId?: string }>(
  items: T[],
  tombstones: DeletedTombstones
): T[] {
  return items.filter(
    (item) =>
      !tombstones.appIds[item.id] &&
      !tombstones.versionIds[item.id] &&
      !(item.appId && tombstones.appIds[item.appId])
  );
}

export function mergeServerCatalogApps(
  localApps: AppRecord[],
  serverApps: AppRecord[],
  tombstones: DeletedTombstones
): AppRecord[] {
  const map = new Map<string, AppRecord>();
  for (const app of localApps) {
    if (!tombstones.appIds[app.id]) map.set(app.id, app);
  }
  for (const app of serverApps) {
    if (tombstones.appIds[app.id]) continue;
    const existing = map.get(app.id);
    if (!existing || (app.updatedAt ?? '') >= (existing.updatedAt ?? '')) {
      map.set(app.id, app);
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

export function mergeServerCatalogVersions(
  localVersions: VersionRecord[],
  serverVersions: VersionRecord[],
  tombstones: DeletedTombstones
): VersionRecord[] {
  const map = new Map<string, VersionRecord>();
  for (const v of localVersions) {
    if (!tombstones.versionIds[v.id] && !tombstones.appIds[v.appId]) {
      map.set(v.id, v);
    }
  }
  for (const v of serverVersions) {
    if (tombstones.versionIds[v.id] || tombstones.appIds[v.appId]) continue;
    const existing = map.get(v.id);
    if (!existing || (v.createdAt ?? '') >= (existing.createdAt ?? '')) {
      map.set(v.id, v);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.versionCode - a.versionCode);
}
