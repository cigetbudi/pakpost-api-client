import { createStore } from 'zustand/vanilla';

// A scoped store is created for each mounted Workbench. Do not add persist:
// request metadata may identify private Cloud resources and script drafts can
// contain credentials. Existing redacted session recovery stays in App.
const nextValue = (value, previous) => typeof value === 'function' ? value(previous) : value;
const updateField = (state, key, update) => {
  const value = nextValue(update, state[key]);
  return Object.is(value, state[key]) ? state : { [key]: value };
};


export function createRequestWorkbenchStore(initial = {}) {
  return createStore((set) => ({
    openTabs: initial.openTabs ?? [],
    activeTabId: initial.activeTabId ?? 't1',
    reqTab: initial.reqTab ?? 'params',
    resTab: initial.resTab ?? 'body',
    setOpenTabs: (update) => set((state) => updateField(state, 'openTabs', update)),
    setActiveTabId: (update) => set((state) => updateField(state, 'activeTabId', update)),
    setReqTab: (update) => set((state) => updateField(state, 'reqTab', update)),
    setResTab: (update) => set((state) => updateField(state, 'resTab', update)),
  }));
}
