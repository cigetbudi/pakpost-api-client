import React,{useEffect,useRef,useState} from 'react';
import {ensureSyntaxTree} from '@codemirror/language';
import {forceLinting} from '@codemirror/lint';
import {WandSparkles, CheckCircle2, MessageSquareText} from 'lucide-react';
export function ScriptFormatTools({editorView,value,formatSource,onComment,toolbarLeading=null}){
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(null);
  const live=useRef(false),job=useRef(false);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  useEffect(()=>setNotice(null),[value]);
  function check(){
    const view=editorView.current;if(!view)return;
    const length=view.state.doc.length;
    if(length>64000){setNotice({error:true,text:'Syntax check limit: 64,000 characters.'});return;}
    forceLinting(view);
    const tree=ensureSyntaxTree(view.state,length,100);
    if(!tree){setNotice({error:false,text:'Parsing in progress. Check again.'});return;}
    let first=null,count=0;
    tree.iterate({enter:node=>{if(node.type.isError){count++;if(first===null)first=node.from;}}});
    if(first!==null){
      const pos=Math.min(length,first),line=view.state.doc.lineAt(pos).number;
      view.dispatch({selection:{anchor:pos},scrollIntoView:true});view.focus();
      setNotice({error:true,text:`Syntax issue at line ${line} (${count} parser diagnostic${count===1?'':'s'}).`});
    }else setNotice({error:false,text:'No syntax errors detected. Runtime not executed.'});
  }
  async function beautify(){
    const view=editorView.current;if(!view||job.current)return;
    const original=view.state.doc.toString();if(!original.trim())return;
    if(original.length>64000){setNotice({error:true,text:'Beautify limit: 64,000 characters.'});return;}
    job.current=true;setBusy(true);setNotice(null);
    try{
      const next=await formatSource(original,'javascript');
      if(!live.current||editorView.current!==view||!view.dom.isConnected)return;
      if(view.state.doc.toString()!==original){setNotice({error:false,text:'Script changed; run Beautify again.'});return;}
      if(next.length>64000){setNotice({error:true,text:'Formatted script exceeds 64,000 characters.'});return;}
      if(next!==original)view.dispatch({changes:{from:0,to:original.length,insert:next}});
      forceLinting(view);
    }catch{
      // Parser error strings may include confidential source text. Do not log them.
      if(live.current&&editorView.current===view)setNotice({error:true,text:'Unable to beautify. Use Check syntax to locate parser errors.'});
    }finally{job.current=false;if(live.current)setBusy(false);}
  }
  return <>
    <div className="pp-body-toolbar pp-script-format-tools pp-combined-editor-toolbar" role="group" aria-label="Script editor tools">
      {toolbarLeading&&<div className="pp-editor-toolbar-leading">{toolbarLeading}</div>}
      <button type="button" title="Beautify script" disabled={busy||!String(value||'').trim()} onClick={beautify}><WandSparkles size={15} aria-hidden="true"/> {busy?'Formatting…':'Beautify'}</button>
      <button type="button" title="Check JavaScript syntax without running it" disabled={busy} onClick={check}><CheckCircle2 size={15} aria-hidden="true"/> Check syntax</button>
      {onComment&&<button type="button" title="Toggle comment on selected lines (Ctrl/Cmd+/)" aria-label="Toggle comment selection" onMouseDown={e=>e.preventDefault()} onClick={onComment}><MessageSquareText size={15} aria-hidden="true"/> Comment</button>}
    </div>
    {notice&&<p className="pp-editor-toolbar-notice" role="status" data-error={notice.error}>{notice.text}</p>}
  </>;
}
