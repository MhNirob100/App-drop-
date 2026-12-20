import 'dotenv/config';
import express, { type Request, type Response, type Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const APKS_DIR = path.resolve(UPLOADS_DIR, 'apks');
const CATALOG_PATH = path.resolve(UPLOADS_DIR, 'catalog.json');
const MAX_APK_SIZE = 500 * 1024 * 1024;
const EXPRESS_CHUNK_SIZE = 2 * 1024 * 1024;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

fs.mkdirSync(APKS_DIR, { recursive: true });

interface CatalogStore {
  apps: Array<Record<string, unknown>>;
  versions: Array<Record<string, unknown>>;
  deletedAppIds: Record<string, string>;
  deletedVersionIds: Record<string, string>;
  downloadStats: Array<Record<string, unknown>>;
  systemConfig: Record<string, unknown>;
  firestoreQuota: Record<string, unknown> | null;
  updatedAt: string;
}

const DEFAULT_CATALOG: CatalogStore = {
  apps: [],
  versions: [],
  deletedAppIds: {},
  deletedVersionIds: {},
  downloadStats: [],
  systemConfig: {
    maintenanceMode: false,
    maintenanceMessage:
      'AppDrop is undergoing scheduled maintenance. Downloads may briefly pause while packages are re-indexed.',
    maxUploadSizeBytes: MAX_APK_SIZE,
    updatedAt: new Date(0).toISOString(),
  },
  firestoreQuota: null,
  updatedAt: new Date().toISOString(),
};

function readCatalog(): CatalogStore {
  try {
    if (!fs.existsSync(CATALOG_PATH)) return { ...DEFAULT_CATALOG };
    const parsed = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf-8')) as Partial<CatalogStore>;
    return {
      apps: Array.isArray(parsed.apps) ? parsed.apps : [],
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      deletedAppIds:
        parsed.deletedAppIds && typeof parsed.deletedAppIds === 'object' ? parsed.deletedAppIds : {},
      deletedVersionIds:
        parsed.deletedVersionIds && typeof parsed.deletedVersionIds === 'object'
          ? parsed.deletedVersionIds
          : {},
      downloadStats: Array.isArray(parsed.downloadStats) ? parsed.downloadStats : [],
      systemConfig:
        parsed.systemConfig && typeof parsed.systemConfig === 'object'
          ? parsed.systemConfig
          : DEFAULT_CATALOG.systemConfig,
      firestoreQuota: parsed.firestoreQuota ?? null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return { ...DEFAULT_CATALOG };
  }
}

function writeCatalog(store: CatalogStore): void {
  store.updatedAt = new Date().toISOString();
  const tmpPath = `${CATALOG_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpPath, CATALOG_PATH);
}

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_REGEX.test(value);
}

function safeApkPath(fileName: string): string | null {
  const resolved = path.resolve(APKS_DIR, fileName);
  if (!resolved.startsWith(APKS_DIR + path.sep)) return null;
  return resolved;
}

function sanitizeDownloadFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'app-release.apk';
  return cleaned.toLowerCase().endsWith('.apk') ? cleaned : `${cleaned}.apk`;
}

function buildContentDisposition(fileName: string): string {
  const safe = sanitizeDownloadFilename(fileName);
  const asciiFallback = safe.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(safe);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function isSafeExternalWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function deleteVersionFiles(versionId: string): boolean {
  let removedAny = false;
  for (const suffix of ['.apk', '.apk.part', '.meta.json']) {
    const target = safeApkPath(`${versionId}${suffix}`);
    if (target && fs.existsSync(target)) {
      fs.unlinkSync(target);
      removedAny = true;
    }
  }
  return removedAny;
}

function deleteOrphanedAppFiles(appId: string): number {
  let removed = 0;
  try {
    for (const entry of fs.readdirSync(APKS_DIR)) {
      if (!entry.endsWith('.meta.json')) continue;
      const metaPath = safeApkPath(entry);
      if (!metaPath) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as {
          appId?: string;
          versionId?: string;
        };
        if (meta.appId === appId && meta.versionId && isSafeId(meta.versionId)) {
          if (deleteVersionFiles(meta.versionId)) removed += 1;
        }
      } catch {
        // Skip unreadable meta file
      }
    }
  } catch {
    // Ignore directory read error
  }
  return removed;
}

function upsertById(
  list: Array<Record<string, unknown>>,
  record: Record<string, unknown>
): Array<Record<string, unknown>> {
  const id = String(record.id ?? '');
  const idx = list.findIndex((item) => String(item.id ?? '') === id);
  if (idx >= 0) {
    const next = [...list];
    next[idx] = { ...next[idx], ...record };
    return next;
  }
  return [record, ...list];
}

function createApiRouter(): Router {
  const router = express.Router();
  router.use(express.json({ limit: '5mb' }));

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, APKS_DIR),
      filename: (req, _file, cb) => {
        const versionId = String(req.body?.versionId ?? req.query?.versionId ?? '');
        cb(null, isSafeId(versionId) ? `${versionId}.apk.part` : `v-${Date.now()}.apk.part`);
      },
    }),
    limits: { fileSize: MAX_APK_SIZE },
  });

  // Catalog Endpoints
  router.get('/catalog', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(readCatalog());
  });

  router.post('/catalog/publish', (req: Request, res: Response) => {
    const { app, version } = req.body as {
      app?: Record<string, unknown>;
      version?: Record<string, unknown>;
    };
    if (!app || !isSafeId(app.id) || !version || !isSafeId(version.id)) {
      res.status(400).json({ error: 'Valid app.id and version.id are required.' });
      return;
    }
    const apkPath = safeApkPath(`${version.id}.apk`);
    const binaryExistsOnDisk = Boolean(apkPath && fs.existsSync(apkPath) && fs.statSync(apkPath).size > 0);
    if (!binaryExistsOnDisk) {
      res.status(409).json({
        error: 'APK binary was not found on server disk before publish.',
      });
      return;
    }
    const store = readCatalog();
    delete store.deletedAppIds[app.id];
    delete store.deletedVersionIds[version.id];
    const activeLatestId = String(app.latestPublishedVersionId ?? version.id);
    store.apps = upsertById(store.apps, {
      ...app,
      latestPublishedVersionId: activeLatestId,
      updatedAt: new Date().toISOString(),
    });
    store.versions = upsertById(store.versions, {
      ...version,
      downloadUrl: `/api/apks/${encodeURIComponent(version.id)}/download`,
    }).map((v) =>
      String(v.appId) === String(app.id)
        ? { ...v, isLatest: String(v.id) === activeLatestId }
        : v
    );
    writeCatalog(store);
    res.json({ ok: true, updatedAt: store.updatedAt, binaryReady: true });
  });

  router.post('/catalog/app', (req: Request, res: Response) => {
    const { app } = req.body as { app?: Record<string, unknown> };
    if (!app || !isSafeId(app.id)) {
      res.status(400).json({ error: 'Valid app.id is required.' });
      return;
    }
    const store = readCatalog();
    delete store.deletedAppIds[app.id];
    store.apps = upsertById(store.apps, {
      ...app,
      updatedAt: new Date().toISOString(),
    });
    writeCatalog(store);
    res.json({ ok: true, updatedAt: store.updatedAt });
  });

  router.post('/catalog/version', (req: Request, res: Response) => {
    const { version, latestVersionId } = req.body as {
      version?: Record<string, unknown>;
      latestVersionId?: string;
    };
    if (!version || !isSafeId(version.id) || !isSafeId(version.appId)) {
      res.status(400).json({ error: 'Valid version.id and version.appId are required.' });
      return;
    }
    const store = readCatalog();
    delete store.deletedVersionIds[version.id];
    store.versions = upsertById(store.versions, version);
    if (latestVersionId && isSafeId(latestVersionId)) {
      store.versions = store.versions.map((v) =>
        String(v.appId) === String(version.appId)
          ? { ...v, isLatest: String(v.id) === latestVersionId }
          : v
      );
      store.apps = store.apps.map((a) =>
        String(a.id) === String(version.appId)
          ? { ...a, latestPublishedVersionId: latestVersionId, updatedAt: new Date().toISOString() }
          : a
      );
    }
    writeCatalog(store);
    res.json({ ok: true, updatedAt: store.updatedAt });
  });

  router.post('/catalog/config', (req: Request, res: Response) => {
    const { systemConfig } = req.body as { systemConfig?: Record<string, unknown> };
    if (!systemConfig || typeof systemConfig !== 'object') {
      res.status(400).json({ error: 'Invalid systemConfig payload.' });
      return;
    }
    const store = readCatalog();
    store.systemConfig = {
      ...store.systemConfig,
      ...systemConfig,
      updatedAt: new Date().toISOString(),
    };
    writeCatalog(store);
    res.json({ ok: true, systemConfig: store.systemConfig });
  });

  router.delete('/catalog/apps/:appId', (req: Request, res: Response) => {
    const { appId } = req.params;
    if (!isSafeId(appId)) {
      res.status(400).json({ error: 'Invalid appId.' });
      return;
    }
    const store = readCatalog();
    const now = new Date().toISOString();
    store.deletedAppIds[appId] = now;
    const removedVersions = store.versions.filter((v) => String(v.appId) === appId);
    for (const v of removedVersions) {
      const vid = String(v.id ?? '');
      if (isSafeId(vid)) {
        store.deletedVersionIds[vid] = now;
        deleteVersionFiles(vid);
      }
    }
    // Also clean up any orphaned APK files matching appId in metadata
    deleteOrphanedAppFiles(appId);

    store.apps = store.apps.filter((a) => String(a.id) !== appId);
    store.versions = store.versions.filter((v) => String(v.appId) !== appId);
    store.downloadStats = store.downloadStats.filter((s) => String(s.appId) !== appId);
    writeCatalog(store);
    res.json({ ok: true, deletedVersionCount: removedVersions.length });
  });

  router.post('/catalog/download-stat', (req: Request, res: Response) => {
    const { appId, versionId, date } = req.body as {
      appId?: string;
      versionId?: string;
      date?: string;
    };
    if (!isSafeId(appId) || !isSafeId(versionId)) {
      res.status(400).json({ error: 'Valid appId and versionId required.' });
      return;
    }
    const dateKey =
      typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? date
        : new Date().toISOString().slice(0, 10);
    const statId = `${dateKey}_${appId}_${versionId}`;
    const store = readCatalog();
    const idx = store.downloadStats.findIndex((s) => String(s.id) === statId);
    const now = new Date().toISOString();
    if (idx >= 0) {
      const current = Number(store.downloadStats[idx].requestCount ?? 0);
      store.downloadStats[idx] = {
        ...store.downloadStats[idx],
        requestCount: current + 1,
        updatedAt: now,
      };
    } else {
      store.downloadStats.push({
        id: statId,
        date: dateKey,
        appId,
        versionId,
        requestCount: 1,
        updatedAt: now,
      });
    }
    writeCatalog(store);
    res.json({ ok: true, statId });
  });

  router.post('/catalog/quota', (req: Request, res: Response) => {
    const store = readCatalog();
    store.firestoreQuota =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    writeCatalog(store);
    res.json({ ok: true });
  });

  // APK Storage & Streaming Endpoints
  router.get('/apks/stats', (_req: Request, res: Response) => {
    try {
      const entries = fs.readdirSync(APKS_DIR).filter((name) => name.endsWith('.apk'));
      let totalBytes = 0;
      const files = entries.map((name) => {
        const filePath = safeApkPath(name);
        const stat = filePath ? fs.statSync(filePath) : null;
        const sizeBytes = stat?.size ?? 0;
        totalBytes += sizeBytes;
        return {
          versionId: name.replace(/\.apk$/, ''),
          fileName: name,
          sizeBytes,
          modifiedAt: stat?.mtime.toISOString() ?? null,
        };
      });
      res.json({ ready: true, fileCount: files.length, totalBytes, files });
    } catch {
      res.json({ ready: true, fileCount: 0, totalBytes: 0, files: [] });
    }
  });

  router.post('/apks/upload/init', (req: Request, res: Response) => {
    const { appId, versionId, fileName, totalBytes, sha256 } = req.body as {
      appId?: string;
      versionId?: string;
      fileName?: string;
      totalBytes?: number;
      sha256?: string;
    };
    if (!isSafeId(appId) || !isSafeId(versionId)) {
      res.status(400).json({ error: 'Invalid appId or versionId.' });
      return;
    }
    const partPath = safeApkPath(`${versionId}.apk.part`);
    if (!partPath) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    fs.writeFileSync(partPath, Buffer.alloc(0));
    const metaPath = safeApkPath(`${versionId}.meta.json`);
    if (metaPath) {
      fs.writeFileSync(
        metaPath,
        JSON.stringify({
          appId,
          versionId,
          fileName: sanitizeDownloadFilename(fileName ?? `${versionId}.apk`),
          totalBytes: typeof totalBytes === 'number' ? totalBytes : 0,
          sha256: typeof sha256 === 'string' ? sha256 : '',
        }),
        'utf-8'
      );
    }
    res.json({ ok: true, chunkSize: EXPRESS_CHUNK_SIZE });
  });

  router.post(
    '/apks/upload/chunk',
    express.raw({ type: ['application/octet-stream', '*/*'], limit: '10mb' }),
    (req: Request, res: Response) => {
      const versionId = req.query.versionId;
      const offsetRaw = req.query.offset;
      if (!isSafeId(versionId)) {
        res.status(400).json({ error: 'Invalid versionId.' });
        return;
      }
      const partPath = safeApkPath(`${versionId}.apk.part`);
      if (!partPath || !fs.existsSync(partPath)) {
        res.status(404).json({ error: 'Upload session not initialized.' });
        return;
      }
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buffer.length === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }
      const offset = typeof offsetRaw === 'string' ? parseInt(offsetRaw, 10) : NaN;
      if (Number.isFinite(offset) && offset >= 0) {
        const fd = fs.openSync(partPath, 'r+');
        try {
          fs.writeSync(fd, buffer, 0, buffer.length, offset);
        } finally {
          fs.closeSync(fd);
        }
      } else {
        fs.appendFileSync(partPath, buffer);
      }
      const stat = fs.statSync(partPath);
      res.json({ ok: true, bytesWritten: buffer.length, currentSize: stat.size });
    }
  );

  router.post('/apks/upload/complete', async (req: Request, res: Response) => {
    const { appId, versionId, fileName, sha256, totalBytes } = req.body as {
      appId?: string;
      versionId?: string;
      fileName?: string;
      sha256?: string;
      totalBytes?: number;
    };
    if (!isSafeId(appId) || !isSafeId(versionId)) {
      res.status(400).json({ error: 'Invalid appId or versionId.' });
      return;
    }
    const partPath = safeApkPath(`${versionId}.apk.part`);
    const finalPath = safeApkPath(`${versionId}.apk`);
    if (!partPath || !finalPath || !fs.existsSync(partPath)) {
      res.status(404).json({ error: 'Upload part file not found.' });
      return;
    }

    const stat = fs.statSync(partPath);
    if (stat.size <= 0) {
      fs.unlinkSync(partPath);
      res.status(400).json({ error: 'Uploaded APK file is empty.' });
      return;
    }
    if (typeof totalBytes === 'number' && totalBytes > 0 && stat.size !== totalBytes) {
      fs.unlinkSync(partPath);
      res.status(400).json({
        error: `Size mismatch on server: expected ${totalBytes} bytes, received ${stat.size} bytes.`,
      });
      return;
    }

    const actualSha256 = await computeFileSha256(partPath);
    if (typeof sha256 === 'string' && /^[a-f0-9]{64}$/i.test(sha256)) {
      if (actualSha256.toLowerCase() !== sha256.toLowerCase()) {
        fs.unlinkSync(partPath);
        res.status(400).json({
          error: 'SHA-256 checksum mismatch after upload. Please retry.',
        });
        return;
      }
    }

    fs.renameSync(partPath, finalPath);
    const metaPath = safeApkPath(`${versionId}.meta.json`);
    if (metaPath) {
      fs.writeFileSync(
        metaPath,
        JSON.stringify({
          appId,
          versionId,
          fileName: sanitizeDownloadFilename(fileName ?? `${versionId}.apk`),
          sha256: actualSha256,
          sizeBytes: stat.size,
          expectedBytes: totalBytes ?? stat.size,
          completedAt: new Date().toISOString(),
        }),
        'utf-8'
      );
    }

    // Clear any stale tombstone if this versionId is being freshly uploaded
    const store = readCatalog();
    if (store.deletedVersionIds[versionId]) {
      delete store.deletedVersionIds[versionId];
      writeCatalog(store);
    }

    res.json({ ok: true, sizeBytes: stat.size, sha256: actualSha256 });
  });

  router.delete('/apks/upload/:versionId', (req: Request, res: Response) => {
    const { versionId } = req.params;
    if (!isSafeId(versionId)) {
      res.status(400).json({ error: 'Invalid versionId.' });
      return;
    }
    const partPath = safeApkPath(`${versionId}.apk.part`);
    if (partPath && fs.existsSync(partPath)) fs.unlinkSync(partPath);
    res.json({ ok: true });
  });

  // Single-request Multer upload fallback (guarantees exact original APK lands on disk)
  router.post('/apks/upload', upload.single('apk'), async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'No APK file received.' });
      return;
    }
    const versionId = String(req.body?.versionId ?? req.query?.versionId ?? '');
    const appId = String(req.body?.appId ?? '');
    const sha256 = String(req.body?.sha256 ?? '');
    const originalFileName = String(req.body?.fileName ?? req.file.originalname ?? `${versionId}.apk`);

    if (!isSafeId(versionId)) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Valid versionId is required.' });
      return;
    }
    const finalPath = safeApkPath(`${versionId}.apk`);
    if (!finalPath) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }

    const actualSha256 = await computeFileSha256(req.file.path);
    if (sha256 && /^[a-f0-9]{64}$/i.test(sha256) && actualSha256.toLowerCase() !== sha256.toLowerCase()) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'SHA-256 verification failed on uploaded file.' });
      return;
    }

    fs.renameSync(req.file.path, finalPath);
    const stat = fs.statSync(finalPath);
    const metaPath = safeApkPath(`${versionId}.meta.json`);
    if (metaPath) {
      fs.writeFileSync(
        metaPath,
        JSON.stringify({
          appId,
          versionId,
          fileName: sanitizeDownloadFilename(originalFileName),
          sha256: actualSha256,
          sizeBytes: stat.size,
          completedAt: new Date().toISOString(),
        }),
        'utf-8'
      );
    }

    res.json({ ok: true, sizeBytes: stat.size, sha256: actualSha256 });
  });

  router.get('/apks/:versionId/status', (req: Request, res: Response) => {
    const { versionId } = req.params;
    res.setHeader('Cache-Control', 'no-store');
    if (!isSafeId(versionId)) {
      res.status(400).json({ ready: false, error: 'Invalid versionId.' });
      return;
    }
    const store = readCatalog();
    if (store.deletedVersionIds[versionId]) {
      res.json({ ready: false, deleted: true });
      return;
    }
    const apkPath = safeApkPath(`${versionId}.apk`);
    if (!apkPath || !fs.existsSync(apkPath)) {
      res.json({ ready: false, deleted: false });
      return;
    }
    const stat = fs.statSync(apkPath);
    let meta: Record<string, unknown> = {};
    const metaPath = safeApkPath(`${versionId}.meta.json`);
    if (metaPath && fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as Record<string, unknown>;
      } catch {
        meta = {};
      }
    }
    res.json({
      ready: stat.size > 0,
      sizeBytes: stat.size,
      sha256: meta.sha256 ?? null,
      fileName: meta.fileName ?? `${versionId}.apk`,
      deleted: false,
    });
  });

  router.get('/apks/:versionId/download', (req: Request, res: Response) => {
    const { versionId } = req.params;
    if (!isSafeId(versionId)) {
      res.status(400).json({ error: 'Invalid versionId.' });
      return;
    }
    const store = readCatalog();
    if (store.deletedVersionIds[versionId]) {
      res.status(404).json({ error: 'This APK version has been permanently deleted.' });
      return;
    }
    const apkPath = safeApkPath(`${versionId}.apk`);
    if (!apkPath || !fs.existsSync(apkPath)) {
      res.status(404).json({ error: 'APK binary not found on disk.' });
      return;
    }

    let metaFileName = `${versionId}.apk`;
    const metaPath = safeApkPath(`${versionId}.meta.json`);
    if (metaPath && fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as { fileName?: string };
        if (meta.fileName) metaFileName = meta.fileName;
      } catch {
        // Ignore
      }
    }

    const requestedName =
      typeof req.query.filename === 'string' && req.query.filename.trim()
        ? req.query.filename
        : metaFileName;
    const stat = fs.statSync(apkPath);

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', buildContentDisposition(requestedName));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Accept-Ranges', 'bytes');

    const range = req.headers.range;
    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? Math.min(stat.size - 1, parseInt(match[2], 10)) : stat.size - 1;
        if (start >= 0 && start <= end) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(apkPath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(apkPath).pipe(res);
  });

  router.delete('/apks/:versionId', (req: Request, res: Response) => {
    const { versionId } = req.params;
    if (!isSafeId(versionId)) {
      res.status(400).json({ error: 'Invalid versionId.' });
      return;
    }
    deleteVersionFiles(versionId);
    const store = readCatalog();
    const target = store.versions.find((v) => String(v.id) === versionId);
    const appId = target ? String(target.appId ?? '') : '';

    store.deletedVersionIds[versionId] = new Date().toISOString();
    store.versions = store.versions.filter((v) => String(v.id) !== versionId);
    store.downloadStats = store.downloadStats.filter((s) => String(s.versionId) !== versionId);

    // Promote the highest remaining published version if the active latest was deleted
    if (appId) {
      const remaining = store.versions
        .filter((v) => String(v.appId) === appId && v.status === 'published')
        .sort((a, b) => Number(b.versionCode ?? 0) - Number(a.versionCode ?? 0));
      const nextLatestId = remaining[0] ? String(remaining[0].id) : null;
      store.versions = store.versions.map((v) =>
        String(v.appId) === appId ? { ...v, isLatest: nextLatestId !== null && String(v.id) === nextLatestId } : v
      );
      store.apps = store.apps.map((a) => {
        if (String(a.id) !== appId) return a;
        if (String(a.latestPublishedVersionId ?? '') === versionId) {
          return {
            ...a,
            latestPublishedVersionId: nextLatestId,
            updatedAt: new Date().toISOString(),
          };
        }
        return a;
      });
    }

    writeCatalog(store);
    res.json({ ok: true });
  });

  const handlePurge = (_req: Request, res: Response) => {
    try {
      for (const entry of fs.readdirSync(APKS_DIR)) {
        const p = safeApkPath(entry);
        if (p) fs.unlinkSync(p);
      }
      writeCatalog({ ...DEFAULT_CATALOG, updatedAt: new Date().toISOString() });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to purge disk storage.' });
    }
  };
  router.post('/apks/purge', handlePurge);
  router.post('/apks/purge-all', handlePurge);

  // Server-side CI/CD trigger proxy (tokens stay server-side only)
  router.post('/pipeline/trigger', async (req: Request, res: Response) => {
    const { event, appId, appName, version, actorEmail } = req.body as {
      event?: string;
      appId?: string | null;
      appName?: string | null;
      version?: string | null;
      actorEmail?: string;
    };

    const githubRepo = process.env.GITHUB_REPO?.trim() ?? '';
    const githubToken = process.env.GITHUB_TOKEN?.trim() ?? '';
    const deployHookUrl = process.env.DEPLOY_HOOK_URL?.trim() ?? '';

    if (githubRepo && githubToken && /^[\w.-]+\/[\w.-]+$/.test(githubRepo)) {
      try {
        const ghRes = await fetch(`https://api.github.com/repos/${githubRepo}/dispatches`, {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${githubToken}`,
            'User-Agent': 'AppDrop-Server',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            event_type: (event ?? 'pipeline_rebuild').replace(/\./g, '_'),
            client_payload: { appId, appName, version, actorEmail },
          }),
        });
        if (ghRes.ok) {
          res.json({
            status: 'triggered',
            target: `github:${githubRepo}`,
            message: 'GitHub Actions repository_dispatch triggered successfully.',
          });
          return;
        }
        res.json({
          status: 'failed',
          target: `github:${githubRepo}`,
          message: `GitHub API returned HTTP ${ghRes.status}.`,
        });
        return;
      } catch {
        res.json({
          status: 'failed',
          target: `github:${githubRepo}`,
          message: 'Network error calling GitHub dispatches API.',
        });
        return;
      }
    }

    if (deployHookUrl && isSafeExternalWebhookUrl(deployHookUrl)) {
      try {
        const hookRes = await fetch(deployHookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event_type: event ?? 'pipeline_rebuild', appId, appName, version }),
        });
        res.json({
          status: hookRes.ok ? 'triggered' : 'failed',
          target: 'deploy-hook',
          message: hookRes.ok
            ? 'Deploy webhook dispatched successfully.'
            : `Deploy webhook responded with HTTP ${hookRes.status}.`,
        });
        return;
      } catch {
        res.json({
          status: 'failed',
          target: 'deploy-hook',
          message: 'Failed to reach configured deploy webhook.',
        });
        return;
      }
    }

    res.json({
      status: 'queued',
      target: 'unconfigured',
      message: 'No GITHUB_REPO/GITHUB_TOKEN or DEPLOY_HOOK_URL configured on server.',
    });
  });

  return router;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  const apiRouter = createApiRouter();
  app.use('/api', apiRouter);
  app.use('/App-drop/api', apiRouter);

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/App-drop', express.static(distDir));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AppDrop server listening on http://localhost:${PORT}`);
  });
}

void startServer();
