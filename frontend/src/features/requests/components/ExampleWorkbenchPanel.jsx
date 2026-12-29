import React,{useState,useMemo} from 'react';
import {ChevronRight,Code2,Columns2,LayoutPanelTop,Link2,Lock,Maximize2,Minimize2,ShieldCheck} from 'lucide-react';
import {languageFromMime} from '../services/requestBodyFormats.js';
import {useResponsePreview} from '../hooks/useResponsePreview.js';
import {historyPanelTarget} from '../services/historyWorkbenchView.js';
import {WorkbenchButton} from '../../../components/ui/WorkbenchButton.jsx';
import {CopyPlus} from 'lucide-react';
import {exampleTabLabel,exampleRequestRows} from '../services/exampleWorkbenchView.js';
import {splitPercentForKey} from '../../../app/hooks/layoutSizing.js';
import './example-workbench.css';

// Same pane geometry, controls and syntax editor as REST; never mount the mutable endpoint editor.
function CapturedRows({rows,kind}) {
  const headers=kind==='headers',form=kind==='form';
  return <>
    <div className="pp-form-caption"><span>{headers?'REQUEST HEADERS':form?'FORM DATA':'QUERY PARAMETERS'}</span><span>Captured · Read-only</span></div>
    <div className="pp-kv-detail-heading"><span>ON</span><span>KEY</span><span>VALUE</span><span>SOURCE</span><span/></div>
    {rows.map((row,i)=><div className="pp-kv-detail-row" key={i}>
      <label className="pp-kv-detail-checkbox"><input type="checkbox" checked disabled aria-label="Included in captured request"/></label>
      <input value={row.key} readOnly aria-label="Captured key"/>
      <input value={row.value} readOnly title={row.value} aria-label="Captured value"/>
      <input value="Snapshot" readOnly aria-label="Source"/>
      <button type="button" className="icon-btn" disabled aria-label="Read-only field"><Lock size={15}/></button>
    </div>)}
    {!rows.length&&<div className="pp-body-empty">No {headers?'headers':form?'form fields':'query parameters'} captured.</div>}
  </>;
}
export default function ExampleWorkbenchPanel({target:sourceTarget,historyEntry,onOpenHistoryDraft,theme,isDark,TextEditor,ResponsePane,RetroSelect,
  split,wideLayout,setSplit,splitPercent,setSplitPercent,responseMode,setResponseMode,panesRef,draggingRef,onSplitterMove,onSplitterEnd,onNotice}) {
  const history=sourceTarget.kind==='history';
  const target=useMemo(()=>history?historyPanelTarget(sourceTarget,historyEntry):sourceTarget,[sourceTarget,history,historyEntry]);
  const result=target.result||null;
  const snapshot=result?.requestSnapshot||(history?target.requestSnapshot:undefined);
  const method=snapshot?.method||(history?target.method:'')||'';
  const mode=snapshot?.bodyMode||'none';
  const {params,headers,formFields}=useMemo(()=>exampleRequestRows(snapshot),[snapshot]);
  const [reqTab,setReqTab]=useState('body'),[resTab,setResTab]=useState('body'),[responsePretty,setResponsePretty]=useState(true);
  const {responseText,responseType,responsePreviewPending}=useResponsePreview(result,resTab,responsePretty,'',responseMode!=='collapsed');
  const bodyType=mode==='none'?'None':snapshot?.contentType||({multipart:'multipart/form-data',urlencoded:'application/x-www-form-urlencoded',binary:'application/octet-stream'}[mode]||'text/plain');
  const authHeaders=headers.filter(row=>/authorization|api[-_]?key|token|cookie|credential|secret|signature/i.test(row.key));
  return <div className="pp-tester pp-example-readonly" aria-label={history?"Request and response history":"Saved request and response example"}>
    <div className="pp-crumb"><span>REST</span><ChevronRight size={13}/><span className="pp-editable-request-name" title={exampleTabLabel(target)}><span>{exampleTabLabel(target)}</span></span><span className="pp-crumb-sub">{history?'Request history':'Saved example'}</span>
      <span className="pp-sandbox-badge"><Lock size={13}/> Read-only · {history?'History':target.scope==='workspace'?'Cloud':'Local'}</span>
      <div className="pp-crumb-spacer"/><div className="pp-layout-actions"><span>Layout</span><button className={split==='horizontal'?'active':''} onClick={()=>setSplit('horizontal')} disabled={responseMode!=='expanded'} title="Request above response"><LayoutPanelTop size={16}/></button><button className={split==='vertical'?'active':''} onClick={()=>setSplit('vertical')} disabled={!wideLayout||responseMode!=='expanded'} title="Request to left of response"><Columns2 size={16}/></button></div>
    </div>
    <div className="pp-url-bar"><div className="pp-url-entry">
      {method&&<div className="pp-method-wrap"><RetroSelect className={`pp-method ${method.toLowerCase()}`} ariaLabel="Captured HTTP method" value={method} options={[{value:method,label:method,method:true}]} disabled/></div>}
      <div className="pp-url-input"><Link2 size={16}/><input className="pp-example-url" value={snapshot?.url||(history?target.url:'')||''} placeholder="Request snapshot not available" readOnly aria-label="Captured request URL" spellCheck={false}/></div>
    </div>{onOpenHistoryDraft&&<WorkbenchButton icon={CopyPlus} className="pp-history-open-draft" onClick={onOpenHistoryDraft}>Open as new request</WorkbenchButton>}</div>
    {target.description&&<div className="pp-example-readonly-note" title={target.description}>{target.description}</div>}
    <div className="pp-aw-mobile-pane-switch" role="group" aria-label="Focus request or response"><button type="button" aria-pressed={responseMode!=='maximized'} onClick={()=>setResponseMode('collapsed')}>Request</button><button type="button" aria-pressed={responseMode==='maximized'} onClick={()=>setResponseMode('maximized')}>Response</button></div>
    <div className={`pp-panes pp-${split} pp-response-${responseMode}`} ref={panesRef} style={{'--pp-split':`${splitPercent}%`}}>
      <section className="pp-request-pane">
        <div className="pp-pane-heading"><span className="pp-pane-title"><Code2 size={15}/> Request</span><span className="pp-pane-meta">{snapshot?`${method} · ${headers.length} headers`:'Not captured'}</span><button type="button" className="pp-response-focus" aria-label={responseMode==='collapsed'?'Restore request and response':'Focus request'} title={responseMode==='collapsed'?'Restore request and response':'Focus request'} onClick={()=>setResponseMode(responseMode==='collapsed'?'expanded':'collapsed')}>{responseMode==='collapsed'?<Minimize2 size={14}/>:<Maximize2 size={14}/>}</button></div>
        <div className="pp-panel-tabs">{[['params','Params',params.length],['headers','Headers',headers.length],['body','Body',0],['auth','Authorization',0]].map(([id,label,count])=><button key={id} className={reqTab===id?'active':''} aria-pressed={reqTab===id} onClick={()=>setReqTab(id)}>{label}{count>0&&<span className="pp-tiny-count">{count}</span>}</button>)}</div>
        <div className="pp-panel-body pp-request-body">
          {!snapshot?<div className="pp-body-empty">{history?'Request payload is not available for this history entry.':'This example was saved without a request snapshot. The original request cannot be reconstructed. Send and save a new example to capture it.'}</div>:<>
            {reqTab==='params'&&<CapturedRows rows={params} kind="params"/>}
            {reqTab==='headers'&&<CapturedRows rows={headers} kind="headers"/>}
            {reqTab==='body'&&<div className="pp-body-composer">
              <div className="pp-body-toolbar"><div className="pp-body-format-label"><span>Body type</span><RetroSelect className="pp-body-format-select" ariaLabel="Captured body type" value={bodyType} options={[{value:bodyType,label:bodyType}]} disabled/></div><span>UTF-8</span></div>
              {mode==='raw'&&<div className="pp-body-code"><TextEditor readOnly outputTools fill defaultWrap value={snapshot.body||''} lang={languageFromMime(snapshot.contentType||'')} theme={isDark?'dark':'light'} minHeight="100%"/></div>}
              {mode==='none'&&<div className="pp-body-empty">No request body captured.</div>}
              {(mode==='urlencoded'||mode==='multipart')&&<CapturedRows kind="form" rows={formFields}/>}
              {mode==='binary'&&<div className="pp-binary-picker"><span>{snapshot.fileName||'Binary upload'} · File content not captured</span></div>}
            </div>}
            {reqTab==='auth'&&<><div className="pp-form-caption"><span>REQUEST AUTHORIZATION</span><span>Read-only</span></div><div className="pp-auth-form pp-request-auth"><p>Only captured request headers and query parameters are available. Authorization settings and literal credentials are not saved in the example.</p></div>{authHeaders.length>0&&<CapturedRows rows={authHeaders} kind="headers"/>}</>}
          </>}
        </div>
        <div className="pp-pane-footer"><ShieldCheck size={14}/><span>{snapshot?.truncated?'Request snapshot is incomplete.':snapshot?.source==='openapi'?'Contract example · Not a recorded request':snapshot?.source==='imported'?'Imported request example · Known credentials redacted':history?'Request history · Known credentials redacted':'Saved request · Known credentials redacted'}</span><span className="pp-footer-tail">Read-only</span></div>
      </section>
      <div role="separator" aria-label="Resize request and response panels" aria-orientation={split==='vertical'?'vertical':'horizontal'} aria-valuemin={22} aria-valuemax={78} aria-valuenow={Math.round(splitPercent)} tabIndex={0} title="Drag or use arrow keys to resize. Double-click to reset." onDoubleClick={()=>setSplitPercent(50)} onKeyDown={e=>{if(e.altKey||e.ctrlKey||e.metaKey)return;const next=splitPercentForKey(splitPercent,e.key,split,e.shiftKey);if(next!==null){e.preventDefault();setSplitPercent(next);}}} className="pp-splitter" onPointerDown={e=>{draggingRef.current=true;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={onSplitterMove} onPointerUp={onSplitterEnd} onPointerCancel={onSplitterEnd}><span className="pp-splitter-handle"/></div>
      <ResponsePane savedExample mode={responseMode} onModeChange={setResponseMode} result={result} loading={false} resTab={resTab} onResTabChange={setResTab} responsePretty={responsePretty} onResponsePrettyChange={setResponsePretty} responseText={responseText} responsePreviewPending={responsePreviewPending} responseType={responseType} exampleCount={0} onBeautify={()=>setResponsePretty(true)} onCopy={async()=>{try{await navigator.clipboard.writeText(responseText);onNotice?.('Response copied');}catch{onNotice?.('Unable to copy response');}}} isDark={isDark} Editor={TextEditor}/>
    </div>
  </div>;
}
