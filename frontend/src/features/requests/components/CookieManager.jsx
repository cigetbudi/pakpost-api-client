import React,{useEffect,useState} from 'react';
import {Cookie,Globe2,Plus,Search,Eye,EyeOff,Trash2,X} from 'lucide-react';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import '../../../styles/features/cookie-manager.css';

function domainUrl(value){
  const text=value.trim();
  if(!text||/^[a-z][a-z0-9+.-]*:\/\//i.test(text)&&!/^https?:\/\//i.test(text))return null;
  try{
    const url=new URL(/^https?:\/\//i.test(text)?text:`https://${text}`);
    return ['http:','https:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password&&!url.search&&!url.hash?url:null;
  }catch{return null;}
}

export function CookieManager({session,onClose}){
  const {jar,supported}=session;
  const [,refresh]=useState(0),[domains,setDomains]=useState([]),[domainInput,setDomainInput]=useState(''),[search,setSearch]=useState('');
  const [selectedHost,setSelectedHost]=useState(''),[selectedId,setSelectedId]=useState(''),[revealed,setRevealed]=useState(false);
  const [adding,setAdding]=useState(false),[url,setUrl]=useState(''),[line,setLine]=useState(''),[error,setError]=useState(''),[confirmClear,setConfirmClear]=useState(false);
  useEffect(()=>jar.subscribe(()=>refresh(n=>n+1)),[jar]);
  const rows=jar.list(),groups=new Map(domains.map(d=>[d.host,{...d,rows:[]}]));
  for(const c of rows){
    if(!groups.has(c.host))groups.set(c.host,{host:c.host,url:`https://${c.host}/`,rows:[]});
    groups.get(c.host).rows.push(c);
  }
  const all=[...groups.values()].sort((a,b)=>a.host.localeCompare(b.host));
  const visible=all.filter(d=>d.host.toLowerCase().includes(search.trim().toLowerCase())||d.rows.some(c=>c.name.toLowerCase().includes(search.trim().toLowerCase())));
  const current=visible.find(d=>d.host===selectedHost)||visible[0];
  const selected=current?.rows.find(c=>c.id===selectedId);
  const hideDetails=()=>{setSelectedId('');setRevealed(false);setAdding(false);setLine('');setError('');};
  function selectDomain(host){setSelectedHost(host);hideDetails();}
  function addDomain(event){
    event.preventDefault();const parsed=domainUrl(domainInput);
    if(!parsed){setError('Enter a valid hostname or HTTP(S) URL.');return;}
    if(!groups.has(parsed.hostname)&&groups.size>=100){setError('Maximum 100 domains in this dialog.');return;}
    setDomains(old=>[...old.filter(d=>d.host!==parsed.hostname),{host:parsed.hostname,url:parsed.href}]);
    setDomainInput('');setSearch('');selectDomain(parsed.hostname);
  }
  function openAdd(){if(!current)return;hideDetails();setUrl(current.url);setAdding(true);}
  function addCookie(event){
    event.preventDefault();const parsed=domainUrl(url);
    if(!parsed||parsed.hostname!==current?.host){setError('Request URL must match the selected domain.');return;}
    if(!jar.capture(parsed.href,[line])){setError('Cookie rejected. Check name, value and attributes.');return;}
    setLine('');setAdding(false);setError('');
  }
  function clearAll(){jar.clear();setDomains([]);setSelectedHost('');hideDetails();setConfirmClear(false);}
  return <Dialog title="Cookies" subtitle="Manage API cookies for the current session" onClose={onClose} wide className="pp-cookie-dialog">
    <div className="pp-cookie-manager">
      {!supported?<div className="pp-cookie-empty"><Cookie size={30}/><strong>Cookie management unavailable</strong><p>Choose Desktop Native or Secure Proxy to capture and send API cookies. Browser and Extension do not expose Set-Cookie to PakPost.</p></div>:<>
        <div className="pp-cookie-toolbar">
          <div><strong>Manage Cookies</strong><small>{rows.length} {rows.length===1?'cookie':'cookies'} · {all.length} {all.length===1?'domain':'domains'}</small></div>
          <label className="pp-cookie-toggle"><input type="checkbox" checked={jar.enabled} onChange={e=>{jar.setEnabled(e.target.checked);setDomains([]);hideDetails();setConfirmClear(false);}}/><span>Auto store &amp; send</span></label>
        </div>
        <div className="pp-cookie-layout">
          <aside className="pp-cookie-domains" aria-label="Cookie domains">
            <form className="pp-cookie-domain-add" onSubmit={addDomain}>
              <label htmlFor="pp-cookie-domain">Add domain</label>
              <div><input id="pp-cookie-domain" value={domainInput} onChange={e=>setDomainInput(e.target.value)} placeholder="api.example.com" disabled={!jar.enabled} required autoComplete="off"/><button type="submit" title="Add domain" aria-label="Add domain" disabled={!jar.enabled}><Plus size={18}/></button></div>
            </form>
            <label className="pp-cookie-search"><Search size={15}/><input aria-label="Search domains and cookies" placeholder="Search domains or cookies" value={search} onChange={e=>{setSearch(e.target.value);hideDetails();}}/></label>
            <span className="pp-cookie-section-label">Domains</span>
            <div className="pp-cookie-domain-list">
              {visible.map(d=><button type="button" key={d.host} className={current?.host===d.host?'active':''} aria-pressed={current?.host===d.host} onClick={()=>selectDomain(d.host)}><Globe2 size={17}/><span>{d.host}</span><small>{d.rows.length}</small></button>)}
              {!visible.length&&<p>{all.length?'No matching domains.':'Domains appear when an API sets a cookie.'}</p>}
            </div>
          </aside>
          <section className="pp-cookie-content" aria-label="Domain cookies">
            {current?<>
              <div className="pp-cookie-domain-heading"><div><h3>{current.host}</h3><small>{current.rows.length} {current.rows.length===1?'cookie':'cookies'}</small></div><button type="button" className="pp-cookie-primary" disabled={!jar.enabled} onClick={openAdd}><Plus size={15}/> Add Cookie</button></div>
              {current.rows.length>0?<div className="pp-cookie-table"><table><thead><tr><th>Name</th><th>Path</th><th>Expires</th><th>Flags</th><th aria-label="Actions"/></tr></thead><tbody>
                {current.rows.map(c=><tr key={c.id} className={selected?.id===c.id?'selected':''}><td><button type="button" className="pp-cookie-name" aria-pressed={selected?.id===c.id} onClick={()=>{hideDetails();setSelectedHost(current.host);setSelectedId(c.id);}}>{c.name}</button></td><td>{c.path}</td><td>{c.expires===null?'Session':new Date(c.expires).toLocaleString()}</td><td><div className="pp-cookie-flags">{c.secure&&<span>Secure</span>}{c.httpOnly&&<span>HttpOnly</span>}{!c.secure&&!c.httpOnly&&'—'}</div></td><td><button className="pp-cookie-delete" type="button" aria-label={`Delete ${c.name}`} title={`Delete ${c.name}`} onClick={()=>{if(selected?.id===c.id)hideDetails();jar.remove(c.id);}}><Trash2 size={15}/></button></td></tr>)}
              </tbody></table></div>:!adding&&<div className="pp-cookie-empty"><Cookie size={28}/><strong>No cookies for this domain</strong><p>Send a request to this host or add a cookie manually.</p></div>}
              {selected&&!adding&&<div className="pp-cookie-detail"><div className="pp-cookie-detail-heading"><strong>{selected.name}</strong><button type="button" aria-label="Close cookie details" onClick={hideDetails}><X size={16}/></button></div><label>Value</label><div className="pp-cookie-value"><code>{revealed?selected.value:'••••••••'}</code><button type="button" onClick={()=>setRevealed(v=>!v)}>{revealed?<EyeOff size={15}/>:<Eye size={15}/>} {revealed?'Hide':'Reveal'}</button></div><small>Exact host: {selected.host} · Path: {selected.path}</small></div>}
              {adding&&<form className="pp-cookie-add" onSubmit={addCookie}><div className="pp-cookie-detail-heading"><strong>Add cookie</strong><button type="button" aria-label="Cancel adding cookie" onClick={hideDetails}><X size={16}/></button></div><label>Request URL<input value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://api.example.com/" required autoComplete="off"/></label><label>Set-Cookie value<input type="password" value={line} onChange={e=>setLine(e.target.value)} placeholder="name=value; Path=/; Secure" required autoComplete="off"/></label><small>Use standard Set-Cookie syntax. Values are not stored on disk.</small><div className="pp-cookie-form-actions"><button type="button" onClick={hideDetails}>Cancel</button><button className="pp-cookie-primary" type="submit" disabled={!jar.enabled}>Add cookie</button></div></form>}
            </>:<div className="pp-cookie-empty"><Cookie size={34}/><strong>{jar.enabled?'No domain selected':'Automatic cookies disabled'}</strong><p>{jar.enabled?'Add a domain or send an API request to get started.':'Enable auto store & send to manage cookies.'}</p></div>}
          </section>
        </div>
        {error&&<p className="pp-cookie-error" role="alert">{error}</p>}
        <div className="pp-cookie-footer"><div><span className="pp-cookie-session-dot"/> Session only · exact host matching<details><summary>Cookie privacy</summary><p>Cookies are kept in RAM and cleared when the context changes. Secure cookies require HTTPS. Parent-domain and partitioned cookies are rejected. Explicit Cookie headers take priority. Secure Proxy receives outgoing cookies; use Native for private APIs.</p></details></div>{confirmClear?<div className="pp-cookie-form-actions"><span>Clear all cookies?</span><button type="button" onClick={()=>setConfirmClear(false)}>Cancel</button><button type="button" className="pp-cookie-danger" onClick={clearAll}>Clear all</button></div>:<button type="button" className="pp-cookie-danger" disabled={!rows.length} onClick={()=>setConfirmClear(true)}><Trash2 size={15}/> Clear All Cookies</button>}</div>
      </>}
    </div>
  </Dialog>;
}
