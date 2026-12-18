/** Keep imported JavaScript inert until explicit Send/Runner. */
const MAX_SCRIPT_CHARS=64000;
export function scriptText(value){
  if(value==null)return '';
  if(typeof value!=='string')throw Error('Unsupported portable script source (expected text).');
  if(value.length>MAX_SCRIPT_CHARS)throw Error('Imported script exceeds 64000 characters.');
  return value;
}
// Independent source blocks avoid duplicate const/let bindings across hooks.
// Single scripts are kept byte-for-byte; merged hooks use Pakpost's execution order.
export function joinPortableScripts(...values){
  const scripts=values.map(scriptText).filter(x=>x.trim());
  return scriptText(scripts.length<=1?(scripts[0]||''):scripts.map(x=>';await (async function(){\n'+x+'\n}).call(this);').join('\n'));
}
export function brunoHooks(source={}){
  return {preScript:scriptText(source?.script?.req),postScript:joinPortableScripts(source?.script?.res,source?.tests)};
}
export function insomniaHooks(source={}){
  return {preScript:scriptText(source?.preRequestScript),postScript:scriptText(source?.afterResponseScript)};
}
export const hasHooks=source=>!!(source.preScript?.trim()||source.postScript?.trim());
