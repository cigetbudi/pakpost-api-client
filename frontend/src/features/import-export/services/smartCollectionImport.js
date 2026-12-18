const parseImportText=(...args)=>import('./importExport.js').then(module=>module.parseImportText(...args));
import {collectionImportSources} from './storageScope.js';
import {collectionImportLimit,collectionImportFileLimit,MAX_LOCAL_COLLECTIONS,isDesktopImport} from './importLimits.js';
import {readZipDocuments} from './safeZipImport.js';

export const MAX_IMPORT_FILES=200;
export const importFileList=value=>Array.isArray(value)?value:value?[value]:[];
const labels={postman:'Postman',curl:'cURL',openapi:'OpenAPI',insomnia:'Insomnia',bruno:'Bruno JSON',hoppscotch:'Hoppscotch JSON',environment:'Environment',pakpost:'Pakpost session'};
const limitations={postman:'Scripts are imported as text; runtime compatibility is not guaranteed.',curl:'Only supported cURL options are imported. Shell commands are never executed.',openapi:'Contract import; external references and executable scripts are not imported.',insomnia:'Insomnia v4/v5; native script subset supported, review imported scripts before Send.',bruno:'HTTP JSON with native script subset; review scripts and omitted configuration before Send.'};
/** All files are parsed and counted before any storage mutation. */
export async function prepareCollectionImport(value,destination,{desktop=isDesktopImport(),parse=parseImportText,allowEnvironments=false,allowSession=false}={}){
  const files=importFileList(value),maxBytes=collectionImportFileLimit(destination,desktop),maxRequests=collectionImportLimit(destination,desktop),maxCollections=destination==='workspace'?30:MAX_LOCAL_COLLECTIONS;
  if(!files.length||files.length>MAX_IMPORT_FILES)throw Error(`Choose 1–${MAX_IMPORT_FILES} files.`);
  let inputBytes=0;for(const f of files){if(!Number.isSafeInteger(f.size)||f.size<0)throw Error('Invalid file size.');inputBytes+=f.size;}
  if(inputBytes>maxBytes)throw Error(`Combined files exceed ${maxBytes/1024/1024} MiB.`);
  const collections=[],environments=[],requests=[],report=[];let expandedBytes=0,session=null;
  async function add(doc,nativeParsed=null){
    if(report.length>=MAX_IMPORT_FILES)throw Error(`Maximum ${MAX_IMPORT_FILES} documents per import.`);
    expandedBytes+=doc.size;if(expandedBytes>maxBytes)throw Error(`Expanded files exceed ${maxBytes/1024/1024} MiB.`);
    let parsed;try{parsed=nativeParsed||await parse(doc.text.replace(/^\uFEFF/,''),{maxRequests});}catch(e){throw Error(`${doc.name}: ${e.message}`);}
    const sources=collectionImportSources(parsed);
    if(session||parsed.kind==='pakpost'&&report.length)throw Error('Import a Pakpost session separately from collection and environment files.');
    if(parsed.kind==='pakpost'&&allowSession){session=parsed;report.push({name:doc.name,format:'Pakpost session',collections:0,requests:parsed.requests.length,environments:parsed.environments.length,warning:'Restores open tabs, not saved collections.'});return;}
    if(!sources.length&&!(allowEnvironments&&parsed.kind==='environment'&&parsed.environments?.length))throw Error(`${doc.name}: No HTTP collections. Import standalone environments or session backups using Import / Export.`);
    if(environments.length+(parsed.environments||[]).length>50)throw Error('Maximum 50 environments per import batch.');
    const count=sources.reduce((sum,c)=>sum+(c.requests||[]).length,0);
    if(requests.length+count>maxRequests)throw Error(`Import limit: maximum ${maxRequests} requests across all files.`);
    if(collections.length+sources.length>maxCollections)throw Error(`Import limit: maximum ${maxCollections} collections across all files.`);
    for(const c of sources){collections.push(c);for(const r of c.requests||[])requests.push(r);}
    for(const env of parsed.environments||[])environments.push(env);
    report.push({name:doc.name,format:labels[parsed.kind]||parsed.kind,collections:sources.length,requests:count,environments:(parsed.environments||[]).length,warning:[limitations[parsed.kind],...(parsed.warnings||[])].filter(Boolean).join(' ')});
  }
  // A dependency initialization failure can contain the entire grammar or
  // source code. Never expose that diagnostic in the import dialog.
  async function loadBrunoNative(){
    try{return await import('./brunoNative.js');}
    catch{throw Error('Bruno native parser could not initialize. Restart PakPost and retry the import.');}
  }
  for(const file of files){
    if(/\.zip$/i.test(file.name)){
      const docs=await readZipDocuments(await file.arrayBuffer(),{maxBytes:maxBytes-expandedBytes,maxEntries:MAX_IMPORT_FILES-report.length});
      if(docs.some(doc=>/(^|\/)bruno\.json$|\.bru$/i.test(doc.name))){
        const {parseBrunoNativeArchive}=await loadBrunoNative();
        const parsed=parseBrunoNativeArchive(docs,{maxRequests:maxRequests-requests.length});
        if(!parsed)throw Error('BRU requests need a native Bruno collection ZIP with bruno.json.');
        await add({name:file.name,size:docs.reduce((sum,doc)=>sum+doc.size,0)},parsed);
      }else for(const doc of docs)await add({...doc,name:`${file.name} / ${doc.name}`});
    }else if(/\.bru$/i.test(file.name)){
      const {parseBrunoNativeEnvironment}=await loadBrunoNative();
      const env=parseBrunoNativeEnvironment(await file.text(),file.name);
      await add({name:file.name,size:file.size},{kind:'environment',requests:[],environments:[env]});
    }else await add({name:file.name,size:file.size,text:await file.text()});
  }
  if(session)return {parsed:session,report,totalRequests:session.requests.length,totalCollections:0,totalEnvironments:session.environments.length};
  return {parsed:{kind:'batch',collections,environments,requests},report,totalRequests:requests.length,totalCollections:collections.length,totalEnvironments:environments.length};
}
