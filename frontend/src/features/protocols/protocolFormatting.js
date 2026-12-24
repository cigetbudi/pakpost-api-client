import {formatJsonLossless} from '../requests/services/jsonFormatting.js';

// Loaded only when Beautify is requested; binary and arbitrary text never enter a formatter.
export async function formatProtocolSource(source,language,maxOutput=65536){
  if(typeof source!=='string'||source.length>maxOutput)throw RangeError('Source exceeds editor limit');
  if(!source.trim())return source;
  if(language==='json')return formatJsonLossless(source,{template:true,maxOutput});
  if(language!=='graphql')throw Error('Unsupported format');
  const [prettier,graphql]=await Promise.all([
    import('prettier/standalone'),import('prettier/plugins/graphql'),
  ]);
  const formatted=await prettier.format(source,{parser:'graphql',plugins:[graphql],tabWidth:2});
  if(formatted.length>maxOutput)throw RangeError('Formatted query exceeds editor limit');
  return formatted;
}
