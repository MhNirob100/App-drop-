import React, { useState } from 'react';
import { Rocket } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isFirebaseConfigured } from '../../lib/firebase';
import { GlassButton, GlassSurface, GlassTag, GlassToggle } from '../common/GlassComponents';
import { AdminLayout } from './AdminLayout';

export function SettingsView() {
  const { systemConfig, updateSystemConfig, triggerManualPipeline } = useApp();
  const [message, setMessage] = useState(systemConfig.maintenanceMessage);
  const [maxMb, setMaxMb] = useState(String(Math.round(systemConfig.maxUploadSizeBytes / (1024 * 1024))));
  const [pipelineNote, setPipelineNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const bytes = Math.max(10, Math.min(1024, parseInt(maxMb, 10) || 500)) * 1024 * 1024;
    updateSystemConfig({
      maintenanceMessage: message.trim(),
      maxUploadSizeBytes: bytes,
    });
    setSaving(true);
    setTimeout(() => setSaving(false), 1200);
  };

  const handleTrigger = async () => {
    const ev = await triggerManualPipeline();
    setPipelineNote(ev.details);
  };

  return (
    <AdminLayout
      activeRoute="admin-settings"
      title="Settings"
      subtitle="Configure maintenance banner, upload policy limits, and CI/CD pipeline hooks."
    >
      <GlassSurface radius="card" className="p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">Maintenance mode</h2>
            <p className="text-[13px] text-[var(--lg-ink-muted)]">
              Display a global notice across the public storefront during re-indexing.
            </p>
          </div>
          <GlassToggle
            checked={systemConfig.maintenanceMode}
            onChange={(next) => updateSystemConfig({ maintenanceMode: next })}
            label="Toggle maintenance mode"
          />
        </div>

        <form onSubmit={handleSave} className="space-y-4 pt-4 border-t border-[var(--lg-hairline)]">
          <div>
            <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">
              Maintenance banner message
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="glass-input w-full p-4 rounded-[16px] text-[14px]"
            />
          </div>

          <div className="max-w-xs">
            <label className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1">
              Max APK upload size (MB)
            </label>
            <input
              type="number"
              min={10}
              max={1024}
              value={maxMb}
              onChange={(e) => setMaxMb(e.target.value)}
              className="glass-input w-full h-12 px-4 rounded-[16px] text-[14px] tabular-nums"
            />
          </div>

          <GlassButton type="submit" variant="primary" size="sm">
            {saving ? 'Saved' : 'Save Configuration'}
          </GlassButton>
        </form>
      </GlassSurface>

      <GlassSurface radius="card" className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--lg-ink)]">CI/CD deployment pipeline</h2>
            <p className="text-[13px] text-[var(--lg-ink-muted)]">
              Server-side proxy dispatches GitHub Actions using <code className="font-mono text-[12px]">GITHUB_REPO</code> and <code className="font-mono text-[12px]">GITHUB_TOKEN</code> (never exposed to browser JS).
            </p>
          </div>
          <GlassToggle
            checked={Boolean(systemConfig.deploymentConfig?.autoDeployOnMutation)}
            onChange={(next) =>
              updateSystemConfig({
                deploymentConfig: {
                  ...systemConfig.deploymentConfig,
                  autoDeployOnMutation: next,
                },
              })
            }
            label="Toggle auto deploy on mutation"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <GlassButton size="sm" variant="secondary" onClick={() => void handleTrigger()}>
            <Rocket className="w-4 h-4" />
            Trigger Rebuild Now
          </GlassButton>
          <GlassTag tone={isFirebaseConfigured ? 'success' : 'warning'}>
            Firebase: {isFirebaseConfigured ? 'Configured' : 'Placeholders active'}
          </GlassTag>
        </div>

        {pipelineNote && (
          <p className="text-[13px] text-[var(--lg-ink-muted)]">{pipelineNote}</p>
        )}
      </GlassSurface>
    </AdminLayout>
  );
}
