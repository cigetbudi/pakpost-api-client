import {folderPathForId} from '../../collections/services/cloudFolderTree.js';
import {selectFolderExport} from '../../collections/services/folderExport.js';
import {prepareEnvironmentFiles,summarizeEnvironmentFileFailures} from '../services/environmentFileBatch.js';
// Feature controller. Actions execute with the current Workbench context supplied
// by App; no global state, persistence middleware or extra network requests.
export function createEnvironmentActions(dependencies) {
  const {
    STORAGE_WORKSPACE, allowedStorageScope, api, currentEnvironments, documentation, downloadJson, envScope,
    exportChoice, exportFormat, exportIncludeSecrets, getMessage, importPreparedEnvironments, isSensitiveVariable, localCollections,
    parseEnvironmentDocument, readSavedCollectionVariables, rememberSessionValues, selectedWs, setActiveEnvId, setCreatingLocalCollection, setExportChoice,
    setExportFormat, setExportIncludeSecrets, setLocalEnvironments, setNotice, setStorageScope, setWorkspaceEnvironments, token,
    workspaceCollectionDocs, workspaceDocKey, workspaceDraft,
  } = dependencies;
  function updateStorageScope(scope){
    setStorageScope(allowedStorageScope(!!token,scope));
    // Keep each context's selection while switching Local, Cloud and workspaces.
    setCreatingLocalCollection(false);
  }
  async function importEnvironmentFile(files,requestedDestination){
    const destination=allowedStorageScope(!!token,requestedDestination);
    const {environments,accepted,failed}=await prepareEnvironmentFiles(files,{
      parseDocument:parseEnvironmentDocument,
      parseYaml:async source=>{const {parseInsomniaYaml}=await import('../../import-export/services/insomniaYaml.js');return parseInsomniaYaml(source);}
    });
    const skipped=failed.length?summarizeEnvironmentFileFailures(failed):'';
    if(!environments.length)throw Error(skipped||'No supported environments found.');
    // Persist one batch so duplicate names are resolved against the destination
    // and against every selected file, not a stale Local state snapshot.
    let count;
    try{count=await importPreparedEnvironments(environments,destination);}
    catch(error){throw Error(`${getMessage(error)}${destination===STORAGE_WORKSPACE?' Refresh Cloud before retrying to avoid duplicates.':''}${skipped?' '+skipped:''}`);}
    setNotice(`Imported ${count} environment(s) from ${accepted} file(s) into ${destination===STORAGE_WORKSPACE?'Cloud Storage':'Local · Browser'}.${skipped?' '+skipped:''}`);
  }
  async function createEnvironment(name){
    if(envScope==='workspace'){
      if(!selectedWs||!token)throw new Error('Sign in and choose a workspace');
      const env=await api(`/api/workspaces/${selectedWs}/environments`,'POST',{name},token);
      setWorkspaceEnvironments(v=>[...v,env]);setActiveEnvId(env.id);return env;
    }else{const env={id:crypto.randomUUID(),name,variables:[]};setLocalEnvironments(v=>[...v,env]);setActiveEnvId(env.id);return env;}
  }
  async function duplicateEnvironment(source){
    let nextName=`${source.name} (copy)`;let sequence=2;
    while(currentEnvironments.some(x=>x.name.toLowerCase()===nextName.toLowerCase()))nextName=`${source.name} (copy ${sequence++})`;
    const created=await createEnvironment(nextName);
    // A failed update is not silently treated as a successful duplicate.
    await persistEnvironment({...created,name:nextName,variables:(source.variables||[]).map(v=>({...v}))});
    setNotice(`Duplicated ${source.name}`);
    return created;
  }
  function openExportChoice(choice){
    setExportFormat('postman');setExportIncludeSecrets(false);setExportChoice(choice);
  }
  async function confirmExport(){
    if(!exportChoice)return;
    try{
      // Export formats (Postman/OpenAPI/Insomnia) are not required to open
      // PakPost or send a request; load the converters only when exporting.
      const {exportCollectionByFormat,exportEnvironmentByFormat,exportFileName}=await import('../../import-export/services/exportFormats.js');
      const {kind,scope,collectionId,environment,name,folderPath,folderId}=exportChoice;
      if(kind==='environment'){
        if(exportFormat==='bruno-native'){
          const {createSmartExport,downloadSmartExport}=await import('../../import-export/services/smartExport.js');
          downloadSmartExport(createSmartExport({environments:[environment],format:exportFormat,includeSecrets:exportIncludeSecrets}));
        }else downloadJson(exportEnvironmentByFormat(environment,{format:exportFormat,includeSecrets:exportIncludeSecrets}),exportFileName(name,exportFormat,'environment'));
      }else{
        let drafts,localCollection=null;
        if(scope==='local'){
          localCollection=localCollections.find(c=>c.id===collectionId);
          if(!localCollection)throw new Error('Collection no longer exists');
          if(folderPath?.length)localCollection=selectFolderExport(localCollection,folderPath);
          drafts=localCollection.requests||[];
        }else{
          const list=await api(`/api/workspaces/${selectedWs}/collections/${collectionId}/requests`,'GET',undefined,token);
          const folders=await api(`/api/workspaces/${selectedWs}/collections/${collectionId}/folders`,'GET',undefined,token);
          drafts=list.map(r=>({...workspaceDraft(r),requestName:r.name,folderPath:folderPathForId(folders,r.folderId)}));
          localCollection={name,documentation:workspaceCollectionDocs[workspaceDocKey(selectedWs,collectionId)]||'',
            folderPaths:folders.map(folder=>folderPathForId(folders,folder.id)),folderDocs:{},requests:drafts};
          if(folderId){localCollection=selectFolderExport(localCollection,folderPathForId(folders,folderId));drafts=localCollection.requests;}
        }
        const documentation=scope==='workspace'?workspaceCollectionDocs[workspaceDocKey(selectedWs,collectionId)]||'':'';
        if(scope==='workspace'&&['hoppscotch','insomnia','insomnia5','bruno-native'].includes(exportFormat)){
          const settings=await readSavedCollectionVariables({scope:'workspace',workspaceId:selectedWs,collectionId},{reload:true});
          localCollection={...localCollection,variables:settings.variables||[],preScript:settings.preScript||'',postScript:settings.postScript||''};
        }
        if(exportFormat==='bruno-native'){
          const {createSmartExport,downloadSmartExport}=await import('../../import-export/services/smartExport.js');
          downloadSmartExport(createSmartExport({collections:[{...localCollection,name,requests:drafts}],format:exportFormat,includeSecrets:exportIncludeSecrets}));
          setNotice(`Exported ${name} as Bruno Native ZIP`);setExportChoice(null);return;
        }
        const output=exportCollectionByFormat(drafts,{name,format:exportFormat,includeSecrets:exportIncludeSecrets,localCollection,documentation});
        if(scope==='workspace'&&exportFormat==='postman'){
          const {collectionPostmanEvents}=await import('../../collections/services/collectionScripts.js');
          const cloudVars=await readSavedCollectionVariables({scope:'workspace',workspaceId:selectedWs,collectionId},{reload:true});
          output.event=collectionPostmanEvents(cloudVars);
          output.variable=(cloudVars.variables||[]).map(v=>({key:v.key,value:v.isRedacted||v.isSecret&&!exportIncludeSecrets?'':v.value,type:v.isSecret?'secret':'string'}));
        }
        downloadJson(output,exportFileName(name,exportFormat));
      }
      setNotice(`Exported ${name} as ${exportFormat==='openapi'?'OpenAPI 3.1':exportFormat==='insomnia5'?'Insomnia v5':exportFormat==='insomnia'?'Insomnia v4':exportFormat==='bruno-native'?'Bruno Native':exportFormat==='bruno'?'Bruno JSON':exportFormat==='hoppscotch'?'Hoppscotch JSON':'Postman'}`);setExportChoice(null);
    }catch(e){setNotice(`Export failed: ${getMessage(e)}`);}
  }
  async function persistEnvironment(env){
    if(envScope==='workspace'){
      const saved=await api(`/api/workspaces/${selectedWs}/environments/${env.id}`,'PUT',{name:env.name,variables:env.variables},token);
      setWorkspaceEnvironments(v=>v.map(x=>x.id===saved.id?saved:x));
    }else setLocalEnvironments(v=>v.map(x=>x.id===env.id?env:x));
    setNotice('Environment saved');
  }
  async function deleteEnvironment(id){
    if(envScope==='workspace'){
      await api(`/api/workspaces/${selectedWs}/environments/${id}`,'DELETE',undefined,token);
      setWorkspaceEnvironments(v=>v.filter(x=>x.id!==id));
    }else setLocalEnvironments(v=>v.filter(x=>x.id!==id));
    setActiveEnvId('');
  }
  async function applyScriptVariables(values,runEnvironment){
    const {environment,scope,sessionKey,canWrite,initialValues}=runEnvironment;
    if(JSON.stringify(initialValues)===JSON.stringify(values))return;
    if(!environment){
      if(!sessionKey)throw Error('Select an environment before setting environment variables.');
      rememberSessionValues(sessionKey,null,values);
      runEnvironment.initialValues={...values};
      setNotice('No environment selected. Script variables saved for this session only.');
      return;
    }
    if(scope===STORAGE_WORKSPACE&&!canWrite){
      // QA, Writer and Developer (without environment.write): pm.environment.set/unset
      // updates only a personal in-memory overlay; never calls the Cloud PUT endpoint.
      rememberSessionValues(sessionKey,environment,values);
      runEnvironment.initialValues={...values};
      return;
    }
    const old=environment.variables;
    const merged=Object.entries(values).map(([key,value])=>({key,value:String(value),isSecret:old.find(x=>x.key===key)?.isSecret||isSensitiveVariable(key)}));
    // This preserves the existing persistence behavior for Local and authorized Cloud editors.
    await persistEnvironment({...environment,variables:merged});
    runEnvironment.initialValues={...values};
  }
  return { updateStorageScope, importEnvironmentFile, createEnvironment, duplicateEnvironment, openExportChoice, confirmExport, persistEnvironment, deleteEnvironment, applyScriptVariables };
}
