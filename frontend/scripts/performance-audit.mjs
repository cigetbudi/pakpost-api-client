#!/usr/bin/env node
// Dependency-free artifact audit. Reads Vite build output, never source or secrets.
import {readFileSync,readdirSync,writeFileSync,statSync,existsSync} from 'node:fs';
import {resolve,join,relative,extname} from 'node:path';
import {gzipSync} from 'node:zlib';

export function collectBundleMetrics(distDir) {
  const entry=join(distDir,'index.html');
  if(!existsSync(entry))throw new Error(`Missing ${entry}. Run bun run build first.`);
  const html=readFileSync(entry,'utf8');
  const files=[],libraryAssets=[];let fontBytes=0,fontFiles=0;
  const walk=(dir)=>{for(const item of readdirSync(dir,{withFileTypes:true})){
    const name=join(dir,item.name);
    if(item.isDirectory())walk(name);
    else if(item.isFile()&&/\.woff2?$/i.test(item.name)){fontBytes+=statSync(name).size;fontFiles++;}
    else if(item.isFile()&&/^sandbox-lib-[A-Za-z0-9_-]+\.json$/.test(item.name)){
      const data=readFileSync(name);libraryAssets.push({bytes:data.length,gzipBytes:gzipSync(data,{level:9}).length});
    }
    else if(item.isFile()&&['.js','.css'].includes(extname(item.name))){
      const size=statSync(name).size;
      files.push({name:relative(distDir,name).replaceAll('\\','/'),bytes:size,gzipBytes:gzipSync(readFileSync(name),{level:9}).length});
    }
  }};
  walk(distDir);
  // Vite emits entry <script type="module" ...> plus optional modulepreload links.
  const initialUrls=new Set();
  for(const tag of html.match(/<(?:script|link)\b[^>]*>/gi)||[]){
    if(!(/type=["']module["']/i.test(tag)||/rel=["'](?:modulepreload|stylesheet)["']/i.test(tag)))continue;
    const path=tag.match(/\b(?:src|href)=["']([^"']+)["']/i)?.[1];
    if(path)initialUrls.add(path.split('?')[0].replace(/^\//,''));
  }
  // Walk static imports transitively. Dynamic imports are deliberately excluded.
  const manifestPath=join(distDir,'.vite','manifest.json');
  const editorUrls=new Set();
  if(existsSync(manifestPath)){
    const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
    const addStatic=(key,urls,seen)=>{
      if(seen.has(key))return;
      seen.add(key);
      const chunk=manifest[key];
      if(!chunk)throw Error(`Missing manifest import: ${key}`);
      if(chunk.file)urls.add(chunk.file);
      for(const css of chunk.css||[])urls.add(css);
      for(const dependency of chunk.imports||[])addStatic(dependency,urls,seen);
    };
    const entries=Object.keys(manifest).filter(key=>manifest[key].isEntry);
    if(!entries.length)throw Error('No entry found in Vite manifest');
    for(const key of entries)addStatic(key,initialUrls,new Set());
    for(const key of Object.keys(manifest).filter(key=>/(?:^|\/)Editors\.jsx$/.test(key)))addStatic(key,editorUrls,new Set());
  }
  const initial=files.filter(f=>initialUrls.has(f.name));
  const js=files.filter(f=>f.name.endsWith('.js'));
  const css=files.filter(f=>f.name.endsWith('.css'));
  const sum=(items,field)=>items.reduce((n,f)=>n+f[field],0);
  const workers=js.filter(f=>/(?:^|\/)sandbox\.worker-[^/]+\.js$/i.test(f.name));
  const previewWorkers=js.filter(f=>/(?:^|\/)responsePreview\.worker-[^/]+\.js$/i.test(f.name));
  return {
    generatedAt:new Date().toISOString(),
    initialJsGzipBytes:sum(initial.filter(f=>f.name.endsWith('.js')),'gzipBytes'),
    initialCssGzipBytes:sum(initial.filter(f=>f.name.endsWith('.css')),'gzipBytes'),
    allJsGzipBytes:sum(js,'gzipBytes'),
    allCssGzipBytes:sum(css,'gzipBytes'),
    sandboxWorkerBytes:sum(workers,'bytes'),
    sandboxWorkerGzipBytes:sum(workers,'gzipBytes'),
    sandboxLibraryAssetBytes:sum(libraryAssets,'bytes'),
    sandboxLibraryAssetGzipBytes:sum(libraryAssets,'gzipBytes'),
    sandboxLibraryAssetFiles:libraryAssets.length,
    responsePreviewWorkerBytes:sum(previewWorkers,'bytes'),
    responsePreviewWorkerGzipBytes:sum(previewWorkers,'gzipBytes'),
    fontBytes,fontFiles,
    consoleChunkGzipBytes:sum(js.filter(f=>/PakpostConsole/i.test(f.name)),'gzipBytes'),
    editorChunkGzipBytes:sum(js.filter(f=>!initialUrls.has(f.name)&&(editorUrls.has(f.name)||/(?:^|\/)Editors-[^/]+\.js$/i.test(f.name))),'gzipBytes'),
    largestJsChunks:js.slice().sort((a,b)=>b.bytes-a.bytes).slice(0,5),
    toolsChunkGzipBytes:sum(js.filter(f=>/(?:^|\/)WorkbenchSidebars-[^/]+\.js$/i.test(f.name)),'gzipBytes'),
    initialAssets:initial.map(f=>f.name),
    jsFiles:js.length,
    cssFiles:css.length
  };
}

function parseArgs(argv){
  const options={dist:'dist',save:null,compare:null};
  for(let i=0;i<argv.length;i++){
    const key=argv[i];
    if(['--dist','--save','--compare'].includes(key)){
      if(!argv[i+1])throw Error(`Missing value for ${key}`);
      options[key.slice(2)]=argv[++i];
    } else throw Error(`Unknown option: ${key}`);
  }
  return options;
}

const KiB=n=>(n/1024).toFixed(1)+' KiB';
export function reportBundleMetrics(metrics,baseline=null){
  const lines=[
    'PakPost build performance audit (gzip, not browser memory/runtime measurements)',
    `  Initial JS:       ${KiB(metrics.initialJsGzipBytes)}`,
    `  Initial CSS:      ${KiB(metrics.initialCssGzipBytes)}`,
    `  Total JS chunks:  ${KiB(metrics.allJsGzipBytes)} (${metrics.jsFiles} files)`,
    `  Console chunk:    ${KiB(metrics.consoleChunkGzipBytes)} (loads on demand)`,
    `  Editor chunk:     ${KiB(metrics.editorChunkGzipBytes||0)} (loads on Body / Scripts / Response)`,
    `  Sandbox worker:   ${KiB(metrics.sandboxWorkerBytes||0)} raw / ${KiB(metrics.sandboxWorkerGzipBytes||0)} gzip (on script execution)`,
    `  Sandbox libraries: ${KiB(metrics.sandboxLibraryAssetBytes||0)} raw / ${KiB(metrics.sandboxLibraryAssetGzipBytes||0)} gzip (${metrics.sandboxLibraryAssetFiles||0} external assets)`,
    `  Preview worker:   ${KiB(metrics.responsePreviewWorkerBytes||0)} raw / ${KiB(metrics.responsePreviewWorkerGzipBytes||0)} gzip (large response only)`,
    `  Bundled fonts:    ${KiB(metrics.fontBytes||0)} (${metrics.fontFiles||0} files; not all downloaded at startup)`,
    `  Tools chunk:      ${KiB(metrics.toolsChunkGzipBytes||0)} (loads on Code / Import-Export)`,
    ...(metrics.largestJsChunks||[]).map(f=>`  Chunk: ${f.name} — ${KiB(f.bytes)} raw / ${KiB(f.gzipBytes)} gzip`),
    `  Entry assets:     ${metrics.initialAssets.join(', ')||'not detected'}`
  ];
  if(metrics.initialJsGzipBytes>300*1024)lines.push('  NOTE: Initial JS exceeds the provisional 300 KiB target. Profile before adjusting the budget.');
  if(metrics.consoleChunkGzipBytes===0)lines.push('  NOTE: No named Console chunk detected; inspect Vite output to confirm lazy loading.');
  if(!metrics.editorChunkGzipBytes)lines.push('  NOTE: No named Editor chunk detected; inspect Vite output to confirm code splitting.');
  if(baseline){
    const oldWorker=baseline.largestJsChunks?.find(f=>/(?:^|\/)sandbox\.worker-[^/]+\.js$/i.test(f.name));
    baseline={...baseline,sandboxWorkerBytes:baseline.sandboxWorkerBytes??oldWorker?.bytes,sandboxWorkerGzipBytes:baseline.sandboxWorkerGzipBytes??oldWorker?.gzipBytes};
    for(const [key,label] of [['initialJsGzipBytes','Initial JS gzip'],['initialCssGzipBytes','Initial CSS gzip'],['sandboxWorkerBytes','Sandbox worker raw'],['sandboxWorkerGzipBytes','Sandbox worker gzip'],['fontBytes','Bundled fonts']]){
      if(!Number.isFinite(baseline[key]))continue;
      const delta=metrics[key]-baseline[key],sign=delta>=0?'+':'';
      lines.push(`  ${label} vs baseline: ${sign}${KiB(delta)}`);
    }
    const delta=metrics.initialJsGzipBytes-(baseline.initialJsGzipBytes||0);
    if(delta>15*1024)lines.push('  WARNING: Initial JS grew by more than 15 KiB gzip. Investigate new eager dependencies.');
  }
  return lines.join('\n');
}

if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname){
  try{
    const options=parseArgs(process.argv.slice(2));
    const metrics=collectBundleMetrics(resolve(options.dist));
    const baseline=options.compare?JSON.parse(readFileSync(resolve(options.compare),'utf8')):null;
    console.log(reportBundleMetrics(metrics,baseline));
    if(options.save){writeFileSync(resolve(options.save),JSON.stringify(metrics,null,2)+'\n');console.log(`  Baseline saved: ${options.save}`);}
  } catch(error){console.error('Performance audit:',error.message);process.exitCode=1;}
}
