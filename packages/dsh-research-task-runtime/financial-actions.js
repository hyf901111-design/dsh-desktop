// Latest Figma Dividend Payment 1917:348283 / Stock Splits 1917:348906.
// Event status and dates come from the source, never from the device clock.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const text=(v,max=2000)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
const finite=v=>typeof v==='number'&&Number.isFinite(v)
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
const url=v=>{try{const p=new URL(v);return ['http:','https:'].includes(p.protocol)&&!p.username&&!p.password}catch{return false}}
const encode=v=>JSON.stringify(v).replace(/</g,'\\u003c')
export const FINANCIAL_ACTION_VARIANTS=Object.freeze(['dividends','stock-splits'])
export const FINANCIAL_ACTION_FIELDS=Object.freeze({
 dividends:'"period":"来源查询期间与范围","events":[{"id":"唯一来源事件id","symbol":"证券代码","name":"公司名称","exDate":"YYYY-MM-DD除息日","recordDate":"YYYY-MM-DD登记日"或null,"paymentDate":"YYYY-MM-DD支付日"或null,"declaredDate":"YYYY-MM-DD公告日"或null,"amount":非负每股原金额或null,"adjustedAmount":非负复权每股金额或null,"currency":"CNY等3位原币种","frequency":"原频率，如季度/特别分红","status":"paid/planned/cancelled","adjustmentBasis":"调整后金额的原复权口径或未提供说明","missing":"任何null字段的来源缺失说明","link":"可选已核验http(s)公告链接"}]；0–400条，空列表须emptyReason说明来源确认无记录；paid须有支付日，公告计划与已支付不混淆；0保留，不把未知日期和金额补0，不根据当前时间推断已支付，不混算币种',
 'stock-splits':'"period":"来源查询期间与范围","events":[{"id":"唯一来源事件id","symbol":"证券代码","name":"公司名称","date":"YYYY-MM-DD执行或计划日","from":正数拆分前股数或null,"to":正数拆分后股数或null,"announcedDate":"YYYY-MM-DD公告日"或null,"status":"executed/planned/cancelled","priceBasis":"关联价格序列的原复权口径或来源未提供说明","missing":"任何null字段的来源缺失说明","link":"可选已核验http(s)公告链接"}]；0–400条，空列表须emptyReason说明来源确认无记录；比例方向为from旧股对应to新股，保留原数值，拆股合股不倒置；执行状态由来源给出，不根据设备日期推断，不用比值自行复权行情'
})
export const FINANCIAL_ACTION_GUIDANCE=' 分红事件用market.dividends，拆股/合股记录用market.stock-splits；首次同次附完整来源artifact，不输出HTML。'+FINANCIAL_ACTION_VARIANTS.map(v=>v+'：'+FINANCIAL_ACTION_FIELDS[v]).join('。')
export function inferFinancialActionVariant(value=''){
 if(/分红记录|股息记录|分红事件|股息支付|dividends/iu.test(value))return 'dividends'
 if(/拆股|合股|stock[.-]splits/iu.test(value))return 'stock-splits'
}
export function financialActionDataIssue(s){
 if(!FINANCIAL_ACTION_VARIANTS.includes(s?.variant))return null
 if(!text(s.period)||!Array.isArray(s.events)||s.events.length>400)return 'period与events必须保留来源范围及0–400条事件'
 if(!s.events.length&&!text(s.emptyReason))return 'emptyReason必须说明来源确认无事件，不能把取数失败当无记录'
 const ids=new Set(),companies=new Map(),dividend=s.variant==='dividends'
 for(const [i,e]of s.events.entries()){
  if(!text(e?.id,120)||ids.has(e.id)||!text(e.symbol,80)||!text(e.name))return `events[${i}]必须包含唯一来源id、代码和公司名称`
  ids.add(e.id);if(companies.has(e.symbol)&&companies.get(e.symbol)!==e.name)return '同一证券代码的公司名称须一致';companies.set(e.symbol,e.name)
  if(!date(e[dividend?'exDate':'date']))return `events[${i}]必须有有效${dividend?'exDate除息日':'date执行/计划日'}`
  if(![dividend?'paid':'executed','planned','cancelled'].includes(e.status))return `events[${i}].status必须是来源确认的${dividend?'paid':'executed'}/planned/cancelled`
  const dates=dividend?['recordDate','paymentDate','declaredDate']:['announcedDate'],numbers=dividend?['amount','adjustedAmount']:['from','to']
  for(const k of dates)if(e[k]!==null&&!date(e[k]))return `events[${i}].${k}必须是有效日期或明确null`
  for(const k of numbers)if(e[k]!==null&&(!finite(e[k])||(dividend?e[k]<0:e[k]<=0)))return `events[${i}].${k}必须是${dividend?'非负原金额':'正数股数'}或明确null`
  if([...dates,...numbers].some(k=>e[k]===null)&&!text(e.missing))return `events[${i}].missing必须说明未知日期/金额/比例，不能补0`
  if(e.link!==undefined&&(!text(e.link)||!url(e.link)))return `events[${i}].link必须是已核验的安全http(s)公告地址`
  if(dividend){
   if(!/^[A-Z]{3}$/.test(e.currency)||!text(e.frequency)||!text(e.adjustmentBasis))return `events[${i}]必须保留原币种、频率及复权口径`
   if(e.status==='paid'&&e.paymentDate===null)return `events[${i}]标记已支付时必须有来源支付日`
  }else if(!text(e.priceBasis))return `events[${i}].priceBasis必须注明关联行情复权口径`
 }
 return null
}
function actionRuntime(){
 const root=document.querySelector('.corporate-actions')
 const get=k=>root.querySelector('[data-action-'+k+']')
 const company=get('company'),status=get('status'),start=get('from'),end=get('to')
 const search=get('search'),reset=get('reset'),count=get('count'),empty=get('empty'),readout=get('readout'),sort=get('sort')
 const table=root.querySelector('.corporate-action-table-wrap'),stream=get('overview'),events=get('events'),orderBy=get('order'),period=get('period')
 const tabs=[...root.querySelectorAll('[data-action-page]')]
 const buttons=new Map([...events.querySelectorAll('[data-action-item]')].map(b=>[b.dataset.actionItem,b]))
 const rows=[...table.querySelectorAll('[data-action-id]')]
 const dateLabel=period.textContent
 let descending=true,selected='',page='overview'
 const save=()=>root.dataset.workbenchChartView=JSON.stringify({company:company.value,status:status.value,start:start.value,end:end.value,search:search.value,descending,selected,page})
 const showDates=open=>{
  root.toggleAttribute('data-show-dates',open)
  period.setAttribute('aria-expanded',String(open))
 }
 const select=(id,reveal=false)=>{
  const row=id&&rows.find(r=>r.dataset.actionId===id&&!r.hidden)
  selected=row?id:''
  for(const r of rows){
   const active=r===row
   r.setAttribute('aria-selected',String(active))
   const item=buttons.get(r.dataset.actionId)
   item.setAttribute('aria-pressed',String(active))
   item.setAttribute('aria-expanded',String(active))
  }
  readout.replaceChildren()
  readout.hidden=!row
  if(row){
   const details=JSON.parse(row.dataset.actionInfo)
   if(page==='table'){
    const text=document.createElement('span')
    text.textContent=row.dataset.actionDetail
    readout.append(text)
   }else{
    const label=document.createElement('strong')
    label.textContent=details.heading
    const grid=document.createElement('dl')
    for(const [key,value] of details.fields){
     const field=document.createElement('div'),name=document.createElement('dt'),item=document.createElement('dd')
     name.textContent=key;item.textContent=value
     field.append(name,item);grid.append(field)
    }
    readout.append(label,grid)
    if(details.notice){
     const p=document.createElement('p');p.textContent=details.notice;readout.append(p)
    }
   }
   if(row.dataset.actionLink){
    const a=document.createElement('a')
    a.href=row.dataset.actionLink;a.textContent='查看原公告 ↗';a.target='_blank';a.rel='noopener noreferrer'
    readout.append(a)
   }
   const anchor=page==='overview'?buttons.get(id):table
   anchor.after(readout)
   if(reveal&&page==='overview'){
    const toolbar=root.querySelector('.action-controls')
    const header=getComputedStyle(toolbar).position==='sticky'?toolbar.offsetHeight:0
    const box=root.getBoundingClientRect(),bottom=readout.getBoundingClientRect().bottom,top=anchor.getBoundingClientRect().top
    // Keep the selected row fully visible even while its details resize
    // the surrounding workbench and the toolbar sticks to the top.
    if(bottom>box.bottom)root.scrollTop+=Math.max(0,Math.min(top-box.top-header-4,bottom-box.bottom+4))
   }
  }
  save()
 }
 const view=name=>{
  page=name==='table'?'table':'overview'
  stream.hidden=page!=='overview'
  table.hidden=page!=='table'
  tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.actionPage===page)))
  select(selected)
 }
 const apply=()=>{
  const invalid=!!(start.value&&end.value&&start.value>end.value)
  const q=search.value.trim().toLocaleLowerCase()
  for(const r of rows){
   const info=r.dataset
   r.hidden=Boolean(invalid||company.value&&info.actionSymbol!==company.value||status.value&&info.actionStatus!==status.value||
    start.value&&info.actionDate<start.value||end.value&&info.actionDate>end.value||q&&!info.actionDetail.toLocaleLowerCase().includes(q))
   buttons.get(info.actionId).hidden=r.hidden
  }
  const visible=rows.filter(r=>!r.hidden)
  const legend=root.querySelector('.action-legend')
  legend.hidden=!visible.length
  const flag=root.querySelector('[data-applied-dates]')
  flag.hidden=!(start.value||end.value)
  flag.textContent=invalid?'日期冲突':[start.value||'不限',end.value||'不限'].join(' — ')
  for(const el of [start,end]){
   el.nextElementSibling.textContent=el.value||el.getAttribute('aria-label')
   el.toggleAttribute('data-dated',!!el.value)
  }
  const range=[start.value||'不限',end.value||'不限'].join(' 至 ')
  period.textContent=(start.value||end.value)?'已选日期':dateLabel
  period.title=start.value||end.value?range:'按'+sort.textContent+'筛选'
  period.setAttribute('aria-label',period.textContent+'，'+period.title)
  start.setAttribute('aria-invalid',String(invalid));end.setAttribute('aria-invalid',String(invalid))
  reset.disabled=!(company.value||status.value||start.value||end.value||search.value||!descending)
  count.textContent=(visible.length===rows.length?'':visible.length+' / ')+rows.length+' 条'
  empty.hidden=visible.length>0
  empty.textContent=invalid?'开始日期不能晚于结束日期':rows.length?'没有符合条件的来源事件':root.dataset.emptyReason
  select(selected)
 }
 const order=()=>{
  const sorted=[...rows].sort((a,b)=>a.dataset.actionDate.localeCompare(b.dataset.actionDate)*(descending?-1:1)||a.dataset.actionId.localeCompare(b.dataset.actionId))
  sorted.forEach(r=>{r.parentElement.appendChild(r);events.appendChild(buttons.get(r.dataset.actionId))})
  sort.closest('th').setAttribute('aria-sort',descending?'descending':'ascending')
  orderBy.dataset.direction=descending?'↓':'↑'
  orderBy.setAttribute('aria-label',sort.textContent+(descending?'降序，改为升序':'升序，改为降序'))
  save()
 }
 period.addEventListener('click',()=>showDates(!root.hasAttribute('data-show-dates')))
 root.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&period.offsetWidth&&root.hasAttribute('data-show-dates')){
   event.preventDefault();showDates(false);period.focus()
  }
 })
 tabs.forEach(b=>b.addEventListener('click',()=>view(b.dataset.actionPage)))
 for(const input of [company,status,start,end])input.addEventListener('change',apply)
 for(const input of [start,end])input.addEventListener('input',apply)
 search.addEventListener('input',apply)
 reset.addEventListener('click',()=>{
  company.value=status.value=start.value=end.value=search.value='';selected='';descending=true
  showDates(false);order();apply()
 })
 for(const b of [sort,orderBy])b.addEventListener('click',()=>{descending=!descending;order();apply()})
 function jump(event,item){
  if(item.tagName==='TR'&&page!=='table')view('table')
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return
  event.preventDefault()
  const isRow=item.tagName==='TR'
  const visible=[...item.parentElement.children].filter(r=>r.tagName===item.tagName&&!r.hidden)
  const i=visible.indexOf(item)
  const next=event.key==='Home'?0:event.key==='End'?visible.length-1:Math.max(0,Math.min(visible.length-1,i+(event.key==='ArrowDown'?1:-1)))
  const target=visible[next]
  if(!target)return
  target.focus()
  select(isRow?target.dataset.actionId:target.dataset.actionItem,true)
 }
 rows.forEach(row=>{
  const id=row.dataset.actionId,b=buttons.get(id)
  row.addEventListener('click',()=>{if(page!=='table')view('table');select(id)})
  b.addEventListener('click',()=>select(selected===id?'':id,true))
  b.addEventListener('keydown',e=>jump(e,b))
  row.addEventListener('keydown',e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();select(id)}
   jump(e,row)
  })
 })
 root.addEventListener('sherlock-chart-restore',e=>{
  if(e.target!==root)return
  const v=e.detail
  if(!v||typeof v!=='object')return
  for(const [el,key]of [[company,'company'],[status,'status']])if([...el.options].some(o=>o.value===v[key]))el.value=v[key]
  for(const [el,key]of [[start,'start'],[end,'end']])if(typeof v[key]==='string'&&/^(?:\d{4}-\d{2}-\d{2})?$/.test(v[key]))el.value=v[key]
  if(typeof v.search==='string'&&v.search.length<=2000)search.value=v.search
  descending=v.descending!==false
  selected=buttons.has(v.selected)?v.selected:''
  showDates(!!(start.value||end.value))
  order();apply();view(v.page)
 })
 order();apply();view(page)
}
export const FINANCIAL_ACTION_CSS=`@layer ework-workbench{
body:is([data-sherlock-market="dividends"],[data-sherlock-market="stock-splits"]){display:flex;flex-direction:column;height:100vh!important;overflow:hidden!important}
body .corporate-actions{container:actions / inline-size;display:flex;flex-direction:column;gap:8px;font-variant-numeric:tabular-nums}
body .corporate-actions>*{flex:none;min-width:0}
body .corporate-actions [hidden]{display:none!important}
body .corporate-actions p{font-size:11px!important;line-height:16px!important;margin:0!important;color:var(--sherlock-muted);overflow-wrap:anywhere}
body .action-controls{display:grid;gap:6px;border-bottom:1px solid var(--sherlock-border);padding-bottom:8px;--sherlock-control-secondary:var(--sherlock-control-bg)}
body .action-controls :is(button,select,input){box-sizing:border-box;min-width:0!important;min-height:28px!important;font-size:12px!important}
/* Tabs and date bounds occupy the first row. Keep a quiet search field
   in the filter row and reveal the other affordances on hover or focus. */
body .corporate-actions .action-controls :is(select,input,[data-action-reset],[data-action-period]){
 border:0!important;box-shadow:none!important;border-radius:5px!important;background-color:transparent!important}
body .corporate-actions .action-controls :is(select,[data-action-reset],[data-action-period]){color:var(--sherlock-text)!important;cursor:pointer}
body .corporate-actions .action-controls :is([data-action-search],input:focus,select:hover,input[type=date]:hover,button:not(:disabled):hover){
 background-color:var(--sherlock-control-bg)!important}
body .corporate-actions .action-controls :is(input,button,select):focus-visible{
 outline:2px solid var(--sherlock-control-primary)!important;outline-offset:-2px}
body .corporate-actions .action-controls [data-action-reset]:disabled{cursor:default;color:var(--sherlock-muted)!important;opacity:.85!important}
body .corporate-actions .action-controls :is([data-action-period][aria-expanded=true],[data-action-reset]:enabled){color:var(--sherlock-control-primary)!important}
body .corporate-actions [data-action-search]{padding-inline:8px!important}
body .corporate-actions [data-action-search]::placeholder{color:var(--sherlock-muted);opacity:1}
body .corporate-actions .action-filters select{padding-inline-start:5px!important;field-sizing:content;text-overflow:ellipsis}
body .corporate-actions .action-filters select option{background:var(--sherlock-surface);color:var(--sherlock-text)}
body .corporate-actions .action-controls select:focus-visible{background-color:var(--sherlock-control-bg)!important}
body .action-top,body .action-filters,body .action-switches,body #actionDates{display:flex;align-items:center;gap:6px;min-width:0}
body .action-switches{gap:3px!important;justify-content:start}
body .action-switches button{background:transparent!important;color:var(--sherlock-muted)!important;padding:3px 7px!important;border:0!important;white-space:nowrap}
body .action-top{flex-wrap:wrap;justify-content:space-between}
body #actionDates{margin-left:auto;justify-content:flex-end;max-width:100%;gap:6px}
body #actionDates label{display:flex;align-items:center;gap:5px;min-width:0;color:var(--sherlock-muted);font-size:11px}
body #actionDates label span{flex:none}
body #actionDates input{max-width:100%!important;width:112px!important;min-width:0!important;padding-inline:4px!important}
body #actionDates i{font-size:11px;font-style:normal;color:var(--sherlock-muted)}
body .corporate-actions{--action-error:color-mix(in srgb,var(--sherlock-negative,#c73939) 64%,var(--sherlock-text))}
body #actionDates [aria-invalid=true]{outline:1px solid var(--action-error)!important;outline-offset:-1px!important}
body .corporate-actions:has(#actionDates [aria-invalid=true]) [data-action-empty]{color:var(--action-error)!important;padding-block:3px 9px}
body [data-action-period]{display:none!important;margin-left:auto;padding:3px 7px!important}
body [data-action-period]::after{content:'▾';padding-left:6px}
body [data-action-period][aria-expanded=true]::after{content:'▴'}
body .action-filters{flex-wrap:wrap}
body .action-filters select{width:auto!important;max-width:min(165px,52cqw)!important}
body .action-filters .action-search{display:flex;align-items:center;gap:6px;min-width:0;max-width:352px;flex:1 1 184px}
body .action-filters input[type=search]{flex:1 1 115px!important;width:100%!important;max-width:unset!important}
body .action-filters button{padding:3px 8px!important;flex:none}
/* Keep the count anchored even when a folded range needs its own line. */
body .action-scope{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:2px 8px;font-size:12px;overflow-wrap:anywhere;font-weight:600}
body .action-scope>span:first-child{text-wrap:balance}
body .action-scope [data-action-count]{grid-column:2;grid-row:1;white-space:nowrap;color:var(--sherlock-muted);font-weight:400}
@container actions (max-width:240px){
 body .action-scope{font-size:11.5px;column-gap:6px}
 body .action-scope [data-action-count]{font-size:11px}
}
body .action-legend,body .corporate-actions button[data-action-item]{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) minmax(0,1.25fr);align-items:center;gap:6px}
body .action-legend{border-bottom:1px solid var(--sherlock-border);padding:0 5px;color:var(--sherlock-muted);font-size:11px}
body .action-legend span:last-child,body .action-amount{text-align:right}
body .corporate-actions .action-legend [data-action-order]{padding:0!important;text-align:left!important;justify-content:flex-start!important;width:max-content;max-width:100%;min-height:25px!important;background:none!important;color:inherit!important;border:0!important;font-size:11px!important}
body .action-legend button::after{content:attr(data-direction);margin-left:4px}
body .corporate-actions button[data-action-item]{border-radius:0!important;text-align:left!important;box-sizing:border-box!important;padding:8px 5px!important;width:100%!important;min-height:42px!important;height:auto!important;line-height:18px!important;white-space:normal!important;color:var(--sherlock-text)!important;background:transparent!important;border:0!important;border-bottom:1px solid var(--sherlock-border)!important;font-weight:400!important;font-variant-numeric:tabular-nums;font-size:12px!important}
body .corporate-actions button[data-action-item]:hover{background:var(--sherlock-control-bg)!important}
body .corporate-actions button[data-action-item][aria-pressed=true]{background:var(--sherlock-row-selected)!important;box-shadow:inset 3px 0 var(--sherlock-control-primary)!important}
body [data-action-item] span{min-width:0;overflow-wrap:anywhere}
body [data-action-item] small{font-size:11px;line-height:16px;color:var(--sherlock-muted);margin-left:10px}
body .action-amount{font-size:13px;font-weight:600;position:relative}
body .action-amount i{background:var(--sherlock-chart-1);display:block;height:3px;border-radius:1px;margin:3px 0 0 auto}
body .corporate-actions [data-action-readout]{border-bottom:1px solid var(--sherlock-border);padding:7px 10px;font-size:12px!important;line-height:19px!important;overflow-wrap:anywhere}
body .corporate-actions [data-action-readout] a{display:block;width:fit-content;margin-top:3px}
body .corporate-actions [data-action-empty]{padding-block:12px;border-bottom:1px solid var(--sherlock-border);font-size:12px!important}
@container actions (max-width:485px){
 body [data-action-period]{display:inline-flex!important}
 body .corporate-actions:not([data-show-dates]) #actionDates{display:none}
 body #actionDates{flex-basis:100%}
 body #actionDates label span{display:none}
 body #actionDates input{font-size:11px!important;padding-inline:2px!important}
 body [data-action-item] small{display:block;margin-left:0}
 body .action-legend,body .corporate-actions button[data-action-item]{grid-template-columns:minmax(0,1fr) minmax(0,1.13fr) minmax(0,1.22fr);gap:4px;padding-inline:4px!important}
}
@container actions (max-width:320px){
 body .action-legend,body .corporate-actions button[data-action-item]{grid-template-columns:1fr 1fr}
 body .action-legend span:nth-child(2){display:none}
 body .action-meta{grid-column:1/-1;grid-row:2;color:var(--sherlock-muted);font-size:11px}
 body .action-meta::before{content:'支付日 ';font-size:11px}
 body[data-sherlock-market=stock-splits] .action-meta::before{display:none}
 body .action-meta small{display:inline;margin-left:8px}
 body .action-day{font-weight:550}
 body .corporate-actions button[data-action-item]{row-gap:1px}
}
/* On a narrow card keep each status with its date or event. On a
   wider one align the same labels in their own column and put the
   quantitative comparison between the two groups. */
body .action-scale,body .action-state-heading{display:none}
body .action-combined{font-style:normal}
body .action-day{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 7px}
body [data-action-item] .action-day small{margin:0}
@container actions (min-width:321px) and (max-width:485px){
 body .action-day small{flex-basis:100%}
}
@container actions (max-width:215px){
 body [data-action-item] .action-amount,body [data-action-item] .action-day{font-size:11px}
}
@container actions (min-width:540px){
 body [data-action-overview][data-columns] :is(.action-legend,button[data-action-item]){
  grid-template-columns:minmax(126px,1.27fr) minmax(87px,1fr) minmax(65px,.84fr) minmax(115px,1.1fr);
  column-gap:clamp(8px,1.7cqi,20px)
 }
 body [data-action-overview][data-columns=compare] :is(.action-legend,button[data-action-item]){
  grid-template-columns:minmax(126px,1.25fr) minmax(87px,1fr) minmax(62px,.83fr) minmax(0,2.4fr) minmax(115px,1.15fr)
 }
 body [data-columns] .action-state-heading{display:block}
 body [data-columns] .action-combined,body [data-columns] .action-amount i{display:none}
 body [data-columns] .action-meta{display:contents}
 body [data-columns] [data-payment]{font-size:12px;margin-left:0}
 body [data-columns] [data-payment=planned]{color:var(--sherlock-text)}
 body [data-columns] .action-scale{display:flex;align-items:center;justify-content:space-between;gap:4px;min-width:0}
 body [data-columns] .action-scale em{font:inherit;white-space:nowrap}
 body[data-sherlock-market=dividends] [data-columns] .action-legend .action-scale{justify-content:start}
 body [data-columns] .action-baseline{display:block;position:relative;height:5px;background:var(--sherlock-surface-muted)}
 body [data-columns] .action-mark{display:block;height:100%;background:var(--sherlock-chart-1)}
 body [data-columns] .action-baseline.planned .action-mark{background:repeating-linear-gradient(120deg,var(--sherlock-chart-1) 0 3px,transparent 3px 5px)}
 body [data-columns] .action-baseline b{position:absolute;top:-3px;bottom:-3px;width:1px;background:var(--sherlock-muted)}
}
body .corporate-actions .action-legend[hidden]{display:none!important}
body .corporate-actions [data-action-readout]{background:var(--sherlock-control-bg);color:var(--sherlock-text)}
body .corporate-actions [data-action-readout] dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr));gap:6px 14px;margin:8px 0}
body .corporate-actions [data-action-readout] dt{color:var(--sherlock-muted);font-size:11px}
body .corporate-actions [data-action-readout] dd{margin:0;font-size:12px}
body .corporate-actions .corporate-action-table-wrap{height:auto!important;min-height:0!important}
/* Place the source next to its subject. Keep the basis and any
   qualification in reading order, below the numerical fields. */
body .corporate-actions [data-action-readout]:has(>strong){
 display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;column-gap:12px;padding-block:8px
}
body .corporate-actions [data-action-readout]:has(>strong)>a{
 grid-area:1/2;margin:0;line-height:24px;white-space:nowrap
}
body .corporate-actions [data-action-readout] :is(dl,p){grid-column:1/-1}
body .corporate-actions [data-action-readout] dl{grid-template-columns:repeat(4,minmax(0,1fr));margin-block:5px 3px}
body[data-sherlock-market=stock-splits] .corporate-actions [data-action-readout] dl{grid-template-columns:repeat(5,minmax(0,1fr))}
body[data-sherlock-market=stock-splits] [data-action-readout] dl>div:last-child{
 grid-column:1/-1;display:flex;align-items:baseline;gap:9px;border-top:1px solid var(--sherlock-border);padding-top:6px
}
body [data-action-readout] dl>div:last-child dt{flex:none}
@container actions (max-width:530px){
 body[data-sherlock-market=stock-splits] .corporate-actions [data-action-readout] dl{grid-template-columns:repeat(3,minmax(0,1fr))}
 body[data-sherlock-market=stock-splits] [data-action-readout] dl>div:nth-child(3){grid-column:1}
}
@container actions (max-width:460px){
 body[data-sherlock-market=dividends] .corporate-actions [data-action-readout] dl{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container actions (max-width:305px){
 body .corporate-actions [data-action-readout]:has(>strong){display:block}
 body[data-sherlock-market=stock-splits] .corporate-actions [data-action-readout] dl{grid-template-columns:repeat(2,minmax(0,1fr))}
 body[data-sherlock-market=stock-splits] [data-action-readout] dl>div:nth-child(5){display:flex;gap:8px;grid-column:1/-1}
 body[data-sherlock-market=stock-splits] [data-action-readout] dl>div:last-child{display:block}
}
/* Repeat a range only while its date fields are folded away. */
body .action-scope [data-applied-dates]{display:none;grid-column:1/-1;grid-row:2;font-size:11px;color:var(--sherlock-muted);font-weight:400}
@container actions (max-width:485px){
 body .corporate-actions:not([data-show-dates]) [data-applied-dates]:not([hidden]){display:inline}
}
body #actionDates label{position:relative}
body #actionDates label>span{display:none}
body #actionDates b{position:absolute;left:6px;right:23px;top:50%;transform:translateY(-50%);pointer-events:none;font-weight:400;text-align:center;white-space:nowrap;color:var(--sherlock-muted);font-size:11px}
body #actionDates input[data-dated]+b{color:var(--sherlock-text)}
body #actionDates input::-webkit-calendar-picker-indicator{opacity:.73;cursor:pointer}
body #actionDates label:hover input::-webkit-calendar-picker-indicator{opacity:1}
body #actionDates input:focus+b{display:none}
body #actionDates input:not(:focus){color:transparent!important;-webkit-text-fill-color:transparent!important}
body #actionDates input:not(:focus)::-webkit-datetime-edit{opacity:0}
@container actions (max-width:320px){
 body .corporate-actions [data-action-readout]{padding-inline:6px}
 body .corporate-actions [data-action-readout] dl{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:9px}
 body .corporate-actions [data-action-readout] dd{font-size:11.5px}
}
@container actions (min-width:321px) and (max-width:455px){
 body .action-legend,body .corporate-actions button[data-action-item]{grid-template-columns:1fr 1.05fr 1.46fr}
}
@media (min-height:390px){
 body .corporate-actions .action-controls{position:sticky;top:0;z-index:5;background:var(--sherlock-surface)}
 body .corporate-actions .action-controls:focus-within{z-index:6}
 body .corporate-actions [data-action-item]{scroll-margin-top:141px}
}
body .corporate-action-table-wrap{overflow:auto;max-height:320px;scrollbar-width:thin}
body .corporate-action-table-wrap table{table-layout:auto!important;min-width:465px}
body .corporate-action-table-wrap[data-action-dividends] table{min-width:870px}
body .corporate-action-table-wrap :is(th,td){height:32px!important;min-width:96px;padding:6px!important;line-height:18px!important;font-size:12px!important;white-space:nowrap!important}
body .corporate-action-table-wrap th{position:sticky;top:0;background:var(--sherlock-surface-muted);z-index:2}
body .corporate-action-table-wrap :is(th,td):first-child{position:sticky;left:0;min-width:130px;background:var(--sherlock-surface)!important;z-index:1}
body .corporate-action-table-wrap th:first-child{z-index:3;background:var(--sherlock-surface-muted)!important}
:root[data-workbench-style=enterprise] body .corporate-action-table-wrap th:first-child{background:var(--sherlock-table-heading)!important}
body .corporate-action-table-wrap tr[aria-selected=true] td{background:var(--sherlock-row-selected)!important;color:var(--sherlock-text)!important}
body .corporate-actions [data-action-events] [hidden],body .action-controls [hidden]{display:none!important}
}`
function actionPresentation(s){
 const div=s.variant==='dividends',statuses=div?{paid:'已支付',planned:'公告计划',cancelled:'已取消'}:{executed:'已执行',planned:'公告计划',cancelled:'已取消'},num=v=>v===null?'未提供':v.toLocaleString('en-US',{maximumFractionDigits:20}),value=v=>v??'未提供'
 const labels=div?['除息日','调整后每股金额','每股金额','登记日','支付日','公告日','状态']:['执行 / 计划日','拆股前股数','拆股后股数','状态'],companies=[...new Map(s.events.map(e=>[e.symbol,e.name]))]
 const amount=(v,currency)=>v===null?'未提供':num(v)+' '+currency
 // Use the same event id for both views. Never compare different
 // stocks or currencies, or draw an unknown amount as zero.
 const comparable=div && companies.length===1 && new Set(s.events.map(e=>e.currency)).size===1
 const top=comparable?Math.max(0,...s.events.filter(e=>e.status!=='cancelled').map(e=>e.amount??0)):0
 // A split ratio is dimensionless. Scale against all disclosed events,
 // independent of sort and filters. Never plot a missing or cancelled event.
 const magnitude=e=>e.status==='cancelled'?null:div?comparable?e.amount:null:
   e.to!==null&&e.from!==null&&finite(e.to/e.from)&&e.to/e.from>0?e.to/e.from:null
 const scale=div?top:Math.max(1,...s.events.map(e=>magnitude(e)??0))
 const compare=scale>0&&s.events.filter(e=>magnitude(e)!==null).length>1
 const ceiling=num(scale).length<=6?num(scale):'≈'+scale.toExponential(1)
 const key=div?'金额对比':`<em>0</em>股数倍数<em>${ceiling}×</em>`
 const axis=compare?`<span class="action-scale">${key}</span>`:''
 const badges=s.events.map(e=>{
  const day=div?e.exDate:e.date
  const state=statuses[e.status]
  const main=div?amount(e.amount,e.currency):e.from===null||e.to===null?'比例未提供':num(e.from)+' → '+num(e.to)
  const meta=div?e.paymentDate??'支付日未提供':e.from===null||e.to===null?'比例未提供':e.from<e.to?'拆股':e.from>e.to?'合股':'股数不变'
  const bar=top&&e.amount>0&&e.status!=='cancelled'?`<i aria-hidden="true" style="width:${e.amount/top*100}%"></i>`:''
  const n=magnitude(e)
  const mark=!compare||n===null?'':`<i class="action-mark" style="width:${n/scale*100}%"></i>`
  const line=div?'':`<b style="left:${100/scale}%" title="1 倍"></b>`
  const plot=compare?`<span class="action-scale${mark?' action-baseline '+e.status:''}" aria-hidden="true">${mark?mark+line:''}</span>`:''
  return `<button type="button" data-action-item="${esc(e.id)}" aria-pressed="false" aria-label="${esc([e.symbol,day,meta,state,main,'查看详情'].join('，'))}">
    <span class="action-day">${day}${companies.length>1?`<small>${esc(e.symbol)}</small>`:''}</span>
    <span class="action-meta">${esc(meta)}<small data-payment="${e.status}">${state}</small></span>
    ${plot}<span class="action-amount">${esc(main)}${bar}</span>
  </button>`
 }).join('')
 const overview=`<div data-action-overview data-columns="${compare?'compare':'status'}"><div class="action-legend">
   <button type="button" data-action-order aria-label="按${div?'除息':'事件'}日排序">${div?'除息日':'事件日期'}</button>
   <span>${div?'支付日':'类型'}<em class="action-combined"> · 状态</em></span>
   <span class="action-state-heading">状态</span>${axis}
   <span>${div?'每股金额':'旧股 → 新股'}</span>
 </div><div data-action-events>${badges}</div></div>`
 return {div,statuses,num,value,labels,companies,amount,overview}
}

// Only replace the overview from the v3 host renderer. Leave the saved table,
// event details, controls, script and source model intact for interaction replay.
export function enhanceCorporateActions(html){
 const old='<div data-action-overview><div class="action-legend">'
 if(typeof html!=='string'||!html.includes(old))return html
 const section='<section class="financial-profile corporate-actions" data-action-layout="v3"'
 const root=html.indexOf(section),head=html.indexOf('</head>')
 if(head<0||root<head||html.indexOf(section,root+1)!==-1)return html
 const start=html.indexOf(old,root)
 if(start<0)return html
 const end=html.indexOf('<div class="snapshot-table-wrap corporate-action-table-wrap"',start)
 if(end<start||end>html.indexOf('</section>',start))return html
 const record=html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/)?.[1]
 if(!record||record.length>512000)return html
 let model
 try{model=JSON.parse(record)}catch{return html}
 const data=model?.data
 if(data?.type!=='market'||data.version!==1||model.version!=='21m-20260923-v1'||
    !FINANCIAL_ACTION_VARIANTS.includes(data.variant)||model.templateId!=='market.'+data.variant||
    !html.slice(head,root).includes('data-sherlock-market="'+data.variant+'" data-sherlock-design="'+model.version+'"')||
    financialActionDataIssue(data))return html
 const ids=[...html.slice(start,end).matchAll(/<button type="button" data-action-item="([^"]+)"/g)]
 if(ids.length!==data.events.length||ids.some((m,i)=>m[1]!==esc(data.events[i].id)))return html
 const {overview}=actionPresentation(data)
 return html.slice(0,head)+'<style data-action-overview-style>'+FINANCIAL_ACTION_CSS+'</style>'+
   html.slice(head,start)+overview+html.slice(end)
}

export function renderFinancialActions(s){
 if(financialActionDataIssue(s))return null
 const {div,statuses,num,value,labels,companies,amount,overview}=actionPresentation(s)
 const switches=`<div class="action-switches" role="group" aria-label="事件视图">
  <button type="button" data-action-page="overview" aria-pressed="true">${div?'分红记录':'拆股与合股'}</button>
  <button type="button" data-action-page="table" aria-pressed="false">原表</button>
 </div>`
 const dates=`<button type="button" data-action-period aria-expanded="false" aria-controls="actionDates">全部日期</button>
 <div id="actionDates" role="group" aria-label="按${div?'除息':'事件'}日筛选">
  <label><span>从</span><input type="date" data-action-from aria-label="开始日期"><b>开始日期</b></label><i aria-hidden="true">—</i>
  <label><span>至</span><input type="date" data-action-to aria-label="结束日期"><b>结束日期</b></label>
 </div>`
 const choices=`<select data-action-company aria-label="事件公司"${companies.length<2?' hidden':''}><option value="">全部公司</option>${companies.map(([code,name])=>`<option value="${esc(code)}">${esc(code+' · '+name)}</option>`).join('')}</select>
 <select data-action-status aria-label="事件状态"${new Set(s.events.map(e=>e.status)).size<2?' hidden':''}><option value="">全部状态</option>${Object.entries(statuses).filter(([k])=>s.events.some(e=>e.status===k)).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>`
 const tools=`<div class="action-controls">
   <div class="action-top">${switches}${dates}</div>
   <div class="action-filters">${choices}
    <div class="action-search"><input type="search" data-action-search aria-label="搜索来源事件" placeholder="搜索代码、公司或事件">
    <button type="button" data-action-reset aria-label="重置筛选">重置</button></div>
   </div>
 </div>`
 const heading=`<div class="action-scope"><span>${companies.length===1?esc(companies[0][0])+' · ':''}${esc(s.period)}</span><small data-applied-dates hidden></small><span data-action-count role="status"></span></div>`
 const guide=div?'每股金额按来源币种列示。选择记录可核对登记日和复权口径。':'比例按拆分前后股数展示。关联行情的复权口径可逐笔查看。'
 const records=s.events.map(e=>{
  const day=e[div?'exDate':'date'],kind=!div&&e.from!==null&&e.to!==null?(e.to>e.from?'拆股':e.to<e.from?'合股':'股数不变'):'比例未提供'
  const fields=div?[['除息日',e.exDate],['登记日',value(e.recordDate)],['支付日',value(e.paymentDate)],['公告日',value(e.declaredDate)],
   ['每股金额',amount(e.amount,e.currency)],['调整后每股',amount(e.adjustedAmount,e.currency)],['频率',e.frequency],['复权口径',e.adjustmentBasis]]:
   [['执行 / 计划日',e.date],['公告日',value(e.announcedDate)],['拆分前',num(e.from)],['拆分后',num(e.to)],['事件',kind],['行情复权',e.priceBasis]]
  const details={heading:e.symbol+' · '+e.name,fields,notice:[e.missing,e.link?'':'原公告链接未提供'].filter(Boolean).join(' · ')}
  const detail=e.symbol+' · '+e.name+' · '+statuses[e.status]+' · '+(div?`除息 ${e.exDate} · 登记 ${value(e.recordDate)} · 支付 ${value(e.paymentDate)} · 公告 ${value(e.declaredDate)} · 每股 ${amount(e.amount,e.currency)} · 调整后每股 ${amount(e.adjustedAmount,e.currency)} · 频率 ${e.frequency} · 复权 ${e.adjustmentBasis}`:`执行/计划 ${e.date} · 公告 ${value(e.announcedDate)} · ${num(e.from)}旧股对应${num(e.to)}新股 · ${kind} · 行情复权 ${e.priceBasis}`)+(e.missing?' · 缺失说明 '+e.missing:'')+(e.link?'':' · 原公告链接未提供')
  const cells=div?[day,amount(e.adjustedAmount,e.currency),amount(e.amount,e.currency),value(e.recordDate),value(e.paymentDate),value(e.declaredDate),statuses[e.status]]:[day,num(e.from),num(e.to),statuses[e.status]]
  return `<tr data-action-id="${esc(e.id)}" data-action-symbol="${esc(e.symbol)}" data-action-status="${e.status}" data-action-date="${day}" data-action-info="${esc(JSON.stringify(details))}" data-action-detail="${esc(detail)}"${e.link?` data-action-link="${esc(e.link)}"`:''} tabindex="0" aria-selected="false">${cells.map((c,i)=>`<td${div&&[1,2].includes(i)?` data-refresh-key="action:${esc(e.id)}:${i}" data-refresh-value="${esc(i===1?e.adjustedAmount:e.amount)}"`:!div&&[1,2].includes(i)?` data-refresh-key="action:${esc(e.id)}:${i}" data-refresh-value="${esc(i===1?e.from:e.to)}"`:''}>${esc(c)}</td>`).join('')}</tr>`
 }).join('')
 return {body:`<section class="financial-profile corporate-actions" data-action-layout="v3" data-workbench-chart-view="{}" data-workbench-view-key="corporate-action-controls" data-empty-reason="${esc(s.emptyReason)}">${tools}${heading}<p data-action-empty role="status" hidden></p>${overview}<div class="snapshot-table-wrap corporate-action-table-wrap" hidden${div?' data-action-dividends':''}><table aria-label="${div?'分红来源记录':'拆股合股来源记录'}"><thead><tr>${labels.map((v,i)=>`<th${i===0?' aria-sort="descending"':''}>${i===0?'<button type="button" data-action-sort aria-label="按事件日期排序">'+v+'</button>':v}</th>`).join('')}</tr></thead><tbody>${records}</tbody></table></div><div data-action-readout role="status" hidden></div><p>${guide}</p></section>`,script:`(${actionRuntime.toString()})();`}
}
