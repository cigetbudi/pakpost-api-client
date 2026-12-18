import {parseDocument} from 'yaml';
import {isInsomniaV5} from './insomniaV5Core.js';
// Insomnia v5 import accepts YAML and JSON. Native export must start with `type: `.
export function parseInsomniaYaml(source){
  if(typeof source!=='string'||new TextEncoder().encode(source).length>32*1024*1024)throw Error('Insomnia YAML exceeds import size limit.');
  const parsed=parseDocument(source,{strict:true,uniqueKeys:true,version:'1.2'});
  if(parsed.errors.length||parsed.warnings.length)throw Error('Invalid or unsupported Insomnia YAML.');
  const doc=parsed.toJS({maxAliasCount:0});
  if(!isInsomniaV5(doc))throw Error('Expected Insomnia v5 collection or environment YAML.');
  return doc;
}
