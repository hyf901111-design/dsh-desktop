// A wide quote table may spend its entire first screen on date, symbol
// and name. Offer a session view only for unambiguous provider records.
// Keep every field, unit, precision and row in the original sortable table.
import {installTableReader,tableReaderControls} from './source-table-reader.js'

function quotePlan(model){
 const {data,reading,templateId}=model
 if(data.version!==1||data.rowLinks||data.exploration||
    !(templateId==='table'&&data.type==='table'||
      templateId==='market.table'&&data.type==='market'&&data.variant==='table'))return
 if(reading&&!(reading.rows?.length===1&&reading.rows[0]==='matrix'))return
 const {columns,rows,sources}=data
 if(!Array.isArray(sources)||!sources.some(s=>/tushare.*\b(?:fund_daily|daily)\b/iu.test(s?.label))||
    !Array.isArray(columns)||!Array.isArray(rows)||rows.length<4||rows.length>1200)return
 const names=columns.map(c=>typeof c==='string'?c.normalize('NFKC').replace(/\s/gu,''):'')
 if(names.includes('')||new Set(names).size!==names.length)return
 const field=re=>names.findIndex(c=>re.test(c))
 const day=field(/^(?:交易日[期]?|日期|trade_date)$/u)
 const code=field(/^(?:(?:证券|股票|基金)?代码|ts_code)$/u)
 const name=field(/^(?:证券|股票|基金)?(?:名称|简称)$/u)
 const close=field(/^收盘价?\(元\)$/u),change=field(/^涨跌幅\(%\)$/u)
 const yi=names.indexOf('成交额(亿元)')
 const amount=yi>=0?yi:field(/^成交额\(千元(?:,原始)?\)$/u)
 if(Math.min(day,code,name,close,change,amount)<0)return
 const days=new Map(),codes=new Map()
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==columns.length)return
  const d=row[day],id=row[code],caption=row[name]
  if(typeof d!=='string'||!/^20\d\d-\d\d-\d\d$/u.test(d)||!Number.isFinite(Date.parse(d))||
     new Date(d).toISOString().slice(0,10)!==d||
     typeof id!=='string'||!/^\d{6}\.(?:SH|SZ|BJ)$/u.test(id)||
     typeof caption!=='string'||!caption.trim()||caption.length>40||
     codes.has(id)&&codes.get(id)!==caption||
     ![close,change,amount].every(i=>Number.isFinite(row[i])&&String(row[i]).length<=15)||
     row[close]<=0||row[amount]<0)return
  codes.set(id,caption)
  if(!days.has(d))days.set(d,new Set())
  if(days.get(d).has(id))return
  days.get(d).add(id)
 }
 // Never draw a bar for a missing report or imply identical coverage.
 if(codes.size<2||codes.size>16||days.size<2||days.size>60||days.size*codes.size!==rows.length)return
 return {day,code,name,close,change,amount,unit:yi>=0?'亿元':'千元',rawFirst:reading?.first==='original'}
}

export function dailyQuotes(html,encoded,model){
 if(html.includes('data-reading-composition='))return html
 const plan=quotePlan(model)
 if(!plan)return html
 return installTableReader(html,encoded,plan,mount,tableReaderControls+style)
}
function mount({day,code,name,amount,change,close,unit,rawFirst},style){
 const body=document.body,pane=body.querySelector(':scope > .market-table-wrap'),toolbar=body.querySelector(':scope > .terminal-table-toolbar')
 if(!pane||!toolbar||body.hasAttribute('data-period-view')||body.querySelector('[data-reading-composition]'))return
 const records=Array.from(pane.querySelectorAll('tbody tr'))
 const {rows}=JSON.parse(document.getElementById('sherlock-template-data').textContent).data
 if(records.length!==rows.length||records.some((r,i)=>r.cells.length!==rows[i].length||
   [...r.cells].some((td,j)=>td.textContent!==String(rows[i][j]))))return
 const host=document.createElement('section')
 host.dataset.periodReader=''
 host.dataset.datedReader='daily-quotes'
 host.dataset.workbenchViewKey='daily-quotes'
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
 const days=[...new Set(rows.map(r=>r[day]))].sort()
 const byDay=new Map(days.map(d=>[d,rows.filter(r=>r[day]===d)]))
 // Row references survive sorting. No row index after sorting is an ID.
 const entries=new Map(records.map((tr,i)=>[tr,rows[i]]))
 const money=t(unit,unit==='亿元'?'CNY 100m':'CNY 1k')
 const labels=[t('证券简称','Security'),t('收盘 元','Close CNY'),t('涨跌幅 %','Move %'),t('成交额 ','Value ')+money]
 const pairs=['close','change','amount']
 const valid=(d,id)=>byDay.get(d)?.some(r=>r[code]===id)
 let manual=false,current=days.at(-1),security=byDay.get(current)[0][code],source=false
 el(root,'style','',style)
 const bar=el(root,'div','bar')
 const views=el(bar,'div','views',undefined,{role:'tablist','aria-label':t('日线明细视图','Daily quote views')})
 const tabs=[t('按日','Daily'),t('原表','Table')].map((v,i)=>{
  const b=el(views,'button','',v,{role:'tab',id:'view-'+i})
  b.addEventListener('click',()=>show(current,security,i===1))
  b.addEventListener('keydown',e=>{
   const to={ArrowLeft:1-i,ArrowRight:1-i,Home:0,End:1}[e.key]
   if(!Number.isInteger(to))return
   e.preventDefault();show(current,security,to===1);tabs[to].focus()
  })
  return b
 })
 const time=el(bar,'div','time')
 const prev=el(time,'button','',undefined,{'aria-label':t('上个交易日','Previous trading day')})
 const sel=el(time,'select','',undefined,{'aria-label':t('交易日','Trading day')})
 for(const d of days)el(sel,'option','',d,{value:d})
 const next=el(time,'button','next',undefined,{'aria-label':t('下个交易日','Next trading day')})
 prev.onclick=()=>show(days[days.indexOf(current)-1],security)
 next.onclick=()=>show(days[days.indexOf(current)+1],security)
 sel.onchange=()=>show(sel.value,security)
 const panel=el(root,'div','panel',undefined,{role:'tabpanel',id:'by-day','aria-labelledby':tabs[0].id})
 tabs[0].setAttribute('aria-controls',panel.id)
 const fields=el(panel,'div','fields',undefined,{'aria-hidden':'true'})
 for(const label of labels)el(fields,'span','',label)
 const list=el(panel,'div','quotes')
 const history=el(panel,'div','history')
 const heading=el(history,'div','caption')
 const title=el(heading,'span','')
 const point=el(heading,'span','',undefined,{'aria-live':'polite'})
 const plot=el(history,'div','plot',undefined,{role:'group','aria-label':labels[3]})
 const axis=el(history,'div','axis')
 el(axis,'span','',days[0])
 el(axis,'span','',days.at(-1))
 function paint(){
  const values=byDay.get(current)
  sel.value=current
  prev.disabled=current===days[0];next.disabled=current===days.at(-1)
  list.replaceChildren()
  values.forEach(r=>{
   const metrics=[r[close],r[change],r[amount]]
   const label=r[name]+' '+r[code]+' · '+metrics.map((v,i)=>labels[i+1]+' '+v).join(' · ')
   const b=el(list,'button','quote',undefined,{'aria-label':label,'aria-pressed':r[code]===security})
   const id=el(b,'span','id')
   el(id,'b','name',r[name])
   el(id,'span','code',r[code])
   metrics.forEach((v,i)=>{
    const m=el(b,'span','metric')
    el(m,'span','key',labels[i+1])
    const val=el(m,'span',pairs[i],v)
    if(i===1)val.classList.add(v<0?'down':v>0?'up':'even')
   })
   b.onclick=()=>{show(current,r[code]);list.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
  })
  const series=days.map(d=>byDay.get(d).find(r=>r[code]===security))
  const max=Math.max(...series.map(r=>r[amount]))
  title.textContent=series[0][name]+' · '+labels[3]
  const inspect=i=>point.textContent=days[i].slice(5)+'  '+series[i][amount]
  inspect(days.indexOf(current))
  plot.replaceChildren()
  series.forEach((r,i)=>{
   const d=days[i],label=d+' · '+r[amount]+' '+money
   const b=el(plot,'button','',undefined,{'aria-pressed':d===current,'aria-label':label,tabindex:d===current?0:-1})
   const block=el(b,'span','volume')
   block.style.height=(max?r[amount]/max*100:0)+'%'
   b.onpointerenter=b.onfocus=()=>inspect(i)
   b.onpointerleave=b.onblur=()=>inspect(days.indexOf(current))
   const visit=j=>{
    if(!days[j])return
    show(days[j],security)
    plot.children[j].focus({preventScroll:true})
   }
   b.onclick=()=>visit(i)
   b.onkeydown=e=>{
    const j={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:days.length-1}[e.key]
    if(Number.isInteger(j)){e.preventDefault();visit(j)}
   }
  })
 }
 function locate(){
  const i=rows.indexOf(byDay.get(current).find(r=>r[code]===security))
  const row=records[i]
  if(row.hidden&&!toolbar.querySelector('[data-market-search]')?.value){
   const pages=body.querySelectorAll('.terminal-table-pagination select')
   const size=Number(pages[0]?.value)
   const page=Math.floor(row.sectionRowIndex/size)
   if(size>0&&pages[1]?.options[page]?.value===String(page)){
    pages[1].value=String(page)
    pages[1].dispatchEvent(new Event('change',{bubbles:true}))
   }
  }
  // A user filter takes precedence. Do not clear it to reveal a quote.
  if(row.hidden)return
  if(row.getAttribute('aria-selected')!=='true')row.click()
  const offset=row.getBoundingClientRect().top-pane.getBoundingClientRect().top
  const header=pane.querySelector('thead')?.offsetHeight||0
  if(offset<header||offset+row.offsetHeight>pane.clientHeight)pane.scrollTop+=offset-header
 }
 function show(d,id,raw=false,notify=true){
  if(!valid(d,id))return
  const entering=!source&&raw
  if(notify)manual=true
  current=d;security=id;source=raw
  body.dataset.periodView=raw?'source':'values'
  time.hidden=panel.hidden=raw
  tabs.forEach((tab,i)=>{
   tab.tabIndex=i===Number(raw)?0:-1
   tab.setAttribute('aria-selected',String(tab.tabIndex===0))
  })
  if(!raw)paint()
  else if(entering&&notify)locate()
  host.dataset.workbenchChartView=JSON.stringify({day:d,code:id,source:raw})
  if(notify)host.dispatchEvent(new Event('input',{bubbles:true}))
 }
 function follow(event){
  if(!source)return
  const row=entries.get(event.target.closest('tbody tr'))
  if(row&&(row[day]!==current||row[code]!==security))show(row[day],row[code],true)
 }
 pane.addEventListener('click',follow)
 pane.addEventListener('focusin',follow)
 host.addEventListener('sherlock-chart-restore',event=>{
  const s=event.detail
  if(event.target===host&&typeof s?.source==='boolean'&&valid(s.day,s.code)){
   manual=true
   show(s.day,s.code,s.source,false)
  }
 })
 body.append(host)
 // Respect original order on roomy cards. A hidden table has no
 // geometry. Measure it before hiding it and retry on a wider card.
 // Never switch after an explicit choice, sort, search or page change.
 const table=pane.querySelector('table')
 let measured=0,minimum=0
 function fit(){
  const width=host.clientWidth
  if(manual||!width||width===measured)return
  measured=width
  let raw=false
  if(rawFirst&&width>=minimum-1){
   body.dataset.periodView='source'
   // Test the same compact width on both sides of the breakpoint.
   // Depending on whether the previous size paged the table, the
   // reader may have reduced insets or a multi-page width applied.
   const paged=pane.hasAttribute('data-reader-sets')
   const compact=pane.hasAttribute('data-reader-compact')
   if(paged)pane.removeAttribute('data-reader-sets')
   if(!compact&&!table.querySelector('colgroup')&&rows[0].length<=32)
    pane.setAttribute('data-reader-compact','')
   const all=table.scrollWidth
   raw=all<=pane.clientWidth+1
   if(!raw)minimum=all
   if(!compact)pane.removeAttribute('data-reader-compact')
   if(paged)pane.setAttribute('data-reader-sets','')
  }
  if(!host.dataset.workbenchChartView||raw!==source)show(current,security,raw,false)
  else body.dataset.periodView=raw?'source':'values'
 }
 for(const node of [pane,toolbar,body.querySelector('.terminal-table-pagination')]){
  const claim=()=>{if(source)manual=true}
  node?.addEventListener('pointerdown',claim)
  node?.addEventListener('keydown',claim)
  node?.addEventListener('change',claim)
  node?.addEventListener('input',claim)
 }
 fit()
 // A fallback font can leave an overestimated minimum on a narrow card.
 document.fonts?.ready.then(()=>{minimum=measured=0;fit()})
 new ResizeObserver(fit).observe(host)
}
const style=`
 .views button:first-child{padding-left:1px;min-width:34px}
 .time select{font-size:12px;font-variant-numeric:tabular-nums}
 .fields,.quote{display:grid;grid-template-columns:minmax(110px,1.6fr) minmax(66px,.85fr) minmax(76px,.92fr) minmax(114px,1.38fr);
  align-items:center;gap:4px 10px;text-align:right;padding:8px}
 .fields,.code,.key,.caption,.axis{font-size:11px;color:var(--quiet)}
 .fields,.quote{border-bottom:1px solid var(--rule)}
 .quote{width:100%;height:auto;border-radius:0;line-height:1.45;overflow-wrap:anywhere}
 .quote[aria-pressed=true]{background:var(--wash);box-shadow:inset 2px 0 var(--ink)}
 .id,.fields>span:first-child{text-align:left}
 .name{font-weight:600}
 .code{display:block;padding-top:2px}
 .metric{font-weight:520}
 .metric .key{display:none;font-weight:400}
 .up{color:color-mix(in srgb,var(--sherlock-price-up,var(--sherlock-market-positive,#d32f34)) 64%,var(--sherlock-text))}
 .down{color:color-mix(in srgb,var(--sherlock-price-down,var(--sherlock-market-negative,#00825c)) 64%,var(--sherlock-text))}
 .history{margin-top:10px}
 .caption,.axis{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 10px}
 .caption{font-size:12px;overflow-wrap:anywhere}
 .caption span:last-child{font-weight:540;color:var(--sherlock-text);margin-inline-start:auto;white-space:pre}
 .plot{display:flex;height:clamp(54px,12cqi,88px);margin:5px 0 3px;border-bottom:1px solid var(--rule)}
 .plot button{flex:1;display:flex;align-items:flex-end;justify-content:center;border-radius:0;height:100%;padding:0}
 .volume{width:68%;max-width:36px;background:color-mix(in srgb,var(--ink) 74%,var(--bg));border-radius:2px 2px 0 0}
 .plot :is([aria-pressed=true],:hover) .volume{background:color-mix(in srgb,var(--ink) 60%,var(--sherlock-text))}
 .plot [aria-pressed=true]{box-shadow:0 2px 0 -0.2px var(--sherlock-text)}
 @container detail (max-width:465px){
  .fields{display:none}
  .quote{grid-template-columns:minmax(0,.82fr) minmax(0,1fr) minmax(0,1.45fr);padding:9px 6px;gap:6px}
  .id{display:flex;flex-wrap:wrap;align-items:baseline;grid-column:1/-1;gap:1px 8px}
  .code{margin-inline-start:auto;padding:0}
  .metric{display:grid;align-items:baseline;gap:2px}
  .metric .key{display:block}
  .metric:nth-child(2){text-align:left}
 }
 @container detail (max-width:268px){
  .quote{grid-template-columns:1fr 1fr}
  .metric:last-child{grid-column:1/-1;display:flex;justify-content:space-between;border-top:1px dotted var(--rule);padding-top:4px}
  .time button{width:24px}
 }
`
