import {serializeExportDocument,exportDocumentMime} from '../../import-export/services/exportDocument.js';
import React, {useEffect,useRef,useState} from 'react';
import {Check,ClipboardPaste,Copy,Download,FileJson,FileUp,Import,ShieldAlert,Upload} from 'lucide-react';
import {GENERATORS,generateCode} from '../services/requestTools';
import {TextEditor} from './Editors';
import {RetroSelect} from '../../../components/ui/RetroSelect';
import {createSessionExport} from '../../import-export/services/sessionFormats.js';
import {exportCollectionByFormat} from '../../import-export/services/exportFormats';
import {ImportDestinationPicker} from '../../../components/ui/ImportDestinationPicker';
import {defaultStorageScope,allowedStorageScope,STORAGE_WORKSPACE} from '../../import-export/services/storageScope.js';

import {prepareCollectionImport} from '../../import-export/services/smartCollectionImport.js';
import {createSmartExport} from '../../import-export/services/smartExport.js';
import {EncryptedBackupControls} from './EncryptedBackupControls.jsx';
import {exportFileName} from '../../import-export/services/exportFormats.js';

const IMPORT_PLACEHOLDER = String.raw`curl -X POST https://postman-echo.com/post \
  -H "Content-Type: application/json" \
  -d '{"hello":"world"}'`;

function saveJSON(data,filename){
  const blob=new Blob([serializeExportDocument(data,filename)],{type:exportDocumentMime(filename)});
  const href=URL.createObjectURL(blob);const a=document.createElement('a');a.href=href;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
}

export function CodeSidebar({request,buildResolved,theme='dark',generatorOptions=GENERATORS,generate=generateCode,allowResolve=true}){
  const [selectedLanguage,setLanguage]=useState(generatorOptions[0][0]);const [resolve,setResolve]=useState(false);const [secrets,setSecrets]=useState(false);const [copied,setCopied]=useState(false);
  const language=generatorOptions.some(([id])=>id===selectedLanguage)?selectedLanguage:generatorOptions[0][0];
  let code='',error='';
  try{code=generate(allowResolve&&resolve?buildResolved(secrets):request,language)}catch(e){error=e.message}
  async function onCopy(){try{await navigator.clipboard.writeText(code);setCopied(true);setTimeout(()=>setCopied(false),1600)}catch{/* Browser requires HTTPS or permission. */}}
  return <div className="pp-side-tool">
    <p className="pp-side-hint">Generate code for the active request. Choose a language and copy the snippet.</p>
    <div className="pp-side-field">Language<RetroSelect ariaLabel="Code generator language" value={language} onChange={setLanguage} options={generatorOptions.map(([value,label])=>({value,label}))}/></div>
    {allowResolve?<><label className="pp-side-check"><input type="checkbox" checked={resolve} onChange={e=>setResolve(e.target.checked)}/> Resolve variables</label>
    <label className="pp-side-check"><input type="checkbox" disabled={!resolve} checked={secrets} onChange={e=>setSecrets(e.target.checked)}/> Include secret values</label>
    {secrets&&<p className="pp-side-alert"><ShieldAlert size={14}/> This snippet may contain credentials. Review before sharing.</p>}</>:<p className="pp-side-hint">Variable references are not resolved; literal header and bearer credentials are omitted. Review URL paths and payloads for sensitive values before copying.</p>}
    <div className="pp-side-code-toolbar"><span>{language.toUpperCase()} · preview</span><button disabled={!!error} onClick={onCopy}>{copied?<Check size={13}/>:<Copy size={13}/>} {copied?'Copied':'Copy'}</button></div>
    {error?<p className="pp-side-alert">{error}</p>:<div className="pp-side-code pp-highlighted-code" aria-label="Generated request code"><TextEditor value={code} readOnly lint={false} theme={theme} lang={language==='curl'?'shell':language==='fetch'||language==='axios'?'javascript':language} minHeight="0px" lineNumbers={false}/></div>}
  </div>;
}

export function ImportExportSidebar({requests,environments,localCollections=[],onImport,onMessage,theme='dark',authenticated=false,workspaceName='',onLogin,canEditCloud=false,canEditEnvironments=false,cloudCollections=[],cloudEnvironments=[],onCloudExport}){
  const [text,setText]=useState(''),[files,setFiles]=useState([]),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[includeSecrets,setIncludeSecrets]=useState(false);
  const [exportFormat,setExportFormat]=useState('postman'),[selected,setSelected]=useState([]);
  const [encryptedRestore,setEncryptedRestore]=useState(false);
  const [destination,setDestination]=useState(()=>defaultStorageScope(authenticated&&(canEditCloud||canEditEnvironments)));
  useEffect(()=>setDestination(defaultStorageScope(authenticated&&(canEditCloud||canEditEnvironments))),[authenticated,canEditCloud,canEditEnvironments]);
  const importDestination=encryptedRestore?'local':allowedStorageScope(authenticated&&(canEditCloud||canEditEnvironments),destination);
  const fileInput=useRef(null),importLock=useRef(false);
  useEffect(()=>{
    let cancelled=false;setPreview(null);
    const input=files.length?files:text.trim()?[new File([text],'Pasted document.txt',{type:'text/plain'})]:[];
    if(!input.length)return;
    prepareCollectionImport(input,importDestination,{allowEnvironments:true,allowSession:true}).then(result=>{if(!cancelled)setPreview({files,text,destination:importDestination,result});},error=>{if(!cancelled)setPreview({files,text,destination:importDestination,error:error.message});});
    return ()=>{cancelled=true;};
  },[files,text,importDestination]);
  const current=preview?.files===files&&preview?.text===text&&preview?.destination===importDestination?preview:null;
  const summary=current?.result;
  const permissionError=summary&&importDestination===STORAGE_WORKSPACE?((summary.totalCollections&&!canEditCloud)?'Your role cannot import Cloud collections.':(summary.totalEnvironments&&!canEditEnvironments)?'Your role cannot import Cloud environments.':summary.parsed.kind==='pakpost'?'Restore session backups to Local.':''):'';
  function chooseFiles(input){if(importLock.current)return;setEncryptedRestore(false);setText('');setFiles(Array.from(input||[]));}
  function restoreEncrypted(file){if(importLock.current)throw Error('Wait until the active import completes.');setEncryptedRestore(true);setDestination('local');setText('');setFiles([file]);}
  async function doImport(){
    if(!summary||permissionError||importLock.current)return;
    importLock.current=true;setBusy(true);
    try{const message=await onImport(summary.parsed,importDestination);onMessage(message||'Import complete');setText('');setFiles([]);setEncryptedRestore(false);}
    catch(err){onMessage('Import failed: '+err.message);}
    finally{importLock.current=false;setBusy(false);}
  }
  const exportItems=[...localCollections.map(c=>({id:'c:'+c.id,label:c.name,kind:'collection',value:c})),...environments.map(e=>({id:'e:'+e.id,label:e.name,kind:'environment',value:e}))];
  const picked=exportItems.filter(item=>selected.includes(item.id));
  const buildSelection=(nativeEnvironmentZip=false)=>createSmartExport({nativeEnvironmentZip,collections:picked.filter(i=>i.kind==='collection').map(i=>i.value),environments:picked.filter(i=>i.kind==='environment').map(i=>i.value),format:exportFormat,includeSecrets});
  function downloadSelection(){
    try{const {filename,blob}=buildSelection();const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(href),1500);}
    catch(err){onMessage('Export failed: '+err.message);}
  }
  return <div className="pp-side-tool pp-exchange-panel">
    <div className="pp-side-section-title">IMPORT</div>
    <p className="pp-side-hint">Preview collections and environments together. Postman, OpenAPI, Insomnia v4, Bruno JSON, cURL and ZIP.</p>
    <ImportDestinationPicker authenticated={authenticated} allowCloud={!encryptedRestore&&(canEditCloud||canEditEnvironments)} workspaceName={workspaceName} value={importDestination} onChange={v=>{if(!busy&&!encryptedRestore)setDestination(v);}} onLogin={onLogin}/>
    <div className="pp-import-text pp-highlighted-import" aria-label="Paste cURL or JSON export"><TextEditor value={text} onChange={v=>{if(!busy){setEncryptedRestore(false);setFiles([]);setText(v);}}} theme={theme} lint={false} lang={text.length>80000?'text':/^[\s]*[\[{]/.test(text)?'json':'shell'} minHeight="0px" placeholder={IMPORT_PLACEHOLDER}/></div>
    <label className="pp-collection-file-picker" onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect=busy?'none':'copy';}}} onDrop={e=>{e.preventDefault();chooseFiles(e.dataTransfer.files);}}><Upload size={14}/><span>{files.length?`${files.length} files selected`:'Choose or drop files'}</span><input ref={fileInput} type="file" multiple disabled={busy} accept=".json,.yaml,.yml,.bru,.txt,.sh,.curl,.zip,application/json,text/plain,application/zip" onChange={e=>{chooseFiles(e.target.files);e.target.value='';}}/></label>
    {(files.length>0||text.trim())&&!current&&<p role="status">Checking files…</p>}
    {(current?.error||permissionError)&&<p role="alert" className="pp-env-error">{current?.error||permissionError}</p>}
    {summary&&<section aria-label="Import preview"><strong>{summary.totalCollections} collections · {summary.totalRequests} requests · {summary.totalEnvironments} environments</strong><div style={{maxHeight:150,overflow:'auto'}}>{summary.report.map((item,i)=><div key={i} style={{overflowWrap:'anywhere'}}><small>{item.name} — {item.format} · {item.requests} requests · {item.environments} environments</small>{item.warning&&<p className="pp-side-hint">{item.warning}</p>}</div>)}</div><small>Cloud environments and collections are separate writes; a server failure may leave a partial import.</small></section>}
    <div className="pp-side-actions"><button onClick={doImport} disabled={!summary||!!permissionError||busy}><ClipboardPaste size={14}/> {busy?'Importing…':'Import preview'}</button><button disabled={busy} onClick={()=>{setFiles([]);setText('');setEncryptedRestore(false);}}>Clear</button></div>
    <div className="pp-side-divider"/><div className="pp-side-section-title">EXPORT</div>
    <label className="pp-side-check"><input type="checkbox" checked={includeSecrets} onChange={e=>setIncludeSecrets(e.target.checked)}/> Include known sensitive values</label>
    <p className="pp-side-hint">Review body, URLs, scripts and examples for embedded credentials even with secret export disabled.</p>
    {includeSecrets&&<p className="pp-side-alert"><ShieldAlert size={14}/> Keep exported files private.</p>}
    <div className="pp-side-field">Export format<RetroSelect ariaLabel="Export format" value={exportFormat} onChange={setExportFormat} options={[{value:'postman',label:'Postman JSON'},{value:'openapi',label:'OpenAPI 3.1 JSON'},{value:'insomnia',label:'Insomnia v4 JSON'},{value:'insomnia5',label:'Insomnia v5 YAML'},{value:'bruno',label:'Bruno JSON'},{value:'bruno-native',label:'Bruno Native ZIP / .bru'},{value:'hoppscotch',label:'Hoppscotch JSON'}]}/></div>
    {exportFormat==='bruno-native'&&<p className="pp-side-hint">Select one collection and optional environments. Native scripts are preserved, but script APIs, declarative variables, file references and inherited settings need review. Native secret variables export names only unless sensitive values are explicitly included.</p>}
    {exportFormat==='bruno'&&<p className="pp-side-hint">Bruno script source is preserved without dialect conversion; collection variables and saved response examples are not translated. File references and unsupported auth modes are rejected.</p>}
    {exportFormat==='hoppscotch'&&<p className="pp-side-hint">Native Hoppscotch collections and environments. Scripts, file bytes and binary responses are omitted. Legacy examples retain their response with an original-request-unavailable placeholder; review export notes before sending.</p>}
    <div className="pp-side-actions"><button onClick={()=>setSelected(exportItems.map(i=>i.id))}>Select all Local</button><button onClick={()=>setSelected([])}>Clear</button></div>
    <div style={{maxHeight:200,overflow:'auto'}}>{exportItems.map(i=><label className="pp-side-check" key={i.id}><input type="checkbox" checked={selected.includes(i.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,i.id]:old.filter(id=>id!==i.id))}/>{i.label} · {i.kind}</label>)}</div>
    <div className="pp-export-buttons"><button disabled={!picked.length} onClick={downloadSelection}><Download size={15}/><span><strong>Export selected ({picked.length})</strong><small>{exportFormat==='bruno-native'?(picked.length===1&&picked[0].kind==='environment'?'Native .bru':'Native ZIP'):picked.length>1?'Mixed ZIP':exportFormat==='insomnia5'?'Single YAML':'Single JSON'}</small></span></button>
    <button onClick={()=>saveJSON(createSessionExport(requests,environments,{includeSecrets}),'pakpost-session.json')}><Download size={15}/><span><strong>Pakpost session</strong><small>Open tabs and Local environments</small></span></button>
    <button onClick={()=>{try{if(exportFormat==='bruno-native'){const {filename,blob}=createSmartExport({collections:[{name:'Pakpost open tabs',requests}],format:exportFormat,includeSecrets});const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(href),1500);}else saveJSON(exportCollectionByFormat(requests,{name:'Pakpost open tabs',format:exportFormat,includeSecrets}),exportFileName('pakpost-open-tabs',exportFormat));}catch(err){onMessage(err.message);}}}><FileJson size={15}/><span><strong>Export open tabs</strong></span></button></div>
    <EncryptedBackupControls disabled={busy} hasSelection={picked.length>0} includeSecrets={includeSecrets} buildSelection={()=>buildSelection(true)} onRestore={restoreEncrypted}/>
    {authenticated&&onCloudExport&&<><div className="pp-side-divider"/><div className="pp-side-section-title">CLOUD EXPORT</div><p className="pp-side-hint">Export one Cloud collection or loaded environment using the existing authorized export dialog.</p><div style={{maxHeight:160,overflow:'auto'}}>{cloudCollections.map(c=><button className="pp-link-row" key={c.id} onClick={()=>onCloudExport({kind:'collection',scope:'workspace',collectionId:c.id,name:c.name})}>{c.name} · collection</button>)}{cloudEnvironments.map(e=><button className="pp-link-row" key={e.id} onClick={()=>onCloudExport({kind:'environment',environment:e,name:e.name})}>{e.name} · environment</button>)}</div></>}
  </div>;
}
