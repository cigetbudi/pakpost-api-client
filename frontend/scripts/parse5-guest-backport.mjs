import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';

// Scoped build-time backport of parse5 upstream 9b57bf8 (GHSA-wp8c-jm64-5g84).
// Do not alter node_modules, replace the package version, or suppress audits.
export function patchParse5Preprocessor(source){
  const helper=String.raw`(?:isSurrogatePair|[\w$]+\.isSurrogatePair|\(0,\s*[\w$]+\.isSurrogatePair\))`;
  const old=new RegExp(String.raw`if\s*\(\s*(${helper})\(nextCp\)\s*\)\s*\{`,'g');
  const matches=[...source.matchAll(old)];
  if(matches.length!==1)throw Error('Unexpected parse5 preprocessor; review upstream backport before building');
  const match=matches[0];
  if(!source.includes('_processSurrogate(')||!source.includes('getSurrogatePairCodePoint'))throw Error('Unexpected parse5 surrogate processor');
  return source.slice(0,match.index)+`if (!${match[1]}(cp) && ${match[1]}(nextCp)) {`+source.slice(match.index+match[0].length);
}

export function parse5GuestBackport(){
  let patched=0;
  return {name:'pakpost-parse5-guest-backport',setup(builder){
    builder.onLoad({filter:/[\\/]parse5[\\/]dist[\\/](?:cjs[\\/])?tokenizer[\\/]preprocessor\.js$/},args=>{
      const pkg=JSON.parse(readFileSync(resolve(dirname(args.path),args.path.replaceAll('\\','/').includes('/dist/cjs/')?'../../../package.json':'../../package.json'),'utf8'));
      if(pkg.name!=='parse5'||pkg.version!=='7.3.0')throw Error('Review parse5 guest backport for '+pkg.version+' before building');
      const contents=patchParse5Preprocessor(readFileSync(args.path,'utf8'));
      patched++;
      return {contents,loader:'js',resolveDir:dirname(args.path)};
    });
    builder.onEnd(result=>{
      if(!result.errors.length&&!patched)return {errors:[{text:'parse5 guest backport did not match any bundled source; review before building'}]};
    });
  }};
}
