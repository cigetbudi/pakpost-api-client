// Modern browser + Tauri WebView targets support WOFF2. Keep all existing
// unicode ranges, families, weights and font-display; only drop redundant
// WOFF fallback URLs when the same declaration already contains WOFF2.
export function preferWoff2(value){
  if(!/format\(\s*['"]?woff2['"]?\s*\)/i.test(value))return value;
  return value.replace(/,\s*url\(\s*(?:"[^"]*"|'[^']*'|[^)]+)\s*\)\s*format\(\s*['"]?woff['"]?\s*\)/gi,'');
}
export function fontWoff2Plugin(){
  return {postcssPlugin:'pakpost-woff2-font-fallback',Declaration(decl){
    if(decl.prop!=='src'||decl.parent?.type!=='atrule'||decl.parent.name!=='font-face')return;
    const family=decl.parent.nodes?.find(node=>node.prop==='font-family')?.value||'';
    if(!/^(?:['"])?(?:DM Sans|JetBrains Mono)(?:['"])?$/i.test(family.trim()))return;
    const next=preferWoff2(decl.value);if(next!==decl.value)decl.value=next;
  }};
}
