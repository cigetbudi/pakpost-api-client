// Examples belong to a saved request. A draft may know its destination but
// still have no persisted request ID (pending), so collectionId alone is not enough.
export function saveExampleBlockedReason(source) {
  const saved=source&&!source.pending&&source.collectionId&&source.requestId&&
    (source.scope==='local'||(source.scope==='workspace'&&source.workspaceId));
  return saved?'':'Save this request to a collection first.';
}
