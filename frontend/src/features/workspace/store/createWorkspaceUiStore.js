import { createStore } from 'zustand/vanilla';
import { initialWorkspaceUiState } from './workspaceUiDefaults.js';

// Per-mounted-workbench UI state only. No global singleton, no persist middleware.
// Cloud permissions, network requests, and sensitive script values stay elsewhere.
const resolveUpdate = (next, previous) => typeof next === 'function' ? next(previous) : next;
const updateField = (state, key, value) => {
  return Object.is(value, state[key]) ? state : { [key]: value };
};




export function createWorkspaceUiStore() {
  return createStore((set) => ({
    ...initialWorkspaceUiState(),
    setWorkspaces: (update) => set(s => updateField(s, 'workspaces', resolveUpdate(update, s.workspaces))),
    setSelectedWs: (update) => set(s => updateField(s, 'selectedWs', resolveUpdate(update, s.selectedWs))),
    setMembers: (update) => set(s => updateField(s, 'members', resolveUpdate(update, s.members))),
    setMembersWorkspaceId: (update) => set(s => updateField(s, 'membersWorkspaceId', resolveUpdate(update, s.membersWorkspaceId))),
    setWsTab: (update) => set(s => updateField(s, 'wsTab', resolveUpdate(update, s.wsTab))),
    setNewWs: (update) => set(s => updateField(s, 'newWs', resolveUpdate(update, s.newWs))),
    setNewCollection: (update) => set(s => updateField(s, 'newCollection', resolveUpdate(update, s.newCollection))),
    setNewMember: (update) => set(s => updateField(s, 'newMember', resolveUpdate(update, s.newMember))),
    setNewMemberRoles: (update) => set(s => updateField(s, 'newMemberRoles', resolveUpdate(update, s.newMemberRoles))),
    setEditingMemberId: (update) => set(s => updateField(s, 'editingMemberId', resolveUpdate(update, s.editingMemberId))),
    setEditingMemberRoles: (update) => set(s => updateField(s, 'editingMemberRoles', resolveUpdate(update, s.editingMemberRoles))),
    setMemberSearch: (update) => set(s => updateField(s, 'memberSearch', resolveUpdate(update, s.memberSearch))),
    setMemberRoleFilter: (update) => set(s => updateField(s, 'memberRoleFilter', resolveUpdate(update, s.memberRoleFilter))),
    setShowMemberAdd: (update) => set(s => updateField(s, 'showMemberAdd', resolveUpdate(update, s.showMemberAdd))),
    setInviteOpen: (update) => set(s => updateField(s, 'inviteOpen', resolveUpdate(update, s.inviteOpen))),
    setInviteEmail: (update) => set(s => updateField(s, 'inviteEmail', resolveUpdate(update, s.inviteEmail))),
    setInviteRoles: (update) => set(s => updateField(s, 'inviteRoles', resolveUpdate(update, s.inviteRoles))),
    setInvitationRows: (update) => set(s => updateField(s, 'invitationRows', resolveUpdate(update, s.invitationRows))),
    setInvitationError: (update) => set(s => updateField(s, 'invitationError', resolveUpdate(update, s.invitationError))),
    setInvitationBusy: (update) => set(s => updateField(s, 'invitationBusy', resolveUpdate(update, s.invitationBusy))),
    setExpandedMemberAccess: (update) => set(s => updateField(s, 'expandedMemberAccess', resolveUpdate(update, s.expandedMemberAccess))),
    setCanCreateWorkspace: (update) => set(s => updateField(s, 'canCreateWorkspace', resolveUpdate(update, s.canCreateWorkspace))),
    resetWorkspaceUi: () => set(initialWorkspaceUiState()),
  }));
}
