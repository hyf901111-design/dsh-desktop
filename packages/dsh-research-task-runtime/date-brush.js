export const dateBrushStyle=`
.period-editor{display:grid;gap:5px;font-size:12px;border-bottom:1px solid var(--rule);padding-bottom:9px}
.period-fields{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:4px;max-width:100%}
.period-fields select{width:auto;max-width:min(100%,151px);font-size:12px;min-height:26px}
.period-fields .link{margin-inline-start:6px;white-space:nowrap}
.period-scrub{position:relative;height:43px;margin:0 12px;touch-action:pan-y;cursor:crosshair;user-select:none}
.period-scrub svg{width:100%;height:100%;display:block;overflow:visible;color:var(--muted)}
.period-glass{position:absolute;inset-block:0;background:color-mix(in srgb,var(--primary) 10%,transparent);pointer-events:none}
.period-grip{position:absolute;border-radius:4px;width:9px;background:var(--primary);transform:translateX(-50%);inset-block:3px;cursor:ew-resize}
.period-grip::after{content:'';position:absolute;background:var(--sherlock-control-bg);opacity:.85;width:1px;height:12px;left:4px;top:calc(50% - 6px)}
.period-grip::before{content:'';position:absolute;inset:-3px -6px}
.period-info{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 10px}
.period-info b{font-size:13px}
.period-info .hint{margin-inline-start:auto}
.period-empty{padding:12px 0;color:var(--muted)}
.period-toggle{color:var(--action);min-height:26px}
.period-toggle[aria-expanded=true]{color:inherit;background:var(--wash)}
.period-compact{display:flex;align-items:center;padding-bottom:7px;gap:4px;max-width:640px;margin-inline-start:auto}
.period-compact .period-fields{display:contents}
.period-compact [data-key=date-from]{order:0}
.period-compact .period-scrub{flex:1;order:1;height:28px;border-radius:4px;margin:0 10px}
.period-compact .period-scrub::before{content:'';position:absolute;inset:11px 0;border-radius:4px;background:var(--soft)}
.period-compact .period-glass{inset-block:11px;background:color-mix(in srgb,var(--primary) 60%,var(--paper))}
.period-compact [data-key=date-to]{order:2}
.period-compact [data-key=date-clear]{order:3}
.period-compact .period-fields .hint,.period-compact .period-info,.period-compact svg{display:none}
.period-compact .period-grip::before{inset:-4px -7px}
/* Keep both dates together rather than squeezing the track down to
   the width of its handles. The two selects remain keyboard inputs. */
@container reading (max-width:318px){
 .period-compact{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;padding-bottom:4px}
 .period-compact .period-fields{display:flex;gap:5px;align-items:center}
 .period-compact .period-fields .hint{display:inline;order:1}
 .period-compact .period-fields .link{margin-inline-start:0}
 .period-compact .period-scrub{order:1;margin-inline:11px}
 .period-compact .period-fields select{flex:0 1 auto;min-width:0}
}
@container reading (min-width:625px){
 .period-editor:not(.period-compact){
  grid-template-columns:minmax(0,1fr) minmax(136px,1fr) max-content;align-items:center;gap:5px 18px
 }
 .period-editor:not(.period-compact) .period-info{grid-area:1/1;line-height:1.4;overflow-wrap:anywhere}
 .period-editor:not(.period-compact) .period-info .hint{margin-inline-start:0}
 .period-editor:not(.period-compact) .period-scrub{grid-area:1/2;height:36px}
 .period-editor:not(.period-compact) .period-fields{grid-area:1/3}
 .period-editor>.hint{grid-column:1/-1}
}
@container reading (max-width:370px){
 .period-editor:has(.period-fields.time){grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);column-gap:3px;align-items:center}
 .period-fields.time{display:contents}
 .period-fields.time select{width:100%;padding-inline:1px}
 .period-fields.time .link{grid-area:3/3;margin:0;justify-self:end;padding:3px}
 .period-fields.time~.period-scrub{grid-area:2/1/3/-1;height:33px}
 .period-fields.time~.period-info{grid-area:3/1/4/-1;margin-inline-end:64px;overflow-wrap:anywhere}
}
`

// Slice only the dated inspection model. The original artifact, raw
// rows, publication time, normalization baseline and refresh parameters
// never change. Re-resolve endpoints by date on a new source edition.
export function dateWindow(source,from,to) {
 const ticks=source[0]?.ticks
 if(!ticks||!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>=ticks.length||from>=to||
    source.some(d=>d.ticks.length!==ticks.length||d.ticks.some((v,i)=>v!==ticks[i])))return
 if(from===0&&to===ticks.length-1)return source
 return source.map(d=>({...d,ticks:d.ticks.slice(from,to+1),
  ...(d.city?{city:{...d.city,ticks:d.city.ticks.slice(from,to+1)}}:{}),
  series:d.series.map(r=>({...r,values:r.values.slice(from,to+1)}))}))
}

// One horizontal drag applies the same dates to every view in this
// composition. Render only the local selection preview during a drag.
// The two native selects provide exact dates and a keyboard alternative.
export function drawDateBrush(parent,options) {
 const {source,person,from,to,change,el,vec,btn,pick,pigment,withUnit,differenceUnit}=options
 const {ticks,series,clock}=source, row=series[person],last=ticks.length-1
 const box=el(parent,'div',options.compact?'period-editor period-compact':'period-editor')
 box.setAttribute('role','group')
 box.setAttribute('aria-label','选择研读区间')
 const controls=el(box,'div','period-fields'+(clock?' time':''))
 const start=pick(controls,ticks,from,'区间起点',i=>change(i,to),'date-from')
 el(controls,'span','hint','至')
 const end=pick(controls,ticks,to,'区间终点',i=>change(from,i),'date-to')
 const all=btn(controls,'link',options.compact?'还原':'全部时段',()=>change(0,last),'date-clear')
 if(options.compact)all.setAttribute('aria-label','恢复全部年份')
 const track=el(box,'div','period-scrub')
 track.setAttribute('aria-hidden','true')
 track.title='拖动两端调整范围，或直接在图上划选'
 const svg=vec(track,'svg',{viewBox:'0 0 400 44',preserveAspectRatio:'none'})
 const x=i=>400*i/last
 const values=row.values.filter(Number.isFinite)
 if(!options.compact&&values.length){
  const low=Math.min(...values),high=Math.max(...values)
  const y=v=>low===high?22:39-34*((v-low)/(high-low))
  // Break at missing values, including the first and last observation.
  // Keep isolated points visible without joining across a gap.
  let path=''
  for(let i=0;i<=last;i++){
   const v=row.values[i]
   if(!Number.isFinite(v))continue
   const prior=Number.isFinite(row.values[i-1])
   if(!prior&&!Number.isFinite(row.values[i+1]))vec(svg,'circle',{cx:x(i),cy:y(v),r:2,fill:pigment(person)})
   else path+=(prior?' L':' M')+x(i)+' '+y(v)
  }
  if(path)vec(svg,'path',{d:path,fill:'none',stroke:pigment(person),'stroke-linejoin':'round',
   'stroke-width':1.4,'vector-effect':'non-scaling-stroke'})
 }
 const glass=el(track,'div','period-glass'),a=el(track,'div','period-grip'),b=el(track,'div','period-grip')
 const info=el(box,'div','period-info')
 const name=el(info,'span','',row.name)
 name.title='下方各图使用共同区间，小图显示此对象的完整序列'
 const summary=el(info,'b'),label=el(info,'span','hint')
 if(options.normalized)el(box,'span','hint','数值仍以 '+ticks[0]+' 为基准，所选区间只改变比较范围。')
 const update=(left,right)=>{
  a.style.left=glass.style.left=left/last*100+'%'
  b.style.left=right/last*100+'%'
  glass.style.width=(right-left)/last*100+'%'
  start.selectedIndex=left
  end.selectedIndex=right
  const v=row.values[left],w=row.values[right]
  summary.textContent=Number.isFinite(v)&&Number.isFinite(w)&&Number.isFinite(w-v)?
   '期末减期初 '+withUnit(w-v,differenceUnit,true):'端点缺测'
  const missing=row.values.slice(left,right+1).filter(v=>!Number.isFinite(v)).length
  label.textContent=(right-left+1)+' 期'+(missing?' · '+missing+' 期缺测':'')+' / '+ticks.length+' 期'
 }
 update(from,to)
 for(let i=0;i<=last;i++){
  start.options[i].disabled=i>=to
  end.options[i].disabled=i<=from
 }
 all.disabled=!from&&to===last
 let drag
 const at=e=>{
  const r=track.getBoundingClientRect()
  // An enlarged handle may span several ticks. Measure motion from
  // where it was pressed, not the nearest tick under the pointer.
  const scale=last/Math.max(1,r.width)
  const position=drag&&drag.edge!==-1
   ? (drag.edge===0?from:to)+(e.clientX-drag.x)*scale
   : (e.clientX-r.left)*scale
  return Math.min(last,Math.max(0,Math.round(position)))
 }
 const move=e=>{
  if(!drag||e.pointerId!==drag.id)return
  const i=at(e)
  const l=drag.edge===1?from:drag.edge===0?Math.min(i,to-1):Math.min(drag.index,i)
  const r=drag.edge===0?to:drag.edge===1?Math.max(i,from+1):Math.max(drag.index,i)
  if(l===r||drag.left===l&&drag.right===r)return
  drag.left=l;drag.right=r
  update(l,r)
 }
 track.addEventListener('pointerdown',e=>{
  if(drag||e.button!==0||!e.isPrimary)return
  const index=at(e)
  // At adjacent dates the hit areas overlap. DOM order would always
  // favour the end even when the pointer is centred on the start.
  let edge=-1
  if(e.target===a||e.target===b){
   const r=track.getBoundingClientRect()
   edge=e.clientX-r.left<r.width*(from+to)/(2*last)?0:1
  }
  drag={id:e.pointerId,index,edge,x:e.clientX,left:from,right:to}
  track.setPointerCapture(e.pointerId)
 })
 track.addEventListener('pointermove',move)
 track.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return
  move(e)
  const {left,right}=drag
  drag=undefined
  if(left!==from||right!==to)change(left,right)
 })
 const cancel=e=>{
  if(drag&&drag.id===e.pointerId){drag=undefined;update(from,to)}
 }
 track.addEventListener('lostpointercapture',cancel)
 track.addEventListener('pointercancel',cancel)
}
