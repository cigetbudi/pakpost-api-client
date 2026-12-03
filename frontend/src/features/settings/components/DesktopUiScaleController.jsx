import {useEffect} from 'react';
import {isTauriDesktop} from '../../collections/services/desktopLocalRepository.js';
import {useWorkbenchPreferences,updateWorkbenchPreferences,getWorkbenchPreferences} from '../services/useWorkbenchPreferences.js';
import {applyDesktopUiScale} from '../services/desktopUiScale.js';

// No work in browser: its own page zoom handles viewport and pointer coordinates.
export function DesktopUiScaleController(){
  const scale=useWorkbenchPreferences(prefs=>prefs.uiScale);
  useEffect(()=>{
    if(!isTauriDesktop())return;
    const timer=setTimeout(()=>{void applyDesktopUiScale(scale);},100);
    return ()=>clearTimeout(timer);
  },[scale]);
  useEffect(()=>{
    if(!isTauriDesktop())return;
    const onKey=e=>{
      if(e.defaultPrevented||!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing)return;
      if(!['+','=','-','0'].includes(e.key))return;
      e.preventDefault();
      const next=e.key==='0'?100:getWorkbenchPreferences().uiScale+(e.key==='-'?-5:5);
      updateWorkbenchPreferences({uiScale:next});
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);
  return null;
}
