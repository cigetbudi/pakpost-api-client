import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Server,Square,Play,Copy} from 'lucide-react';
import {RetroSelect} from '../../../components/ui/RetroSelect.jsx';
import {buildLocalMockConfig,localMockCandidates,MOCK_MAX_ROUTES} from '../services/localMockFixtures.js';
import '../../../styles/features/local-mock-workbench.css';
import {loadCloudMockCollections,loadCloudMockCollection} from '../services/cloudMockSource.js';

const invokeNative=async(name,args)=>{
  const {invoke}=await import('@tauri-apps/api/core');
  return invoke(name,args);
};
const Method=({value})=><span className={`pp-http-label ${String(value).toLowerCase()}`}>{value}</span>;
const Status=({value})=><span className="pp-mock-http-status" data-tone={value>=500?'error':value>=400?'warning':value>=300?'redirect':'success'}>{value}</span>;

// Desktop module. Native state owns the listener, so leaving this page does not
// stop a running server. Reopening it reads native status, not cached UI state.
export function LocalMockControls({collections=[],visible=true,api,token,workspaceId,workspaceName,currentTokenRef,selectedWorkspaceRef,onNotice}){
  const [source,setSource]=useState('local'),[cloudCollections,setCloudCollections]=useState([]),[cloudCollection,setCloudCollection]=useState(null),[cloudBusy,setCloudBusy]=useState(false);
  const cloudOwner=useRef(null),cloudInvalid=useRef(false),initialized=useRef(false);
  const contextMatches=(owner)=>!!owner&&owner.token===currentTokenRef?.current&&owner.workspaceId===selectedWorkspaceRef?.current;
  const cloudContext={token,workspaceId};
  const [collectionId,setCollectionId]=useState('');
  const [selected,setSelected]=useState({}),[paths,setPaths]=useState({});
  const [port,setPort]=useState(''),[delayMs,setDelayMs]=useState('0'),[allowedOrigin,setAllowedOrigin]=useState('');
  const [reviewed,setReviewed]=useState(false),[status,setStatus]=useState(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const operation=useRef(false),epoch=useRef(0);
  const collection=source==='cloud'?cloudCollection:collections.find(c=>c.id===collectionId);
  const available=source==='cloud'?cloudCollections:collections;
  const candidates=useMemo(()=>localMockCandidates(collection),[collection]);
  useLayoutEffect(()=>{
    if(cloudOwner.current&&!contextMatches(cloudOwner.current))cloudInvalid.current=true;
    setCloudCollection(null);setCloudCollections([]);setReviewed(false);
    if(source==='cloud'){setCollectionId('');setSelected({});setPaths({});}
  },[token,workspaceId]);
  useEffect(()=>{
    if(source!=='cloud'||!visible||!token||!workspaceId)return;
    let active=true;setCloudBusy(true);setError('');
    loadCloudMockCollections({api,token,workspaceId}).then(list=>{if(active&&contextMatches(cloudContext))setCloudCollections(list);},()=>{if(active)setError('Cannot load Cloud collections. Check workspace access.');}).finally(()=>{if(active)setCloudBusy(false);});
    return()=>{active=false;};
  },[source,visible,token,workspaceId]);
  useEffect(()=>{
    if(source!=='cloud'||!visible||!collectionId||!token||!workspaceId)return;
    const choice=cloudCollections.find(c=>c.id===collectionId);if(!choice)return;
    let active=true;setCloudBusy(true);setCloudCollection(null);setReviewed(false);
    loadCloudMockCollection({api,token,workspaceId,collection:choice}).then(c=>{if(active&&contextMatches(cloudContext))setCloudCollection(c);},()=>{if(active)setError('Cannot load saved Cloud examples. Check collection access.');}).finally(()=>{if(active)setCloudBusy(false);});
    return()=>{active=false;};
  },[source,visible,collectionId,token,workspaceId,cloudCollections]);
  // A replaced collection invalidates the review, even if its IDs are unchanged.
  useEffect(()=>{setReviewed(false);},[collection]);
  useEffect(()=>{
    let alive=true,pending=false;
    async function refresh(){
      if(operation.current||pending)return;
      pending=true;const stamp=epoch.current;
      try{
        if(cloudOwner.current&&!contextMatches(cloudOwner.current))cloudInvalid.current=true;
        if(cloudInvalid.current){await invokeNative('stop_local_mock');cloudOwner.current=null;cloudInvalid.current=false;}
        let next=await invokeNative('local_mock_status');
        if(!initialized.current){if(next){await invokeNative('stop_local_mock');next=null;}initialized.current=true;}
        if(alive&&stamp===epoch.current){setStatus(next);setReady(true);if(!next)cloudOwner.current=null;}
      }
      catch{if(alive&&stamp===epoch.current){setReady(false);setError('Cannot read or stop native mock server.');if(cloudInvalid.current)onNotice?.('Cloud mock stop failed; retrying. Stop the mock or exit PakPost.');}}
      finally{pending=false;}
    }
    void refresh();const timer=setInterval(refresh,1500);
    return()=>{alive=false;clearInterval(timer);};
  },[]);
  function chooseCollection(value){setCollectionId(value);setCloudCollection(null);setSelected({});setPaths({});setReviewed(false);}
  function chooseSource(value){setSource(value);chooseCollection('');setCloudBusy(false);setError('');}
  async function run(start){
    if(operation.current||!ready)return;
    operation.current=true;epoch.current++;setBusy(true);setError('');
    try{
      if(start){if(!reviewed)throw Error('Review selected response bodies before starting.');
        const config=buildLocalMockConfig({candidates,selected,paths,port,delayMs,allowedOrigin});
        const owner=source==='cloud'?{token,workspaceId}:null;
        if(owner&&(!contextMatches(owner)||cloudBusy||!cloudCollection))throw Error('Cloud workspace changed. Select the collection again.');
        cloudOwner.current=owner;
        const started=await invokeNative('start_local_mock',{config});
        if(owner&&(!contextMatches(owner)||cloudInvalid.current)){
          cloudInvalid.current=true;await invokeNative('stop_local_mock');cloudInvalid.current=false;cloudOwner.current=null;setStatus(null);
        }else setStatus(started);
        setReviewed(false);
      }else{await invokeNative('stop_local_mock');cloudOwner.current=null;cloudInvalid.current=false;setStatus(null);}
    }catch(e){setError(typeof e==='string'?e:e?.message||'Mock server operation failed.');}
    finally{operation.current=false;epoch.current++;setBusy(false);}
  }
  const count=candidates.filter(c=>c.examples.some(e=>e.id===selected[c.id])).length;
  return <section className="pp-mock-workbench" style={visible?undefined:{display:'none'}} aria-label="Local Mock Server">
    <div className="pp-mock-workbench-inner">
      <header className="pp-mock-header">
        <div><div className="pp-mock-eyebrow"><Server size={15}/> Desktop · Local</div><h1>Mock Server</h1><p>Serve saved response examples directly from this device.</p></div>
        <div className="pp-mock-header-actions">
          <span className="pp-mock-state" data-running={!!status&&ready} role="status"><i/>{!ready?'Checking status…':status?'Running':'Stopped'}</span>
          {status&&<button type="button" className="pp-mock-button pp-mock-stop" disabled={busy||!ready} onClick={()=>void run(false)}><Square size={14}/> {busy?'Stopping…':'Stop server'}</button>}
        </div>
      </header>
      {error&&<p role="alert" className="pp-mock-error">{error}</p>}
      {!ready?<div className="pp-mock-card" role="status">Waiting for native mock server status…</div>:status?<>
        <section className="pp-mock-card" aria-label="Running server">
          <div className="pp-mock-section-heading"><h2>Server address</h2><span>{cloudOwner.current?'Cloud snapshot · Loopback only':'Loopback only'}</span></div>
          <div className="pp-mock-address"><code>{status.baseUrl}</code><button type="button" className="pp-mock-button" onClick={()=>navigator.clipboard.writeText(status.baseUrl).catch(()=>setError('Clipboard unavailable. Copy the URL manually.'))}><Copy size={14}/> Copy URL</button></div>
          <div className="pp-mock-metrics"><div><small>Requests</small><strong>{status.requests}</strong></div><div><small>Matched</small><strong>{status.matched}</strong></div><div><small>Delay</small><strong>{status.delayMs} ms</strong></div></div>
          <p className="pp-mock-hint">CORS: {status.allowedOrigin||'disabled'} · Stops after one hour or when the app exits.</p>
        </section>
        <section className="pp-mock-card" aria-label="Running routes">
          <div className="pp-mock-section-heading"><h2>Active routes</h2><span>{status.routes.length} routes</span></div>
          <div className="pp-mock-running-routes"><table><thead><tr><th>Method</th><th>Path</th><th>Status</th></tr></thead><tbody>{status.routes.map(r=><tr key={`${r.method} ${r.path}`}><td><Method value={r.method}/></td><td><code>{r.path}</code></td><td><Status value={r.statusCode}/></td></tr>)}</tbody></table></div>
          <p className="pp-mock-hint">Running fixtures are a snapshot. Stop and start again to change responses. You can return to REST while the server runs.</p>
        </section>
      </>:<>
        <section className="pp-mock-card" aria-label="Mock configuration">
          <div className="pp-mock-section-heading"><h2>Configuration</h2><span>127.0.0.1 only</span></div>
          <div className="pp-mock-config-grid">
            <div className="pp-mock-field pp-mock-origin"><span>Collection source</span><RetroSelect ariaLabel="Mock collection source" disabled={busy} value={source} onChange={chooseSource} options={[{value:'local',label:'Local'},{value:'cloud',label:'Cloud',disabled:!token||!workspaceId}]}/>{source==='cloud'&&<small>{workspaceName||'Active workspace'} · Read-only snapshot · Served locally</small>}</div>
            <div className="pp-mock-field pp-mock-collection"><span>{source==='cloud'?'Cloud collection':'Local collection'}</span><RetroSelect ariaLabel="Mock collection" disabled={busy||cloudBusy} value={collectionId} onChange={chooseCollection} options={[{value:'',label:cloudBusy?'Loading…':'Choose collection'},...available.map(c=>({value:c.id,label:c.name}))]}/></div>
            <label className="pp-mock-field">Port<input type="number" min="1024" max="65535" placeholder="Automatic" value={port} disabled={busy} onChange={e=>setPort(e.target.value)}/></label>
            <label className="pp-mock-field">Response delay (ms)<input type="number" min="0" max="2000" value={delayMs} disabled={busy} onChange={e=>setDelayMs(e.target.value)}/></label>
            <label className="pp-mock-field pp-mock-origin">Allowed browser origin (optional)<input value={allowedOrigin} disabled={busy} placeholder="http://localhost:3000" onChange={e=>{setAllowedOrigin(e.target.value);setReviewed(false);}}/></label>
          </div>
          <p className="pp-mock-hint">Leave port blank for an automatic port. Leave origin blank to disable CORS.</p>
        </section>
        <section className="pp-mock-card" aria-label="Mock routes">
          <div className="pp-mock-section-heading"><h2>Routes & response examples</h2><span>{count} / {MOCK_MAX_ROUTES} selected</span></div>
          {!collection?<div className="pp-mock-empty"><Server size={24}/><strong>{cloudBusy?'Loading Cloud examples…':'Choose a collection'}</strong><span>Saved examples will appear here.</span></div>:!candidates.length?<div className="pp-mock-empty"><strong>No supported saved examples</strong><span>Save a text or JSON response example in REST first.</span></div>:
          <div className="pp-mock-route-list">
            {candidates.map(c=>{const example=c.examples.find(e=>e.id===selected[c.id]);return <article className="pp-mock-route" key={c.id}>
              <div className="pp-mock-route-grid">
                <div className="pp-mock-route-title"><Method value={c.method}/><span title={c.name}>{c.name}</span></div>
                <div className="pp-mock-field"><span>Response example</span><RetroSelect disabled={busy} ariaLabel={`Mock example for ${c.name}`} value={selected[c.id]||''} onChange={v=>{setSelected(old=>({...old,[c.id]:v}));setReviewed(false);}} options={[{value:'',label:'Do not serve'},...c.examples.map(e=>({value:e.id,label:`${e.statusCode} · ${e.name}`}))]}/></div>
                {example&&<label className="pp-mock-field">Route path<input aria-label={`Mock path for ${c.name}`} disabled={busy} value={paths[c.id]??c.path} placeholder="/api/resource" onChange={e=>{setPaths(old=>({...old,[c.id]:e.target.value}));setReviewed(false);}}/></label>}
              </div>
              {example&&<details className="pp-mock-preview"><summary>Review response <Status value={example.statusCode}/></summary><pre>{example.body}</pre></details>}
            </article>;})}
          </div>}
        </section>
        <section className="pp-mock-card pp-mock-review" aria-label="Review and start">
          <h2>Review and start</h2>
          <p className="pp-mock-hint">Any local process can read served fixtures. Do not serve tokens, customer data or other sensitive responses. No cookie or arbitrary example headers are replayed.</p>
          <div className="pp-mock-review-actions"><label><input type="checkbox" disabled={busy} checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> I reviewed the selected response bodies and allowed origin.</label><button type="button" className="pp-mock-button pp-mock-start" disabled={busy||cloudBusy||!reviewed||!count||count>MOCK_MAX_ROUTES} onClick={()=>void run(true)}><Play size={15}/> {busy?'Starting…':`Start mock (${count})`}</button></div>
        </section>
      </>}
    </div>
  </section>;
}
export default LocalMockControls;
