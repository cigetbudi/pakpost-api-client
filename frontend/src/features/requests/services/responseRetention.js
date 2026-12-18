// User-initiated only. Never drop unsaved request edits, examples, auth,
// attachments, or the active/in-flight response. Saved examples are separate.
export function releaseInactiveResponses(drafts,activeId,inFlightId){
  let count=0;
  for(const [id,draft] of Object.entries(drafts)){
    if(id===activeId||id===inFlightId||!draft)continue;
    if(!draft.result&&!draft.prettyResponse&&!draft.scriptLog?.length&&!draft.scriptTests?.length&&!draft.scriptError&&!draft.scriptDiagnostic)continue;
    drafts[id]={...draft,result:null,prettyResponse:'',scriptLog:[],scriptTests:[],scriptError:'',scriptDiagnostic:null,resTab:'body'};
    count++;
  }
  return count;
}
