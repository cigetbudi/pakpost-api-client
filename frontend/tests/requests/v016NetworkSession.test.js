import test from 'node:test';
import assert from 'node:assert/strict';
import {createCookieJar,createNetworkSession,readAlpn,writeAlpn} from '../../src/features/requests/services/networkSession.js';
const cmd=url=>({url,headers:{}});
test('independent Set-Cookie lines preserve expiry commas, path ordering and host isolation',()=>{
  const jar=createCookieJar({clock:()=>Date.UTC(2026,0,1)});
  assert.equal(jar.capture('https://api.example.test/auth/login',['sid=root; Path=/; Secure; HttpOnly','sid=auth; Path=/auth','lang=en; Expires=Wed, 01 Jan 2031 00:00:00 GMT; Path=/']),3);
  const c=cmd('https://api.example.test/auth/me');jar.prepare(c);assert.equal(c.headers.Cookie,'sid=auth; sid=root; lang=en');
  const b=cmd('https://api.example.test/authors');jar.prepare(b);assert.equal(b.headers.Cookie,'sid=root; lang=en');
  const x=cmd('https://other.example.test/auth');jar.prepare(x);assert.equal(x.headers.Cookie,undefined);
});
test('secure attributes, expiry, deletion, and default path are enforced',()=>{
  let now=1000;const jar=createCookieJar({clock:()=>now});
  assert.equal(jar.capture('http://a.test/',['x=y; Secure']),0);
  jar.capture('https://a.test/a/login',['x=y; Secure','z=q; Max-Age=1; Path=/']);
  const c=cmd('http://a.test/a/me');jar.prepare(c);assert.equal(c.headers.Cookie,'z=q');
  now+=2000;assert.equal(jar.list().length,1);
  jar.capture('https://a.test/a/login',['x=; Max-Age=0; Secure']);assert.equal(jar.list().length,0);
});
test('parent domains, malformed values and insecure secure-cookie shadowing are rejected',()=>{
  const jar=createCookieJar();assert.equal(jar.capture('https://api.example.test/a',['a=1; Domain=example.test','b=x\r\ny','__Host-a=1; Secure; Domain=api.example.test; Path=/']),0);
  jar.capture('https://api.example.test/a',['sid=private; Secure; Path=/']);
  assert.equal(jar.capture('http://api.example.test/a',['sid=evil; Path=/a']),0);
  const c=cmd('https://api.example.test/a');jar.prepare(c);assert.equal(c.headers.Cookie,'sid=private');
});
test('manual Cookie wins; clearing and disabling invalidate late responses',()=>{
  const jar=createCookieJar();jar.capture('https://a.test/',['x=y']);const c={url:'https://a.test/',headers:{cookie:'manual=1'}};const epoch=jar.prepare(c);assert.deepEqual(c.headers,{cookie:'manual=1'});
  jar.clear();assert.equal(jar.capture(c.url,['x=y'],epoch),0);jar.setEnabled(false);assert.equal(jar.capture(c.url,['x=y']),0);assert.equal(jar.list().length,0);
});
test('native and proxy honor ALPN while browser and extension stay unchanged',async()=>{
  for(const mode of ['native','proxy','browser','extension']){
    const s=createNetworkSession({mode,readPreference:()=>false});const c=cmd('https://a.test/');
    const r=await s.send(c,async()=>({headers:{'Set-Cookie':'x=y'},setCookies:['x=y']}));
    if(s.supported){assert.equal(c.enableAlpn,false);assert.equal(s.jar.list().length,1);assert.equal(r.headers['Set-Cookie'],'[REDACTED]');}
    else{assert.equal(c.enableAlpn,undefined);assert.equal(s.jar.list().length,0);}
    assert.equal(r.setCookies,undefined);
  }
});
test('scope mismatch does not attach or capture cookies; stale context rejects dispatch and response',async()=>{
  let current=true;const s=createNetworkSession({mode:'native',scope:'workspace',workspaceId:'a',isCurrent:()=>current});s.jar.capture('https://a.test/',['x=y']);
  const c=cmd('https://a.test/');await s.send(c,async()=>({headers:{},setCookies:['z=1']}),{scope:'workspace',workspaceId:'b'});assert.equal(c.headers.Cookie,undefined);assert.equal(s.jar.list().length,1);
  const d=cmd('https://a.test/');const ticket=s.prepare(d,{scope:'workspace',workspaceId:'a'});current=false;assert.throws(()=>s.receive(d,{setCookies:['z=1']},ticket),/context changed/);assert.throws(()=>s.prepare(d),/context changed/);
});
test('ALPN preference defaults true and persists only the boolean',()=>{
  const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};assert.equal(readAlpn(store),true);writeAlpn(store,false);assert.equal(readAlpn(store),false);assert.deepEqual([...values.values()],['false']);
});
test('cookie jar is bounded and supports quoted values without accepting partitioned cookies',()=>{
  const jar=createCookieJar();assert.equal(jar.capture('https://a.test/',['quoted="abc"; Path=/','part=secret; Secure; Partitioned']),1);
  const c=cmd('https://a.test/');jar.prepare(c);assert.equal(c.headers.Cookie,'quoted="abc"');
  for(let i=0;i<105;i++)jar.capture('https://a.test/',['k'+i+'=x; Path=/']);
  assert.equal(jar.list().length,100);assert.equal(jar.list().some(x=>x.name==='quoted'),false);
  jar.clear();jar.capture('https://a.test/',['a='+'x'.repeat(3000),'b='+'y'.repeat(3000)]);
  assert.throws(()=>jar.prepare(cmd('https://a.test/')),/4096 bytes/);
});
