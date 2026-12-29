// The manifest is generated from the existing build-owned package catalog.
// The worker never chooses a URL from user script or response content.
export function emitSandboxLibraryRecord(context,name,record){
  const source=JSON.stringify(record);
  const id=context.emitFile({type:'asset',name:`sandbox-lib-${name.replace(/[^a-zA-Z0-9_-]/g,'-')}.json`,source});
  return `{asset:import.meta.ROLLUP_FILE_URL_${id},chars:${source.length}}`;
}
