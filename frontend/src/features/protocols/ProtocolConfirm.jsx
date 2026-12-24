import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Dialog} from '../../components/ui/WorkbenchPrimitives.jsx';

// Use the same modal shell as REST; cancel any pending decision on scope change/unmount.
export function useProtocolConfirm(){
  const [choice,setChoice]=useState(null),pending=useRef(null);
  function ask(title,message,accept='Continue',danger=false){
    if(pending.current)return Promise.resolve(false);
    return new Promise(resolve=>{pending.current=resolve;setChoice({title,message,accept,danger});});
  }
  function finish(value){const resolve=pending.current;pending.current=null;setChoice(null);resolve?.(value);}
  useEffect(()=>()=>{const resolve=pending.current;pending.current=null;resolve?.(false);},[]);
  const dialog=choice&&createPortal(<Dialog title={choice.title} subtitle={choice.message} onClose={()=>finish(false)}><div className="pp-action-dialog-buttons"><button type="button" autoFocus onClick={()=>finish(false)}>Cancel</button><button type="button" className={`pp-modal-submit ${choice.danger?'pp-destructive-confirm':''}`} onClick={()=>finish(true)}>{choice.accept}</button></div></Dialog>,document.body);
  return {ask,dialog,pending};
}
