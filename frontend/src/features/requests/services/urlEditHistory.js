// In-memory, per mounted URL field. Never persisted or shared between tabs.
const MAX_EDITS=100, MAX_TEXT=128*1024, MAX_TOTAL=1024*1024;
export const urlSnapshot=(value,start=value.length,end=start)=>({value,start,end});
export function createUrlEditHistory(value=''){
  let present=urlSnapshot(value),undo=[],redo=[],last=null;
  const reset=value=>{present=urlSnapshot(value);undo=[];redo=[];last=null;};
  function sync(value){if(value!==present.value)reset(value);}
  function selection(value,start,end){
    if(value===present.value&&Number.isInteger(start)&&Number.isInteger(end)){
      if(start!==present.start||end!==present.end)last=null;
      present=urlSnapshot(value,start,end);
    }
  }
  function trim(){
    let total=present.value.length+undo.reduce((n,s)=>n+s.value.length,0);
    while(undo.length&&(undo.length>MAX_EDITS||total>MAX_TOTAL))total-=undo.shift().value.length;
  }
  function record(next,{kind='',now=Date.now()}={}){
    if(next.value===present.value){selection(next.value,next.start,next.end);return;}
    if(next.value.length>MAX_TEXT||present.value.length>MAX_TEXT){reset(next.value);present=next;return;}
    // inputType alone cannot distinguish typing from select-all/fill replacement.
    // Only coalesce edits that actually insert/delete at the previous caret.
    const delta=next.value.length-present.value.length;
    const at=present.start;
    const collapsed=at===present.end&&next.start===next.end;
    const sameOutside=(beforeStart,beforeEnd,afterEnd)=>
      present.value.slice(0,beforeStart)===next.value.slice(0,beforeStart)&&
      present.value.slice(beforeEnd)===next.value.slice(afterEnd);
    const contiguous=collapsed&&(
      (kind==='insertText'&&delta>0&&next.start===at+delta&&sameOutside(at,at,next.start))||
      (kind==='deleteContentBackward'&&delta<0&&at+delta>=0&&next.start===at+delta&&sameOutside(next.start,at,next.start))||
      (kind==='deleteContentForward'&&delta<0&&next.start===at&&at-delta<=present.value.length&&sameOutside(at,at-delta,at))
    );
    const adjacent=last&&last.kind===kind&&now-last.time<500&&last.end===at;
    if(!(contiguous&&adjacent))undo.push(present);
    present=next;redo=[];last=contiguous?{kind,time:now,end:next.end}:null;trim();
  }
  function step(direction){
    const from=direction==='undo'?undo:redo,to=direction==='undo'?redo:undo;
    last=null;if(!from.length)return null;
    to.push(present);present=from.pop();return {...present};
  }
  return {sync,selection,record,step};
}
export function urlHistoryShortcut(event){
  if(event.altKey||event.isComposing||!(event.ctrlKey||event.metaKey))return null;
  const key=event.key.toLowerCase();
  if(key==='z')return event.shiftKey?'redo':'undo';
  if(key==='y'&&!event.shiftKey)return 'redo';
  return null;
}
