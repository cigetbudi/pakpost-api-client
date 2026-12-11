import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {safeGoogleAvatar} from '../../src/features/auth/services/googleAvatar.js';
const source=readFileSync(new URL('../../src/features/desktop/components/DesktopApproval.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../../src/features/desktop/components/desktop-approval-signin.css',import.meta.url),'utf8');
test('approval uses the same verified session avatar allowlist as the account menu',()=>{
  assert.match(source,/safeGoogleAvatar\(session\?\.user\?\.avatarUrl\)/);
  const url='https://lh3.googleusercontent.com/example';
  assert.equal(safeGoogleAvatar(url),url);
  for(const invalid of ['',null,'http://lh3.googleusercontent.com/a','https://googleusercontent.com.evil.test/a','https://evil.test/a','https://user:pass@lh3.googleusercontent.com/a'])assert.equal(safeGoogleAvatar(invalid),'');
});
test('avatar has a no-referrer image, initials fallback, and resets on changed URL',()=>{
  assert.match(source,/key=\{avatarUrl\} url=\{avatarUrl\} initials=\{initials\}/);
  assert.match(source,/url && !failed/);
  assert.match(source,/referrerPolicy="no-referrer"/);
  assert.match(source,/onError=\{\(\)=>setFailed\(true\)\}/);
  assert.match(source,/: initials\}/);
  assert.match(css,/object-fit:cover/);
});
