// Shared updater state. Startup checks and manual checks use one in-flight gate.
// The store contains only local preference and public release metadata.
export const AUTO_UPDATE_KEY='pakpost_desktop_auto_update_check_v1';
export const UP_TO_DATE_TOAST_MS=3000;
export function createDesktopUpdateStore({isDesktop,storage,checkNative,installNative,schedule=setTimeout,cancel=clearTimeout}){
  let autoCheck=false;
  if(isDesktop())try{const value=storage()?.getItem(AUTO_UPDATE_KEY);autoCheck=value===null||value==='1';}catch{}
  let state={autoCheck,phase:'idle',version:'',message:'',progress:null,toast:false,upToDate:false};
  const listeners=new Set();
  let started=false, running=false, toastTimer=null;
  function clearToastTimer(){if(toastTimer!==null){cancel(toastTimer);toastTimer=null;}}
  function dismiss(){clearToastTimer();publish({toast:false,upToDate:false});}
  function publish(patch){state={...state,...patch};listeners.forEach(fn=>fn());}
  function setAutoCheck(value){
    if(!isDesktop())return;
    try{
      const target=storage();if(!target)throw Error('Storage unavailable');
      target.setItem(AUTO_UPDATE_KEY,value?'1':'0');
      if(!value)clearToastTimer();
      publish({autoCheck:!!value,message:'',...(!value?{toast:false,upToDate:false}:{})});
    }catch{publish({message:'Could not save the update-check preference.'});}
  }
  async function check(startup=false){
    if(!isDesktop()||running||state.phase==='installed')return;
    if(startup&&!state.autoCheck)return;
    running=true;clearToastTimer();
    publish({phase:'checking',message:'',progress:null,version:'',toast:false,upToDate:false});
    try{
      const update=await checkNative(startup);
      if(typeof update?.version==='string'&&update.version){publish({phase:'available',version:update.version,toast:startup&&state.autoCheck});}
      else if(update===null){
        const show=startup&&state.autoCheck;
        publish({phase:'idle',message:startup?'':'You are up to date.',toast:show,upToDate:show});
        if(show&&state.toast&&state.upToDate)toastTimer=schedule(()=>{toastTimer=null;publish({toast:false,upToDate:false});},UP_TO_DATE_TOAST_MS);
      }else if(startup){publish({phase:'idle',message:'',toast:false,upToDate:false});}
      else throw Error('Update check did not return a result.');
    }catch(error){publish({phase:'idle',message:startup?'':String(error),toast:false});}
    finally{running=false;}
  }
  async function startup(){
    if(started||!isDesktop())return;
    started=true;
    return check(true);
  }
  async function install(){
    if(!isDesktop()||running||state.phase!=='available'||!state.version)return;
    const version=state.version;
    running=true;publish({phase:'installing',message:'',progress:null});
    try{
      await installNative(version,progress=>{if(running&&state.phase==='installing')publish({progress});});
      publish({phase:'installed',message:'Update installed. Close and reopen PakPost.'});
    }catch(error){publish({phase:'available',message:String(error),progress:null});}
    finally{running=false;}
  }
  return {getSnapshot:()=>state,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},setAutoCheck,startup,check:()=>check(false),install,dismiss};
}

export const desktopUpdates=createDesktopUpdateStore({
  isDesktop:()=>typeof window!=='undefined'&&!!window.__TAURI_INTERNALS__,
  storage:()=>globalThis.localStorage,
  checkNative:async startup=>{
    const {invoke}=await import('@tauri-apps/api/core');
    if(!startup)return invoke('check_pakpost_update');
    // A skipped check is not evidence that the installed version is current.
    const result=await invoke('startup_pakpost_update');
    return result?.checked===true?result.update:undefined;
  },
  installNative:async(version,onProgress)=>{
    const {Channel,invoke}=await import('@tauri-apps/api/core');
    const progress=new Channel();progress.onmessage=onProgress;
    await invoke('install_pakpost_update',{version,progress});
  },
});
