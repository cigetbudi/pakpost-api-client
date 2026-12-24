import {ArrowRight,Layers3,Settings2} from 'lucide-react';
import {RetroSelect} from '../ui/RetroSelect.jsx';
export function WorkspacePicker({workspaceId,workspaces,onChange,onManage,ariaLabel='Switch workspace'}){
 return <div className="pp-compact-workspace"><Layers3 size={15}/><span>Workspace</span><RetroSelect ariaLabel={ariaLabel} title="Switch workspace" value={workspaceId} onChange={onChange} options={workspaces.map(w=>({value:w.id,label:w.name}))}/><button type="button" title="Manage workspace" aria-label="Manage workspace" onClick={onManage}><Settings2 size={15}/></button></div>;
}

export function WorkspaceSettingsButton({onClick}){return <button type="button" onClick={onClick}><Layers3 size={15}/> Workspace settings <ArrowRight size={14}/></button>;}
