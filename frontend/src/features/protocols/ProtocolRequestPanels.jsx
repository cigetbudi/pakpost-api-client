import React,{useState} from 'react';
import {RequestHeadersView} from '../requests/components/RequestHeadersView.jsx';
import {KeyValueEditor} from '../requests/components/KeyValueEditor.jsx';
import RequestAuthorization from '../requests/components/RequestAuthorization.jsx';
import {RetroSelect} from '../../components/ui/RetroSelect.jsx';
import {VariableAwareInput} from '../requests/components/VariableAwareInput.jsx';
import {ScriptEditor,TextEditor} from '../../app/components/DeferredFeatures.jsx';
import {AUTH_OPTIONS} from '../requests/services/authorization.js';
import {protocolSettings} from './requestSettings.js';
export function ProtocolHeaders({protocol,draft,update,variableUi,effective,desktop,busy}){
 const settings=protocolSettings(draft),subscription=protocol==='graphql'&&draft.mode==='subscription';
 const onChange=fn=>{if(!busy)update('settings',JSON.stringify({...settings,rows:fn(settings.rows)}));};
 // GraphQL subscription metadata is a connection_init payload, not HTTP headers.
 if(subscription||protocol==='grpc'||protocol==='sse')return <><KeyValueEditor kind="headers" rows={settings.rows} onChange={onChange} variableUi={variableUi} readOnly={false}/><p className="pp-proto-note">{subscription?'Sent in connection_init, not WebSocket handshake headers.':'Protocol-managed transport headers are set automatically.'}</p>{effective&&<KeyValueEditor kind="headers" rows={[]} readOnly generatedHeaders={effective.map(h=>({...h,description:h.source}))}/>}</>;
 return <RequestHeadersView Editor={KeyValueEditor} rows={settings.rows} onChange={onChange} variableUi={variableUi} effective={effective} loading={busy} auth={settings.auth} method="POST" format="application/json" body={draft.query} url={draft.url} interceptorMode={desktop?'native':'browser'}/>;
}
export function ProtocolAuthorization({draft,update,variableUi,busy}){
 const settings=protocolSettings(draft),auth=settings.auth;
 const set=(key,value)=>{if(!busy)update('settings',JSON.stringify({...settings,auth:{...auth,[key]:value,...(draft.mode==='subscription'&&key==='apiKeyIn'?{apiKeyIn:'header'}:{})}}));};
 return <><RequestAuthorization {...auth} AUTH_OPTIONS={AUTH_OPTIONS} RetroSelect={RetroSelect} VariableAwareInput={VariableAwareInput} variableUi={variableUi} {...Object.fromEntries(Object.keys(auth).map(key=>['set'+key[0].toUpperCase()+key.slice(1),value=>set(key,value)]))}/>{draft.mode==='subscription'&&<p className="pp-proto-note">Authorization is sent in connection_init. Query parameter authorization is not supported for subscriptions.</p>}</>;
}
export function ProtocolScripts({draft,update,phase,setPanel,theme,scriptState,busy}){
 const s=protocolSettings(draft),[jump,setJump]=useState(null),[diagnostic,setDiagnostic]=useState(null),[error,setError]=useState('');
 const set=(k,v)=>{if(!busy&&v.length<=32768)update('settings',JSON.stringify({...s,[k]:v}));};
 return <><p className="pp-proto-note">GraphQL HTTP scripts run in the REST QuickJS sandbox. Variables changed by scripts are session-local to this protocol. Additional HTTP calls, vault, cookies and saved-request execution are not enabled here.</p><React.Suspense fallback={<p>Opening Scripts…</p>}><ScriptEditor phase={phase} onPhaseChange={v=>setPanel(v==='pre'?'pre-script':'post-script')} preScript={s.preScript} postScript={s.postScript} setPreScript={v=>set('preScript',v)} setPostScript={v=>set('postScript',v)} scriptDiagnostic={diagnostic||scriptState.diagnostic} setScriptDiagnostic={setDiagnostic} scriptError={error||scriptState.error} setScriptError={setError} scriptJump={jump} setScriptJump={setJump} scriptLog={scriptState.logs} scriptTests={scriptState.tests} theme={theme} TextEditor={TextEditor}/></React.Suspense></>;
}
