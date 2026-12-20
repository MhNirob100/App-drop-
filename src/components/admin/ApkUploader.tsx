import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileArchive,
  ImagePlus,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { inspectApkFile } from '../../lib/apkValidator';
import { formatBytes } from '../../lib/downloadHelper';
import { deriveAutoVersionCode, processAppIconFile } from '../../lib/iconHelper';
import type { ApkMetadata } from '../../types';
import { GlassButton, GlassSurface, GlassTag } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function ApkUploader() {
  const {
    apps,
    versions,
    uploadProgress,
    resetUploadProgress,
    cancelApkUpload,
    startApkUpload,
    navigateTo,
    systemConfig,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const iconInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspected, setInspected] = useState<ApkMetadata | null>(null);
  const [inspecting, setInspecting] = useState(false);

  const [mode, setMode] = useState<'new' | 'existing'>(apps.length > 0 ? 'existing' : 'new');
  const [targetAppId, setTargetAppId] = useState<string>(apps[0]?.id ?? '');

  // The 4 focused fields requested by the user: Icon, Name, Version, Details
  const [iconDataUrl, setIconDataUrl] = useState<string | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);
  const [appName, setAppName] = useState('');
  const [versionName, setVersionName] = useState('1.0.0');
  const [appDetails, setAppDetails] = useState('');

  useEffect(() => {
    if (apps.length === 0) {
      setMode('new');
      setTargetAppId('');
    } else if (!targetAppId || !apps.some((a) => a.id === targetAppId)) {
      setTargetAppId(apps[0].id);
    }
  }, [apps, targetAppId]);

  const selectedExistingApp = mode === 'existing' ? apps.find((a) => a.id === targetAppId) : undefined;
  const previewIcon = iconDataUrl ?? selectedExistingApp?.iconPath ?? null;

  const handleFilePicked = async (file: File | null) => {
    if (!file) return;
    resetUploadProgress();
    setSelectedFile(file);
    setInspecting(true);
    try {
      const meta = await inspectApkFile(file);
      setInspected(meta);
      setAppName((prev) => prev || meta.appLabel);
      setVersionName(meta.versionName);
    } finally {
      setInspecting(false);
    }
  };

  const handleIconPicked = async (file: File | null) => {
    if (!file) return;
    setIconError(null);
    try {
      const processed = await processAppIconFile(file);
      setIconDataUrl(processed);
    } catch (err) {
      setIconError(err instanceof Error ? err.message : 'Could not load icon image.');
    } finally {
      if (iconInputRef.current) iconInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    const cleanName = appName.trim() || inspected?.appLabel || 'Android App';
    const cleanVersion = versionName.trim() || inspected?.versionName || '1.0.0';
    const cleanDetails = appDetails.trim();
    const shortSummary =
      cleanDetails.length > 120
        ? `${cleanDetails.slice(0, 117).trim()}...`
        : cleanDetails || `${cleanName} Android APK release`;

    const existingCodes = selectedExistingApp
      ? versions.filter((v) => v.appId === selectedExistingApp.id).map((v) => v.versionCode)
      : [];
    const autoVersionCode = deriveAutoVersionCode(
      cleanVersion,
      inspected?.versionCode,
      existingCodes
    );

    const safeSlug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 24) || 'app';
    const autoPackageName = inspected?.packageName || `com.appdrop.${safeSlug}`;

    const result = await startApkUpload({
      file: selectedFile,
      targetAppId: mode === 'existing' ? targetAppId : undefined,
      iconPath: iconDataUrl ?? undefined,
      detailsOverride: mode === 'existing' && cleanDetails ? cleanDetails : undefined,
      createNewApp:
        mode === 'new'
          ? {
              name: cleanName,
              packageName: autoPackageName,
              shortDescription: shortSummary,
              description: cleanDetails || shortSummary,
              category: 'Tools',
              tags: ['Apps'],
              iconPath: iconDataUrl ?? undefined,
            }
          : undefined,
      versionName: cleanVersion,
      versionCode: autoVersionCode,
      releaseNotes: cleanDetails || `Release v${cleanVersion}`,
    });

    if (result.ok) {
      setSelectedFile(null);
      setInspected(null);
      setIconDataUrl(null);
      setIconError(null);
      setAppName('');
      setAppDetails('');
      setVersionName('1.0.0');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const isBusy =
    uploadProgress.stage === 'validating' ||
    uploadProgress.stage === 'uploading' ||
    uploadProgress.stage === 'publishing';

  return (
    <AdminLayout
      activeRoute="admin-upload"
      title="Upload APK"
      subtitle={`Upload your .apk file, add an icon, name, version, and details (max ${Math.round(systemConfig.maxUploadSizeBytes / (1024 * 1024))} MB).`}
    >
      {/* APK Dropzone */}
      <GlassSurface
        radius="card"
        className="p-8 text-center border-dashed border-2 border-[var(--lg-accent-start)]/35"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFilePicked(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".apk,application/vnd.android.package-archive"
          className="hidden"
          onChange={(e) => void handleFilePicked(e.target.files?.[0] ?? null)}
        />
        <div className="w-14 h-14 rounded-[18px] glass-accent-bg mx-auto flex items-center justify-center">
          <FileArchive className="w-7 h-7" strokeWidth={1.9} />
        </div>
        <h2 className="mt-4 text-[18px] font-bold text-[var(--lg-ink)]">
          {selectedFile ? selectedFile.name : 'Select or drop an Android .apk file'}
        </h2>
        <p className="mt-1 text-[14px] text-[var(--lg-ink-muted)] tabular-nums">
          {inspecting
            ? 'Checking APK file and SHA-256…'
            : selectedFile
              ? `${formatBytes(selectedFile.size)} selected`
              : 'The exact original APK file will be stored and served for download.'}
        </p>
        <div className="mt-5">
          <GlassButton variant="secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-4 h-4" />
            {selectedFile ? 'Choose Different APK' : 'Select APK File'}
          </GlassButton>
        </div>
      </GlassSurface>

      {/* Focused Upload Form: Icon, App Name, Version, App Details */}
      <GlassSurface radius="card" className="p-6">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {apps.length > 0 && (
            <div className="flex items-center gap-2">
              <GlassButton
                size="sm"
                variant={mode === 'new' ? 'primary' : 'secondary'}
                onClick={() => setMode('new')}
              >
                New App
              </GlassButton>
              <GlassButton
                size="sm"
                variant={mode === 'existing' ? 'primary' : 'secondary'}
                onClick={() => setMode('existing')}
              >
                Update Existing App
              </GlassButton>
            </div>
          )}

          {/* 1. App Icon Upload */}
          <div>
            <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-2">
              App icon
            </label>
            <input
              ref={iconInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void handleIconPicked(e.target.files?.[0] ?? null)}
            />
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => iconInputRef.current?.click()}
                className="w-20 h-20 rounded-[20px] border-2 border-dashed border-[var(--lg-accent-start)]/40 bg-[var(--lg-surface-subtle)] flex items-center justify-center overflow-hidden cursor-pointer hover:border-[var(--lg-accent-start)] transition-colors shrink-0"
                aria-label="Upload app icon"
              >
                {previewIcon ? (
                  <img
                    src={previewIcon}
                    alt="App icon preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImagePlus className="w-7 h-7 text-[var(--lg-ink-muted)]" strokeWidth={1.8} />
                )}
              </button>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <GlassButton
                    size="sm"
                    variant="secondary"
                    onClick={() => iconInputRef.current?.click()}
                  >
                    <ImagePlus className="w-4 h-4" />
                    {iconDataUrl ? 'Change Icon' : 'Upload Icon'}
                  </GlassButton>
                  {iconDataUrl && (
                    <GlassButton
                      size="sm"
                      variant="ghost"
                      onClick={() => setIconDataUrl(null)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </GlassButton>
                  )}
                </div>
                <p className="text-[12px] text-[var(--lg-ink-muted)]">
                  PNG, JPG, or WebP · automatically resized to a crisp square icon.
                </p>
                {iconError && (
                  <p className="text-[12px] text-[var(--lg-error)] font-medium">{iconError}</p>
                )}
              </div>
            </div>
          </div>

          {/* 2. App Name (or existing app selector) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {mode === 'existing' && apps.length > 0 ? (
              <div>
                <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">
                  Select app
                </label>
                <select
                  value={targetAppId}
                  onChange={(e) => setTargetAppId(e.target.value)}
                  className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
                >
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">
                  App name
                </label>
                <input
                  required
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder="Enter app name"
                  className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
                />
              </div>
            )}

            {/* 3. App Version */}
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">
                App version
              </label>
              <input
                required
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="e.g., 1.0.0"
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px] tabular-nums"
              />
            </div>
          </div>

          {/* 4. App Details */}
          <div>
            <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">
              App details
            </label>
            <textarea
              required={mode === 'new'}
              rows={4}
              value={appDetails}
              onChange={(e) => setAppDetails(e.target.value)}
              placeholder="Write about your app, features, or what's new in this version"
              className="glass-input w-full p-4 rounded-[16px] text-[14px]"
            />
          </div>

          {inspected && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <GlassTag tone={inspected.isValidZip ? 'success' : 'error'}>
                <ShieldCheck className="w-3.5 h-3.5 mr-1 inline" />
                {inspected.isValidZip ? 'Valid APK Header' : 'Invalid APK Header'}
              </GlassTag>
              <span className="text-[12px] font-mono text-[var(--lg-ink-muted)] truncate">
                SHA-256: {inspected.sha256.slice(0, 16)}…
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            {isBusy && (
              <GlassButton variant="danger" size="md" onClick={cancelApkUpload}>
                Cancel Upload
              </GlassButton>
            )}
            <GlassButton
              type="submit"
              size="lg"
              variant="primary"
              disabled={isBusy || inspecting || !selectedFile}
            >
              <Upload className="w-4 h-4" />
              {isBusy ? 'Publishing…' : 'Publish APK'}
            </GlassButton>
          </div>
        </form>
      </GlassSurface>

      {/* Upload Progress Banner */}
      {uploadProgress.stage !== 'idle' && (
        <GlassSurface radius="card" className="p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 font-bold text-[var(--lg-ink)]">
              {uploadProgress.stage === 'completed' ? (
                <CheckCircle2 className="w-5 h-5 text-[var(--lg-success)]" />
              ) : uploadProgress.stage === 'failed' || uploadProgress.stage === 'cancelled' ? (
                <XCircle className="w-5 h-5 text-[var(--lg-error)]" />
              ) : null}
              <span>{uploadProgress.message}</span>
            </div>
            <span className="text-[13px] font-bold tabular-nums text-[var(--lg-ink-muted)]">
              {uploadProgress.progress}%
            </span>
          </div>

          {(uploadProgress.stage === 'validating' ||
            uploadProgress.stage === 'uploading' ||
            uploadProgress.stage === 'publishing') && (
            <div className="mt-3 h-2.5 w-full rounded-full bg-[var(--lg-surface-subtle)] overflow-hidden">
              <div
                className="h-full glass-accent-bg transition-all duration-200"
                style={{ width: `${uploadProgress.progress}%` }}
              />
            </div>
          )}

          {uploadProgress.stage === 'completed' && uploadProgress.appId && (
            <div className="mt-4 flex gap-3">
              <GlassButton
                size="sm"
                variant="primary"
                onClick={() => navigateTo('app-details', uploadProgress.appId!)}
              >
                View Live Release
              </GlassButton>
              <GlassButton size="sm" variant="secondary" onClick={resetUploadProgress}>
                Dismiss
              </GlassButton>
            </div>
          )}

          {(uploadProgress.stage === 'failed' || uploadProgress.stage === 'cancelled') && (
            <div className="mt-4 flex gap-3">
              <GlassButton size="sm" variant="secondary" onClick={resetUploadProgress}>
                Dismiss
              </GlassButton>
            </div>
          )}
        </GlassSurface>
      )}
    </AdminLayout>
  );
}
