import {stringify} from 'yaml';
const yamlFile=filename=>/\.ya?ml$/i.test(filename);
export const exportDocumentMime=filename=>yamlFile(filename)?'application/yaml':'application/json';
export function serializeExportDocument(data,filename){
  if(!yamlFile(filename))return JSON.stringify(data,null,2)+'\n';
  if(!['collection.insomnia.rest/5.0','environment.insomnia.rest/5.0'].includes(data?.type))throw Error('Unsupported YAML export document.');
  // Keep type first: Insomnia 13.5 checks this exact prefix before parsing.
  const {type,...rest}=data;
  const output=stringify({type,...rest},{lineWidth:0,aliasDuplicateObjects:false});
  if(!output.startsWith('type: '))throw Error('Invalid Insomnia YAML export prefix.');
  return output;
}
