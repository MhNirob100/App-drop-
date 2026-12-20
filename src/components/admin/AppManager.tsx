import React, { useRef, useState } from 'react';
import { Archive, ExternalLink, ImagePlus, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { APP_CATEGORIES, generateAppIconDataUri } from '../../lib/seedData';
import { calculateDeletionImpact } from '../../lib/versionPolicy';
import { formatBytes } from '../../lib/downloadHelper';
import { processAppIconFile } from '../../lib/iconHelper';
import type { AppRecord } from '../../types';
import { GlassButton, GlassSurface, GlassTag } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function AppManager() {
  const {
    apps,
    versions,
    createApp,
    updateApp,
    archiveApp,
    restoreApp,
    deleteApp,
    navigateTo,
  } = useApp();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [category, setCategory] = useState<string>('Tools');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');

  const editIconInputRef = useRef<HTMLInputElement | null>(null);
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [editIconPath, setEditIconPath] = useState<string>('');
  const [editName, setEditName] = useState('');
  const [editPackageName, setEditPackageName] = useState('');
  const [editCategory, setEditCategory] = useState<string>('Tools');
  const [editShortDescription, setEditShortDescription] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editFeatured, setEditFeatured] = useState(false);
  const [editVisibility, setEditVisibility] = useState<'public' | 'unlisted'>('public');
  const [editMandatory, setEditMandatory] = useState(false);
  const [editMinVersionCode, setEditMinVersionCode] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !packageName.trim()) return;
    createApp({
      name: name.trim(),
      packageName: packageName.trim(),
      category,
      shortDescription: shortDescription.trim() || `${name.trim()} Android package`,
      description: description.trim() || shortDescription.trim() || `${name.trim()} Android package`,
      tags: [category],
      iconPath: generateAppIconDataUri(name.trim(), category),
      screenshotPaths: [],
      featured: false,
      featuredOrder: 0,
      visibility: 'public',
      status: 'draft',
      mandatoryUpdate: false,
      minimumSupportedVersionCode: null,
    });
    setName('');
    setPackageName('');
    setShortDescription('');
    setDescription('');
    setShowCreate(false);
    setFeedback({ tone: 'success', message: 'App entry created.' });
  };

  const openEdit = (app: AppRecord) => {
    setShowCreate(false);
    setConfirmDeleteId(null);
    setEditingAppId(app.id);
    setEditIconPath(app.iconPath || '');
    setEditName(app.name);
    setEditPackageName(app.packageName);
    setEditCategory(app.category || 'Tools');
    setEditShortDescription(app.shortDescription || '');
    setEditDescription(app.description || '');
    setEditFeatured(Boolean(app.featured));
    setEditVisibility(app.visibility === 'unlisted' ? 'unlisted' : 'public');
    setEditMandatory(Boolean(app.mandatoryUpdate));
    setEditMinVersionCode(
      app.minimumSupportedVersionCode != null ? String(app.minimumSupportedVersionCode) : ''
    );
  };

  const handleEditIconPicked = async (file: File | null) => {
    if (!file) return;
    try {
      const processed = await processAppIconFile(file);
      setEditIconPath(processed);
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not load icon image.',
      });
    } finally {
      if (editIconInputRef.current) editIconInputRef.current.value = '';
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAppId || !editName.trim() || !editPackageName.trim()) return;
    const parsedMin = editMinVersionCode.trim() ? parseInt(editMinVersionCode, 10) : null;
    updateApp(editingAppId, {
      name: editName.trim(),
      packageName: editPackageName.trim(),
      iconPath: editIconPath || generateAppIconDataUri(editName.trim(), editCategory),
      category: editCategory,
      tags: [editCategory],
      shortDescription: editShortDescription.trim() || `${editName.trim()} Android package`,
      description:
        editDescription.trim() || editShortDescription.trim() || `${editName.trim()} Android package`,
      featured: editFeatured,
      visibility: editVisibility,
      mandatoryUpdate: editMandatory,
      minimumSupportedVersionCode:
        editMandatory && parsedMin !== null && Number.isFinite(parsedMin) && parsedMin > 0
          ? parsedMin
          : null,
    });
    setFeedback({ tone: 'success', message: `Saved changes for "${editName.trim()}".` });
    setEditingAppId(null);
  };

  const handleConfirmDelete = async (app: AppRecord) => {
    setDeletingId(app.id);
    setFeedback(null);
    const res = await deleteApp(app.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.ok) {
      if (editingAppId === app.id) setEditingAppId(null);
      setFeedback({
        tone: 'success',
        message: `"${app.name}" and all of its APK versions were permanently deleted.`,
      });
    } else {
      setFeedback({
        tone: 'error',
        message: res.error ?? `Failed to delete "${app.name}".`,
      });
    }
  };

  return (
    <AdminLayout
      activeRoute="admin-apps"
      title="Apps"
      subtitle="Create app listings, edit details, manage archive status, or permanently remove packages."
      actions={
        <GlassButton
          size="sm"
          variant="primary"
          onClick={() => {
            setEditingAppId(null);
            setShowCreate((prev) => !prev);
          }}
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
          New App
        </GlassButton>
      }
    >
      {feedback && (
        <GlassSurface
          radius="input"
          className={`px-5 py-3 flex items-center justify-between text-[14px] ${
            feedback.tone === 'error' ? 'text-[var(--lg-error)]' : 'text-[var(--lg-ink)]'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold text-[var(--lg-accent-start)] cursor-pointer shrink-0 ml-4"
          >
            Dismiss
          </button>
        </GlassSurface>
      )}

      {showCreate && (
        <GlassSurface radius="card" className="p-6">
          <h2 className="text-[18px] font-bold text-[var(--lg-ink)]">Create catalog entry</h2>
          <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">App name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Field Scanner"
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Package name</label>
              <input
                required
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="com.example.scanner"
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px] font-mono"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              >
                {APP_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Short description</label>
              <input
                required
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder="Concise summary for catalog cards"
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Full description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Release highlights, permissions summary, or usage instructions"
                className="glass-input w-full p-4 rounded-[16px] text-[14px]"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <GlassButton variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
                Cancel
              </GlassButton>
              <GlassButton type="submit" variant="primary" size="sm">
                Save App
              </GlassButton>
            </div>
          </form>
        </GlassSurface>
      )}

      {editingAppId && (
        <GlassSurface radius="card" className="p-6">
          <h2 className="text-[18px] font-bold text-[var(--lg-ink)]">Edit app listing</h2>
          <form onSubmit={handleSaveEdit} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
              <input
                ref={editIconInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleEditIconPicked(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                onClick={() => editIconInputRef.current?.click()}
                className="w-16 h-16 rounded-[18px] border border-[var(--lg-hairline)] bg-[var(--lg-surface-subtle)] flex items-center justify-center overflow-hidden cursor-pointer shrink-0"
                aria-label="Change app icon"
              >
                {editIconPath ? (
                  <img src={editIconPath} alt="App icon" className="w-full h-full object-cover" />
                ) : (
                  <ImagePlus className="w-6 h-6 text-[var(--lg-ink-muted)]" />
                )}
              </button>
              <GlassButton
                size="sm"
                variant="secondary"
                onClick={() => editIconInputRef.current?.click()}
              >
                <ImagePlus className="w-4 h-4" />
                Change Icon
              </GlassButton>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">App name</label>
              <input
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Package name</label>
              <input
                required
                value={editPackageName}
                onChange={(e) => setEditPackageName(e.target.value)}
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px] font-mono"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Category</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              >
                {APP_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Visibility</label>
              <select
                value={editVisibility}
                onChange={(e) => setEditVisibility(e.target.value as 'public' | 'unlisted')}
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              >
                <option value="public">Public (visible in storefront)</option>
                <option value="unlisted">Unlisted (direct link only)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Short description</label>
              <input
                required
                value={editShortDescription}
                onChange={(e) => setEditShortDescription(e.target.value)}
                className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">Full description</label>
              <textarea
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="glass-input w-full p-4 rounded-[16px] text-[14px]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-6 sm:col-span-2 pt-1">
              <label className="inline-flex items-center gap-2 text-[14px] text-[var(--lg-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editFeatured}
                  onChange={(e) => setEditFeatured(e.target.checked)}
                  className="w-4 h-4 accent-[var(--lg-accent-start)]"
                />
                Featured on storefront
              </label>
              <label className="inline-flex items-center gap-2 text-[14px] text-[var(--lg-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editMandatory}
                  onChange={(e) => setEditMandatory(e.target.checked)}
                  className="w-4 h-4 accent-[var(--lg-accent-start)]"
                />
                Mandatory update
              </label>
              {editMandatory && (
                <input
                  type="number"
                  min={1}
                  value={editMinVersionCode}
                  onChange={(e) => setEditMinVersionCode(e.target.value)}
                  placeholder="Min version code"
                  className="glass-input h-10 px-3 rounded-[12px] text-[13px] w-44 tabular-nums"
                />
              )}
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <GlassButton variant="secondary" size="sm" onClick={() => setEditingAppId(null)}>
                Cancel
              </GlassButton>
              <GlassButton type="submit" variant="primary" size="sm">
                Save Changes
              </GlassButton>
            </div>
          </form>
        </GlassSurface>
      )}

      <GlassSurface radius="card" className="p-6">
        {apps.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-[15px] text-[var(--lg-ink-muted)]">
              No apps registered yet. Create an entry above or upload an APK directly.
            </p>
            <div className="mt-4">
              <GlassButton variant="primary" onClick={() => navigateTo('admin-upload')}>
                <Upload className="w-4 h-4" />
                Upload APK
              </GlassButton>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[var(--lg-hairline)]">
            {apps.map((app) => {
              const impact = calculateDeletionImpact(app, versions);
              const confirming = confirmDeleteId === app.id;
              const isDeleting = deletingId === app.id;
              return (
                <div key={app.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={app.iconPath}
                      alt={`${app.name} icon`}
                      className="w-12 h-12 rounded-[14px] shrink-0 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[var(--lg-ink)] truncate">{app.name}</span>
                        <GlassTag
                          tone={
                            app.status === 'published'
                              ? 'success'
                              : app.status === 'archived'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {app.status}
                        </GlassTag>
                        {app.featured && <GlassTag tone="info">Featured</GlassTag>}
                        {app.visibility === 'unlisted' && <GlassTag tone="neutral">Unlisted</GlassTag>}
                      </div>
                      <p className="text-[12px] text-[var(--lg-ink-muted)] font-mono truncate mt-0.5">
                        {app.packageName} · {impact.versionCount} version(s) · {formatBytes(impact.totalStorageBytes)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <GlassButton size="sm" variant="secondary" onClick={() => navigateTo('app-details', app.id)}>
                      <ExternalLink className="w-3.5 h-3.5" />
                      View
                    </GlassButton>
                    <GlassButton size="sm" variant="secondary" onClick={() => openEdit(app)} disabled={isDeleting}>
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </GlassButton>
                    {app.status === 'archived' ? (
                      <GlassButton size="sm" variant="secondary" onClick={() => restoreApp(app.id)} disabled={isDeleting}>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </GlassButton>
                    ) : (
                      <GlassButton size="sm" variant="secondary" onClick={() => archiveApp(app.id)} disabled={isDeleting}>
                        <Archive className="w-3.5 h-3.5" />
                        Archive
                      </GlassButton>
                    )}

                    {confirming ? (
                      <div className="flex items-center gap-2">
                        <GlassButton
                          size="sm"
                          variant="danger"
                          disabled={isDeleting}
                          onClick={() => void handleConfirmDelete(app)}
                        >
                          {isDeleting ? 'Deleting…' : 'Confirm Delete'}
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          variant="ghost"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </GlassButton>
                      </div>
                    ) : (
                      <GlassButton
                        size="sm"
                        variant="danger"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(app.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </GlassButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassSurface>
    </AdminLayout>
  );
}
