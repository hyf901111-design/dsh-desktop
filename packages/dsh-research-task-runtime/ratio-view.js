// The line from the origin is the selected subject's ratio. Moving
// the reference never changes a source observation or the axis maxima.
export function drawRatio(slot,ui,space,view,change){
 const {el,btn,pick,named,vec,fmt,choose,person,sourceLink}=ui
 const {a,b,unit,items,ranked,count,scales,other}=view
 const card=el(slot,'div','quotient')
 const form=el(card,'div','quotient-form')
 const set=(left,right,scale)=>change(space.signature(left,right,scale))
 const label=d=>d.name
 const left=space.peers(b)
 const field=(data,current,key,action)=>{
  const select=pick(form,data.map(label),data.indexOf(current),key==='a'?'分子指标':'分母指标',i=>action(data[i]),'ratio-'+key)
  select.title=current.name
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
   vec(dot,'circle',{r:active?8:6,fill:active?'var(--primary)':'var(--paper)',stroke:'var(--primary)','stroke-width':1.5})
   if(valid.length<=9)vec(dot,'text',{'font-size':9,'text-anchor':'middle',y:3,
    'font-weight':650,fill:active?'var(--paper)':'var(--ink)'}).textContent=i+1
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
 if(crowded){
  list.classList.add('ratio-spread')
  const notes=top===end?'有效比值相同':
    '比值范围 '+value(end)+' 至 '+value(top)+(selected.value!==null?'，竖线标出所选项':'')
  el(list,'div','hint ratio-limits',notes)
  if(selected.value!==null)list.style.setProperty('--sample',position(selected.value))
 }
 for(const [i,r] of ranked.entries()){
  const press=btn(list,'ratio-entry','',()=>choose(r.i),'ratio-row-'+r.i)
  press.setAttribute('aria-pressed',String(r.i===selected.i))
  el(press,'small','',r.value===null?'—':String(i+1))
  const name=el(press,'span')
  r.name.split('/').forEach((part,t)=>{
   if(t){name.append('/');el(name,'wbr')}
   name.append(part)
  })
  if(crowded){
   const rail=el(press,'div','ratio-track')
   if(r.value!==null){
    if(selected.value!==null)el(rail,'span','ratio-axis')
    el(rail,'span','ratio-mark').style.left=position(r.value)
   }
  }
  el(press,'b','',value(r.value))
  press.title=r.name+' · '+exact(r.y)+' ÷ '+exact(r.x)
 }
 if(count)el(card,'div','hint ratio-note','按同次取数的计数相除，不能据此推断用户转化率。')
}

export const ratioStyle=`
.quotient{min-width:0;container-type:inline-size;font-size:13px}
.quotient select{min-width:0;max-width:none;width:100%;color:var(--sherlock-control-text,var(--ink))}
.quotient-form{display:grid;grid-template-columns:minmax(0,1fr) 12px minmax(0,1fr) 28px minmax(80px,18%);align-items:center;gap:5px}
.quotient-form .hint{font-size:16px;text-align:center}
.ratio-swap{font-size:18px;font-weight:500;padding:0;color:var(--primary);height:30px}
.ratio-title{display:flex;gap:4px 10px;align-items:baseline;flex-wrap:wrap;margin:10px 0 2px}
.ratio-title strong:first-child{font-size:15px;overflow-wrap:anywhere}
.ratio-reading{font-size:20px;font-weight:660;color:var(--primary);line-height:1.15}
.ratio-facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 16px;font-size:12px}
.ratio-body{display:flex;gap:12px 20px;align-items:flex-start;margin:8px 0 0}
.ratio-figure{flex:1.05;min-width:0;padding:0}
.ratio-figure svg{width:100%;display:block;max-height:205px}
.ratio-dot{cursor:pointer}
.ratio-dot:hover circle:first-of-type{stroke-width:3px}
.ratio-list{flex:1;min-width:0;width:100%;max-height:245px;overflow-y:auto;overscroll-behavior:auto}
.ratio-entry{width:100%;padding:7px 5px;display:grid;grid-template-columns:20px 1fr auto;gap:6px;align-items:center;text-align:start;border-radius:6px}
.ratio-entry span{line-height:1.36}
.ratio-entry b{text-align:right;white-space:nowrap}
.ratio-entry small{color:var(--muted);text-align:center;font-size:11px}
.ratio-entry[aria-pressed=true] small,.ratio-entry[aria-pressed=true] b{color:var(--primary)}
.ratio-note{margin-top:7px}
@container (max-width:496px){
 .ratio-body{display:flex;flex-direction:column;gap:8px}
 .ratio-list,.ratio-figure{width:100%;flex:none;max-height:none}
 .ratio-figure svg{max-height:172px}
 .ratio-figure .hint{font-size:11px;text-align:center}
 .ratio-entry{padding:6px 3px}
 .ratio-title strong:first-child{font-size:14px}
}
.ratio-limits{margin:0 0 5px}
.ratio-spread .ratio-entry{grid-template-columns:20px minmax(0,1fr) minmax(0,1.8fr) minmax(76px,auto);gap:10px}
.ratio-spread .ratio-entry b{min-width:72px;white-space:normal}
.ratio-track{position:relative;background-color:color-mix(in srgb,var(--ink) 20%,transparent);height:2px;border-radius:2px;margin:0 6px}
.ratio-axis,.ratio-mark{position:absolute;top:50%;transform:translate(-50%,-50%)}
.ratio-axis{height:20px;width:1px;background:var(--muted);left:var(--sample)}
.ratio-mark{width:10px;height:10px;border-radius:50%;border:2px solid var(--primary);background:var(--paper)}
.ratio-entry[aria-pressed=true] .ratio-mark{background:var(--primary)}
@container (max-width:384px){
 .ratio-spread .ratio-entry{grid-template-columns:17px 1fr auto;gap:3px 6px}
 .ratio-track{grid-column:2 / -1;grid-row:2;margin-block:7px}
 .ratio-spread .ratio-entry b{grid-column:3;grid-row:1;min-width:0}
 .quotient-form{grid-template-columns:minmax(0,1fr) 10px minmax(0,1fr) 24px minmax(73px,24%);gap:3px}
 .quotient select{font-size:12px}
}
@container (max-width:292px){
 .quotient-form{grid-template-columns:minmax(68px,1fr) 12px minmax(68px,1fr) 28px;gap:5px}
 .quotient-form select:last-child{grid-column:1 / 3;width:auto}
}
@container (max-width:255px){
 .quotient-form{grid-template-columns:1fr}
 .quotient-form select:last-child{grid-column:auto}
}
`
