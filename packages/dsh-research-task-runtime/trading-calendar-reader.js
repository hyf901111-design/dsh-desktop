// Calendar cells are observations, including closures. Never infer a missing
// day from its weekday, or synthesize the previous session over a data gap.
import {installTableReader,tableReaderControls} from './source-table-reader.js'

function isoDay(value){
 if(typeof value!=='string'&&!Number.isSafeInteger(value))return
 const day=String(value).replace(/^(\d{4})(\d\d)(\d\d)$/u,'$1-$2-$3')
 if(!/^(?:19|20|21)\d\d-\d\d-\d\d$/u.test(day))return
 const time=Date.parse(day)
 if(Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===day)return day
}

export function tradingCalendar(html,encoded,model){
 const {data,reading}=model
 if(data.rowLinks||data.exploration||data.version!==1||
    html.includes('data-reading-composition=')||
    !(model.templateId==='market.table'&&data.type==='market'&&data.variant==='table'||
      model.templateId==='table'&&data.type==='table'))return html
 if(reading&&!(reading.first==='composed'&&reading.rows?.length===1&&reading.rows[0]==='matrix'))return html
 if(!Array.isArray(data.sources)||!data.sources.some(s=>/tushare.*trade_cal/iu.test(s?.label)))return html
 const {columns,rows}=data
 if(!Array.isArray(columns)||!Array.isArray(rows)||rows.length<6||rows.length>366)return html
 const fields=columns.map(c=>typeof c==='string'?c.trim().toLowerCase():'')
 const find=labels=>fields.findIndex(c=>labels.includes(c))
 const date=find(['cal_date','日期','日历日期']),status=find(['is_open','是否开市','开市状态'])
 const prev=find(['pretrade_date','上一交易日','前一交易日']),venue=find(['exchange','交易所'])
 if(date<0||status<0||prev<0||columns.length!==(venue<0?3:4))return html
 const days=[],used=new Set()
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==columns.length)return html
  if(venue>=0&&(row[venue]!==rows[0][venue]||!/^[A-Z]{2,10}$/u.test(row[venue])))return html
  const day=isoDay(row[date]),previous=isoDay(row[prev])
  const open=[1,'1','开市'].includes(row[status])
  if(!day||!previous||previous>=day||used.has(day)||!open&&![0,'0','休市'].includes(row[status]))return html
  used.add(day)
  days.push({day,previous,open})
 }
 days.sort((a,b)=>a.day.localeCompare(b.day))
 // A year of scattered dates or isolated trading sessions without any
 // closed days is more legible as a table than a set of near-empty months.
 if(!days.some(d=>d.open)||!days.some(d=>!d.open)||
    Date.parse(days.at(-1).day)-Date.parse(days[0].day)>days.length*2*86400000)return html
 return installTableReader(html,encoded,{days,date},mount,tableReaderControls+calendarStyle)
}

function mount({days,date},style){
 const body=document.body,pane=body.querySelector(':scope > .market-table-wrap'),toolbar=body.querySelector(':scope > .terminal-table-toolbar')
 if(!pane||!toolbar||body.hasAttribute('data-period-view')||body.querySelector('[data-reading-composition]'))return
 const records=Array.from(pane.querySelectorAll('tbody tr'))
 const {rows}=JSON.parse(document.getElementById('sherlock-template-data').textContent).data
 if(records.length!==rows.length||records.some((r,i)=>r.cells.length!==rows[i].length||
   [...r.cells].some((td,j)=>td.textContent!==String(rows[i][j]))))return
 const host=document.createElement('section')
 host.dataset.periodReader=''
 host.dataset.datedReader='trading-calendar'
 host.dataset.workbenchViewKey='trading-calendar'
 const root=host.attachShadow({mode:'open'})
 function el(parent,tag,cls,value,attrs={}){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(value!==undefined)node.textContent=value
  if(tag==='button')node.type='button'
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v)
  parent.append(node)
  return node
 }
 const en=document.documentElement.lang.startsWith('en'),t=(zh,eng)=>en?eng:zh
 const stateText=d=>d.open?t('开市','Open'):t('休市','Closed')
 const dow=day=>(new Date(day).getUTCDay()+6)%7
 const week=en?['Mo','Tu','We','Th','Fr','Sa','Su']:Array.from('一二三四五六日')
 const months=[...new Set(days.map(d=>d.day.slice(0,7)))]
 const byDate=new Map(days.map((d,i)=>[d.day,i]))
 const rowDay=row=>row.cells[date]?.textContent?.replace(/^(\d{4})(\d\d)(\d\d)$/u,'$1-$2-$3')
 const byRow=new Map(records.map(row=>[rowDay(row),row]))
 const monthOf=i=>days[i].day.slice(0,7)
 const monthName=m=>en?m:m.slice(0,4)+' 年 '+Number(m.slice(5))+' 月'
 let index=days.length-1,source=false,drawn='',cells=new Map()
 el(root,'style','',style)
 const bar=el(root,'div','bar')
 const tabs=el(bar,'div','views',undefined,{role:'tablist','aria-label':t('交易日历视图','Trading calendar views')})
 const modes=[t('日历','Calendar'),t('原表','Table')].map((v,i)=>{
  const b=el(tabs,'button','',v,{role:'tab',id:'mode-'+i})
  b.addEventListener('click',()=>choose(index,i===1))
  b.addEventListener('keydown',e=>{
   const to={ArrowLeft:1-i,ArrowRight:1-i,Home:0,End:1}[e.key]
   if(!Number.isInteger(to))return
   e.preventDefault();choose(index,to===1);modes[to].focus()
  })
  return b
 })
 const time=el(bar,'div','time')
 const previous=el(time,'button','',undefined,{'aria-label':t('上个月','Previous month')})
 const picker=el(time,months.length>1?'select':'span','month',undefined,{'aria-label':t('月份','Month')})
 const next=el(time,'button','next',undefined,{'aria-label':t('下个月','Next month')})
 if(months.length===1){
  previous.hidden=next.hidden=true
  picker.textContent=monthName(months[0])
 }else{
  for(const m of months)el(picker,'option','',monthName(m),{value:m})
  const move=m=>{const i=days.findLastIndex(d=>d.day.startsWith(m));if(i>=0)choose(i)}
  picker.addEventListener('change',()=>move(picker.value))
  previous.addEventListener('click',()=>move(months[months.indexOf(picker.value)-1]))
  next.addEventListener('click',()=>move(months[months.indexOf(picker.value)+1]))
 }
 const panel=el(root,'div','panel',undefined,{role:'tabpanel',id:'month-data','aria-labelledby':'mode-0'})
 modes[0].setAttribute('aria-controls',panel.id)
 const summary=el(panel,'div','totals')
 const weekdays=el(panel,'div','week',undefined,{'aria-hidden':'true'})
 week.forEach(w=>el(weekdays,'span','',w))
 const grid=el(panel,'div','days',undefined,{role:'group'})
 const detail=el(panel,'div','detail',undefined,{'aria-live':'polite'})
 const focus=el(detail,'div','selected')
 const back=el(detail,'div','session prior')
 el(back,'span','',t('上一交易日','Previous session'))
 const link=el(back,'button')
 link.addEventListener('click',()=>{const i=byDate.get(days[index].previous);if(i!==undefined){choose(i);cells.get(i)?.focus({preventScroll:true})}})
 const forward=el(detail,'div','session following')
 el(forward,'span','',t('下一交易日','Next session'))
 const later=el(forward,'button')
 // The next scheduled session must be in the same returned series.
 // Check the full chain, including holidays. Never jump across a gap.
 function following(index){
  const prior=days[index].open?days[index].day:days[index].previous
  for(let i=index+1;i<days.length;i++){
   if(Date.parse(days[i].day)-Date.parse(days[i-1].day)!==86400000||days[i].previous!==prior)return
   if(days[i].open)return i
  }
 }
 later.addEventListener('click',()=>{
  const i=following(index)
  if(i!==undefined){choose(i);cells.get(i)?.focus({preventScroll:true})}
 })
 function month(m){
  if(drawn===m)return
  drawn=m
  cells.clear()
  const visible=days.filter(d=>d.day.startsWith(m)),opens=visible.filter(d=>d.open).length
  summary.replaceChildren()
  for(const [label,count] of [[t('开市','Open'),opens],[t('休市','Closed'),visible.length-opens]]){
   const total=el(summary,'span','',label)
   el(total,'b','',String(count))
   if(!en)total.append('天')
  }
  const first=visible[0].day,last=visible.at(-1).day
  el(summary,'span','range',first.slice(5)+' – '+last.slice(5))
  grid.setAttribute('aria-label',monthName(m))
  grid.replaceChildren()
  const start=Date.parse(first)-dow(first)*86400000
  const end=Date.parse(last)+(6-dow(last))*86400000
  const weeks=((end-start)/86400000+1)/7
  grid.style.setProperty('--weeks',String(weeks))
  panel.classList.toggle('split',weeks>=3)
  for(let at=start;at<=end;at+=86400000){
   const day=new Date(at).toISOString().slice(0,10),i=byDate.get(day)
   if(i===undefined||monthOf(i)!==m){
    el(grid,'span','empty',undefined,{'aria-hidden':'true'})
    continue
   }
   const d=days[i],label=day+' · '+stateText(d)
   const b=el(grid,'button',d.open?'open':'closed',String(Number(day.slice(-2))),{'aria-label':label,title:label})
   b.addEventListener('click',()=>choose(i))
   b.addEventListener('keydown',e=>{
    const to={ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:byDate.get(new Date(at-7*86400000).toISOString().slice(0,10)),
     ArrowDown:byDate.get(new Date(at+7*86400000).toISOString().slice(0,10)),Home:0,End:days.length-1}[e.key]
    if(!Number.isInteger(to)||!days[to])return
    e.preventDefault();choose(to);cells.get(to)?.focus({preventScroll:true})
   })
   cells.set(i,b)
  }
 }
 function choose(i,raw=false,notify=true){
  if(!Number.isInteger(i)||!days[i])return
  const entered=raw&&!source
  index=i;source=raw
  const d=days[i],m=monthOf(i)
  body.dataset.periodView=raw?'source':'values'
  time.hidden=panel.hidden=raw
  modes.forEach((b,j)=>{
   b.tabIndex=Number(raw)===j?0:-1
   b.setAttribute('aria-selected',String(b.tabIndex===0))
  })
  // Follow an explicit switch only within the visible source page.
  // Preserve the user's filter, sort and pagination when it excludes a date.
  if(entered&&notify){
   const target=byRow.get(d.day)
   if(target&&!target.hidden){
    if(target.getAttribute('aria-selected')!=='true')target.click()
    const offset=target.getBoundingClientRect().top-pane.getBoundingClientRect().top
    const header=pane.querySelector('thead')?.offsetHeight||0
    if(offset<header||offset+target.offsetHeight>pane.clientHeight)pane.scrollTop+=offset-header
   }
  }
  if(!raw){
   month(m)
   if(months.length>1)picker.value=m
   previous.disabled=months[0]===m;next.disabled=months.at(-1)===m
   for(const [key,b] of cells){
    b.tabIndex=key===i?0:-1
    b.setAttribute('aria-pressed',String(key===i))
   }
   focus.replaceChildren()
   el(focus,'span','',d.day+' '+t('周','')+week[dow(d.day)])
   el(focus,'b','',stateText(d))
   link.textContent=d.previous
   link.disabled=!byDate.has(d.previous)
   link.setAttribute('aria-label',t('上一交易日 ','Previous session ')+d.previous)
   const nextDay=days[following(i)]?.day
   later.textContent=nextDay??t('样本未覆盖','Not covered')
   later.disabled=!nextDay
   later.toggleAttribute('data-missing',!nextDay)
   later.setAttribute('aria-label',t('下一交易日 ','Next session ')+(nextDay??t('当前记录未覆盖','Outside reported dates')))
  }
  host.dataset.workbenchChartView=JSON.stringify({day:d.day,source:raw})
  if(notify)host.dispatchEvent(new Event('input',{bubbles:true}))
 }
 // A clicked source row can be sorted or filtered. Read its literal day.
 function inspect(event){
  const row=event.target.closest('tbody tr')
  if(!source||!row)return
  const i=byDate.get(rowDay(row))
  if(i!==undefined&&i!==index)choose(i,true)
 }
 pane.addEventListener('click',inspect)
 pane.addEventListener('focusin',inspect)
 host.addEventListener('sherlock-chart-restore',event=>{
  const saved=event.detail
  if(event.target===host&&typeof saved?.source==='boolean'&&byDate.has(saved.day))choose(byDate.get(saved.day),saved.source,false)
 })
 body.append(host)
 choose(index,false,false)
}

const calendarStyle=`
 .views{margin-inline-start:-6px}
 .month{font-size:12px;font-weight:550;line-height:24px;font-variant-numeric:tabular-nums}
 .panel{display:flex;flex:1 0 auto;flex-direction:column}
 .totals,.totals span,.session,.selected{display:flex;align-items:center}
 .totals{gap:4px 14px;padding:9px 0 10px;flex-wrap:wrap}
 .totals,.detail{font-size:12px;color:var(--quiet)}
 .totals span{gap:5px}
 .range{margin-inline-start:auto}
 .totals b,.selected b{font-weight:620;color:var(--sherlock-text);font-size:13px}
 .week,.days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
 .week{font-size:11px;text-align:center;color:var(--quiet);padding:6px 0;background:var(--sherlock-surface-muted)}
 .days{margin-block:6px 10px;flex:1 0 auto;grid-auto-rows:minmax(auto,1fr);max-height:calc(var(--weeks)*56px - 4px)}
 .days>*{min-height:clamp(32px,9cqi,42px)}
 .days button{position:relative;display:grid;place-items:center;padding:0;height:auto;border-radius:3px;font-weight:540}
 .days .closed{background:color-mix(in srgb,var(--quiet) 7%,transparent);color:var(--quiet)}
 .days .closed::after,.totals span:nth-child(2)::before{content:'';display:block;width:10px;height:2px;background:currentColor;opacity:.7}
 .days .closed::after{position:absolute;bottom:3px}
 .days button:hover{background:var(--wash);color:var(--ink)}
 .days button[aria-pressed=true]{background:color-mix(in srgb,var(--ink) 12%,transparent);color:var(--ink);box-shadow:inset 0 0 0 1px currentColor;font-weight:650}
 .detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:1px solid var(--rule);padding-block:9px 0;row-gap:8px;align-content:start}
 .selected{grid-column:1/-1;gap:8px;justify-content:space-between}
 .selected span{font-weight:570;color:var(--sherlock-text);font-size:13px}
 .selected b{font-weight:540;color:var(--quiet)}
 .session{gap:2px 8px;flex-wrap:wrap;align-items:baseline;justify-content:space-between}
 .prior{padding-inline-end:12px;border-right:1px solid var(--rule)}
 .following{padding-inline-start:12px}
 .session button{padding:1px 4px;color:var(--ink);font-weight:560;min-height:26px;line-height:20px;height:auto;margin-inline:-4px}
 .session button:disabled{opacity:1;color:var(--sherlock-text)}
 .session button[data-missing]{color:var(--quiet);font-weight:400}
 @container detail (max-width:398px){
  .session{flex-direction:column;align-items:flex-start;gap:0}
  .following{align-items:flex-end}
  .session:lang(en){font-size:11px}
  .totals{column-gap:10px}.week,.days{gap:2px}
 }
 @container detail (min-width:620px){
  .panel.split{display:grid;grid-template-columns:minmax(0,1fr) clamp(204px,29%,292px);grid-template-rows:auto auto 1fr;column-gap:18px}
  .split .totals{grid-column:1/-1}
  .split .detail{grid-column:2;grid-row:2/4;grid-template-columns:1fr;border:0;border-left:1px solid var(--rule);padding:0 0 0 18px;gap:7px}
  .split .days{margin-bottom:0}
  .split .selected{flex-direction:column;align-items:flex-start;gap:2px;padding-block:2px 10px;border-bottom:1px solid var(--rule);margin-block-end:2px}
  .split .selected span{font-size:17px;line-height:1.45}
  .split .session{padding:0;border:0}
  .split .session:lang(en){font-size:11px}
  .split .session button{font-size:13px;min-height:31px}
  .split .days button:nth-child(7n+8){--start:0}
  .split .days button:nth-child(7n){--end:0}
  .split .days button:nth-child(n+8)::before{content:'';position:absolute;top:-2px;inset-inline:var(--start,-2px) var(--end,-2px);height:1px;background:color-mix(in srgb,var(--rule) 70%,transparent)}
  .split .days button{font-size:14px}
 }
`
