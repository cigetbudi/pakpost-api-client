import {generatedHeaderPreview,readGeneratedHeadersPreference,saveGeneratedHeadersPreference} from '../services/generatedHeaders.js';
import {Eye,EyeOff} from 'lucide-react';
import {useEffect,useState} from 'react';

/** The configured editor stays editable. Effective is a read-only snapshot of the last Send. */
export function RequestHeadersView({Editor,rows,onChange,variableUi,effective,loading,auth,method,format,body,binaryFile,url,formFields,interceptorMode}){
  const [mode,setMode]=useState('configured');
  const [nativeVersion,setNativeVersion]=useState('');
  useEffect(()=>{
    if(interceptorMode!=='native')return;
    let current=true;
    import('@tauri-apps/api/app').then(({getVersion})=>getVersion()).then(version=>{
      if(current)setNativeVersion(version);
    }).catch(()=>{});
    return()=>{current=false;};
  },[interceptorMode]);
  const [showGenerated,setShowGenerated]=useState(()=>{try{return readGeneratedHeadersPreference(globalThis.localStorage);}catch{return false;}});
  const {authorization,generated}=generatedHeaderPreview({rows,auth,method,format,body,binaryFile,url,formFields,interceptorMode,nativeVersion,variables:variableUi?.variables||{}});
  const count=rows.filter(r=>r.key?.trim()&&r.enabled!==false).length+authorization.length;
  function toggleGenerated(){const next=!showGenerated;setShowGenerated(next);try{saveGeneratedHeadersPreference(globalThis.localStorage,next);}catch{}}
  return <>
    <div className="pp-panel-tabs" role="group" aria-label="Request headers view" style={{marginBottom:12}}>
      <button type="button" className={mode==='configured'?'active':''} aria-pressed={mode==='configured'} onClick={()=>setMode('configured')}>Configured ({count})</button>
      <button type="button" className={mode==='effective'?'active':''} aria-pressed={mode==='effective'} onClick={()=>setMode('effective')}>Effective{Array.isArray(effective)?` (${effective.length})`:''}</button>
    </div>
    {mode==='configured'?<>
      <Editor kind="headers" rows={rows} onChange={onChange} variableUi={variableUi} generatedHeaders={showGenerated?[...authorization,...generated]:authorization}
        headerAction={<button type="button" className="pp-inline-add" aria-pressed={showGenerated} onClick={toggleGenerated} title="Show body-generated and possible transport-managed headers">{showGenerated?<EyeOff size={14}/>:<Eye size={14}/>} {showGenerated?'Hide':'Show'} auto-generated ({generated.length})</button>}/>
      {showGenerated&&<p style={{fontSize:12,opacity:.75}}>Estimated values are previews, not captured headers. Auto values are managed by the HTTP transport and may not be sent. See Effective after Send.</p>}
      </>:<>
      {loading?<p>Sending request…</p>:!Array.isArray(effective)?<p>Send a request to inspect its effective headers.</p>:<>
        <Editor kind="headers" rows={[]} readOnly statusLabel="Read-only · Last completed request" generatedHeaders={effective.map(h=>({...h,description:h.source,transportManaged:h.source==='Estimated'}))}/>
        {!effective.length&&<p>No explicit headers were passed to the transport.</p>}
        <p style={{fontSize:12,opacity:.75}}>Explicit headers are passed to the transport after scripts and authorization. Native prepared values come from the native request builder; Estimated values are inferred from the final command, not observed on the network. Known credentials are masked.</p>
      </>}
    </>}
  </>;
}
