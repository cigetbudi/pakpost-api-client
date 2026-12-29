import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');

test('workbench loads the request pipeline on Send rather than at module initialization',()=>{
  const source=read('app/hooks/useWorkbenchController.jsx');
  assert.doesNotMatch(source,/^import[^\n]*executeWorkbenchRequest\.js/m);
  assert.match(source,/await import\([^\n]*executeWorkbenchRequest\.js/);
  assert.match(source,/options\.signal\?\.aborted\|\|options\.isCurrent\?\.\(\)===false/);
});
test('recovery graph belongs to the mounted workbench and releases its initialization reference',()=>{
  const source=read('app/hooks/useWorkbenchController.jsx');
  assert.doesNotMatch(source,/^const (?:CACHED|RECOVERED)\s*=/m);
  assert.match(source,/if\(initialCacheRef\.current===undefined\)initialCacheRef\.current=readWorkbenchCache\(\)/);
  assert.match(source,/useEffect\(\(\)=>\{initialCacheRef\.current=null;\},\[\]\)/);
  assert.match(read('features/requests/hooks/useRequestDraftEditor.js'),/useState\(\(\)=>sanitizeResponseExamples\(/);
});
