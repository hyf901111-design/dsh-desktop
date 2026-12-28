import {unitNavColumns,defaultNavRanking} from './template-data-contract.js'
import {installTableReader,tableReaderControls} from './source-table-reader.js'

// Recognize only a complete unit-NAV table. No interpreting announcement
// dates as observations, interpolating missing NAVs or guessing a share class.
export function fundNavTable(html,encoded,model){
 const {data,reading,templateId}=model
 if(templateId!=='market.table'||(reading&&!defaultNavRanking(data,reading))||data.version!==1||data.type!=='market'||data.variant!=='table'||
    data.exploration||data.rowLinks||html.includes('data-reading-composition=')||
    !Array.isArray(data.sources)||!['fund_nav','fund_basic'].every(api=>
      data.sources.some(s=>s?.label?.startsWith('Tushare · '+api+' ')))||
    !Array.isArray(data.rows)||data.rows.length<3||data.rows.length>100)return html
 const instruments=unitNavColumns(data)
 if(!instruments)return html
 const size=instruments.length,counts=new Map()
 const date=v=>typeof v==='string'&&/^(?:19|20)\d\d-\d\d-\d\d$/u.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
 let previous=''
 for(const row of data.rows){
  if(!Array.isArray(row)||row.length!==data.columns.length||!date(row[0])||row[0]<=previous)return html
  previous=row[0]
  for(let i=1;i<=size;i++){
   const value=row[i],ann=row[i+size]
   if(value!==null&&(!Number.isFinite(value)||value<=0||value>1e6)||ann!==null&&!date(ann))return html
   if(value!==null)counts.set(i,(counts.get(i)||0)+1)
  }
 }
 if(!counts.size||[...counts.values()].some(n=>n<2))return html
 const missing=[]
 for(const [i,[symbol,name]]of instruments.entries()){
  if(counts.has(i+1)){
   if(!name)return html
  }else{
   // Blank price columns from an unfinished or unrelated table are not
   // evidence of an empty source. Require the explicit coverage note too.
   if(data.rows.some(row=>row[i+size+1]!==null))return html
   missing.push(symbol)
  }
 }
 if(missing.length&&(typeof data.note!=='string'||!data.note.startsWith(missing.join('、')+' 在所选区间未返回净值，保留空列。')))return html
 return installTableReader(html,encoded,{instruments,missing},mountNav,tableReaderControls+style,tableStyle)
}

function mountNav({instruments,missing},style){
 const body=document.body,pane=body.querySelector(':scope > .market-table-wrap'),toolbar=body.querySelector(':scope > .terminal-table-toolbar')
 if(!pane||!toolbar||body.hasAttribute('data-period-view'))return
 const {rows}=JSON.parse(document.getElementById('sherlock-template-data').textContent).data
 const originals=[...pane.querySelectorAll('tbody tr')]
 if(originals.length!==rows.length||originals.some(tr=>tr.cells.length!==1+instruments.length*2))return
 const byKey=new Map(originals.map(tr=>[tr.cells[0].textContent,tr]))
 const days=rows.map(r=>r[0])
 if(byKey.size!==days.length||days.some(d=>!byKey.has(d)))return
 const count=days.length,last=count-1
 const en=document.documentElement.lang.startsWith('en'),t=(zh,eng)=>en?eng:zh
 const host=document.createElement('section'),root=host.attachShadow({mode:'open'})
 host.dataset.periodReader=''
 host.dataset.datedReader='fund-nav'
 host.dataset.workbenchViewKey='fund-nav'
 const el=(parent,tag,cls,text,attrs={})=>{
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text!==undefined)node.textContent=text
  if(tag==='button')node.type='button'
  for(const [name,value]of Object.entries(attrs))node.setAttribute(name,value)
  parent.append(node)
  return node
 }
 const axis=i=>i/last*100
 const money=t('元/份','CNY/unit'),dateLabel=t('净值日','NAV date')
 const known=code=>instruments.some(([k])=>k===code)
 const live=instruments.map(([symbol],i)=>missing.includes(symbol)?-1:i).filter(i=>i>=0)
 let index=last,code=instruments[live[0]][0],raw=false
 el(root,'style','',style)
 const bar=el(root,'div','bar')
 const views=el(bar,'div','views',undefined,{role:'tablist','aria-label':t('查看净值','NAV views')})
 const tabs=[t('净值走势','Trends'),t('逐日明细','Daily data')].map((label,i)=>{
  const tab=el(views,'button','',label,{role:'tab',id:'nav-tab-'+i})
  tab.onclick=()=>show(index,code,i===1)
  tab.onkeydown=e=>{
   const j={Home:0,End:1,ArrowLeft:1-i,ArrowRight:1-i}[e.key]
   if(Number.isInteger(j)){e.preventDefault();show(index,code,j===1);tabs[j].focus()}
  }
  return tab
 })
 const time=el(bar,'div','time')
 const prev=el(time,'button','',undefined,{'aria-label':t('上个净值日','Previous NAV date')})
 const pick=el(time,'select','',undefined,{'aria-label':dateLabel})
 days.forEach(day=>el(pick,'option','',day,{value:day}))
 const next=el(time,'button','next',undefined,{'aria-label':t('下个净值日','Next NAV date')})
 prev.onclick=()=>show(index-1,code)
 next.onclick=()=>show(index+1,code)
 pick.onchange=()=>show(pick.selectedIndex,code)
 // Keep the original strings for sort, inspector, resize and exports. Lead
 // with all NAVs, so even the first narrow page can compare funds directly.
 const heads=[...pane.querySelectorAll('thead th > button[data-column]')]
 if(heads.length!==rows[0].length)return
 // Only use surplus width for gutters. Padding sized for two funds
 // forced three and four funds onto extra pages even on a wide screen.
 pane.style.setProperty('--nav-columns',String(heads.length))
 for(let i=1;i<heads.length;i++){
  const price=i<=instruments.length
  const symbol=instruments[(i-1)%instruments.length][0].slice(0,6)
  const button=heads[i]
  button.title=button.textContent
  const full=document.createElement('span')
  full.textContent=button.textContent
  full.hidden=true
  button.replaceChildren(full)
  button.dataset.navLabel=symbol+' '+(price?t('净值','NAV'):t('公告','Ann.'))
  if(price){
   // Reserve fractional places without inventing trailing zeroes or
   // changing the data used by sort, clipboard and accessibility.
   const cells=originals.map(tr=>tr.cells[i])
   for(const cell of [button.parentElement,...cells])cell.dataset.numeric='true'
   const formats=cells.map(cell=>/^(?:\d+)(?:\.(\d+))?$/u.exec(cell.textContent))
   const places=Math.max(...formats.map(value=>value?.[1]?.length||0))
   formats.forEach((value,j)=>{
    const missing=places-(value?.[1]?.length||0)
    if(value&&missing>0)cells[j].dataset.navSpace=(value[1]?'':'.')+'0'.repeat(missing)
   })
  }
  if(i===instruments.length+1){
   button.parentElement.dataset.navSplit=''
   originals.forEach(tr=>tr.cells[i].dataset.navSplit='')
  }
 }
 const key=el(root,'div','key')
 for(const [symbol,name]of instruments){
  const item=el(key,'span','fund')
  el(item,'b','',symbol.slice(0,6))
  el(item,'span','',missing.includes(symbol)?[name,t('区间无净值','No NAV in period')].filter(Boolean).join(' · '):name)
 }
 const measure=el(bar,'span','money',money)
 const panel=el(root,'div','panel',undefined,{role:'tabpanel',id:'nav-trends','aria-labelledby':tabs[0].id})
 tabs[0].setAttribute('aria-controls',panel.id)
 const guide=el(panel,'div','guide')
 el(guide,'span','',t('单位净值 · 各行独立刻度','Unit NAV · separate scales'))
 el(guide,'span','',count+t(' 个净值日',' NAV dates'))
 const svg=(parent,tag,attrs)=>{
  const element=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [k,v]of Object.entries(attrs))element.setAttribute(k,v)
  parent.append(element)
  return element
 }
 const lanes=live.map(number=>{
  const [symbol,name]=instruments[number]
  const line=el(panel,'section','lane',undefined,{'aria-label':name})
  line.style.setProperty('--series',['#197bd2','#c3741e','#158876','#8b66cc'][number])
  const header=el(line,'div','identity')
  const label=el(header,'button','name',name,{'aria-label':name+' '+symbol+' · '+t('核对原表','See daily data')})
  label.onclick=()=>show(index,symbol,true)
  el(header,'div','symbol',symbol)
  const quote=el(line,'div','quote')
  const price=el(quote,'div','price')
  const value=el(price,'strong','')
  const unit=el(price,'span','unit',money)
  const announced=el(quote,'div','announced')
  const column=1+number,values=rows.map(r=>r[column])
  const numeric=values.filter(Number.isFinite),high=Math.max(...numeric),low=Math.min(...numeric)
  const y=v=>high===low?50:6+88*(high-v)/(high-low)
  const graph=el(line,'div','graph')
  const scale=el(graph,'div','scale')
  for(const level of high===low?[high]:[high,low]){
   const at=values.indexOf(level)
   const title=t('定位至 ','Go to ')+days[at]+' · '+name+' '+level+' '+money
   const b=el(scale,'button','bound',level,{title,'aria-label':title})
   b.onclick=()=>show(at,symbol)
  }
  const plot=el(graph,'div','plot')
  const ink=svg(plot,'svg',{viewBox:'0 0 1000 100',preserveAspectRatio:'none','aria-hidden':'true'})
  let d=''
  values.forEach((v,i)=>{
   if(!Number.isFinite(v))return
   const start=!Number.isFinite(values[i-1])
   d+=(start?'M':'L')+axis(i)*10+' '+y(v)+' '
   if(start&&!Number.isFinite(values[i+1])){
    const dot=el(plot,'span','dot')
    dot.style.left=axis(i)+'%';dot.style.top=y(v)+'%'
   }
  })
  svg(ink,'path',{d,stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke',fill:'none'})
  const cursor=el(plot,'span','cursor')
  const dot=el(cursor,'span','dot selected')
  const scrub=el(plot,'input','seek',undefined,{type:'range',min:0,max:last,step:1,'aria-label':name+' · '+dateLabel})
  scrub.oninput=()=>show(Number(scrub.value),symbol)
  if(number===live.at(-1)){
   const marks=el(graph,'div','ticks',undefined,{'aria-hidden':'true'})
   for(const i of [...new Set([0,Math.round(last/3),Math.round(2*last/3),last])]){
    const mark=el(marks,'span',i===0?'start':i===last?'end':'middle',days[i].slice(5))
    mark.style.left=axis(i)+'%'
   }
  }
  return ()=>{
   const v=values[index],valid=Number.isFinite(v)
   value.textContent=valid?String(v):'—'
   unit.hidden=!valid
   const stamp=rows[index][column+instruments.length]
   announced.textContent=valid||stamp?t('公告 ','Ann. ')+(stamp||'—'):t('当日无记录','No record')
   cursor.style.left=axis(index)+'%'
   dot.hidden=!valid
   if(valid)dot.style.top=y(v)+'%'
   scrub.value=String(index)
   scrub.setAttribute('aria-valuetext',days[index]+' · '+(valid?v+' '+money:t('缺报','Unavailable'))+' · '+announced.textContent)
   line.toggleAttribute('data-current',code===symbol)
  }
 })

 if(missing.length){
  const gap=el(panel,'div','gap')
  el(gap,'b','',missing.join(t('、',', ')))
  el(gap,'span','',t('本期数据源未返回净值，明细留空。','No NAV returned for this period. Values left blank.'))
 }
 function reveal(){
  const tr=byKey.get(days[index])
  if(!tr)return
  // Preserve the active filter, and use the *sorted* row order for paging.
  if(tr.hidden&&!toolbar.querySelector('[data-market-search]')?.value){
   const [size,page]=body.querySelectorAll('.terminal-table-pagination select')
   const to=Math.floor(tr.sectionRowIndex/Number(size?.value))
   if(page?.options[to]?.value===String(to)){
    page.value=String(to)
    page.dispatchEvent(new Event('change',{bubbles:true}))
   }
  }
  if(tr.hidden)return
  if(tr.getAttribute('aria-selected')!=='true')tr.click()
  const delta=tr.getBoundingClientRect().top-pane.getBoundingClientRect().top
  const head=pane.querySelector('thead')?.offsetHeight||0
  if(delta<head||delta+tr.offsetHeight>pane.clientHeight)pane.scrollTop+=delta-head
 }
 function show(i,symbol,table=false,notify=true){
  if(!Number.isInteger(i)||!days[i]||!known(symbol))return
  const entering=!raw&&table
  index=i;code=symbol
  raw=table
  body.dataset.periodView=raw?'source':'values'
  time.hidden=panel.hidden=raw
  key.hidden=measure.hidden=!raw
  tabs.forEach((tab,j)=>{
   tab.tabIndex=Number(raw)===j?0:-1
   tab.setAttribute('aria-selected',String(tab.tabIndex===0))
  })
  pick.value=days[i];prev.disabled=!i;next.disabled=i===last
  if(!raw)lanes.forEach(f=>f())
  else if(entering&&notify)reveal()
  host.dataset.workbenchChartView=JSON.stringify({day:days[i],code,source:raw})
  if(notify)host.dispatchEvent(new Event('input',{bubbles:true}))
 }
 const follow=({target})=>{
  if(!raw)return
  const tr=target.closest('tbody tr')
  if(!tr)return
  const at=days.indexOf(tr.cells[0].textContent),cell=target.closest('td')?.cellIndex
  const symbol=cell?instruments[(cell-1)%instruments.length]?.[0]:code
  if(at>=0&&(at!==index||symbol!==code))show(at,symbol,true)
 }
 pane.addEventListener('click',follow)
 pane.addEventListener('focusin',follow)
 host.addEventListener('sherlock-chart-restore',event=>{
  const state=event.detail
  if(event.target===host&&typeof state?.source==='boolean'&&byKey.has(state.day)&&known(state.code))
   show(days.indexOf(state.day),state.code,state.source,false)
 })
 body.append(host)
 show(index,code,false,false)
}

// Compact headings apply only to the original table in this reader.
const tableStyle=`
 body .market-table-wrap table th>button[data-nav-label]::before{
  content:attr(data-nav-label);white-space:nowrap;line-height:16px;font-variant-numeric:tabular-nums
 }
 body .market-table-wrap table [data-nav-split]{border-inline-start:1px solid var(--sherlock-border)!important}
 body .market-table-wrap td[data-nav-space]::after{content:attr(data-nav-space);visibility:hidden}
 /* Separate the amount from the next date on a large canvas. Respect
    user-sized columns and the narrow, paged grid. */
 @media(min-width:640px){
  body .market-table-wrap:not([data-reader-sets]) table:has([data-nav-label]):not(:has(colgroup)) :is(th,td):not(:first-child){
   padding-inline:clamp(8px,calc((100vw - 25px - 106px * var(--nav-columns)) / (2 * var(--nav-columns))),60px)!important
  }
 }
 @media(max-width:560px){
  body .market-table-wrap table:has([data-nav-label]) :is(th,td){padding-inline:5px!important}
  body .market-table-wrap table th>button[data-nav-label]::before{font-size:11px}
 }
 @media(max-width:265px){
  body .market-table-wrap table:has([data-nav-label]) :is(th,td){font-size:11px!important;padding-inline:3px!important;letter-spacing:normal!important}
 }
`

const style=`
 .money{margin-left:auto;color:var(--quiet);white-space:nowrap;font-size:11px}
 .key{display:flex;flex-wrap:wrap;gap:3px 16px;font-size:12px;line-height:17px;padding-top:7px}
 .fund{display:flex;align-items:baseline;gap:6px;overflow-wrap:anywhere}
 .fund b{font-weight:550;color:var(--quiet);flex:none}
 .views button:first-child{padding-left:1px}
 .time select{font-size:12px}
 .guide{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px;align-items:baseline;padding:8px 0 2px;color:var(--quiet);font-size:12px}
 .guide span:last-child{margin-left:auto}
 .lane{--line:color-mix(in srgb,var(--series) 82%,var(--sherlock-text));
  display:grid;grid-template-columns:clamp(178px,24%,242px) minmax(0,1fr);
  grid-template-areas:"id plot" "quote plot";align-items:center;gap:5px 14px;padding:12px 4px 12px 0}
 .lane+.lane,.gap{border-top:1px solid var(--rule)}
 .gap{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;color:var(--quiet);font-size:12px;line-height:18px;padding:9px 0 2px;overflow-wrap:anywhere}
 .gap b{font-weight:550;color:var(--sherlock-text)}
 .identity{grid-area:id;align-self:end}
 .name{height:auto;min-height:24px;padding:2px 0;max-width:100%;font-weight:600;line-height:18px;overflow-wrap:anywhere;text-align:left;display:block;border-radius:2px}
 .name::before{display:inline-block;vertical-align:.15em;content:"";width:8px;height:8px;margin-right:6px;border-radius:50%;background:var(--line)}
 .name:enabled:hover{text-decoration:underline;text-underline-offset:3px}
 .name:disabled{opacity:1}
 .symbol,.unit,.announced,.ticks{font-size:11px;color:var(--quiet)}
 .symbol{letter-spacing:.01em}
 .quote{grid-area:quote;align-self:start;display:grid;gap:2px}
 .price{display:flex;align-items:baseline;gap:4px;flex-wrap:wrap;overflow-wrap:anywhere}
 .price strong{font-weight:640;font-size:22px;line-height:1.24;font-variant-numeric:tabular-nums}
 .announced{white-space:nowrap}
 .graph{grid-area:plot;display:grid;grid-template-columns:5.5em minmax(0,1fr);gap:5px 9px;border-left:1px solid var(--rule);padding:0 6px 0 6px;align-items:stretch}
 .scale{display:flex;flex-direction:column;justify-content:space-between;margin:-5px 0}
 .scale button{font-size:12px;height:25px;line-height:16px;padding:2px;text-align:right;color:var(--quiet);overflow-wrap:anywhere}
 .scale button:only-child{margin-block:auto}
 .plot{height:clamp(88px,13cqi,150px);position:relative;color:var(--line);background:linear-gradient(to bottom,transparent calc(6% - .5px),var(--rule) calc(6% - .5px) calc(6% + .5px),transparent calc(6% + .5px) calc(94% - .5px),var(--rule) calc(94% - .5px) calc(94% + .5px),transparent calc(94% + .5px))}
 .plot svg{width:100%;height:100%;display:block}
 .cursor{position:absolute;inset-block:0;display:block;width:0;border-left:1px dashed currentColor}
 .dot{display:block;position:absolute;transform:translate(-50%,-50%);width:5px;height:5px;border-radius:50%;background:currentColor}
 .selected{width:9px;height:9px;border:1.5px solid var(--bg);box-shadow:0 0 0 1px currentColor;left:-.5px}
 .seek{appearance:none;position:absolute;inset:-2px -6px;width:calc(100% + 12px);height:calc(100% + 4px);margin:0;padding:0;border:none;cursor:crosshair;opacity:0}
 .seek::-webkit-slider-thumb{appearance:none;width:12px;height:100%}
 .plot:has(:focus-visible){outline:2px solid var(--ink);outline-offset:2px}
 .ticks{position:relative;grid-column:2;height:16px;font-variant-numeric:tabular-nums}
 .ticks span{position:absolute;white-space:nowrap}
 .ticks .end{transform:translateX(-100%)}
 .ticks .middle{transform:translateX(-50%)}
 @container detail (max-width:559px){
  .lane{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"id quote" "plot plot";gap:9px 12px;padding:9px 0 11px}
  .identity,.quote{align-self:center}
  .quote{text-align:right}
  .price{justify-content:flex-end}
  .price strong{font-size:19px}
  .symbol{font-size:11px}
  .graph{padding:0 6px 0 0;border:0;grid-template-columns:4.3em minmax(0,1fr)}
  .plot{height:clamp(68px,19cqi,91px)}
 }
 @container detail (max-width:335px){
  .guide,.scale button{font-size:11px}
  .key{gap:3px 8px}
  .time button{width:25px}
  .quote{max-width:124px}
  .graph{column-gap:6px}
 }
 @container detail (max-width:287px){
  .lane{grid-template-columns:minmax(0,1fr);grid-template-areas:"id" "quote" "plot";row-gap:6px}
  .identity{display:flex;gap:1px 8px;align-items:baseline;flex-wrap:wrap}
  .quote{display:flex;gap:3px 7px;flex-wrap:wrap;align-items:baseline;justify-content:space-between;max-width:none}
  .ticks .middle{display:none}
  .price strong{font-size:17px}
  .guide{gap:1px 4px}
  .views button{font-size:12px}
 }
`
