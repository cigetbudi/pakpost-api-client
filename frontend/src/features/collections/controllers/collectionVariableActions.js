import {rebaseCollectionValues,savedCollectionVariableMap} from '../services/collectionVariableSession.js';
import {collectionScripts} from '../services/collectionScripts.js';
// Stateful operations remain owned by the mounted Workbench; dependencies are injected.
// This factory is intentionally not a hook: no subscriptions or globals are created.
export function createCollectionVariableActions(dependencies) {
  const {
    api, canWorkspace, collectionVariableKey, collectionVariablesData, collectionVariablesFetchId, collectionVariablesTarget, getMessage,
    localCollections, me, refreshSessionEnvironment, resetCollectionVariables, rows, savedCollectionVariablesCache, selfMember,
    sessionCollectionVariables, setCollectionVariablesBusy, setCollectionVariablesData, setCollectionVariablesError, setCollectionVariablesLoading, setCollectionVariablesTarget, setLocalCollections,
    token, validateCollectionVariableRows, writeCollectionVariables,
    settingsCache, scopeKey, scopeRef, cacheLive, selectedWs,
  } = dependencies;
  function collectionTargetKey(target){
    return collectionVariableKey(target,'',me?.id||'guest');
  }
  async function readSavedCollectionVariables(target,{reload=false}={}){
    if(target.scope==='local'){const c=localCollections.find(c=>c.id===target.collectionId);if(!c)throw Error('Local collection not found');return {version:0,variables:c.variables||[],...collectionScripts(c)};}
    const key=collectionTargetKey(target);
    const load=()=>api(`/api/workspaces/${target.workspaceId}/collections/${target.collectionId}/variables`,'GET',undefined,token);
    const isCurrent=()=>!scopeRef||scopeRef.current===scopeKey;
    const reuse=cacheLive&&target.workspaceId===selectedWs&&canWorkspace(selfMember,'collection.read');
    const data=settingsCache?await settingsCache.read(key,{scope:scopeKey,isCurrent,reuse,reload,load}):await load();
    if(!isCurrent())throw Error('Collection context changed');
    savedCollectionVariablesCache.current.delete(key);
    savedCollectionVariablesCache.current.set(key,{data,at:Date.now()});
    // LRU-style cap keeps this optional feature from accumulating unbounded data.
    if(savedCollectionVariablesCache.current.size>50)savedCollectionVariablesCache.current.delete(savedCollectionVariablesCache.current.keys().next().value);
    return data;
  }
  async function openCollectionVariables(target){
    const selected={...target};
    const id=++collectionVariablesFetchId.current;
    setCollectionVariablesTarget(selected);setCollectionVariablesData(null);
    setCollectionVariablesError('');setCollectionVariablesLoading(true);
    try{
      const data=await readSavedCollectionVariables(selected);
      if(id===collectionVariablesFetchId.current)setCollectionVariablesData(data);
    }catch(error){if(id===collectionVariablesFetchId.current)setCollectionVariablesError(getMessage(error));}
    finally{if(id===collectionVariablesFetchId.current)setCollectionVariablesLoading(false);}
  }
  async function reloadCollectionVariables(){
    if(!collectionVariablesTarget)return;
    const data=await readSavedCollectionVariables(collectionVariablesTarget,{reload:true});
    setCollectionVariablesData(data);setCollectionVariablesError('');
  }
  async function saveCollectionVariableDefaults(rows,scripts){
    const target=collectionVariablesTarget;
    if(!target)throw Error('No collection selected');
    const normalized=validateCollectionVariableRows(rows);
    const scriptPatch=scripts===undefined?{}:collectionScripts(scripts);
    const key=collectionTargetKey(target);
    const previous=savedCollectionVariableMap(collectionVariablesData?.variables||[]);
    function publishSaved(saved){
      const store=sessionCollectionVariables.current;
      if(store.has(key))writeCollectionVariables(store,key,rebaseCollectionValues(previous,savedCollectionVariableMap(saved.variables),store.get(key)));
      setCollectionVariablesData(saved);
      refreshSessionEnvironment(v=>v+1);
    }
    setCollectionVariablesBusy(true);
    try{
      if(target.scope==='local'){
        setLocalCollections(old=>old.map(c=>c.id===target.collectionId?{...c,...scriptPatch,variables:normalized.map(({key,value,isSecret})=>({key,value,isSecret}))}:c));
        publishSaved({...collectionVariablesData,...scriptPatch,version:0,variables:normalized});
      }else{
        if(!canWorkspace(selfMember,'collection.write'))throw Error('Missing permission: collection.write');
        if(!collectionVariablesData)throw Error('Reload Collection Variables before saving');
        settingsCache?.clear();
        let saved;
        try{saved=await api(`/api/workspaces/${target.workspaceId}/collections/${target.collectionId}/variables`,'PUT',
          {version:collectionVariablesData.version,variables:normalized,...scriptPatch},token);}
        finally{settingsCache?.clear();}
        if(scopeRef&&scopeRef.current!==scopeKey)throw Error('Collection context changed');
        savedCollectionVariablesCache.current.set(collectionTargetKey(target),{data:saved,at:Date.now()});
        publishSaved(saved);
      }
    }finally{setCollectionVariablesBusy(false);}
  }
  function applyCollectionVariableSession(next){
    if(!collectionVariablesTarget)return;
    writeCollectionVariables(sessionCollectionVariables.current,collectionTargetKey(collectionVariablesTarget),next);
    refreshSessionEnvironment(v=>v+1);
  }
  function resetCollectionVariableSession(){
    if(!collectionVariablesTarget)return;
    resetCollectionVariables(sessionCollectionVariables.current,collectionTargetKey(collectionVariablesTarget));
    refreshSessionEnvironment(v=>v+1);
  }
  return { collectionTargetKey, readSavedCollectionVariables, openCollectionVariables, reloadCollectionVariables, saveCollectionVariableDefaults, applyCollectionVariableSession, resetCollectionVariableSession };
}
