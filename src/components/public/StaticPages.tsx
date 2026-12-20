import React, { useState } from 'react';
import { ArrowLeft, Search, ShieldCheck, Smartphone } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  DEVICE_INSTRUCTIONS,
  diagnoseInstallIssue,
  detectDeviceBrand,
  type DeviceBrand,
} from '../../lib/mobileInstallHelper';
import { GlassChip, GlassSurface } from '../common/GlassComponents';

function StaticShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { navigateTo } = useApp();
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-10">
      <button
        type="button"
        onClick={() => navigateTo('home')}
        className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.9} />
        Back to catalog
      </button>

      <GlassSurface radius="card" className="p-7 sm:p-10">
        <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] text-[var(--lg-ink)]">
          {title}
        </h1>
        <p className="mt-2 text-[15px] text-[var(--lg-ink-muted)]">{subtitle}</p>
        <div className="mt-8 space-y-5 text-[15px] leading-[25px] text-[var(--lg-ink-muted)]">
          {children}
        </div>
      </GlassSurface>
    </main>
  );
}

export function InstallGuidePage() {
  const [brand, setBrand] = useState<DeviceBrand>(() => detectDeviceBrand());
  const [query, setQuery] = useState('');
  const guide = DEVICE_INSTRUCTIONS[brand];
  const matches = diagnoseInstallIssue(query);

  return (
    <StaticShell
      title="Android Install Guide"
      subtitle="Step-by-step sideloading instructions by device manufacturer plus quick error diagnostics."
    >
      <div>
        <div className="flex flex-wrap gap-2 mb-5">
          {(Object.keys(DEVICE_INSTRUCTIONS) as DeviceBrand[]).map((key) => (
            <GlassChip key={key} active={brand === key} onClick={() => setBrand(key)}>
              {DEVICE_INSTRUCTIONS[key].label.split(' (')[0]}
            </GlassChip>
          ))}
        </div>

        <div className="p-5 rounded-[22px] bg-[var(--lg-surface-subtle)] border border-[var(--lg-glass-border)]">
          <div className="flex items-center gap-2 text-[var(--lg-ink)] font-bold text-[16px]">
            <Smartphone className="w-5 h-5 text-[var(--lg-accent-start)]" strokeWidth={1.9} />
            {guide.label}
          </div>
          <ol className="mt-3 space-y-2 list-decimal pl-5 text-[14px]">
            {guide.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
          <p className="mt-4 text-[13px] font-medium text-[var(--lg-success)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {guide.tip}
          </p>
        </div>
      </div>

      <div className="pt-4 border-t border-[var(--lg-hairline)]">
        <h2 className="text-[20px] font-bold text-[var(--lg-ink)]">Troubleshooting</h2>
        <div className="mt-3 relative">
          <Search className="w-4 h-4 text-[var(--lg-ink-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Describe the error (e.g., parse error, Play Protect, storage)…"
            className="glass-input w-full h-12 pl-11 pr-4 rounded-[18px] text-[14px]"
          />
        </div>

        <div className="mt-5 divide-y divide-[var(--lg-hairline)]">
          {matches.map((item) => (
            <div key={item.id} className="py-4">
              <h3 className="font-bold text-[var(--lg-ink)] text-[16px]">{item.title}</h3>
              <p className="text-[13px] text-[var(--lg-ink-muted)] mt-1">{item.symptoms}</p>
              <ul className="mt-2 list-disc pl-5 text-[14px] space-y-1">
                {item.fix.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
          ))}
          {matches.length === 0 && (
            <p className="py-6 text-[14px] text-center">No matching issue guides found for &ldquo;{query}&rdquo;.</p>
          )}
        </div>
      </div>
    </StaticShell>
  );
}

export function AboutPage() {
  return (
    <StaticShell
      title="About AppDrop"
      subtitle="Transparent, direct Android APK distribution built for independent publishers."
    >
      <p>
        AppDrop distributes Android installation packages directly without middlemen. Before a release goes live, the uploader inspects its ZIP magic header, decodes AndroidManifest.xml metadata, and computes an incremental SHA-256 checksum right in the browser.
      </p>
      <p>
        Storage is decoupled across browser-local caches (IndexedDB and Cache API), an optional disk-backed Express server, and optional Firebase Auth, Firestore, and Cloud Storage integrations configured via environment placeholders.
      </p>
      <p>
        Every version stays archived for instant rollback if a newly shipped release introduces a regression.
      </p>
    </StaticShell>
  );
}

export function PrivacyPage() {
  return (
    <StaticShell
      title="Privacy Policy"
      subtitle="How AppDrop handles local caches, download counters, and optional cloud storage."
    >
      <p>
        Public visitors can browse releases and download APKs without creating an account or sharing personal identifiers.
      </p>
      <p>
        AppDrop records only aggregate download counts per date, app, and version ID so publishers can track release adoption. No third-party advertising trackers are active in production.
      </p>
      <p>
        When connected to a self-hosted Express server or your own Firebase project, release metadata and binaries stay solely under your project&apos;s security rules and access controls.
      </p>
    </StaticShell>
  );
}

export function TermsPage() {
  return (
    <StaticShell
      title="Terms of Use"
      subtitle="Guidelines for downloading and publishing packages through AppDrop."
    >
      <p>
        Always verify published SHA-256 checksums and signing certificate fingerprints before installing sideloaded software on production devices.
      </p>
      <p>
        Publishers are responsible for ensuring they hold distribution rights for every APK uploaded through the Admin Console and for keeping signing keys secure.
      </p>
    </StaticShell>
  );
}

export function ContactPage() {
  return (
    <StaticShell
      title="Contact"
      subtitle="Reach the release maintainers or report a package verification concern."
    >
      <p>
        If you notice a checksum mismatch, broken download, or outdated AndroidManifest listing, contact the site administrator who manages this AppDrop deployment.
      </p>
      <p>
        Administrators can inspect upload sessions, audit logs, and storage health directly from the Admin Console.
      </p>
    </StaticShell>
  );
}
