import test from 'node:test';
import assert from 'node:assert/strict';
import {exampleToResult,sanitizeResponseExamples} from '../../src/features/requests/services/responseExamples.js';
import {runSandbox} from '../../src/features/requests/services/runScript.js';

test('each example conversion sanitizes its request snapshot once and keeps credential redaction',()=>{
  let reads=0;
  const example={id:'example-1',name:'Sample',get requestSnapshot(){
    reads++;
    return {method:'GET',url:'https://example.test/?token=synthetic',bodyMode:'none',headers:{Authorization:'Bearer synthetic'}};
  }};
  const [saved]=sanitizeResponseExamples([example]);
  assert.equal(reads,1);
  assert.equal(saved.requestSnapshot.headers.Authorization,'[REDACTED]');
  assert.ok(!saved.requestSnapshot.url.includes('synthetic'));
  reads=0;
  const result=exampleToResult(example);
  assert.equal(reads,1);
  assert.deepEqual(result.requestSnapshot,saved.requestSnapshot);
});

test('late host capability completion cannot send to a terminated sandbox',async()=>{
  const messages=[];let terminated=0,complete;
  const worker={postMessage(message){messages.push(message);},terminate(){terminated++;}};
  const controller=new AbortController();
  const task=runSandbox('x','pre',{},null,null,{},{},{},{},{},{
    signal:controller.signal,preparedWorker:{take:()=>worker},
    sendRequest:()=>new Promise(resolve=>{complete=resolve;}),
  });
  assert.equal(messages.length,1);
  worker.onmessage({data:{id:messages[0].id,kind:'script-http',callId:1,request:{}}});
  await Promise.resolve();
  assert.equal(typeof complete,'function');
  controller.abort();
  await assert.rejects(task,/cancelled/i);
  complete({statusCode:200,body:'{}'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(terminated,1);
  assert.equal(worker.onmessage,null);
  assert.equal(messages.length,1);
});
