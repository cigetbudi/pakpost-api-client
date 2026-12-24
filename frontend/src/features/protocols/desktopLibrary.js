import {readLibrary,decodeLibrary,validateLibrary} from './library.js';
import {assertLocalProtocolVariables} from './collectionVariables.js';
async function nativeInvoke(command,args){const {invoke}=await import('@tauri-apps/api/core');return invoke(command,args);}
function decode(protocol,result){if(!Number.isSafeInteger(result?.revision)||result.revision<1||result.revision>2147483647)throw Error('Invalid SQLite protocol revision');return {revision:result.revision,doc:assertLocalProtocolVariables(decodeLibrary(protocol,result.document))};}
export async function readDesktopProtocol(storage,protocol,accountId,invoke=nativeInvoke){
  const account=String(accountId||'guest');
  const current=await invoke('load_local_protocol_library',{account,protocol});
  if(current!==null)return decode(protocol,current);
  // First access only. Never delete or overwrite the browser backup; a failed
  // SQLite migration must not silently switch to writing localStorage.
  const doc=readLibrary(storage,protocol,account);
  return writeDesktopProtocol(protocol,account,0,doc,invoke);
}
export async function writeDesktopProtocol(protocol,accountId,revision,next,invoke=nativeInvoke){
  if(!Number.isSafeInteger(revision)||revision<0||revision>=2147483647)throw Error('Invalid SQLite protocol revision');
  const document=JSON.stringify(assertLocalProtocolVariables(validateLibrary(protocol,next)));
  const saved=decode(protocol,await invoke('save_local_protocol_library',{account:String(accountId||'guest'),protocol,revision,document}));
  if(saved.revision!==revision+1)throw Error('Unexpected SQLite protocol revision');
  return saved;
}
