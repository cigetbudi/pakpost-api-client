// Session-only visualization data. WeakMap prevents it entering draft/history exports.
const visualizations=new WeakMap();
export function rememberVisualization(response,visualization){if(response&&visualization)visualizations.set(response,visualization);}
export function readVisualization(response){return response?visualizations.get(response):undefined;}
const escape=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const own=(value,key)=>value!=null&&Object.hasOwn(Object(value),key);
function resolve(scope,path){
  if(path==='this'||path==='.')return scope.value;
  if(path==='@index')return scope.index;
  const parts=path.replace(/^this\./,'').split('.');let result=scope.value;
  for(const key of parts){if(!/^[\w-]+$/.test(key)||['__proto__','prototype','constructor'].includes(key)||!own(result,key))return undefined;result=result[key];}
  return result;
}
// Deliberately restricted Handlebars subset. No helpers, triple-braces, or raw output.
export function renderVisualizerTemplate(template,data){
  if(typeof template!=='string'||template.length>32768)throw Error('Invalid visualizer template');
  if(template.includes('{{{')||template.includes('}}}'))throw Error('Raw visualizer interpolation is not supported');
  const tokens=template.split(/(\{\{[^{}]*\}\})/g),root=[],stack=[{nodes:root}];
  for(const token of tokens){if(!token)continue;const frame=stack[stack.length-1];
    if(!token.startsWith('{{')){if(token.includes('{{')||token.includes('}}'))throw Error('Unsupported visualizer syntax');frame.nodes.push({text:token});continue;}
    const tag=token.slice(2,-2).trim();
    const open=tag.match(/^#(each|if)\s+([\w.@-]+)$/);
    if(open){if(stack.length>12)throw Error('Visualizer nesting limit');const block={kind:open[1],path:open[2],body:[],otherwise:[]};frame.nodes.push(block);stack.push({nodes:block.body,block});}
    else if(tag==='else'){if(!frame.block||frame.nodes===frame.block.otherwise)throw Error('Invalid visualizer else');frame.nodes=frame.block.otherwise;}
    else if(tag.startsWith('/')){if(!frame.block||tag.slice(1)!==frame.block.kind)throw Error('Mismatched visualizer block');stack.pop();}
    else if(/^[\w.@-]+$/.test(tag))frame.nodes.push({path:tag});else throw Error('Unsupported visualizer expression');
  }
  if(stack.length!==1)throw Error('Unclosed visualizer block');let output='',budget=10000;
  function render(nodes,scope){for(const node of nodes){if(--budget<0)throw Error('Visualizer operation quota exceeded');if(node.text!==undefined)output+=node.text;else if(node.kind==='each'){const arr=resolve(scope,node.path);if(Array.isArray(arr)&&arr.length){if(arr.length>500)throw Error('Visualizer row quota exceeded');arr.forEach((value,index)=>render(node.body,{value,index}));}else render(node.otherwise,scope);}else if(node.kind==='if'){const value=resolve(scope,node.path);render(value&&(!Array.isArray(value)||value.length)?node.body:node.otherwise,scope);}else{const value=resolve(scope,node.path);output+=escape(typeof value==='object'?JSON.stringify(value):value);}if(output.length>262144)throw Error('Visualizer output limit exceeded');}}
  render(root,{value:data});return output;
}
// Inert template parsing; only a narrow set of static markup is copied. Never
// copy attributes, CSS, links, scripts, forms, SVG, images or embedded documents.
export function safeVisualizerDocument(visualization,doc=globalThis.document){
  const html=visualization.renderedHtml??renderVisualizerTemplate(visualization.template,visualization.data);
  if(typeof html!=='string'||html.length>262144)throw Error('Invalid visualizer output');
  const input=doc.createElement('template');input.innerHTML=html;
  const output=doc.createElement('template');
  const allowed=new Set(['h1','h2','h3','h4','p','div','span','table','thead','tbody','tfoot','tr','th','td','ul','ol','li','strong','b','em','i','pre','code','hr','br','caption','small','section']);let count=0;
  function copy(source,target,depth=0){if(depth>64)throw Error('Visualizer DOM nesting limit exceeded');for(const child of source.childNodes){if(++count>10000)throw Error('Visualizer DOM quota exceeded');if(child.nodeType===3){target.append(doc.createTextNode(child.textContent));continue;}if(child.nodeType!==1||!allowed.has(child.localName)||child.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;const node=doc.createElement(child.localName);copy(child,node,depth+1);target.append(node);}}
  copy(input.content,output.content);
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>body{font:14px system-ui,sans-serif;color:#1f2937;padding:16px;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d1d5db;padding:8px;text-align:left}th{background:#f3f4f6}pre{white-space:pre-wrap}</style></head><body>${output.innerHTML}</body></html>`;
}
