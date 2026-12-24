import {PaneFocusButton} from './PaneFocusButton.jsx';
import {readVisualization,safeVisualizerDocument} from '../../features/requests/services/scriptVisualizer.js';
import {RequestTimeline} from './RequestTimeline.jsx';
import {ExampleRequestPreview} from '../../features/requests/components/ExampleRequestPreview.jsx';
import {lazy,Suspense,useEffect, useMemo, useState} from 'react';
import {Spinner} from '../ui/AsyncFeedback.jsx';
import React from 'react';
import {
  ArrowDownToLine,
  Bolt,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Save,
  Terminal,
  WandSparkles,
  X,
} from 'lucide-react';
import { statusTone } from '../../features/requests/services/responseExamples.js';
import { languageFromMime } from '../../features/requests/services/requestTools.js';

const ResponseAnalysis=lazy(()=>import('./ResponseAnalysis.jsx').then(m=>({default:m.ResponseAnalysis})));

export function ResponseFailure({result}) {
  return <div className="pp-response-error">
    <div><X size={18}/></div>
    <strong>{result.cancelled ? 'Request cancelled' : 'Request failed'}</strong>
    <p>{result.error}</p>
  </div>;
}

/**
 * Read-only response view. All state lives in the workbench owner; this
 * component only renders the response and forwards user-initiated actions.
 * Passing the lazy Editor avoids downloading CodeMirror during startup.
 */
export function ResponsePane({
  mode = 'expanded',
  onModeChange,
  result,
  loading,
  resTab,
  onResTabChange,
  responsePretty,
  onResponsePrettyChange,
  responseText,
  responsePreviewPending=false,
  responseType,
  exampleCount,
  onBeautify,
  onSaveExample,
  saveExampleBlockedReason,
  onCopy,
  isDark,
  Editor,
  variableUi,
  savedExample = false,
  // Optional protocol adapter: do not invent HTTP status, headers or timing.
  protocolView = false,
  metricsLabel,
  headersCaptured = true,
  showHeaders = true,
  showAnalysis = true,
  showTimeline = !savedExample,
  showRequest = !savedExample,
  extraTabs = [],
  extraContent,
}) {
  // Keep an opened Analysis panel alive (baseline/path survive tab switching),
  // but never construct it before the first explicit visit.
  const [analysisOpened,setAnalysisOpened]=useState(resTab==='analysis');
  useEffect(()=>{if(resTab==='analysis')setAnalysisOpened(true);},[resTab]);
  const [highlightResult,setHighlightResult]=useState(null);
  const largeText=resTab==='body'&&responseText.length>=256*1024;
  const plainPreview=largeText&&highlightResult!==result;
  useEffect(()=>{setHighlightResult(null);},[result]);
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{
    if(!loading){setElapsed(0);return;}
    const start=performance.now();setElapsed(0);
    const timer=setInterval(()=>setElapsed(Math.floor((performance.now()-start)/100)/10),100);
    return()=>clearInterval(timer);
  },[loading]);
  const visualization=readVisualization(result);
  const visualDocument=useMemo(()=>{if(!visualization||resTab!=='visualize')return null;try{return {html:safeVisualizerDocument(visualization)};}catch(error){return {error:String(error?.message||error)};}},[visualization,resTab]);
  useEffect(()=>{if(resTab==='visualize'&&!visualization)onResTabChange('body');},[resTab,visualization,onResTabChange]);
  const hasResponse = !!result && !result.error;
  const headerCount = hasResponse && headersCaptured ? Object.keys(result.headers || {}).length : 0;
  // UTF-8 byte counting allocates a Blob; avoid repeating it on request edits.
  const responseBody = hasResponse ? result.body || '' : '';
  const bodySize = useMemo(()=>responseBody ? new Blob([responseBody]).size : 0,[responseBody]);

  return (
    <section className="pp-response-pane">
      <div className="pp-pane-heading pp-response-heading">
        <button type="button" className="pp-pane-title pp-response-toggle" aria-expanded={mode !== 'collapsed'} onClick={()=>onModeChange?.(mode === 'collapsed' ? 'expanded' : 'collapsed')} title={mode === 'collapsed' ? 'Expand response' : 'Collapse response'}>
          {mode === 'collapsed' ? <ChevronRight size={15}/> : <ChevronDown size={15}/>} <Bolt size={14}/> Response
        </button>
        {hasResponse && metricsLabel ? <div className="pp-response-metrics">{result.statusCode>0&&<span className={`pp-status ${statusTone(result.statusCode)}`}><span className="pp-status-dot"/>{result.statusCode}</span>}<span>{metricsLabel}</span></div> : hasResponse ? (
          <div className="pp-response-metrics">
            <span className={`pp-status ${statusTone(result.statusCode)}`}>
              <span className="pp-status-dot" />
              {result.statusCode} {result.reasonPhrase}
            </span>
            <span><Clock3 size={13} /> {result.elapsedMs} ms</span>
            <span><ArrowDownToLine size={13} /> {bodySize.toLocaleString()} B</span>
          </div>
        ) : <span className="pp-pane-meta">{loading ? <><Spinner size={13}/> Sending · {elapsed.toFixed(1)} s</> : result?.error ? (result.cancelled?'Cancelled':'Request failed') : 'Awaiting response'}</span>}
        <PaneFocusButton mode={mode} onModeChange={onModeChange}/>
      </div>

      {mode !== 'collapsed' && <>
      <div className="pp-panel-tabs">
        <button className={resTab === 'body' ? 'active' : ''} aria-pressed={resTab === 'body'} onClick={() => onResTabChange('body')}>Body</button>
        {showHeaders&&<button aria-label={protocolView?'Response headers':undefined} className={resTab === 'headers' ? 'active' : ''} aria-pressed={resTab === 'headers'} onClick={() => onResTabChange('headers')}>
          Headers{hasResponse && headersCaptured && <span className="pp-tiny-count">{headerCount}</span>}
        </button>}
        {showAnalysis&&<button aria-pressed={resTab === 'analysis'} className={resTab === 'analysis' ? 'active' : ''} onClick={()=>onResTabChange('analysis')}>Analysis</button>}
        {showTimeline&&<button aria-pressed={resTab === 'timeline'} className={resTab === 'timeline' ? 'active' : ''} onClick={()=>onResTabChange('timeline')}>Timeline</button>}
        {showRequest&&<button aria-pressed={resTab==='example-request'} className={resTab==='example-request'?'active':''} onClick={()=>onResTabChange('example-request')}>Request</button>}
        {!savedExample&&visualization&&<button aria-pressed={resTab==='visualize'} className={resTab==='visualize'?'active':''} onClick={()=>onResTabChange('visualize')}>Visualize</button>}
        {extraTabs.map(({id,label})=><button key={id} aria-pressed={resTab===id} className={resTab===id?'active':''} onClick={()=>onResTabChange(id)}>{label}</button>)}
        <div className="pp-panel-tabs-spacer" />
        <button className="pp-copy-response" disabled={!hasResponse||!['body','headers'].includes(resTab)||(resTab==='headers'&&!headersCaptured)} onClick={onBeautify} title="Beautify response">
          <WandSparkles size={14} /> Beautify
        </button>
        <button className="pp-copy-response" disabled={!hasResponse||!['body','headers'].includes(resTab)||(resTab==='headers'&&!headersCaptured)} onClick={() => onResponsePrettyChange(value => !value)} title="Toggle raw/pretty">
          {responsePretty ? 'Pretty' : 'Raw'}
        </button>
        {!savedExample&&(saveExampleBlockedReason?
          <span role="group" tabIndex={0} aria-label={saveExampleBlockedReason} data-pp-tip={saveExampleBlockedReason} style={{display:'flex'}}>
            <button type="button" className="pp-copy-response" disabled style={{pointerEvents:'none'}}><Save size={14}/> Save example</button>
          </span>:
          <button type="button" className="pp-copy-response" disabled={!hasResponse||(protocolView&&resTab!=='body')} onClick={onSaveExample} title="Save response example">
            <Save size={14}/> Save example
          </button>)}
        <button className="pp-copy-response" disabled={!hasResponse||!['body','headers'].includes(resTab)||(resTab==='headers'&&!headersCaptured)} onClick={onCopy} title="Copy response">
          <Copy size={14} /> Copy
        </button>
      </div>

      {['body','headers'].includes(resTab)&&<div className="pp-panel-body pp-response-body">
        {!result ? (
          <div className="pp-response-empty">
            <div className="pp-response-empty-symbol">{loading?<Spinner size={28}/>:<Terminal size={28}/>}</div>
            <strong>{loading ? 'Sending request…' : 'Ready to send a request'}</strong>
            <p>{loading ? 'Waiting for the request to finish.' : 'Enter a URL, configure your request, and hit Send. Your response will appear here.'}</p>
            <span>⌘ / Ctrl + Enter</span>
          </div>
        ) : resTab==='headers'&&!headersCaptured ? <div className="pp-body-empty">Response headers were not captured in this saved example.</div> : result.error ? (
          <ResponseFailure result={result}/>
        ) : (
          <>
            {responsePreviewPending&&<div role="status" className="pp-response-warning">Formatting large response in background…</div>}
            {largeText&&<div className="pp-response-warning">Large response · {plainPreview?'plain text preview':'syntax highlighting enabled'} <button type="button" aria-pressed={!plainPreview} onClick={()=>setHighlightResult(plainPreview?result:null)}>{plainPreview?'Enable highlighting':'Disable highlighting'}</button></div>}
            <div className="pp-response-code">
              <Editor
                readOnly
                outputTools
                defaultWrap={true}
                value={responseText}
                lang={resTab === 'headers' ? 'json' : plainPreview ? 'text' : languageFromMime(responseType)}
                theme={isDark ? 'dark' : 'light'}
                minHeight="250px"
              />
            </div>
            {result.truncated && <div className="pp-response-warning">{savedExample?'Saved response is truncated.':'Output truncated to 1 MB.'}</div>}
            {result.isBinary && <div className="pp-response-warning">Binary content displayed as Base64.</div>}
          </>
        )}
      </div>}

      </>}
      {showAnalysis&&(analysisOpened||resTab==='analysis')&&<div style={{display:mode!=='collapsed'&&resTab==='analysis'?'flex':'none',flex:1,minHeight:0,overflow:'auto'}}><Suspense fallback={<div role="status">Opening Analysis…</div>}><ResponseAnalysis result={result} variableUi={variableUi} visible={mode!=='collapsed'&&resTab==='analysis'}/></Suspense></div>}
      {mode!=='collapsed'&&resTab==='visualize'&&<div className="pp-panel-body pp-response-body" style={{overflow:'auto'}}>{visualDocument?.error?<p role="alert">{visualDocument.error}</p>:visualDocument?.html?<iframe title="Static response visualization" sandbox="" referrerPolicy="no-referrer" srcDoc={visualDocument.html} style={{width:'100%',minHeight:'280px',height:'100%',border:0,background:'#fff'}}/>:null}</div>}
      {showTimeline&&mode!=='collapsed'&&resTab==='timeline' &&<div className="pp-panel-body pp-response-body" style={{overflow:'auto'}}><RequestTimeline result={result}/></div>}
      {showRequest&&mode!=='collapsed'&&resTab==='example-request'&&<div className="pp-panel-body pp-response-body" style={{overflow:'auto'}}><ExampleRequestPreview snapshot={result?.requestSnapshot}/></div>}
      {mode!=='collapsed'&&extraTabs.some(t=>t.id===resTab)&&extraContent}
      {mode!=='collapsed'&&<div className="pp-pane-footer">
        <span>{hasResponse ? (metricsLabel||`HTTP ${result.statusCode}`) : 'No response yet'}</span>
        <span className="pp-footer-tail">
          {exampleCount ? `${exampleCount} example${exampleCount > 1 ? 's' : ''} saved` :
            (result?.truncated ? 'Truncated' : 'Raw / JSON preview')}
        </span>
      </div>}
    </section>
  );
}
