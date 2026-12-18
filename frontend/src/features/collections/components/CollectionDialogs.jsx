// Presentation-only composition: state, API calls and mutation stay in App until their controllers are extracted.
// Each dependency is explicit so this component can be tested independently.
export function CollectionDialogs(props) {
  const {
    ArrowDownToLine, Braces, CollectionVariablesEditor, Dialog, DocumentationEditor, FileJson, Suspense,
    applyCollectionVariableSession, canWorkspace, collectionTargetKey, collectionVariablesBusy, collectionVariablesData, collectionVariablesError, collectionVariablesFetchId,
    collectionVariablesLoading, collectionVariablesTarget, confirmExport, docBusy, documentationTarget, exportChoice, exportFormat,
    exportIncludeSecrets, readCollectionVariables, reloadCollectionVariables, resetCollectionVariableSession, saveCollectionVariableDefaults, saveDocumentation, selfMember,
    sessionCollectionVariables, setCollectionVariablesTarget, setDocumentationTarget, setExportChoice, setExportFormat, setExportIncludeSecrets,
    theme,
  } = props;
  return <>
    {documentationTarget&&<Dialog title={`Documentation · ${documentationTarget.type}`} subtitle="Write Markdown notes for OpenAPI/Postman exports." onClose={()=>setDocumentationTarget(null)}><DocumentationEditor key={`${documentationTarget.scope}:${documentationTarget.collectionId}:${documentationTarget.requestId||JSON.stringify(documentationTarget.folderPath||[])}`} title={documentationTarget.name||'Item'} initial={documentationTarget.initial} busy={docBusy} onCancel={()=>setDocumentationTarget(null)} onSave={saveDocumentation}/></Dialog>}
    {exportChoice&&<Dialog title={`Export ${exportChoice.kind}`} subtitle={`Export “${exportChoice.name}” as a downloadable JSON file.`} onClose={()=>setExportChoice(null)}>
      <div className="pp-export-export-options">
        <p>Format</p><div className="pp-export-export-choices">
          <button className={exportFormat==='postman'?'active':''} onClick={()=>setExportFormat('postman')}><FileJson size={17}/><span><strong>Postman JSON</strong><small>{exportChoice.kind==='environment'?'Postman environment':'Postman Collection v2.1'}</small></span></button>
          <button className={exportFormat==='openapi'?'active':''} onClick={()=>setExportFormat('openapi')}><Braces size={17}/><span><strong>OpenAPI 3.1</strong><small>{exportChoice.kind==='environment'?'Vendor-extension environment metadata':'API endpoint description'}</small></span></button>
          <button className={exportFormat==='bruno'?'active':''} onClick={()=>setExportFormat('bruno')}><FileJson size={17}/><span><strong>Bruno JSON</strong><small>{exportChoice.kind==='environment'?'Bruno environment':'HTTP collection · script source preserved'}</small></span></button>
          <button className={exportFormat==='bruno-native'?'active':''} onClick={()=>setExportFormat('bruno-native')}><FileJson size={17}/><span><strong>{exportChoice.kind==='environment'?'Bruno Native (.bru)':'Bruno Native ZIP (.bru)'}</strong><small>{exportChoice.kind==='environment'?'Native environment file':'Native folders, scripts and response examples'}</small></span></button>
          <button className={exportFormat==='insomnia'?'active':''} onClick={()=>setExportFormat('insomnia')}><FileJson size={17}/><span><strong>Insomnia v4 JSON</strong><small>Legacy format · examples on supported versions</small></span></button>
          <button className={exportFormat==='insomnia5'?'active':''} onClick={()=>setExportFormat('insomnia5')}><FileJson size={17}/><span><strong>Insomnia v5</strong><small>Native 5.1 YAML · examples on supported versions</small></span></button>
          <button className={exportFormat==='hoppscotch'?'active':''} onClick={()=>setExportFormat('hoppscotch')}><FileJson size={17}/><span><strong>Hoppscotch JSON</strong><small>{exportChoice.kind==='environment'?'Hoppscotch environment':'Native HTTP collection · folders and examples'}</small></span></button>
        </div>
        <label className="pp-export-export-secret"><input type="checkbox" checked={exportIncludeSecrets} onChange={e=>setExportIncludeSecrets(e.target.checked)}/> Include secret variable values / known sensitive headers</label>
        {exportIncludeSecrets&&<p className="pp-export-export-warning">The exported JSON may contain credentials. Store it securely.</p>}
        <p className="pp-export-export-note">Bruno and Insomnia preserve script source, not dialect conversions. Bruno collection variables and response examples are not translated. OpenAPI cannot execute Postman scripts; Insomnia v5 uses the native schema; older Insomnia versions may not display examples. Environment OpenAPI export uses an x-pakpost-environment extension. Always check scripts, payloads and examples for credentials; script literals are not automatically redacted.</p>
        {exportFormat==='hoppscotch'&&exportChoice.kind!=='environment'&&<p className="pp-export-export-note">Hoppscotch uses a different script dialect. Scripts, file bytes and binary responses are omitted. Legacy examples retain their response with an original-request-unavailable placeholder; review export notes before sending.</p>}
        <div className="pp-action-dialog-buttons"><button onClick={()=>setExportChoice(null)}>Cancel</button><button className="pp-modal-submit" onClick={confirmExport}><ArrowDownToLine size={15}/> Export JSON</button></div>
      </div>
    </Dialog>}

  </>;
}
