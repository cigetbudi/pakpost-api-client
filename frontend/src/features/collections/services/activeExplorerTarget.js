/** The visible workbench tab, not focus/selection, owns the active-row marker. */
export function activeExplorerTarget(tab,settingsTarget,scope,workspaceId){
  const source=settingsTarget||tab?.source;
  const empty={collectionId:null,requestId:null,pendingTabId:null};
  if(!source?.collectionId||source.scope!==scope||
    (scope==='workspace'&&source.workspaceId!==workspaceId))return empty;
  if(settingsTarget)return {...empty,collectionId:source.collectionId};
  if(source.pending)return {...empty,collectionId:source.collectionId,pendingTabId:tab.id};
  if(!source.requestId)return empty;
  return {...empty,collectionId:source.collectionId,requestId:source.requestId};
}
