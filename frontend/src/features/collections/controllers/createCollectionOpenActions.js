// Open Local/Cloud saved requests and response examples in existing editor tabs.
export function createCollectionOpenActions(dependencies) {
  const {
    activeTabRef, addTab, draftsRef, exampleToResult, findBoundTab,
    openTabs, restoreDraft, selectTab, selectedWs, setActiveTabId,
    setOpenTabs, setPage, setResTab, setResult, snapshot, workspaceDraft,
  } = dependencies;

  function openBoundRequest(request,source){
      const current=findBoundTab(dependencies.openTabsRef?.current||openTabs,source);
      if(current){selectTab(current.id);return;}
      addTab(request,source,{preview:true});
    }
  function openLocalRequest(request,collectionId){
      openBoundRequest({...request,name:request.requestName||request.name},
        {scope:'local',collectionId,requestId:request.id});
    }
  function previewSavedExample(request,source,example){
      // Never write an example into the mutable request draft or result state.
      if(!example?.id)return;
      dependencies.openExampleTab({kind:'example',...source,exampleId:String(example.id),
        name:String(example.name||'Example'),requestName:String(request.requestName||request.name||'Request'),
        description:String(example.description||''),createdAt:String(example.createdAt||''),
        result:exampleToResult(example)});
    }
  function openLocalExample(request,collectionId,example){
      previewSavedExample(request,{scope:'local',collectionId,requestId:request.id},example);
    }
  function openWorkspaceExample(request,collectionId,example){
      previewSavedExample(request,{scope:'workspace',workspaceId:selectedWs,collectionId,requestId:request.id},example);
    }

  return { openBoundRequest, openLocalRequest, previewSavedExample, openLocalExample, openWorkspaceExample };
}
