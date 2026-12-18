import {useEffect,useMemo,useRef,useState} from 'react';
import {attachRuntimePreview,createRuntimePreviewCache,protectRuntimePreview} from '../services/runtimeVariablePreview.js';

export function useRuntimeVariablePreview({ui,scope,tabId,source,preScript,collectionPreScript,openTabs}){
  const cache=useMemo(createRuntimePreviewCache,[scope]);
  const signature=JSON.stringify([source?.scope,source?.workspaceId,source?.collectionId,source?.requestId,preScript||'',collectionPreScript||'']);
  const current=useRef(null),previous=useRef(null);
  const [,refresh]=useState(0);
  // A changed script invalidates its preview even if the edit is later undone.
  if(previous.current?.cache===cache&&previous.current.tabId===tabId&&previous.current.signature!==signature)cache.invalidate(tabId);
  previous.current={cache,tabId,signature};
  const context=useMemo(()=>({cache,tabId,signature}),[cache,tabId,signature]);
  current.current=context;
  useEffect(()=>{cache.retain(openTabs.map(t=>t.id));},[cache,openTabs]);
  useEffect(()=>()=>cache.clear(),[cache]);
  function beginRuntimePreview(){const ticket=cache.begin(tabId);refresh(v=>v+1);return ticket;}
  function publishRuntimePreview(ticket,preview,executedCollectionPreScript){
    if(current.current!==context||String(executedCollectionPreScript||'')!==String(collectionPreScript||''))return;
    if(cache.publish(tabId,signature,ticket,protectRuntimePreview(ui,preview)))refresh(v=>v+1);
  }
  function clearRuntimePreview(){cache.clear();refresh(v=>v+1);}
  return {variableUi:attachRuntimePreview(ui,cache.read(tabId,signature)),beginRuntimePreview,publishRuntimePreview,clearRuntimePreview};
}
