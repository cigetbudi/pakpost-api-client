import test from 'node:test';
import assert from 'node:assert/strict';
import {blankDraft,parseImportText,createPostmanCollection} from '../../src/features/import-export/services/importExport.js';
import {normalizeImportedAuthorization} from '../../src/features/requests/services/importedAuthorization.js';
import {redactSavedRequest} from '../../src/features/requests/services/credentialPolicy.js';
import {encodeStoredHeaders,decodeStoredHeaders} from '../../src/features/requests/services/requestMetadata.js';
import {applyAuthorization} from '../../src/features/requests/services/authorization.js';
import {effectiveHeaders} from '../../src/features/requests/services/effectiveHeaders.js';
import {toLocalCollection,safeLocalCollectionsSnapshot} from '../../src/features/collections/services/localCollections.js';
import {createLocalSavedRequest,updateLocalRequest} from '../../src/features/collections/services/localCollectionActions.js';
import {importedRequestPayload,saveCloudCollections} from '../../src/features/import-export/services/storageScope.js';
import {createRequestSaveActions} from '../../src/features/requests/controllers/requestSaveActions.js';
import {readFileSync} from 'node:fs';
const row=(key,value,enabled=true)=>({key,value,enabled});
const draft=(extra={})=>({...blankDraft(),name:'Auth smoke',url:'https://example.test/echo',...extra});
const postman=(headers,auth)=>({info:{name:'Postman'},item:[{name:'Get',request:{url:'https://example.test',method:'GET',header:headers,auth}}]});
const parse=doc=>parseImportText(JSON.stringify(doc)).requests[0];
test('Postman header-only bearer becomes auth, without duplicate header or source mutation',()=>{
  const doc=postman([row('aUtHoRiZaTiOn','Bearer {{TOKEN}}'),row('Accept','application/json')]);
  const req=parse(doc);assert.equal(req.authType,'bearer');assert.equal(req.bearerToken,'{{TOKEN}}');
  assert.equal(req.rows.some(r=>r.key.toLowerCase()==='authorization'),false);
  assert.equal(doc.item[0].request.header[0].value,'Bearer {{TOKEN}}');
  assert.equal(applyAuthorization({headers:{}},req,{TOKEN:'run-only'}).headers.Authorization,'Bearer run-only');
});
test('Basic with UTF-8 and colons in password; opaque Basic reference stays manual',()=>{
  const req=normalizeImportedAuthorization(draft({rows:[row('Authorization','Basic '+Buffer.from('user:páss:123').toString('base64'))]}));
  assert.equal(req.authType,'basic');assert.equal(req.basicUsername,'user');assert.equal(req.basicPassword,'páss:123');assert.equal(req.rows.length,0);
  const opaque=draft({rows:[row('Authorization','Basic {{encoded}}')]});assert.equal(normalizeImportedAuthorization(opaque),opaque);
});
test('API Key promotion; disabled or ambiguous authorization stays manual',()=>{
  const req=normalizeImportedAuthorization(draft({rows:[row('X-API-Key','{{key}}')]}));
  assert.equal(req.authType,'apiKey');assert.equal(req.apiKeyValue,'{{key}}');assert.equal(req.rows.length,0);
  for(const headers of [[row('Authorization','Bearer literal',false)],[row('Authorization','Digest custom')],[row('Authorization','Bearer a'),row('authorization','Bearer b')]]){
    const original=draft({rows:headers});assert.equal(normalizeImportedAuthorization(original),original);
  }
});
test('explicit auth wins over duplicate matching scheme; unrelated headers preserved',()=>{
  const req=parse(postman([row('Authorization','Bearer stale'),row('X-API-Key','other')],{type:'bearer',bearer:[{key:'token',value:'{{fresh}}'}]}));
  assert.equal(req.bearerToken,'{{fresh}}');assert.equal(req.rows.some(r=>r.key==='Authorization'),false);assert.equal(req.rows.find(r=>r.key==='X-API-Key').value,'other');
});
test('Bruno, Insomnia, OpenAPI, Hoppscotch extension and cURL imports promote header auth',()=>{
  const bruno={name:'Bruno',brunoConfig:{type:'collection'},items:[{name:'Get',type:'http',request:{url:'https://example.test',method:'GET',headers:[{name:'Authorization',value:'Bearer {{TOKEN}}'}]}}]};
  const insomnia={__export_format:4,resources:[{_id:'w',_type:'workspace',name:'I'},{_id:'r',parentId:'w',_type:'request',name:'Get',method:'GET',url:'https://example.test',headers:[{name:'Authorization',value:'Bearer {{ _.TOKEN }}'}]}]};
  const openapi={openapi:'3.1.0',info:{title:'O',version:'1'},paths:{'/get':{get:{parameters:[{in:'header',name:'Authorization',schema:{type:'string'},example:'Bearer {{TOKEN}}'}]}}}};
  const hoppscotch={openapi:'3.1.0',info:{title:'H',version:'1'},paths:{},'x-hoppscotch-dropped-requests':[{request:{name:'Get',endpoint:'https://example.test',method:'GET',headers:[{key:'Authorization',value:'Bearer <<TOKEN>>'}]}}]};
  for(const doc of [bruno,insomnia,openapi,hoppscotch]){const req=parse(doc);assert.equal(req.authType,'bearer');assert.equal(req.bearerToken,'{{TOKEN}}');assert.equal(req.rows.some(r=>r.key==='Authorization'),false);}
  assert.equal(parseImportText('curl https://example.test -H "Authorization: Bearer {{TOKEN}}"').requests[0].authType,'bearer');
});
test('save redacts raw credentials across auth, headers, disabled rows and query without changing active draft',()=>{
  const original=draft({authType:'apiKey',apiKeyName:'Custom-Key',apiKeyValue:'literal-key',url:'{{base}}/get?token=raw-url&keep=hello%20world&api_key={{TOKEN}}',rows:[row('Authorization','Bearer raw-header'),row('X-Secret-Key','raw-disabled',false),row('Custom-Key','raw-custom'),row('Cookie','session=abc'),row('X-Signature','{{ SIGNATURE }}'),row('Accept','application/json')],params:[row('password','raw-password'),row('page','1')],bearerToken:'unused-raw',basicUsername:'unused-username',basicPassword:'unused-password'});
  const clean=redactSavedRequest(original);assert.equal(clean.authType,'apiKey');assert.equal(clean.apiKeyValue,'');assert.equal(clean.bearerToken,'');assert.equal(clean.basicPassword,'');assert.equal(clean.basicUsername,'');
  assert.equal(clean.url,'{{base}}/get?token=&keep=hello%20world&api_key={{TOKEN}}');
  assert.deepEqual(clean.rows.map(r=>r.value),['','','','','{{SIGNATURE}}','application/json']);assert.equal(clean.rows[1].enabled,false);
  assert.equal(clean.params[0].value,'');assert.equal(clean.params[1].value,'1');assert.equal(original.apiKeyValue,'literal-key');assert.equal(original.rows[0].value,'Bearer raw-header');
});
test('backend-compatible metadata: empty literals and canonical variable references in both header maps',()=>{
  const raw=encodeStoredHeaders([row('Authorization','Bearer raw-token'),row('X-Auth-Token','<< TOKEN >>'),row('X-Secret-Key','raw-secret',false),row('Cookie','raw-cookie')],[row('api_key','raw-key')],'docs',[],{authType:'bearer',bearerToken:'raw-bearer'});
  assert.doesNotMatch(raw,/raw-/);const json=JSON.parse(raw);assert.equal(json.Authorization,'');assert.equal(json['X-Auth-Token'],'{{TOKEN}}');
  const decoded=decodeStoredHeaders(raw);assert.equal(decoded.auth.authType,'bearer');assert.equal(decoded.auth.bearerToken,'');assert.equal(decoded.headers[2].value,'');assert.equal(decoded.params[0].value,'');
});
test('Local create, update and desktop snapshot do not store raw credentials; blank auth type survives export',()=>{
  const c=toLocalCollection({name:'C',requests:[]},()=> 'c');const original=draft({authType:'bearer',bearerToken:'literal-token',rows:[row('Cookie','secret-cookie')]});
  const created=createLocalSavedRequest([c],c.id,original,()=> 'r');assert.equal(created.request.authType,'bearer');assert.equal(created.request.bearerToken,'');assert.equal(created.request.rows[0].value,'');
  const edited=updateLocalRequest(created.collections,c.id,created.request.id,{...original,bearerToken:'{{TOKEN}}'});
  const stored=safeLocalCollectionsSnapshot(edited).collections[0].requests[0];assert.equal(stored.bearerToken,'{{TOKEN}}');assert.equal(stored.rows[0].value,'');assert.doesNotMatch(JSON.stringify(stored),/secret-cookie|literal-token/);
  assert.equal(parse(createPostmanCollection([created.request])).authType,'bearer');
});
test('Cloud single-save controller and atomic import clear credentials before sending',async()=>{
  const d=draft({authType:'bearer',bearerToken:'raw-bearer',rows:[row('Cookie','raw-cookie')],params:[row('token','raw-query')],url:'https://example.test/?api_key=raw-url'});
  const actions=createRequestSaveActions({...d,currentAuth:()=>d,encodeStoredHeaders,bodyFormat:()=>({mode:'raw'})});
  const saved=actions.currentSavePayload('Saved');assert.doesNotMatch(JSON.stringify(saved),/raw-/);assert.equal(decodeStoredHeaders(saved.headersJson).auth.authType,'bearer');
  const imported=importedRequestPayload(d);assert.doesNotMatch(JSON.stringify(imported),/raw-/);
  let payload;await saveCloudCollections([{name:'C',requests:[d]}],{workspaceId:'w',token:'t',request:async(_url,_method,body)=>{payload=body;return {count:1,createdCount:1};}});
  assert.doesNotMatch(JSON.stringify(payload),/raw-/);assert.equal(d.bearerToken,'raw-bearer');
});
test('effective headers show source, final override, and mask known/custom credentials without mutating transport',()=>{
  const command={headers:{'X-Test':'resolved','X-Pakpost-Smoke':'bruno-ok','Content-Type':'application/json','Custom-Key':'real-key',Authorization:'Bearer real-token','X-Signature':'raw-signature'}};
  const result=effectiveHeaders(command,[row('{{headerName}}','{{v}}'),row('X-Pakpost-Smoke','configured'),row('Content-Type','text/plain',false)],{'x-pakpost-smoke':'bruno-ok'}, {authType:'apiKey',apiKeyName:'Custom-Key',apiKeyValue:'{{key}}'},{headerName:'X-Test'});
  assert.deepEqual(result.map(h=>h.source),['Configured','Script','Generated','Authorization','Generated','Generated']);
  assert.equal(result[1].value,'bruno-ok');assert.equal(result[3].masked,true);assert.doesNotMatch(JSON.stringify(result),/real-key|real-token|raw-signature/);assert.equal(command.headers['Custom-Key'],'real-key');
});
test('Effective snapshot is built before dispatch, attached to the response, and the editor remains read-only',()=>{
  const read=name=>readFileSync(new URL('../../src/features/requests/'+name,import.meta.url),'utf8');
  const execute=read('services/executeWorkbenchRequest.js');const snapshotIndex=execute.indexOf('const sentHeaders=effectiveHeaders');
  const dispatchIndex=execute.indexOf('await dispatch(command,transportTicket)');
  assert.ok(snapshotIndex>=0 && dispatchIndex>snapshotIndex);
  assert.match(read('controllers/createRequestExecutionActions.js'),/\{\.\.\.response,effectiveHeaders\}/);
  assert.match(read('components/RequestHeadersView.jsx'),/Read-only · Last completed request/);
});
