import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APPEARANCE_THEMES,PASTEL_IDS,normalizeAppearance,isDarkAppearance,applyAppearance,readAppearance,normalizePastelOptions,readPastelOptions,applyPastelOptions} from '../../src/features/settings/services/appearance.js';
import {PASTEL_THEMES} from '../../src/features/settings/services/pastelThemes.js';
const css=readFileSync(new URL('../../src/styles/pastel-collection.css',import.meta.url),'utf8');
test('15 unique themes, matching metadata and CSS',()=>{
  assert.equal(new Set([...APPEARANCE_THEMES.map(t=>t.id),...PASTEL_IDS]).size,15);
  assert.deepEqual(PASTEL_THEMES.map(t=>t.id),PASTEL_IDS);
  assert.equal(PASTEL_THEMES.filter(t=>t.group==='pastel').length,4);
  assert.equal(PASTEL_THEMES.filter(t=>t.group==='dark-pastel').length,8);
  for(const t of PASTEL_THEMES){assert.equal(normalizeAppearance(t.id),t.id);assert.equal(isDarkAppearance(t.id),t.mode==='dark');assert.equal(readAppearance({getItem:()=>t.id}),t.id);assert.ok(css.includes(`[data-pp-pastel="${t.id}"]`));assert.ok(t.swatches.every(c=>/^#[0-9a-f]{6}$/i.test(c)));}
});
test('pastel switch preserves mode-specific compatibility and clears stale theme',()=>{
  const root={dataset:{}};
  for(const t of PASTEL_THEMES){applyAppearance(root,t.id);assert.deepEqual(root.dataset,{theme:t.mode,ppPastel:t.id});}
  for(const id of ['light','dark','oled','dark-pink','unknown']){applyAppearance(root,id);assert.deepEqual(root.dataset,{theme:normalizeAppearance(id)});}
});
test('preferences validate defaults, persistence, malformed data and opt-in motion',()=>{
  assert.deepEqual(readPastelOptions(null),{decoration:true,ambient:false,speed:'slow'});
  assert.deepEqual(readPastelOptions({getItem:()=>'{broken'}),normalizePastelOptions());
  assert.deepEqual(normalizePastelOptions({ambient:'true',speed:'unsafe',decoration:false,gradient:false}),{decoration:false,ambient:false,speed:'slow'});
  const root={dataset:{}};applyPastelOptions(root,{decoration:false,ambient:true,speed:'fast'});assert.equal(root.dataset.ppAmbient,'off');
  applyPastelOptions(root,{ambient:true,speed:'normal'});assert.equal(root.dataset.ppAmbient,'normal');
});

test('pastel artwork and controls use solid fills and retire legacy gradient preference',()=>{
  assert.doesNotMatch(css, /(?:linear|radial|conic)-gradient\(/);
  const root={dataset:{ppGradient:'on'}};applyPastelOptions(root,{gradient:true});assert.equal(root.dataset.ppGradient,undefined);
  for(const t of PASTEL_THEMES){
    assert.equal(t.group,t.mode==='light'?'pastel':'dark-pastel');
    const art=readFileSync(new URL(`../../public/pastel-backdrops/${t.id}-story.svg`,import.meta.url),'utf8');
    assert.doesNotMatch(art, /<(?:linearGradient|radialGradient|filter|script|image)\b/);
  }
});

test('each theme and each surface has its own distinct static SVG',()=>{
  const unique=new Set();
  for(const t of PASTEL_THEMES)for(const role of ['story','float','request','sidebar','header']){
    const name=`${t.id}-${role}.svg`;
    const art=readFileSync(new URL(`../../public/pastel-backdrops/${name}`,import.meta.url),'utf8');
    assert.ok(css.includes(`/pastel-backdrops/${name}`));
    assert.match(art, /viewBox="0 0 \d+ \d+"/);
    assert.doesNotMatch(art, /<(?:linearGradient|radialGradient|filter|script|image|animate)\b/);
    assert.ok(!unique.has(art),name); unique.add(art);
  }
  assert.equal(unique.size,60);
  assert.doesNotMatch(css,/scaleX\(-1\)/);
});
