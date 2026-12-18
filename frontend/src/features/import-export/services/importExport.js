import {normalizeImportedAuthorization} from '../../requests/services/importedAuthorization.js';
import {isBrunoCollection,parseBrunoCollection} from './brunoJson.js';
import {isHoppscotchCollection,parseHoppscotchCollection} from './hoppscotchCollectionImport.js';
/** Stable public import/export API. Parsers are pure and never execute imported scripts. */
import {parseOpenApiCollection,parseInsomniaV4} from './portableFormats.js';
import {isInsomniaV5,parseInsomniaV5} from './insomniaV5Core.js';
import {parseInsomniaYaml} from './insomniaYaml.js';
import {parseEnvironmentDocument} from '../../environments/services/environmentImport.js';
import {isSensitiveVariable} from '../../environments/services/variableExperience.js';
import {safeString} from './draftFormat.js';
import {isCurl,parseCurl} from './curlImport.js';
import {parsePostmanCollection,postmanFolderDocs,pmScript} from './postmanImport.js';
import {parseSession} from './sessionFormats.js';
export {blankDraft} from './draftFormat.js';
export {shellWords,isCurl,parseCurl} from './curlImport.js';
export {parsePostmanCollection,postmanFolderDocs} from './postmanImport.js';
export {safeExportDraft,createPostmanCollection,createLocalPostmanExport} from './postmanExport.js';
export {parseSession,createSessionExport} from './sessionFormats.js';

export function parseImportText(text,options={}){
  if(isCurl(text))return {requests:[normalizeImportedAuthorization(parseCurl(text))],environments:[],kind:'curl'};
  let data;try{data=JSON.parse(text);}catch{
    if(/^\s*type:\s*['"]?(?:collection|environment)\.insomnia\.rest\/5\.0/m.test(text))return parseInsomniaV5(parseInsomniaYaml(text),options);
    if(/^\s*openapi:/m.test(text))throw Error('OpenAPI YAML is not supported. Import OpenAPI JSON instead.');
    throw Error('Invalid JSON. Paste cURL or choose OpenAPI 3.1, Insomnia v4, Postman, or Pakpost JSON.');
  }
  if(isInsomniaV5(data))return parseInsomniaV5(data,options);
  if(isHoppscotchCollection(data))return parseHoppscotchCollection(data,options);
  if(isBrunoCollection(data)){const parsed=parseBrunoCollection(data,options);if(data.environments?.length)parsed.environments=parseEnvironmentDocument({info:{type:'bruno-environment'},environments:data.environments});return parsed;}
  if(data?.format==='pakpost-workbench-session')return {...parseSession(data),kind:'pakpost'};
  // Insomnia exports with HTTP requests must still import those requests, not only envs.
  if(data?.__export_format===4&&Array.isArray(data.resources)&&data.resources.some(r=>r?._type==='request'))return parseInsomniaV4(data,options);
  const importedEnvironments=parseEnvironmentDocument(data);
  if(importedEnvironments)return {requests:[],environments:importedEnvironments,kind:'environment'};
  if(data?.openapi)return parseOpenApiCollection(data,options);
  if(data?.__export_format===4&&Array.isArray(data.resources))return parseInsomniaV4(data,options);
  if(Array.isArray(data?.item)){const requests=parsePostmanCollection(data,options);return {requests,environments:[],kind:'postman',collections:[{name:safeString(data.info?.name||'Imported collection'),documentation:safeString(data.info?.description),folderDocs:postmanFolderDocs(data.item),preScript:pmScript(data.event,'prerequest'),postScript:pmScript(data.event,'test'),variables:(Array.isArray(data.variable)?data.variable:[]).filter(v=>v?.key&&v.disabled!==true&&v.enabled!==false).slice(0,100).map(v=>({key:safeString(v.key),value:safeString(v.value),isSecret:v.type==='secret'||isSensitiveVariable(v.key)})),requests}]};}
  throw Error('Unsupported file. Use Hoppscotch/Postman/Insomnia environment JSON, OpenAPI 3.1 JSON, Postman v2.1, Pakpost session, or cURL.');
}
