import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Package,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { APP_CATEGORIES } from '../../lib/seedData';
import { computeDownloadAggregates } from '../../lib/analyticsTracker';
import { formatBytes } from '../../lib/downloadHelper';
import { GlassButton, GlassChip, GlassSurface } from '../common/GlassComponents';
import { AppCard } from './AppCard';

export function HomeView() {
  const {
    publishedApps,
    versions,
    downloadStats,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    getLatestVersionForApp,
    navigateTo,
    isAdmin,
    pendingDownloadError,
    clearDownloadError,
  } = useApp();

  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'downloads'>('recent');
  const [filterOpen, setFilterOpen] = useState(false);

  const aggregates = useMemo(() => computeDownloadAggregates(downloadStats), [downloadStats]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = publishedApps.filter((app) => {
      const catMatch = selectedCategory === 'All' || app.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q) ||
        app.shortDescription.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        app.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'downloads') {
      return [...list].sort(
        (a, b) => (aggregates.byApp[b.id] ?? 0) - (aggregates.byApp[a.id] ?? 0)
      );
    }
    return list;
  }, [aggregates.byApp, publishedApps, searchQuery, selectedCategory, sortBy]);

  const totalPublishedBytes = useMemo(
    () =>
      versions
        .filter((v) => v.status === 'published')
        .reduce((sum, v) => sum + (v.apkSizeBytes || 0), 0),
    [versions]
  );

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-8">
      {/* Hero / Greeting Section */}
      <section className="text-center max-w-2xl mx-auto">
        <h1 className="text-[32px] sm:text-[42px] leading-[1.12] font-extrabold tracking-[-0.03em] text-[var(--lg-ink)] [text-wrap:balance]">
          Direct Android APK releases, verified before download
        </h1>
        <p className="mt-4 text-[16px] leading-[25px] text-[var(--lg-ink-muted)] max-w-xl mx-auto">
          Browse signed Android packages with transparent SHA-256 checksums, binary manifest inspection, and instant rollback history.
        </p>
      </section>

      {/* Search Capsule */}
      <section className="mt-8 max-w-2xl mx-auto">
        <div className="relative flex items-center">
          <Search
            className="w-5 h-5 text-[var(--lg-ink-muted)] absolute left-5 pointer-events-none"
            strokeWidth={1.9}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search apps, package names, or categories…"
            aria-label="Search Android apps"
            className="glass-surface w-full h-14 pl-13 pr-24 rounded-full text-[15px] text-[var(--lg-ink)] placeholder:text-[var(--lg-ink-muted)]/75 focus:outline-none"
          />
          <div className="absolute right-2 flex items-center gap-1">
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            )}
            <button
              type="button"
              aria-label="Sort and filter options"
              onClick={() => setFilterOpen((prev) => !prev)}
              className={`w-[42px] h-[42px] rounded-full inline-flex items-center justify-center cursor-pointer glass-pressable ${
                filterOpen ? 'glass-accent-bg' : 'bg-[var(--lg-surface-subtle)] text-[var(--lg-ink)]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" strokeWidth={1.9} />
            </button>
          </div>
        </div>

        {filterOpen && (
          <GlassSurface radius="input" className="mt-3 p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] font-semibold text-[var(--lg-ink-muted)]">Sort releases by</span>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'recent', label: 'Recently updated' },
                  { id: 'name', label: 'Name (A–Z)' },
                  { id: 'downloads', label: 'Most downloaded' },
                ] as const
              ).map((opt) => (
                <GlassChip
                  key={opt.id}
                  active={sortBy === opt.id}
                  onClick={() => setSortBy(opt.id)}
                  className="min-h-[36px] px-4 text-[12px]"
                >
                  {opt.label}
                </GlassChip>
              ))}
            </div>
          </GlassSurface>
        )}
      </section>

      {/* Category Chip Rail */}
      <section className="mt-6 flex items-center justify-start sm:justify-center gap-2.5 overflow-x-auto no-scrollbar py-1">
        {APP_CATEGORIES.map((category) => (
          <GlassChip
            key={category}
            active={selectedCategory === category}
            onClick={() => setSelectedCategory(category)}
          >
            {category}
          </GlassChip>
        ))}
      </section>

      {/* Download Error Banner */}
      {pendingDownloadError && (
        <GlassSurface
          radius="input"
          className="mt-6 px-5 py-4 flex items-start justify-between gap-4 border-[var(--lg-error)]/30"
        >
          <p className="text-[14px] text-[var(--lg-error)] font-medium">{pendingDownloadError}</p>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={clearDownloadError}
            className="text-[var(--lg-error)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </GlassSurface>
      )}

      {/* Catalog Grid or Clean Empty State */}
      <section className="mt-10" aria-label="Application catalog">
        {filteredApps.length > 0 ? (
          <>
            <div className="flex items-center justify-between mb-5 px-1">
              <h2 className="text-[20px] font-bold text-[var(--lg-ink)]">
                {selectedCategory === 'All' ? 'Available Releases' : selectedCategory}
              </h2>
              <span className="text-[13px] font-medium text-[var(--lg-ink-muted)] tabular-nums">
                {filteredApps.length} {filteredApps.length === 1 ? 'app' : 'apps'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredApps.map((app) => (
                <AppCard
                  key={app.id}
                  app={app}
                  latestVersion={getLatestVersionForApp(app)}
                  downloadCount={aggregates.byApp[app.id] ?? 0}
                />
              ))}
            </div>
          </>
        ) : publishedApps.length === 0 ? (
          <GlassSurface radius="card" className="p-8 sm:p-12 text-center">
            <div className="w-16 h-16 rounded-[20px] glass-accent-bg mx-auto flex items-center justify-center">
              <Package className="w-8 h-8" strokeWidth={1.8} />
            </div>
            <h2 className="mt-5 text-[24px] leading-[30px] font-extrabold text-[var(--lg-ink)]">
              No APK releases published yet
            </h2>
            <p className="mt-2.5 text-[15px] leading-[23px] text-[var(--lg-ink-muted)] max-w-md mx-auto">
              The distribution hub is active. Check back soon for new verified Android app releases and updates.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              {isAdmin && (
                <GlassButton
                  size="lg"
                  variant="primary"
                  onClick={() => navigateTo('admin-upload')}
                >
                  <Upload className="w-4 h-4" strokeWidth={2} />
                  Upload First APK
                </GlassButton>
              )}
              <GlassButton
                size="lg"
                variant={isAdmin ? 'secondary' : 'primary'}
                onClick={() => navigateTo('install-guide')}
              >
                <Smartphone className="w-4 h-4" strokeWidth={1.9} />
                Install Guide
              </GlassButton>
            </div>
          </GlassSurface>
        ) : (
          <GlassSurface radius="card" className="p-10 text-center">
            <h2 className="text-[20px] font-bold text-[var(--lg-ink)]">
              No matching apps found
            </h2>
            <p className="mt-2 text-[14px] text-[var(--lg-ink-muted)]">
              Try clearing your search query or switching to the All category.
            </p>
            <div className="mt-5">
              <GlassButton
                variant="secondary"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
              >
                Reset Filters
              </GlassButton>
            </div>
          </GlassSurface>
        )}
      </section>

      {/* Catalog Highlights & Distribution Architecture Summary */}
      <section className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassSurface radius="card" className="p-6">
          <div className="w-10 h-10 rounded-[14px] bg-[var(--lg-success-bg)] text-[var(--lg-success)] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.9} />
          </div>
          <h3 className="mt-4 text-[16px] font-bold text-[var(--lg-ink)]">Manifest & SHA-256</h3>
          <p className="mt-1.5 text-[14px] leading-[21px] text-[var(--lg-ink-muted)]">
            Every APK is streamed through an incremental SHA-256 verifier and binary AndroidManifest.xml parser before publishing.
          </p>
        </GlassSurface>

        <GlassSurface radius="card" className="p-6">
          <div className="w-10 h-10 rounded-[14px] bg-[var(--lg-info-bg)] text-[var(--lg-info)] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" strokeWidth={1.9} />
          </div>
          <h3 className="mt-4 text-[16px] font-bold text-[var(--lg-ink)]">Version Rollback</h3>
          <p className="mt-1.5 text-[14px] leading-[21px] text-[var(--lg-ink-muted)]">
            Keep historical releases intact and promote any previously published build back to latest in a single click.
          </p>
        </GlassSurface>

        <GlassSurface radius="card" className="p-6">
          <div className="w-10 h-10 rounded-[14px] bg-[var(--lg-neutral-bg)] text-[var(--lg-ink)] flex items-center justify-center">
            <Download className="w-5 h-5" strokeWidth={1.9} />
          </div>
          <h3 className="mt-4 text-[16px] font-bold text-[var(--lg-ink)]">
            {publishedApps.length > 0 ? 'Catalog Totals' : 'OEM Install Ready'}
          </h3>
          <p className="mt-1.5 text-[14px] leading-[21px] text-[var(--lg-ink-muted)] tabular-nums">
            {publishedApps.length > 0
              ? `${publishedApps.length} apps · ${formatBytes(totalPublishedBytes)} stored · ${aggregates.totalDownloads.toLocaleString()} downloads.`
              : 'Step-by-step sideloading instructions tailored for Samsung, Pixel, Xiaomi, and OnePlus devices.'}
          </p>
          <button
            type="button"
            onClick={() => navigateTo('install-guide')}
            className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--lg-accent-start)] cursor-pointer hover:underline"
          >
            View guide
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </GlassSurface>
      </section>
    </main>
  );
}
