import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {suggestVariables,insertVariable} from '../../src/features/requests/services/urlSuggestions.js';
import {compareRequestVersions,applyFieldMerge} from '../../src/features/requests/services/requestVersionMerge.js';
const read=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');
test('autocomplete keeps matches beyond the old eight-result limit',()=>{
  const variables=Object.fromEntries(Array.from({length:20},(_,i)=>['var_'+String(i).padStart(2,'0'),'']));
  const found=suggestVariables('{{var_',6,variables);
  assert.equal(found.length,20);assert.equal(found.at(-1),'var_19');
  assert.equal(insertVariable('{{var_',6,found.at(-1)).url,'{{var_19}}');
});
test('changed groups preserve unselected fields and no-difference comparisons',()=>{
  const local={name:'A',method:'GET',url:'https://example.test',body:'old'};
  const remote={...local,body:'new'};
  assert.deepEqual(compareRequestVersions(local,remote).filter(f=>!f.same).map(f=>f.key),['body']);
  assert.equal(compareRequestVersions(local,local).filter(f=>!f.same).length,0);
  assert.equal(applyFieldMerge(local,remote,['body']).method,'GET');
});
test('UI regression contracts: portal, bounded rows, focus, changed groups',()=>{
  const input=read('features/requests/components/VariableAwareInput.jsx');
  assert.match(input,/Math\.min\(5,suggestions\.length\)/);
  assert.match(input,/createPortal\(<div className="pp-url-suggestions/);
  assert.match(input,/overflowY:'auto'/);
  const env=read('features/environments/components/EnvironmentExplorer.jsx');
  assert.match(env,/input\.focus\(\{preventScroll:true\}\)/);
  assert.match(env,/input\.scrollIntoView/);
  assert.match(env,/disabled=\{busy\|\|hasEmptyKey\}/);
  const panel=read('features/requests/components/RequestRevisionPanel.jsx');
  assert.match(panel,/different\.map\(field/);
  assert.match(panel,/No differences between these versions/);
  assert.match(panel,/applyFieldMerge\(localDraft,remoteDraft,activeSelection\)/);
});
