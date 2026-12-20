export type AppStatus = 'published' | 'draft' | 'archived';
export type AppVisibility = 'public' | 'unlisted';

export type VersionStatus =
  | 'uploading'
  | 'validating'
  | 'validated'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'archived';

export type UploadSessionStatus =
  | 'created'
  | 'uploading'
  | 'uploaded'
  | 'validating'
  | 'validated'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'cancelled';

export type AuditAction =
  | 'app.created'
  | 'app.updated'
  | 'app.archived'
  | 'app.restored'
  | 'app.deleted'
  | 'version.uploaded'
  | 'version.validated'
  | 'version.published'
  | 'version.rollback'
  | 'maintenance.toggled'
  | 'config.updated'
  | 'pipeline.triggered';

export type DeploymentEventType =
  | 'app.published'
  | 'app.updated'
  | 'app.deleted'
  | 'pipeline.manual_trigger';

export type RouteName =
  | 'home'
  | 'categories'
  | 'app-details'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'contact'
  | 'install-guide'
  | 'admin-login'
  | 'admin-dashboard'
  | 'admin-apps'
  | 'admin-upload'
  | 'admin-versions'
  | 'admin-analytics'
  | 'admin-storage'
  | 'admin-activity'
  | 'admin-settings';

export interface AppRecord {
  id: string;
  name: string;
  packageName: string;
  shortDescription: string;
  description: string;
  category: string;
  tags: string[];
  iconPath: string;
  screenshotPaths: string[];
  latestPublishedVersionId: string | null;
  featured: boolean;
  featuredOrder: number;
  visibility: AppVisibility;
  status: AppStatus;
  mandatoryUpdate: boolean;
  minimumSupportedVersionCode: number | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface VersionRecord {
  id: string;
  appId: string;
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  apkPath: string;
  apkSizeBytes: number;
  sha256: string;
  signingCertificateSha256: string;
  status: VersionStatus;
  isLatest: boolean;
  publishedAt: string | null;
  createdAt: string;
  createdBy: string;
  downloadUrl?: string;
  originalFileName?: string;
}

export interface ApkBinaryManifest {
  versionId: string;
  appId: string;
  fileName: string;
  totalBytes: number;
  sha256: string;
  chunkCount: number;
  chunkSize: number;
  uploadedAt: string;
}

export interface ApkBinaryChunk {
  index: number;
  offset: number;
  byteLength: number;
  data: string;
}

export interface UploadSession {
  id: string;
  appId: string;
  versionId: string;
  originalFileName: string;
  expectedSizeBytes: number;
  uploadPath: string;
  status: UploadSessionStatus;
  uploadedAt: string | null;
  validationStartedAt: string | null;
  validatedAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface DownloadEvent {
  id: string;
  appId: string;
  versionId: string;
  eventType: 'download_url_issued';
  createdAt: string;
  requestId: string;
}

export interface DownloadStat {
  id: string;
  date: string;
  appId: string;
  versionId: string;
  requestCount: number;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: AuditAction;
  appId: string | null;
  versionId: string | null;
  createdAt: string;
  requestId: string;
  result: 'success' | 'failure';
  details: string;
}

export interface DeploymentEvent {
  id: string;
  event: DeploymentEventType;
  appId: string | null;
  appName: string | null;
  version: string | null;
  triggeredAt: string;
  actorEmail: string;
  status: 'triggered' | 'queued' | 'completed' | 'failed';
  target: string;
  details: string;
}

export interface DeploymentConfig {
  autoDeployOnMutation: boolean;
  githubRepo?: string;
  deployHookUrl?: string;
  lastTriggeredAt?: string;
  lastEvent?: string;
  lastStatus?: 'triggered' | 'queued' | 'completed' | 'failed';
  lastDetails?: string;
}

export interface SystemConfig {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maxUploadSizeBytes: number;
  updatedAt: string;
  deploymentConfig?: DeploymentConfig;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  isPreviewSession?: boolean;
}

export interface QuotaStatus {
  exceeded: boolean;
  dayKey: string | null;
  metric: string | null;
  message: string | null;
  lastOccurredAt: string | null;
}

export interface BackendStatus {
  checked: boolean;
  available: boolean;
  apiBasePath: string;
}

export type UploadStage = 'idle' | 'validating' | 'uploading' | 'publishing' | 'completed' | 'failed' | 'cancelled';

export interface UploadProgressInfo {
  stage: UploadStage;
  progress: number;
  message: string;
  appId?: string;
  versionId?: string;
  fileName?: string;
  bytesTransferred?: number;
  totalBytes?: number;
  error?: string | null;
}

export interface ApkMetadata {
  packageName: string;
  versionName: string;
  versionCode: number;
  appLabel: string;
  sha256: string;
  signingCertificateSha256: string;
  sizeBytes: number;
  isValidZip: boolean;
  manifestFound: boolean;
  originalFileName: string;
}

export interface ApkValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  metadata: ApkMetadata;
}

export interface DeletedTombstones {
  appIds: Record<string, string>;
  versionIds: Record<string, string>;
}
