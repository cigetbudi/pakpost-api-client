import React,{useMemo} from 'react';
import {handleExplorerDisclosure} from '../services/explorerKeyboard.js';
import {flattenLocalRows,localVisibleExamples} from '../services/flatLocalTree.js';
import {ExplorerRequestWindow} from './ExplorerRequestWindow.jsx';
import {ChevronDown,ChevronRight,FolderClosed,Settings2} from 'lucide-react';
import {statusTone} from '../../requests/services/responseExamples.js';
import {startFolderDrag,isFolderDrag,endFolderDrag} from '../services/folderDrag.js';
import {canReorderLocalDrag} from '../services/localBulkSelection.js';
import {dragRowPlacement,startRequestDrag,isRequestDrag,peekRequestDrag,endRequestDrag} from '../services/requestDrag.js';

const DRAG_MIME='application/x-pakpost-local-request';
const FOLDER_DRAG_MIME='application/x-pakpost-local-folder';
const isLocalDrag=transfer=>isFolderDrag(transfer,FOLDER_DRAG_MIME)||isRequestDrag(transfer,DRAG_MIME);

const ROOT_PATH=[];
export function LocalCollectionBranch({node,collectionId,path=ROOT_PATH,depth=0,search,onOpen,onOpenExample,onMenu,expanded,toggle,onMove,pendingTabs,onOpenPending,dropTarget,setDropTarget,choose,rowSelection,dragDetails,virtualize=false,activePendingTabId=null,requestLabel=false}){
  const renderFolder=(folder,folderPath,depth,opened)=>{
    const key=`${collectionId}:${JSON.stringify(folderPath)}`;
    return (<div className={`pp-tree-item-container ${dropTarget===key?'pp-folder-drop-target':''}`} style={{'--pp-tree-depth':depth+1}}
          draggable onDragStart={e=>{e.stopPropagation();const details=dragDetails(e,{type:'folder',collectionId,folderPath});if(details)startFolderDrag(e.dataTransfer,FOLDER_DRAG_MIME,{collectionId,folderPath,...details});}}
          onDragEnd={()=>{endFolderDrag();setDropTarget('');}}
          onDragOver={e=>{if(isLocalDrag(e.dataTransfer)){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDropTarget(key);}}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget('');}}
          onDrop={e=>{e.preventDefault();e.stopPropagation();setDropTarget('');onMove(e,collectionId,folderPath);endFolderDrag();}}>
          <button type="button" draggable className="pp-tree-row pp-local-folder pp-explorer-tree-row"
            onDragStart={e=>{e.stopPropagation();const details=dragDetails(e,{type:'folder',collectionId,folderPath});if(details)startFolderDrag(e.dataTransfer,FOLDER_DRAG_MIME,{collectionId,folderPath,...details});}}
            onDragOver={e=>{if(isLocalDrag(e.dataTransfer)){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDropTarget(key);}}}
            onDrop={e=>{e.preventDefault();e.stopPropagation();setDropTarget('');onMove(e,collectionId,folderPath);endFolderDrag();}}
            {...rowSelection({type:'folder',collectionId,folderPath})} aria-expanded={opened} onKeyDown={e=>handleExplorerDisclosure(e,opened,()=>toggle(key))} onClick={e=>{if(choose(e,{type:'folder',collectionId,folderPath}))toggle(key);}} onContextMenu={e=>onMenu(e,{type:'folder',collectionId,folderPath,name:folder.name})} title={folderPath.join(' / ')}>
            {opened?<ChevronDown size={13}/>:<ChevronRight size={13}/>}<FolderClosed className="pp-cloud-folder-icon" size={14}/><span>{folder.name}</span>
          </button>
          <button type="button" className="pp-tree-action" title="Folder settings" aria-label={`Actions for folder ${folder.name}`} onClick={e=>onMenu(e,{type:'folder',collectionId,folderPath,name:folder.name})}><Settings2 size={14}/></button>
        </div>);
  };
  const renderDraft=(t,depth)=>(<button key={t.id} type="button" className="pp-tree-request pp-draft-request pp-explorer-tree-request" aria-current={t.id===activePendingTabId?'page':undefined} style={{'--pp-tree-depth':depth+1}} title="Unsaved draft — click to edit" onClick={()=>onOpenPending(t.id)}>
        <span className="pp-tree-disclosure-slot" aria-hidden="true"/><span className={`pp-http-label ${(t.method||'GET').toLowerCase()}`}>{t.method||'GET'}</span><span className="pp-tree-name">{t.name}</span><span className="pp-unsaved-dot" title="Not saved"/>
      </button>);
  const renderRequest=(r,path,depth,examples,exampleKey,examplesOpen)=>(<div className={`pp-tree-item-container ${dropTarget===`req:${r.id}:before`?'pp-request-drop-before':''} ${dropTarget===`req:${r.id}:after`?'pp-request-drop-after':''}`}
          style={{'--pp-tree-depth':depth+1}} draggable onDragStart={e=>{e.stopPropagation();const details=dragDetails(e,{type:'request',collectionId,requestId:r.id});if(details)startRequestDrag(e.dataTransfer,DRAG_MIME,{collectionId,requestId:r.id,...details});}}
          onDragEnd={()=>{endRequestDrag();setDropTarget('');}}
          onDragOver={e=>{if(isRequestDrag(e.dataTransfer,DRAG_MIME)){
            e.stopPropagation();
            if(!canReorderLocalDrag(peekRequestDrag(DRAG_MIME),collectionId,path,r.id)){setDropTarget('');return;}
            e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget(`req:${r.id}:${dragRowPlacement(e)}`);
          }else if(isFolderDrag(e.dataTransfer,FOLDER_DRAG_MIME)){
            e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
            setDropTarget(path.length?`${collectionId}:${JSON.stringify(path)}`:`collection:${collectionId}`);
          }}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget('');}}
          onDrop={e=>{e.preventDefault();e.stopPropagation();setDropTarget('');
            if(isRequestDrag(e.dataTransfer,DRAG_MIME)&&!canReorderLocalDrag(peekRequestDrag(DRAG_MIME),collectionId,path,r.id))return;
            onMove(e,collectionId,path,r.id,dragRowPlacement(e));}}>
          {!!examples.length&&<button type="button" className="pp-endpoint-example-toggle pp-local-example-toggle" aria-expanded={examplesOpen} aria-label={`${examplesOpen?'Collapse':'Expand'} ${examples.length} examples for ${r.requestName||r.name}`} title={`${examplesOpen?'Hide':'Show'} ${examples.length} response examples`} onClick={e=>{e.stopPropagation();e.currentTarget.parentElement?.querySelector('.pp-local-request')?.focus({preventScroll:true});toggle(exampleKey,!!search);}}>{examplesOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>}
          <button type="button" className="pp-tree-request pp-local-request pp-explorer-tree-request" title={r.url} aria-label={requestLabel?(r.requestName||r.name):undefined} {...rowSelection({type:'request',collectionId,requestId:r.id})} aria-expanded={examples.length?examplesOpen:undefined} onKeyDown={e=>handleExplorerDisclosure(e,examples.length?examplesOpen:undefined,()=>toggle(exampleKey,!!search))} onClick={e=>{if(choose(e,{type:'request',collectionId,requestId:r.id}))onOpen(r,collectionId);}} onContextMenu={e=>onMenu(e,{type:'request',collectionId,requestId:r.id,name:r.requestName||r.name})}>
            <span className="pp-tree-disclosure-slot" aria-hidden="true"/><span className={`pp-http-label ${(r.method||'GET').toLowerCase()}`}>{r.method||'GET'}</span><span className="pp-tree-name">{r.requestName||r.name}</span>
          </button>
          <button type="button" className="pp-tree-action" title="Request actions" aria-label={`Actions for request ${r.requestName||r.name}`} onClick={e=>onMenu(e,{type:'request',collectionId,requestId:r.id,name:r.requestName||r.name})}><Settings2 size={14}/></button>
        </div>);
  const renderExample=(r,example,depth)=>(<div className="pp-tree-item-container" key={`${r.id}:${example.id}`} style={{'--pp-tree-depth':depth+2}}>
          <button type="button" className="pp-tree-example pp-explorer-tree-example" {...rowSelection({type:'example',collectionId,requestId:r.id,exampleId:example.id})} onClick={e=>{if(choose(e,{type:'example',collectionId,requestId:r.id,exampleId:example.id}))onOpenExample(r,collectionId,example);}} onContextMenu={e=>onMenu(e,{type:'example',collectionId,requestId:r.id,exampleId:example.id,name:example.name})} title={example.description||example.name}>
            <span className="pp-tree-disclosure-slot" aria-hidden="true"/><span className={`pp-example-status ${statusTone(example.statusCode)}`}>{r.protocolRecord&&example.statusCode===0?'MSG':example.statusCode}</span><span className="pp-tree-name">{example.name}</span>
          </button>
          <button type="button" className="pp-tree-action" title="Example actions" aria-label={`Actions for example ${example.name}`} onClick={e=>onMenu(e,{type:'example',collectionId,requestId:r.id,exampleId:example.id,name:example.name})}><Settings2 size={14}/></button>
        </div>);
  const flatRows=useMemo(()=>virtualize?flattenLocalRows(node,collectionId,expanded,search,pendingTabs,path,depth):[],
    [virtualize,node,collectionId,expanded,search,pendingTabs,path,depth]);
  if(virtualize)return <ExplorerRequestWindow rows={flatRows} enabled renderRow={row=>{
    switch(row.kind){
      case 'folder':return renderFolder(row.folder,row.path,row.depth,row.opened);
      case 'draft':return renderDraft(row.tab,row.depth);
      case 'request':return renderRequest(row.request,row.path,row.depth,row.examples,row.exampleKey,row.examplesOpen);
      case 'example':return renderExample(row.request,row.example,row.depth);
      default:return null;
    }
  }}/>;
  return <>
    {node.folders.map(folder=>{
      const folderPath=[...path,folder.name];const key=`${collectionId}:${JSON.stringify(folderPath)}`;
      const opened=!!search||expanded[key]===true;
      return <React.Fragment key={key}>
        {renderFolder(folder,folderPath,depth,opened)}
        <div className={`pp-collection-motion ${opened?'is-open':''}`} aria-hidden={!opened} inert={!opened}>
          <div className="pp-collection-motion-inner">{opened&&<LocalCollectionBranch node={folder} requestLabel={requestLabel} activePendingTabId={activePendingTabId} dragDetails={dragDetails} choose={choose} rowSelection={rowSelection} virtualize={false} collectionId={collectionId} path={folderPath} depth={depth+1} search={search} onOpen={onOpen} onOpenExample={onOpenExample} onMenu={onMenu} expanded={expanded} toggle={toggle} onMove={onMove} pendingTabs={pendingTabs} onOpenPending={onOpenPending} dropTarget={dropTarget} setDropTarget={setDropTarget}/>}</div>
        </div>
      </React.Fragment>;
    })}
    {(pendingTabs||[]).filter(t=>t.source?.collectionId===collectionId && JSON.stringify(t.source?.folderPath||[])===JSON.stringify(path) && (!search||t.name.toLowerCase().includes(search.toLowerCase()))).map(t=>renderDraft(t,depth))}
    {node.requests.map(r=>{
      const examples=localVisibleExamples(r,search);
      const exampleKey=`examples:${collectionId}:${r.id}`;
      const examplesOpen=expanded[exampleKey]??!!search;
      return <React.Fragment key={r.id}>
        {renderRequest(r,path,depth,examples,exampleKey,examplesOpen)}
        {!!examples.length&&<div className={`pp-collection-motion pp-example-motion ${examplesOpen?'is-open':''}`} aria-hidden={!examplesOpen} inert={!examplesOpen}><div className="pp-collection-motion-inner">{examplesOpen&&examples.map(example=>renderExample(r,example,depth))}</div></div>}
      </React.Fragment>;
    })}
  </>;
}
