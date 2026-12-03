// UI-only preference; does not store request data or graphics identifiers.
export const EXPLORER_RENDERING_KEY='pakpost_explorer_rendering_v1';
export function readExplorerRendering(){
  try{return globalThis.localStorage?.getItem(EXPLORER_RENDERING_KEY)==='standard'?'standard':'optimized';}
  catch{return 'optimized';}
}
export function supportsOffscreenRendering(){
  return !!globalThis.CSS?.supports?.('content-visibility','auto')&&
    !!globalThis.CSS?.supports?.('contain-intrinsic-block-size','auto 28px');
}
export function applyExplorerRendering(mode,{persist=false}={}){
  const value=mode==='standard'?'standard':'optimized';
  if(globalThis.document)document.documentElement.dataset.ppExplorerRendering=value;
  if(persist)try{globalThis.localStorage?.setItem(EXPLORER_RENDERING_KEY,value);}catch{}
  return value;
}
