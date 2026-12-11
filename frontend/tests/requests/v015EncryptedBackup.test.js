import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptBackup,decryptBackup} from '../../src/features/import-export/services/encryptedBackup.js';
const password='example long passphrase';
test('encrypted backup round trips, with fresh salt and nonce',async()=>{
  const input=new Blob(['{"secret":"test-only"}']);
  const a=await encryptBackup(input,password),b=await encryptBackup(input,password);
  assert.notDeepEqual(new Uint8Array(await a.arrayBuffer()),new Uint8Array(await b.arrayBuffer()));
  assert.ok(!(await a.text()).includes('test-only'));
  const out=await decryptBackup(a,password);assert.equal(await out.text(),await input.text());assert.equal(out.name,'restored-pakpost.json');
});
test('wrong password, altered ciphertext and altered format byte fail closed',async()=>{
  const backup=await encryptBackup(new Blob(['bytes']),password,{kind:'zip'});
  assert.equal((await decryptBackup(backup,password)).name,'restored-pakpost.zip');
  await assert.rejects(decryptBackup(backup,'another long password'),/Incorrect password/);
  const bytes=new Uint8Array(await backup.arrayBuffer());bytes[bytes.length-1]^=1;
  await assert.rejects(decryptBackup(new Blob([bytes]),password),/damaged backup/);
  const header=new Uint8Array(await backup.arrayBuffer());header[8]=1;
  await assert.rejects(decryptBackup(new Blob([header]),password),/damaged backup/);
});
test('limits and short password rejected before processing',async()=>{
  await assert.rejects(encryptBackup(new Blob(['abcd']),password,{maxBytes:3}),/size limit/);
  await assert.rejects(encryptBackup(new Blob(['abcd']),'short'),/12–1024/);
  await assert.rejects(decryptBackup(new Blob(['bad']),password),/Invalid/);
});
