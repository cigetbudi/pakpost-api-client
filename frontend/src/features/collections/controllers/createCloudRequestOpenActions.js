/**
 * Open Cloud index entries without publishing responses from an outdated
 * account, workspace or selection. No state is stored across renders.
 */
export function createCloudRequestOpenActions({
  api, cloudOpenEpoch, currentTokenRef, selectedWorkspaceRef,
  selectedWs, selectedCol, token, openTabs, tabActions, collectionActions,
  setNotice, getMessage,
}) {
  function openWorkspaceExample(request,collectionId,example) {
    // The authorized Cloud index already includes the complete saved example
    // in HeadersJson. Opening it must not hydrate the mutable parent request.
    // Cancel earlier pending endpoint opens before activating the example.
    ++cloudOpenEpoch.current;
    if(!token||!selectedWs||currentTokenRef.current!==token||selectedWorkspaceRef.current!==selectedWs)return;
    if(!collectionId||!request?.id||!example?.id)return;
    if(request.collectionId&&request.collectionId!==collectionId)return;
    return collectionActions.openWorkspaceExample(request,collectionId,example);
  }
  async function loadSavedRequest(item) {
    const selection=++cloudOpenEpoch.current;
    if (!item?.isIndex) { tabActions.loadSavedRequest(item); return true; }
    const workspaceId=selectedWs;
    const collectionId=item.collectionId||selectedCol;
    const auth=token;
    const existing=openTabs.find(tab=>tab.source?.scope==='workspace'
      &&tab.source.workspaceId===workspaceId&&tab.source.collectionId===collectionId
      &&tab.source.requestId===item.id);
    if (existing) { tabActions.selectTab(existing.id); return true; }
    try {
      const full=await api(`/api/workspaces/${workspaceId}/collections/${collectionId}/requests/${item.id}`,'GET',undefined,auth);
      if (currentTokenRef.current!==auth||selectedWorkspaceRef.current!==workspaceId||selection!==cloudOpenEpoch.current)return false;
      tabActions.loadSavedRequest(full);
      return true;
    } catch(error) {
      if(currentTokenRef.current===auth&&selection===cloudOpenEpoch.current)setNotice(`Cannot open Cloud request: ${getMessage(error)}`);
      return false;
    }
  }
  return { openWorkspaceExample, loadSavedRequest };
}
