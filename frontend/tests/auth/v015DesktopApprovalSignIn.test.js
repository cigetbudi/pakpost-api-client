import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../src/features/desktop/components/DesktopApproval.jsx',import.meta.url),'utf8');
test('approval reuses same-origin Google login and rechecks cookie session before approval',()=>{
  assert.match(source,/GoogleSignInButton clientId=\{GOOGLE_CLIENT_ID\}/);
  const signIn=source.slice(source.indexOf('async function signIn('),source.indexOf('async function approve('));
  assert.match(signIn,/await api\('\/api\/auth\/google', 'POST', \{ credential \}\)/);
  assert.match(signIn,/await check\(\)/);assert.doesNotMatch(signIn,/approve\(|localStorage|sessionStorage/);
  assert.doesNotMatch(source,/Open PakPost login/);
});
test('explicit approval still checks request, session and CSRF; no credential broadcast',()=>{
  const approval=source.slice(source.indexOf('async function approve('),source.indexOf('function closePage('));
  assert.match(approval,/!isValidRequest \|\| done \|\| !session\?\.authenticated \|\| !session\?\.csrfToken/);
  assert.match(approval,/'X-PakPost-CSRF': session.csrfToken/);
  assert.match(approval,/JSON.stringify\(\{ requestId \}\)/);
  assert.match(source,/sync\.announceSession\(\)/);assert.doesNotMatch(source,/announceSession\(credential/);
});
