// Display-only projection. Never expose literal credentials or variable names.
export function authorizationHeaderPreview(auth={}){
  if(auth.authType==='bearer')return {key:'Authorization',value:auth.bearerToken?.trim()?'Bearer ***':'',scheme:'Bearer'};
  if(auth.authType==='basic')return {key:'Authorization',value:auth.basicUsername||auth.basicPassword?'Basic ***':'',scheme:'Basic'};
  if(auth.authType==='apiKey'&&auth.apiKeyIn!=='query'&&auth.apiKeyName?.trim())return {key:auth.apiKeyName.trim(),value:String(auth.apiKeyValue??'').trim()?'***':'',scheme:'API Key'};
  return null;
}
