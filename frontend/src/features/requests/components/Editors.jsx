import {useWorkbenchPreferences} from '../../settings/services/useWorkbenchPreferences.js';
import {isDarkAppearance} from '../../settings/services/appearance.js';
import {Search, WrapText} from 'lucide-react';
import React, {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import CodeMirror, {ExternalChange,EditorState} from '@uiw/react-codemirror';
import {json,jsonLanguage} from '@codemirror/lang-json';
import {maskJsonTemplate} from '../services/jsonFormatting.js';
import {stripJsonComments} from '../services/jsonComments.js';
import {xml} from '@codemirror/lang-xml';
import {html} from '@codemirror/lang-html';
import {javascript,javascriptLanguage} from '@codemirror/lang-javascript';
import {postmanCompletions} from '../services/scriptSnippets.js';
import {linter, lintGutter, forceLinting} from '@codemirror/lint';
import {ensureSyntaxTree, syntaxTree} from '@codemirror/language';
import {EditorView} from '@codemirror/view';
import {syntaxProblem} from '../services/requestTools';
import {formatSource} from '../services/requestSourceFormatting.js';
import {ScriptFormatTools} from './ScriptFormatTools.jsx';
import {extraCodeLanguage} from '../services/extraCodeLanguages';
import {keymap, ViewPlugin, Decoration} from '@codemirror/view';
import {toggleLineComment} from '../services/commentEditing';
import {MessageSquareText, WandSparkles} from 'lucide-react';
import {codeMirrorVariableDecoration} from '../services/codeMirrorVariables.js';
import {bodyVariableCompletions} from '../services/bodyVariableCompletion.js';
import {variableDescriptors} from '../../environments/services/variableExperience.js';
import {VariablePopover} from './VariableAwareInput.jsx';

// JSONC drafts use the JSON grammar so property names, values and numbers are
// colored exactly like the read-only JSON response editor. CodeMirror's JSON
// grammar doesn't tokenize comments; decorate only visible comment-only lines.
function visibleJsoncComments(view) {
  const ranges=[];
  for(const {from,to} of view.visibleRanges) {
    let pos=from;
    while(pos<=to) {
      const line=view.state.doc.lineAt(pos);
      const indent=line.text.length-line.text.trimStart().length;
      if(line.text.startsWith('//',indent) && line.from+indent<line.to) {
        ranges.push(Decoration.mark({class:'pp-jsonc-comment'}).range(line.from+indent,line.to));
      }
      pos=line.to+1;
    }
  }
  return Decoration.set(ranges,true);
}
const jsoncCommentHighlight=ViewPlugin.fromClass(class {
  constructor(view) {this.decorations=visibleJsoncComments(view);}
  update(update) {
    if(update.docChanged||update.viewportChanged) {
      this.decorations=visibleJsoncComments(update.view);
    }
  }
},{decorations:plugin=>plugin.decorations});

// Parse a shadow document only when bare placeholders would confuse JSON grammar.
// Decorations preserve the real editor text, selection, history and variable hover.
const templateJsonHighlight=ViewPlugin.fromClass(class {
  constructor(view){this.updateTokens(view);}
  update(update){if(update.docChanged||update.viewportChanged)this.updateTokens(update.view);}
  updateTokens(view){
    const source=view.state.doc.toString();
    let clean;
    try{clean=stripJsonComments(source);}catch{clean=source;}
    const shadow=maskJsonTemplate(clean);
    if(shadow===clean){this.decorations=Decoration.none;return;}
    const ranges=[];
    const tones={PropertyName:'property',String:'string',Number:'number',True:'literal',False:'literal',Null:'literal'};
    const tree=jsonLanguage.parser.parse(shadow);
    for(const {from,to} of view.visibleRanges){
      tree.iterate({from,to,enter:node=>{
        const tone=tones[node.name];
        if(tone&&node.from<node.to&&source.slice(node.from,node.to)===shadow.slice(node.from,node.to)){
          ranges.push(Decoration.mark({class:`pp-json-template-${tone}`}).range(node.from,node.to));
        }
      }});
    }
    this.decorations=Decoration.set(ranges,true);
  }
},{decorations:plugin=>plugin.decorations});

export function TextEditor({value='',onChange,lang='text',theme='dark',readOnly=false,lint=true,minHeight='250px',lineNumbers=true,placeholder='',fill=false,allowComments=false,variableUi=null,scriptDiagnostics=false,scriptDiagnostic=null,jumpTo=null,outputTools=false,defaultWrap,syncExternalValueImmediately=false,onBeautifyBody,toolbarLeading=null,bodyFrame=false,editorFooter=null,ariaLabel,maxLength}) {
  const wordWrap=useWorkbenchPreferences(prefs=>prefs.wordWrap);
  const editorFontSize=useWorkbenchPreferences(prefs=>prefs.editorFontSize);
  const [localWrap,setLocalWrap]=useState(null);
  const wrap=localWrap??defaultWrap??wordWrap;
  const [findOpen,setFindOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [findStatus,setFindStatus]=useState('');
  const editorView=useRef(null);
  const bodyTools=!readOnly&&typeof onBeautifyBody==='function';
  const commentSelection=()=>{if(editorView.current)toggleLineComment(editorView.current,lang);};
  const captureEditor=useCallback(view=>{editorView.current=view;},[]);
  // Apply explicit external document changes before UIW's typing latch.
  useLayoutEffect(()=>{
    const view=editorView.current;
    if(!syncExternalValueImmediately||!view)return;
    const current=view.state.doc.toString();
    if(current===value)return;
    view.dispatch({
      changes:{from:0,to:view.state.doc.length,insert:value},
      annotations:ExternalChange.of(true),
    });
  },[value,syncExternalValueImmediately]);

  const basicSetup=useMemo(()=>({foldGutter:lineNumbers,lineNumbers,highlightActiveLine:!readOnly,autocompletion:!readOnly,history:!readOnly,historyKeymap:!readOnly}),[lineNumbers,readOnly]);
  function findNext(backward=false){
    const view=editorView.current;
    if(!view||!query)return;
    const source=view.state.doc.toString();
    const selection=view.state.selection.main;
    let index=backward?(selection.from>0?source.lastIndexOf(query,selection.from-1):-1):source.indexOf(query,selection.to);
    if(index<0)index=backward?source.lastIndexOf(query):source.indexOf(query);
    if(index<0){setFindStatus('No match');return;}
    view.dispatch({selection:{anchor:index,head:index+query.length},scrollIntoView:true});
    setFindStatus(`Line ${view.state.doc.lineAt(index).number}`);
  }
  const diagnosticRef=useRef(scriptDiagnostic);
  diagnosticRef.current=scriptDiagnostic;
  const [hover,setHover]=useState(null);
  const hoverTimer=useRef(null);
  const variables=variableUi?.variables||{};
  const definitions=variableUi?.definitions||[];
  const variableSignature=variableUi?JSON.stringify([variables,definitions,variableUi.allowDynamicSuggestions!==false]):'';
  const closeHover=()=>{if(hoverTimer.current)clearTimeout(hoverTimer.current);hoverTimer.current=null;setHover(null);};
  const delayClose=()=>{if(hoverTimer.current)clearTimeout(hoverTimer.current);hoverTimer.current=setTimeout(closeHover,180);};
  const keepHover=()=>{if(hoverTimer.current)clearTimeout(hoverTimer.current);hoverTimer.current=null;};
  useEffect(()=>()=>{if(hoverTimer.current)clearTimeout(hoverTimer.current);hoverTimer.current=null;},[]);
  useEffect(()=>{closeHover();},[variableSignature,value]);
  useEffect(()=>{if(scriptDiagnostics&&editorView.current)forceLinting(editorView.current);},[scriptDiagnostics,scriptDiagnostic]);
  useEffect(()=>{
    const view=editorView.current;
    if(!view||!jumpTo?.line)return;
    const line=view.state.doc.line(Math.min(view.state.doc.lines,Math.max(1,jumpTo.line)));
    const pos=Math.min(line.to,line.from+Math.max(0,(jumpTo.column||1)-1));
    view.dispatch({selection:{anchor:pos},scrollIntoView:true});
    view.focus();
  },[jumpTo]);
  function handleTokenEnter(e){
    if(!variableUi)return;
    const token=e.target.closest?.('[data-pp-variable-key]');
    if(!token)return;
    keepHover();
    const name=token.getAttribute('data-pp-variable-key');
    const item=variableDescriptors(`{{${name}}}`,variables,definitions)[0];
    setHover({item,anchor:token.getBoundingClientRect()});
  }
  function handleTokenLeave(e){if(e.target.closest?.('[data-pp-variable-key]'))delayClose();}

  const extensions=useMemo(()=>{
    const ex=[EditorView.theme({'&':{fontSize:`${editorFontSize}px`},'.cm-content':{fontSize:'inherit'}})];
    if(wrap)ex.push(EditorView.lineWrapping);
    if(ariaLabel){ex.push(EditorView.contentAttributes.of({'aria-label':ariaLabel}));if(!readOnly)ex.push(EditorState.languageData.of(()=>[{closeBrackets:{brackets:['(','[','{','"',"'"]}}]));}
    if(Number.isSafeInteger(maxLength))ex.push(EditorState.transactionFilter.of(tr=>!tr.docChanged||tr.newDoc.length<=maxLength||tr.newDoc.length<tr.startState.doc.length?tr:[]));
    if(lang==='json'||lang==='jsonc')ex.push(json());
    if(variableUi&&!readOnly){
      ex.push(codeMirrorVariableDecoration(variables,definitions));
      if(!scriptDiagnostics){
        const complete=bodyVariableCompletions(variables,definitions,variableUi.allowDynamicSuggestions!==false);
        ex.push(EditorState.languageData.of(()=>[{autocomplete:complete}]));
        ex.push(EditorView.theme({'.cm-tooltip-autocomplete > ul':{maxHeight:'10em',overflowY:'auto'},
          '.cm-tooltip-autocomplete .cm-completionIcon-variable ~ .cm-completionLabel':{fontStyle:'italic',color:'var(--pp-variable-resolved, var(--green))'}}));
      }
    }
    if(lang==='jsonc')ex.push(jsoncCommentHighlight);
    if((lang==='json'||lang==='jsonc')&&variableUi&&!readOnly)ex.push(templateJsonHighlight);
    if(lang==='xml')ex.push(xml());
    if(lang==='html')ex.push(html());
    if(lang==='javascript')ex.push(javascript());
    if(lang==='javascript'&&scriptDiagnostics&&!readOnly){
      ex.push(javascriptLanguage.data.of({autocomplete:postmanCompletions}));
      ex.push(linter(view=>{
        const diagnostics=[];
        const length=view.state.doc.length;
        // CodeMirror already parses JavaScript for highlighting; reuse that parser.
        // Bound synchronous parsing on large scripts to keep editor interaction smooth.
        if(length<=30000){
          const tree=ensureSyntaxTree(view.state,length,60)||syntaxTree(view.state);
          tree.iterate({enter:node=>{
            if(!node.type.isError||diagnostics.length>=20)return;
            const from=Math.max(0,Math.min(node.from,length));
            const to=Math.max(from,Math.min(length,node.to||from+1));
            diagnostics.push({from,to,severity:'error',source:'JavaScript',message:'JavaScript syntax error near this position'});
          }});
        }
        const issue=diagnosticRef.current;
        if(issue?.line&&issue.phase&&issue.line<=view.state.doc.lines){
          const line=view.state.doc.line(issue.line);
          const from=Math.min(line.to,line.from+Math.max(0,(issue.column||1)-1));
          const to=Math.min(line.to,from+1);
          diagnostics.push({from,to,severity:'error',source:'QuickJS',message:`${issue.name}: ${issue.message}`});
        }
        return diagnostics;
      },{delay:350}));
      ex.push(lintGutter());
    }
    if(['shell','python','go','csharp','curl','graphql'].includes(lang))ex.push(extraCodeLanguage(lang));
    if(allowComments&&!readOnly)ex.push(keymap.of([{key:'Mod-/',run:view=>toggleLineComment(view,lang)}]));
    if(lint && !readOnly && ['json','jsonc','xml'].includes(lang)) {
      ex.push(linter(view=>{
        const problem=syntaxProblem(view.state.doc.toString(),lang==='jsonc'?'json':lang);
        return problem?[{...problem,severity:'error'}]:[];
      },{delay:350}));
    }
    return ex;
  },[lang,lint,readOnly,allowComments,variableSignature,scriptDiagnostics,editorFontSize,wrap,ariaLabel,maxLength]);
  const toolbar=<>
    {lang==='javascript'&&scriptDiagnostics&&!readOnly&&<ScriptFormatTools editorView={editorView} value={value} formatSource={formatSource} toolbarLeading={toolbarLeading}
      onComment={allowComments?()=>{if(editorView.current)toggleLineComment(editorView.current,lang)}:undefined}/>}
    {bodyTools&&<div className="pp-body-toolbar pp-body-editor-tools pp-combined-editor-toolbar" role="group" aria-label="Request body editor tools">
      {toolbarLeading&&<div className="pp-editor-toolbar-leading">{toolbarLeading}<span className="pp-editor-encoding">UTF-8</span></div>}
      <button type="button" title="Beautify request body" aria-label="Beautify" onClick={onBeautifyBody}><WandSparkles size={15} aria-hidden="true"/> Beautify</button>
      {allowComments&&<button type="button" title="Toggle comment on selected lines (Ctrl/Cmd+/)" aria-label="Toggle comment selection" onMouseDown={e=>e.preventDefault()} onClick={commentSelection}><MessageSquareText size={15} aria-hidden="true"/> Comment</button>}
    </div>}
  </>;
  const editor=<div className={'pp-editor-wrap'+(fill?' pp-editor-wrap-fill':'')} style={{'--pp-editor-font':`${editorFontSize}px`,...(defaultWrap===true?{minWidth:0,maxWidth:'100%',width:'100%'}:{})}} onMouseOver={handleTokenEnter} onMouseOut={handleTokenLeave}>
    {!toolbarLeading&&toolbar}
    {allowComments&&!readOnly&&!bodyTools&&!(lang==='javascript'&&scriptDiagnostics)&&<button className="pp-editor-comment" type="button" title="Toggle comment on selected lines (Ctrl/Cmd+/)" aria-label="Toggle comment selection" onMouseDown={e=>e.preventDefault()} onClick={()=>{if(editorView.current)toggleLineComment(editorView.current,lang)}}><MessageSquareText size={14}/> <span>Comment</span></button>}
    {readOnly&&outputTools&&<div className="pp-ux-editor-tools"><button type="button" aria-expanded={findOpen} title="Find in output (case sensitive)" onClick={()=>{setFindOpen(v=>!v);setFindStatus('');}}><Search size={14}/> Find</button><button type="button" aria-pressed={wrap} title="Toggle word wrap" onClick={()=>setLocalWrap(!wrap)}><WrapText size={14}/> Wrap</button></div>}
    {readOnly&&outputTools&&findOpen&&<form className="pp-ux-editor-search" onSubmit={e=>{e.preventDefault();findNext(false);}}><input autoFocus aria-label="Find text in output" placeholder="Find text…" value={query} onChange={e=>{setQuery(e.target.value);setFindStatus('');}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setFindOpen(false);}}}/><button type="button" disabled={!query} onClick={()=>findNext(true)}>Previous</button><button disabled={!query} type="submit">Next</button><span role="status">{findStatus}</span></form>}
    <CodeMirror value={value} theme={isDarkAppearance(theme) ? 'dark' : 'light'}
    extensions={extensions} onChange={onChange} readOnly={readOnly} onCreateEditor={captureEditor}
    basicSetup={basicSetup}
    minHeight={fill?'100%':minHeight} height={fill?'100%':undefined} placeholder={placeholder} className={fill?'pp-cm-editor pp-cm-fill':'pp-cm-editor'} />
    {hover&&variableUi&&<VariablePopover item={hover.item} anchor={hover.anchor} source={variableUi.source}
      onEditVariable={variableUi.onEditVariable} onOpenEnvironments={variableUi.onOpenEnvironments}
      onMouseEnter={keepHover} onMouseLeave={delayClose} onClose={closeHover}/>}
  </div>;
  if(!toolbarLeading)return editor;
  return <>
    {toolbar}
    {bodyFrame?<div className="pp-body-code pp-detached-body-code">{editor}{editorFooter}</div>:editor}
  </>;
}
