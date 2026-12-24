import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {capturedProtocolRequest,restProtocolSnapshot} from '../../src/features/protocols/exampleView.js';
import {createRequestTimeline} from '../../src/features/requests/services/requestTimeline.js';
const read=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');
test('saved examples expose only captured fields, never the current parent draft',()=>{
 const snapshot={url:'https://example.test/graphql',body:JSON.stringify({query:'query Original { ping }',variables:{id:1},operationName:'Original'}),headerNames:['Authorization','X-Test']};
 const view=capturedProtocolRequest(snapshot);
 assert.equal(view.query,'query Original { ping }');assert.deepEqual(JSON.parse(view.variables),{id:1});assert.equal(view.operation,'Original');
 assert.deepEqual(view.headers.map(row=>[row.key,row.value]),[['Authorization','[Not captured]'],['X-Test','[Not captured]']]);
 assert.equal(capturedProtocolRequest(null),null);assert.equal(restProtocolSnapshot(null),undefined);
 assert.equal(capturedProtocolRequest({...snapshot,body:'[REDACTED]'}).payloadCaptured,false);
 assert.deepEqual(restProtocolSnapshot(snapshot).headers,{Authorization:'[Not captured]','X-Test':'[Not captured]'});
});
test('protocol timing shares monotonic measurements, not invented network phases',()=>{
 const times=[10,12,29,31,32];const t=createRequestTimeline('native',()=>times.shift());t.mark('prepare');t.mark('transport');t.mark('post');t.mark('finalize');const result=t.finish(16);
 assert.equal(result.totalMs,22);assert.deepEqual(result.stages.map(s=>s.elapsedMs),[2,17,2,1]);assert.equal(result.reportedMs,16);
 const sessionTimes=[1,21];const session=createRequestTimeline('browser',()=>sessionTimes.shift());session.mark('session');assert.equal(session.finish().totalMs,20);
});
test('read-only examples use the same workbench shell, pane controls, response and tab icon',()=>{
 const src=read('features/protocols/ProtocolWorkbench.jsx');assert.match(src,/<ResponsePane key=\{tab.id\} protocolView savedExample=\{readOnly\}/);assert.match(src,/readOnly\?"Saved protocol example"/);assert.match(src,/Captured request URL/);assert.match(src,/readOnly\?\(captured\?/);assert.doesNotMatch(src,/pp-proto-example-view|\['details','Details'\]/);assert.match(src,/saveLocation&&createPortal/);assert.match(src,/<RequestTimeline result=\{timeline/);assert.match(read('features/protocols/ProtocolTabs.jsx'),/<SavedExampleTabIcon\/>/);assert.match(read('features/requests/components/RequestTabs.jsx'),/<SavedExampleTabIcon\/>/);
});
