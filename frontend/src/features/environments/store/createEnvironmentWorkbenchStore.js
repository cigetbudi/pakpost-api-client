import { createStore } from 'zustand/vanilla';

// Memory-only per Workbench. Environment secret values must never be written
// to a generic Zustand persist/localStorage middleware.
const resolveUpdate = (update, previous) => typeof update === 'function' ? update(previous) : update;
const updateField = (state, key, update) => {
  const value = resolveUpdate(update, state[key]);
  return Object.is(value, state[key]) ? state : { [key]: value };
};


export function createEnvironmentWorkbenchStore(initial = {}) {
  return createStore((set) => ({
    localEnvironments: initial.localEnvironments ?? [],
    workspaceEnvironmentResult: { context: '', items: [] },
    environmentSelections: initial.environmentSelections ?? {},
    setLocalEnvironments: (update) => set(s => updateField(s, 'localEnvironments', update)),
    setWorkspaceEnvironmentResult: (update) => set(s => updateField(s, 'workspaceEnvironmentResult', update)),
    setEnvironmentSelections: (update) => set(s => updateField(s, 'environmentSelections', update)),
    // Clear Cloud data when access context ends, but keep unrelated Local
    // environments/selections. Caller is responsible for async fetch guards.
    clearWorkspaceEnvironments: () => set({ workspaceEnvironmentResult: { context: '', items: [] } }),
  }));
}
