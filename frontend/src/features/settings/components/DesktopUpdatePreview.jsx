import React,{useEffect,useState} from 'react';
import {createDesktopUpdateStore} from '../services/desktopUpdateStore.js';
import {UpdateNotice} from './DesktopUpdateNotice.jsx';

// Dev-only fixture. No native IPC, real storage, network or installation.
export default function DesktopUpdatePreview(){
  const [store,setStore]=useState(null);
  const [scenario,setScenario]=useState('');
  useEffect(()=>()=>store?.dismiss(),[store]);
  function run(kind){
    const next=createDesktopUpdateStore({
      isDesktop:()=>true,
      storage:()=>({getItem:()=>null,setItem:()=>{}}),
      checkNative:async()=>{if(kind==='offline')throw Error('Simulated offline');return kind==='current'?null:{version:'9.9.9'};},
      installNative:async(_version,progress)=>{
        for(const downloaded of [25,75,100]){await new Promise(resolve=>setTimeout(resolve,350));progress({downloaded,total:100});}
        if(kind==='failure')throw Error('Simulated installation failure');
      },
    });
    setScenario(kind);setStore(next);void next.startup();
  }
  return <div style={{marginTop:16}}><strong>Update preview (development only)</strong>
    <p>Test notifications with fake release data. No GitHub traffic or actual installation.</p>
    <div className="pp-desktop-update-actions">
      <button type="button" className="pp-extension-check" onClick={()=>run('current')}>Up to date</button>
      <button type="button" className="pp-extension-check" onClick={()=>run('available')}>Update available</button>
      <button type="button" className="pp-extension-check" onClick={()=>run('offline')}>Offline</button>
      <button type="button" className="pp-extension-check" onClick={()=>run('failure')}>Install failure</button>
    </div>
    {scenario==='offline'&&<p role="status">Simulated offline: no notification is expected.</p>}
    {store&&<UpdateNotice store={store} preview/>}
  </div>;
}
