import {useEffect,useMemo,useState} from 'react';
import {needsDeferredPreview,requestResponseView} from '../services/requestResponseView.js';
import {startResponsePreview} from '../services/responsePreviewTask.js';

export function useResponsePreview(result,resTab,responsePretty,prettyResponse,enabled=true){
  const deferred=enabled&&needsDeferredPreview(result,resTab,responsePretty,prettyResponse);
  const view=useMemo(()=>requestResponseView(result,enabled?resTab:null,deferred?false:responsePretty,prettyResponse),[result,resTab,responsePretty,prettyResponse,deferred,enabled]);
  const [formatted,setFormatted]=useState(null);
  useEffect(()=>{
    setFormatted(null);
    if(!deferred)return;
    return startResponsePreview(result.body,text=>setFormatted({result,text}));
  },[deferred,result]);
  const current=deferred&&formatted?.result===result?formatted:null;
  return {...view,responseText:current?.text??view.responseText,responsePreviewPending:deferred&&!current};
}
