import React,{useState} from 'react';
import {readAlpn,writeAlpn} from '../../requests/services/networkSession.js';
export function NetworkSettings(){
  const [enabled,setEnabled]=useState(()=>readAlpn());
  return <><h2>Network</h2><p>HTTP transport preferences for outgoing API requests.</p>
    <div className="pp-settings-privacy"><div><label><input type="checkbox" checked={enabled} onChange={e=>{const next=e.target.checked;setEnabled(next);writeAlpn(undefined,next);}}/> <strong>Enable ALPN</strong></label>
      <p>Allow TLS application protocol negotiation. Disable only for servers that cannot handle ALPN. Applies to Desktop Native and Secure Proxy; Browser and Extension negotiate TLS themselves.</p><p>Certificate validation remains enabled. Changing this preference does not replay a request.</p></div></div>
    <div className="pp-settings-privacy"><div><strong>Cookies</strong><p>Manage session-only API cookies from the Cookies button in the REST footer. No cookie values are saved to disk or shared with other workspaces.</p></div></div></>;
}
