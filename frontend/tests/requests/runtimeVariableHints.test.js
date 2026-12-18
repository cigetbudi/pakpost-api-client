import test from 'node:test';
import assert from 'node:assert/strict';
import {collectRuntimeVariableNames,withRuntimeVariableUi} from '../../src/features/requests/services/runtimeVariableHints.js';
import {variableDescriptors} from '../../src/features/environments/services/variableExperience.js';

test('runtime hints detect literal setters from request and collection scripts',()=>{
  assert.deepEqual(collectRuntimeVariableNames('bru.setVar("TEST_MESSAGE", value); pm.variables.set("ONE", 1);',
    "pm.environment.set('TWO', 2); bru.setCollectionVar('THREE', 3); insomnia.environment.set('FOUR', 4); bru.setVar('TEST_MESSAGE', 'again');"),
    ['TEST_MESSAGE','ONE','TWO','THREE','FOUR']);
});
test('runtime hints ignore comments, quoted strings, regexes, dynamic names and member lookalikes',()=>{
  const script=[
    '// bru.setVar("COMMENT", 1)',
    '/* pm.variables.set("BLOCK", 1) */',
    'const text = \'bru.setVar("STRING", 1)\';',
    'const template = `bru.setVar("TEMPLATE", 1)`;',
    'const re = /bru.setVar("REGEX", 1)/;',
    'obj.bru.setVar("MEMBER", 1);',
    'bru.setVar(key, 1);',
    'bru.setVar("BAD-KEY", 1);',
    'bru /* comment */ . setVar ( "REAL" , 42 );'
  ].join('\n');
  assert.deepEqual(collectRuntimeVariableNames(script),['REAL']);
  assert.deepEqual(collectRuntimeVariableNames(' '.repeat(64001)),[]);
});
test('runtime classification never mutates actual values or overrides existing statuses',()=>{
  const ui={variables:{KNOWN:'real',EMPTY:''},definitions:[{key:'RESTRICTED',isRedacted:true}]};
  const next=withRuntimeVariableUi(ui,['RUNTIME','KNOWN','EMPTY','RESTRICTED','TOKEN']);
  assert.equal(next.variables,ui.variables);
  assert.deepEqual(ui.definitions,[{key:'RESTRICTED',isRedacted:true}]);
  const desc=key=>variableDescriptors('{{'+key+'}}',next.variables,next.definitions)[0];
  assert.equal(desc('RUNTIME').type,'runtime');
  assert.equal(desc('RUNTIME').value,null);
  assert.equal(desc('KNOWN').type,'known');
  assert.equal(desc('EMPTY').type,'empty');
  assert.equal(desc('RESTRICTED').type,'restricted');
  assert.equal(desc('MISSING').type,'missing');
  assert.equal(desc('TOKEN').sensitive,true);
  assert.equal(variableDescriptors('{{RUNTIME}}',ui.variables,ui.definitions)[0].type,'missing');
});
