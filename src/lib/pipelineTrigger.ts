import type { DeploymentEvent, DeploymentEventType } from '../types';

export interface TriggerPipelineOptions {
  event: DeploymentEventType;
  appId?: string | null;
  appName?: string | null;
  version?: string | null;
  actorEmail: string;
  apiBasePath?: string;
  backendAvailable?: boolean;
  details?: string;
}

export async function triggerDeploymentPipeline(
  opts: TriggerPipelineOptions
): Promise<DeploymentEvent> {
  const now = new Date().toISOString();
  const id = `dep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const prefix = (opts.apiBasePath ?? '').replace(/\/$/, '');

  let status: DeploymentEvent['status'] = 'queued';
  let target = 'local-log';
  let details = opts.details ?? 'Deployment event recorded locally.';

  if (opts.backendAvailable) {
    try {
      const res = await fetch(`${prefix}/api/pipeline/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: opts.event,
          appId: opts.appId ?? null,
          appName: opts.appName ?? null,
          version: opts.version ?? null,
          actorEmail: opts.actorEmail,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          status?: DeploymentEvent['status'];
          target?: string;
          message?: string;
        };
        status = data.status ?? 'triggered';
        target = data.target ?? 'express-proxy';
        details = data.message ?? details;
      } else {
        status = 'failed';
        details = `Pipeline proxy responded with HTTP ${res.status}.`;
      }
    } catch {
      status = 'queued';
      details = 'Server proxy unreachable; configure GITHUB_REPO / GITHUB_TOKEN or DEPLOY_HOOK_URL on server.';
    }
  }

  return {
    id,
    event: opts.event,
    appId: opts.appId ?? null,
    appName: opts.appName ?? null,
    version: opts.version ?? null,
    triggeredAt: now,
    actorEmail: opts.actorEmail,
    status,
    target,
    details,
  };
}
