import {decodeStoredHeaders} from './requestMetadata.js';
export async function loadCloudMockCollections({api,workspaceId,token}){
  if(!workspaceId||!token)throw Error('Sign in and select a workspace.');
  const list=await api(`/api/workspaces/${encodeURIComponent(workspaceId)}/collections`,'GET',undefined,token);
  if(!Array.isArray(list))throw Error('Invalid collection list.');
  return list.map(c=>({id:String(c.id),name:String(c.name||'Collection')}));
}
export async function loadCloudMockCollection({api,workspaceId,token,collection}){
  if(!workspaceId||!token||!collection?.id)throw Error('Select a Cloud collection.');
  const rows=await api(`/api/workspaces/${encodeURIComponent(workspaceId)}/collections/${encodeURIComponent(collection.id)}/requests`,'GET',undefined,token);
  if(!Array.isArray(rows))throw Error('Invalid request list.');
  return {...collection,requests:rows.map(r=>({id:r.id,name:r.name,method:r.method,url:r.url,responseExamples:decodeStoredHeaders(r.headersJson).responseExamples}))};
}
