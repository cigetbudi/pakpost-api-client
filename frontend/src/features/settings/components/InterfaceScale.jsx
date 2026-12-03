import React,{useSyncExternalStore} from 'react';
import {Minus,Plus,RotateCcw} from 'lucide-react';
import {isTauriDesktop} from '../../collections/services/desktopLocalRepository.js';
import {useWorkbenchPreferences,updateWorkbenchPreferences} from '../services/useWorkbenchPreferences.js';
import {getUiScaleStatus,subscribeUiScaleStatus,applyDesktopUiScale} from '../services/desktopUiScale.js';

export function InterfaceScale(){
  const scale=useWorkbenchPreferences(prefs=>prefs.uiScale);
  const status=useSyncExternalStore(subscribeUiScaleStatus,getUiScaleStatus,getUiScaleStatus);
  const change=value=>updateWorkbenchPreferences({uiScale:value});
  return <section className="pp-ux-preferences pp-ui-scale" aria-label="Interface scale settings">
    <h3>Interface scale</h3>
    {isTauriDesktop()?<>
      <p>Adjust the entire interface. Your editor font size remains a separate preference.</p>
      <label className="pp-ux-font-label" htmlFor="pp-ui-scale"><span>Zoom <strong>{scale}%</strong></span></label>
      <div className="pp-ui-scale-controls">
        <button type="button" className="pp-ux-secondary" aria-label="Zoom out" disabled={scale<=75} onClick={()=>change(scale-5)}><Minus size={15}/></button>
        <input id="pp-ui-scale" aria-label="Interface scale" aria-valuetext={`${scale}%`} type="range" min="75" max="150" step="5" value={scale} onChange={e=>change(Number(e.target.value))}/>
        <button type="button" className="pp-ux-secondary" aria-label="Zoom in" disabled={scale>=150} onClick={()=>change(scale+5)}><Plus size={15}/></button>
      </div>
      <div className="pp-ui-scale-labels"><span>75%</span><span>150%</span></div>
      <div className="pp-ui-scale-footer"><button type="button" className="pp-ux-secondary" onClick={()=>change(100)}><RotateCcw size={13}/> Reset to 100%</button><small>Ctrl / Cmd + +, −, 0</small></div>
      <p className="pp-ui-scale-status" role="status" aria-live="polite">{status||'Saved on this device.'}</p>
      {status.startsWith('Could not')&&<button type="button" className="pp-ux-secondary" onClick={()=>{void applyDesktopUiScale(scale);}}>Retry zoom</button>}
    </>:<p>Use your browser’s built-in page zoom (Ctrl / Cmd + +, −, 0) to adjust the entire interface. The desktop app has its own scale slider.</p>}
  </section>;
}
