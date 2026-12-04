import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {ArrowDownToLine,CheckCircle2,X} from 'lucide-react';
import {desktopUpdates} from '../services/desktopUpdateStore.js';
import './desktop-update-notice.css';

// Mounted at the app shell, not inside Settings. StrictMode and remounts cannot
// trigger a second startup check because the store owns that gate.
export function DesktopUpdateNotice(){

  useEffect(()=>{
    if(typeof window==='undefined'||!window.__TAURI_INTERNALS__)return;
    const timer=setTimeout(()=>{void desktopUpdates.startup();},1200);
    return()=>clearTimeout(timer);
  },[]);
  return <UpdateNotice store={desktopUpdates}/>;
}
export function UpdateNotice({store,preview=false}){
  const state=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  const [confirm,setConfirm]=useState(false);
  useEffect(()=>{setConfirm(false);},[state.version,state.toast,store]);
  if(!state.toast||(!state.version&&!state.upToDate))return null;
  if(state.upToDate)return createPortal(<aside className="pp-desktop-update-notice" aria-label="PakPost software update">
    <CheckCircle2 size={19} className="pp-update-current-icon" aria-hidden="true"/>
    <div className="pp-desktop-update-content"><strong role="status">{preview?'Preview · ':''}You're up to date</strong><p>No newer compatible update is available.</p></div>
    <button type="button" className="pp-desktop-update-dismiss" aria-label="Dismiss update notice" onClick={store.dismiss}><X size={16}/></button>
  </aside>,document.body);
  const installing=state.phase==='installing',installed=state.phase==='installed';
  return createPortal(<aside className="pp-desktop-update-notice" aria-label="PakPost software update">
    <ArrowDownToLine size={19} aria-hidden="true"/>
    <div className="pp-desktop-update-content">
      <strong role="status">{preview?'Preview · ':''}{installed?'Update installed':installing?'Installing update…':`PakPost v${state.version} is available`}</strong>
      {installing?<><p>Downloading and verifying the signed update.</p><UpdateProgress progress={state.progress}/></>:installed?<p>{state.message}</p>:<>
        <p>{preview?'Simulated update only. No network or installation.':confirm?'Save your work and back up important local data. Installation may close the app.':'A new version is ready to install.'}</p>
        {state.message&&<p role="status">{state.message}</p>}
        <div className="pp-desktop-update-actions">
          {confirm?<><button type="button" className="pp-extension-check" onClick={()=>{setConfirm(false);void store.install();}}>Install now</button><button type="button" className="pp-extension-check" onClick={()=>setConfirm(false)}>Cancel</button></>:<button type="button" className="pp-extension-check" onClick={()=>setConfirm(true)}>Update</button>}
        </div>
      </>}
    </div>
    <button type="button" className="pp-desktop-update-dismiss" aria-label="Dismiss update notice" title="Dismiss" onClick={store.dismiss}><X size={16}/></button>
  </aside>,document.body);
}
export function UpdateProgress({progress}){
  return progress?.total>0?<progress aria-label="Update download progress" value={Math.min(progress.downloaded,progress.total)} max={progress.total}/>:<progress aria-label="Update download progress"/>;
}
