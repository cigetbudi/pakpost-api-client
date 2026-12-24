import React, {useState} from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { APPEARANCE_THEMES, PASTEL_IDS, PASTEL_OPTIONS_KEY, applyPastelOptions, normalizePastelOptions, readPastelOptions } from '../services/appearance.js';
import { PASTEL_THEMES } from '../services/pastelThemes.js';

const groups = [ ['Classic', APPEARANCE_THEMES], ['Light Pastel Collection', PASTEL_THEMES.filter(t=>t.group==='pastel')], ['Dark Pastel Collection', PASTEL_THEMES.filter(t=>t.group==='dark-pastel')] ];

function ThemeCard({theme:t,active,onChange}) {
  const [bg,panel,secondary,primary] = t.swatches;
  return <button type="button" role="radio" aria-checked={active} className={`pp-theme-option ${active?'active':''}`} onClick={()=>onChange(t.id)}>
    <svg className="pp-pastel-thumbnail" viewBox="0 0 144 82" aria-hidden="true">
      <rect width="144" height="82" rx="5" fill={bg}/><rect x="1" y="1" width="142" height="12" rx="4" fill={panel}/>
      <rect x="1" y="14" width="12" height="67" fill={panel}/><rect x="3" y="18" width="8" height="10" rx="2" fill={primary}/>
      <rect x="17" y="18" width="71" height="7" rx="2" fill={panel}/><rect x="91" y="18" width="17" height="7" rx="2" fill={primary}/>
      <rect x="17" y="29" width="91" height="22" rx="3" fill={panel} stroke={secondary} strokeOpacity=".6"/>
      <rect x="17" y="54" width="91" height="24" rx="3" fill={panel} stroke={secondary} strokeOpacity=".6"/>
      <rect x="112" y="18" width="28" height="60" rx="3" fill={panel} stroke={secondary} strokeOpacity=".6"/>
      {[34,39,44].map(y=><rect key={y} x="22" y={y} width={y+4} height="1.5" rx=".75" fill={primary} opacity=".7"/>)}
      {[25,35,45,61].map(y=><rect key={y} x="116" y={y} width="20" height="2" rx="1" fill={secondary}/>)}
      {t.scene&&<image href={`/pastel-backdrops/${t.id}-story.svg`} x="18" y="55" width="48" height="22" preserveAspectRatio="xMinYMax meet"/>}
    </svg>
    <span className="pp-theme-option-copy"><strong>{t.name}</strong><small>{t.description}</small></span>
    <span className="pp-theme-choice">{active?<Check size={13}/>:t.mode==='light'?<Sun size={13}/>:<Moon size={13}/>}</span>
  </button>;
}

export function AppearanceSidebar({ value, onChange }) {
  const [options,setOptions] = useState(()=>readPastelOptions(globalThis.localStorage));
  const pastel = PASTEL_IDS.includes(value);
  function update(patch) {
    const next=normalizePastelOptions({...options,...patch});
    setOptions(next);
    applyPastelOptions(document.documentElement,next);
    try {localStorage.setItem(PASTEL_OPTIONS_KEY,JSON.stringify(next));} catch {}
  }
  return <div className="pp-appearance pp-pastel-appearance" aria-label="Appearance settings">
    <div className="pp-appearance-heading">
      <div className="pp-appearance-heading-icon"><Palette size={19}/></div>
      <div><strong>Appearance</strong><span>Choose your workspace theme</span></div>
    </div>
    <div role="radiogroup" aria-label="Color theme">
      {groups.map(([name,themes])=><section key={name} className="pp-theme-collection" aria-label={name}>
        <div className="pp-appearance-section-label">{name}</div>
        <div className="pp-appearance-options">{themes.map(t=><ThemeCard key={t.id} theme={t} active={value===t.id} onChange={onChange}/>)}</div>
      </section>)}
    </div>
    <section className="pp-pastel-options" aria-label="Pastel decoration">
      <h3>Pastel customization</h3><p>{pastel?'Personalize the selected pastel theme.':'These options apply when a pastel theme is selected.'}</p>
      <label className="pp-ux-check"><input type="checkbox" checked={options.decoration} onChange={e=>update({decoration:e.target.checked})}/> Decorative backgrounds</label>
      <label className="pp-ux-check"><input type="checkbox" checked={options.ambient} disabled={!options.decoration} onChange={e=>update({ambient:e.target.checked})}/> Ambient animations (optional)</label>
      <label className="pp-pastel-speed">Animation speed <select disabled={!options.decoration||!options.ambient} value={options.speed} onChange={e=>update({speed:e.target.value})}>{['slow','normal','fast'].map(speed=><option key={speed} value={speed}>{speed[0].toUpperCase()+speed.slice(1)}</option>)}</select></label>
      <button type="button" className="pp-ux-secondary" onClick={()=>update(normalizePastelOptions())}>Reset pastel options</button>
      <small>Flat colors only. Enable ambient animations for more visible movement. Motion pauses when the app is hidden and respects reduced motion and interface animation preferences.</small>
    </section>
    <div className="pp-appearance-note"><Monitor size={15}/><span>Applies instantly to the whole workbench and is remembered on this device. Request data and active environments are unchanged.</span></div>
  </div>;
}
