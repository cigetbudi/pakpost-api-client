import {useLayoutEffect,useRef,useState} from 'react';
import {Eye,EyeOff} from 'lucide-react';
import './request-authorization.css';

// Reveal is presentation-only, scoped to this mounted field. Never persist it.
function CredentialInput({Input,initiallyVisible=false,ariaLabel,value,...props}){
  const [revealed,setRevealed]=useState(initiallyVisible);
  const [editing,setEditing]=useState(false);
  const shell=useRef(null),selection=useRef(null);
  const getInput=()=>shell.current?.querySelector('input.pp-variable-input');
  useLayoutEffect(()=>{
    const saved=selection.current;
    selection.current=null;
    const el=getInput();
    if(!saved||!el||document.activeElement!==el)return;
    el.setSelectionRange(saved.start,saved.end,saved.direction);
  },[revealed]);
  function toggle(){
    const el=getInput();
    if(el&&document.activeElement===el)selection.current={start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection};
    setRevealed(v=>!v);
  }
  // Native text while editing avoids overlay glyph/scroll drift. Keep existing
  // variable preview and quick edit when a revealed template is not being edited.
  const nativeText=!revealed||editing||!String(value??'').includes('{{');
  return <div ref={shell} className="pp-credential-shell"
    onFocusCapture={e=>{if(e.target===getInput())setEditing(true);}}
    onBlurCapture={e=>{if(e.target===getInput())setEditing(false);}}>
    <Input {...props} ariaLabel={ariaLabel} value={value} type={revealed?'text':'password'} nativeText={nativeText}/>
    <button type="button" className="pp-credential-eye" aria-label={`${revealed?'Hide':'Show'} ${ariaLabel}`} title={`${revealed?'Hide':'Show'} ${ariaLabel}`} onMouseDown={e=>e.preventDefault()} onClick={toggle}>
      {revealed?<EyeOff size={16} aria-hidden="true"/>:<Eye size={16} aria-hidden="true"/>}
    </button>
  </div>;
}

export default function RequestAuthorization({AUTH_OPTIONS,RetroSelect,VariableAwareInput,authType,bearerToken,basicUsername,basicPassword,apiKeyName,apiKeyValue,apiKeyIn,setAuthType,setBearerToken,setBasicUsername,setBasicPassword,setApiKeyName,setApiKeyValue,setApiKeyIn,variableUi}){
  return <>
    <div className="pp-form-caption"><span>REQUEST AUTHORIZATION</span><span>Applied when sending the request</span></div>
    <div className="pp-auth-form pp-request-auth">
      <div className={'pp-auth-type-row'+(authType==='none'?' is-no-auth':'')}>
        <div className="pp-auth-select"><span>Auth type</span><RetroSelect ariaLabel="Auth type" value={authType} onChange={setAuthType} options={AUTH_OPTIONS}/></div>
      </div>
      {authType==='bearer'&&<div className="pp-auth-credential pp-auth-wide"><span>Token</span><CredentialInput Input={VariableAwareInput} placeholder="{{AuthToken}} or paste bearer token" ariaLabel="Bearer token" value={bearerToken} onChange={value=>setBearerToken(value)} {...variableUi}/></div>}
      {authType==='basic'&&<>
        <div className="pp-auth-credential"><span>Username</span><CredentialInput Input={VariableAwareInput} placeholder="{{username}} or username" ariaLabel="Basic auth username" value={basicUsername} onChange={value=>setBasicUsername(value)} {...variableUi} initiallyVisible/></div>
        <div className="pp-auth-credential"><span>Password</span><CredentialInput Input={VariableAwareInput} placeholder="{{password}} or password" ariaLabel="Basic auth password" value={basicPassword} onChange={value=>setBasicPassword(value)} {...variableUi}/></div>
      </>}
      {authType==='apiKey'&&<>
        <div className="pp-auth-credential"><span>Key</span><CredentialInput Input={VariableAwareInput} placeholder="X-API-Key" ariaLabel="API key name" value={apiKeyName} onChange={value=>setApiKeyName(value)} {...variableUi} initiallyVisible/></div>
        <div className="pp-auth-select"><span>Add to</span><RetroSelect ariaLabel="API Key location" value={apiKeyIn} onChange={setApiKeyIn} options={[{value:'header',label:'Header'},{value:'query',label:'Query Param'}]}/></div>
        <div className="pp-auth-credential pp-auth-wide"><span>Value</span><CredentialInput Input={VariableAwareInput} placeholder="{{apiKey}}" ariaLabel="API key value" value={apiKeyValue} onChange={value=>setApiKeyValue(value)} {...variableUi}/></div>
      </>}
      {authType==='none'?<p>No automatic authorization. Custom Authorization headers remain available in Headers.</p>:<p>Literal credentials can be used to Send. Collection saves keep the auth type and variable references, but clear literal secrets in the saved copy. The current editor remains unchanged. Avoid screen sharing sensitive tokens.</p>}
    </div>
  </>;
}
