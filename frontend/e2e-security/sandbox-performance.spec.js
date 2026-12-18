import {test,expect} from '@playwright/test';
// Opt-in: real browser + real worker, no backend, no credentials or network.
test('measure real QuickJS script phase latency',async({page})=>{
  test.skip(process.env.PAKPOST_SCRIPT_BENCHMARK!=='1','Opt-in benchmark');
  test.setTimeout(180000);
  await page.route('**/sandbox-perf-host',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Sandbox benchmark</title>'}));
  await page.goto('/sandbox-perf-host');
  const results=await page.evaluate(async()=>{
    const {runSandbox}=await import('/src/features/requests/services/runScript.js');
    const scenarios={empty:'',simple:'pm.variables.set("ok","yes")',hmac:'const c=require("crypto-js");pm.variables.set("h",c.HmacSHA256("hello","dummy").toString());',moment:'pm.variables.set("date",require("moment").utc("2026-01-01").format("YYYYMMDD"));',assertion:'pm.test("ok",()=>pm.expect({a:1}).to.have.property("a",1));'};
    const output=[];
    for(const [name,code] of Object.entries(scenarios)){
      const samples=[];
      for(let i=0;i<11;i++){
        const start=performance.now();const result=await runSandbox(code,'pre',{}, {method:'GET',url:'https://example.test/',headers:{}},null);
        if(result.error||result.tests.some(t=>!t.passed))throw Error(name+' failed: '+(result.error||'assertion'));
        samples.push(performance.now()-start);
      }
      const [first,...warm]=samples;warm.sort((a,b)=>a-b);
      output.push({name,firstMs:+first.toFixed(2),p50Ms:+warm[4].toFixed(2),p95Ms:+warm[9].toFixed(2),samples:10});
    }
    return output;
  });
  console.table(results);expect(results.length).toBe(5);
  await test.info().attach('script-benchmark.json',{body:JSON.stringify(results,null,2),contentType:'application/json'});
});
