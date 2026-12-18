const validName=name=>typeof name==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(name)&&!['__proto__','constructor','prototype'].includes(name);
// Session-only: never serializes, persists, exports or returns a list of values.
export function createSessionVault(){
  const entries=new Map(),listeners=new Set();const notify=()=>{for(const fn of listeners)fn();};
  function check(name){if(!validName(name))throw Error('Invalid vault secret name');}
  return {
    names:()=>[...entries.keys()].sort(),
    get(name){check(name);return entries.get(name);},
    set(name,value){check(name);if(typeof value!=='string'||!value.length||value.length>8192)throw Error('Vault secret must be 1–8192 characters');if(entries.size>=100&&!entries.has(name))throw Error('Vault secret quota exceeded');entries.set(name,value);notify();},
    unset(name){check(name);entries.delete(name);notify();},
    clear(){entries.clear();notify();},
    subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);}
  };
}
export function createScriptVault(access,authorize,isCurrent=()=>true){
  const permissions=new Map();
  return (args,active=()=>true)=>{
    if(!isCurrent()||!active())throw Error('Vault session unavailable');
    const [method,name,value]=Array.isArray(args)?args:[];
    if(!['get','set','unset'].includes(method)||!validName(name))throw Error('Invalid vault operation');
    const key=method+':'+name;
    if(!permissions.has(key))permissions.set(key,Boolean(authorize?.({method,name})));
    if(!permissions.get(key))throw Error('Vault access denied');
    if(!isCurrent()||!active())throw Error('Vault operation cancelled or timed out');
    return access[method](name,value)??null;
  };
}
