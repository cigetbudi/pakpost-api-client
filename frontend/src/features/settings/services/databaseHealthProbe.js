import { healthState } from './systemCompatibility.js';

// The authenticated endpoint already runs the same PostgreSQL readiness probe.
// Only fall back to public readiness for guests, failed or malformed details.
export async function resolveDatabaseHealth(readPrivate, readPublic) {
  if (readPrivate) {
    let detail;
    try { detail = await readPrivate(); } catch { /* Legacy/unavailable private endpoint. */ }
    if (detail?.service === 'pakpost-api' && detail.status === 'healthy' && detail.database?.status === 'connected') {
      const latency = detail.database.latencyMs;
      return { state: 'healthy', latencyMs: typeof latency === 'number' && Number.isFinite(latency) && latency >= 0 ? latency : null };
    }
  }
  const ready = await readPublic();
  return { state: ready?.reachable ? healthState(ready) : 'unknown', latencyMs: null };
}
