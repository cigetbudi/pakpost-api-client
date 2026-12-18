/** Presentation-only hints. Never evaluate source or read a variable value. */
const SETTERS=new Set([
  'pm.variables.set','pm.environment.set','pm.collectionVariables.set',
  'bru.setVar','bru.setEnvVar','bru.setCollectionVar',
  'insomnia.variables.set','insomnia.environment.set','insomnia.collectionVariables.set','insomnia.baseEnvironment.set'
]);
const NAME=/^[A-Za-z_][A-Za-z0-9_]*$/;
// Conservative lexical scan: comments, quoted strings, template strings and
// regex-like literals are opaque. This is not control-flow analysis.
const TOKEN=/\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\r\n])*"?|'(?:\\[\s\S]|[^'\\\r\n])*'?|`(?:\\[\s\S]|[^`\\])*`?|\/(?:\\[^\r\n]|\[(?:\\[^\r\n]|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[a-z]*|[A-Za-z_$][\w$]*|\?\.|[^\s]/g;
export function collectRuntimeVariableNames(...scripts){
  const names=new Set();
  for(const source of scripts){
    if(typeof source!=='string'||!source||source.length>64000)continue;
    const tokens=Array.from(source.matchAll(TOKEN),m=>m[0]).filter(t=>!t.startsWith('//')&&!t.startsWith('/*'));
    for(let i=0;i<tokens.length;i++){
      if(tokens[i-1]==='.'||tokens[i-1]==='?.')continue;
      if(!['pm','bru','insomnia'].includes(tokens[i]))continue;
      let j=i+1,method=tokens[i];
      while(j+1<tokens.length&&tokens[j]==='.'&&/^[A-Za-z_$][\w$]*$/.test(tokens[j+1])&&j-i<7){method+='.'+tokens[j+1];j+=2;}
      if(!SETTERS.has(method)||tokens[j]!=='('||tokens[j+2]!==',')continue;
      const literal=tokens[j+1]||'';
      if(literal.length<3||!['"',"'"].includes(literal[0])||literal.at(-1)!==literal[0])continue;
      const name=literal.slice(1,-1);
      if(NAME.test(name))names.add(name);
      if(names.size>=200)return [...names];
    }
  }
  return [...names];
}

/** Keep real values and authorization metadata intact. Only attach names to UI definitions. */
export function withRuntimeVariableUi(ui,names=[]){
  if(!ui||!names.length)return ui;
  const definitions=new Map((ui.definitions||[]).filter(v=>v?.key).map(v=>[v.key,v]));
  let changed=false;
  for(const key of names){
    const existing=definitions.get(key);
    if(!NAME.test(key)||Object.hasOwn(ui.variables||{},key)||existing?.isRedacted||existing?.runtimeHint)continue;
    definitions.set(key,{...existing,key,runtimeHint:true});changed=true;
  }
  return changed?{...ui,definitions:[...definitions.values()]}:ui;
}
