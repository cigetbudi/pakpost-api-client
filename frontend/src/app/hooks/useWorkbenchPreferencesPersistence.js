import { useEffect } from 'react';
import {createLatestSnapshotWriter} from '../../features/collections/services/latestSnapshotWriter.js';
import { writeLocalCollections } from '../../features/collections/services/localCollections.js';
import { isTauriDesktop, saveDesktopCollections } from '../../features/collections/services/desktopLocalRepository.js';
import { useRef } from 'react';
import { writeWorkspaceCollectionDocs } from '../../features/collections/services/documentationStore.js';

export function useWorkbenchPreferencesPersistence({localCollections,workspaceCollectionDocs,collectionSort,rightWidth,desktopLocalReady=true,setNotice}) {
  const writer=useRef(null);
  if(!writer.current)writer.current=createLatestSnapshotWriter(saveDesktopCollections,err=>{
    console.error('Failed saving desktop collections:',err);
    setNotice?.('Local Collections could not be saved to SQLite. Export a backup before closing.');
  });
  useEffect(()=>{
    if(!desktopLocalReady)return;
    if(!isTauriDesktop()){writeLocalCollections(localCollections);return;}
    // Sequential writes guarantee that an older async save cannot win a race.
    writer.current.enqueue(localCollections);
  },[localCollections,desktopLocalReady]);
  useEffect(()=>writeWorkspaceCollectionDocs(localStorage,workspaceCollectionDocs),[workspaceCollectionDocs]);
  useEffect(()=>{localStorage.setItem('pakpost_v14_global_collection_sort',collectionSort)},[collectionSort]);
  useEffect(()=>{localStorage.setItem('pakpost_v14_right_width',String(rightWidth))},[rightWidth]);
}
