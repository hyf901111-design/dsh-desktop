// Compare each series with itself, on a common annual axis. Only an
// uninterrupted run of equal extrema may precede a confirmed reversal.
export function drawAnnualExtremes(slot,ui,low,change){
 const {el,btn,vec,withUnit,named,choose,s,d,current,person,navigate}=ui
 const {ticks,unit}=d
 const limit=low?'最低':'最高',noun=low?'低点':'高点',turn=low?'反弹':'回落'
 const field=low?'low':'high'
 const year=j=>ticks[j]+' 年'
 const amount=n=>withUnit(n,unit)
 const at=(r,j)=>ticks[j]+'  '+amount(r.values[j])
 const points=s.people.map(r=>{
  const level=r[field]
  const hits=Number.isFinite(level)?r.values.flatMap((n,j)=>n===level?[j]:[]):[]
  const start=hits[0]
  let j=start
  if(start!==undefined)while(j+1<ticks.length&&Number(ticks[j+1])===Number(ticks[j])+1&&r.values[j+1]===level)j++
  const next=j+1<ticks.length&&Number(ticks[j+1])===Number(ticks[j])+1&&Number.isFinite(r.values[j+1])?j+1:undefined
  return {...r,level,hits,start,next,last:j}
 })
 const counts=new Map()
 for(const row of points)if(row.hits.length)counts.set(row.start,(counts.get(row.start)||0)+1)
 const valid=points.filter(r=>r.hits.length)
 const missing=points.length-valid.length
 const occurrences=[...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0]-b[0])
 const best=occurrences[0]
 const selected=points[person]
 const card=el(slot,'div','annual-points')
 const title=el(card,'div','ex-title')
 const result=el(title,'div','ex-result')
 const together=best&&best[1]>1&&best[1]!==occurrences[1]?.[1]
 const tied=valid.some(r=>r.hits.length>1)
 const subject=(tied?'首次':'')+noun
 if(together){
  el(result,'strong','',year(best[0]))
  const part=best[1]===valid.length?valid.length:best[1]+'/'+valid.length
  el(result,'span','',part+' 项同年'+(tied?'首次达':'达')+limit+'值')
 }else{
  el(result,'strong','',valid.length>1?counts.size+' 个年份':valid.length?year(best[0]):'缺测')
  el(result,'span','',valid.length>1?valid.length+' 项'+subject+'分布在这些年份':valid.length?'仅一项有记录':'区间内无观测值')
 }
 const modes=el(title,'div','ex-modes')
 for(const [isLow,text]of [[false,'高点'],[true,'低点']]){
  const option=btn(modes,'',text,()=>{if(low!==isLow)change(isLow)},isLow?'ext-low':'ext-high')
  option.setAttribute('aria-pressed',String(low===isLow))
 }
 if(missing||tied)el(card,'div','hint',[missing?missing+' 项无记录':'',tied?'同值均标点，按首次出现统计':''].filter(Boolean).join(' · '))
 const line=el(card,'div','ex-line ex-label')
 el(line,'span','','对象')
 const ends=el(line,'span','ex-ends')
 el(ends,'span','',ticks[0])
 el(ends,'span','ex-window','共用纵轴')
 el(ends,'span','',ticks.at(-1))
 const when=el(line,'span','',noun+'年份')
 const score=el(line,'span','',limit+'值')
 const list=el(card,'div','ex-list')
 const x=j=>ticks.length>1?100*j/(ticks.length-1):50
 const y=v=>s.high===s.low?50:90-80*ui.scale(v,s.low,s.high)
 const references=[]
 let reading
 function scan(j){
  if(j===reading)return
  reading=j
  const hover=j!==undefined
  card.toggleAttribute('data-scan',hover)
  when.textContent=hover?'对照年份':noun+'年份'
  score.textContent=hover?'当年值':limit+'值'
  for(const item of references){
   const {r,stamp,value,dot}=item
   const v=hover?r.values[j]:r.level
   stamp.textContent=hover?ticks[j]:item.label
   value.textContent=amount(v)
   dot.hidden=!hover||!Number.isFinite(v)
   if(!dot.hidden){
    dot.style.left=x(j)+'%'
    dot.style.top=y(v)+'%'
   }
  }
 }
 for(const r of points){
  const valid=r.hits.length>0,i=r.i
  const select=e=>{
   const hit=e.detail&&axis.contains(e.target)
   choose(i,hit?locate(e):r.start??current)
  }
  const row=btn(list,'ex-line','',select,'ext-row-'+i)
  row.setAttribute('aria-pressed',String(i===person))
  const caption=valid?r.name+'，'+year(r.start)+'，'+limit+amount(r.level):r.name+'，区间内缺测'
  named(row,caption+'。左右键查看相邻年份，上下键切换对象')
  el(row,'b','ex-name',r.name)
  const axis=el(row,'span','ex-axis')
  axis.setAttribute('aria-hidden','true')
  const graph=vec(axis,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none'})
  if(s.high>0&&s.low<0)vec(graph,'line',{x1:0,x2:100,y1:y(0),y2:y(0),stroke:'var(--rule)','vector-effect':'non-scaling-stroke'})
  const dots=(j,cls)=>{
   const dot=el(axis,'span','ex-dot '+cls)
   dot.style.left=x(j)+'%'
   dot.style.top=y(r.values[j])+'%'
  }
  let path='',active=false
  r.values.forEach((v,j)=>{
   if(!Number.isFinite(v)){active=false;return}
   const linked=active&&Number(ticks[j])===Number(ticks[j-1])+1
   path+=(linked?'L':'M')+x(j)+' '+y(v)
   if(!linked&&(!Number.isFinite(r.values[j+1])||Number(ticks[j+1])!==Number(ticks[j])+1))dots(j,'isolated')
   active=true
  })
  if(path)vec(graph,'path',{d:path,fill:'none',stroke:'currentColor','stroke-linejoin':'round','stroke-width':1.6,'vector-effect':'non-scaling-stroke'})
  for(const j of r.hits)dots(j,'ex-hit')
  if(i===person&&r.next!==undefined)dots(r.next,'ex-next')
  if(Number.isFinite(r.values[current]))dots(current,'ex-current')
  const label=valid?ticks[r.start]+(r.hits.length>1?' 等':''):'—'
  const stamp=el(row,'span','ex-year',label)
  stamp.dataset.label=subject
  const value=el(row,'strong','ex-value',amount(r.level))
  const dot=el(axis,'span','ex-dot ex-cursor')
  dot.hidden=true
  references.push({r,stamp,value,label,dot})
  const locate=e=>{
   const box=axis.getBoundingClientRect()
   return Math.round((ticks.length-1)*ui.scale(e.clientX,box.left,box.right))
  }
  axis.onpointermove=e=>{if(e.pointerType!=='touch'&&!e.buttons)scan(locate(e))}
  axis.onpointerleave=axis.onpointercancel=()=>scan()
  row.onfocus=()=>{if(row.matches(':focus-visible'))scan(current)}
  row.onblur=()=>scan()
  row.onkeydown=e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault()
    e.stopPropagation()
    const dest=points[i+(e.key==='ArrowUp'?-1:1)]
    if(!dest)return
    choose(dest.i,dest.start??current)
    ui.node.shadowRoot.querySelector('[data-key="ext-row-'+dest.i+'"]')?.focus()
   }else navigate(e)
  }
 }
 if(!selected)return
 const focus=el(card,'div','ex-reading')
 el(focus,'b','ex-chosen',selected.name)
 if(!selected.hits.length){
  el(focus,'span','hint','区间内没有可比较的数值')
  return
 }
 const jump=(j,cls,label,key)=>{
  const mark=btn(focus,'ex-jump '+cls,'',()=>choose(person,j),key)
  el(mark,'span','',label)
  el(mark,'b','',at(selected,j))
  if(j===current)mark.setAttribute('aria-current','true')
  return mark
 }
 jump(selected.start,'ex-top',subject,'ext-first')
 const next=selected.next
 if(next!==undefined){
  el(focus,'span','ex-arrow','→')
  const target=jump(next,'ex-after','首次'+turn,'ext-after')
  const delta=selected.values[next]-selected.level
  el(target,'span','ex-change',withUnit(delta,s.differenceUnit,true))
 }else el(focus,'span','hint',selected.last===ticks.length-1?'已到区间末期，未观察到'+turn:'相邻年份缺测，无法判断何时'+turn)
 if(current!==selected.start&&current!==next)
  el(focus,'span','ex-other','当前  '+at(selected,current))
 if(selected.hits.length>1){
  const tied=el(card,'div','ex-ties')
  el(tied,'span','hint','并列'+noun)
  for(const j of selected.hits)btn(tied,'link',ticks[j],()=>choose(person,j),'ext-tie-'+j)
 }
}

export const annualStyle=`
.annual-points{--top-mark:var(--sherlock-chart-2,#ce8330);--text:var(--sherlock-text);font-size:13px}
/* Only shorten an annual tab after measuring the whole group. Three
   complete labels often still fit above the date row on narrow cards. */
header[data-fit="brief"] .switches .mode[data-short]{font-size:0;line-height:0}
header[data-fit="brief"] .switches .mode[data-short] .scope-name{display:none}
header[data-fit="brief"] .switches .mode[data-short]::before{content:attr(data-short);font-size:12px;line-height:20px}
.ex-title,.ex-result,.ex-reading,.ex-modes,.ex-ties{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px}
.ex-title{justify-content:space-between;margin-bottom:7px}
.ex-result{align-items:baseline;column-gap:8px}
.ex-result strong{font-size:clamp(20px,4cqi,28px);line-height:1.2;letter-spacing:-.03em}
.ex-modes{flex-wrap:nowrap;gap:2px;margin-left:auto}
.ex-modes button{font-size:12px;min-height:28px;padding:4px 9px;color:var(--muted);border-radius:4px}
.ex-modes button[aria-pressed=true]{background:var(--wash);color:var(--action);font-weight:620;box-shadow:none}
.ex-line{display:grid;grid-template-columns:clamp(66px,16%,164px) minmax(0,1fr) 66px minmax(72px,16%);align-items:center;gap:10px;
 text-align:right;padding:5px 7px;width:100%;border-radius:0;border-top:1px solid var(--rule);min-height:44px}
.ex-line[aria-pressed=true]{box-shadow:inset 2px 0 var(--ink)}
.ex-line:hover .ex-name{text-decoration:underline;text-underline-offset:3px}
.ex-line>:first-child{text-align:left}
.ex-label{font-size:12px;color:var(--muted);min-height:0;border:0;padding-block:0 4px}
.ex-ends{display:flex;justify-content:space-between;gap:4px;margin:0 5px;white-space:nowrap}
.ex-label>:nth-child(3),.ex-year{position:relative}
.ex-label>:nth-child(3)::before,.ex-year::before{content:'';position:absolute;top:0;bottom:0;left:-3px;border-left:1px solid var(--rule)}
.ex-axis{display:block;cursor:crosshair;height:34px;position:relative;margin:0 5px;color:color-mix(in srgb,var(--ink) 72%,var(--muted))}
.ex-axis svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ex-dot{position:absolute;transform:translate(-50%,-50%);width:5px;height:5px;border-radius:50%;background:currentColor}
.ex-hit,.ex-next{width:9px;height:9px;background:var(--top-mark);border:1px solid var(--paper)}
.ex-next{background:var(--ink);border-radius:2px}
.ex-current{width:12px;height:12px;background:transparent;border:1px solid var(--text)}
.annual-points[data-scan] .ex-current{visibility:hidden}
.ex-cursor{width:10px;height:10px;border:2px solid var(--text);background:var(--paper)}
.ex-cursor::before{content:'';position:absolute;inset:-34px 2px;border-left:1px dashed var(--muted);mask-image:linear-gradient(black 43%,transparent 43% 57%,black 57%)}
.ex-axis:has(.ex-cursor:not([hidden])){clip-path:inset(-3px -7px)}
.annual-points[data-scan] .ex-year{color:var(--action);font-weight:600}
.ex-line[aria-pressed=true] .ex-axis{color:var(--ink)}
.ex-value{font-size:15px}
.ex-name{overflow-wrap:anywhere}
.ex-reading{border-top:1px solid var(--rule);padding:6px 0 0;gap:3px 8px}
.ex-chosen{padding-inline:3px;overflow-wrap:anywhere}
.ex-jump,.ex-other{display:inline-flex;align-items:center;flex-wrap:wrap;gap:2px 6px;color:var(--muted);font-size:12px}
.ex-jump b{color:var(--text);font-size:14px;white-space:pre}
.ex-jump{min-height:28px;border-radius:4px;padding:4px 7px}
.ex-jump span:first-child{white-space:nowrap}
.ex-jump::before{content:'';width:8px;height:8px;border-radius:100%;background:var(--top-mark);flex-shrink:0}
.ex-after::before{background:var(--ink);border-radius:2px}
.ex-change{color:var(--text)}
.ex-jump[aria-current]{background:var(--wash)}
.ex-arrow{color:var(--muted)}
.ex-other{margin-left:auto}
@container(max-width:490px){
 .ex-line{grid-template-columns:clamp(46px,17%,74px) minmax(0,1fr) 51px minmax(56px,19%);column-gap:10px;padding-inline:5px}
 .ex-window,.ex-arrow{display:none}
 .ex-title,.ex-result{gap:3px 6px}
 .ex-modes button{padding-inline:7px}
 .ex-result,.ex-year{font-size:12px}
 .ex-result strong{font-size:18px}
 .ex-value,.ex-jump b{font-size:13px}
 .ex-reading{display:grid;grid-template-columns:fit-content(20%) minmax(0,1fr);gap:0 5px}
 .ex-jump,.ex-reading>.hint,.ex-other{grid-column:2}
 .ex-jump span:first-child{min-width:4em;text-align:left}
 .ex-chosen{grid-row:1 / span 2}
 .ex-other{justify-self:start;margin:3px 0 0 7px}
 .ex-change{margin-left:auto}
}
/* On a very narrow card the scale and each plot have full rows.
   Keep the matched year next to its value, away from the range. */
@container(max-width:302px){
 .ex-title{display:grid;grid-template-columns:1fr auto;gap:2px 6px}
 .ex-result{display:contents}
 .ex-result span{grid-column:1/-1;grid-row:2}
 .ex-modes{grid-column:2;grid-row:1}
 .ex-modes button{padding-inline:6px}
 .ex-label>:not(.ex-ends){display:none}
 .ex-line{grid-template-columns:minmax(0,1fr) auto minmax(54px,max-content);gap:3px 9px}
 .ex-ends,.ex-axis{grid-column:1/-1;grid-row:1}
 .ex-window{display:inline}
 .ex-axis{height:30px}
 .ex-ends{font-size:11px}
 .ex-name,.ex-value,.ex-year{grid-row:2}
 .ex-year{color:var(--muted)}
 .ex-year::before{position:static;content:attr(data-label);margin-right:4px;border:0}
 .annual-points[data-scan] .ex-year::before{content:'对照'}
 .ex-reading{grid-template-columns:1fr;row-gap:2px}
 .ex-chosen,.ex-jump,.ex-other,.ex-reading>.hint{grid-column:1;grid-row:auto}
 .ex-jump{justify-content:flex-start}
 .ex-change{margin-left:0}
}
@container(max-width:255px){
 .ex-change{flex-basis:100%;text-align:left;padding-left:68px}
}
`
