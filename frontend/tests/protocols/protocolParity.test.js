import test from 'node:test';
import assert from 'node:assert/strict';
import {newDraft,upsertTemplate,appendProtocolExample,decodeLibrary} from '../../src/features/protocols/library.js';
import {protocolSettings,protocolAuthCommand} from '../../src/features/protocols/requestSettings.js';
import {protocolSnapshot} from '../../src/features/protocols/protocolSnapshot.js';
import {graphqlCommand,sendGraphql} from '../../src/features/protocols/transport.js';
import {runProtocolPre,runProtocolPost} from '../../src/features/protocols/protocolScript.js';
const initial=(protocol)=>({version:1,protocol,requests:[],collections:[]});
function draft(){return {...newDraft('graphql'),url:'https://example.test/graphql'};}
test('V3 upgrades legacy headers/auth, retains enabled/description/scripts, clears literal credentials and keeps references',()=>{
 const old=upsertTemplate(initial('graphql'),{...draft(),token:'{{token}}',headers:'{"X-Custom":"{{secret}}"}'},'old');
 const d=draft(),s=protocolSettings(d);s.rows=[{key:'X-Test',value:'literal-value',description:'Example',enabled:false},{key:'X-Token',value:'{{secret}}',description:'Token',enabled:true}];s.auth={...s.auth,authType:'basic',basicUsername:'literal-user',basicPassword:'{{password}}'};s.preScript='pm.variables.set("id", "1");';d.settings=JSON.stringify(s);
 const doc=upsertTemplate(old,d,'new');assert.equal(doc.version,3);const legacy=protocolSettings(doc.requests[0]);assert.equal(legacy.auth.bearerToken,'{{token}}');assert.equal(legacy.rows[0].value,'{{secret}}');const saved=protocolSettings(doc.requests[1]);assert.equal(saved.rows[0].value,'');assert.equal(saved.rows[0].enabled,false);assert.equal(saved.rows[0].description,'Example');assert.equal(saved.auth.basicUsername,'');assert.equal(saved.auth.basicPassword,'{{password}}');assert.equal(saved.preScript,s.preScript);assert.deepEqual(decodeLibrary('graphql',JSON.stringify(doc)),doc);
});
test('REST authorization applies enabled header rows and query API key only at dispatch',()=>{
 const d=draft(),s=protocolSettings(d);s.rows=[{key:'X-A',value:'{{value}}',enabled:true,description:''},{key:'X-B',value:'skip',enabled:false,description:''}];s.auth={...s.auth,authType:'apiKey',apiKeyName:'access',apiKeyValue:'{{secret}}',apiKeyIn:'query'};d.settings=JSON.stringify(s);
 const cmd=graphqlCommand(d,{value:'yes',secret:'my-secret'});assert.equal(cmd.headers['X-A'],'yes');assert.equal(cmd.headers['X-B'],undefined);assert.equal(new URL(cmd.url).searchParams.get('access'),'my-secret');assert.throws(()=>protocolAuthCommand(d,{value:'yes',secret:'x'},d.url,{query:false}));
});
test('GraphQL scripts use real pre and post sandbox contract, mutate command before dispatch',async()=>{
 const d=draft(),s=protocolSettings(d);s.preScript='pre';s.postScript='post';d.settings=JSON.stringify(s);let prepared;
 const pre=await runProtocolPre(d,{},undefined,async(code,phase,vars,request)=>{assert.equal(phase,'pre');assert.equal(request.method,'POST');return {variables:{},requestHeaderOverrides:{'X-Test':'yes'}};});
 const result=await sendGraphql(d,{}, {pre,onPrepared:cmd=>prepared=cmd,dispatch:async cmd=>{assert.equal(cmd.headers['X-Test'],'yes');return {statusCode:200,body:'{"ok":true}',headers:{},elapsedMs:1};}});
 await runProtocolPost(d,{},prepared,result,pre,undefined,async(code,phase,vars,request,response)=>{assert.equal(phase,'post');assert.equal(request.headers['X-Test'],'yes');assert.equal(response.statusCode,200);return {tests:[{name:'ok',passed:true}]};});
});
test('GraphQL example snapshot contains captured request but no resolved header values or query parameters',()=>{
 const d=draft(),doc=upsertTemplate(initial('graphql'),d,'a');const cmd={...graphqlCommand(d,{}),url:d.url+'?token=secret',headers:{Authorization:'secret'},body:'{"token":"secret","query":"query { ping }"}'};const snapshot=protocolSnapshot(cmd,{},{});assert.equal(snapshot.url,d.url);assert.deepEqual(snapshot.headerNames,['Authorization']);assert.ok(!JSON.stringify(snapshot).includes('secret'));const next=appendProtocolExample(doc,'a',{id:'e',name:'Success',label:'HTTP 200',body:'{}',statusCode:200,requestSnapshot:snapshot});assert.equal(next.version,3);assert.deepEqual(decodeLibrary('graphql',JSON.stringify(next)),next);
});
