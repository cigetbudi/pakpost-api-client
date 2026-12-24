import {UnsavedChangesDialog} from './UnsavedChangesDialog.jsx';
import {SaveResponseExampleDialog} from './SaveResponseExampleDialog.jsx';
import {RequestRevisionDialogs} from './RequestRevisionDialogs.jsx';
import {lazy,Suspense} from 'react';

const RequestStorageDialogs=lazy(()=>import('./RequestStorageDialogs.jsx').then(m=>({default:m.RequestStorageDialogs})));

/** Composition only: all API and draft state stay in the Workbench controller. */
export function RequestDialogs(props){
  return <>
    <UnsavedChangesDialog {...props}/>
    <SaveResponseExampleDialog {...props}/>
    <RequestRevisionDialogs {...props}/>
    {(props.saveOpen||props.collectionImportOpen||props.actionDialog)&&<Suspense fallback={<div className="pp-toast pp-toast-note" role="status">Opening dialog…</div>}><RequestStorageDialogs {...props}/></Suspense>}
  </>;
}
