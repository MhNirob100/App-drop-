import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Sha256Incremental,
  calculateSha256,
  isValidZipHeader,
  validateApkAgainstApp,
  validatePackageName,
  validateVersionCode,
} from './apkValidator.ts';
import {
  applyRollback,
  canRollbackToVersion,
  filterOutDeletedAppRecords,
  isAllowedVersionTransition,
  mergeServerCatalogApps,
} from './versionPolicy.ts';
import { computeDownloadAggregates, recordDownloadEvent } from './analyticsTracker.ts';
import {
  formatApkDownloadFileName,
  formatBytes,
  resolveImmediateDownloadHref,
  sanitizeOriginalApkFileName,
} from './downloadHelper.ts';
import { detectDeviceBrand, diagnoseInstallIssue } from './mobileInstallHelper.ts';
import type { AppRecord, VersionRecord } from '../types/index.ts';

test('Sha256Incremental matches known empty digest', () => {
  const hasher = new Sha256Incremental();
  assert.equal(
    hasher.digestHex(),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
});

test('calculateSha256 hashes ASCII payload accurately', async () => {
  const bytes = new TextEncoder().encode('abc');
  const digest = await calculateSha256(bytes);
  assert.equal(digest, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('validatePackageName and validateVersionCode enforce rules', () => {
  assert.equal(validatePackageName('com.example.app').valid, true);
  assert.equal(validatePackageName('invalid').valid, false);
  assert.equal(validateVersionCode(10, [1, 2]).valid, true);
  assert.equal(validateVersionCode(2, [1, 2]).valid, false);
  assert.equal(validateVersionCode(2, [1, 2], true).valid, true);
});

test('isValidZipHeader and validateApkAgainstApp validate package policy', () => {
  const pk = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  assert.equal(isValidZipHeader(pk), true);
  assert.equal(isValidZipHeader(new Uint8Array([0x00, 0x00, 0x00, 0x00])), false);

  const ok = validateApkAgainstApp(
    {
      packageName: 'com.appdrop.tools',
      versionName: '1.2.0',
      versionCode: 10200,
      appLabel: 'Tools',
      sha256: 'a'.repeat(64),
      signingCertificateSha256: 'SHA256:AA:BB',
      sizeBytes: 1024,
      isValidZip: true,
      manifestFound: true,
      originalFileName: 'tools.apk',
    },
    'com.appdrop.tools',
    [10100]
  );
  assert.equal(ok.valid, true);
});

test('versionPolicy handles transitions, rollback, and tombstones', () => {
  assert.equal(isAllowedVersionTransition('uploading', 'validating'), true);
  assert.equal(isAllowedVersionTransition('published', 'uploading'), false);

  const app: AppRecord = {
    id: 'app-1',
    name: 'App One',
    packageName: 'com.app.one',
    shortDescription: 'Desc',
    description: 'Full',
    category: 'Tools',
    tags: [],
    iconPath: '',
    screenshotPaths: [],
    latestPublishedVersionId: 'v2',
    featured: false,
    featuredOrder: 0,
    visibility: 'public',
    status: 'published',
    mandatoryUpdate: false,
    minimumSupportedVersionCode: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    archivedAt: null,
  };
  const v1: VersionRecord = {
    id: 'v1',
    appId: 'app-1',
    versionName: '1.0.0',
    versionCode: 1,
    releaseNotes: '',
    apkPath: '',
    apkSizeBytes: 1000,
    sha256: 'a'.repeat(64),
    signingCertificateSha256: 'SHA256:11',
    status: 'published',
    isLatest: false,
    publishedAt: '2026-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin@appdrop.local',
  };
  const v2: VersionRecord = { ...v1, id: 'v2', versionName: '2.0.0', versionCode: 2, isLatest: true };

  assert.equal(canRollbackToVersion(app, v1).allowed, true);
  assert.equal(canRollbackToVersion(app, v2).allowed, false);
  const rolled = applyRollback(app, 'v1', [v1, v2]);
  assert.equal(rolled.updatedApp.latestPublishedVersionId, 'v1');
  assert.equal(rolled.updatedVersions.find((v) => v.id === 'v1')?.isLatest, true);

  const tombstones = { appIds: { 'app-1': '2026-01-03T00:00:00Z' }, versionIds: {} };
  assert.equal(filterOutDeletedAppRecords([app], tombstones).length, 0);
  assert.equal(mergeServerCatalogApps([], [app], tombstones).length, 0);
});

test('analyticsTracker deduplicates requestId and aggregates totals', () => {
  const seen = new Set<string>();
  const r1 = recordDownloadEvent([], seen, 'app-1', 'v1', 'req-1', new Date('2026-03-01T12:00:00Z'));
  const r2 = recordDownloadEvent(r1.updatedStats, seen, 'app-1', 'v1', 'req-1', new Date('2026-03-01T12:01:00Z'));
  const r3 = recordDownloadEvent(r2.updatedStats, seen, 'app-1', 'v1', 'req-2', new Date('2026-03-01T12:02:00Z'));

  assert.equal(r2.deduplicated, true);
  const agg = computeDownloadAggregates(r3.updatedStats);
  assert.equal(agg.totalDownloads, 2);
  assert.equal(agg.byApp['app-1'], 2);
});

test('downloadHelper and mobileInstallHelper format and diagnose accurately', () => {
  assert.equal(sanitizeOriginalApkFileName('bad/name:*?.apk'), 'bad-name---.apk');
  assert.equal(formatApkDownloadFileName('My App', '2.1.0'), 'My-App-v2.1.0.apk');
  assert.equal(formatBytes(1024 * 1024), '1.0 MB');
  assert.equal(
    resolveImmediateDownloadHref({ id: 'v1' }, 'app.apk', true, ''),
    '/api/apks/v1/download?filename=app.apk'
  );
  assert.equal(detectDeviceBrand('Mozilla/5.0 (Linux; Android 14; SM-S928B)'), 'samsung');
  assert.ok(diagnoseInstallIssue('play protect').length >= 1);
});
