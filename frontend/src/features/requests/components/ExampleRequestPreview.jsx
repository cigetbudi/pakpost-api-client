import React from 'react';
export function ExampleRequestPreview({snapshot}){
  if(!snapshot)return <div className="pp-response-empty"><strong>No request snapshot</strong><p>Older examples did not capture the request. Send a new request to create a paired example.</p></div>;
  const data=snapshot;
  const block=(title,value)=><section style={{minWidth:0}}><strong>{title}</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',userSelect:'text',fontSize:12,padding:10,background:'var(--surface2)',border:'1px solid var(--border)',borderRadius:6,margin:'6px 0 12px'}}>{value||'—'}</pre></section>;
  return <div style={{padding:12,minWidth:0}}>{block('Request',`${data.method} ${data.url}`)}{block('Headers (prepared, not wire capture)',JSON.stringify(data.headers,null,2))}{block('Query parameters',JSON.stringify([...new URL(data.url).searchParams].map(([key,value])=>({key,value})),null,2))}{block('Body · '+data.bodyMode,data.bodyMode==='raw'?data.body:data.bodyMode==='binary'?data.fileName||'Binary file (bytes omitted)':data.bodyMode==='none'?'No body':JSON.stringify(data.formFields,null,2))}<p className="pp-side-hint">Known credential names redacted. File bytes omitted. {data.truncated?'Snapshot incomplete due to size limits. ':''}Review for other secrets and personal data before sharing.</p></div>;
}
