import { renameActionError } from '../services/renameValidation.js';
import {removeCloudExamples} from '../services/cloudExampleSelection.js';

/** Collection and saved-request dialog mutations (Local and Cloud). */
export function createCollectionDialogActions({
  actionDialog, actionName, activeTabRef, adoptSavedRevision, api, collections,
  decodeStoredHeaders, doAction, draftsRef, encodeStoredHeaders, getMessage,
  localCollections, openTabs, renameSavedExample, requestFingerprint,
  savedRequests, selectedCol, selectedWs, setActionDialog, setCollections,
  setNotice, setOpenTabs, setResponseExamples, setSavedRequests, setSelectedCol,
  setWorkspaceRequestLists, snapshot, token, updateLocal, workspaceCollectionKey,
  workspaceRequestLists,
}) {
  async function executeActionDialog(e){
      e.preventDefault();if(!actionDialog)return;
      const {scope,action,collectionId,requestId,folderPath}=actionDialog;
      const name=actionName.trim();
      if(action.startsWith('rename')&&renameActionError(actionDialog,name,{collections,localCollections,workspaceRequestLists,selectedWs,workspaceCollectionKey}))return;
      if(action==='renameExample'){
        const success=await doAction(async()=>{
          await renameSavedExample(actionDialog,name);
          setNotice(`Renamed example to ${name}`);
        });
        if(success)setActionDialog(null);
        return;
      }
      if(scope==='local')updateLocal({type:action,collectionId,requestId,folderPath,name});
      else { const success=await doAction(async()=>{
        const base=`/api/workspaces/${selectedWs}/collections/${collectionId}`;
        if(action==='renameCollection'){
          await api(base,'PUT',{name},token);setCollections(await api(`/api/workspaces/${selectedWs}/collections`,'GET',undefined,token));
        }else if(action==='deleteCollection'){
          await api(base,'DELETE',undefined,token);setCollections(old=>old.filter(c=>c.id!==collectionId));
          setOpenTabs(ts=>ts.map(t=>t.source?.scope==='workspace'&&t.source.collectionId===collectionId&&t.source.workspaceId===selectedWs?{...t,source:null}:t));
          if(selectedCol===collectionId)setSelectedCol('');
        }else if(action==='renameRequest'){
          const item=(workspaceRequestLists[workspaceCollectionKey(selectedWs,collectionId)]||savedRequests).find(x=>x.id===requestId);if(!item)return;
          const original=item.isIndex
            ?await api(`${base}/requests/${requestId}`,'GET',undefined,token)
            :item;
          const saved=await api(`${base}/requests/${requestId}`,'PUT',{...original,name},token);
          adoptSavedRevision(saved);
          setSavedRequests(old=>old.map(x=>x.id===requestId?saved:x));
          setWorkspaceRequestLists(old=>({...old,[workspaceCollectionKey(selectedWs,collectionId)]:(old[workspaceCollectionKey(selectedWs,collectionId)]||[]).map(x=>x.id===requestId?saved:x)}));
          setOpenTabs(ts=>ts.map(t=>t.source?.scope==='workspace'&&t.source.requestId===requestId?{...t,name,savedName:name,source:{...t.source,revision:saved.revision},savedFingerprint:requestFingerprint(t.id===activeTabRef.current?snapshot():draftsRef.current[t.id],name)}:t));
        }else if(action==='deleteRequest'){
          await api(`${base}/requests/${requestId}`,'DELETE',undefined,token);
          setOpenTabs(ts=>ts.map(t=>t.source?.scope==='workspace'&&t.source.requestId===requestId?{...t,source:null}:t));
          setSavedRequests(old=>old.filter(x=>x.id!==requestId));
          setWorkspaceRequestLists(old=>({...old,[workspaceCollectionKey(selectedWs,collectionId)]:(old[workspaceCollectionKey(selectedWs,collectionId)]||[]).filter(x=>x.id!==requestId)}));
        }else if(action==='deleteExample'){
          const original=await api(`${base}/requests/${requestId}`,'GET',undefined,token);
          if(!original)throw Error('Saved request not found');
          const metadata=decodeStoredHeaders(original.headersJson);
          const ids=actionDialog.exampleIds||[actionDialog.exampleId];
          const examples=removeCloudExamples(metadata.responseExamples,ids);
          const saved=await api(`${base}/requests/${requestId}`,'PUT',{
            ...original,headersJson:encodeStoredHeaders(metadata.headers,metadata.params,metadata.documentation,examples,metadata.auth)
          },token);
          adoptSavedRevision(saved);
          const key=workspaceCollectionKey(selectedWs,collectionId);
          setWorkspaceRequestLists(old=>Object.prototype.hasOwnProperty.call(old,key)?{...old,[key]:old[key].map(req=>req.id===requestId?saved:req)}:old);
          if(selectedCol===collectionId)setSavedRequests(old=>old.map(req=>req.id===requestId?saved:req));
          window.dispatchEvent(new CustomEvent('pakpost:cloud-paged-refresh',{detail:{workspaceId:selectedWs,collectionId}}));
          const affected=openTabs.filter(tab=>tab.source?.scope==='workspace'&&tab.source.workspaceId===selectedWs&&tab.source.collectionId===collectionId&&tab.source.requestId===requestId);
          for(const tab of affected){
            const previous=tab.id===activeTabRef.current?snapshot():draftsRef.current[tab.id];
            if(!previous)continue;
            const kept=(previous.responseExamples||[]).filter(example=>!ids.includes(example.id));
            draftsRef.current[tab.id]={...previous,responseExamples:kept};
            if(tab.id===activeTabRef.current)setResponseExamples(kept);
          }
        }
      }); if(!success)return; }
      setActionDialog(null);
    }  return { executeActionDialog };
}
