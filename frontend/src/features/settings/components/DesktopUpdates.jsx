import React,{lazy,Suspense,useSyncExternalStore} from 'react';
import {RefreshCw} from 'lucide-react';
import {desktopUpdates} from '../services/desktopUpdateStore.js';
import {UpdateProgress} from './DesktopUpdateNotice.jsx';
const DevUpdatePreview=import.meta.env.DEV?lazy(()=>import('./DesktopUpdatePreview.jsx')):null;

export function DesktopUpdates(){
  const {phase,version,message,progress,autoCheck}=useSyncExternalStore(desktopUpdates.subscribe,desktopUpdates.getSnapshot,desktopUpdates.getSnapshot);
  const check=desktopUpdates.check,install=desktopUpdates.install;
  const busy=phase==='checking'||phase==='installing';
  return <div className="pp-settings-privacy"><RefreshCw size={20}/><div style={{minWidth:0,width:'100%'}}>
    <strong>Software updates</strong>
    <p>Checks the official GitHub release once at startup when enabled. No periodic checks, workspace or account data sent by PakPost.</p>
    <label style={{display:'flex',alignItems:'center',gap:8,margin:'8px 0 12px'}}><input type="checkbox" checked={autoCheck} onChange={event=>desktopUpdates.setAutoCheck(event.target.checked)}/> Check for updates on startup</label>
    <button type="button" className="pp-extension-check" disabled={busy||phase==='installed'} onClick={check}>{phase==='checking'?'Checking…':'Check for updates'}</button>
    {phase==='available'&&<><p>PakPost {version} is available. Save your work and export important local data before installing. Installation may close the app.</p><button type="button" className="pp-extension-check" onClick={install}>Download and install {version}</button></>}
    {phase==='installing'&&<><p>Downloading and verifying update…</p><UpdateProgress progress={progress}/></>}
    {message&&<p role="status">{message}</p>}
    {DevUpdatePreview&&<Suspense fallback={null}><DevUpdatePreview/></Suspense>}
  </div></div>;
}
