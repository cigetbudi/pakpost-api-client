import test from 'node:test';
import assert from 'node:assert/strict';
import {filterEnvironmentOptions,environmentMenuPosition,ENVIRONMENT_ROW_HEIGHT,ENVIRONMENT_VISIBLE_ROWS} from '../../src/features/environments/services/environmentSelectOptions.js';
import {variableDescriptors} from '../../src/features/environments/services/variableExperience.js';
const options=[{value:'',label:'No environment'},...Array.from({length:12},(_,i)=>({value:String(i),label:`Development ${i+1}`}))];
test('environment filter is case-insensitive, substring based, and keeps original order and IDs',()=>{
  assert.deepEqual(filterEnvironmentOptions(options,'  DEVelopment 1 '),[options[1],options[10],options[11],options[12]]);
  assert.equal(filterEnvironmentOptions(options,'none').length,0);
  assert.equal(filterEnvironmentOptions(options,''),options);
  assert.deepEqual(filterEnvironmentOptions(options,'no environment'),[options[0]]);
});
test('environment menu shows at most five options with space for search',()=>{
  const p=environmentMenuPosition({left:100,top:30,bottom:65,width:190},1000,800,options.length);
  assert.equal(p.listHeight,ENVIRONMENT_VISIBLE_ROWS*ENVIRONMENT_ROW_HEIGHT);
  assert.equal(p.top,70);
  assert.equal(environmentMenuPosition({left:100,top:30,bottom:65,width:190},1000,800,2).listHeight,72);
});
test('environment menu flips upward and stays within a small viewport',()=>{
  const p=environmentMenuPosition({left:250,top:220,bottom:250,width:190},320,270,options.length);
  assert.ok(p.top>=8);assert.ok(p.left+p.width<=312);assert.ok(p.listHeight<180);
});
test('empty values are distinct from missing values, without modifying request values',()=>{
  const vars={zero:0,flag:false,empty:'',nullValue:null,spaces:'  ',token:'',filled:'ok'};
  const before={...vars};
  const text='{{zero}} {{flag}} {{empty}} {{nullValue}} {{spaces}} {{token}} {{filled}} {{missing}} {{$guid}} {{blocked}}';
  const parts=variableDescriptors(text,vars,[{key:'blocked',isRedacted:true}]).filter(p=>p.key);
  assert.deepEqual(parts.map(p=>p.type),['known','known','empty','empty','known','empty','known','missing','known','restricted']);
  assert.equal(parts.find(p=>p.key==='token').sensitive,true);
  assert.equal(parts.find(p=>p.key==='token').value,'');
  assert.equal(parts.find(p=>p.key==='$guid').dynamic,true);
  assert.deepEqual(vars,before);
});
test('redaction takes precedence over empty and does not expose a stored value',()=>{
  const [part]=variableDescriptors('{{token}}',{token:''},[{key:'token',isRedacted:true}]);
  assert.equal(part.type,'restricted');assert.equal(part.value,null);
});
