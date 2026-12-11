import test from 'node:test';
import assert from 'node:assert/strict';
import {bodyVariableCompletions} from '../../src/features/requests/services/bodyVariableCompletion.js';
import {createUrlEditHistory,urlSnapshot,urlHistoryShortcut} from '../../src/features/requests/services/urlEditHistory.js';
const complete=(text,pos,variables={},definitions=[],from=0,empty=true)=>bodyVariableCompletions(variables,definitions)({pos:pos+from,state:{selection:{main:{empty}},doc:{lineAt:()=>({from,text})}}});
test('body suggests environment and dynamic names, without values or restricted names',()=>{
  const result=complete('{{',2,{baseUrl:'secret-value',blocked:'redacted'},[{key:'blocked',isRedacted:true}]);
  assert.ok(result.options.some(x=>x.label==='{{baseUrl}}'));
  assert.ok(result.options.some(x=>x.label==='{{$guid}}'));
  assert.doesNotMatch(JSON.stringify(result),/secret-value|redacted|blocked/);
});
test('body completion handles dynamic prefixes, existing auto-closed braces and cursor offset',()=>{
  const line='  "id": "{{$gu}}",',pos=line.indexOf('}}');
  const result=complete(line,pos,{},[],20);
  assert.deepEqual(result.options.map(x=>x.label),['{{$guid}}']);
  assert.equal(result.from,20+line.indexOf('{{'));assert.equal(result.to,20+pos+2);
  assert.equal(line.slice(0,result.from-20)+result.options[0].apply+line.slice(result.to-20),'  "id": "{{$guid}}",');
});
test('body completion preserves following JSON closing brace and handles partial token suffix',()=>{
  const a=complete('{{bas',5,{baseUrl:'x'});assert.equal(a.to,5);
  const b=complete('{{baseUrl}}',5,{baseUrl:'x'});assert.equal(b.to,11);
  const c=complete('{{bas}',5,{baseUrl:'x'});assert.equal(c.to,5);
});
test('body completion ignores normal text, unknown variable and selection',()=>{
  assert.equal(complete('plain',5,{x:'1'}),null);
  assert.equal(complete('{{none',6,{}),null);
  assert.equal(complete('{{',2,{},[],0,false),null);
});
test('URL undo and redo preserve caret/selection including autocomplete',()=>{
  const h=createUrlEditHistory('https://{{ba');h.selection('https://{{ba',8,12);
  h.record(urlSnapshot('https://{{baseUrl}}',19),{kind:'autocomplete'});
  assert.deepEqual(h.step('undo'),urlSnapshot('https://{{ba',8,12));
  assert.deepEqual(h.step('redo'),urlSnapshot('https://{{baseUrl}}',19));
});
test('URL typing groups adjacent keystrokes, new edits invalidate redo',()=>{
  const h=createUrlEditHistory('x');h.record(urlSnapshot('xy'),{kind:'insertText',now:1});
  h.record(urlSnapshot('xyz'),{kind:'insertText',now:2});
  assert.equal(h.step('undo').value,'x');assert.equal(h.step('redo').value,'xyz');
  h.step('undo');h.record(urlSnapshot('xa'),{kind:'insertText',now:3});assert.equal(h.step('redo'),null);
});
test('external URL replacement and caret jump isolate history',()=>{
  const h=createUrlEditHistory('old');h.record(urlSnapshot('old1'),{kind:'insertText',now:1});
  h.selection('old1',1,1);h.record(urlSnapshot('oXld1',2),{kind:'insertText',now:2});
  assert.equal(h.step('undo').value,'old1');h.sync('external');assert.equal(h.step('undo'),null);assert.equal(h.step('redo'),null);
});
test('keyboard shortcuts cover Linux Windows and macOS, not ordinary keys or composing text',()=>{
  for(const [event,want] of [[{key:'z',ctrlKey:true},'undo'],[{key:'y',ctrlKey:true},'redo'],[{key:'Z',metaKey:true,shiftKey:true},'redo'],[{key:'z',metaKey:true},'undo'],[{key:'z'},null],[{key:'z',ctrlKey:true,isComposing:true},null]])assert.equal(urlHistoryShortcut(event),want);
});

test('rapid whole-URL replacements are distinct undo steps even with insertText and stale collapsed selection',()=>{
  const initial='https://httpbin.org/get',first='https://example.test/first',second='https://example.test/second';
  const h=createUrlEditHistory(initial);
  h.record(urlSnapshot(first),{kind:'insertText',now:1});
  h.record(urlSnapshot(second),{kind:'insertText',now:2});
  assert.equal(h.step('undo').value,first);
  assert.equal(h.step('undo').value,initial);
  assert.equal(h.step('redo').value,first);
  assert.equal(h.step('redo').value,second);
});
test('same-length replacement breaks typing group and subsequent typing starts a fresh group',()=>{
  const h=createUrlEditHistory('abc');
  h.record(urlSnapshot('abcd'),{kind:'insertText',now:1});
  h.record(urlSnapshot('wxyz'),{kind:'insertText',now:2});
  h.record(urlSnapshot('wxyz1'),{kind:'insertText',now:3});
  h.record(urlSnapshot('wxyz12'),{kind:'insertText',now:4});
  assert.equal(h.step('undo').value,'wxyz');
  assert.equal(h.step('undo').value,'abcd');
  assert.equal(h.step('undo').value,'abc');
});
test('adjacent backward and forward deletes still coalesce',()=>{
  const backward=createUrlEditHistory('abcdef');
  backward.record(urlSnapshot('abcde'),{kind:'deleteContentBackward',now:1});
  backward.record(urlSnapshot('abcd'),{kind:'deleteContentBackward',now:2});
  assert.equal(backward.step('undo').value,'abcdef');
  assert.equal(backward.step('redo').value,'abcd');
  const forward=createUrlEditHistory('abcdef');forward.selection('abcdef',2,2);
  forward.record(urlSnapshot('abdef',2),{kind:'deleteContentForward',now:1});
  forward.record(urlSnapshot('abef',2),{kind:'deleteContentForward',now:2});
  assert.equal(forward.step('undo').value,'abcdef');
  assert.equal(forward.step('redo').value,'abef');
});
test('range replacement and paste each have their own undo boundary',()=>{
  const h=createUrlEditHistory('abcdef');h.selection('abcdef',2,5);
  h.record(urlSnapshot('abXf',3),{kind:'insertText',now:1});
  h.record(urlSnapshot('abXYf',4),{kind:'insertText',now:2});
  h.record(urlSnapshot('abXYZf',5),{kind:'insertFromPaste',now:3});
  assert.equal(h.step('undo').value,'abXYf');
  assert.equal(h.step('undo').value,'abXf');
  assert.deepEqual(h.step('undo'),urlSnapshot('abcdef',2,5));
});
