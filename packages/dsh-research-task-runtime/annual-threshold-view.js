// Use exact observations and inclusive/exclusive boundaries, independent
// of the rounded labels, and preserve the order of the input economies.
export function firstObservation(values,token){
 const [,op,raw]=token.split(' ')
 const bound=Number(raw)
 return values.findIndex(v=>Number.isFinite(v)&&(op==='lt'?v<bound:op==='lte'?v<=bound:op==='gt'?v>bound:v>=bound))
}

export function drawFirstObservation(slot,ui,first,token,original,change){
 const {d,s,person,current,el,vec,named,btn,pick,choose,navigate}=ui
 const {ticks,unit}=d
 const [,op,raw]=token.split(' '),bound=Number(raw)
 const lower=op==='lt'||op==='lte'
 const ops=['lt','lte','gt','gte'],words=['低于','不高于','高于','不低于']
 const label=words[ops.indexOf(op)]
 const n=ticks.length,finite=Number.isFinite
 const formatValue=v=>finite(v)?String(Number(v.toPrecision(12))):'缺测'
 const amount=v=>finite(v)?formatValue(v)+unit:'缺测'
 const diff=v=>finite(v)?Math.abs(v-bound):null
 const differenceUnit=unit==='%'?'个百分点':unit==='‰'?'个千分点':unit
 const hits=s.people.map(r=>first(r.values,token))
 const frame=el(slot,'div','first-reading')
 const head=el(frame,'div','first-options')
 const group=el(head,'div','first-limit')
 group.setAttribute('role','group')
 group.setAttribute('aria-label','首次符合的条件')
 el(group,'strong','','首次')
 const set=next=>change(next,first(s.people[person].values,next))
 pick(group,words,ops.indexOf(op),'比较方式',k=>set('threshold: '+ops[k]+' '+raw),'first-op')
 const input=named(el(group,'input'),'比较值，单位'+unit+'，回车应用')
 input.value=raw
 input.dataset.key='first-bound'
 input.inputMode='decimal'
 input.maxLength=16
 el(group,'span','',unit)
 const apply=btn(group,'link','应用',()=>{
  const text=input.value.normalize('NFKC').trim().replace('−','-')
  if(!/^[+-]?(?:\d{1,8}(?:\.\d{1,6})?|\.\d{1,6})$/u.test(text)){
   input.setAttribute('aria-invalid','true')
   error.textContent='请填写数字，最多保留 6 位小数。'
   input.focus()
   return
  }
  set('threshold: '+op+' '+Number(text))
 },'first-apply')
 apply.hidden=true
 const reset=btn(group,'link','恢复条件',()=>set(original),'first-reset')
 reset.hidden=token===original
 if(ui.data.asOf)el(head,'span','hint first-published',ui.data.asOf)
 const error=el(head,'span','hint')
 error.setAttribute('role','alert')
 input.addEventListener('input',()=>{
  error.textContent=''
  input.removeAttribute('aria-invalid')
  apply.hidden=input.value===raw
 })
 input.addEventListener('keydown',e=>{
  if(e.key==='Escape'){input.value=raw;input.dispatchEvent(new Event('input'))}
  if(e.key==='Enter'){e.preventDefault();apply.click()}
 })
 const list=el(frame,'div','first-list')
 const columns=el(list,'div','first-row first-head')
 el(columns,'span','','对象')
 const years=el(columns,'span','first-years')
 el(years,'span','',ticks[0])
 el(years,'span','',ticks.at(-1))
 el(columns,'span','','首次')
 el(columns,'span','','当年值')
 const distance=el(columns,'span','','差值')
 distance.title=(lower?'门槛减当年值':'当年值减门槛')+'（'+differenceUnit+'）'
 const values=s.people.flatMap(r=>r.values).filter(finite)
 const min=Math.min(bound,...values),max=Math.max(bound,...values)
 const x=j=>2+96*j/(n-1)
 const y=v=>max===min?50:11+78*(max-v)/(max-min)
 const year=j=>ticks[j]+' 年'
 let missing=false
 for(const [i,r] of s.people.entries()){
  const j=hits[i],found=j>=0
  const gap=r.values.slice(0,found?j:n).some(v=>!finite(v))
  if(gap)missing=true
  const row=btn(list,'first-row','',()=>choose(i,found?j:current),'first-row-'+i)
  row.setAttribute('aria-pressed',String(person===i))
  const earliest=found?ticks[j]+(gap?'*':''):gap?'待核':'未达到'
  const value=found?r.values[j]:null
  const note=found?'，'+(gap?'已知最早':'首次')+label+amount(bound)+'在 '+year(j)+'，'+amount(value):'，'+earliest
  named(row,r.name+note+'。左右键浏览年份，上下键选择对象')
  el(row,'b','',r.name)
  const timeline=el(row,'span','first-plot')
  const graph=vec(timeline,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'})
  const cut=y(bound)
  const stroke={'vector-effect':'non-scaling-stroke',fill:'none'}
  vec(graph,'line',{x1:0,x2:100,y1:cut,y2:cut,stroke:'var(--muted)','stroke-dasharray':'3 3',...stroke})
  let path=''
  for(const [k,v] of r.values.entries())if(finite(v)){
   const adjacent=finite(r.values[k-1])&&Number(ticks[k])===Number(ticks[k-1])+1
   path+=(adjacent?'L':'M')+x(k)+' '+y(v)
   if(!adjacent&&!finite(r.values[k+1])){
    const isolated=el(timeline,'i','first-alone')
    isolated.style.left=x(k)+'%'
    isolated.style.top=y(v)+'%'
   }
  }
  vec(graph,'path',{d:path,stroke:'var(--ink)','stroke-width':1.5,...stroke})
  if(found){
   const dot=el(timeline,'i','first-dot')
   dot.style.left=x(j)+'%'
   dot.style.top=y(value)+'%'
  }
  const cursor=el(timeline,'i','first-cursor')
  cursor.style.left=x(current)+'%'
  el(row,'strong','first-year',earliest)
  el(row,'span','',found?amount(value):'—')
  el(row,'span','',found?formatValue(diff(value)):'—')
  row.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   if(['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault()
    const next=Math.max(0,Math.min(hits.length-1,i+(e.key==='ArrowUp'?-1:1)))
    const root=slot.getRootNode()
    choose(next,hits[next]<0?current:hits[next])
    root.querySelector('[data-key="first-row-'+next+'"]')?.focus({preventScroll:true})
   }else navigate(e)
  })
 }
 const selected=s.people[person],j=hits[person],v=selected.values[current]
 const detail=el(frame,'div','first-detail')
 detail.setAttribute('role','status')
 el(detail,'strong','',selected.name+' · '+year(current))
 const prior=current>0&&Number(ticks[current-1])+1===Number(ticks[current])
 if(prior)el(detail,'span','',ticks[current-1]+' 年 '+amount(selected.values[current-1])+' → '+amount(v))
 else el(detail,'span','','区间起点 '+amount(v))
 if(finite(v))el(detail,'span','',v===bound?'等于门槛':'比 '+amount(bound)+(v<bound?' 低 ':' 高 ')+formatValue(diff(v))+' '+differenceUnit)
 if(j>=0&&j!==current)btn(detail,'link','回到 '+ticks[j],()=>choose(person,j),'first-return')
 el(frame,'div','hint',ticks[0]+'–'+ticks.at(-1)+' · 虚线为 '+amount(bound)+'，圆点标出区间内首个符合年份。差值用'+(unit==='‰'?'千分点':unit==='%'?'百分点':unit)+'表示。'+
  (missing?' * 表示此前有缺测，只显示最早已知年份。':''))
}

export const thresholdStyle=`
.threshold-slot{container:annual-level / inline-size;flex:2 1 min(380px,100%);font-variant-numeric:tabular-nums}
.first-reading{display:grid;gap:7px;line-height:1.45}
.first-options,.first-limit,.first-detail,.first-years{display:flex;align-items:center;gap:4px 8px}
.first-options,.first-years{justify-content:space-between}
.first-options,.first-detail,.first-limit{flex-wrap:wrap}
.first-options{border-bottom:1px solid var(--rule);padding:1px 0 7px;font-size:13px}
.first-options [role=alert]:empty{display:none}
.first-options input{background:var(--sherlock-control-bg);border:1px solid var(--sherlock-control-border);border-radius:5px;color:inherit;text-align:right;font:inherit;width:62px;min-height:28px;padding:2px 6px}
.first-options input:focus-visible{outline:2px solid var(--action)}
.first-options .link{min-height:28px;color:var(--action)}
.first-list{display:grid;grid-template-columns:minmax(50px,.75fr) minmax(0,3fr) minmax(53px,.75fr) minmax(62px,1fr) minmax(64px,1fr)}
.first-row{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;gap:0 10px;text-align:right;border-bottom:1px solid var(--rule);padding:4px 7px;border-radius:0;min-height:54px;font-size:13px;overflow-wrap:anywhere}
.first-head{font-size:12px;color:var(--muted);min-height:23px;border-bottom:0;padding-block:0}
.first-row>:first-child{text-align:left;font-weight:560}
.first-row .first-year{font-size:15px;color:var(--action)}
.first-row[aria-pressed=true]{box-shadow:inset 2px 0 var(--action)}
.first-plot{height:42px;width:100%;display:block;position:relative}
.first-plot svg{position:absolute;width:100%;height:100%;inset:0}
.first-cursor{width:1px;background:var(--muted);opacity:.6;position:absolute;top:0;bottom:0}
.first-dot,.first-alone{position:absolute;transform:translate(-50%,-50%);width:8px;height:8px;border-radius:50%;background:var(--action);box-shadow:0 0 0 1.5px var(--paper);z-index:1}
.first-alone{width:4px;height:4px;background:var(--ink)}
.first-detail{font-size:13px;gap:2px 13px}
.first-detail .link{color:var(--action);margin-left:auto}
@container annual-level (max-width:440px){
 .first-list{grid-template-columns:minmax(0,1fr) minmax(44px,1.35fr) minmax(41px,.75fr) minmax(48px,.9fr) minmax(44px,.84fr)}
 .first-options .first-published{display:none}
 .first-row{font-size:12px;gap:0 6px;min-height:46px;padding:3px 5px}
 .first-years,.first-head{font-size:11px}
 .first-plot{height:36px}
 .first-row .first-year{font-size:13px}
 .first-detail{font-size:12px;gap:2px 8px}
 .first-options,.first-limit{gap:3px 5px}
 .first-options{font-size:12px;padding-bottom:5px}
}
@media (max-height:359px){
 .first-reading{gap:4px}
 .first-row{min-height:38px;padding-block:2px}
 .first-head{min-height:18px;padding-block:0}
 .first-plot{height:33px}
 .first-detail{font-size:12px}
 .first-options{padding-bottom:4px}
}
@container annual-level (max-width:305px){
 .first-row{padding-inline:3px;gap:0 4px}
 .first-head>span:nth-child(2){font-size:0;display:block;text-align:center}
 .first-years>span{display:none}
 .first-head>span:nth-child(2)::after{font-size:11px;content:'走势'}
}
`
