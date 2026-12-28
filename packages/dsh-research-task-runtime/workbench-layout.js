import {taskManagementRequest} from './workbench-planning-context.js'

// Top-left geometry shared by planning and the serialized canvas. Explicit wide
// content establishes a full-width reading row; other cards fill the two lanes.
export function eventTrackingWorkbenchPanels(input){
 const request=input.originalRequest??'';
 if(input.links?.length||input.tabs?.length||!/事件.{0,6}追踪|跟踪.{0,8}事件|event.{0,12}track|track.{0,14}events/iu.test(request)||
    /首屏|放第一|放在最前|从上到下|顺序为|上半部分|通栏|全宽|左右布局|first panel|full.width/iu.test(request))return input.panels;
 const timelines=input.panels.filter(p=>p.type==='timeline'),actions=input.panels.filter(p=>p.type==='tasks');
 if(timelines.length!==1||actions.length!==1)return input.panels;
 const [timeline]=timelines,[tasks]=actions;
 const short=timeline.artifact?.items?.length>0&&timeline.artifact.items.length<=8&&
    tasks.artifact?.items?.length>0&&tasks.artifact.items.length<=5;
 return [...(short?[{...timeline,layout:'standard'},{...tasks,layout:'standard'}]:[timeline,tasks]),
   ...input.panels.filter(p=>p!==timeline&&p!==tasks)];
}

export function taskManagementWorkbenchPanels(input){
 const request=input.originalRequest??'',panels=input.panels;
 if(input.links?.length||input.tabs?.length||!taskManagementRequest(request)||
    /按以下顺序|从上到下|顺序为|依次展示|先放.{0,32}再放|in this order/iu.test(request))return panels;
 const matches=panels.filter(panel=>panel.type==='view'&&panel.view?.sections?.some(section=>section.kind==='records')&&
    panel.view.filters?.some(key=>{
     const label=input.sharedDatasets?.find(dataset=>dataset.id===panel.view.dataset)?.fields?.find(field=>field.key===key)?.label??'';
     return /状态|负责人|经办人|执行人|status|owners?|assignees?/iu.test(key+' '+label);
    }));
 if(matches.length!==1)return panels;
 const [records]=matches;
 const summaries=panels.filter(panel=>panel.type==='kpi'&&/临期|逾期|到期|阻塞|due|blocked/iu.test(panel.title));
 const summary=summaries.length===1?summaries[0]:undefined;
 return [...(summary?[summary]:[]),{...records,layout:records.layout??'wide'},...panels.filter(panel=>panel!==records&&panel!==summary)];
}

export function workbenchLayoutFrames(input,left=0,top=0,gap=16){
 const cards=input.map(n=>n.workbenchSpan&&n.workbenchLayoutVersion!==1?{...n,workbenchSpan:false}:n);
 const wide=cards.some(n=>n.workbenchSpan===true);
 const leftWidth=Math.max(0,...cards.filter((n,i)=>!n.workbenchSpan&&i%2===0).map(n=>n.width));
 if(!wide){let y=top;return cards.map((n,i)=>{if(i&&i%2===0)y+=Math.max(cards[i-2].height,cards[i-1].height)+gap;return {...n,x:left+(i%2?leftWidth+gap:0),y}})}
 // A single pair can use its intrinsic widths. Two equal lanes leave a
 // chart-sized hole beside a compact list when there is a full-width row.
 const lanes=cards.filter(n=>!n.workbenchSpan)
 const paired=lanes.length===2&&cards.indexOf(lanes[1])===cards.indexOf(lanes[0])+1
 const rowWidth=paired?lanes[0].width+lanes[1].width+gap:Math.max(320,...lanes.map(n=>n.width))*2+gap
 const width=Math.max(980,rowWidth,...cards.filter(n=>n.workbenchSpan).map(n=>n.width));
 const tails=[top,top];
 return cards.map(n=>{
  if(n.workbenchSpan){const y=Math.max(...tails);tails.fill(y+n.height+gap);return {...n,width,x:left,y}}
  const laneIndex=tails[0]<=tails[1]?0:1,y=tails[laneIndex];tails[laneIndex]+=n.height+gap;
  return {...n,x:left+laneIndex*(paired?lanes[0].width+gap:(width+gap)/2),y};
 });
}
