// The line from the origin is the selected subject's ratio. Moving
// the reference never changes a source observation or the axis maxima.
export function drawRatio(slot,ui,space,view,change){
 const {el,btn,pick,named,vec,fmt,choose,person,sourceLink}=ui
 const {a,b,unit,items,ranked,count,scales,other}=view
 const card=el(slot,'div','quotient')
 const form=el(ui.primaryTools||card,'div','quotient-form')
 if(ui.primaryTools)ui.primaryTools.hidden=false
 const set=(left,right,scale)=>change(space.signature(left,right,scale))
 const compact=d=>count?d.name.replace(/（含 PR）$/u,''):d.name
 form.setAttribute('role','group')
 form.setAttribute('aria-label','计算方式')
 const left=space.peers(b)
 const field=(data,current,key,action)=>{
  const title=key==='a'?'分子指标':'分母指标'
  const select=pick(form,data.map(d=>d.name),data.indexOf(current),title,i=>action(data[i]),'ratio-'+key)
  select.title=title+' · '+current.name
 }
 field(left,a,'a',d=>set(d,b,unit))
 el(form,'span','hint','÷')
 field(other,b,'b',d=>set(a,d,unit))
 named(btn(form,'ratio-swap','⇄',()=>set(b,a,unit),'ratio-swap'),'交换分子与分母')
 const scale=u=>u==='change'?'相对变化':u==='%'?'百分比':u==='1'?'倍数':'每 '+Number(u).toLocaleString('zh-CN')
 pick(form,scales.map(scale),scales.indexOf(unit),'显示口径',i=>set(a,b,scales[i]),'ratio-scale')
 const exact=n=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:14}):'缺测'
 const value=v=>{
  if(v===null)return '—'
  const whole=unit==='1'?3:2
  const digits=Math.min(10,Math.max(whole,v>0?2-Math.floor(Math.log10(v)):0))
  const shown=v>0&&v<1e-8?v.toExponential(2):Number(v.toFixed(digits)).toLocaleString('zh-CN',{maximumFractionDigits:digits})
  return shown+(unit==='%'?'%':unit==='1'?' 倍':'')
 }
 const selected=items[person]??ranked[0]
 const intro=el(card,'div','ratio-title')
 el(intro,'strong','',selected.name)
 const out=el(intro,'strong','ratio-reading',value(selected.value))
 out.dataset.key='ratio-current'
 if(!ui.hasInspect)sourceLink(intro,selected.i,'quotient')
 const result=el(card,'div','ratio-facts')
 const relation=unit==='1'||unit==='%'?a.name+' ÷ '+b.name:'每 '+exact(Number(unit))+' '+b.name+' 对应的 '+a.name
 el(result,'span','',relation)
 const raw=exact(selected.y)+' ÷ '+exact(selected.x)+(unit==='1'?'':' × '+(unit==='%'?'100%':exact(Number(unit))))
 const reason=selected.x===0?'分母为零，不能计算':'缺测，不计入排序'
 el(result,'span','hint',selected.value===null?raw+' · '+reason:raw).dataset.key='ratio-math'
 const grid=el(card,'div','ratio-body')
 const valid=ranked.filter(r=>r.value!==null)
 // Close points would obscure each other. Show every row on one
 // labelled ratio scale in that case, preserving coincident values.
 const xmax=Math.max(0,...valid.map(p=>p.x)),ymax=Math.max(0,...valid.map(p=>p.y))
 const crowded=valid.length>1&&(valid.length>9||!ymax||valid.some((p,i)=>valid.slice(0,i).some(q=>
  Math.hypot((p.x-q.x)/xmax*241,(p.y-q.y)/ymax*121)<22)))
 if(valid.length>1&&!crowded){
  const canvas=el(grid,'div','ratio-figure')
  const right=258,top=26,base=147,start=17
  const x=n=>start+n/xmax*(right-start)
  const y=n=>base-(ymax?n/ymax:0)*(base-top)
  const svg=vec(canvas,'svg',{viewBox:'0 0 276 176',role:'img',
   'aria-label':'横轴 '+b.name+'、纵轴 '+a.name+'。列表可选中同一记录。'})
  const line=(x1,y1,x2,y2,accent=false)=>vec(svg,'line',{x1,y1,x2,y2,stroke:accent?'var(--primary)':'var(--rule)',
   'stroke-width':accent?1.6:1,'stroke-dasharray':accent?'5 3':'','vector-effect':'non-scaling-stroke'})
  const text=(x,y,s,end=false)=>{vec(svg,'text',{x,y,fill:'var(--muted)','font-size':11,'text-anchor':end?'end':'start'}).textContent=s}
  for(const t of [0,.5,1]){
   line(start,y(ymax*t),right,y(ymax*t))
   line(x(xmax*t),base,x(xmax*t),top)
  }
  text(4,13,a.name+' · '+fmt(ymax))
  text(4,164,'0')
  text(271,165,b.name+' · '+fmt(xmax),true)
  if(selected.value!==null){
   const end=selected.y?Math.min(xmax,ymax/selected.y*selected.x):xmax
   line(start,base,x(end),y(Math.min(ymax,end/selected.x*selected.y)),true)
  }
  const drawDot=(item,i)=>{
   const active=item.i===selected.i
   const dot=vec(svg,'g',{class:'ratio-dot',transform:'translate('+x(item.x)+' '+y(item.y)+')'})
   vec(dot,'title',{}).textContent=item.name+' · '+value(item.value)
   vec(dot,'circle',{r:active?8:6,fill:active?'var(--emphasis)':'var(--paper)',stroke:'var(--emphasis)','stroke-width':1.5})
   if(valid.length<=9)vec(dot,'text',{'font-size':9,'text-anchor':'middle',y:3,
    'font-weight':650,fill:active?'var(--paper)':'var(--emphasis)'}).textContent=i+1
   vec(dot,'circle',{r:11,fill:'transparent'})
   dot.addEventListener('click',()=>choose(item.i))
  }
  valid.forEach((item,i)=>{if(item.i!==selected.i)drawDot(item,i)})
  if(selected.value!==null)drawDot(selected,valid.indexOf(selected))
  if(selected.value!==null)el(canvas,'div','hint',selected.y?'虚线表示与所选项相同的比值，线上方更高':'所选项的比值为 0，参照线与横轴重合')
 }
 const list=el(grid,'div','ratio-list')
 const top=valid[0]?.value,end=valid.at(-1)?.value
 const position=n=>(top===end?50:100*(n-end)/(top-end))+'%'
 const readout=unit==='%'?'百分比':unit==='1'?'倍数':'比值'
 const delta=r=>{
  if(r.value===null||selected.value===null)return '—'
  if(r===selected)return '参照'
  const diff=r.value-selected.value
  if(!diff)return '相同'
  const number=value(Math.abs(diff))
  return (diff>0?'+':'−')+(unit==='%'?number.replace(/%$/u,''):number)
 }
 const differences=unit==='%'?'差（百分点）':'与所选差'
 // Keep both raw counts and the ruler in view when there is room.
 // A short card still has the full computation above the ranked list.
 if(crowded){
  list.classList.add('ratio-spread')
  if(selected.value!==null)list.style.setProperty('--sample',position(selected.value))
  const legend=el(list,'div','hint ratio-legend')
  legend.setAttribute('aria-hidden','true')
  el(legend,'span','','#')
  el(legend,'span','',count?'项目':'名称')
  for(const d of [a,b])el(legend,'span','ratio-raw',compact(d))
  const limits=el(legend,'span','ratio-limits')
  el(limits,'span','',top===end?'比值相同':value(end))
  if(top!==end)el(limits,'span','',value(top))
  el(legend,'span','ratio-unit',readout+' ↓')
  const impact=el(legend,'span','ratio-delta',differences)
  impact.title='按未舍入比值减去所选项的比值'
 }
 const entries=[]
 for(const [i,r] of ranked.entries()){
  const press=btn(list,'ratio-entry','',()=>choose(r.i),'ratio-row-'+r.i)
  entries.push(press)
  press.setAttribute('aria-pressed',String(r.i===selected.i))
  el(press,'small','',r.value===null?'—':String(i+1))
  const name=el(press,'span','ratio-name')
  r.name.split('/').forEach((part,t)=>{
   if(t){name.append('/');el(name,'wbr')}
   name.append(part)
  })
  if(crowded){
   for(const n of [r.y,r.x])el(press,'span','ratio-raw',exact(n))
   const rail=el(press,'span','ratio-track')
   rail.setAttribute('aria-hidden','true')
   if(r.value!==null){
    if(selected.value!==null){
     const offset=el(rail,'span','ratio-distance')
     offset.style.left=position(Math.min(selected.value,r.value))
     offset.style.right='calc(100% - '+position(Math.max(selected.value,r.value))+')'
     el(rail,'span','ratio-axis')
    }
    el(rail,'span','ratio-mark').style.left=position(r.value)
   }
  }
  el(press,'b','',value(r.value))
  if(crowded)el(press,'span','ratio-delta',delta(r))
  const summary=[r.name,a.name+' '+exact(r.y),b.name+' '+exact(r.x)]
  if(r.value===null)summary.push(r.x===0?'分母为零，不能计算':'缺测，不计入排序')
  else summary.push(relation+' '+value(r.value),'排名 '+(i+1),r===selected?'当前参照':differences+' '+delta(r))
  named(press,summary.join(' · '))
  press.onkeydown=e=>{
   const steps={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:ranked.length-1}
   if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!Object.hasOwn(steps,e.key))return
   e.preventDefault()
   e.stopPropagation()
   const target=ranked[Math.max(0,Math.min(steps[e.key],ranked.length-1))]
   if(target===r)return
   choose(target.i)
   const row=ui.node.shadowRoot?.querySelector('[data-key="ratio-row-'+target.i+'"]')
   row?.focus({preventScroll:true})
   row?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
 }
 ui.onResize(list,()=>{
  const active=entries[ranked.indexOf(selected)]
  if(!active||list.scrollHeight<=list.clientHeight+1)return
  const item=active.getBoundingClientRect(),box=list.getBoundingClientRect()
  const sticky=list.querySelector('.ratio-legend')?.offsetHeight||0
  if(item.top<box.top+sticky)list.scrollTop+=item.top-box.top-sticky
  else if(item.bottom>box.bottom)list.scrollTop+=item.bottom-box.bottom
 })
 if(count){
  const note=el(card,'div','hint ratio-note','同次获取的计数之比，不代表用户转化率。')
  if(crowded)el(note,'span','ratio-delta','差值按未舍入比值计算。')
 }
}

export const ratioStyle=`
.quotient{min-width:0;container-type:inline-size;font-size:13px;--emphasis:var(--action)}
.quotient select{min-width:0;max-width:none;width:100%;color:var(--sherlock-control-text,var(--sherlock-text))}
.quotient-form{display:grid;grid-template-columns:minmax(0,1fr) 12px minmax(0,1fr) 28px minmax(80px,18%);align-items:center;gap:5px}
.quotient-form .hint{font-size:16px;text-align:center}
.ratio-swap{font-size:18px;font-weight:500;padding:0;color:var(--action);height:28px;text-align:center}
.controls .quotient-form{
 grid-template-columns:minmax(60px,auto) 12px minmax(60px,auto) 28px minmax(80px,auto);
 gap:4px;max-width:100%;align-items:center
}
.controls .quotient-form select{
 border:0;background-color:transparent;border-radius:4px;min-height:28px;
 field-sizing:content;max-width:142px;width:100%;padding-inline:4px;line-height:20px;font-size:12px
}
.controls .quotient-form select:hover{background:var(--wash)}
.controls .quotient-form select:last-child{max-width:114px}
.controls .quotient-form .hint{font-size:14px}
@container reading (max-width:380px){
 .controls .quotient-form{gap:2px}
 .controls .quotient-form select{padding-inline:2px}
}
@container reading (max-width:270px){
 .controls .quotient-form{grid-template-columns:minmax(58px,1fr) 12px minmax(58px,1fr) 28px}
 .controls .quotient-form select:last-child{grid-column:1 / -1;justify-self:end;width:auto}
}
.ratio-title{display:flex;gap:4px 10px;align-items:baseline;flex-wrap:wrap;margin:9px 0 2px}
.ratio-title strong:first-child{font-size:15px;overflow-wrap:anywhere}
.ratio-reading{font-size:20px;font-weight:660;color:var(--emphasis);line-height:1.15}
.ratio-facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 16px;font-size:12px}
.ratio-body{display:flex;gap:12px 20px;align-items:flex-start;margin:8px 0 0}
.ratio-figure{flex:1.05;min-width:0;padding:0}
.ratio-figure svg{width:100%;display:block;max-height:205px}
.ratio-dot{cursor:pointer}
.ratio-dot:hover circle:first-of-type{stroke-width:3px}
.ratio-list{flex:1;min-width:0;width:100%;max-height:clamp(156px,calc(100vh - 170px),454px);overflow-y:auto;overscroll-behavior:auto;scrollbar-width:thin}
.ratio-entry{width:100%;padding:8px 5px;display:grid;grid-template-columns:20px 1fr auto;gap:6px;align-items:center;text-align:start;border-radius:5px}
.ratio-entry span{line-height:1.36}
.ratio-entry b,.ratio-unit,.ratio-raw,.ratio-delta{text-align:right}
.ratio-entry small,.ratio-legend>span:first-child{color:var(--muted);text-align:center;font-size:11px}
.ratio-entry[aria-pressed=true] small,.ratio-entry[aria-pressed=true] b,.ratio-entry[aria-pressed=true] .ratio-delta{color:var(--emphasis)}
.ratio-entry[aria-pressed=true] .ratio-name{font-weight:620}
.ratio-note{margin-top:6px}
.ratio-spread .ratio-entry,.ratio-legend{display:grid;grid-template-columns:18px minmax(112px,1.38fr) repeat(2,minmax(68px,.56fr)) minmax(100px,1.5fr) minmax(58px,.56fr) minmax(74px,.56fr);gap:11px;align-items:center;padding:9px 5px}
.ratio-entry+.ratio-entry{box-shadow:0 -1px var(--rule);border-radius:0}
.ratio-legend{position:sticky;top:0;background:var(--paper);padding-block:2px 5px;z-index:1;border-bottom:1px solid var(--rule)}
.ratio-limits{display:flex;justify-content:space-between;gap:4px;padding-inline:4px}
.ratio-raw,.ratio-delta{font-size:12px}
.ratio-raw{font-weight:430}
.ratio-track{position:relative;background-color:var(--rule);height:2px;border-radius:2px;margin:0 6px}
.ratio-axis,.ratio-mark{position:absolute;top:50%;transform:translate(-50%,-50%)}
.ratio-axis{height:16px;width:1px;background:var(--muted);left:var(--sample)}
.ratio-distance{position:absolute;height:2px;top:0;background:color-mix(in srgb,var(--primary) 64%,var(--rule))}
.ratio-mark{width:10px;height:10px;border-radius:50%;border:2px solid var(--emphasis);background:var(--paper)}
.ratio-entry[aria-pressed=true] .ratio-mark{background:var(--emphasis)}
@container (max-width:615px){
 .ratio-raw{display:none}
 .ratio-spread .ratio-entry,.ratio-legend{grid-template-columns:17px 1.2fr 1fr minmax(56px,.52fr) minmax(64px,.52fr);gap:6px;padding-inline:3px}
}
@container (max-width:496px){
 .ratio-body{display:flex;flex-direction:column-reverse;gap:8px}
 .ratio-list,.ratio-figure{width:100%;flex:none}
 .ratio-figure svg{max-height:172px}
 .ratio-figure .hint{font-size:11px;text-align:center}
 .ratio-entry{padding:6px 3px}
 .ratio-title strong:first-child{font-size:14px}
 .ratio-delta{display:none}
 .ratio-spread .ratio-entry,.ratio-legend{grid-template-columns:16px 1.35fr 1fr minmax(48px,.52fr);gap:5px}
}
@container (max-width:384px){
 .ratio-spread .ratio-entry,.ratio-legend{grid-template-columns:16px minmax(0,1.6fr) minmax(50px,.9fr) minmax(40px,.62fr);gap:4px;padding:7px 2px}
 .ratio-legend{padding-block:2px 5px}
 .ratio-limits{font-size:11px;padding-inline:0}
 .ratio-entry{font-size:12px}
 .ratio-title{margin-top:6px;gap:2px 7px}
 .ratio-body{margin-top:6px}
 .ratio-facts{gap:2px 9px}
 .quotient-form{grid-template-columns:minmax(0,1fr) 10px minmax(0,1fr) 26px minmax(80px,24%);gap:3px}
 .quotient select{font-size:12px;padding-inline:3px}
}
@container (max-width:270px){
 .ratio-spread .ratio-entry,.ratio-legend{grid-template-columns:15px minmax(0,1fr) 52px}
 .ratio-limits,.ratio-track{display:none}
 .quotient-form{grid-template-columns:minmax(61px,1fr) 10px minmax(61px,1fr) 26px;gap:4px}
 .quotient-form select:last-child{grid-column:1 / 3;width:auto}
}
@container (max-width:210px){
 .quotient-form{grid-template-columns:1fr}
 .quotient-form select:last-child{grid-column:auto}
}
`
