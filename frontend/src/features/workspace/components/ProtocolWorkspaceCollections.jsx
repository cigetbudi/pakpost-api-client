import React,{useEffect,useState} from 'react';
import {ArrowRight,FolderClosed} from 'lucide-react';
import {readCloudProtocol} from '../../protocols/cloudLibrary.js';
import {PROTOCOLS} from '../../protocols/library.js';

// Fetch only on the authorized workspace management screen. Retain names and
// counts, never decrypted request payloads, scripts or credential values.
export function ProtocolWorkspaceCollections({workspaceId,token,api,onOpenProtocol}){
 const [snapshot,setSnapshot]=useState(null),[reload,setReload]=useState(0);
 useEffect(()=>{
   if(!workspaceId||!token)return;
   const controller=new AbortController();let active=true;
   setSnapshot({workspaceId,token,groups:{}});
   for(const protocol of Object.keys(PROTOCOLS)){
     readCloudProtocol(api,token,workspaceId,protocol,controller.signal).then(({doc})=>{
       if(!active)return;
       const counts=new Map();for(const r of doc.requests)counts.set(r.collection,(counts.get(r.collection)||0)+1);
       const collections=doc.collections.map(c=>({id:c.id,name:c.name,count:counts.get(c.name)||0}));
       setSnapshot(old=>old?.workspaceId===workspaceId&&old.token===token?{...old,groups:{...old.groups,[protocol]:{collections}}}:old);
     }).catch(()=>{if(active)setSnapshot(old=>old?.workspaceId===workspaceId&&old.token===token?{...old,groups:{...old.groups,[protocol]:{error:true}}}:old);});
   }
   return()=>{active=false;controller.abort();};
 },[workspaceId,token,api,reload]);
 if(!workspaceId||!token)return null;
 const groups=snapshot?.workspaceId===workspaceId&&snapshot.token===token?snapshot.groups:{};
 return <section className="pp-manager-saved" aria-label="Protocol workspace collections">
   <div className="pp-manager-section-heading"><strong>Protocol collections</strong><button type="button" className="pp-plain-btn" onClick={()=>setReload(v=>v+1)}>Reload</button></div>
   {Object.entries(PROTOCOLS).map(([protocol,label])=>{const group=groups[protocol];return <section key={protocol} aria-label={`${label} collections`}>
     <div className="pp-manager-section-heading"><strong>{label}{group?.collections?` (${group.collections.length})`:''}</strong><button type="button" className="pp-plain-btn" onClick={()=>onOpenProtocol(protocol)}>Open {label} <ArrowRight size={14}/></button></div>
     {!group?<p role="status" className="pp-muted-small">Loading collections…</p>:group.error?<p role="alert" className="pp-muted-small">Collections unavailable. Check permissions or reload.</p>:!group.collections.length?<p className="pp-muted-small">No collections yet.</p>:group.collections.map(c=><button type="button" key={c.id} className="pp-manager-entry" onClick={()=>onOpenProtocol(protocol,c.id)}><FolderClosed size={16}/><span>{c.name}</span><small>{c.count} requests</small><ArrowRight size={14}/></button>)}
   </section>;})}
 </section>;
}
