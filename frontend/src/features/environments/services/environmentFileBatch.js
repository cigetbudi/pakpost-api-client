export const MAX_ENVIRONMENT_IMPORT_FILES=20;
export const MAX_ENVIRONMENT_IMPORT_FILE_BYTES=3*1024*1024;
export const MAX_ENVIRONMENT_IMPORT_BATCH_BYTES=12*1024*1024;
const MAX_BATCH_ENVIRONMENTS=50;

export function validateEnvironmentFileSelection(files){
  if(!files.length)throw Error('Choose at least one environment file.');
  if(files.length>MAX_ENVIRONMENT_IMPORT_FILES)throw Error(`Choose at most ${MAX_ENVIRONMENT_IMPORT_FILES} files at a time.`);
  if(files.reduce((total,file)=>total+file.size,0)>MAX_ENVIRONMENT_IMPORT_BATCH_BYTES)throw Error('Maximum total environment import size is 12 MB.');
}

// Read sequentially, keep existing format validation, and never expose raw input
// or parser exceptions (which can contain credential values) in the notice.
export async function prepareEnvironmentFiles(files,{parseDocument,parseYaml}){
  validateEnvironmentFileSelection(files);
  const environments=[],failed=[];
  let accepted=0;
  for(const file of files){
    const name=String(file.name||'Environment file').slice(0,120);
    if(file.size>MAX_ENVIRONMENT_IMPORT_FILE_BYTES){failed.push({name,reason:'exceeds 3 MB'});continue;}
    let source;
    try{source=await file.text();}catch{failed.push({name,reason:'could not read file'});continue;}
    let doc,parsed;
    try{
      try{doc=JSON.parse(source);}catch{doc=await parseYaml(source);}
      parsed=parseDocument(doc);
    }catch{failed.push({name,reason:'invalid environment document'});continue;}
    if(!parsed?.length){failed.push({name,reason:'unsupported or empty environment document'});continue;}
    if(environments.length+parsed.length>MAX_BATCH_ENVIRONMENTS){failed.push({name,reason:`batch limit of ${MAX_BATCH_ENVIRONMENTS} environments`});continue;}
    environments.push(...parsed);accepted++;
  }
  return {environments,accepted,failed};
}

export function summarizeEnvironmentFileFailures(failed){
  const shown=failed.slice(0,3).map(({name,reason})=>`${name} (${reason})`);
  return `${failed.length} file(s) skipped: ${shown.join('; ')}${failed.length>shown.length?`; +${failed.length-shown.length} more`:''}.`;
}
