import {formatResponsePreview,MAX_PREVIEW_INPUT} from './requestResponseView.js';
// One-shot local formatting worker. No fetch, storage or script evaluation.
self.onmessage=({data})=>{
  if(typeof data!=='string'||data.length>MAX_PREVIEW_INPUT){self.postMessage({error:true});return;}
  try{self.postMessage({text:formatResponsePreview(data)});}catch{self.postMessage({error:true});}
};
