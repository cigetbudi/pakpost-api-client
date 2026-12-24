import {FileJson,History} from 'lucide-react';
export function WorkbenchTabActions({status,statusTitle,online=true,onVersions,versionsDisabled=false,versionsTitle='Request Version History'}){
 return <div className="pp-tabs-actions"><span title={statusTitle}><span className="pp-working-dot" style={online?undefined:{background:'var(--muted)'}}/> {status}</span><button className="pp-versions-action" aria-label={versionsTitle} title={versionsTitle} disabled={versionsDisabled} onClick={onVersions}><History size={15} aria-hidden="true"/><span>Versions</span></button></div>;
}

export function SavedExampleTabIcon(){return <FileJson size={14} style={{color:'var(--accent)',flexShrink:0}} aria-label="Saved example"/>;}
