import React,{useEffect,useRef,useState} from 'react';
import {Download,LockKeyhole,Upload} from 'lucide-react';
import {encryptBackup,decryptBackup} from '../../import-export/services/encryptedBackup.js';
import {collectionImportFileLimit} from '../../import-export/services/importLimits.js';

/** Encrypted portable export; decrypt into the ordinary Local import preview only. */
export function EncryptedBackupControls({disabled,hasSelection,includeSecrets,buildSelection,onRestore}){
  const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[file,setFile]=useState(null);
  const [mode,setMode]=useState('export'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const lock=useRef(false),mounted=useRef(false),picker=useRef(null);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
  const blocked=disabled||busy;
  function changeMode(value){if(lock.current)return;setMode(value);setPassword('');setConfirm('');setError('');setNotice('');setFile(null);}
  async function run(){
    if(blocked||lock.current)return;
    if(mode==='export'&&(!hasSelection||password!==confirm)){setError('Select Local items and confirm the password.');return;}
    if(mode==='restore'&&!file)return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    try{
      const maxBytes=collectionImportFileLimit('local');
      if(mode==='export'){
        const {filename,blob}=buildSelection();
        const encrypted=await encryptBackup(blob,password,{maxBytes,kind:/\.zip$/i.test(filename)?'zip':'json'});
        if(!mounted.current)return;
        const url=URL.createObjectURL(encrypted),a=document.createElement('a');a.href=url;a.download='pakpost-local-'+new Date().toISOString().slice(0,10)+'.pakbackup';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
        setNotice('Encrypted portable backup exported. Keep your password safe.');
      }else{
        const restored=await decryptBackup(file,password,{maxBytes});
        if(!mounted.current)return;
        onRestore(restored);setFile(null);if(picker.current)picker.current.value='';
        setNotice('Backup decrypted. Review the Local import preview above before importing.');
      }
    }catch(e){if(mounted.current)setError(e?.message||'Backup operation failed.');}
    finally{lock.current=false;if(mounted.current){setBusy(false);setPassword('');setConfirm('');}}
  }
  return <section aria-label="Encrypted portable backup" style={{display:'grid',gap:8}}>
    <div className="pp-side-divider"/><div className="pp-side-section-title"><LockKeyhole size={14}/> ENCRYPTED BACKUP</div>
    <p className="pp-side-hint">Password-protected export of selected Local collections and environments. Restore through Local import preview; this is not a full device snapshot.</p>
    <div className="pp-side-actions"><button type="button" aria-pressed={mode==='export'} disabled={blocked} onClick={()=>changeMode('export')}>Export</button><button type="button" aria-pressed={mode==='restore'} disabled={blocked} onClick={()=>changeMode('restore')}>Restore</button></div>
    {mode==='restore'&&<label className="pp-collection-file-picker"><Upload size={14}/><span>{file?.name||'Choose .pakbackup'}</span><input ref={picker} type="file" accept=".pakbackup" disabled={blocked} onChange={e=>{setFile(e.target.files?.[0]||null);setError('');}}/></label>}
    <label className="pp-side-field">Backup password<input type="password" aria-label="Backup password" autoComplete="off" maxLength={1024} disabled={blocked} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    {mode==='export'&&<><label className="pp-side-field">Confirm password<input type="password" aria-label="Confirm backup password" autoComplete="off" maxLength={1024} disabled={blocked} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label><p className="pp-side-hint">12+ characters. Uses the selected export format and existing credential-redaction policy. {includeSecrets?'Known sensitive values may be included.':'Known sensitive values are excluded by the exporter.'} Review bodies and scripts. Lost passwords cannot be recovered.</p></>}
    <div className="pp-side-actions"><button type="button" disabled={blocked||password.length<12||(mode==='export'?(!hasSelection||password!==confirm):!file)} onClick={run}>{mode==='export'?<Download size={14}/>:<Upload size={14}/>} {busy?'Working…':mode==='export'?'Export encrypted backup':'Decrypt for Local preview'}</button></div>
    {error&&<p className="pp-env-error" role="alert">{error}</p>}{notice&&<p className="pp-side-hint" role="status">{notice}</p>}
  </section>;
}
