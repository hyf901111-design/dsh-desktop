// A band is a view of the original event indices. Empty bands stay
// visible, equal magnitudes share one mark and missing depths never
// fall into the shallowest band. Boundaries belong to the deeper band.
export function drawDepthLayers(slot,ui,recipe,settings){
 const {el,btn,named,choose,person,measures,d,data,pigment,sourceLink}=ui
 const {initial,set,drawMap}=settings
 const limits=recipe.slice(7).split(' ').map(Number)
 const mag=measures.find(m=>m.name==='震级')
 const depth=measures.find(m=>m.name==='深度'&&m.unit==='km')
 const number=n=>Number.isFinite(n)?String(n):'缺测'
 const label=i=>i===0?'< '+limits[0]:i===limits.length?'≥ '+limits.at(-1):limits[i-1]+' – <'+limits[i]
 const groups=Array.from({length:limits.length+1},(_,i)=>({label:label(i),color:pigment(i),items:[]}))
 const events=d.series.map(({name},i)=>{
  const z=depth.series[i].values[0],m=mag.series[i].values[0]
  let g=limits.findIndex(v=>v>z)
  if(g<0)g=limits.length
  if(!Number.isFinite(z)){
   g=limits.length+1
   groups[g]??={label:'深度缺测',color:'var(--muted)',items:[]}
  }
  const item={i,g,name,z,m,stamp:data.rows[i][d.record.eventTime]}
  groups[g].items.push(item)
  return item
 })
 const values=events.map(e=>e.m).filter(Number.isFinite)
 const lo=Math.min(...values),hi=Math.max(...values)
 const x=m=>!Number.isFinite(m)||hi===lo?.5:(m-lo)/(hi-lo)
 const selected=events[person]
 const card=el(slot,'div','depth-view')
 const header=el(card,'div','dep-header')
 el(header,'strong','',events.length+' 起事件')
 el(header,'span','hint','按深度分 '+(limits.length+1)+' 组')
 const show=named(btn(header,'link dep-switch',settings.open?'看分组':'看震中',()=>{
  settings.swap()
  ui.node.shadowRoot.querySelector('[data-key="depth-map"]')?.focus({preventScroll:true})
 },'depth-map'),settings.open?'返回按深度分组的震级分布':'查看选中的震中位置')
 card.toggleAttribute('data-open',settings.open)
 show.setAttribute('aria-pressed',String(settings.open))
 const opener=btn(header,'link','调整分界',()=>toggle(edit.hidden),'depth-edit')
 opener.setAttribute('aria-expanded','false')
 if(recipe!==initial)btn(header,'link','恢复',()=>set(initial),'depth-reset')
 const edit=el(card,'div','dep-edit')
 edit.hidden=true
 const toggle=show=>{
  edit.hidden=!show
  opener.setAttribute('aria-expanded',String(show))
  if(show)fields(limits)
  else opener.focus()
 }
 const fields=values=>{
  edit.replaceChildren()
  el(edit,'span','hint','深度分界（km），等于分界值的事件归入较深组')
  const items=el(edit,'div','dep-thresholds')
  const draft=()=>Array.from(items.querySelectorAll('input'),v=>v.value)
  values.forEach((v,i)=>{
   const line=el(items,'span')
   const input=named(el(line,'input'),'分界 '+(i+1)+'，千米')
   input.type='number'
   input.min='0'
   input.max='1000'
   input.step='0.001'
   input.value=String(v)
   input.dataset.key='depth-value-'+i
   if(values.length>1)named(btn(line,'square','×',()=>fields(draft().filter((_,j)=>j!==i)),'depth-remove-'+i),'移除分界 '+(i+1))
  })
  if(values.length<4)btn(items,'link','＋ 分界',()=>fields([...draft(),'']),'depth-add')
  const submit=()=>{
   const inputs=[...items.querySelectorAll('input')]
   const invalid=inputs.find((e,i)=>!e.value||!e.validity.valid||i&&e.valueAsNumber<=inputs[i-1].valueAsNumber)
   if(invalid){
    error.textContent='用 0 至 1000 之间的数，从小到大排列，最多三位小数。'
    invalid.focus()
    return
   }
   set('depth: '+inputs.map(e=>e.valueAsNumber).join(' '))
   ui.node.shadowRoot.querySelector('[data-key="depth-edit"]')?.focus({preventScroll:true})
  }
  btn(items,'dep-apply','应用',submit,'depth-apply')
  btn(items,'link','取消',()=>toggle(false),'depth-cancel')
  const error=el(edit,'span','dep-error')
  error.setAttribute('role','alert')
  edit.onkeydown=e=>{
   if(e.key==='Escape'){e.preventDefault();toggle(false)}
   if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();submit()}
   e.stopPropagation()
  }
  const inputs=Array.from(items.querySelectorAll('input'))
  const focus=inputs.find(e=>!e.value)||inputs[0]
  focus.focus()
  focus.select()
 }
 const sections=el(card,'div','dep-sections')
 const chart=el(sections,'div','dep-chart')
 const caps=el(chart,'div','dep-band dep-caps')
 el(caps,'span','','深度 km')
 const scale=el(caps,'span','dep-axis')
 if(values.length&&lo!==hi)el(scale,'span','',lo)
 el(scale,'span','','震级'+(values.length&&lo===hi?' '+lo:''))
 if(values.length&&lo!==hi)el(scale,'span','',hi)
 el(caps,'span','','起数')
 const tracks=[]
 const origin=el(sections,'div','dep-map')
 drawMap(origin,events.map(e=>groups[e.g].color))
 const pins=Array.from(origin.querySelectorAll('.earth-signal'))
 const groupOf=t=>groups[t.g].items
 const id=item=>item.i
 for(const g of groups)g.items.sort((a,b)=>(b.m??-Infinity)-(a.m??-Infinity)||a.i-b.i)
 const hits=groupOf(selected)
 const focusBtn=key=>ui.node.shadowRoot.querySelector('[data-key="'+key+'"]')?.focus({preventScroll:true})
 const nodes=[]
 for(const [g,band] of groups.entries()){
  const row=el(chart,'div','dep-band dep-group')
  row.style.setProperty('--tone',band.color)
  row.dataset.layer=g
  row.toggleAttribute('data-chosen',selected.g===g)
  const first=band.items[0]
  const main=btn(row,'dep-caption',band.label,()=>choose(first.i),'depth-group-'+g)
  if(first)named(main,'深度 '+band.label+'，共 '+band.items.length+' 起，查看组内最大震级')
  else main.disabled=true
  const axis=el(row,'div','dep-plot')
  el(row,'b','dep-count',band.items.length)
  const columns=new Map()
  for(const e of band.items){
   if(!columns.has(e.m))columns.set(e.m,[])
   columns.get(e.m).push(e)
  }
  const entries=[]
  if(!first)el(axis,'span','dep-empty','无事件')
  for(const [m,list] of columns){
   const active=list.findIndex(e=>e.i===person)
   const item=list[(active+1)%list.length]
   const key='depth-point-'+list[0].i
   const mark=btn(axis,'dep-point',list.length>1?String(list.length):'',()=>choose(item.i),key)
   mark.style.left=x(m)*100+'%'
   mark.setAttribute('aria-pressed',String(active!==-1))
   mark.tabIndex=active!==-1?0:-1
   mark.dataset.events=list.map(id).join(' ')
   mark.toggleAttribute('data-stack',list.length>1)
   const caption='震级 '+number(m)+' · '+list.length+' 起'
   named(mark,band.label+' km，'+caption+'，点选 '+item.name)
   const show=()=>{
    note.textContent=caption+' · '+(list.length>1?'点选轮换，下一起 ':'')+item.name
    for(const e of list)pins[e.i]?.toggleAttribute('data-preview',true)
   }
   const clear=()=>{
    note.textContent=hint
    for(const e of list)pins[e.i]?.removeAttribute('data-preview')
   }
   mark.onpointerenter=show
   mark.onpointerleave=mark.onblur=clear
   mark.onfocus=()=>{if(mark.matches(':focus-visible'))show()}
   mark.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    const k=hits.indexOf(selected)
    const targets={ArrowLeft:k+1,ArrowRight:k-1,Home:0,End:hits.length-1}
    let dest
    if(Object.hasOwn(targets,e.key))dest=hits[targets[e.key]]
    else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
     const step=e.key==='ArrowDown'?1:-1
     for(let j=g+step;groups[j];j+=step)if(groups[j].items.length){dest=groups[j].items[0];break}
    }else return
    e.preventDefault()
    e.stopPropagation()
    if(dest){
     choose(dest.i)
     focusBtn(nodes[dest.i].dataset.key)
    }
   }
   for(const e of list)nodes[e.i]=mark
   entries.push({mark,left:x(m)})
  }
  tracks.push({axis,entries})
 }
 // Keep the magnitude coordinate exact, stagger close hits vertically.
 function arrange(){
  for(const {axis,entries} of tracks){
   const width=axis.clientWidth
   const ends=[]
   for(const {left,mark} of entries){
    const px=left*width
    let index=ends.findIndex(last=>last-px>=22)
    if(index<0)index=ends.length
    ends[index]=px
    mark.style.top=13+index*22+'px'
   }
   axis.style.height=26+22*Math.max(0,ends.length-1)+'px'
  }
 }
 arrange()
 ui.onResize(chart,arrange)
 const hint=tracks.some(t=>t.entries.some(e=>e.mark.hasAttribute('data-stack')))?'数字表示同震级起数，点击可轮换':'点击圆点定位到震中'
 const note=el(chart,'div','dep-note',hint)
 note.title=hint
 const reading=el(card,'div','dep-focus')
 reading.style.setProperty('--tone',groups[selected.g].color)
 const bar=el(reading,'div','dep-header')
 el(bar,'b','dep-name',selected.name)
 sourceLink(bar,person,'layer')
 const details=el(reading,'div','dep-values')
 const facts=el(details,'div','dep-facts')
 el(facts,'b','','震级 '+number(selected.m))
 el(facts,'span','','深度 '+number(selected.z)+(Number.isFinite(selected.z)?' km':''))
 el(facts,'span','hint',selected.stamp+' '+(data.columns[d.record.eventTime].includes('UTC')?'UTC':'北京时间'))
 const nav=el(details,'div','dep-nav')
 const index=hits.indexOf(selected)
 const step=n=>choose(hits[(index+n+hits.length)%hits.length].i)
 named(btn(nav,'square','‹',()=>step(-1),'depth-prev'),'同组上一起').disabled=hits.length===1
 el(nav,'span','','组内 '+(index+1)+' / '+hits.length)
 named(btn(nav,'square','›',()=>step(1),'depth-next'),'同组下一起').disabled=hits.length===1
}

export const depthStyle=`
.depth-view{font-size:13px}
.dep-header,.dep-values,.dep-facts,.dep-nav,.dep-thresholds,.dep-thresholds>span{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px}
.dep-header .link:first-of-type,.dep-header slot,.dep-nav{margin-inline-start:auto}
.dep-header .link{min-height:28px}
.dep-switch{display:none}
.dep-header .dep-switch+[data-key=depth-edit]{margin-left:auto}
.dep-edit{background:var(--soft);padding:6px 9px;margin-bottom:6px;border-radius:6px}
.dep-thresholds{margin-top:4px;gap:5px}
.dep-thresholds>span{gap:0}
.dep-thresholds input{font:inherit;background:var(--paper);color:inherit;height:28px;width:76px;border-radius:4px;border:1px solid var(--rule);padding-inline:4px}
.dep-apply{background:var(--wash);color:var(--sherlock-link,var(--primary))}
.dep-error{color:var(--sherlock-negative,currentColor);font-size:12px}
.dep-sections{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start;margin:4px 0 8px}
.dep-chart{padding:4px 0 0}
.dep-band{display:grid;grid-template-columns:87px minmax(0,1fr) 32px;align-items:center;gap:8px;font-size:12px}
.dep-band>*:last-child{text-align:right}
.dep-band.dep-caps{color:var(--muted);padding:0 6px 5px}
.dep-axis{display:flex;justify-content:space-between;gap:4px}
.dep-axis span:only-child{margin:auto}
.dep-group{min-height:47px;border-top:1px solid var(--rule);padding:6px}
.dep-group[data-chosen]{background:color-mix(in srgb,var(--tone) 10%,transparent);box-shadow:inset 2px 0 var(--tone)}
.dep-group[data-chosen] .dep-caption{font-weight:650}
.dep-count{font-size:17px;font-weight:620}
.dep-caption{display:flex;align-items:center;gap:5px;text-align:left;line-height:1.3;padding:5px 0;min-height:28px}
.dep-caption::before{content:'';width:8px;height:8px;flex-shrink:0;background:var(--tone);border-radius:50%}
.dep-plot{position:relative;border-inline:1px solid var(--rule)}
.dep-plot::before{position:absolute;top:13px;width:100%;content:'';border-top:1px solid var(--rule)}
.dep-point{display:grid;place-content:center;position:absolute;transform:translate(-50%,-50%);width:22px;height:22px;padding:0;border-radius:50%;font-size:12px;line-height:1;z-index:1}
.dep-point::before{position:absolute;content:'';width:11px;height:11px;inset:0;margin:auto;background:var(--tone);border-radius:100%;border:1px solid var(--paper);z-index:-1}
.dep-point[data-stack]{font-weight:700;font-size:11px;color:var(--sherlock-text)}
.dep-point[data-stack]::before{background:color-mix(in srgb,var(--tone) 26%,var(--paper));width:19px;height:19px;border:1px solid var(--tone)}
.dep-point[aria-pressed=true],.dep-point:hover,.dep-point:focus-visible{outline:1.6px solid var(--sherlock-text);outline-offset:-1px;z-index:3}
.dep-empty{display:block;font-size:12px;margin:4px auto;color:var(--muted);background:var(--paper);width:fit-content;position:relative;padding-inline:6px}
.dep-note{color:var(--muted);font-size:12px;padding:5px 0;border-top:1px solid var(--rule);white-space:nowrap;text-overflow:ellipsis;overflow:hidden;line-height:1.5}
.dep-map .earth-selected{display:none}
.dep-map .earth-signal[data-preview]{outline:2px dashed var(--sherlock-text);outline-offset:0;z-index:4;opacity:1}
.dep-map .earth-legend{gap:3px 8px;margin-top:3px}
.dep-map .earth-heading{margin-bottom:2px}
.dep-focus{padding:6px 0 2px;border-top:1px solid var(--rule)}
.dep-name{font-size:14px;overflow-wrap:anywhere}
.dep-header slot{color:var(--sherlock-link,var(--primary));font-size:12px;white-space:nowrap}
.dep-values{margin-top:4px}
.dep-facts b{font-size:16px}
.dep-facts{gap:3px 12px;align-items:baseline}
.dep-nav{gap:3px;font-size:12px}
.dep-nav .square{font-size:18px;background:var(--soft);height:28px}
@container (max-width:620px){
 .dep-sections{grid-template-columns:minmax(0,1fr);gap:2px}
 .dep-group{min-height:36px;padding-block:3px}
 .dep-note{padding-block:3px}
 .dep-map .earth-view{max-width:380px}
 .dep-switch{display:inline-flex}
 .dep-header .dep-switch+[data-key=depth-edit]{margin-left:0}
 .depth-view:not([data-open]) .dep-map,.depth-view[data-open] .dep-chart{display:none}
 .dep-map .earth-map{width:min(320px,100% - 24px);margin-inline:auto}
 .dep-header{gap:2px 6px}
 .dep-header .link{padding-inline:3px}
 .dep-header .dep-switch{margin-inline-start:auto}
 .dep-header .hint{font-size:11px}
 .dep-values{gap:4px 6px}
 .dep-nav{margin-inline-start:0}
}
@container (max-width:310px){
 .dep-band{grid-template-columns:73px minmax(0,1fr) 28px;gap:6px}
 .dep-axis{font-size:11px}
 .dep-header>.hint{display:none}
}
`
