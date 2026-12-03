import test from 'node:test';
import assert from 'node:assert/strict';
import {requestWindowSegments,sameRequestSegments} from '../../src/features/collections/services/explorerRequestWindow.js';
test('large branches mount only visible rows and overscan',()=>{
  for(const offset of [-100000,-500,0,1000,14000,100000]){
    const segments=requestWindowSegments(500,offset,800,28);
    assert.ok(segments.reduce((n,[a,b])=>n+b-a,0)<=46);
    assert.ok(segments.every(([a,b])=>a>=0&&b<=500&&a<b));
  }
  assert.deepEqual(requestWindowSegments(500,-100000,800,28),[]);
  assert.deepEqual(requestWindowSegments(500,100000,800,28),[]);
});
test('focus and drag pins do not mount intervening rows',()=>{
  const segments=requestWindowSegments(500,10000,600,28,[1,2,499,499,-1,500]);
  assert.deepEqual(segments[0],[1,3]);assert.deepEqual(segments.at(-1),[499,500]);
  assert.ok(segments.reduce((n,[a,b])=>n+b-a,0)<50);
  assert.ok(sameRequestSegments(segments,segments.map(a=>a.slice())));
  assert.equal(sameRequestSegments(segments,[]),false);
});
