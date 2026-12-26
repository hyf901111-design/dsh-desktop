// Preview-only reading of dense period tables. The retained template remains
// the source of truth, including the original search, sort and row selection.
// All functions must stay serializable for the packaged preview client.
import { tableReaderControls, installTableReader } from './source-table-reader.js'

export function enhancePeriodTable(html) {
 if(typeof html!=='string'||html.includes('data-period-reader')||!html.includes('data-table-reader')||
    !html.includes('data-sherlock-market="table"')||html.includes('data-layout-profile=')||
    !html.includes('class="terminal-table-toolbar"'))return html
 const encoded=html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/u)?.[1]
 if(!encoded||encoded.length>512000)return html
 let model
 try{model=JSON.parse(encoded)}catch{return html}
 const data=model?.data
 if(model?.version!=='21m-20260923-v1'||model.reading||data?.version!==1||data.exploration||data.rowLinks||
    !(data.type==='table'&&model.templateId==='table'||data.type==='market'&&data.variant==='table'&&model.templateId==='market.table'))return html
 const {columns:names,rows}=data
 if(!Array.isArray(names)||names.length<5||names.length>24||new Set(names).size!==names.length||
    names.some(c=>typeof c!=='string'||!c.trim()||c.length>80)||!Array.isArray(rows)||rows.length<2||rows.length>240||
    rows.some(r=>!Array.isArray(r)||r.length!==names.length||r.some(v=>
     !Number.isFinite(v)&&(typeof v!=='string'||v.length>80||/https?:\/\//iu.test(v)))))return html
 // Require literal, ordered periods. No inferring fiscal periods from
 // arbitrary identifiers, nor silently collapsing intraday observations.
 if(!/^(?:年|年度|年份|财年|报告期|季度|日期|时间|年月|月份|期间|时期|周次|Year|Period|Date)$/iu.test(names[0]))return html
 const periods=rows.map(r=>String(r[0]))
 const rules=[/^(?:19|20)\d\d年?$/u,/^(?:19|20)\d\d[-/](?:0[1-9]|1[0-2])$/u,
  /^(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u,/^(?:19|20)\d\d ?Q[1-4]$/iu]
 if(!rules.some(rule=>periods.every(t=>rule.test(t)&&t.length===periods[0].length)))return html
 if(periods.some(t=>t.length===10&&(!Number.isFinite(Date.parse(t))||new Date(t).toISOString().slice(0,10)!==t)))return html
 if(new Set(periods.map(t=>t.replace(/\d/gu,''))).size>1)return html
 const stamps=[...new Set(periods)].sort()
 if(stamps.length<2)return html
 const subjects=names.map((name,i)=>i>0&&/^(?:公司|公司名称|证券简称|标的|名称|地区|区域|城市|国家|产品|项目|机构|品种|企业|渠道|品牌|对象|company|region|city|country|symbol)$/iu.test(name)?i:0).filter(Boolean)
 const dimensions=[],fields=[]
 let subjectsByRow=false
 if(stamps.length!==rows.length){
  if(subjects.length!==1||rows.length!==stamps.length*2)return html
  const key=subjects[0]
  const keys=rows.map(r=>r[key])
  if(keys.some(k=>typeof k!=='string'||!k.trim()||k.length>24)||new Set(keys).size!==2||
     new Set(rows.map((r,i)=>JSON.stringify([periods[i],r[key]]))).size!==rows.length)return html
  dimensions.push(...new Set(keys))
  subjectsByRow=true
  for(let i=1;i<names.length;i++)if(i!==key)fields.push([i,i])
 }else{
  // Two matching sets of explicitly labelled columns can be compared
  // side by side. Keep unrelated labels intact in the same narrow view.
  const parts=names.slice(1).map(c=>/^(\S{1,24})\s+(.+)$/u.exec(c))
  const keys=[...new Set(parts.map(p=>p?.[1]))]
  const measures=[...new Set(parts.map(p=>p?.[2]))]
  if(keys.length===2&&keys.every(Boolean)&&measures.length*2===parts.length){
   for(const m of measures){
    const pair=keys.map(k=>parts.findIndex(p=>p[1]===k&&p[2]===m)+1)
    if(pair.every(Boolean))fields.push([...pair,m])
   }
   if(fields.length===measures.length)dimensions.push(...keys)
   else fields.length=0
  }
  if(!dimensions.length)for(let i=1;i<names.length;i++)fields.push([i])
 }
 const measure=group=>group.slice(0,dimensions.length||1).every(i=>
  !/代码|编号|序号|日期|证券简称|^ID$/iu.test(names[i])&&rows.every(r=>Number.isFinite(r[i])))
 if(fields.filter(measure).length<2)return html
 const plan={stamps,dimensions,key:subjectsByRow?subjects[0]:0,
  fields:fields.map(pair=>({cols:pair.slice(0,dimensions.length||1),label:pair[2]??names[pair[0]],numeric:measure(pair)}))}
 function mount({stamps,dimensions,key,fields},style){
  const body=document.body
  const table=body.querySelector(':scope > .market-table-wrap table')
  const toolbar=body.querySelector(':scope > .terminal-table-toolbar')
  if(!table||!toolbar||body.hasAttribute('data-period-view')||table.querySelector('a')||
     body.querySelector('[data-reading-composition]'))return
  const data=JSON.parse(document.getElementById('sherlock-template-data').textContent).data
  const pane=table.parentElement
  const sourceRows=[...table.querySelectorAll('tbody tr')]
  if(!sourceRows.length||sourceRows.length!==data.rows.length||sourceRows.some((row,j)=>
    row.cells.length!==data.columns.length||[...row.cells].some((td,i)=>td.textContent!==String(data.rows[j][i]))))return
  const records=new Map(stamps.map(t=>[t,[]]))
  for(const r of data.rows){
   const target=records.get(String(r[0]))
   if(key)target[dimensions.indexOf(r[key])]=r
   else target.push(r)
  }
  const host=document.createElement('section')
  host.dataset.periodReader=''
  host.dataset.workbenchViewKey='period-table'
  const root=host.attachShadow({mode:'open'})
  function el(parent,tag,cls,text){
   const item=document.createElement(tag)
   if(cls)item.className=cls
   if(text!==undefined)item.textContent=text
   parent.append(item)
   return item
  }
  const attr=(node,props)=>Object.entries(props).forEach(([name,value])=>node.setAttribute(name,String(value)))
  el(root,'style','',style)
  const bar=el(root,'div','bar')
  const views=el(bar,'div','views')
  attr(views,{role:'tablist','aria-label':'表格阅读方式'})
  const button=(parent,cls,label,fn)=>{
   const btn=el(parent,'button',cls,label)
   btn.type='button'
   btn.addEventListener('click',fn)
   return btn
  }
  const paired=dimensions.length===2
  const dateName=data.columns[0]
  const noun=/^\d{4}年?$/u.test(stamps[0])?'年':'期'
  const tabs=[paired?'对比':'按'+noun,'原表'].map((label,i)=>{
   const tab=button(views,'',label,()=>choose(i))
   attr(tab,{role:'tab',id:'period-tab-'+i,'aria-controls':'period-panel-'+i})
   return tab
  })
  views.addEventListener('keydown',e=>{
   const k=e.key
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(k))return
   e.preventDefault()
   const i=k==='Home'?0:k==='End'?1:current?0:1
   choose(i);tabs[i].focus()
  })
  const controls=el(bar,'div','time')
  attr(controls,{role:'group','aria-label':'选择'+dateName})
  const back=button(controls,'back','',()=>change(index-1))
  const select=el(controls,'select')
  const next=button(controls,'next','',()=>change(index+1))
  attr(back,{'aria-label':'上一'+noun})
  attr(next,{'aria-label':'下一'+noun})
  attr(select,{'aria-label':dateName})
  for(const t of stamps)el(select,'option','',t).value=t
  select.addEventListener('change',()=>change(select.selectedIndex))
  const panel=el(root,'section','rows')
  attr(panel,{id:'period-panel-0',role:'tabpanel','aria-labelledby':'period-tab-0'})
  const hint=el(root,'div','sr','可在原始表格中搜索、排序和逐行核对')
  attr(hint,{id:'period-panel-1',role:'tabpanel','aria-labelledby':'period-tab-1'})
  const status=el(root,'div','sr')
  attr(status,{role:'status','aria-atomic':true})
  const groupDigits=v=>{
   // Group decimal digits without dividing by a guessed unit or rounding.
   const s=String(v)
   if(typeof v!=='number'||!/^[-+]?\d{5,}(?:\.\d+)?$/u.test(s))return s
   const [whole,part]=s.split('.')
   return whole.replace(/\B(?=(\d{3})+(?!\d))/gu,',')+(part?'.'+part:'')
  }
  const common=/[（(]([^（）()]{1,10})[）)]$/u.exec(fields.find(f=>f.numeric).label)?.[1]
  const unit=common&&fields.filter(f=>f.numeric).every(f=>/[（(]([^（）()]{1,10})[）)]$/u.exec(f.label)?.[1]===common)?common:''
  // A table of paired amounts and filing dates needs a scale per line.
  // Never infer units from the size of a number, chart identifiers, or
  // silently change the precision shown in a retained statement.
  const amounts=fields.filter(f=>f.numeric)
  const currency=/[（(](?:[^（）(),，]+[，,]\s*)?(元|千元|万元|百万元|亿元|港元|美元|人民币元)[）)]$/u
  const money=currency.exec(amounts[0].label)?.[1]
  const compare=paired&&!!money&&amounts.every(f=>currency.exec(f.label)?.[1]===money)&&
   (amounts.length>=4||amounts.length<fields.length)
  const displayName=field=>{
   if(!field.numeric)return field.label
   if(unit)return field.label.replace(/[（(][^（）()]+[）)]$/u,'').trim()
   if(!compare)return field.label
   return field.label.replace(currency,suffix=>{
    const detail=suffix.slice(1,-1).split(/[，,]/u)
    return detail.length===2?'（'+detail[0].trim()+'）':''
   }).trim()
  }
  const content=el(panel,'div','values')
  content.classList.toggle('paired',paired)
  content.classList.toggle('comparison',compare)
  const head=el(content,'div','line heading')
  el(head,'span','',compare?'金额（'+money+'）':unit?'单位 · '+unit:'项目')
  if(compare)el(head,'span','scale','同项对比 · 各行独立刻度')
  if(paired)dimensions.forEach(d=>el(head,'strong','',d))
  else el(head,'strong','','数值')
  const items=[...amounts,...fields.filter(f=>!f.numeric)].map(field=>{
   const row=el(content,'div','line '+(field.numeric?'amount':'meta'))
   const label=displayName(field)
   el(row,'span','metric',label||field.label)
   const bars=[]
   const cells=field.cols.map((_,i)=>{
    if(!compare)return el(row,'b')
    const id=String(i)
    el(row,'span','identity subject'+id,dimensions[i])
    if(field.numeric){
     const range=el(row,'div','range subject'+id)
     range.setAttribute('aria-hidden','true')
     bars.push(el(range,'i'))
    }
    return el(row,'b','figure subject'+id)
   })
   return {cells,field,label,bars}
  })
  const setRange=(bars,values)=>{
   if(!bars.length)return
   const low=Math.min(0,...values),extent=Math.max(0,...values)-low
   // A zero entry is a zero-length bar. Scaling never changes the printed amount.
   const ratio=value=>extent>0&&Number.isFinite(extent)?value/extent*100:0
   for(const [i,bar] of bars.entries()){
    const value=values[i]
    bar.parentElement.style.setProperty('--axis',ratio(-low)+'%')
    bar.style.marginLeft=ratio(Math.min(value,0)-low)+'%'
    bar.style.width=ratio(Math.abs(value))+'%'
   }
  }
  // A uniform x axis is meaningful only for uninterrupted annual data.
  // Each measure has its own scale, shared by both series. Older or wider
  // observations keep the exact figures and date picker without interpolation.
  const trends=paired&&items.length<=3&&stamps.length>=3&&stamps.length<=16&&
   stamps.every((t,i)=>/^\d{4}年?$/u.test(t)&&parseInt(t)===parseInt(stamps[0])+i)&&
   items.every(({field})=>field.numeric)
  if(trends){
   content.classList.add('trend')
   for(const item of items){
    const {cells,field}=item
    const row=cells[0].parentElement
    const points=field.cols.map((col,j)=>stamps.map(t=>records.get(t)[key?j:0][col]))
    const low=Math.min(0,...points.flat()),high=Math.max(0,...points.flat())
    if(!Number.isFinite(high-low)||low===high)continue
    const graph=el(row,'div','history')
    graph.setAttribute('role','group')
    graph.setAttribute('aria-label',field.label+'历年变化')
    const plot=el(graph,'div','plot')
    const xy=(i,y)=>[100*i/(stamps.length-1),100*(high-y)/(high-low)]
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    attr(svg,{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':true})
    plot.append(svg)
    const line=(pts,cls)=>{
     const path=document.createElementNS(svg.namespaceURI,'polyline')
     attr(path,{points:pts.map((v,i)=>xy(i,v).join(',')).join(' '),'class':cls,'vector-effect':'non-scaling-stroke'})
     svg.append(path)
    }
    line(stamps.map(()=>0),'zero')
    points.forEach((pts,j)=>line(pts,'series-'+j))
    const marks=stamps.map((stamp,i)=>{
     const mark=button(plot,'tick','',()=>change(i))
     const label=stamp+'，'+dimensions.map((n,j)=>n+' '+groupDigits(points[j][i])).join('，')
     attr(mark,{'aria-label':label,title:label})
     mark.style.left=xy(i,0)[0]+'%'
     mark.style.width=(100/(stamps.length-1))+'%'
     for(let k=0;k<points.length;k++)el(mark,'span','point p'+k).style.top=xy(i,points[k][i])[1]+'%'
     mark.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
      e.preventDefault()
      const next=e.key==='Home'?0:e.key==='End'?marks.length-1:i+(e.key==='ArrowLeft'?-1:1)
      if(marks[next]){change(next);marks[next].focus()}
     })
     return mark
    })
    const axis=el(graph,'div','axis')
    axis.setAttribute('aria-hidden','true')
    for(let i=0;i<stamps.length;i++){
     if(stamps.length>5&&i>0&&i<stamps.length-1)continue
     const tick=el(axis,'span','',stamps[i])
     tick.style.left=xy(i,0)[0]+'%'
     marks[i].dateLabel=tick
    }
    item.markers=marks
   }
  }
  let current=0,index=stamps.length-1
  function update(){
   const stamp=stamps[index]
   select.value=stamp
   back.disabled=index===0;next.disabled=index===stamps.length-1
   const active=records.get(stamp)
   for(const {field,cells,markers,bars} of items){
    if(bars.length)setRange(bars,field.cols.map((col,i)=>active[key?i:0][col]))
    markers?.forEach((m,j)=>{m.dateLabel?.classList.toggle('chosen',j===index);m.tabIndex=j===index?0:-1;m.setAttribute('aria-pressed',String(j===index))})
    cells.forEach((cell,i)=>{
     const raw=active[key?i:0][field.cols[i]]
     cell.textContent=raw===''?'—':groupDigits(raw)
     const name=(paired?dimensions[i]+'，':'')+field.label+'，'+(raw===''?'未提供':String(raw))
     cell.setAttribute('aria-label',name)
     cell.title=name
    })
   }
   status.textContent=dateName+' '+stamp
  }
  function save(notify){
   host.dataset.workbenchChartView=JSON.stringify({period:stamps[index],source:!!current})
   if(notify)host.dispatchEvent(new Event('input',{bubbles:true}))
  }
  function change(n){
   if(n<0||n>=stamps.length)return
   index=n;update();save(true)
  }
  function choose(i,remember=true){
   current=i
   panel.hidden=controls.hidden=i===1
   hint.hidden=i!==1
   tabs.forEach((t,n)=>{t.setAttribute('aria-selected',String(i===n));t.tabIndex=i===n?0:-1})
   body.dataset.periodView=i?'source':'values'
   save(remember)
  }
  host.addEventListener('sherlock-chart-restore',event=>{
   const state=event.detail
   if(event.target!==host||!state||typeof state.source!=='boolean'||typeof state.period!=='string')return
   const i=stamps.indexOf(state.period)
   index=i<0?stamps.length-1:i
   update()
   choose(state.source?1:0,false)
   if(i<0)status.textContent='所选时间已不在数据内，显示 '+stamps[index]
  })
  update()
  const original=table.scrollWidth>0&&pane.scrollWidth<=pane.clientWidth+2
  // Saved interaction routes index each old child of body. Leave all
  // source elements at their original indices and order controls via CSS.
  body.append(host)
  choose(original?1:0,false)
 }
 const style=tableReaderControls+`
 .line{
  display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);align-items:baseline;gap:3px 12px;
  border-bottom:1px solid color-mix(in srgb,var(--rule) 68%,transparent);padding:9px 4px;overflow-wrap:anywhere
 }
 .paired .line{grid-template-columns:minmax(0,1.3fr) repeat(2,minmax(0,1fr))}
 .line:last-child{border:0}
 .line span{color:var(--quiet);font-size:12px}
 .line :is(b,strong){text-align:right;font-weight:550}
 .line.heading{padding-block:10px 7px;border-color:var(--rule);position:sticky;top:0;z-index:1;background:var(--bg)}
 .heading span{font-size:11px}
 .heading strong{color:var(--ink);font-weight:600}
 .amount+.meta{border-top:1px solid var(--rule);margin-top:-1px}
 .meta :is(b,span){font-size:12px;color:var(--quiet)}
 .meta b{font-weight:450}
 .meta{padding-block:6px}
 .amount:hover{background:var(--wash)}
 .history{grid-column:1/-1;padding:6px 0 0;overflow:hidden}
 .plot{position:relative;height:clamp(38px,8.5vh,74px);margin:4px 18px 6px}
 .plot svg{display:block;width:100%;height:100%}
 .plot polyline{fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
 .plot .zero{stroke:var(--rule);stroke-width:1}
 .plot .series-0{stroke:var(--ink)}
 .trend{--alt:color-mix(in srgb,var(--sherlock-chart-2,#c78030) 88%,var(--sherlock-text))}
 .plot .series-1{stroke:var(--alt);stroke-dasharray:5 4}
 .plot .tick{position:absolute;top:0;transform:translateX(-50%);height:100%;padding:0;border:0}
 .point{position:absolute;inset-inline-start:50%;display:block;width:6px;height:6px;transform:translate(-50%,-50%);border:1px solid var(--bg);border-radius:50%;background:var(--ink)}
 .point.p1{background:var(--alt);border-radius:1px}
 .tick[aria-pressed=true] .point{box-shadow:0 0 0 1px var(--bg);width:9px;height:9px}
 .tick[aria-pressed=true]::before{content:"";position:absolute;top:-6px;bottom:-6px;left:50%;width:1px;background:var(--rule)}
 .trend .heading strong:last-child{color:color-mix(in srgb,var(--alt) 62%,var(--sherlock-text))}
 .trend .heading strong::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;margin:0 5px 2px 0;background:currentColor}
 .trend .heading strong:last-child::before{border-radius:1px}
 .axis{position:relative;margin:0 18px;height:16px}
 .axis span{position:absolute;transform:translateX(-50%);font-size:11px;color:var(--quiet);white-space:nowrap}
 .axis .chosen{font-weight:600;color:var(--sherlock-text)}
 .sr{width:1px;height:1px;position:absolute;overflow:hidden;clip-path:inset(50%)}
 @container detail (max-width:430px){
  .paired .line{grid-template-columns:1fr 1fr;padding-inline:2px}
  .paired .line span{grid-column:1/-1}
  .paired .line :is(b,strong):nth-child(2){text-align:left}
  .paired .line.heading{padding-block:7px}
  .amount{padding-block:8px}
 }
 @container detail (max-width:270px){
  .time button{width:24px}
  .bar{column-gap:3px}
  .views button{padding-inline:6px}
  .line{column-gap:8px}
 }
 @container detail (min-width:530px){
  .line{padding:11px 9px}
  .amount b{font-size:14px}
  .meta{padding-block:7px}
 }
 .comparison{
  --second:color-mix(in srgb,var(--sherlock-chart-2,#d9812f) 86%,var(--sherlock-text));
  --first:var(--ink)
 }
 .comparison .line{
  grid-template-columns:minmax(0,1.03fr) minmax(0,1.38fr) repeat(2,minmax(0,1fr));column-gap:14px;
  align-items:center;row-gap:4px;padding:10px 7px
 }
 .comparison .heading{padding-block:9px}
 .comparison .subject0,.comparison strong:first-of-type{--key:var(--first)}
 .comparison .subject1,.comparison strong:last-of-type{--key:var(--second)}
 .comparison .heading strong{color:var(--sherlock-text)}
 .comparison strong::before,.comparison .identity::before{
  content:"";display:inline-block;background:var(--key);width:7px;height:7px;margin:0 6px 1px 0;border-radius:50%
 }
 .comparison strong:last-of-type::before,.comparison .subject1::before{border-radius:1px}
 .comparison .identity{display:none}
 .comparison .line:not(.heading)>:is(.metric,.figure){grid-row:1/3}
 .comparison .metric{color:var(--sherlock-text);font-size:13px;grid-column:1}
 .comparison .figure.subject0{grid-column:3}
 .comparison .figure.subject1{grid-column:4}
 .comparison .range{
  height:6px;background:color-mix(in srgb,var(--rule) 35%,transparent);position:relative;grid-column:2
 }
 .comparison .range.subject0{grid-row:1;align-self:end}
 .comparison .range.subject1{grid-row:2;align-self:start}
 .comparison .range i{display:block;height:100%;background:var(--key);opacity:.83}
 .comparison .range::before{content:"";position:absolute;left:clamp(0px,var(--axis),calc(100% - 1px));width:1px;background:var(--quiet);inset-block:-1px}
 .comparison .meta{padding-block:7px}
 .comparison .meta .metric{font-size:12px;color:var(--quiet);grid-column:1/3}
 .comparison .amount:has(+.meta){border-bottom:0}
 .comparison .amount+.meta{margin-top:3px;border-block-start:1px solid var(--rule);padding-top:10px}
 @container detail (max-width:712px){
  .comparison .line{grid-template-columns:minmax(0,.83fr) minmax(0,1fr) minmax(0,1fr);gap:4px 12px;padding:8px 4px}
  .comparison .line .identity{display:block;grid-column:1;font-size:12px}
  .comparison .heading strong{display:none}
  .comparison .heading .scale{grid-column:2/4;text-align:right}
  .comparison .heading span:first-child{grid-column:1}
  .comparison .line:not(.heading) .metric{grid-column:1/-1;grid-row:1;margin-bottom:2px;font-weight:550}
  .comparison .line:not(.heading) .figure{grid-column:3;grid-row:auto;font-size:13px}
  .comparison .line .range{align-self:center;grid-row:auto}
  .comparison .line.meta{padding-block:6px;row-gap:4px}
  .comparison .line.meta .metric{font-weight:450;color:var(--quiet);margin-bottom:0}
  .comparison .line.meta .figure{font-size:12px}
 }
 @container detail (max-width:455px){
  .comparison .line{grid-template-columns:minmax(0,1fr) minmax(0,.82fr) minmax(0,1.87fr);column-gap:8px}
  .comparison .heading{grid-template-columns:auto 1fr}
  .comparison .heading .scale{grid-column:2}
 }
 @container detail (max-width:246px){
  .comparison .line:not(.heading){grid-template-columns:minmax(0,1fr) minmax(0,1.65fr)}
  .comparison .line:not(.heading) .figure{grid-column:2}
  .comparison .line .identity{grid-column:1}
  .comparison .heading .scale,.comparison .line .range{display:none}
  .comparison .line.heading{grid-template-columns:1fr}
 }
 @container detail (max-width:455px){
  .comparison .line.amount{row-gap:3px;padding-block:7px}
 }
 @container detail (min-width:247px) and (max-width:712px){
  .comparison .line.meta{grid-template-columns:minmax(0,.92fr) repeat(2,minmax(0,1fr));column-gap:7px}
  .comparison .line.meta .identity{display:none}
  .comparison .line.meta .metric{grid-row:auto;grid-column:1}
  .comparison .line.amount+.meta .identity{display:block;grid-row:1;text-align:right;color:var(--sherlock-text);font-weight:550}
  .comparison .line.amount+.meta .metric{grid-row:2}
  .comparison .line.meta .subject0{grid-column:2}
  .comparison .line.meta .subject1{grid-column:3}
  .comparison .line.amount+.meta .figure{grid-row:2}
 }
 @container detail (max-width:246px){
  .comparison .line.meta .metric{font-weight:550;color:var(--sherlock-text)}
 }
 `
 return installTableReader(html,encoded,plan,mount,style)
}
