/** Combine variable scopes for display and codegen only. Never feed the merged
 * map into pm.environment or persist it as shared defaults. */
export function mergeRequestVariableUi({environmentUi,varsFromEnv,collectionRows=[],collectionValues={},globalValues={},collectionName='',editCollection,isSensitiveVariable}) {
  const collectionDefinitions=new Map(collectionRows.map(row=>[row.key,row]));
  for(const key of Object.keys(collectionValues)){
    const row=collectionDefinitions.get(key);
    collectionDefinitions.set(key,{...row,key,isRedacted:false,isSecret:isSensitiveVariable(key,row)});
  }
  const definitions=new Map(Object.keys(globalValues).map(key=>[key,{key,isSecret:isSensitiveVariable(key),isRedacted:false}]));
  for(const [key,row] of collectionDefinitions)definitions.set(key,row);
  for(const row of environmentUi.definitions||[]){
    // A readable collection fallback must not be marked restricted merely
    // because a different scope has a masked definition of the same name.
    if(!Object.hasOwn(collectionValues,row.key)||Object.hasOwn(environmentUi.variables,row.key))definitions.set(row.key,row);
  }
  const varsForRequest=(allowSecrets=true)=>{
    const values={...globalValues,...collectionValues};
    if(!allowSecrets)for(const key of Object.keys(values)){
      if(isSensitiveVariable(key,definitions.get(key)))values[key]='[REDACTED]';
    }
    return {...values,...varsFromEnv(allowSecrets)};
  };
  if(!collectionName)return {variableUi:Object.keys(globalValues).length?{...environmentUi,variables:varsForRequest(),definitions:[...definitions.values()]}:environmentUi,varsForRequest};
  return {
    varsForRequest,
    variableUi:{...environmentUi,variables:varsForRequest(),definitions:[...definitions.values()],
      source:`Collection · ${collectionName}${environmentUi.source==='No active environment'?'':` / ${environmentUi.source}`}`,
      onEditVariable:async(key,value)=>{
        if(Object.hasOwn(globalValues,key)&&!Object.hasOwn(collectionValues,key)&&!Object.hasOwn(environmentUi.variables,key))throw Error('Use pm.globals.set() to edit session globals.');
        const inEnvironment=Object.hasOwn(environmentUi.variables,key)||(!Object.hasOwn(collectionValues,key)&&environmentUi.definitions?.some(row=>row.key===key));
        if(inEnvironment&&environmentUi.onEditVariable)return environmentUi.onEditVariable(key,value);
        if(collectionDefinitions.has(key)||!environmentUi.onEditVariable)return editCollection(key,value);
        return environmentUi.onEditVariable(key,value);
      },
    },
  };
}
