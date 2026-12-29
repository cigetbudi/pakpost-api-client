// Recovery is not a credential vault. Preserve authored request content and variable
// references, but omit live execution output and known literal credentials.
const sensitive=/(authorization|cookie|secret|signature|password|passwd|token|api[-_ .]?key|bearer|credential|private[-_ .]?key)/i;
const ref=/^(?:(?:Bearer|Basic|Token)\s+)?(?:\{\{\s*[A-Za-z_$][\w.$-]*\s*\}\}|<<\s*[A-Za-z_$][\w.$-]*\s*>>)$/i;
const reference=value=>ref.test(String(value??'').trim())?String(value):'';
export function sanitizeRecoveryDraft(d,sanitizeExamples=()=>[]){
  if(!d||typeof d!=='object'||!Object.keys(d).length)return {};
  const custom=d.authType==='apiKey'?String(d.apiKeyName||'').trim().toLowerCase():'';
  const isSensitive=key=>sensitive.test(String(key))||!!custom&&String(key).trim().toLowerCase()===custom;
  const rows=value=>(Array.isArray(value)?value:[]).map(row=>{
    const {fileBase64,base64,...rest}=row||{};
    return {...rest,value:isSensitive(rest.key)?reference(rest.value):rest.value};
  });
  let url=String(d.url||'');
  // Strip userinfo even for unresolved URL templates; never resolve variables here.
  url=url.replace(/^((?:https?:)?\/\/)[^/?#]*@/i,'$1');
  const hash=url.indexOf('#');if(hash>=0)url=url.slice(0,hash);
  const query=url.indexOf('?');if(query>=0){
    url=url.slice(0,query+1)+url.slice(query+1).split('&').map(part=>{
      const eq=part.indexOf('=');if(eq<0)return part;
      let key=part.slice(0,eq),value=part.slice(eq+1);
      try{key=decodeURIComponent(key.replace(/\+/g,' '));value=decodeURIComponent(value);}catch{}
      return isSensitive(key)?part.slice(0,eq+1)+reference(value):part;
    }).join('&');
  }
  let body=d.body;
  // Redact known JSON keys without claiming arbitrary text/XML/scripts are secret-free.
  if(typeof body==='string'&&body){
    try{const value=JSON.parse(body);let changed=false;const pending=[value];
      while(pending.length){const v=pending.pop();if(!v||typeof v!=='object')continue;
        for(const key of Object.keys(v)){if(isSensitive(key)){const safe=reference(v[key]);if(v[key]!==safe){v[key]=safe;changed=true;}}else if(v[key]&&typeof v[key]==='object')pending.push(v[key]);}
      }
      if(changed)body=JSON.stringify(value,null,2);
    }catch{/* Preserve authored non-JSON and incomplete drafts. */}
  }
  return {...d,url,body,rows:rows(d.rows),params:rows(d.params),formFields:rows(d.formFields),
    bearerToken:reference(d.bearerToken),basicUsername:reference(d.basicUsername),basicPassword:reference(d.basicPassword),apiKeyValue:reference(d.apiKeyValue),
    binaryFile:{name:d.binaryFile?.name||'',base64:''},responseExamples:sanitizeExamples(d.responseExamples),
    result:null,prettyResponse:'',scriptLog:[],scriptTests:[],scriptError:'',scriptDiagnostic:null};
}
