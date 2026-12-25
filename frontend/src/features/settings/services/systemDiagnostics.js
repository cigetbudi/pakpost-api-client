import { api } from '../../../services/httpClient.js';
import { getDesktopProfiles } from '../../desktop/services/connectionProfiles.js';
import { isTauriDesktop } from '../../collections/services/desktopLocalRepository.js';
import { evaluateCompatibility, healthState } from './systemCompatibility.js';

const allowed = new Set(['/health/live', '/health/ready', '/api/system/version', '/version.json']);
const failed = { reachable: false, status: 0, data: null };

export async function inspectSystem(path, signal) {
  if (!allowed.has(path)) throw new Error('Invalid diagnostic path');
  try {
    if (isTauriDesktop()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke('remote_diagnostic', { path });
      return { reachable: true, ...result };
    }
    const timeout = AbortSignal.timeout(10000);
    const response = await fetch(path, { cache: 'no-store', redirect: 'error', credentials: 'omit',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout, headers: { Accept: 'application/json' } });
    return { reachable: true, status: response.status, data: await response.json().catch(() => null) };
  } catch { return failed; }
}

export async function selectedSystemProfile() {
  if (!isTauriDesktop()) return { name: 'Current web server', kind: 'web', url: window.location.origin };
  const store = await getDesktopProfiles();
  const selected = store.profiles.find(p => p.id === store.activeId);
  if (!selected) throw new Error('No active profile');
  return selected;
}

export async function serverCompatibility(signal) {
  const result = await inspectSystem('/api/system/version', signal);
  const metadata = result.status === 200 ? result.data : null;
  return { metadata, state: evaluateCompatibility(metadata) };
}

export async function inspectSystemHealth(token, signal) {
  const profile = await selectedSystemProfile();
  if (profile.kind === 'local') return { profile, api: 'local', database: 'local', compatibility: 'local' };
  const detailSignal = isTauriDesktop() ? signal : (signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000));
  const detail = token ? api('/api/system/health', 'GET', undefined, '', { signal: detailSignal })
    .catch(() => null) : Promise.resolve(null);
  const [live, ready, backend, privateHealth] = await Promise.all([
    inspectSystem('/health/live', signal), inspectSystem('/health/ready', signal),
    serverCompatibility(signal), detail,
  ]);
  const latency = privateHealth?.database?.latencyMs;
  const version = value => typeof value === 'string' && /^[0-9][0-9A-Za-z.+-]{0,63}$/.test(value) ? value : null;
  return { profile, api: healthState(live), database: ready.reachable ? healthState(ready) : 'unknown', compatibility: backend.state,
    backendVersion: backend.metadata?.service === 'pakpost-api' ? version(backend.metadata.version) : null,
    apiVersion: backend.metadata?.service === 'pakpost-api' &&
      Number.isSafeInteger(backend.metadata.apiVersion) ? backend.metadata.apiVersion : null,
    latencyMs: typeof latency === 'number' && Number.isFinite(latency) && latency >= 0 ? latency : null };
}
