// Bounded JSON Schema subset; unsupported keywords fail explicitly (never pass
// a validation by silently ignoring unknown assertions). No remote $ref.
export const sandboxSchemaGuest=String.raw`
  const __schemaEqual=(a,b)=>a===b||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&__schemaEqual(a[k],b[k])));
  function __validateSchema(value,root){
    let budget=10000;
    const known=new Set(['$schema','$id','id','title','description','default','examples','$comment','definitions','$defs','$ref','type','enum','const','required','properties','additionalProperties','items','minItems','maxItems','uniqueItems','minLength','maxLength','pattern','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','minProperties','maxProperties','allOf','anyOf','oneOf','not']);
    const type=(v,t)=>t==='null'?v===null:t==='array'?Array.isArray(v):t==='object'?v!==null&&typeof v==='object'&&!Array.isArray(v):t==='integer'?Number.isInteger(v):t==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===t;
    const at=(s,v,path,depth)=>{
      if(--budget<0||depth>64)throw Error('JSON Schema validation limit exceeded');
      if(s===true)return null;if(s===false)return path+': false schema';
      if(!s||typeof s!=='object'||Array.isArray(s))throw Error('Invalid JSON Schema');
      for(const k of Object.keys(s))if(!known.has(k))throw Error('Unsupported JSON Schema keyword: '+k);
      const issue=msg=>path+': '+msg;
      if(s.$ref!==undefined){if(typeof s.$ref!=='string'||!s.$ref.startsWith('#/'))throw Error('Only local JSON Schema $ref is supported');let ref=root;for(const raw of s.$ref.slice(2).split('/')){const key=raw.replace(/~1/g,'/').replace(/~0/g,'~');if(!ref||!Object.hasOwn(ref,key))throw Error('Unresolved JSON Schema $ref');ref=ref[key];}const result=at(ref,v,path,depth+1);if(result)return result;}
      if(s.type!==undefined&&!(Array.isArray(s.type)?s.type:[s.type]).some(t=>type(v,t)))return issue('unexpected type');
      if(s.enum!==undefined&&(!Array.isArray(s.enum)||!s.enum.some(x=>__schemaEqual(x,v))))return issue('not in enum');
      if(Object.hasOwn(s,'const')&&!__schemaEqual(s.const,v))return issue('const mismatch');
      for(const key of ['allOf','anyOf','oneOf'])if(s[key]!==undefined){if(!Array.isArray(s[key])||!s[key].length)throw Error('Invalid '+key);const results=s[key].map(x=>at(x,v,path,depth+1));const matches=results.filter(x=>x===null).length;if(key==='allOf'&&matches!==results.length||key==='anyOf'&&matches===0||key==='oneOf'&&matches!==1)return issue(key+' mismatch');}
      if(s.not!==undefined&&at(s.not,v,path,depth+1)===null)return issue('not mismatch');
      if(typeof v==='string'){const n=Array.from(v).length;if(s.minLength!==undefined&&n<s.minLength||s.maxLength!==undefined&&n>s.maxLength)return issue('string length');if(s.pattern!==undefined&&!new RegExp(s.pattern).test(v))return issue('pattern mismatch');}
      if(typeof v==='number'){if(s.minimum!==undefined&&(s.exclusiveMinimum===true?v<=s.minimum:v<s.minimum)||s.maximum!==undefined&&(s.exclusiveMaximum===true?v>=s.maximum:v>s.maximum)||typeof s.exclusiveMinimum==='number'&&v<=s.exclusiveMinimum||typeof s.exclusiveMaximum==='number'&&v>=s.exclusiveMaximum)return issue('numeric range');if(s.multipleOf!==undefined){if(!(s.multipleOf>0))throw Error('Invalid multipleOf');const n=v/s.multipleOf;if(Math.abs(n-Math.round(n))>1e-10)return issue('multipleOf mismatch');}}
      if(Array.isArray(v)){if(s.minItems!==undefined&&v.length<s.minItems||s.maxItems!==undefined&&v.length>s.maxItems)return issue('array length');if(s.uniqueItems){if(v.length>256)throw Error('uniqueItems quota exceeded');for(let i=0;i<v.length;i++)for(let j=0;j<i;j++)if(__schemaEqual(v[i],v[j]))return issue('duplicate array item');}if(s.items!==undefined){if(Array.isArray(s.items))throw Error('Tuple items are not supported');for(let i=0;i<v.length;i++){const result=at(s.items,v[i],path+'/'+i,depth+1);if(result)return result;}}}
      if(type(v,'object')){const keys=Object.keys(v);if(s.minProperties!==undefined&&keys.length<s.minProperties||s.maxProperties!==undefined&&keys.length>s.maxProperties)return issue('property count');if(s.required!==undefined){if(!Array.isArray(s.required))throw Error('Invalid required');for(const k of s.required)if(!Object.hasOwn(v,k))return issue('missing property '+k);}
        const properties=s.properties||{};for(const k of keys){const child=Object.hasOwn(properties,k)?properties[k]:s.additionalProperties;if(child!==undefined){const result=at(child,v[k],path+'/'+k,depth+1);if(result)return result;}}}
      return null;
    };
    return at(root,value,'$',0);
  }
  const __legacyTv4={error:null,validate(data,schema){const message=__validateSchema(data,schema);this.error=message?{message}:null;return !message;},validateResult(data,schema){const valid=this.validate(data,schema);return {valid,error:this.error,missing:[]};}};
`;
