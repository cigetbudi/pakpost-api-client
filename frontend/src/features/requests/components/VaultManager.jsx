import React,{useEffect,useState} from 'react';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import '../../../styles/features/cookie-manager.css';
export default function VaultManager({vault,onClose}){
  const [name,setName]=useState(''),[value,setValue]=useState(''),[error,setError]=useState(''),[,refresh]=useState(0);
  useEffect(()=>vault.subscribe(()=>refresh(n=>n+1)),[vault]);
  function save(event){event.preventDefault();try{vault.set(name.trim(),value);setName('');setValue('');setError('');}catch(e){setError(e.message);}}
  return <Dialog title="Session Vault" subtitle="Secrets for the current account and workspace session" onClose={onClose}>
    <div className="pp-cookie-manager">
      <p>Secrets are kept in memory only and cleared when the session changes or the app closes. Approved scripts can read and disclose secrets; only authorize trusted scripts.</p>
      <form className="pp-cookie-domain-add" onSubmit={save}>
        <label>Secret name<input value={name} onChange={e=>setName(e.target.value)} required autoComplete="off" placeholder="HMAC_SECRET"/></label>
        <label>Secret value<input type="password" value={value} onChange={e=>setValue(e.target.value)} required autoComplete="new-password"/></label>
        <button type="submit">Save secret for this session</button>
      </form>
      {error&&<p role="alert">{error}</p>}
      <div className="pp-cookie-table"><table><thead><tr><th>Name</th><th>Value</th><th>Action</th></tr></thead><tbody>{vault.names().map(key=><tr key={key}><td>{key}</td><td>••••••••</td><td><button type="button" onClick={()=>vault.unset(key)}>Remove</button></td></tr>)}</tbody></table></div>
      {!vault.names().length&&<p>No session secrets.</p>}
      <button type="button" disabled={!vault.names().length} onClick={()=>{if(globalThis.confirm('Remove all session secrets?'))vault.clear();}}>Clear session vault</button>
    </div>
  </Dialog>;
}
