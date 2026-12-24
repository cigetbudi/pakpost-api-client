import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,Eye,EyeOff,Pencil,X} from 'lucide-react';
import {currentVariablePrefix,insertVariable,suggestVariables} from '../services/urlSuggestions.js';
import {variableDescriptors} from '../../environments/services/variableExperience.js';
import {isDynamicVariable} from '../services/dynamicVariables.js';
import {createUrlEditHistory,urlSnapshot,urlHistoryShortcut} from '../services/urlEditHistory.js';

/** Portal keeps hover cards outside clipped panes; previews mask secrets until explicit reveal. */
export function VariablePopover({item,anchor,source,onEditVariable,onOpenEnvironments,onClose,onMouseEnter,onMouseLeave}){
  const [editing,setEditing]=useState(false);
  const [revealed,setRevealed]=useState(false);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const input=useRef(null);
  useEffect(()=>{setEditing(false);setRevealed(false);setError('');setDraft(item?.value??'');},[item?.key,item?.value]);
  useEffect(()=>{if(editing)input.current?.focus();},[editing]);
  useEffect(()=>{if(!item)return;const onKey=e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
  },[item,onClose]);
  if(!item||!anchor)return null;
  const width=Math.min(300,Math.max(220,window.innerWidth-16));
  const left=Math.max(8,Math.min(anchor.left,window.innerWidth-width-8));
  const top=anchor.bottom+8+198>window.innerHeight?Math.max(8,anchor.top-218):anchor.bottom+8;
  const empty=item.type==='empty';
  const known=item.type==='known'||empty;
  const restricted=item.type==='restricted';
  const runtime=item.type==='runtime';
  const masked=item.sensitive&&!revealed&&!empty;
  async function save(e){e.preventDefault();if(!onEditVariable)return;
    setBusy(true);setError('');try{await onEditVariable(item.key,draft);onClose();}catch(err){setError(err?.message||'Could not save variable.');}finally{setBusy(false);}}
  return createPortal(<div className="pp-var-popover" role="dialog" aria-label={`Variable ${item.key}`} style={{left,top,width}}
    onMouseDown={e=>e.stopPropagation()} onMouseEnter={onMouseEnter} onMouseLeave={e=>{if(!editing)onMouseLeave?.(e)}}>
    <div className="pp-var-popover-head"><span className="pp-var-popover-name">{'{{'+item.key+'}}'}</span><span className={`pp-var-status pp-var-status-${item.type}`}>{item.dynamic?'Dynamic':restricted?'Restricted':empty?'Empty value':known?'Resolved':runtime?'Runtime':'Unresolved'}</span><button type="button" className="pp-var-close" onClick={onClose} aria-label="Close variable details"><X size={14}/></button></div>
    <div className="pp-var-popover-source">{item.dynamic?'Generated locally per request':runtime?'Pre-request script':item.scopeLabel||source||'Active environment'}</div>
    {item.dynamic?<p className="pp-var-message">{item.description}. Generated when building a request; repeated references share a value within that request.</p>:runtime?<>{item.runtimePreview?<>
      <div className="pp-var-value-row"><span className="pp-var-value" aria-label="Last runtime value">{item.runtimePreview.masked?'••••••••••••':item.runtimePreview.value===''?'(empty value)':item.runtimePreview.value}{item.runtimePreview.truncated?'…':''}</span></div>
      <p className="pp-var-message">Last execution · Request scope · Session only{item.runtimePreview.masked?' · Masked':''}</p>
    </>:<p className="pp-var-message">No value captured yet. Send the request to preview a value if the pre-request setter executes.</p>}</>:editing?<form onSubmit={save} className="pp-var-edit-form">
      <label>Variable value<input ref={input} type={item.sensitive&&!revealed?'password':'text'} value={draft} onChange={e=>setDraft(e.target.value)} autoComplete="off" spellCheck={false}/></label>
      {item.sensitive&&<button type="button" className="pp-var-reveal" onClick={()=>setRevealed(v=>!v)}>{revealed?<EyeOff size={14}/>:<Eye size={14}/>} {revealed?'Hide':'Reveal'}</button>}
      {error&&<p role="alert" className="pp-var-edit-error">{error}</p>}
      <div className="pp-var-edit-actions"><button type="button" onClick={()=>setEditing(false)} disabled={busy}>Cancel</button><button type="submit" disabled={busy}><Check size={13}/> {busy?'Saving…':'Save'}</button></div>
    </form>:<>
      {known?<div className="pp-var-value-row"><span className="pp-var-value" aria-label={empty?'Empty variable value':masked?'Hidden secret value':'Resolved variable value'}>{masked?'••••••••••••':item.value||'(empty value)'}</span>{item.sensitive&&!empty&&<button type="button" className="pp-var-reveal" aria-label={revealed?'Hide value':'Reveal value'} onClick={()=>setRevealed(v=>!v)}>{revealed?<EyeOff size={15}/>:<Eye size={15}/>}</button>}</div>
      :<p className="pp-var-message">{restricted?'This workspace variable is restricted for your account.':'No value in the active variable scopes.'}</p>}
      {restricted?<p className="pp-var-message">Ask a workspace administrator to manage this value.</p>
      :onEditVariable?<button type="button" className="pp-var-edit-trigger" onClick={()=>{setDraft(known?item.value:'');setEditing(true);}}><Pencil size={14}/> {known?'Edit variable':'Create variable'}</button>
      :<button type="button" className="pp-var-edit-trigger" onClick={onOpenEnvironments}>Select an environment to edit</button>}
    </>}
  </div>,document.body);
}

/** Reusable inline text highlighting for URL, auth, headers, params and form data. */
export function VariableOverlay({value,variables={},definitions=[],source,onEditVariable,onOpenEnvironments,visualRef,className=''}){
  const [active,setActive]=useState(null);
  const timer=useRef(null);
  const [position,setPosition]=useState(null);
  const items=variableDescriptors(value,variables,definitions);
  const clear=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;};
  const close=()=>{clear();setActive(null);setPosition(null);};
  const leave=()=>{clear();timer.current=setTimeout(close,180);};
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  // A changed environment or edited input must close obsolete previews.
  useEffect(()=>{close();},[value,source]);
  const current=active?items.find(x=>x.key===active):null;
  return <>
    {value&&<div className={`pp-variable-highlight ${className}`} aria-hidden="false" ref={visualRef}>
      {items.map((part,i)=>!part.key?<span className="pp-var-text" aria-hidden="true" key={i}>{part.text}</span>
        :<button type="button" key={i} className={`pp-env-token pp-env-token-${part.type} pp-var-token`} aria-label={`Variable ${part.key}, ${part.type==='known'?'resolved':part.type==='empty'?'empty value':part.type==='restricted'?'restricted':part.type==='runtime'?'runtime variable':'unresolved'}`} onMouseEnter={e=>{clear();setActive(part.key);setPosition(e.currentTarget.getBoundingClientRect());}}
          onMouseLeave={leave} onFocus={e=>{clear();setActive(part.key);setPosition(e.currentTarget.getBoundingClientRect());}}
          onClick={e=>{e.preventDefault();clear();setActive(part.key);setPosition(e.currentTarget.getBoundingClientRect());}}>{part.text}</button>)}
    </div>}
    {current&&<VariablePopover item={current} anchor={position} source={source} onEditVariable={onEditVariable} onOpenEnvironments={onOpenEnvironments} onClose={close} onMouseEnter={clear} onMouseLeave={leave}/>}
  </>;
}

export function VariableAwareInput({value='',onChange,variables={},definitions=[],source='',onEditVariable,onOpenEnvironments,onSend,onPaste,placeholder='',className='',ariaLabel='Variable-aware input',autoComplete='off',type='text',trackHistory=false,nativeText=false,disabled=false,maxLength,allowDynamicSuggestions=true}){
  const input=useRef(null),visual=useRef(null);
  const native=nativeText||type==='password';
  const [selecting,setSelecting]=useState(false);
  const updateSelection=el=>setSelecting(document.activeElement===el&&el.selectionStart!==el.selectionEnd);
  useLayoutEffect(()=>{
    if(visual.current&&input.current)visual.current.scrollLeft=input.current.scrollLeft;
  },[value,native,type]);
  const history=useRef(null),restoreSelection=useRef(null);
  if(trackHistory&&!history.current)history.current=createUrlEditHistory(value);
  useLayoutEffect(()=>{
    if(!trackHistory)return;
    history.current.sync(value);
    const pending=restoreSelection.current;
    if(pending){
      restoreSelection.current=null;
      if(pending.value===value&&input.current){
        input.current.setSelectionRange(pending.start,pending.end);
      }
    }
  },[value,trackHistory]);
  function rememberSelection(el){
    if(trackHistory)history.current.selection(el.value,el.selectionStart,el.selectionEnd);
  }
  function recordEdit(next,kind){
    if(trackHistory){history.current.sync(value);history.current.record(next,{kind});}
  }
  function changeInput(e){
    const el=e.currentTarget;
    recordEdit(urlSnapshot(el.value,el.selectionStart??el.value.length,el.selectionEnd??el.value.length),e.nativeEvent?.inputType||'');
    onChange(el.value);refresh(el);
  }
  function restoreUrl(direction){
    history.current.sync(value);
    const next=history.current.step(direction);
    setOpen(false);
    if(!next)return;
    restoreSelection.current=next;setCursor(next.end);onChange(next.value);
  }
  const [cursor,setCursor]=useState(null),[open,setOpen]=useState(false),[selected,setSelected]=useState(0);
  const suggestions=open&&!disabled?suggestVariables(value,cursor,variables).filter(name=>allowDynamicSuggestions||!isDynamicVariable(name)):[];
  const list=useRef(null);
  const [position,setPosition]=useState(null);
  const showing=open&&suggestions.length>0;
  const activeIndex=Math.min(selected,Math.max(0,suggestions.length-1));
  useLayoutEffect(()=>{
    if(!showing)return;
    const update=()=>{
      const rect=input.current?.getBoundingClientRect();
      if(!rect)return;
      const gap=6,margin=8,header=30,row=32;
      const below=window.innerHeight-rect.bottom-gap-margin;
      const above=rect.top-gap-margin;
      const desired=header+Math.min(5,suggestions.length)*row+2;
      const upward=below<desired&&above>below;
      const available=Math.max(0,upward?above:below);
      const height=Math.min(desired,available);
      const width=Math.min(Math.max(rect.width,220),340,window.innerWidth-2*margin);
      setPosition({left:Math.max(margin,Math.min(rect.left,window.innerWidth-width-margin)),
        top:upward?rect.top-gap-height:rect.bottom+gap,width,height,listHeight:Math.max(0,height-header-2)});
    };
    update();
    const scroll=e=>{if(!(e.target instanceof Node)||!list.current?.contains(e.target))update();};
    window.addEventListener('resize',update);
    window.addEventListener('scroll',scroll,true);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',scroll,true);};
  },[showing,suggestions.length]);
  useLayoutEffect(()=>{
    if(!showing||!position)return;
    const el=list.current,option=el?.children[activeIndex];
    if(!option)return;
    const start=option.offsetTop,end=start+option.offsetHeight;
    if(start<el.scrollTop)el.scrollTop=start;
    else if(end>el.scrollTop+el.clientHeight)el.scrollTop=end-el.clientHeight;
  },[showing,activeIndex,position]);
  function refresh(el){setCursor(el.selectionStart);setSelected(0);setOpen(Boolean(currentVariablePrefix(el.value,el.selectionStart)));}
  function insert(name){const change=insertVariable(value,cursor,name);if(!change||(maxLength!=null&&change.url.length>maxLength))return;
    const next=urlSnapshot(change.url,change.cursor);recordEdit(next,'autocomplete');
    if(trackHistory)restoreSelection.current=next;
    onChange(change.url);setOpen(false);
    requestAnimationFrame(()=>{if(input.current&&input.current.value===change.url){if(!trackHistory)input.current.focus();if(document.activeElement===input.current)input.current.setSelectionRange(change.cursor,change.cursor);}});}
  function keyDown(e){
    rememberSelection(e.currentTarget);
    const direction=trackHistory&&!e.nativeEvent?.isComposing?urlHistoryShortcut(e):null;
    if(direction){e.preventDefault();e.stopPropagation();restoreUrl(direction);return;}
    if(open&&suggestions.length){if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();setSelected(i=>(i+(e.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length);return;}
    if(['Tab','Enter'].includes(e.key)){e.preventDefault();insert(suggestions[activeIndex]||suggestions[0]);return;}}
    if(e.key==='Escape'){setOpen(false);return;}if(e.key==='Enter'&&onSend)onSend();}
  return <div className={`pp-variable-field ${native?'pp-variable-field-native ':''}${selecting&&!native?'pp-variable-field-selecting ':''}${className}`}>
    <input ref={input} className="pp-variable-input" aria-label={ariaLabel} aria-expanded={Boolean(open&&suggestions.length)} autoComplete={autoComplete} spellCheck={false} type={type} placeholder={placeholder} value={value} disabled={disabled} maxLength={maxLength}
      onChange={e=>{updateSelection(e.currentTarget);changeInput(e);}} onClick={e=>{updateSelection(e.currentTarget);rememberSelection(e.currentTarget);refresh(e.currentTarget);}} onSelect={e=>{updateSelection(e.currentTarget);rememberSelection(e.currentTarget);if(document.activeElement===e.currentTarget&&e.currentTarget.selectionStart!==cursor)refresh(e.currentTarget);}}
      onScroll={e=>{if(visual.current)visual.current.scrollLeft=e.currentTarget.scrollLeft;}} onPaste={e=>{rememberSelection(e.currentTarget);onPaste?.(e);}} onKeyDown={keyDown} onKeyUp={e=>updateSelection(e.currentTarget)} onPointerUp={e=>updateSelection(e.currentTarget)} onBlur={()=>{setSelecting(false);setOpen(false);}}/>
    {!native&&<VariableOverlay value={value} variables={variables} definitions={definitions} source={source} onEditVariable={onEditVariable} onOpenEnvironments={onOpenEnvironments} visualRef={visual} className="pp-value-highlight"/>}
    {showing&&position&&position.listHeight>0&&createPortal(<div className="pp-url-suggestions pp-variable-suggestions-portal" role="listbox" aria-label="Variable suggestions" style={{position:'fixed',inset:'auto',left:position.left,top:position.top,width:position.width,height:position.height,maxHeight:'none',maxWidth:'none',minWidth:0,margin:0,padding:0,zIndex:1100,overflow:'hidden',boxSizing:'border-box'}}>
      <div className="pp-url-suggestions-title" style={{height:30,minHeight:30,boxSizing:'border-box'}}>Available variables <span>Tab to insert</span></div>
      <div ref={list} style={{height:position.listHeight,overflowY:'auto',overflowX:'hidden',overscrollBehavior:'contain',position:'relative'}}>
        {suggestions.map((name,i)=><button type="button" role="option" aria-selected={i===activeIndex} className={i===activeIndex?'selected':''} style={{height:32,minHeight:32,maxHeight:32,width:'100%',boxSizing:'border-box'}} key={name} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(name)}><span className="pp-url-suggest-label">{'{{'}<strong>{name}</strong>{'}}'}</span><small>{isDynamicVariable(name)?'Dynamic':'Available'}</small></button>)}
      </div>
    </div>,document.body)}
  </div>;
}
