import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generatedHeaderPreview} from '../../src/features/requests/services/generatedHeaders.js';
import {completeEffectiveHeaders} from '../../src/features/requests/services/transportHeaderMetadata.js';
const preview=(changes={})=>generatedHeaderPreview({method:'GET',url:'https://example.test',interceptorMode:'native',nativeVersion:'0.1.4',...changes}).generated;
const get=(rows,key)=>rows.find(h=>h.key===key);
test('Native preview shows real defaults from transport policy and installed app version',()=>{
 const p=preview();
 assert.equal(get(p,'Accept').value,'*/*');
 assert.equal(get(p,'Accept-Encoding').value,'gzip, deflate, br');
 assert.equal(get(p,'User-Agent').value,'PakPost/0.1.4');
 assert.equal(get(p,'User-Agent').transportManaged,false);
 assert.equal(get(preview({nativeVersion:'0.1.5-beta.2'}),'User-Agent').value,'PakPost/0.1.5-beta.2');
 assert.equal(get(preview({nativeVersion:undefined}),'User-Agent').value,'Auto');
 assert.equal(get(preview({nativeVersion:'bad\nversion'}),'User-Agent').value,'Auto');
});
test('Native defaults are not duplicated for manual or auth overrides; Range suppresses default compression',()=>{
 const rows=[{key:'accept',value:'application/json'},{key:'USER-AGENT',value:'custom'},{key:'Accept-Encoding',value:'identity'}];
 for(const k of ['Accept','User-Agent','Accept-Encoding'])assert.equal(get(preview({rows}),k),undefined);
 assert.equal(get(preview({rows:[{key:'rAnGe',value:'bytes=0-9'}]}),'Accept-Encoding'),undefined);
 assert.equal(get(preview({rows:[{key:'Range',value:'bytes=0-9',enabled:false}]}),'Accept-Encoding').value,'gzip, deflate, br');
 assert.equal(get(preview({auth:{authType:'apiKey',apiKeyName:'User-Agent',apiKeyValue:'secret'}}),'User-Agent'),undefined);
});
test('Browser, extension and proxy never claim native defaults',()=>{
 for(const mode of ['browser','extension','proxy',undefined])for(const k of ['Accept','Accept-Encoding','User-Agent'])assert.equal(get(preview({interceptorMode:mode}),k).value,'Auto');
});
test('Effective snapshot keeps native defaults and explicit overrides separate',()=>{
 const metadata={preparedTransportHeaders:{accept:'*/*','accept-encoding':'gzip, deflate, br','user-agent':'PakPost/0.1.4'}};
 const explicit=[{key:'Accept',value:'application/json',source:'Script',masked:false}];
 const actual=completeEffectiveHeaders(explicit,{method:'GET',url:'https://example.test'},metadata,'native');
 assert.equal(get(actual,'Accept').source,'Script');
 assert.equal(get(actual,'Accept-Encoding').source,'Native prepared');
 assert.equal(get(actual,'User-Agent').value,'PakPost/0.1.4');
 assert.equal(explicit.length,1);
 assert.equal(get(completeEffectiveHeaders([],{method:'GET'},metadata,'browser'),'User-Agent'),undefined);
});
test('Configured and Effective reuse the grid; read-only rows cannot be edited or added',()=>{
 const read=path=>readFileSync(new URL('../../src/features/requests/components/'+path,import.meta.url),'utf8');
 const view=read('RequestHeadersView.jsx'),editor=read('KeyValueEditor.jsx');
 assert.match(view,/<Editor kind="headers" rows=\{rows\} onChange=\{onChange\}/);
 assert.match(view,/<Editor kind="headers" rows=\{\[\]\} readOnly[^\n]*generatedHeaders=\{effective\.map/);
 assert.doesNotMatch(view,/<table/);
 assert.match(editor,/const rows=readOnly\?\[\]:providedRows;/);
 assert.match(editor,/\{readOnly\?'SOURCE':'DESCRIPTION \(OPTIONAL\)'\}/);
 assert.match(editor,/\{!readOnly&&<button className="pp-inline-add"/);
 assert.match(editor,/pp-kv-detail-row disabled/);
 assert.match(view,/import\('@tauri-apps\/api\/app'\)/);
 assert.match(read('RequestWorkbench.jsx'),/interceptorMode=\{interceptorMode\}/);
});
