// API contract versions are independent of product SemVer. Increase only when
// the client actually requires a new incompatible contract.
export const CLIENT_API_VERSION = 1;

export function evaluateCompatibility(metadata, clientVersion = CLIENT_API_VERSION) {
  const valid = v => Number.isSafeInteger(v) && v > 0;
  if (metadata?.service !== 'pakpost-api' || !valid(metadata.apiVersion) ||
      !valid(metadata.minClientApiVersion) || !valid(metadata.maxClientApiVersion) ||
      metadata.minClientApiVersion > metadata.maxClientApiVersion || !valid(clientVersion)) return 'unknown';
  if (clientVersion < metadata.minClientApiVersion) return 'client-outdated';
  if (clientVersion > metadata.maxClientApiVersion) return 'server-outdated';
  return 'compatible';
}

export function healthState(result) {
  if (result?.status === 200 && result.data?.status === 'healthy') return 'healthy';
  if (result?.status === 503 && result.data?.status === 'unavailable') return 'unavailable';
  if (result?.reachable === false) return 'unavailable';
  return 'unknown';
}

export const COMPATIBILITY_LABELS = Object.freeze({
  compatible: 'Compatible',
  'client-outdated': 'Client update required',
  'server-outdated': 'Server update required',
  unknown: 'Unknown / legacy server',
  local: 'Not applicable (Local mode)',
});
