export const occurrenceStyle=`
.event-hours{container:occurrence / inline-size;font-variant-numeric:tabular-nums;border-bottom:1px solid var(--rule);padding:2px 0 10px;margin-bottom:8px}
.hour-head,.hour-title,.hour-summary,.hour-range,.hour-help{display:flex;align-items:center;flex-wrap:wrap;gap:3px 7px}
.hour-title{margin-right:auto}
.hour-head{font-size:12px;padding-bottom:5px}
.hour-title strong{font-size:13px;font-weight:620}
.hour-title span,.hour-range span,.hour-summary span,.hour-help{color:var(--muted);font-size:11px}
.hour-head .link{min-height:25px;padding:2px 4px}
.hour-head button:disabled{color:var(--muted);opacity:.9;cursor:default}
.hour-range{margin-left:auto;justify-content:flex-end;gap:3px}
.hour-range select{padding-inline:2px;background-color:transparent;border-color:transparent;min-height:26px;font-size:12px;color:var(--ink);font-variant-numeric:tabular-nums}
.hour-range select:hover{background-color:var(--wash)}
.hour-summary{gap:1px 5px;font-size:12px}
.hour-summary strong{font-size:15px;font-weight:620}
.hour-summary span{margin-right:auto}
.hour-summary .hour-peak{font-size:12px;min-height:25px;padding:2px 4px;font-weight:550;color:var(--action);line-height:1.35;text-align:right}
.hour-scroll{overflow-x:auto;scrollbar-width:thin}
.hour-bars{display:flex;height:83px;padding:4px 0 21px}
.hour-bars button{isolation:isolate;flex:1 0 0;position:relative;display:flex;align-items:flex-end;justify-content:center;min-width:0;height:100%;min-height:0;border-radius:0;border:0;border-bottom:1px solid var(--rule);padding:16px 0 0;outline-offset:-2px}
.hour-bars i{background:var(--sherlock-chart-1);border-radius:2px 2px 0 0;width:clamp(4px,70%,28px);opacity:.76}
.hour-bars [data-count="0"] i{background:var(--muted);opacity:.37}
.hour-bars b{position:absolute;font-size:11px;top:0;color:var(--action);font-weight:600}
.hour-bars [data-peak=true] i,.hour-bars [aria-pressed=true] i{background:var(--action);opacity:1}
.hour-bars [data-active=true]::after{position:absolute;content:"";bottom:-2px;width:95%;height:3px;background:var(--action)}
.hour-bars [aria-pressed=true],.hour-bars button:hover{background:var(--wash)}
.hour-bars button.dim i,.hour-bars button.dim b{opacity:.35}
.hour-bars button:focus-visible{z-index:1;outline:2px solid var(--action)}
.hour-bars time{position:absolute;font-size:10px;color:var(--muted);bottom:-18px;white-space:nowrap;font-weight:400}
.hour-bars button:first-child time{left:0}
.hour-bars button:last-child time{right:0}
.hour-help{justify-content:space-between;line-height:1.3}
.hour-help .active{color:var(--action);font-weight:550}
.earth-by-hour .earth-detail{min-width:0}
.earth-by-hour .earth-heading{margin-inline:10px}
.earth-by-hour .earth-map .preview{white-space:pre-line}
.earth-by-hour .earth-detail{font-variant-numeric:tabular-nums}
.earth-by-hour .record-heading{padding-block:2px}
@container (max-width:598px){
 .earth-by-hour .earth-map,.earth-by-hour .earth-legend,.earth-by-hour .earth-heading{margin-inline:0}
 .earth-by-hour .earth-caption{font-size:12px}
 .earth-by-hour .earth-caption b{flex:1 1 118px}
}
.earth-by-hour .earth-selected[hidden]{display:none}
.earth-by-hour .earth-vacant{display:grid;gap:5px;font-size:13px;padding:12px 0}
.earth-vacant span{font-size:12px;color:var(--muted)}
@container (min-width:599px){
 .earth-by-hour .earth-view{max-width:none}
}
@container occurrence (max-width:447px){
 .hour-range{order:2;width:100%;justify-content:flex-end;border-top:1px solid var(--rule);padding-top:3px}
 .hour-range select{max-width:calc((100% - 20px) / 2);font-size:11px}
 .hour-summary .hour-peak{margin-left:auto;padding-right:0}
 .hour-help{font-size:10px;gap:2px 5px}
}
`

// Wall-clock bins for the verified occurrence timestamps, never the
// publication times. Both partial hours belong to the source window.
// Keep record indices in provider order so all views use the same IDs.
export function occurrenceHours(data){
 const {windowStart,windowEnd,eventTime}=data.exploration
 const time=data.columns.indexOf('原始时间（UTC）')
 const local=data.columns[eventTime]==='发生时间（北京时间）'
 if(time<0||!local&&data.columns[eventTime]!=='发生时间（UTC）')return
 const hour=3600000
 const end=Date.parse(windowEnd)
 const start=windowStart===undefined?end-24*hour:Date.parse(windowStart)
 const first=Math.floor(start/hour)
 const count=Math.ceil(end/hour)-first
 if(!Number.isFinite(count)||count<1||count>169)return
 const zone=local?'北京时间':'UTC'
 const stamp=at=>new Date(at+(local?8*hour:0)).toISOString().slice(5,16).replace('T',' ')
 const bins=Array.from({length:count},(_,i)=>{
  const a=(first+i)*hour,b=a+hour
  const left=stamp(Math.max(a,start)),right=stamp(Math.min(b,end))
  const label=left+' – '+(right.startsWith(left.slice(0,5))?right.slice(6):right)
  return {left,right,label,partial:a<start||b>end,n:0}
 })
 const positions=data.rows.map(row=>{
  const at=Date.parse(row[time])
  // The final instant is included by USGS, even at exactly HH:00.
  if(!(at>=start&&at<=end))return -1
  const i=Math.min(count-1,Math.floor(at/hour)-first)
  bins[i].n++
  return i
 })
 if(positions.includes(-1))return
 const peak=Math.max(...bins.map(b=>b.n))
 const peaks=bins.flatMap((b,i)=>b.n===peak?[i]:[])
 const all=positions.map((_,i)=>i)
 let lo=0,hi=count-1,indices=all
 const set=(a,b)=>{
  lo=a
  hi=b
  indices=lo===0&&hi===count-1?all:all.filter(i=>positions[i]>=lo&&positions[i]<=hi)
 }
 return {
  get indices(){return indices},
  get range(){return indices!==all?[lo+first,hi+first]:undefined},
  reset(){set(0,count-1)},
  restore(range){
   set(0,count-1)
   if(!Array.isArray(range)||range.length!==2||!range.every(Number.isSafeInteger)||range[1]<range[0])return
   const a=range[0]-first,b=range[1]-first
   if(b<0||a>=count)return '所选时段已离开查询范围，现显示全部记录。'
   set(Math.max(a,0),Math.min(b,count-1))
   if(a<0||b>=count)return '已保留所选时段与最新查询范围重叠的部分。'
  },
  draw(slot,ctx,refresh){
   const {el,btn,named,pick,person}=ctx
   const root=el(slot,'section','event-hours')
   root.setAttribute('aria-label','分时统计与时段筛选')
   const top=el(root,'div','hour-head')
   const title=el(top,'div','hour-title')
   el(title,'strong','','每小时事件数')
   el(title,'span','',zone)
   const controls=el(top,'div','hour-range')
   const select=(a,b,focus)=>{
    set(a,b)
    refresh(indices.includes(person)?person:indices[0],focus)
   }
   const startBox=pick(controls,bins.map(b=>b.left),lo,'开始时刻',a=>select(a,Math.max(a,hi)),'hour-from')
   el(controls,'span','','至')
   const endBox=pick(controls,bins.map(b=>b.right),hi,'结束时刻',b=>select(Math.min(lo,b),b),'hour-to')
   startBox.title='开始时刻 · '+bins[lo].left
   endBox.title='结束时刻 · '+bins[hi].right
   const reset=()=>select(0,count-1)
   const clear=named(btn(top,'link','全部',reset,'hour-all'),'恢复全部时段')
   clear.disabled=indices===all
   const line=el(root,'div','hour-summary')
   const n=el(line,'strong','',indices.length+' 起')
   n.setAttribute('aria-live','polite')
   el(line,'span','',indices===all?'本次返回':'所选时段')
   const hottest=peaks.includes(lo)&&lo===hi?peaks[(peaks.indexOf(lo)+1)%peaks.length]:peaks[0]
   const peakLabel=bins[peaks[0]].label
   const hint=btn(line,'hour-peak','峰值 '+peak+' 起 · '+(peaks.length>1?peaks.length+' 个时段':peakLabel),()=>select(hottest,hottest,hottest),'hour-peak')
   named(hint,(peaks.length>1?'轮看峰值时段':'查看峰值时段')+' · '+bins[hottest].label)
   const rail=el(root,'div','hour-scroll')
   const graph=el(rail,'div','hour-bars')
   graph.style.minWidth=count*8+'px'
   graph.setAttribute('role','group')
   graph.setAttribute('aria-label','按小时统计，方向键移动，回车选择，按住 Shift 扩展，Esc 恢复全部')
   let focus=positions[person]
   if(focus<lo||focus>hi)focus=lo
   const buttons=[]
   const footer=el(root,'div','hour-help')
   const hintText='点选时段查看震中'
   const status=el(footer,'span','',hintText)
   const note=el(footer,'span','',bins[0].partial||bins.at(-1).partial?'首尾按实际时长统计':'仅统计返回记录')
   const selectHour=(e,i)=>{
    if(e.shiftKey&&indices!==all)select(Math.min(lo,i),Math.max(hi,i),i)
    else if(i===lo&&i===hi)reset()
    else select(i,i,i)
   }
   for(const [i,b] of bins.entries()){
    const bar=btn(graph,'',undefined,e=>selectHour(e,i),'hour-'+i)
    buttons.push(bar)
    bar.tabIndex=i===focus?0:-1
    bar.dataset.count=b.n
    bar.dataset.active=i===positions[person]&&indices.includes(person)?'true':'false'
    bar.dataset.peak=b.n===peak?'true':'false'
    bar.setAttribute('aria-pressed',String(indices!==all&&i>=lo&&i<=hi))
    if(i<lo||i>hi)bar.classList.add('dim')
    const label=b.label+' · '+b.n+' 起'+(b.partial?' · 不足一小时':'')
    named(bar,label)
    const show=()=>{
     status.textContent=label
     status.className='active'
     note.hidden=true
    }
    const clear=()=>{
     status.textContent=hintText
     status.className=''
     note.hidden=false
    }
    bar.addEventListener('pointerenter',show)
    bar.addEventListener('focus',show)
    bar.addEventListener('blur',clear)
    bar.addEventListener('pointerleave',clear)
    const block=el(bar,'i')
    block.style.height=b.n?100*b.n/peak+'%':'2px'
    if(b.n&&b.n===peak)el(bar,'b','',b.n)
    if(i===0||i===count-1||i>=5&&i<count-5&&Number(b.left.slice(6,8))%6===0)
     el(bar,'time','',i===count-1?b.right.slice(6):b.left.slice(6))
    bar.addEventListener('keydown',e=>{
     const j={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:count-1}[e.key]
     if(e.key==='Escape'){e.preventDefault();reset();return}
     if(j===undefined||e.ctrlKey||e.metaKey||e.altKey)return
     e.preventDefault()
     if(!buttons[j])return
     if(e.shiftKey)select(Math.min(i,j,lo===0&&hi===count-1?i:lo),Math.max(i,j,lo===0&&hi===count-1?i:hi),j)
     else{
      buttons[focus].tabIndex=-1
      buttons[j].tabIndex=0
      focus=j
      buttons[j].focus()
     }
    })
   }
   if(indices!==all)rail.scrollLeft=Math.max(0,(lo+hi+1)/2/count*rail.scrollWidth-rail.clientWidth/2)
  }
 }
}
