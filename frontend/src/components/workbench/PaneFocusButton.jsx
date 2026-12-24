import {Maximize2,Minimize2} from 'lucide-react';
export function PaneFocusButton({mode,onModeChange,pane='response'}){
 const focused=pane==='request'?mode==='collapsed':mode==='maximized';
 const label=pane==='request'?(focused?'Restore request and response':'Focus request'):(focused?'Restore response panel':'Maximize response panel');
 return <button type="button" className="pp-response-focus" title={label} aria-label={label} onClick={()=>onModeChange?.(focused?'expanded':pane==='request'?'collapsed':'maximized')}>{focused?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</button>;
}
