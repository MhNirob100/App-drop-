import type { DownloadStat } from '../types';

export function generateRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `req_${Date.now()}_${rand}`;
}

export function getTodayDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function makeStatId(dateKey: string, appId: string, versionId: string): string {
  return `${dateKey}_${appId}_${versionId}`;
}

export function recordDownloadEvent(
  existingStats: DownloadStat[],
  seenRequestIds: Set<string>,
  appId: string,
  versionId: string,
  requestId: string,
  now = new Date()
): { updatedStats: DownloadStat[]; stat: DownloadStat; deduplicated: boolean } {
  const dateKey = getTodayDateKey(now);
  const statId = makeStatId(dateKey, appId, versionId);
  const isoNow = now.toISOString();

  if (seenRequestIds.has(requestId)) {
    const existing = existingStats.find((s) => s.id === statId) ?? {
      id: statId,
      date: dateKey,
      appId,
      versionId,
      requestCount: 0,
      updatedAt: isoNow,
    };
    return { updatedStats: existingStats, stat: existing, deduplicated: true };
  }

  seenRequestIds.add(requestId);
  const index = existingStats.findIndex((s) => s.id === statId);
  if (index >= 0) {
    const updated: DownloadStat = {
      ...existingStats[index],
      requestCount: existingStats[index].requestCount + 1,
      updatedAt: isoNow,
    };
    const next = [...existingStats];
    next[index] = updated;
    return { updatedStats: next, stat: updated, deduplicated: false };
  }

  const created: DownloadStat = {
    id: statId,
    date: dateKey,
    appId,
    versionId,
    requestCount: 1,
    updatedAt: isoNow,
  };
  return { updatedStats: [...existingStats, created], stat: created, deduplicated: false };
}

export function computeDownloadAggregates(stats: DownloadStat[]): {
  totalDownloads: number;
  byApp: Record<string, number>;
  byVersion: Record<string, number>;
  dailyTrends: Array<{ date: string; count: number }>;
} {
  let totalDownloads = 0;
  const byApp: Record<string, number> = {};
  const byVersion: Record<string, number> = {};
  const dailyMap: Record<string, number> = {};

  for (const stat of stats) {
    const count = stat.requestCount || 0;
    totalDownloads += count;
    byApp[stat.appId] = (byApp[stat.appId] ?? 0) + count;
    byVersion[stat.versionId] = (byVersion[stat.versionId] ?? 0) + count;
    dailyMap[stat.date] = (dailyMap[stat.date] ?? 0) + count;
  }

  const dailyTrends = Object.entries(dailyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  return { totalDownloads, byApp, byVersion, dailyTrends };
}
