import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
test('Desktop persistence only writes positively identified Local captures and metadata',()=>{
  const controller=read('frontend/src/app/hooks/useWorkbenchController.jsx');
  const execution=read('frontend/src/features/requests/controllers/createRequestExecutionActions.js');
  const repo=read('frontend/src/features/requests/services/desktopHistoryRepository.js');
  assert.match(controller,/sanitizeLocalHistory\(recent\.filter\(entry=>entry\.localDraftAllowed===true\|\|entry\.localMetadata===true\)\)/);
  assert.match(execution,/localDraftAllowed:dependencies\.storageScope==='local'&&envScope==='local'&&sourceAtSend\?\.scope!=='workspace'/);
  assert.match(repo,/result\.version!==2/);
  assert.match(repo,/snapshot:\{version:2,/);
});
test('native history IPC no longer loads the unclassified legacy history row',()=>{
  const source=read('desktop/src-tauri/src/database.rs');
  const section=source.slice(source.indexOf('pub fn load_local_history'),source.indexOf('// Protocol templates'));
  assert.match(section,/WHERE key = 'history-local-v2'/);
  assert.match(section,/VALUES\('history-local-v2',/);
  assert.match(section,/Some\(2\)/);
  assert.doesNotMatch(section,/WHERE key = 'history'|VALUES\('history',/);
});
