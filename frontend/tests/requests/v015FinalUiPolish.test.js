import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');
for(const component of ['RequestWorkbench','ExampleWorkbenchPanel']) {
  test(`${component}: split controls disabled outside expanded mode`,()=>{
    const source=read(`features/requests/components/${component}.jsx`);
    assert.match(source,/setSplit\('horizontal'\)[^\n]*?disabled=\{responseMode!=='expanded'\}/);
    assert.match(source,/setSplit\('vertical'\)[^\n]*?disabled=\{!wideLayout\|\|responseMode!=='expanded'\}/);
  });
}
test('request and response share responsive padding',()=>{
  const source=read('styles/adaptive-comfort.css');
  assert.match(source,/:is\(\.pp-request-body,\.pp-response-body\)\s*\{\s*padding: var\(--aw-content-inset\)/);
  assert.doesNotMatch(source,/\.pp-response-body\s*\{\s*padding:\s*\d/);
});
test('sign-in remains Google-based, with guest dismissal',()=>{
  const source=read('features/auth/components/AuthOverlays.jsx');
  assert.match(source,/className="pp-signin-dialog"/);
  assert.match(source,/onCredential=\{submitGoogleAuth\}/);
  assert.match(source,/onClick=\{\(\)=>setAuthOpen\(false\)\}>Continue without signing in/);
});
test('desktop approval retains explicit action and CSRF gate',()=>{
  const source=read('features/desktop/components/DesktopApproval.jsx');
  assert.match(source,/disabled=\{busy \|\| checking \|\| signingIn \|\| !session\?\.csrfToken\}/);
  assert.match(source,/onClick=\{approve\}/);
  assert.match(source,/onCredential=\{signIn\}/);
});
