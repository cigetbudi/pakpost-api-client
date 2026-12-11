import {currentVariablePrefix,suggestVariables} from './urlSuggestions.js';
import {DYNAMIC_VARIABLES,isDynamicVariable} from './dynamicVariables.js';

// CodeMirror completion source: only variable names, never resolved values.
// Use the current line to bound work even for very large request bodies.
export function bodyVariableCompletions(variables={},definitions=[]){
  const blocked=new Set(definitions.filter(item=>item?.isRedacted).map(item=>item.key));
  const values=Object.fromEntries(Object.keys(variables).filter(key=>!blocked.has(key)).map(key=>[key,true]));
  return context=>{
    if(!context.state.selection.main.empty)return null;
    const line=context.state.doc.lineAt(context.pos);
    const cursor=context.pos-line.from;
    const prefix=currentVariablePrefix(line.text,cursor);
    if(!prefix)return null;
    const names=suggestVariables(line.text,cursor,values);
    // Dynamic variables are also discoverable before typing '$'.
    if(!prefix.query)names.push(...Object.keys(DYNAMIC_VARIABLES));
    if(!names.length)return null;
    // Replace a complete existing suffix, including CodeMirror's auto-closed
    // braces, while preserving adjacent JSON syntax and other document text.
    const suffix=/^[A-Za-z0-9_]*\s*\}\}/.exec(line.text.slice(cursor));
    return {from:line.from+prefix.start,to:context.pos+(suffix?.[0].length||0),filter:false,
      options:[...new Set(names)].map(name=>({label:`{{${name}}}`,apply:`{{${name}}}`,
        type:'variable',detail:isDynamicVariable(name)?'Dynamic':'Variable'}))};
  };
}
