import React,{useEffect,useState} from 'react';
import {isTauriDesktop} from '../../collections/services/desktopLocalRepository.js';
import {applyExplorerRendering,readExplorerRendering,supportsOffscreenRendering} from '../services/explorerRendering.js';
import {useWorkbenchPreferences,updateWorkbenchPreferences} from '../services/useWorkbenchPreferences.js';

async function nativePolicy(mode=null){
  const {invoke}=await import('@tauri-apps/api/core');
  return invoke('desktop_rendering_policy',{mode});
}
export function PerformanceRendering(){
  const desktop=isTauriDesktop();
  const [mode,setMode]=useState(readExplorerRendering);
  const [info,setInfo]=useState(null);
  const [busy,setBusy]=useState(desktop);
  const [message,setMessage]=useState('');
  const motion=useWorkbenchPreferences(prefs=>prefs.motion);
  useEffect(()=>{
    if(!desktop)return;
    let live=true;
    nativePolicy().then(value=>{if(live)setInfo(value);})
      .catch(()=>{if(live)setMessage('Native graphics information unavailable. System defaults remain in use.');})
      .finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[desktop]);
  async function choosePolicy(next){
    if(busy||!info?.canChange)return;
    setBusy(true);setMessage('');
    try{
      const value=await nativePolicy(next);setInfo(value);
      setMessage('Reported policy: '+value.policy+'. Graphics hardware use depends on your driver and system.');
    }catch{setMessage('Could not change graphics policy. Restart PakPost to restore system defaults.');}
    finally{setBusy(false);}
  }
  return <>
    <h2>Performance &amp; rendering</h2>
    <p>Keep the workbench responsive without changing request data or privacy settings.</p>
    <section className="pp-ux-preferences" aria-label="Explorer rendering">
      <h3>Collection Explorer</h3>
      <p>Optimized rendering mounts only nearby request rows in large explorers. Standard keeps the full tree mounted.</p>
      <div className="pp-ux-density-options" role="group" aria-label="Explorer rendering mode">
        {['optimized','standard'].map(value=><button key={value} type="button" aria-pressed={mode===value}
          onClick={()=>setMode(applyExplorerRendering(value,{persist:true}))}>{value==='optimized'?'Optimized':'Standard'}</button>)}
      </div>
      <p>Search and expanded response examples retain normal rendering for compatibility. Standard mode is available for full-tree keyboard and accessibility workflows.</p>
      <label className="pp-ux-check"><input type="checkbox" checked={motion} onChange={e=>updateWorkbenchPreferences({motion:e.target.checked})}/> Enable interface animations</label>
    </section>
    <section className="pp-ux-preferences" aria-label="Hardware acceleration">
      <h3>Hardware acceleration</h3>
      <p>{desktop?(info?.engine||'Native WebView'):'Browser'} · {info?.policy||'System managed'}</p>
      <p>The reported policy is not a GPU utilization measurement. Hardware, drivers and the operating system determine actual acceleration.</p>
      {info?.canChange?<>
        <div className="pp-ux-density-options" role="group" aria-label="Graphics policy">
          <button type="button" disabled={busy} onClick={()=>choosePolicy('auto')}>Automatic</button>
          <button type="button" disabled={busy} onClick={()=>choosePolicy('prefer')}>Prefer GPU</button>
          <button type="button" disabled={busy} onClick={()=>choosePolicy('compatibility')}>Compatibility</button>
        </div>
        <p>Linux only. Changes apply to this session, not future launches. Restart PakPost to restore the native default if graphics become unstable.</p>
      </>:<p>Graphics options are managed by the operating system or browser on this platform.</p>}
      <p role="status" aria-live="polite">{busy?'Reading native graphics policy…':message}</p>
    </section>
    <section className="pp-ux-preferences"><h3>Privacy</h3><p>Rendering preferences and diagnostics stay on this device. No telemetry is added.</p></section>
  </>;
}
