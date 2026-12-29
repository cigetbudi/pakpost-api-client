import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {packLibrarySource} from './pack-sandbox-library.mjs';
import {parse5GuestBackport} from './parse5-guest-backport.mjs';
import {emitSandboxLibraryRecord} from './sandbox-library-assets.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
// These are build-time dependencies only. The generated code is a string which
// is evaluated inside QuickJS, never imported/evaluated as host JS.
const entries={lodash:'lodash',moment:'moment',chai:'chai',ajv:'ajv','ajv-formats':'ajv-formats',tv4:'tv4',xml2js:'xml2js',cheerio:'cheerio',handlebars:'handlebars/dist/handlebars.js',buffer:'buffer',uuid:'uuid','csv-parse/sync':'csv-parse/sync',path:'path-browserify',url:'url/',punycode:'punycode/',querystring:'querystring-es3',assert:'assert/',events:'events/',util:'util/',string_decoder:'string_decoder/',stream:'stream-browserify',timers:'timers-browserify','@faker-js/faker':'@faker-js/faker/locale/en','moment-timezone':'moment-timezone'};
const packedCryptoSource=()=>packLibrarySource(readFileSync(require.resolve('crypto-js/crypto-js.js'),'utf8'));
const versions=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).dependencies;
let cached;
export function buildSandboxLibrarySources(){
  if(!cached)cached=(async()=>{
    const aliases=Object.fromEntries(Object.entries({buffer:'buffer/',events:'events/',stream:'stream-browserify',timers:'timers-browserify',util:'util/',string_decoder:'string_decoder/',process:'process/browser',assert:'assert/',path:'path-browserify',url:'url/',punycode:'punycode/',querystring:'querystring-es3'}).map(([key,value])=>[key,require.resolve(value)]));
    const results=await Promise.all(Object.entries(entries).map(async ([name,moduleName])=>{
      const result=await build({absWorkingDir:root,stdin:{contents:`module.exports = require(${JSON.stringify(moduleName)});`,resolveDir:root,sourcefile:`guest-${name}.cjs`},bundle:true,write:false,platform:'browser',format:'iife',globalName:'__pakpostPackage',target:'es2020',minify:true,legalComments:'inline',plugins:[...(name==='cheerio'?[parse5GuestBackport()]:[]),{name:'guest-browser-core',setup(builder){builder.onResolve({filter:/^(?:node:)?(?:buffer|events|stream|timers|util|string_decoder|process|assert|path|url|punycode|querystring)\/?$/},args=>{const key=args.path.replace(/^node:/,'').replace(/\/$/,'');return {path:aliases[key]};});}}],define:{global:'globalThis','process.env.NODE_ENV':'"production"'},inject:[fileURLToPath(new URL('./sandbox-library-shims.mjs',import.meta.url))],logLevel:'silent'});
      const source=result.outputFiles[0].text;
      if(source.length>3*1024*1024)throw Error(`Sandbox library ${name} exceeds 3 MiB bundle limit`);
      return [name,source];
    }));
    return Object.fromEntries(results);
  })().catch(error=>{cached=undefined;throw error;});
  return cached;
}
export function sandboxLibraryPlugin({split=false}={}){
  const id='virtual:pakpost-sandbox-libraries',resolved='\0'+id;
  return {name:'pakpost-sandbox-libraries',resolveId(value){if(value===id)return resolved;},async load(value){
    if(value!==resolved)return;
    const records=Object.fromEntries(Object.entries(await buildSandboxLibrarySources()).map(([name,source])=>[name,packLibrarySource(source)]));
    const crypto=packedCryptoSource();
    const encode=(name,record)=>split?emitSandboxLibraryRecord(this,name,record):JSON.stringify(record);
    const catalog='{'+Object.entries(records).map(([name,record])=>JSON.stringify(name)+':'+encode(name,record)).join(',')+'}';
    return 'export default '+catalog+'; export const cryptoSource='+encode('crypto-js',crypto)+'; export const versions='+JSON.stringify(Object.fromEntries(Object.keys(entries).filter(key=>versions[key]).map(key=>[key,versions[key]])))+';';
  }};
}
