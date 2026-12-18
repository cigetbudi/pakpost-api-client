import React,{useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown,Search} from 'lucide-react';
import {environmentMenuPosition,filterEnvironmentOptions} from '../services/environmentSelectOptions.js';
import './environment-select.css';

// Searchable environment picker shared by REST and advanced Tools.
export function EnvironmentSelect({value,onChange,options=[],ariaLabel='Active environment',className='',title,disabled=false}) {
  const id=useId(),trigger=useRef(null),menu=useRef(null),search=useRef(null),list=useRef(null);
  const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0),[position,setPosition]=useState(null);
  const filtered=useMemo(()=>filterEnvironmentOptions(options,query),[options,query]);
  const label=options.find(o=>String(o.value)===String(value))?.label||'No environment';
  const activeIndex=Math.max(0,Math.min(active,filtered.length-1));
  const close=(restore=false)=>{setOpen(false);setPosition(null);if(restore)trigger.current?.focus();};
  function show(){setQuery('');setActive(Math.max(0,options.findIndex(o=>String(o.value)===String(value))));setOpen(true);}
  function choose(option){if(disabled||!option)return;onChange(option.value);close(true);}
  useLayoutEffect(()=>{
    if(!open)return;
    const measure=()=>{if(trigger.current)setPosition(environmentMenuPosition(trigger.current.getBoundingClientRect(),window.innerWidth,window.innerHeight,filtered.length));};
    measure();window.addEventListener('resize',measure);
    const scroll=e=>{if(!(e.target instanceof Node)||!menu.current?.contains(e.target))measure();};
    window.addEventListener('scroll',scroll,true);
    return()=>{window.removeEventListener('resize',measure);window.removeEventListener('scroll',scroll,true);};
  },[open,filtered.length]);
  useEffect(()=>{if(disabled){setOpen(false);setPosition(null);}},[disabled]);
  const positioned=!!position;
  useLayoutEffect(()=>{if(open&&positioned)search.current?.focus();},[open,positioned]);
  useLayoutEffect(()=>{
    if(!open||!positioned)return;
    const el=list.current,row=el?.querySelector('[data-option-index="'+activeIndex+'"]');
    if(!row)return;
    if(row.offsetTop<el.scrollTop)el.scrollTop=row.offsetTop;
    else if(row.offsetTop+row.offsetHeight>el.scrollTop+el.clientHeight)el.scrollTop=row.offsetTop+row.offsetHeight-el.clientHeight;
  },[open,positioned,activeIndex,query]);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!trigger.current?.contains(e.target)&&!menu.current?.contains(e.target))close();};
    const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}};
    document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);document.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape,true);};
  },[open]);
  function handleSearchKey(e){
    if(e.nativeEvent?.isComposing)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();e.stopPropagation();
      if(filtered.length)setActive((activeIndex+(e.key==='ArrowDown'?1:-1)+filtered.length)%filtered.length);
    }else if(e.key==='Enter'){
      e.preventDefault();e.stopPropagation();choose(filtered[activeIndex]);
    }
  }
  return <div className={`pp-retro-select ${className}`}>
    <button ref={trigger} type="button" className="pp-select-trigger" role="combobox" aria-label={ariaLabel}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} title={title} disabled={disabled}
      onClick={()=>open?close(true):show()} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!open)show();else search.current?.focus();}}}>
      <span className="pp-select-label">{label}</span><ChevronDown size={15} aria-hidden="true" className={open?'pp-select-chevron open':'pp-select-chevron'}/>
    </button>
    {open&&!disabled&&position&&createPortal(<div ref={menu} className="pp-select-popover pp-environment-select-menu" style={{position:'fixed',left:position.left,top:position.top,width:position.width}}>
      <div className="pp-environment-select-search"><Search size={15} aria-hidden="true"/><input ref={search} role="combobox" aria-label="Search environments" aria-autocomplete="list" aria-expanded="true" aria-controls={id}
        aria-activedescendant={filtered.length?`${id}-option-${activeIndex}`:undefined} value={query} placeholder="Search environments…" autoComplete="off" spellCheck={false}
        onChange={e=>{setQuery(e.target.value);setActive(0);if(list.current)list.current.scrollTop=0;}} onKeyDown={handleSearchKey}/></div>
      <div ref={list} id={id} role="listbox" aria-label={ariaLabel} className="pp-environment-select-list" style={{maxHeight:position.listHeight}}>
        {filtered.map((o,i)=><button key={o.value} id={`${id}-option-${i}`} data-option-index={i} type="button" role="option" tabIndex={-1} aria-selected={String(value)===String(o.value)}
          className={`pp-select-option ${i===activeIndex?'focused':''} ${String(value)===String(o.value)?'selected':''}`}
          onMouseDown={e=>e.preventDefault()} onMouseEnter={()=>setActive(i)} onClick={()=>choose(o)}>
          <span>{o.label}</span>{String(value)===String(o.value)&&<Check size={14} aria-hidden="true"/>}</button>)}
        {!filtered.length&&<div className="pp-environment-select-empty" role="status">No matching environments</div>}
      </div>
    </div>,document.body)}
  </div>;
}
