import {useEffect,useState} from 'react';
import {prepareCollectionImport,importFileList} from '../../import-export/services/smartCollectionImport.js';
import {LoadingButton} from '../../../components/ui/AsyncFeedback.jsx';
import {renameActionError} from '../../collections/services/renameValidation.js';
import {workspaceCollectionKey} from '../../collections/services/collectionExpansion.js';
// Only renders its dialogs. Mutation and permission checks remain owned by Workbench.
export function RequestStorageDialogs(props) {
  const { Dialog, FileUp, ImportDestinationPicker, RetroSelect, Save, actionDialog, actionName, activeWorkspace, busyAction, canEditCloud, collectionImportBusy, collectionImportDestination, collectionImportError, collectionImportFile, collectionImportOpen, executeActionDialog, localCollections, saveCollection, saveCols, saveLocalCollection, saveName, saveOpen, saveRequest, saveScope, saveWs, setActionDialog, setActionName, setAuthMode, setAuthOpen, setCollectionImportDestination, setCollectionImportError, setCollectionImportFile, setCollectionImportOpen, setSaveCollection, setSaveLocalCollection, setSaveName, setSaveOpen, setSaveScope, setSaveWs, submitCollectionImport, token, workspaces, collections, workspaceRequestLists, selectedWs } = props;
  const renameError=renameActionError(actionDialog,actionName,{collections,localCollections,workspaceRequestLists,selectedWs,workspaceCollectionKey});
  const [preview,setPreview]=useState(null);
  useEffect(()=>{
    let cancelled=false;
    setPreview(null);
    if(!collectionImportOpen||!collectionImportFile)return;
    prepareCollectionImport(collectionImportFile,collectionImportDestination).then(result=>{
      if(!cancelled){const {parsed,...summary}=result;setPreview({files:collectionImportFile,destination:collectionImportDestination,result:summary});}
    },error=>{if(!cancelled)setPreview({files:collectionImportFile,destination:collectionImportDestination,error:error.message});});
    return ()=>{cancelled=true;};
  },[collectionImportOpen,collectionImportFile,collectionImportDestination]);
  const currentPreview=preview?.files===collectionImportFile&&preview?.destination===collectionImportDestination?preview:null;
  const files=importFileList(collectionImportFile);
  function chooseImportFiles(value){
    if(collectionImportBusy)return;
    const next=Array.from(value||[]);
    if(!next.length)return;
    setCollectionImportError('');setCollectionImportFile(next);
  }
  return <>
    {saveOpen && <Dialog title="Save as new request" subtitle="Keep an independent copy in a local collection or a signed-in workspace." onClose={()=>setSaveOpen(false)}><form className="modal-form" onSubmit={saveRequest}>
      <label>Request name<input autoFocus required maxLength={120} value={saveName} onChange={e=>setSaveName(e.target.value)}/></label>
      <div className="pp-modal-select-label"><span>Destination</span><RetroSelect ariaLabel="Save scope" value={saveScope} onChange={setSaveScope} options={[{value:'local',label:'Local browser'},...(token&&canEditCloud?[{value:'workspace',label:'Workspace · Neon'}]:[])]}/></div>
      {saveScope==='local'?<div className="pp-modal-select-label"><span>Local collection</span><RetroSelect ariaLabel="Local collection" value={saveLocalCollection} onChange={setSaveLocalCollection} options={localCollections.map(c=>({value:c.id,label:c.name}))}/></div>:
        <><div className="pp-modal-select-label"><span>Workspace</span><RetroSelect ariaLabel="Save workspace" value={saveWs} onChange={setSaveWs} options={workspaces.map(w=>({value:w.id,label:w.name}))}/></div><div className="pp-modal-select-label"><span>Collection</span><RetroSelect ariaLabel="Save collection" value={saveCollection} onChange={setSaveCollection} options={saveCols.map(c=>({value:c.id,label:c.name}))}/></div></>}
      {!(saveScope==='local'?localCollections.length:saveCols.length)&&<div className="form-error">Create a collection first.</div>}
      <LoadingButton className="pp-modal-submit" type="submit" loading={busyAction} loadingLabel="Saving…" disabled={!(saveScope==='local'?saveLocalCollection:saveCollection)}><Save size={16}/> Save new request</LoadingButton>
    </form></Dialog>}
    {collectionImportOpen&&<Dialog title="Import collection" subtitle="Preview Postman, OpenAPI, Insomnia v4, Bruno JSON, cURL or ZIP files before importing." onClose={()=>{if(!collectionImportBusy)setCollectionImportOpen(false)}}>
      <div className="pp-collection-import-dialog">
        <ImportDestinationPicker authenticated={!!token} allowCloud={canEditCloud} workspaceName={activeWorkspace?.name||''} value={collectionImportDestination} onChange={value=>{if(!collectionImportBusy){setCollectionImportError('');setCollectionImportDestination(value);}}} onLogin={()=>{setCollectionImportOpen(false);setAuthMode('login');setAuthOpen(true);}}/>
        <label className="pp-collection-file-picker" onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect=collectionImportBusy?'none':'copy';}}} onDrop={e=>{e.preventDefault();e.stopPropagation();chooseImportFiles(e.dataTransfer.files);}}><FileUp size={17}/><span>{files.length===1?files[0].name:files.length?`${files.length} files selected`:'Choose or drop collection files'}</span><input type="file" multiple disabled={collectionImportBusy} accept=".yaml,.yml,.json,.txt,.curl,.sh,.zip,application/json,text/plain,application/zip" onChange={e=>{chooseImportFiles(e.target.files);e.target.value='';}}/></label>
        {files.length>0&&!currentPreview&&<p role="status">Checking files…</p>}
        {currentPreview?.error&&<p role="alert" className="pp-env-error">{currentPreview.error}</p>}
        {currentPreview?.result&&<section aria-label="Import preview" style={{display:'grid',gap:8,minWidth:0}}>
          <strong>{currentPreview.result.totalCollections} collections · {currentPreview.result.totalRequests} requests · {currentPreview.result.totalEnvironments} environments</strong>
          <div style={{maxHeight:180,overflow:'auto',display:'grid',gap:8}}>{currentPreview.result.report.map((item,index)=><div key={index} style={{overflowWrap:'anywhere',fontSize:12}}><strong>{item.name}</strong><div>{item.format} · {item.requests} requests · {item.collections} collections</div><div style={{opacity:.8}}>{item.warning}</div></div>)}</div>
          <small>Review imported scripts and credentials before sending requests. No script runs during import. Cloud environments are imported separately from collections.</small>
        </section>}
        {collectionImportError&&<p role="alert" className="pp-env-error">{collectionImportError}</p>}
        <div className="pp-collection-import-actions"><button type="button" disabled={collectionImportBusy} onClick={()=>setCollectionImportOpen(false)}>Cancel</button><LoadingButton type="button" className="pp-env-primary" disabled={!currentPreview?.result} loading={collectionImportBusy} loadingLabel="Importing…" onClick={submitCollectionImport}><FileUp size={15}/>Import collection</LoadingButton></div>
      </div>
    </Dialog>}
    {actionDialog&&<Dialog title={{renameCollection:'Rename collection',renameRequest:'Rename request',renameFolder:'Rename folder',deleteCollection:'Delete collection',deleteRequest:'Delete request',deleteFolder:'Delete folder',renameExample:'Rename example',deleteExample:'Delete example'}[actionDialog.action]||'Manage collection'} subtitle={actionDialog.action.startsWith('delete')?'This action cannot be undone. Open tabs will not be closed.':'Changes will be reflected in Collections.'} onClose={()=>setActionDialog(null)}>
      <form className="modal-form" onSubmit={executeActionDialog} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setActionDialog(null);}}}>
        {actionDialog.action.startsWith('rename')?<label>Name<input autoFocus required aria-invalid={!!renameError} maxLength={actionDialog.action==='renameExample'?140:120} value={actionName} onChange={e=>setActionName(e.target.value)}/>{renameError&&<span role="status" className="pp-rename-validation">{renameError}</span>}</label>:<p>Delete <strong>{actionDialog.name}</strong>?</p>}
        <div className="pp-action-dialog-buttons"><button type="button" onClick={()=>setActionDialog(null)}>Cancel</button><button autoFocus={actionDialog.action.startsWith('delete')} type="submit" disabled={busyAction||!!renameError} className={actionDialog.action.startsWith('delete')?'pp-modal-submit pp-destructive-confirm':'pp-modal-submit'}>{actionDialog.action.startsWith('delete')?'Delete':'Rename'}</button></div>
      </form>
    </Dialog>}
  </>;
}
