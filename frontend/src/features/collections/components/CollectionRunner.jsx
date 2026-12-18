import {createRunnerProgressPublisher} from '../services/runnerProgress.js';
import {parseRunnerData,runnerReport,runnerJUnit} from '../services/runnerData.js';
import React,{memo,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {WorkbenchButton} from '../../../components/ui/WorkbenchButton.jsx';
import {CheckCircle2,ChevronDown,ChevronRight, CircleX, Play, Square, X} from 'lucide-react';
import {executeCollectionRun,RUNNER_MAX_ITERATIONS,RUNNER_MAX_DELAY_MS,RUNNER_MAX_STEPS} from '../services/collectionRunnerEngine.js';
import {runSandbox} from '../../requests/services/runScript.js';
import {appendConsoleEvent} from '../../console/services/pakpostConsoleStore.js';
import '../../../styles/features/collection-runner.css';

/** Optional feature: only imported when Runner is opened from a Collection. */
export default function CollectionRunner({target,requests=[],environmentVariables={},collectionVariables={},send,onClose,cookieAccess,vaultAccess}) {
  const [selected,setSelected]=useState(()=>requests.map(r=>r.id));
  const [iterations,setIterations]=useState(1);
  const [dataset,setDataset]=useState([]);const [dataName,setDataName]=useState('');const [dataBusy,setDataBusy]=useState(false);
  const [dataError,setDataError]=useState('');
  const [delayMs,setDelayMs]=useState(0);
  const [stopOnFailure,setStopOnFailure]=useState(true);
  const [confirmWrites,setConfirmWrites]=useState(false);
  const [allowScriptHttp,setAllowScriptHttp]=useState(false);
  const [allowSavedScriptRequests,setAllowSavedScriptRequests]=useState(false);
  const [allowScriptVault,setAllowScriptVault]=useState(false);
  const [allowScriptCookies,setAllowScriptCookies]=useState(false);
  const [summary,setSummary]=useState(null);
  const [failure,setFailure]=useState('');
  const [expanded,setExpanded]=useState('');
  const [running,setRunning]=useState(false);
  const controller=useRef(null),publisherRef=useRef(null);
  useEffect(()=>()=>{publisherRef.current?.close();controller.current?.abort();},[]);
  const selectedSet=useMemo(()=>new Set(selected),[selected]);
  const toggleExpanded=useCallback(id=>setExpanded(old=>old===id?'':id),[]);
  const dangerous=useMemo(()=>requests.some(r=>selectedSet.has(r.id)&&!['GET','HEAD','OPTIONS'].includes(String(r.method).toUpperCase())),[requests,selectedSet]);
  const steps=selected.length*iterations;
  const invalidOptions=!Number.isInteger(iterations)||iterations<1||iterations>RUNNER_MAX_ITERATIONS||!Number.isInteger(delayMs)||delayMs<0||delayMs>RUNNER_MAX_DELAY_MS;
  const blocked=running||dataBusy||!!dataError||invalidOptions||!selected.length||steps>RUNNER_MAX_STEPS||(dangerous&&!confirmWrites);
  async function start(){
    if(blocked||controller.current)return;
    const aborter=new AbortController();controller.current=aborter;
    setRunning(true);setFailure('');setSummary(null);setExpanded('');
    const publisher=createRunnerProgressPublisher(setSummary);publisherRef.current=publisher;
    try{
      await executeCollectionRun({requests,selectedIds:selected,iterations,delayMs,stopOnFailure,
        environmentVariables,collectionVariables,collectionPreScript:target?.preScript,collectionPostScript:target?.postScript,iterationData:dataset,signal:aborter.signal,
        script:runSandbox,send,allowScriptHttp,vaultAccess,allowScriptVault,allowSavedScriptRequests,cookieAccess,allowScriptCookies,globalVariables:target?.globalVariables,
        onProgress:publisher.push,
        onStep:row=>appendConsoleEvent({executionId:row.runId,phase:'runner',level:row.passed||row.skipped?'info':'error',
          message:`${row.method} ${row.name} · iteration ${row.iteration} · ${row.skipped?'skipped':row.passed?'passed':row.error||'failed'}`,
          method:row.method,status:row.status??undefined,elapsedMs:row.elapsedMs,passed:row.passed})});
    }catch(error){setFailure(String(error?.message||error).slice(0,400));}
    finally{publisher.flush();publisher.close();publisherRef.current=null;setRunning(false);controller.current=null;}
  }
  async function loadData(event){
    const file=event.target.files?.[0];event.target.value='';if(!file||running)return;
    setDataError('');setDataBusy(true);
    try{if(file.size>262144)throw Error('Dataset exceeds 256 KiB.');const rows=parseRunnerData(await file.text(),file.name.toLowerCase().endsWith('.json')?'json':'csv');setDataset(rows);setDataName(file.name);setIterations(rows.length);}catch(e){setDataset([]);setDataName('');setDataError(e.message);}finally{setDataBusy(false);}
  }
  function exportReport(kind){if(!summary||running)return;const text=kind==='xml'?runnerJUnit(summary):JSON.stringify(runnerReport(summary),null,2);const url=URL.createObjectURL(new Blob([text],{type:kind==='xml'?'application/xml':'application/json'}));const anchor=document.createElement('a');anchor.href=url;anchor.download=`pakpost-run-report.${kind}`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function close(){controller.current?.abort();onClose();}
  function toggle(id){setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setConfirmWrites(false);}
  return <section className="pp-runner-dialog pp-runner-docked" role="region" aria-label={`Collection Runner · ${target.name}`}>
      <header className="pp-runner-header">
        <div><span className="pp-runner-kicker">COLLECTION RUNNER</span><h2>{target.name}</h2><p>{target.scope==='workspace'?'Cloud Workspace':'Local Collection'} · Environment: {target.environmentName||'None'} · Session-only variables</p></div>
        <WorkbenchButton icon={X} onClick={close} disabled={running} title={running?'Stop the run before closing':'Close Runner'} aria-label="Close Collection Runner"/>
      </header>
      <div className="pp-runner-content">
        <div className="pp-runner-options">
          <div className="pp-runner-section-head"><strong>Requests</strong><span>{selected.length} selected</span></div>
          <div className="pp-runner-select-actions"><button disabled={running} onClick={()=>{setSelected(requests.map(r=>r.id));setConfirmWrites(false)}}>Select all</button><button disabled={running} onClick={()=>{setSelected([]);setConfirmWrites(false)}}>Clear</button></div>
          <div className="pp-runner-requests" role="group" aria-label="Select endpoints">
            {requests.map(request=><label className="pp-runner-request" key={request.id}><input type="checkbox" checked={selectedSet.has(request.id)} disabled={running} onChange={()=>toggle(request.id)}/><span className={`pp-http-label ${String(request.method||'GET').toLowerCase()}`}>{request.method||'GET'}</span><span title={request.requestName||request.name}>{request.requestName||request.name||'Untitled'}</span></label>)}
            {!requests.length&&<p className="pp-runner-empty">No saved requests in this Collection.</p>}
          </div>
          <div className="pp-runner-config">
            <label>Iterations <input aria-label="Runner iterations" type="number" min="1" max={RUNNER_MAX_ITERATIONS} value={iterations} disabled={running||!!dataset.length} onChange={e=>setIterations(Number(e.target.value))}/></label>
            <label>Delay (ms) <input aria-label="Runner delay" type="number" min="0" max={RUNNER_MAX_DELAY_MS} step="100" value={delayMs} disabled={running} onChange={e=>setDelayMs(Number(e.target.value))}/></label>
            <label className="pp-runner-toggle"><input type="checkbox" checked={stopOnFailure} disabled={running} onChange={e=>setStopOnFailure(e.target.checked)}/> Stop on failure</label>
          </div>
          <div className="pp-runner-config"><label>Iteration data (CSV / JSON)<input aria-label="Runner data file" type="file" accept=".csv,.json" disabled={running||dataBusy} onChange={loadData}/></label>{dataName&&<small>{dataName} · {dataset.length} iterations</small>}{(dataName||dataError)&&<button type="button" disabled={running||dataBusy} onClick={()=>{setDataset([]);setDataName('');setDataError('');setIterations(1);}}>Clear data</button>}</div>
          {dataError&&<p className="form-error" role="alert">{dataError}</p>}
          <p className="pp-runner-hint">Requests are sent to real endpoints. Run uses the selected Environment and Collection values as a private snapshot. Script variables can chain across requests; no Save/Cloud write is performed.</p>
          {dangerous&&<label className="pp-runner-safety"><input type="checkbox" disabled={running} checked={confirmWrites} onChange={e=>setConfirmWrites(e.target.checked)}/><span>I understand: selected POST/PUT/PATCH/DELETE requests may create or change real data on the target API.</span></label>}
          <label className="pp-runner-safety"><input type="checkbox" disabled={running} checked={allowScriptHttp} onChange={e=>setAllowScriptHttp(e.target.checked)}/><span>Allow scripts to send up to 5 extra HTTP requests per phase to the same origin as each selected request (may change real data).</span></label>
          <label className="pp-runner-safety"><input type="checkbox" disabled={running} checked={allowSavedScriptRequests} onChange={e=>setAllowSavedScriptRequests(e.target.checked)}/><span>Allow scripts to execute additional selected saved requests on the same origin (may change real data).</span></label>
          {vaultAccess&&<label className="pp-runner-safety"><input type="checkbox" disabled={running} checked={allowScriptVault} onChange={e=>setAllowScriptVault(e.target.checked)}/><span>Allow scripts to read and change all current session vault secrets. Approved scripts can disclose them.</span></label>}
          {cookieAccess&&<label className="pp-runner-safety"><input type="checkbox" disabled={running} checked={allowScriptCookies} onChange={e=>setAllowScriptCookies(e.target.checked)}/><span>Allow scripts to read and change cookies (including HttpOnly) for each selected request origin.</span></label>}
          {steps>RUNNER_MAX_STEPS&&<p className="form-error">Limit: {RUNNER_MAX_STEPS} requests per run. Reduce endpoints or iterations.</p>}
          <div className="pp-runner-actions"><button className="pp-runner-start" type="button" disabled={blocked} onClick={start}><Play size={15}/> Run {steps} request{steps===1?'':'s'}</button>{running&&<button type="button" className="pp-runner-stop" onClick={()=>controller.current?.abort()}><Square size={14}/> Stop after current request</button>}</div>
        </div>
        <div className="pp-runner-results">
          <div className="pp-runner-section-head"><strong>Run results</strong><span>{summary?.status||'Not started'}</span></div>
          {!summary&&!failure&&<div className="pp-runner-empty-results"><Play size={28}/><strong>Ready to run</strong><p>Choose requests, then click Run. Results stay local to this panel.</p></div>}
          {failure&&<div className="form-error" role="alert">{failure}</div>}
          {summary&&<>
            <div className="pp-runner-progress" role="progressbar" aria-valuenow={summary.completed} aria-valuemin={0} aria-valuemax={summary.total}><span style={{width:`${summary.total?summary.completed/summary.total*100:0}%`}}/></div>
            <div className="pp-runner-stats"><div><strong>{summary.completed}/{summary.total}</strong><span>Executed</span></div><div><strong>{summary.passed}</strong><span>Passed</span></div><div><strong>{summary.failed}</strong><span>Failed</span></div><div><strong>{summary.skipped||0}</strong><span>Skipped</span></div><div><strong>{summary.assertionsPassed}/{summary.assertionsPassed+summary.assertionsFailed}</strong><span>Assertions</span></div></div>
            {summary.limitReached&&<p className="form-error">100-step execution limit reached. Check for a workflow loop.</p>}
            {!running&&<div className="pp-runner-select-actions"><button onClick={()=>exportReport('json')}>Export JSON</button><button onClick={()=>exportReport('xml')}>Export JUnit XML</button></div>}
            <div className="pp-runner-result-list">
              {summary.rows.map(row=><RunnerResultRow key={row.id} row={row} expanded={expanded===row.id} onToggle={toggleExpanded}/>)}
            </div>
            <p className="pp-runner-hint">Responses and variables are not stored. Script log masking is best-effort—avoid printing secrets in scripts.</p>
          </>}
        </div>
      </div>
    </section>;
}

const RunnerResultRow=memo(function RunnerResultRow({row,expanded,onToggle}){
  return <div className="pp-runner-result">
                <button type="button" className="pp-runner-result-title" aria-expanded={expanded} onClick={()=>onToggle(row.id)}>
                  {row.skipped?<span>–</span>:row.passed?<CheckCircle2 size={15} className="pp-runner-green"/>:<CircleX size={15} className="pp-runner-red"/>}
                  <span className={`pp-http-label ${row.method.toLowerCase()}`}>{row.method}</span>
                  <span className="pp-runner-result-name">{row.name}</span>
                  <span className="pp-runner-result-meta">#{row.iteration} · {row.skipped?'SKIP':row.status??'ERR'} · {row.elapsedMs}ms</span>
                  {expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}
                </button>
                {expanded&&<div className="pp-runner-result-detail">
                  {row.error&&<p className="pp-runner-error">{row.error}</p>}
                  {row.tests.map((test,i)=><div className={test.passed?'pp-runner-test-pass':'pp-runner-test-fail'} key={i}>{test.passed?'✓':'✕'} {test.name} {test.error&&<small>— {test.error}</small>}</div>)}
                  {row.logs.length>0&&<pre>{row.logs.join('\n')}</pre>}
                  {!row.tests.length&&!row.logs.length&&!row.error&&<p>No script tests/logs for this request.</p>}
                </div>}
              </div>;
});
