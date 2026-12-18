import React from 'react';
import {createPortal} from 'react-dom';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';
import {prettyJson} from '../../../utils/workbenchHelpers.js';
import './history-payload.css';

export function HistoryPayloadDialog({entry,onClose}) {
  const request=entry.payload?.request,response=entry.payload?.response;
  const [tab,setTab]=React.useState('request');
  return createPortal(<Dialog wide title="Request history" subtitle={`${entry.method} · HTTP ${entry.status} · ${entry.elapsed} ms`} onClose={onClose}>
    <div className="pp-history-payload">
      <p className="pp-history-url">{entry.url}</p>
      <p className="pp-muted-small">Payloads are session-only. Known credentials are redacted; other confidential data may remain. File bytes are not retained.</p>
      <div className="pp-history-payload-tabs" role="group" aria-label="History payload"><button type="button" aria-pressed={tab==='request'} onClick={()=>setTab('request')}>Request</button><button type="button" aria-pressed={tab==='response'} onClick={()=>setTab('response')}>Response</button></div>
      {!entry.payload?<p className="pp-body-empty">{entry.payloadReleased?'Only metadata is available. Older payloads are released when the session history memory budget is reached.':'Only metadata is available. Payloads are not retained after restarting or changing workspace/session.'}</p>:tab==='request'?request?<>
        <strong>Request headers</strong><pre>{JSON.stringify(request.headers,null,2)}</pre>
        <strong>Request body</strong><pre>{request.bodyMode==='binary'?'Binary file bytes omitted':request.bodyMode==='multipart'||request.bodyMode==='urlencoded'?JSON.stringify(request.formFields,null,2):prettyJson(request.body)||'No request body'}</pre>
        {request.truncated&&<p>Request snapshot is incomplete or exceeds the capture limit.</p>}
      </>:<p>Request snapshot unavailable.</p>:<>
        <strong>{response.statusCode} {response.reasonPhrase} · Response headers</strong><pre>{JSON.stringify(response.headers,null,2)}</pre>
        <strong>Response body</strong><pre>{response.isBinary?'Binary response omitted':prettyJson(response.body)||'No response body'}</pre>
        {response.truncated&&<p>Response snapshot is incomplete or exceeds the capture limit.</p>}
      </>}
    </div>
    <div className="pp-action-dialog-buttons"><button autoFocus type="button" onClick={onClose}>Close</button></div>
  </Dialog>,document.body);
}
