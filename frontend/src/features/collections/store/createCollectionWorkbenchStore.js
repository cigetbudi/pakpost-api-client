import { createStore } from 'zustand/vanilla';

// Collection state is scoped to a mounted workbench, not shared globally.
// Do NOT persist this store: Cloud endpoint metadata is private, and local
// collections already have a dedicated, redacted recovery path.
const resolveUpdate = (update, previous) => typeof update === 'function' ? update(previous) : update;
const updateField = (state, key, update) => {
  const value = resolveUpdate(update, state[key]);
  return Object.is(value, state[key]) ? state : { [key]: value };
};


export function createCollectionWorkbenchStore(initial = {}) {
  return createStore((set) => ({
    collections: [],
    localCollections: initial.localCollections ?? [],
    selectedCol: '',
    savedRequests: [],
    collectionSort: initial.collectionSort ?? 'manual',
    expandedCollections: {},
    expandedWorkspaceExamples: {},
    localExpandAllSignal: null,
    revealLocalDraft: null,
    workspaceRequestLists: {},
    setCollections: (update) => set(s => updateField(s, 'collections', update)),
    setLocalCollections: (update) => set(s => updateField(s, 'localCollections', update)),
    setSelectedCol: (update) => set(s => updateField(s, 'selectedCol', update)),
    setSavedRequests: (update) => set(s => updateField(s, 'savedRequests', update)),
    setCollectionSort: (update) => set(s => updateField(s, 'collectionSort', update)),
    setExpandedCollections: (update) => set(s => updateField(s, 'expandedCollections', update)),
    setExpandedWorkspaceExamples: (update) => set(s => updateField(s, 'expandedWorkspaceExamples', update)),
    setLocalExpandAllSignal: (update) => set(s => updateField(s, 'localExpandAllSignal', update)),
    setRevealLocalDraft: (update) => set(s => updateField(s, 'revealLocalDraft', update)),
    setWorkspaceRequestLists: (update) => set(s => updateField(s, 'workspaceRequestLists', update)),
    // Do not carry request cache, selections, or expandable Cloud metadata into
    // a different account/workspace. Async response epoch checks stay in App.
    clearWorkspaceData: () => set({
      collections: [], selectedCol: '', savedRequests: [],
      workspaceRequestLists: {}, expandedCollections: {}, expandedWorkspaceExamples: {},
    }),
  }));
}
