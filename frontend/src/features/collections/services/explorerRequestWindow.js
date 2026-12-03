// Request row groups with fixed geometry; keep disjoint focused/dragged rows
// without mounting everything between the pin and the viewport.
import {cloudViewportWindow} from './cloudRenderBudget.js';
export function requestWindowSegments(total,offset,height,rowHeight,pins=[],overscan=8){
  const count=Math.max(0,Math.floor(total)||0);
  const {start,end}=cloudViewportWindow(count,offset,height,rowHeight,overscan);
  const ranges=start<end?[[start,end]]:[];
  for(const index of pins)if(Number.isInteger(index)&&index>=0&&index<count)ranges.push([index,index+1]);
  ranges.sort((a,b)=>a[0]-b[0]);
  const merged=[];
  for(const range of ranges){const last=merged.at(-1);if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else merged.push(range.slice());}
  return merged;
}
export function sameRequestSegments(a,b){return a.length===b.length&&a.every(([start,end],i)=>start===b[i][0]&&end===b[i][1]);}
