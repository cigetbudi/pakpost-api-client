import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=path=>readFileSync(new URL(`../../src/${path}`,import.meta.url),'utf8');

test('Mock has a desktop-only module button distinct from REST and Settings',()=>{
  const nav=src('components/layout/WorkbenchNavigation.jsx');
  assert.match(nav,/globalThis\.window\?\.__TAURI_INTERNALS__&&<button[^\n]+aria-label="Mock Server"[^\n]+setPage\('mock'\)/);
  // REST must not appear selected when another protocol workbench is active.
  assert.match(nav,/page==='tester'\|\|page==='workspace'\?'selected':''/);
  assert.match(nav,/page==='tester'&&<ContextRail/);
});
test('Mock uses the full content layout and is lazy loaded independently of exchange',()=>{
  const view=src('app/components/WorkbenchView.jsx');
  assert.match(view,/const LocalMockWorkbench=React\.lazy\(/);
  assert.match(view,/page==='mock'\?'pp-view-settings pp-view-mock'/);
  // Keep the native lifecycle mounted across navigation, hide only the UI.
  assert.match(view,/globalThis\.window\?\.__TAURI_INTERNALS__&&<Suspense[^\n]+<LocalMockWorkbench collections=\{localCollections\} visible=\{page==='mock'\}/);
  const panel=src('features/requests/components/LocalMockControls.jsx');
  assert.match(panel,/style=\{visible\?undefined:\{display:'none'\}\}/);
  assert.match(panel,/if\(source!=='cloud'\|\|!visible\|\|!token\|\|!workspaceId\)return/);
  const exchange=src('features/requests/components/WorkbenchSidebars.jsx');
  assert.doesNotMatch(exchange,/LocalMockControls|start_local_mock/);
  assert.match(exchange,/<EncryptedBackupControls /);
});
test('full-page controls retain explicit review and the native start/stop contract',()=>{
  const panel=src('features/requests/components/LocalMockControls.jsx');
  assert.match(panel,/className="pp-mock-workbench"/);
  assert.match(panel,/if\(!reviewed\)throw Error/);
  assert.match(panel,/buildLocalMockConfig\(\{candidates,selected,paths,port,delayMs,allowedOrigin\}\)/);
  for(const command of ['local_mock_status','start_local_mock','stop_local_mock'])assert.match(panel,new RegExp(`invokeNative\\('${command}'`));
  assert.match(panel,/clearInterval\(timer\)/);
  assert.doesNotMatch(panel,/return\(\)=>\{[^\n]*stop_local_mock/);
  assert.doesNotMatch(panel,/Hide controls|setOpen\(/);
});
