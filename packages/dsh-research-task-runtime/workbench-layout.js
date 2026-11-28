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

export function workbenchLayoutFrames(input,left=0,top=0,gap=16){
 const cards=input.map(n=>n.workbenchSpan&&n.workbenchLayoutVersion!==1?{...n,workbenchSpan:false}:n);
 const wide=cards.some(n=>n.workbenchSpan===true);
 const leftWidth=Math.max(0,...cards.filter((n,i)=>!n.workbenchSpan&&i%2===0).map(n=>n.width));
 if(!wide){let y=top;return cards.map((n,i)=>{if(i&&i%2===0)y+=Math.max(cards[i-2].height,cards[i-1].height)+gap;return {...n,x:left+(i%2?leftWidth+gap:0),y}})}
 const lane=Math.max(320,...cards.filter(n=>!n.workbenchSpan).map(n=>n.width)),width=Math.max(980,lane*2+gap,...cards.filter(n=>n.workbenchSpan).map(n=>n.width));
 const tails=[top,top];
 return cards.map(n=>{
  if(n.workbenchSpan){const y=Math.max(...tails);tails.fill(y+n.height+gap);return {...n,width,x:left,y}}
  const laneIndex=tails[0]<=tails[1]?0:1,y=tails[laneIndex];tails[laneIndex]+=n.height+gap;
  return {...n,x:left+laneIndex*(width+gap)/2,y};
 });
}
