import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import type {
  AdminUser,
  AppRecord,
  AuditAction,
  AuditLog,
  BackendStatus,
  DeletedTombstones,
  DeploymentEvent,
  DownloadStat,
  QuotaStatus,
  RouteName,
  SystemConfig,
  UploadProgressInfo,
  VersionRecord,
} from '../types';
import {
  DEFAULT_SYSTEM_CONFIG,
  INITIAL_APPS,
  INITIAL_VERSIONS,
  generateAppIconDataUri,
  isLegacyDemoApp,
  isLegacyDemoVersion,
  sanitizeId,
} from '../lib/seedData';
import {
  OperationType,
  applyRemoteQuotaState,
  clearQuotaExceededAndReconnect,
  firebaseAuth,
  firestoreDb,
  getQuotaStatus,
  handleFirestoreError,
  isFirebaseConfigured,
  runFirestoreWriteWithTimeout,
  shouldAttemptFirestoreWrite,
  subscribeQuotaStatus,
  verifyAuthorizedAdminEmail,
} from '../lib/firebase';
import { inspectApkFile, validateApkAgainstApp } from '../lib/apkValidator';
import {
  deleteApkBinary,
  getApkBinary,
  probeApkDownloadReadiness,
  purgeAllLocalBinaries,
  saveApkBinary,
  verifyApkBinary,
} from '../lib/binaryStorage';
import {
  applyRollback,
  canRollbackToVersion,
  collectCascadeVersionTargets,
  filterOutDeletedAppRecords,
  mergeDeletedTombstones,
  mergeServerCatalogApps,
  mergeServerCatalogVersions,
  parseDeletedTombstones,
  removeDeletedTombstone,
} from '../lib/versionPolicy';
import { generateRequestId, recordDownloadEvent } from '../lib/analyticsTracker';
import {
  resolveApkDownloadFileName,
  resolveImmediateDownloadHref,
  triggerBrowserDownload,
} from '../lib/downloadHelper';
import { triggerDeploymentPipeline } from '../lib/pipelineTrigger';

const LS_KEYS = {
  theme: 'appdrop_theme',
  apps: 'appdrop_apps_cache',
  versions: 'appdrop_versions_cache',
  stats: 'appdrop_stats_cache',
  logs: 'appdrop_logs_cache',
  events: 'appdrop_deployment_events_cache',
  config: 'appdrop_config_cache',
  tombstones: 'appdrop_deleted_tombstones_v1',
};

const REALTIME_CHANNEL = 'appdrop_realtime_channel';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function parseHashRoute(hash: string): {
  route: RouteName;
  appId: string | null;
  category: string;
} {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean) return { route: 'home', appId: null, category: 'All' };
  if (clean.startsWith('apps/')) {
    return { route: 'app-details', appId: decodeURIComponent(clean.slice(5)), category: 'All' };
  }
  if (clean.startsWith('categories/')) {
    return {
      route: 'categories',
      appId: null,
      category: decodeURIComponent(clean.slice(11)) || 'All',
    };
  }
  if (clean === 'portal') {
    return { route: 'admin-login', appId: null, category: 'All' };
  }
  const simpleRoutes: RouteName[] = [
    'about',
    'privacy',
    'terms',
    'contact',
    'install-guide',
    'admin-login',
    'admin-dashboard',
    'admin-apps',
    'admin-upload',
    'admin-versions',
    'admin-analytics',
    'admin-storage',
    'admin-activity',
    'admin-settings',
  ];
  if (simpleRoutes.includes(clean as RouteName)) {
    return { route: clean as RouteName, appId: null, category: 'All' };
  }
  return { route: 'home', appId: null, category: 'All' };
}

function routeToHash(route: RouteName, appId?: string | null, category?: string): string {
  if (route === 'app-details' && appId) return `#/apps/${encodeURIComponent(appId)}`;
  if (route === 'categories' && category && category !== 'All') {
    return `#/categories/${encodeURIComponent(category)}`;
  }
  if (route === 'admin-login') return '#/portal';
  if (route === 'home') return '#/';
  return `#/${route}`;
}

export interface UploadApkPayload {
  targetAppId?: string;
  createNewApp?: {
    name: string;
    packageName: string;
    shortDescription: string;
    description: string;
    category: string;
    tags: string[];
    featured?: boolean;
    iconPath?: string;
  };
  file: File;
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  iconPath?: string;
  detailsOverride?: string;
  sha256Override?: string;
  signingCertOverride?: string;
}

interface AppContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  currentRoute: RouteName;
  selectedAppId: string | null;
  selectedCategory: string;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  setSelectedCategory: (cat: string) => void;
  navigateTo: (route: RouteName, appId?: string | null, category?: string) => void;

  apps: AppRecord[];
  publishedApps: AppRecord[];
  versions: VersionRecord[];
  downloadStats: DownloadStat[];
  auditLogs: AuditLog[];
  deploymentEvents: DeploymentEvent[];
  systemConfig: SystemConfig;

  user: AdminUser | null;
  isAdmin: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithPortalEmail: (emailInput: string) => Promise<boolean>;
  signOutAdmin: () => Promise<void>;

  backendStatus: BackendStatus;
  quotaStatus: QuotaStatus;
  reconnectFirestore: () => Promise<boolean>;
  isInitialSyncLoading: boolean;

  uploadProgress: UploadProgressInfo;
  resetUploadProgress: () => void;
  cancelApkUpload: () => void;
  startApkUpload: (payload: UploadApkPayload) => Promise<{ ok: boolean; error?: string; appId?: string; versionId?: string }>;
  pendingDownloadError: string | null;
  clearDownloadError: () => void;

  createApp: (input: Omit<AppRecord, 'id' | 'createdAt' | 'updatedAt' | 'archivedAt' | 'latestPublishedVersionId'> & { id?: string }) => AppRecord;
  updateApp: (appId: string, patch: Partial<AppRecord>) => void;
  archiveApp: (appId: string) => void;
  restoreApp: (appId: string) => void;
  deleteApp: (appId: string) => Promise<{ ok: boolean; error?: string }>;
  deleteVersion: (versionId: string) => Promise<{ ok: boolean; error?: string }>;

  rollbackVersion: (appId: string, targetVersionId: string) => { ok: boolean; error?: string };
  archiveVersion: (versionId: string) => void;
  restoreVersion: (versionId: string) => void;

  updateSystemConfig: (patch: Partial<SystemConfig>) => void;
  purgeAllStorage: () => Promise<void>;
  triggerManualPipeline: () => Promise<DeploymentEvent>;
  downloadApk: (app: AppRecord, version: VersionRecord) => Promise<void>;
  refreshCatalog: () => Promise<void>;
  getAppById: (appId: string | null) => AppRecord | null;
  getVersionsForApp: (appId: string) => VersionRecord[];
  getLatestVersionForApp: (app: AppRecord) => VersionRecord | null;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem(LS_KEYS.theme);
      if (saved === 'light' || saved === 'dark') return saved;
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
    } catch {
      // Ignore
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(LS_KEYS.theme, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const initialRoute = useMemo(() => parseHashRoute(window.location.hash), []);
  const [currentRoute, setCurrentRoute] = useState<RouteName>(initialRoute.route);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(initialRoute.appId);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialRoute.category);
  const [searchQuery, setSearchQuery] = useState('');

  const deletedTombstonesRef = useRef<DeletedTombstones>(
    parseDeletedTombstones(
      typeof window !== 'undefined' ? window.localStorage.getItem(LS_KEYS.tombstones) : null
    )
  );
  const seenRequestIdsRef = useRef<Set<string>>(new Set());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const inFlightMutationsRef = useRef(0);

  const [apps, setApps] = useState<AppRecord[]>(() => {
    const cached = readJson<AppRecord[]>(LS_KEYS.apps, INITIAL_APPS).filter((a) => !isLegacyDemoApp(a));
    return filterOutDeletedAppRecords(cached, deletedTombstonesRef.current);
  });
  const [versions, setVersions] = useState<VersionRecord[]>(() => {
    const cached = readJson<VersionRecord[]>(LS_KEYS.versions, INITIAL_VERSIONS).filter(
      (v) => !isLegacyDemoVersion(v)
    );
    return filterOutDeletedAppRecords(cached, deletedTombstonesRef.current);
  });
  const [downloadStats, setDownloadStats] = useState<DownloadStat[]>(() =>
    readJson<DownloadStat[]>(LS_KEYS.stats, [])
  );
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() =>
    readJson<AuditLog[]>(LS_KEYS.logs, [])
  );
  const [deploymentEvents, setDeploymentEvents] = useState<DeploymentEvent[]>(() =>
    readJson<DeploymentEvent[]>(LS_KEYS.events, [])
  );
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(() => ({
    ...DEFAULT_SYSTEM_CONFIG,
    ...readJson<Partial<SystemConfig>>(LS_KEYS.config, {}),
  }));

  const [user, setUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const [backendStatus, setBackendStatus] = useState<BackendStatus>({
    checked: false,
    available: false,
    apiBasePath: '',
  });
  const [quotaStatus, setQuotaStatus] = useState<QuotaStatus>(() => getQuotaStatus());
  const [isInitialSyncLoading, setIsInitialSyncLoading] = useState(true);
  const [pendingDownloadError, setPendingDownloadError] = useState<string | null>(null);

  const [uploadProgress, setUploadProgress] = useState<UploadProgressInfo>({
    stage: 'idle',
    progress: 0,
    message: '',
  });

  const isAdmin = Boolean(user?.isAdmin);
  const hasVerifiedFirebaseAdmin = Boolean(user?.isAdmin && !user?.isPreviewSession);

  const appsRef = useRef<AppRecord[]>(apps);
  const versionsRef = useRef<VersionRecord[]>(versions);
  const backendStatusRef = useRef<BackendStatus>(backendStatus);

  useEffect(() => {
    appsRef.current = apps;
    writeJson(LS_KEYS.apps, apps);
  }, [apps]);
  useEffect(() => {
    versionsRef.current = versions;
    writeJson(LS_KEYS.versions, versions);
  }, [versions]);
  useEffect(() => {
    backendStatusRef.current = backendStatus;
  }, [backendStatus]);
  useEffect(() => writeJson(LS_KEYS.stats, downloadStats), [downloadStats]);
  useEffect(() => writeJson(LS_KEYS.logs, auditLogs), [auditLogs]);
  useEffect(() => writeJson(LS_KEYS.events, deploymentEvents), [deploymentEvents]);
  useEffect(() => writeJson(LS_KEYS.config, systemConfig), [systemConfig]);

  useEffect(() => subscribeQuotaStatus(setQuotaStatus), []);

  const broadcast = useCallback((type: string, payload?: unknown) => {
    try {
      channelRef.current?.postMessage({ type, payload, ts: Date.now() });
    } catch {
      // Ignore
    }
  }, []);

  const addAuditLog = useCallback(
    (
      action: AuditAction,
      details: string,
      opts: { appId?: string | null; versionId?: string | null; result?: 'success' | 'failure' } = {}
    ) => {
      const entry: AuditLog = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        actorUid: user?.uid ?? 'portal-user',
        actorEmail: user?.email ?? 'portal-user',
        action,
        appId: opts.appId ?? null,
        versionId: opts.versionId ?? null,
        createdAt: new Date().toISOString(),
        requestId: generateRequestId(),
        result: opts.result ?? 'success',
        details,
      };
      setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
      if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
        void runFirestoreWriteWithTimeout(
          setDoc(doc(firestoreDb, 'auditLogs', entry.id), entry),
          3000,
          'audit_log'
        );
      }
    },
    [hasVerifiedFirebaseAdmin, user]
  );

  const navigateTo = useCallback((route: RouteName, appId?: string | null, category?: string) => {
    setCurrentRoute(route);
    if (appId !== undefined) setSelectedAppId(appId);
    if (category !== undefined) setSelectedCategory(category);
    else if (route === 'home') setSelectedCategory('All');

    const targetHash = routeToHash(route, appId ?? null, category);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute(window.location.hash);
      setCurrentRoute(next.route);
      setSelectedAppId(next.appId);
      if (next.route === 'categories') setSelectedCategory(next.category);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const persistTombstones = useCallback((next: DeletedTombstones) => {
    deletedTombstonesRef.current = next;
    writeJson(LS_KEYS.tombstones, next);
  }, []);

  const applyServerCatalog = useCallback(
    (
      data: {
        apps?: AppRecord[];
        versions?: VersionRecord[];
        deletedAppIds?: Record<string, string>;
        deletedVersionIds?: Record<string, string>;
        downloadStats?: DownloadStat[];
        systemConfig?: Partial<SystemConfig>;
        firestoreQuota?: QuotaStatus | null;
      },
      authoritative = false
    ) => {
      const mergedTombstones = mergeDeletedTombstones(deletedTombstonesRef.current, {
        appIds: data.deletedAppIds,
        versionIds: data.deletedVersionIds,
      });
      persistTombstones(mergedTombstones);

      if (Array.isArray(data.apps)) {
        const cleanServerApps = filterOutDeletedAppRecords(
          data.apps.filter((a) => !isLegacyDemoApp(a)),
          mergedTombstones
        ).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
        if (authoritative && inFlightMutationsRef.current === 0) {
          appsRef.current = cleanServerApps;
          setApps(cleanServerApps);
        } else {
          setApps((prev) => mergeServerCatalogApps(prev, cleanServerApps, mergedTombstones));
        }
      }
      if (Array.isArray(data.versions)) {
        const cleanServerVersions = filterOutDeletedAppRecords(
          data.versions.filter((v) => !isLegacyDemoVersion(v)),
          mergedTombstones
        ).sort((a, b) => b.versionCode - a.versionCode);
        if (authoritative && inFlightMutationsRef.current === 0) {
          versionsRef.current = cleanServerVersions;
          setVersions(cleanServerVersions);
        } else {
          setVersions((prev) =>
            mergeServerCatalogVersions(prev, cleanServerVersions, mergedTombstones)
          );
        }
      }
      if (Array.isArray(data.downloadStats)) {
        if (authoritative && inFlightMutationsRef.current === 0) {
          setDownloadStats(
            data.downloadStats.filter(
              (s) =>
                !mergedTombstones.appIds[s.appId] &&
                !mergedTombstones.versionIds[s.versionId]
            )
          );
        } else if (data.downloadStats.length > 0) {
          setDownloadStats((prev) => {
            const map = new Map<string, DownloadStat>();
            for (const s of prev) {
              if (!mergedTombstones.appIds[s.appId] && !mergedTombstones.versionIds[s.versionId]) {
                map.set(s.id, s);
              }
            }
            for (const s of data.downloadStats!) {
              if (mergedTombstones.appIds[s.appId] || mergedTombstones.versionIds[s.versionId]) {
                continue;
              }
              const ex = map.get(s.id);
              if (!ex || (s.requestCount ?? 0) >= (ex.requestCount ?? 0)) map.set(s.id, s);
            }
            return Array.from(map.values());
          });
        }
      }
      if (data.systemConfig && typeof data.systemConfig === 'object') {
        setSystemConfig((prev) => ({
          ...prev,
          ...data.systemConfig,
        }));
      }
      if (data.firestoreQuota) {
        applyRemoteQuotaState(data.firestoreQuota);
      }
    },
    [persistTombstones]
  );

  const probeBackend = useCallback(async (): Promise<BackendStatus> => {
    const candidates = ['', '/App-drop'];
    const envBackend = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_BACKEND_URL;
    if (envBackend) candidates.unshift(envBackend.replace(/\/$/, ''));

    for (const prefix of candidates) {
      try {
        const res = await fetch(`${prefix}/api/catalog?_t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
          const data = await res.json();
          const nextStatus: BackendStatus = { checked: true, available: true, apiBasePath: prefix };
          backendStatusRef.current = nextStatus;
          setBackendStatus(nextStatus);
          applyServerCatalog(data, true);
          setIsInitialSyncLoading(false);
          return nextStatus;
        }
      } catch {
        // Try next candidate
      }
    }
    const offlineStatus: BackendStatus = {
      checked: true,
      available: false,
      apiBasePath: backendStatusRef.current.apiBasePath,
    };
    backendStatusRef.current = offlineStatus;
    setBackendStatus(offlineStatus);
    setIsInitialSyncLoading(false);
    return offlineStatus;
  }, [applyServerCatalog]);

  const probeAndRefreshCatalog = useCallback(async () => {
    await probeBackend();
  }, [probeBackend]);

  const ensureBackendProbed = useCallback(async (): Promise<BackendStatus> => {
    if (backendStatusRef.current.available) return backendStatusRef.current;
    return probeBackend();
  }, [probeBackend]);

  useEffect(() => {
    void probeAndRefreshCatalog();
  }, [probeAndRefreshCatalog]);

  // Poll Express catalog every 3s when visible & reachable, plus on focus/visibility/hashchange
  useEffect(() => {
    if (!backendStatus.available) return;
    const interval = setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void probeAndRefreshCatalog();
      }
    }, 3000);
    const onRefresh = () => void probeAndRefreshCatalog();
    window.addEventListener('focus', onRefresh);
    window.addEventListener('hashchange', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('hashchange', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
    };
  }, [backendStatus.available, probeAndRefreshCatalog]);

  // BroadcastChannel multi-tab sync
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(REALTIME_CHANNEL);
    channelRef.current = ch;
    ch.onmessage = (event) => {
      const msg = event.data as { type?: string; payload?: { appId?: string; versionId?: string } };
      if (!msg?.type) return;
      if (msg.type === 'STORAGE_PURGED') {
        appsRef.current = [];
        versionsRef.current = [];
        setApps([]);
        setVersions([]);
        setDownloadStats([]);
        return;
      }
      if (msg.type === 'APP_DELETED' && msg.payload?.appId) {
        const appId = msg.payload.appId;
        appsRef.current = appsRef.current.filter((a) => a.id !== appId);
        versionsRef.current = versionsRef.current.filter((v) => v.appId !== appId);
        setApps((prev) => prev.filter((a) => a.id !== appId));
        setVersions((prev) => prev.filter((v) => v.appId !== appId));
        setDownloadStats((prev) => prev.filter((s) => s.appId !== appId));
        return;
      }
      if (msg.type === 'VERSION_DELETED' && msg.payload?.versionId) {
        const vid = msg.payload.versionId;
        versionsRef.current = versionsRef.current.filter((v) => v.id !== vid);
        setVersions((prev) => prev.filter((v) => v.id !== vid));
        setDownloadStats((prev) => prev.filter((s) => s.versionId !== vid));
        void probeAndRefreshCatalog();
        return;
      }
      void probeAndRefreshCatalog();
    };
    return () => ch.close();
  }, [probeAndRefreshCatalog]);

  // Firebase Auth listener with strict authorized email hash check
  useEffect(() => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      setAuthLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(firebaseAuth, (fbUser) => {
      if (!fbUser) {
        setUser((prev) => (prev?.isPreviewSession ? prev : null));
        setAuthLoading(false);
        return;
      }
      void (async () => {
        const authorized =
          fbUser.emailVerified && (await verifyAuthorizedAdminEmail(fbUser.email));
        if (!authorized) {
          try {
            if (firebaseAuth) await signOut(firebaseAuth);
          } catch {
            // Ignore
          }
          setUser(null);
          setAuthError('Access denied. This account is not authorized.');
        } else {
          setAuthError(null);
          setUser({
            uid: fbUser.uid,
            email: fbUser.email ?? '',
            displayName: fbUser.displayName ?? 'Portal User',
            photoURL: fbUser.photoURL ?? null,
            emailVerified: fbUser.emailVerified,
            isAdmin: true,
          });
        }
        setAuthLoading(false);
      })();
    });
    return () => unsub();
  }, []);

  // Firestore real-time listeners (bounded with limit for quota efficiency).
  // Only run unfiltered admin list queries when backed by a verified Firebase Auth admin session.
  useEffect(() => {
    if (!isFirebaseConfigured || !firestoreDb || quotaStatus.exceeded) return;
    const appsPath = 'apps';
    const appsQuery = hasVerifiedFirebaseAdmin
      ? query(collection(firestoreDb, appsPath), limit(100))
      : query(collection(firestoreDb, appsPath), where('status', '==', 'published'), limit(100));
    const unsubApps = onSnapshot(
      appsQuery,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as AppRecord)
          .filter((a) => !isLegacyDemoApp(a));
        setApps((prev) => mergeServerCatalogApps(prev, rows, deletedTombstonesRef.current));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, appsPath);
      }
    );

    const versionsPath = 'versions';
    const versionsQuery = hasVerifiedFirebaseAdmin
      ? query(collection(firestoreDb, versionsPath), limit(200))
      : query(
          collection(firestoreDb, versionsPath),
          where('status', '==', 'published'),
          limit(200)
        );
    const unsubVersions = onSnapshot(
      versionsQuery,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as VersionRecord)
          .filter((v) => !isLegacyDemoVersion(v));
        setVersions((prev) => mergeServerCatalogVersions(prev, rows, deletedTombstonesRef.current));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, versionsPath);
      }
    );
    return () => {
      unsubApps();
      unsubVersions();
    };
  }, [hasVerifiedFirebaseAdmin, quotaStatus.exceeded]);

  const signInWithPortalEmail = useCallback(async (emailInput: string): Promise<boolean> => {
    setAuthError(null);
    const normalized = emailInput.trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) {
      setAuthError('Access denied. This account is not authorized.');
      return false;
    }
    const authorized = await verifyAuthorizedAdminEmail(normalized);
    if (!authorized) {
      setUser(null);
      setAuthError('Access denied. This account is not authorized.');
      return false;
    }
    setUser({
      uid: 'portal-session',
      email: normalized,
      displayName: 'Portal User',
      photoURL: null,
      emailVerified: false,
      isAdmin: true,
      isPreviewSession: true,
    });
    return true;
  }, []);

  const signOutAdmin = useCallback(async () => {
    setAuthError(null);
    if (firebaseAuth && isFirebaseConfigured) {
      try {
        await signOut(firebaseAuth);
      } catch {
        // Ignore
      }
    }
    setUser(null);
    if (currentRoute.startsWith('admin-') && currentRoute !== 'admin-login') {
      navigateTo('home');
    }
  }, [currentRoute, navigateTo]);

  const reconnectFirestore = useCallback(async () => {
    return clearQuotaExceededAndReconnect(backendStatus.apiBasePath);
  }, [backendStatus.apiBasePath]);

  const syncAppToServer = useCallback(
    async (app: AppRecord): Promise<boolean> => {
      let ok = true;
      const liveBackend = await ensureBackendProbed();
      if (liveBackend.available) {
        const prefix = liveBackend.apiBasePath.replace(/\/$/, '');
        try {
          const res = await fetch(`${prefix}/api/catalog/app`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ app }),
          });
          ok = res.ok;
        } catch {
          ok = false;
        }
      }
      if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
        void runFirestoreWriteWithTimeout(
          setDoc(doc(firestoreDb, 'apps', app.id), app),
          3500,
          'app_write'
        );
      }
      return ok;
    },
    [ensureBackendProbed, hasVerifiedFirebaseAdmin]
  );

  const createApp = useCallback(
    (
      input: Omit<
        AppRecord,
        'id' | 'createdAt' | 'updatedAt' | 'archivedAt' | 'latestPublishedVersionId'
      > & { id?: string }
    ): AppRecord => {
      const now = new Date().toISOString();
      const id = sanitizeId(input.id || input.name || input.packageName);
      const record: AppRecord = {
        ...input,
        id,
        iconPath: input.iconPath || generateAppIconDataUri(input.name, input.category),
        latestPublishedVersionId: null,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      };
      persistTombstones(removeDeletedTombstone(deletedTombstonesRef.current, id));
      const nextApps = [record, ...appsRef.current.filter((a) => a.id !== id)];
      appsRef.current = nextApps;
      setApps(nextApps);
      inFlightMutationsRef.current += 1;
      void syncAppToServer(record).finally(() => {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      });
      addAuditLog('app.created', `Created app "${record.name}" (${record.packageName})`, {
        appId: record.id,
      });
      broadcast('APP_UPDATED', { appId: record.id });
      return record;
    },
    [addAuditLog, broadcast, persistTombstones, syncAppToServer]
  );

  const updateApp = useCallback(
    (appId: string, patch: Partial<AppRecord>) => {
      const current = appsRef.current.find((a) => a.id === appId);
      if (!current) return;
      const updated: AppRecord = { ...current, ...patch, updatedAt: new Date().toISOString() };
      const nextApps = appsRef.current.map((a) => (a.id === appId ? updated : a));
      appsRef.current = nextApps;
      setApps(nextApps);
      inFlightMutationsRef.current += 1;
      void syncAppToServer(updated).finally(() => {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      });
      addAuditLog('app.updated', `Updated metadata for "${updated.name}"`, {
        appId,
      });
      broadcast('APP_UPDATED', { appId });
    },
    [addAuditLog, broadcast, syncAppToServer]
  );

  const archiveApp = useCallback(
    (appId: string) => {
      updateApp(appId, { status: 'archived', archivedAt: new Date().toISOString() });
      addAuditLog('app.archived', `Archived app ${appId}`, { appId });
      broadcast('APP_ARCHIVED', { appId });
    },
    [addAuditLog, broadcast, updateApp]
  );

  const restoreApp = useCallback(
    (appId: string) => {
      updateApp(appId, { status: 'published', archivedAt: null });
      addAuditLog('app.restored', `Restored app ${appId} to published catalog`, { appId });
      broadcast('APP_RESTORED', { appId });
    },
    [addAuditLog, broadcast, updateApp]
  );

  const deleteApp = useCallback(
    async (appId: string): Promise<{ ok: boolean; error?: string }> => {
      inFlightMutationsRef.current += 1;
      try {
        const liveBackend = await ensureBackendProbed();
        const targetVersions = versionsRef.current.filter((v) => v.appId === appId);
        const targetVersionIds = collectCascadeVersionTargets(appId, versionsRef.current);

        if (liveBackend.available) {
          const prefix = liveBackend.apiBasePath.replace(/\/$/, '');
          const res = await fetch(`${prefix}/api/catalog/apps/${encodeURIComponent(appId)}`, {
            method: 'DELETE',
          });
          if (!res.ok) {
            let errMsg = `Server failed to delete app (HTTP ${res.status}).`;
            try {
              const errData = (await res.json()) as { error?: string };
              if (errData?.error) errMsg = errData.error;
            } catch {
              // Keep default message
            }
            return { ok: false, error: errMsg };
          }
        }

        const now = new Date().toISOString();
        const nextTombstones: DeletedTombstones = {
          appIds: { ...deletedTombstonesRef.current.appIds, [appId]: now },
          versionIds: {
            ...deletedTombstonesRef.current.versionIds,
            ...Object.fromEntries(targetVersionIds.map((vid) => [vid, now])),
          },
        };
        persistTombstones(nextTombstones);

        const nextApps = appsRef.current.filter((a) => a.id !== appId);
        const nextVersions = versionsRef.current.filter((v) => v.appId !== appId);
        appsRef.current = nextApps;
        versionsRef.current = nextVersions;
        setApps(nextApps);
        setVersions(nextVersions);
        setDownloadStats((prev) => prev.filter((s) => s.appId !== appId));
        broadcast('APP_DELETED', { appId });

        for (const vid of targetVersionIds) {
          const vObj = targetVersions.find((v) => v.id === vid);
          await deleteApkBinary(appId, vid, vObj?.originalFileName, liveBackend.apiBasePath, {
            skipExpressDelete: liveBackend.available,
          });
          if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
            void runFirestoreWriteWithTimeout(
              deleteDoc(doc(firestoreDb, 'versions', vid)),
              3000,
              'delete_version'
            );
            void runFirestoreWriteWithTimeout(
              deleteDoc(doc(firestoreDb, 'apps', appId, 'versions', vid)),
              3000,
              'delete_sub_version'
            );
          }
        }

        if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
          void runFirestoreWriteWithTimeout(
            deleteDoc(doc(firestoreDb, 'apps', appId)),
            3000,
            'delete_app'
          );
        }

        addAuditLog(
          'app.deleted',
          `Permanently deleted app ${appId} and ${targetVersionIds.length} version(s)`,
          { appId }
        );

        if (systemConfig.deploymentConfig?.autoDeployOnMutation) {
          const ev = await triggerDeploymentPipeline({
            event: 'app.deleted',
            appId,
            actorEmail: user?.email ?? 'portal-user',
            apiBasePath: liveBackend.apiBasePath,
            backendAvailable: liveBackend.available,
          });
          setDeploymentEvents((prev) => [ev, ...prev].slice(0, 50));
        }

        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to permanently delete app.';
        return { ok: false, error: msg };
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      }
    },
    [
      addAuditLog,
      broadcast,
      ensureBackendProbed,
      hasVerifiedFirebaseAdmin,
      persistTombstones,
      systemConfig,
      user,
    ]
  );

  const deleteVersion = useCallback(
    async (versionId: string): Promise<{ ok: boolean; error?: string }> => {
      const target = versionsRef.current.find((v) => v.id === versionId);
      if (!target) return { ok: false, error: 'Version not found.' };
      inFlightMutationsRef.current += 1;
      try {
        const liveBackend = await ensureBackendProbed();
        if (liveBackend.available) {
          const prefix = liveBackend.apiBasePath.replace(/\/$/, '');
          const res = await fetch(`${prefix}/api/apks/${encodeURIComponent(versionId)}`, {
            method: 'DELETE',
          });
          if (!res.ok) {
            let errMsg = `Server failed to delete version (HTTP ${res.status}).`;
            try {
              const errData = (await res.json()) as { error?: string };
              if (errData?.error) errMsg = errData.error;
            } catch {
              // Keep default message
            }
            return { ok: false, error: errMsg };
          }
        }

        const now = new Date().toISOString();
        persistTombstones({
          appIds: { ...deletedTombstonesRef.current.appIds },
          versionIds: { ...deletedTombstonesRef.current.versionIds, [versionId]: now },
        });

        const remaining = versionsRef.current.filter((v) => v.id !== versionId);
        const remainingForApp = remaining
          .filter((v) => v.appId === target.appId && v.status === 'published')
          .sort((a, b) => b.versionCode - a.versionCode);
        const nextLatestId = remainingForApp[0]?.id ?? null;

        const nextVersions = remaining.map((v) =>
          v.appId === target.appId ? { ...v, isLatest: v.id === nextLatestId } : v
        );
        const nextApps = appsRef.current.map((a) =>
          a.id === target.appId && (a.latestPublishedVersionId === versionId || !nextLatestId)
            ? { ...a, latestPublishedVersionId: nextLatestId, updatedAt: now }
            : a
        );

        versionsRef.current = nextVersions;
        appsRef.current = nextApps;
        setVersions(nextVersions);
        setApps(nextApps);
        setDownloadStats((prev) => prev.filter((s) => s.versionId !== versionId));

        await deleteApkBinary(
          target.appId,
          versionId,
          target.originalFileName,
          liveBackend.apiBasePath,
          { skipExpressDelete: liveBackend.available }
        );

        if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
          void runFirestoreWriteWithTimeout(
            deleteDoc(doc(firestoreDb, 'versions', versionId)),
            3000,
            'delete_version'
          );
          void runFirestoreWriteWithTimeout(
            deleteDoc(doc(firestoreDb, 'apps', target.appId, 'versions', versionId)),
            3000,
            'delete_sub_version'
          );
        }

        broadcast('VERSION_DELETED', { appId: target.appId, versionId });
        addAuditLog(
          'app.deleted',
          `Permanently deleted version v${target.versionName} (${versionId})`,
          { appId: target.appId, versionId }
        );
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete version.';
        return { ok: false, error: msg };
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      }
    },
    [addAuditLog, broadcast, ensureBackendProbed, hasVerifiedFirebaseAdmin, persistTombstones]
  );

  const rollbackVersion = useCallback(
    (appId: string, targetVersionId: string): { ok: boolean; error?: string } => {
      const app = appsRef.current.find((a) => a.id === appId);
      const target = versionsRef.current.find((v) => v.id === targetVersionId);
      if (!app || !target) return { ok: false, error: 'App or target version not found.' };
      const check = canRollbackToVersion(app, target);
      if (!check.allowed) return { ok: false, error: check.reason };

      const { updatedApp, updatedVersions } = applyRollback(
        app,
        targetVersionId,
        versionsRef.current
      );
      appsRef.current = appsRef.current.map((a) => (a.id === appId ? updatedApp : a));
      versionsRef.current = updatedVersions;
      setApps(appsRef.current);
      setVersions(updatedVersions);
      inFlightMutationsRef.current += 1;
      void (async () => {
        try {
          await syncAppToServer(updatedApp);
          const liveBackend = backendStatusRef.current;
          if (liveBackend.available) {
            const prefix = liveBackend.apiBasePath.replace(/\/$/, '');
            await fetch(`${prefix}/api/catalog/version`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                version: { ...target, isLatest: true },
                latestVersionId: targetVersionId,
              }),
            });
          }
        } catch {
          // Non-fatal
        } finally {
          inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        }
      })();

      addAuditLog(
        'version.rollback',
        `Rolled back "${app.name}" active release to v${target.versionName} (${target.versionCode})`,
        { appId, versionId: targetVersionId }
      );
      broadcast('VERSION_ROLLBACK', { appId, versionId: targetVersionId });
      return { ok: true };
    },
    [addAuditLog, broadcast, syncAppToServer]
  );

  const archiveVersion = useCallback(
    (versionId: string) => {
      const target = versionsRef.current.find((v) => v.id === versionId);
      if (!target) return;
      const updated = { ...target, status: 'archived' as const, isLatest: false };
      const nextVersions = versionsRef.current.map((v) => (v.id === versionId ? updated : v));
      versionsRef.current = nextVersions;
      setVersions(nextVersions);
      if (backendStatusRef.current.available) {
        const prefix = backendStatusRef.current.apiBasePath.replace(/\/$/, '');
        void fetch(`${prefix}/api/catalog/version`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: updated }),
        }).catch(() => {});
      }
      addAuditLog('app.updated', `Archived version v${target.versionName}`, {
        appId: target.appId,
        versionId,
      });
    },
    [addAuditLog]
  );

  const restoreVersion = useCallback(
    (versionId: string) => {
      const target = versionsRef.current.find((v) => v.id === versionId);
      if (!target) return;
      const updated = { ...target, status: 'published' as const };
      const nextVersions = versionsRef.current.map((v) => (v.id === versionId ? updated : v));
      versionsRef.current = nextVersions;
      setVersions(nextVersions);
      if (backendStatusRef.current.available) {
        const prefix = backendStatusRef.current.apiBasePath.replace(/\/$/, '');
        void fetch(`${prefix}/api/catalog/version`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: updated }),
        }).catch(() => {});
      }
      addAuditLog('app.restored', `Restored version v${target.versionName} to published`, {
        appId: target.appId,
        versionId,
      });
    },
    [addAuditLog]
  );

  const resetUploadProgress = useCallback(() => {
    setUploadProgress({ stage: 'idle', progress: 0, message: '' });
  }, []);

  const cancelApkUpload = useCallback(() => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setUploadProgress({
      stage: 'cancelled',
      progress: 0,
      message: 'Upload cancelled by administrator.',
    });
  }, []);

  const startApkUpload = useCallback(
    async (
      payload: UploadApkPayload
    ): Promise<{ ok: boolean; error?: string; appId?: string; versionId?: string }> => {
      uploadAbortRef.current?.abort();
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      inFlightMutationsRef.current += 1;

      try {
        setUploadProgress({
          stage: 'validating',
          progress: 5,
          message: 'Inspecting APK header, SHA-256 digest, and AndroidManifest.xml...',
          fileName: payload.file.name,
          totalBytes: payload.file.size,
        });

        const liveBackend = await ensureBackendProbed();

        const metadata = await inspectApkFile(
          payload.file,
          (pct) => {
            setUploadProgress((prev) => ({
              ...prev,
              stage: 'validating',
              progress: Math.max(5, Math.min(28, Math.round(pct * 0.28))),
              message: `Computing SHA-256 checksum (${pct}%)...`,
            }));
          },
          controller.signal
        );

        const resolvedMeta = {
          ...metadata,
          versionName: payload.versionName.trim() || metadata.versionName,
          versionCode: payload.versionCode || metadata.versionCode,
          packageName:
            payload.createNewApp?.packageName.trim() ||
            appsRef.current.find((a) => a.id === payload.targetAppId)?.packageName ||
            metadata.packageName,
          sha256: payload.sha256Override?.trim() || metadata.sha256,
          signingCertificateSha256:
            payload.signingCertOverride?.trim() || metadata.signingCertificateSha256,
        };

        let targetApp = payload.targetAppId
          ? appsRef.current.find((a) => a.id === payload.targetAppId)
          : undefined;
        const existingCodes = targetApp
          ? versionsRef.current.filter((v) => v.appId === targetApp!.id).map((v) => v.versionCode)
          : [];

        const validation = validateApkAgainstApp(
          resolvedMeta,
          targetApp?.packageName ?? resolvedMeta.packageName,
          existingCodes,
          systemConfig.maxUploadSizeBytes
        );

        if (!validation.valid) {
          const errMsg = validation.errors[0] ?? 'APK validation failed.';
          setUploadProgress({
            stage: 'failed',
            progress: 0,
            message: errMsg,
            error: validation.errors.join(' '),
            fileName: payload.file.name,
          });
          addAuditLog('version.uploaded', `Validation failed for ${payload.file.name}: ${errMsg}`, {
            result: 'failure',
          });
          return { ok: false, error: validation.errors.join(' ') };
        }

        const now = new Date().toISOString();
        if (!targetApp && payload.createNewApp) {
          const newId = sanitizeId(payload.createNewApp.name || payload.createNewApp.packageName);
          targetApp = {
            id: newId,
            name: payload.createNewApp.name.trim(),
            packageName: resolvedMeta.packageName,
            shortDescription: payload.createNewApp.shortDescription.trim(),
            description:
              payload.createNewApp.description.trim() ||
              payload.createNewApp.shortDescription.trim(),
            category: payload.createNewApp.category || 'Tools',
            tags: payload.createNewApp.tags,
            iconPath:
              payload.createNewApp.iconPath ||
              generateAppIconDataUri(payload.createNewApp.name, payload.createNewApp.category),
            screenshotPaths: [],
            latestPublishedVersionId: null,
            featured: Boolean(payload.createNewApp.featured),
            featuredOrder: 0,
            visibility: 'public',
            status: 'published',
            mandatoryUpdate: false,
            minimumSupportedVersionCode: null,
            createdAt: now,
            updatedAt: now,
            archivedAt: null,
          };
        }

        if (!targetApp) {
          return { ok: false, error: 'Please select an existing app or create a new app entry.' };
        }

        const versionId = sanitizeId(
          `${targetApp.id}-v${resolvedMeta.versionName}-${resolvedMeta.versionCode}`
        );

        setUploadProgress({
          stage: 'uploading',
          progress: 32,
          message: 'Uploading exact original APK binary...',
          appId: targetApp.id,
          versionId,
          fileName: payload.file.name,
          totalBytes: payload.file.size,
        });

        const storageResult = await saveApkBinary({
          appId: targetApp.id,
          versionId,
          file: payload.file,
          sha256: resolvedMeta.sha256,
          backendAvailable: liveBackend.available,
          apiBasePath: liveBackend.apiBasePath,
          signal: controller.signal,
          onProgress: (pct, transferred, message) => {
            setUploadProgress({
              stage: 'uploading',
              progress: Math.max(32, Math.min(88, 32 + Math.round(pct * 0.56))),
              message,
              appId: targetApp!.id,
              versionId,
              fileName: payload.file.name,
              bytesTransferred: transferred,
              totalBytes: payload.file.size,
            });
          },
        });

        setUploadProgress({
          stage: 'publishing',
          progress: 92,
          message: 'Publishing release metadata and verifying live catalog...',
          appId: targetApp.id,
          versionId,
          fileName: payload.file.name,
        });

        const publishedVersion: VersionRecord = {
          id: versionId,
          appId: targetApp.id,
          versionName: resolvedMeta.versionName,
          versionCode: resolvedMeta.versionCode,
          releaseNotes: payload.releaseNotes.trim() || `Release v${resolvedMeta.versionName}`,
          apkPath: storageResult.apkPath,
          apkSizeBytes: payload.file.size,
          sha256: resolvedMeta.sha256,
          signingCertificateSha256: resolvedMeta.signingCertificateSha256,
          status: 'published',
          isLatest: true,
          publishedAt: now,
          createdAt: now,
          createdBy: user?.email ?? 'portal-user',
          downloadUrl: storageResult.downloadUrl,
          originalFileName: payload.file.name,
        };

        const trimmedDetails = payload.detailsOverride?.trim();
        const publishedApp: AppRecord = {
          ...targetApp,
          iconPath: payload.iconPath || targetApp.iconPath,
          ...(trimmedDetails
            ? {
                shortDescription:
                  trimmedDetails.length > 120
                    ? `${trimmedDetails.slice(0, 117).trim()}...`
                    : trimmedDetails,
                description: trimmedDetails,
              }
            : {}),
          status: 'published',
          latestPublishedVersionId: versionId,
          updatedAt: now,
        };

        if (liveBackend.available) {
          const prefix = liveBackend.apiBasePath.replace(/\/$/, '');
          const pubRes = await fetch(`${prefix}/api/catalog/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ app: publishedApp, version: publishedVersion }),
            signal: controller.signal,
          });
          if (!pubRes.ok) {
            let errMsg = `Failed to publish APK on server (HTTP ${pubRes.status}).`;
            try {
              const errBody = (await pubRes.json()) as { error?: string };
              if (errBody?.error) errMsg = errBody.error;
            } catch {
              // Keep default error
            }
            throw new Error(errMsg);
          }
        }

        persistTombstones(
          removeDeletedTombstone(deletedTombstonesRef.current, targetApp.id, versionId)
        );

        const nextApps = [publishedApp, ...appsRef.current.filter((a) => a.id !== publishedApp.id)];
        const nextVersions = [
          publishedVersion,
          ...versionsRef.current
            .filter((v) => v.id !== versionId)
            .map((v) => (v.appId === publishedApp.id ? { ...v, isLatest: false } : v)),
        ];
        appsRef.current = nextApps;
        versionsRef.current = nextVersions;
        setApps(nextApps);
        setVersions(nextVersions);

        if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
          void runFirestoreWriteWithTimeout(
            setDoc(doc(firestoreDb, 'apps', publishedApp.id), publishedApp),
            3500,
            'publish_app'
          );
          void runFirestoreWriteWithTimeout(
            setDoc(
              doc(firestoreDb, 'apps', publishedApp.id, 'versions', versionId),
              publishedVersion
            ),
            3500,
            'publish_sub_version'
          );
          void runFirestoreWriteWithTimeout(
            setDoc(doc(firestoreDb, 'versions', versionId), publishedVersion),
            3500,
            'publish_version'
          );
        }

        addAuditLog(
          'version.published',
          `Published "${publishedApp.name}" v${publishedVersion.versionName} (${storageResult.tiersSaved.join(', ')})`,
          { appId: publishedApp.id, versionId }
        );
        broadcast('APP_PUBLISHED', { appId: publishedApp.id, versionId });

        if (systemConfig.deploymentConfig?.autoDeployOnMutation) {
          const ev = await triggerDeploymentPipeline({
            event: 'app.published',
            appId: publishedApp.id,
            appName: publishedApp.name,
            version: publishedVersion.versionName,
            actorEmail: user?.email ?? 'portal-user',
            apiBasePath: liveBackend.apiBasePath,
            backendAvailable: liveBackend.available,
          });
          setDeploymentEvents((prev) => [ev, ...prev].slice(0, 50));
        }

        setUploadProgress({
          stage: 'completed',
          progress: 100,
          message: `Published "${publishedApp.name}" v${publishedVersion.versionName} live.`,
          appId: publishedApp.id,
          versionId,
          fileName: payload.file.name,
        });

        return { ok: true, appId: publishedApp.id, versionId };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          setUploadProgress({
            stage: 'cancelled',
            progress: 0,
            message: 'Upload cancelled.',
          });
          return { ok: false, error: 'Upload cancelled.' };
        }
        const message = err instanceof Error ? err.message : 'Unexpected upload error.';
        setUploadProgress({
          stage: 'failed',
          progress: 0,
          message,
          error: message,
          fileName: payload.file.name,
        });
        return { ok: false, error: message };
      } finally {
        uploadAbortRef.current = null;
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      }
    },
    [
      addAuditLog,
      broadcast,
      ensureBackendProbed,
      hasVerifiedFirebaseAdmin,
      persistTombstones,
      systemConfig,
      user,
    ]
  );

  const updateSystemConfig = useCallback(
    (patch: Partial<SystemConfig>) => {
      const next: SystemConfig = {
        ...systemConfig,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setSystemConfig(next);
      if (backendStatus.available) {
        const prefix = backendStatus.apiBasePath.replace(/\/$/, '');
        void fetch(`${prefix}/api/catalog/config`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ systemConfig: next }),
        }).catch(() => {});
      }
      if (firestoreDb && hasVerifiedFirebaseAdmin && shouldAttemptFirestoreWrite()) {
        void runFirestoreWriteWithTimeout(
          setDoc(doc(firestoreDb, 'systemConfig', 'default'), next),
          3500,
          'config_update'
        );
      }
      if (patch.maintenanceMode !== undefined && patch.maintenanceMode !== systemConfig.maintenanceMode) {
        addAuditLog(
          'maintenance.toggled',
          `Maintenance mode ${patch.maintenanceMode ? 'enabled' : 'disabled'}`
        );
      } else {
        addAuditLog('config.updated', 'Updated platform configuration');
      }
    },
    [addAuditLog, backendStatus, systemConfig]
  );

  const purgeAllStorage = useCallback(async () => {
    await purgeAllLocalBinaries();
    if (backendStatus.available) {
      const prefix = backendStatus.apiBasePath.replace(/\/$/, '');
      await fetch(`${prefix}/api/apks/purge-all`, { method: 'POST' }).catch(() => {});
    }
    setApps([]);
    setVersions([]);
    setDownloadStats([]);
    persistTombstones({ appIds: {}, versionIds: {} });
    broadcast('STORAGE_PURGED');
    addAuditLog('config.updated', 'Purged all stored APK binaries and reset catalog cache');
  }, [addAuditLog, backendStatus, broadcast, persistTombstones]);

  const triggerManualPipeline = useCallback(async (): Promise<DeploymentEvent> => {
    const ev = await triggerDeploymentPipeline({
      event: 'pipeline.manual_trigger',
      actorEmail: user?.email ?? 'portal-user',
      apiBasePath: backendStatus.apiBasePath,
      backendAvailable: backendStatus.available,
    });
    setDeploymentEvents((prev) => [ev, ...prev].slice(0, 50));
    addAuditLog('pipeline.triggered', ev.details, {
      result: ev.status === 'failed' ? 'failure' : 'success',
    });
    return ev;
  }, [addAuditLog, backendStatus, user]);

  const trackDownloadAnalytics = useCallback(
    (appId: string, versionId: string) => {
      const requestId = generateRequestId();
      const { updatedStats, stat } = recordDownloadEvent(
        downloadStats,
        seenRequestIdsRef.current,
        appId,
        versionId,
        requestId
      );
      setDownloadStats(updatedStats);
      if (backendStatus.available) {
        const prefix = backendStatus.apiBasePath.replace(/\/$/, '');
        void fetch(`${prefix}/api/catalog/download-stat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId, versionId, date: stat.date }),
        }).catch(() => {});
      }
      if (firestoreDb && shouldAttemptFirestoreWrite()) {
        void runFirestoreWriteWithTimeout(
          setDoc(doc(firestoreDb, 'downloadStats', stat.id), stat),
          3000,
          'download_stat'
        );
      }
    },
    [backendStatus, downloadStats]
  );

  const downloadApk = useCallback(
    async (app: AppRecord, version: VersionRecord) => {
      setPendingDownloadError(null);
      const fileName = resolveApkDownloadFileName(app, version);
      const liveBackend = await ensureBackendProbed();

      const isExternalHttps =
        Boolean(version.downloadUrl) &&
        /^https:\/\//i.test(version.downloadUrl!) &&
        !version.downloadUrl!.includes('/api/apks/');

      if (isExternalHttps && version.downloadUrl) {
        trackDownloadAnalytics(app.id, version.id);
        triggerBrowserDownload(version.downloadUrl, fileName);
        return;
      }

      const readiness = await probeApkDownloadReadiness(
        version.id,
        liveBackend.available,
        liveBackend.apiBasePath
      );

      if (readiness.deleted) {
        await deleteApkBinary(app.id, version.id, version.originalFileName, liveBackend.apiBasePath, {
          skipExpressDelete: true,
        });
        void probeAndRefreshCatalog();
        setPendingDownloadError(
          `"${app.name}" v${version.versionName} has been permanently removed and is no longer available for download.`
        );
        return;
      }

      if (readiness.source === 'express') {
        const directHref = resolveImmediateDownloadHref(
          version,
          fileName,
          true,
          liveBackend.apiBasePath
        );
        if (directHref) {
          trackDownloadAnalytics(app.id, version.id);
          triggerBrowserDownload(directHref, fileName);
          return;
        }
      }

      const blob = await getApkBinary(version.id, {
        backendAvailable: false,
        apiBasePath: liveBackend.apiBasePath,
        downloadUrl: version.downloadUrl,
      });

      if (!blob) {
        setPendingDownloadError(
          `The APK binary for "${app.name}" v${version.versionName} is not currently available on the server or browser cache.`
        );
        return;
      }

      const verification = await verifyApkBinary(blob, version.sha256);
      if (!verification.valid) {
        setPendingDownloadError(verification.reason ?? 'APK integrity check failed.');
        return;
      }

      trackDownloadAnalytics(app.id, version.id);
      triggerBrowserDownload(blob, fileName);
    },
    [ensureBackendProbed, probeAndRefreshCatalog, trackDownloadAnalytics]
  );

  const publishedApps = useMemo(
    () =>
      apps
        .filter((a) => a.status === 'published' && a.visibility === 'public')
        .sort((a, b) => Number(b.featured) - Number(a.featured) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [apps]
  );

  const getAppById = useCallback(
    (appId: string | null) => (appId ? apps.find((a) => a.id === appId) ?? null : null),
    [apps]
  );

  const getVersionsForApp = useCallback(
    (appId: string) =>
      versions
        .filter((v) => v.appId === appId)
        .sort((a, b) => b.versionCode - a.versionCode),
    [versions]
  );

  const getLatestVersionForApp = useCallback(
    (app: AppRecord) => {
      const appVersions = versions.filter((v) => v.appId === app.id && v.status === 'published');
      return (
        appVersions.find((v) => v.id === app.latestPublishedVersionId) ??
        appVersions.find((v) => v.isLatest) ??
        appVersions.sort((a, b) => b.versionCode - a.versionCode)[0] ??
        null
      );
    },
    [versions]
  );

  const value: AppContextValue = {
    theme,
    toggleTheme,
    currentRoute,
    selectedAppId,
    selectedCategory,
    searchQuery,
    setSearchQuery,
    setSelectedCategory,
    navigateTo,
    apps,
    publishedApps,
    versions,
    downloadStats,
    auditLogs,
    deploymentEvents,
    systemConfig,
    user,
    isAdmin,
    authLoading,
    authError,
    signInWithPortalEmail,
    signOutAdmin,
    backendStatus,
    quotaStatus,
    reconnectFirestore,
    isInitialSyncLoading,
    uploadProgress,
    resetUploadProgress,
    cancelApkUpload,
    startApkUpload,
    pendingDownloadError,
    clearDownloadError: () => setPendingDownloadError(null),
    createApp,
    updateApp,
    archiveApp,
    restoreApp,
    deleteApp,
    deleteVersion,
    rollbackVersion,
    archiveVersion,
    restoreVersion,
    updateSystemConfig,
    purgeAllStorage,
    triggerManualPipeline,
    downloadApk,
    refreshCatalog: probeAndRefreshCatalog,
    getAppById,
    getVersionsForApp,
    getLatestVersionForApp,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
