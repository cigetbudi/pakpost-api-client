import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(`../../../${p}`,import.meta.url),'utf8');
test('updater retains the application identifier, signed version and official endpoint',()=>{
  const config=JSON.parse(read('desktop/src-tauri/tauri.conf.json'));
  assert.equal(config.identifier,'app.pakpost.desktop');
  assert.equal(config.plugins.updater.requireSignedVersion,true);
  assert.deepEqual(config.plugins.updater.endpoints,['https://github.com/cigetbudi/pakpost-api-client/releases/latest/download/latest.json']);
  assert.ok(config.plugins.updater.pubkey);
});
test('startup is one-shot and native debug/privacy guard does not weaken explicit installation',()=>{
  const ui=read('frontend/src/features/settings/components/DesktopUpdates.jsx');
  assert.match(ui,/onClick=\{check\}/);assert.match(ui,/onClick=\{install\}/);
  const notice=read('frontend/src/features/settings/components/DesktopUpdateNotice.jsx');
  assert.match(notice,/desktopUpdates\.startup\(\)/);assert.doesNotMatch(notice,/setInterval\s*\(/);
  assert.match(notice,/onClick=\{\(\)=>\{setConfirm\(false\);void store\.install\(\)/);
  const native=read('desktop/src-tauri/src/updates.rs');
  assert.match(native,/startup_pakpost_update[\s\S]*?cfg!\(debug_assertions\)[\s\S]*?PAKPOST_DISABLE_STARTUP_UPDATE_CHECK[\s\S]*?return Ok\(StartupUpdateInfo \{ checked: false, update: None \}\)/);
  assert.match(native,/tokio::time::timeout\(Duration::from_secs\(30\), check_pakpost_update\(app\)\)/);
  assert.match(native,/StartupUpdateInfo \{ checked: true, update \}/);
  assert.match(ui,/import\.meta\.env\.DEV\?lazy\(/);
  assert.match(native,/update\.version != version/);assert.match(native,/download_and_install/);
  assert.match(read('desktop/src-tauri/src/lib.rs'),/updates::startup_pakpost_update,/);
  assert.match(read('scripts/quality/verify-desktop-local-privacy.sh'),/PAKPOST_DISABLE_STARTUP_UPDATE_CHECK=1 strace/);
  assert.match(read('frontend/src/App.jsx'),/<DesktopUpdateNotice\/>/);
  const version=read('frontend/src/features/settings/components/PakpostVersion.jsx');
  assert.match(version,/packageInfo\.version/);assert.match(version,/getVersion\(\)/);
  assert.match(read('frontend/src/features/settings/components/WorkbenchSettings.jsx'),/<PakpostVersion\/>/);
});
test('development preview is isolated from the real updater and native IPC',()=>{
  const ui=read('frontend/src/features/settings/components/DesktopUpdates.jsx');
  const preview=read('frontend/src/features/settings/components/DesktopUpdatePreview.jsx');
  assert.match(ui,/import\.meta\.env\.DEV\?lazy\(\(\)=>import\('\.\/DesktopUpdatePreview\.jsx'\)\):null/);
  assert.match(preview,/createDesktopUpdateStore\(\{/);
  assert.match(preview,/<UpdateNotice store=\{store\} preview\/>/);
  assert.doesNotMatch(preview,/@tauri-apps|\binvoke\s*\(|\bfetch\s*\(|localStorage|\bdesktopUpdates\./);
});
