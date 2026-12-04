/** Collection import budgets follow the actual destination, not login state. */
export const MAX_LOCAL_COLLECTIONS=200;
export const MAX_BROWSER_LOCAL_REQUESTS=500;
export const MAX_DESKTOP_LOCAL_REQUESTS=10000;
export const MAX_CLOUD_IMPORT_REQUESTS=200;
export const MAX_SESSION_IMPORT_REQUESTS=200;
export const isDesktopImport=()=>typeof window!=='undefined'&&!!window.__TAURI_INTERNALS__;
export const localRequestLimit=(desktop=isDesktopImport())=>desktop?MAX_DESKTOP_LOCAL_REQUESTS:MAX_BROWSER_LOCAL_REQUESTS;
export const collectionImportLimit=(destination,desktop=isDesktopImport())=>destination==='workspace'?MAX_CLOUD_IMPORT_REQUESTS:localRequestLimit(desktop);
export const collectionImportFileLimit=(destination,desktop=isDesktopImport())=>(destination==='local'&&desktop?32:3)*1024*1024;
export function validateImportFileSize(size,destination,desktop=isDesktopImport()){
  const limit=collectionImportFileLimit(destination,desktop);
  if(size>limit)throw Error(`Maximum collection import size is ${limit/1024/1024} MiB.`);
}
// Public parser calls default to the conservative Cloud-size budget. Only an
// explicit caller-provided destination budget can raise it, within the hard cap.
export function boundedImportLimit(limit=MAX_CLOUD_IMPORT_REQUESTS){
  if(!Number.isInteger(limit)||limit<1||limit>MAX_DESKTOP_LOCAL_REQUESTS)throw Error('Invalid collection import request limit');
  return limit;
}
