// Bruno permits hyphenated names; PakPost variables require identifiers.
export function brunoVariableName(name){
  const value=String(name??'');
  if(!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(value))throw Error(`Unsupported Bruno variable name: ${value}`);
  return value.replace(/-/g,'_');
}
export function brunoVariableTemplates(value){return String(value??'').replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_-]*)\s*\}\}/g,(match,key)=>key.includes('-')?`{{${brunoVariableName(key)}}}`:match);}
export function normalizeBrunoEnvironmentRows(rows,isSensitive){
  const result=new Map(),originalNames=new Map();
  for(const row of rows){
    if(row.enabled===false||!row.name.trim())continue;
    const key=brunoVariableName(row.name),fold=key.toLowerCase(),value=brunoVariableTemplates(row.value),isSecret=row.secret===true||isSensitive(row.name)||isSensitive(key);
    if(value.length>8192)throw Error(`Value is too long for Bruno variable: ${key}`);
    if(result.has(fold)){
      const prev=result.get(fold);
      if(originalNames.get(fold)!==row.name||prev.value!==value)throw Error(`Conflicting Bruno environment variables: ${key}`);
      prev.isSecret ||= isSecret;continue;
    }
    originalNames.set(fold,row.name);result.set(fold,{key,value,isSecret});
  }
  if(result.size>100)throw Error('Environment has more than 100 variables.');
  return [...result.values()];
}
