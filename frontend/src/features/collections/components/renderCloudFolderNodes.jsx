import React from 'react';
import {handleExplorerDisclosure} from '../services/explorerKeyboard.js';
import {ChevronRight,ChevronDown,FolderClosed,Settings2} from 'lucide-react';
import {CloudRequestRows} from './CloudRequestRows.jsx';
import {CloudPagedRequestRows} from './CloudPagedRequestRows.jsx';
import {ExplorerRequestWindow} from './ExplorerRequestWindow.jsx';
import {flattenCloudRows} from '../services/flatCloudTree.js';
import {requestKey} from '../services/cloudSelection.js';

// Render-only recursion; CloudFolderTree owns selection, API requests and drag state.
// makeCloudFolderTree already disconnects corrupt cycles.
export function renderCloudFolderNodes(branch,depth,ctx){
  const {paged,filter,reload,pageProps,expanded,folderDefaultOpen,folderKey,dropTarget,canEdit,setDragging,
    startFolderDrag,FOLDER_DRAG,workspaceId,collectionId,requestDrag,isFolderDrag,
    setDropTarget,folderMove,endFolderDrag,selectedKeys,openMenu,choose,setExpanded,
    renderRequest,selection,setSelection,anchorRef,sortByName,folderSort={},renderDraft,onNotice}=ctx;
    const branchSort=folderSort[branch.id]??(sortByName?'name':'manual');
    if(paged&&filter)return depth===0?<CloudPagedRequestRows key={`search:${filter}:${reload}`}
      {...pageProps} depth={0} rootOnly={false} virtualize={false}/>:null;
    const renderFolder=(folder,depth,isOpen)=>{
      const key=folderKey(folder.id);
      return (<div className={`pp-tree-item-container ${dropTarget===folder.id?'pp-folder-drop-target':''}`} style={{'--pp-tree-depth':depth+1}} draggable={canEdit} onDragStart={e=>{
          e.stopPropagation();if(selectedKeys.has(key)&&selection.length>1){e.preventDefault();onNotice?.('Use Move for multiple selected folders');return;}setDragging(true);startFolderDrag(e.dataTransfer,FOLDER_DRAG,{workspaceId,collectionId,folderId:folder.id,version:folder.version});}}
          onDragEnd={()=>{setDragging(false);setDropTarget('');endFolderDrag();}}
          onDragOver={e=>{
            if(!canEdit)return;
            const types=Array.from(e.dataTransfer.types||[]);
            if(types.includes(requestDrag)||isFolderDrag(e.dataTransfer,FOLDER_DRAG)){
              e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDropTarget(folder.id);
            }
          }}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget('');}}
          onDrop={e=>{e.preventDefault();e.stopPropagation();setDropTarget('');folderMove(e,folder.id);endFolderDrag();}}>
          <button type="button" draggable={canEdit} data-cloud-select-key={key} aria-pressed={selectedKeys.has(key)}
            onDragStart={e=>{if(!canEdit)return;e.stopPropagation();if(selectedKeys.has(key)&&selection.length>1){e.preventDefault();onNotice?.('Use Move for multiple selected folders');return;}setDragging(true);startFolderDrag(e.dataTransfer,FOLDER_DRAG,{workspaceId,collectionId,folderId:folder.id,version:folder.version});}}
            onDragOver={e=>{if(canEdit&&(Array.from(e.dataTransfer.types||[]).includes(requestDrag)||isFolderDrag(e.dataTransfer,FOLDER_DRAG))){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDropTarget(folder.id);}}}
            onDrop={e=>{e.preventDefault();e.stopPropagation();setDropTarget('');folderMove(e,folder.id);endFolderDrag();}}
            className={`pp-tree-row pp-local-folder pp-cloud-folder-row pp-explorer-tree-row ${selectedKeys.has(key)?'pp-cloud-selected':''}`} aria-expanded={isOpen}
            onContextMenu={e=>openMenu(e,folder)}
            onKeyDown={e=>handleExplorerDisclosure(e,isOpen,()=>setExpanded(x=>({...x,[folder.id]:!isOpen})))}
            onClick={e=>{if(choose(e,key))setExpanded(x=>({...x,[folder.id]:!isOpen}));}}>
            {isOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}<FolderClosed className="pp-cloud-folder-icon" size={14}/><span>{folder.name}</span>
          </button>
          {canEdit&&<button type="button" className="pp-tree-action" title="Folder settings" aria-label={`Actions for folder ${folder.name}`} onClick={e=>openMenu(e,folder)}><Settings2 size={14}/></button>}
        </div>);
    };
    // Non-paged dense collections already have all index rows. Window the whole
    // visible folder/request list, not a separate viewport for every folder.
    // Expanded examples and server-paged branches retain their existing path.
    if(!paged&&pageProps.windowNonPaged&&pageProps.virtualize&&!filter){
      const rows=flattenCloudRows(branch,depth,{expanded,folderDefaultOpen,folderSort,sortByName,renderDraft});
      const keys=rows.filter(row=>row.kind!=='draft').map(row=>row.id);
      const requestOnly=selection.length>1&&selection.every(key=>key.startsWith('request:'));
      return <ExplorerRequestWindow rows={rows} enabled cloudKeys={keys} renderRow={row=>{
        if(row.kind==='folder')return renderFolder(row.folder,row.depth,row.opened);
        if(row.kind==='draft')return row.element;
        const key=requestKey(row.request.id),selected=selectedKeys.has(key);
        return renderRequest(row.request,row.depth,{
          'data-cloud-select-key':key,'aria-pressed':selected,className:selected?'pp-cloud-selected':'',
          bulkDragIds:selected&&requestOnly?selection.map(k=>k.slice(8)):null,
          blockBulkDrag:selected&&selection.length>1&&(!requestOnly||selection.length>200),
          onClick:event=>choose(event,key),onContextMenu:event=>{if(!selected){setSelection([key]);anchorRef.current=key;}},
        });
      }}/>;
    }
    const children=branch.folders.map(folder=>{
      const isOpen=!!filter||(expanded[folder.id]??folderDefaultOpen);
      return <React.Fragment key={folder.id}>
        {renderFolder(folder,depth,isOpen)}
        {isOpen&&renderCloudFolderNodes(folder,depth+1,ctx)}
      </React.Fragment>;
    });
    return <>{children}
      {paged?<CloudPagedRequestRows key={`paged:${branch.id||'root'}:${reload}`} {...pageProps}
        folderId={branch.id||null} rootOnly={!branch.id} sortByName={branchSort==='name'} depth={depth} />:
      <CloudRequestRows key={`${branch.id||'root'}:${filter}:${sortByName}`}
        requests={branch.requests} search={filter} virtualize={pageProps.windowNonPaged&&pageProps.virtualize&&!filter} sortByName={branchSort==='name'||branchSort==='method'?branchSort:false} depth={depth}
        renderRequest={renderRequest} selection={selection} choose={choose}
        onContextMenu={(event,key)=>{if(!selectedKeys.has(key)){setSelection([key]);anchorRef.current=key;}}} />}
      {renderDraft?.(branch.id,depth)}
    </>;
}
