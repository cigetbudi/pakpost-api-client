import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import {api} from '../../../services/httpClient.js';
import {folderPathForId} from '../services/cloudFolderTree.js';

export function CloudBulkMoveDialog({workspaceId,collectionId,token,requestIds,collections,folders,onMove,onClose}){
  const [targetCollectionId,setTargetCollectionId]=useState(collectionId),[targetFolderId,setTargetFolderId]=useState('');
  const [destination,setDestination]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    if(targetCollectionId===collectionId)return;
    let active=true;const target=targetCollectionId;
    setDestination(null);setError('');
    api(`/api/workspaces/${workspaceId}/collections/${target}/folders`,'GET',undefined,token)
      .then(rows=>{if(active)setDestination({id:target,rows:Array.isArray(rows)?rows:[]});})
      .catch(()=>{if(active)setError('Unable to load destination folders.');});
    return()=>{active=false;};
  },[workspaceId,collectionId,targetCollectionId,token]);
  const targetRows=targetCollectionId===collectionId?folders:destination?.id===targetCollectionId?destination.rows:null;
  return createPortal(<Dialog title="Move Cloud requests" subtitle="Each request is moved through the server. If a move fails, completed moves remain saved." onClose={()=>!busy&&onClose()}>
    <form className="pp-folder-move-form" onSubmit={async e=>{
      e.preventDefault();if(busy||!targetRows)return;
      setBusy(true);setError('');
      try{await onMove({workspaceId,collectionId,requestIds,targetCollectionId,targetFolderId:targetFolderId||null});}
      catch(err){setError(err.message||'Move failed');setBusy(false);}
    }}>
      <p>{requestIds.length} requests selected.</p>
      <label>Destination collection<select aria-label="Bulk Cloud destination collection" disabled={busy} value={targetCollectionId} onChange={e=>{setTargetCollectionId(e.target.value);setTargetFolderId('');setError('');}}>
        {collections.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Destination folder<select aria-label="Bulk Cloud destination folder" disabled={busy||!targetRows} value={targetFolderId} onChange={e=>setTargetFolderId(e.target.value)}>
        <option value="">Collection root</option>
        {(targetRows||[]).map(folder=>{try{return <option key={folder.id} value={folder.id}>{folderPathForId(targetRows,folder.id).join(' / ')}</option>;}catch{return null;}})}
      </select></label>
      {!targetRows&&!error&&<p>Loading destination folders…</p>}
      {!!error&&<p role="alert" className="pp-env-error">{error}</p>}
      <div className="pp-action-dialog-buttons"><button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" disabled={busy||!targetRows} className="pp-modal-submit">{busy?'Moving…':'Move selected'}</button></div>
    </form>
  </Dialog>,document.body);
}
