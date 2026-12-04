import React,{useEffect,useState} from 'react';
import packageInfo from '../../../../package.json';
import {isTauriDesktop} from '../../collections/services/desktopLocalRepository.js';

export function PakpostVersion(){
  const desktop=isTauriDesktop();
  const [version,setVersion]=useState(desktop?'':packageInfo.version);
  useEffect(()=>{
    if(!desktop)return;
    let current=true;
    import('@tauri-apps/api/app').then(({getVersion})=>getVersion()).then(value=>{if(current)setVersion(value);}).catch(()=>{if(current)setVersion(null);});
    return()=>{current=false;};
  },[desktop]);
  return <p><strong>Version {version===null?'unavailable':version||'…'}</strong> · {desktop?'Desktop':'Web'}</p>;
}
