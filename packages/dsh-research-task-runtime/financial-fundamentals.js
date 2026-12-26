// Figma company profile 1917:345616 and financial statements 1917:346128.
// The host owns structure; observations retain their disclosure and units.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const text=(v,max=2000)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
const finite=v=>typeof v==='number'&&Number.isFinite(v)
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
const url=v=>{try{const p=new URL(v);return ['http:','https:'].includes(p.protocol)&&!p.username&&!p.password}catch{return false}}
const encode=v=>JSON.stringify(v).replace(/</g,'\\u003c')
const statements={income:'利润表',balance:'资产负债表',cashflow:'现金流量表'}
const companyFields={address:'地址',phone:'电话',website:'网站',sector:'板块',industry:'行业',employeeCount:'全职员工',exchange:'交易所',ipoDate:'上市日期'}
export const FINANCIAL_FUNDAMENTAL_VARIANTS=Object.freeze(['company-profile','financial-statements'])
export const FINANCIAL_FUNDAMENTAL_FIELDS=Object.freeze({
 'company-profile':'"companies":[{"symbol":"代码","name":"公司全名","period":"资料披露日期/口径","address":"原地址"或null,"phone":"原电话"或null,"website":"已核验http(s)网址"或null,"sector":"板块"或null,"industry":"行业"或null,"employeeCount":非负整数或null,"exchange":"交易所"或null,"ipoDate":"YYYY-MM-DD"或null,"registrations":[{"label":"CIK/ISIN等","value":"原登记值"}],"description":["简介完整段落"],"missing":{"缺失字段名":"原因"}}]；1–20家，各代码唯一；所有身份字段明确给值或null，null必须在missing解释；登记和简介可为空，但须registrationsMissing/descriptionMissing说明，不复制设计稿苹果示例，也不猜员工数与联系方式',
 'financial-statements':'"datasets":[{"symbol":"代码","name":"公司名","periodType":"annual/quarterly","statement":"income/balance/cashflow","currency":"CNY等3位币种","unit":"百万元等原金额单位","basis":"合并/母公司及原会计口径","periods":[{"label":"财年/季度","endDate":"YYYY-MM-DD","disclosedAt":"YYYY-MM-DD"}],"rows":[{"id":"唯一科目id","label":"原科目名","values":[来源数字或null],"unit":"可选不同的单位如%/倍","parentId":"可选前面已提供的父科目id","missing":"有null时必填原因"}]}]；1–12组已取得组合，每组1–12个期间、1–100个科目，values与periods等长；期间标签唯一，截止日严格递增，披露日不早于截止日；科目不得自造或自动求和，缺失不补0，负数保留；比例和每股金额必须逐行标明原单位，不能按整表金额单位换算'
})
export const FINANCIAL_FUNDAMENTAL_GUIDANCE=' 公司资料用market.company-profile，财务报表用market.financial-statements；同次提交完整artifact，不能输出HTML或使用通用示例。'+FINANCIAL_FUNDAMENTAL_VARIANTS.map(v=>v+'：'+FINANCIAL_FUNDAMENTAL_FIELDS[v]).join('。')
export function inferFinancialFundamentalVariant(value=''){
 for(const [variant,pattern]of [['company-profile',/公司资料|公司简介|company[.-]profile/iu],['financial-statements',/财务报表|利润表|资产负债表|现金流量表|financial[.-]statements/iu]])if(pattern.test(value))return variant
}
export function financialFundamentalDataIssue(s){
 if(s?.variant==='company-profile'){
  if(!Array.isArray(s.companies)||!s.companies.length||s.companies.length>20)return 'companies 必须包含1–20家公司'
  const seen=new Set()
  for(const [i,r]of s.companies.entries()){
   if(!text(r?.symbol,80)||!text(r.name)||!text(r.period))return `companies[${i}] 必须包含代码、公司名称和资料披露周期`
   if(seen.has(r.symbol))return 'companies.symbol 不能重复';seen.add(r.symbol)
   for(const k of Object.keys(companyFields)){
    if(r[k]===null){if(!text(r.missing?.[k]))return `companies[${i}].missing.${k} 必须解释缺失原因`;continue}
    if(k==='employeeCount'?!Number.isSafeInteger(r[k])||r[k]<0:!text(r[k]))return `companies[${i}].${k} 必须是原始资料或明确null`
    if(k==='website'&&!url(r[k]))return `companies[${i}].website 必须是已核验的安全http(s)地址`
    if(k==='ipoDate'&&!date(r[k]))return `companies[${i}].ipoDate 必须是有效真实日期`
   }
   if(!Array.isArray(r.registrations)||r.registrations.length>12||r.registrations.some(v=>!text(v?.label)||!text(v.value)))return 'registrations 必须保留最多12项有标签的原登记值'
   if(!r.registrations.length&&!text(r.registrationsMissing))return 'registrationsMissing 必须解释登记信息缺失'
   if(!Array.isArray(r.description)||r.description.length>20||r.description.some(v=>!text(v,6000))||r.description.join('').length>20000)return 'description 必须是最多20个完整资料段落，总长不超过20000字符'
   if(!r.description.length&&!text(r.descriptionMissing))return 'descriptionMissing 必须解释简介缺失'
  }
 }
 if(s?.variant==='financial-statements'){
  if(!Array.isArray(s.datasets)||!s.datasets.length||s.datasets.length>12)return 'datasets 必须包含1–12组已取得报表'
  const seen=new Set()
  for(const [n,d]of s.datasets.entries()){
   if(!text(d?.symbol,80)||!text(d.name)||!['annual','quarterly'].includes(d.periodType)||!Object.hasOwn(statements,d.statement)||!text(d.unit)||!text(d.basis)||!(/^[A-Z]{3}$/).test(d.currency))return `datasets[${n}] 必须包含代码、名称、annual/quarterly周期、income/balance/cashflow报表、币种单位和会计口径`
   const key=d.symbol+':'+d.periodType+':'+d.statement;if(seen.has(key))return 'datasets 的代码、期间与报表组合不能重复';seen.add(key)
   if(!Array.isArray(d.periods)||!d.periods.length||d.periods.length>12)return 'periods 必须包含1–12个已披露期间'
   const labels=new Set();let last=''
   for(const p of d.periods){if(!text(p?.label,80)||labels.has(p.label)||!date(p.endDate)||!date(p.disclosedAt)||p.endDate<=last||p.disclosedAt<p.endDate)return 'periods 必须是标签唯一且截止日严格递增的有效期间，披露日不能早于截止日';labels.add(p.label);last=p.endDate}
   if(!Array.isArray(d.rows)||!d.rows.length||d.rows.length>100)return 'rows 必须包含1–100个原始科目'
   const ids=new Set()
   for(const [i,r]of d.rows.entries()){
    if(!text(r?.id,80)||ids.has(r.id)||!text(r.label)||!Array.isArray(r.values)||r.values.length!==d.periods.length||r.values.some(v=>v!==null&&!finite(v)))return `rows[${i}] 必须有唯一id、原科目名和与periods等长的来源数值/null`
    if(r.parentId!==undefined&&!ids.has(r.parentId))return `rows[${i}].parentId 只能引用前面已提供的父科目，不能循环或自引用`
    if(r.values.includes(null)&&!text(r.missing))return `rows[${i}].missing 必须解释缺失值`
    if(r.unit!==undefined&&!text(r.unit))return `rows[${i}].unit 必须是原单位`
    ids.add(r.id)
   }
  }
 }
 return null
}
function companyRuntime(){
 const root=document.querySelector('.company-profile'),select=root.querySelector('[data-company-select]')
 const apply=()=>{root.querySelectorAll('[data-company]').forEach(el=>el.hidden=el.dataset.company!==select.value);root.dataset.workbenchChartView=JSON.stringify({symbol:select.value})}
 select.addEventListener('change',apply);root.addEventListener('sherlock-chart-restore',e=>{if(e.target===root&&[...select.options].some(v=>v.value===e.detail?.symbol)){select.value=e.detail.symbol;apply()}});apply()
}
function statementRuntime(datasets,names){
 const root=document.querySelector('.financial-statements'),symbol=root.querySelector('[data-statement-symbol]'),period=root.querySelector('[data-statement-period]'),kind=root.querySelector('[data-statement-kind]'),meta=root.querySelector('[data-statement-meta]'),head=root.querySelector('thead tr'),body=root.querySelector('tbody'),readout=root.querySelector('[data-statement-readout]')
 let current=0,collapsed=new Set(),selected=null
 const saveView=()=>{const d=datasets[current];root.dataset.workbenchChartView=JSON.stringify({symbol:d.symbol,periodType:d.periodType,statement:d.statement,collapsed:[...collapsed],selected,...(chosen?{endDate:chosen}:{})})}
 const options=(el,values,label)=>{const old=el.value;el.replaceChildren();for(const value of values){const o=document.createElement('option');o.value=value;o.textContent=label(value);el.appendChild(o)}if(values.includes(old))el.value=old}
 const setOptions=()=>{options(symbol,[...new Set(datasets.map(d=>d.symbol))],v=>{const d=datasets.find(r=>r.symbol===v);return v+' · '+d.name});const scoped=datasets.filter(d=>d.symbol===symbol.value);options(period,[...new Set(scoped.map(d=>d.periodType))],v=>v==='annual'?'财年':'季度');options(kind,[...new Set(scoped.filter(d=>d.periodType===period.value).map(d=>d.statement))],v=>names[v]);current=datasets.findIndex(d=>d.symbol===symbol.value&&d.periodType===period.value&&d.statement===kind.value)}
 // Keep a report date, never a mutable column index. A narrow card
 // defaults to the latest report but a deliberate selection survives
 // resizing, a change of company and a reordering of refreshed datasets.
 // One selected subject, aligned to a zero-based scale for its own
 // unit. Missing amounts stay missing, including in the comparison.
 function rowHistory(d,r,number){
  const amounts=r.values.filter(Number.isFinite)
  const low=Math.min(0,...amounts),high=Math.max(0,...amounts),span=high-low||1
  const zero=-low/span*100
  const caption=document.createElement('strong')
  caption.textContent=r.label+' · '+(r.unit??d.unit)
  readout.replaceChildren(caption)
  for(const [i,p] of d.periods.entries()){
   const value=r.values[i],row=document.createElement('button')
   row.type='button';row.dataset.reportEnd=p.endDate
   row.setAttribute('aria-label',p.label+' '+number(value)+'，查看当期报表')
   const label=document.createElement('span'),bar=document.createElement('span'),amount=document.createElement('span')
   label.textContent=p.label+' ';amount.textContent=number(value)
   bar.className='statement-bar';bar.setAttribute('aria-hidden','true')
   if(value!==null){
    const part=document.createElement('i')
    part.style.left=(zero+Math.min(0,value)/span*100)+'%'
    part.style.width=Math.abs(value)/span*100+'%'
    bar.appendChild(part)
   }
   row.append(label,bar,amount)
   row.addEventListener('click',()=>{chosen=p.endDate;showWindow()})
   readout.appendChild(row)
  }
  if(r.missing){
   const reason=document.createElement('span')
   reason.textContent=r.missing
   readout.appendChild(reason)
  }
 }
 const windowPicker=root.querySelector('[data-statement-window]')
 const previous=root.querySelector('[data-statement-prev]'),next=root.querySelector('[data-statement-next]')
 const narrow=window.matchMedia?.('(max-width:540px)')
 const tabs=root.querySelector('[data-statement-tabs]')
 let chosen=''
 const companies=[...new Map(datasets.map(d=>[d.symbol,d.name]))]
 const short=companies.length>1&&companies.length<=3&&companies.every(([,name])=>name.length<=7)&&
  new Set(companies.map(([,name])=>name)).size===companies.length
 if(short){
  for(const [code,name] of companies){
   const button=document.createElement('button')
   button.type='button';button.title=code;button.value=code;button.textContent=name
   button.addEventListener('click',()=>{
    if(symbol.value===code)return
    symbol.value=code
    symbol.dispatchEvent(new Event('change'))
   })
   tabs.appendChild(button)
  }
  tabs.hidden=false
 }
 symbol.parentElement.hidden=short||companies.length===1
 // Measure the longest unabridged amount, independent of which columns
 // are visible. The rightmost date is the end of a rolling window. When
 // narrower than a full history, a card still opens on the latest filing.
 const scroller=root.querySelector('.company-financial-table-wrap')
 let available=0,column=0,subject=0,measuredFont=''
 const gauge=document.createElement('canvas').getContext('2d')
 const capacity=()=>{
  const label=body.querySelector('td'),cell=label?.nextElementSibling
  const font=cell&&getComputedStyle(cell)
  const signature=font?font.fontSize+' '+font.fontFamily:''
  if(!column||measuredFont!==signature){
   const d=datasets[current]
   measuredFont=signature
   if(gauge&&font)gauge.font='600 '+signature
   const span=word=>gauge?gauge.measureText(word).width:word.length*8
   const widths=new Map()
   const widthOf=word=>{
    if(!widths.has(word))widths.set(word,span(word))
    return widths.get(word)
   }
   const amount=Math.max(0,...[...body.querySelectorAll('[data-refresh-value]')].map(n=>widthOf(n.firstChild?.textContent??'')))
   const date=span('披露 2024-12-31')
   const size=Math.max(...d.rows.map(r=>widthOf(r.label)))
   subject=Math.ceil(Math.min(192,Math.max(88,size+20)))
   column=Math.ceil(Math.max(112,amount+20,date+10))
  }
  available=scroller.clientWidth
  const room=Math.max(1,Math.floor((available-subject)/column))
  return Math.min(room,datasets[current].periods.length)
 }
 const showWindow=()=>{
  const d=datasets[current],dates=d.periods.map(p=>p.endDate)
  if(!dates.includes(chosen))chosen=''
  const room=capacity()
  const end=chosen?dates.indexOf(chosen):dates.length-1
  const count=Math.min(end+1,room)
  const focus=!!chosen||count<dates.length||narrow?.matches
  const start=end-count+1
  const value=chosen||(narrow?.matches?dates[end]:'')
  if(windowPicker.value!==value)windowPicker.value=value
  const all=windowPicker.querySelector('option[value=""]')
  const summary=room<dates.length?'最近 '+room+' 期':'全部期间'
  if(all&&all.textContent!==summary)all.textContent=summary
  root.classList.toggle('statement-one',count===1)
  root.style.setProperty('--subject-width',Math.max(subject,Math.min(196,available-count*column,available*.26))+'px')
  const active=focus?dates[end]:''
  for(const row of readout.querySelectorAll('[data-report-end]'))row.setAttribute('aria-pressed',String(row.dataset.reportEnd===active))
  previous.hidden=next.hidden=!focus||dates.length===1
  previous.disabled=end<=0;next.disabled=end>=dates.length-1
  for(const row of [head,...body.children]){
   for(let i=0;i<dates.length;i++){
    const cell=row.children[i+1]
    const hidden=i<start||i>end
    if(cell.hidden!==hidden)cell.hidden=hidden
    cell.toggleAttribute('data-current-report',focus&&i===end)
   }
  }
  saveView()
 }
 const arrange=()=>{
  const d=datasets[current]
  for(const button of tabs.children)button.setAttribute('aria-pressed',String(button.value===d.symbol))
  period.parentElement.hidden=period.options.length<=1
  kind.parentElement.hidden=kind.options.length<=1
  windowPicker.parentElement.hidden=d.periods.length<2
  const labels=new Map(d.periods.map(p=>[p.endDate,p.label]))
  options(windowPicker,[...(narrow?.matches?[]:['']),...labels.keys()],key=>labels.get(key)??'全部期间')
  showWindow()
 }
 windowPicker.addEventListener('change',()=>{chosen=windowPicker.value;showWindow()})
 const shift=step=>{
  const periods=datasets[current].periods
  const at=windowPicker.value?periods.findIndex(p=>p.endDate===windowPicker.value):periods.length-1
  const target=periods[at+step]
  if(target){chosen=target.endDate;showWindow()}
 }
 previous.addEventListener('click',()=>shift(-1))
 next.addEventListener('click',()=>shift(1))
 narrow?.addEventListener('change',arrange)
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>{
  if(available!==scroller.clientWidth)showWindow()
 }).observe(scroller)
 const remeasure=()=>{column=0;showWindow()}
 document.fonts?.ready.then(remeasure)
 document.fonts?.addEventListener?.('loadingdone',remeasure)
 const draw=()=>{
  column=0
  const d=datasets[current],byId=new Map(d.rows.map(r=>[r.id,r])),number=v=>v===null?'未提供':v.toLocaleString('en-US',{maximumFractionDigits:20})
  const units=d.rows.some(r=>r.unit&&r.unit!==d.unit)
  meta.replaceChildren()
  const parts=[(short?'':d.name+' · ')+d.symbol,names[d.statement],d.currency+' · 金额单位：'+d.unit,d.basis]
  for(const [i,text] of parts.entries()){
   const part=document.createElement('span')
   part.textContent=text
   meta.appendChild(part)
  }
  head.replaceChildren();body.replaceChildren();readout.replaceChildren()
  const th=document.createElement('th')
  th.textContent=units?'科目 / 单位':'科目'
  th.scope='col';head.appendChild(th)
  for(const p of d.periods){const cell=document.createElement('th');cell.scope='col';cell.textContent=p.label;const small=document.createElement('small');small.textContent='截至 '+p.endDate+'\n披露 '+p.disclosedAt;cell.appendChild(small);head.appendChild(cell)}
  for(const r of d.rows){let ancestor=r.parentId,depth=0,hidden=false;while(ancestor){depth++;if(collapsed.has(ancestor))hidden=true;ancestor=byId.get(ancestor)?.parentId}const tr=document.createElement('tr');tr.hidden=hidden;tr.tabIndex=0;tr.setAttribute('aria-selected','false');tr.dataset.statementRow=r.id;const children=d.rows.some(v=>v.parentId===r.id),label=document.createElement('td');label.style.paddingLeft=(6+Math.min(depth,6)*12)+'px'
   if(children){const b=document.createElement('button');b.type='button';const icon=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(icon.namespaceURI,'path');icon.setAttribute('viewBox','0 0 12 12');icon.setAttribute('width','12');icon.setAttribute('height','12');icon.setAttribute('aria-hidden','true');icon.setAttribute('fill','none');path.setAttribute('d',collapsed.has(r.id)?'M4 2l4 4-4 4':'M2 4l4 4 4-4');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.5');path.setAttribute('stroke-linecap','round');path.setAttribute('fill','none');icon.appendChild(path);b.appendChild(icon);b.setAttribute('aria-label',(collapsed.has(r.id)?'展开':'折叠')+r.label);b.setAttribute('aria-expanded',String(!collapsed.has(r.id)));b.addEventListener('click',e=>{e.stopPropagation();collapsed.has(r.id)?collapsed.delete(r.id):collapsed.add(r.id);draw()});label.appendChild(b)}
   const name=document.createElement('span');name.textContent=r.label;label.appendChild(name);const unit=document.createElement('small');unit.textContent=r.unit??d.unit;if(units)label.appendChild(unit);tr.appendChild(label)
   for(const [i,value]of r.values.entries()){const cell=document.createElement('td');cell.textContent=number(value);cell.dataset.refreshKey=d.symbol+':'+d.periodType+':'+d.statement+':'+r.id+':'+d.periods[i].label;cell.dataset.refreshValue=String(value);if(value===null){const small=document.createElement('small');small.textContent=r.missing;cell.appendChild(small)}tr.appendChild(cell)}
   const select=()=>{
    selected=selected===r.id?null:r.id
    for(const row of body.children)row.setAttribute('aria-selected',String(!!selected&&row===tr))
    if(selected)rowHistory(d,r,number)
    else readout.replaceChildren()
    showWindow()
   }
   tr.addEventListener('click',select)
   tr.addEventListener('keydown',e=>{
    if(e.target===tr&&(e.key==='Enter'||e.key===' ')){
     e.preventDefault()
     select()
    }
   })
   body.appendChild(tr)
   if(selected===r.id&&!hidden){
    tr.setAttribute('aria-selected','true')
    rowHistory(d,r,number)
   }
  }
  if(!body.querySelector('tr[aria-selected="true"]'))selected=null
  arrange()
 }
 for(const el of [symbol,period,kind])el.addEventListener('change',()=>{
  const prior=datasets[current].rows.find(row=>row.id===selected)
  setOptions()
  collapsed=new Set()
  if(el!==symbol||!prior||!datasets[current].rows.some(row=>row.id===selected&&row.label===prior.label))selected=null
  draw()
 })
 root.addEventListener('sherlock-chart-restore',e=>{if(e.target!==root)return;const v=e.detail,index=datasets.findIndex(d=>d.symbol===v?.symbol&&d.periodType===v?.periodType&&d.statement===v?.statement);if(index<0||!Array.isArray(v.collapsed)||v.collapsed.length>100)return;chosen=typeof v.endDate==='string'?v.endDate:'';symbol.value=v.symbol;setOptions();period.value=v.periodType;setOptions();kind.value=v.statement;setOptions();collapsed=new Set(v.collapsed.filter(id=>datasets[current].rows.some(r=>r.id===id)));selected=typeof v.selected==='string'?v.selected:null;draw()});setOptions();draw()
}
export const FINANCIAL_FUNDAMENTAL_CSS=`@layer ework-workbench{
${FINANCIAL_FUNDAMENTAL_VARIANTS.map(v=>`body[data-sherlock-market="${v}"]`).join(',')}{display:flex;flex-direction:column;height:100vh!important;overflow:hidden!important}
body .company-profile,body .financial-statements{display:flex;flex-direction:column;gap:6px;overflow:auto}
body .company-profile>*,body .financial-statements>*{flex:none;min-width:0}
body .financial-statements{--sherlock-control-secondary:var(--sherlock-control-bg)}
body .fundamental-controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap;--sherlock-control-secondary:var(--sherlock-control-bg)}
body .fundamental-controls label{display:flex;gap:4px;align-items:center;font-size:11px;color:var(--sherlock-muted)}
body .company-profile [hidden],body .financial-statements [hidden]{display:none!important}
body .company-profile h3,body .company-profile h4{font-size:12px!important;line-height:18px!important;margin:0 0 4px;font-weight:600}
body .company-profile p,body .company-profile dl{font-size:12px!important;line-height:18px!important;margin:0 0 4px;overflow-wrap:anywhere}
body .company-profile dl{display:grid;grid-template-columns:minmax(72px,100px) minmax(0,1fr);gap:4px 8px}
body .company-profile dt{color:var(--sherlock-muted)}body .company-profile dd{margin:0;overflow-wrap:anywhere}
body .company-profile small{color:var(--sherlock-muted);font-size:11px!important;line-height:16px!important}
body .company-introduction{border-top:1px solid var(--sherlock-border);margin-top:6px;padding-top:6px;max-height:320px;overflow:auto;scrollbar-width:thin}
body .company-introduction p{margin-bottom:12px}
body .company-financial-table-wrap{max-height:360px;overflow:auto;scrollbar-width:thin;min-height:80px}
body .financial-statements table{min-width:600px;table-layout:auto!important}
body .financial-statements :is(th,td){height:32px!important;min-width:118px;padding:6px!important;line-height:16px!important;vertical-align:middle;text-align:right;white-space:nowrap!important}
body .financial-statements th{position:sticky;top:0;z-index:1;background:var(--sherlock-surface-muted);color:var(--sherlock-text)}
body .financial-statements :is(th,td):first-child{position:sticky;left:0;text-align:left;min-width:210px;max-width:300px;white-space:normal!important;overflow-wrap:anywhere;z-index:2}
body .financial-statements th:first-child{z-index:3}
body .financial-statements tr:nth-child(odd) td:first-child{background:var(--sherlock-surface-muted)!important}
body .financial-statements tr:nth-child(even) td:first-child{background:var(--sherlock-market-row-alternate)!important}
body .financial-statements tr[aria-selected=true] td{background:var(--sherlock-row-selected)!important;color:var(--sherlock-text)!important}
body .financial-statements tr[aria-selected=true] small{color:var(--sherlock-text)!important}
body .financial-statements tr:focus-visible{outline:1px solid var(--sherlock-control-primary);outline-offset:-1px}
body .financial-statements small{display:block;font-size:11px!important;line-height:16px!important;color:var(--sherlock-muted);white-space:pre-line}
body .financial-statements th small{font-size:10px!important;line-height:14px!important}
:root[data-workbench-style="enterprise"] body .financial-statements th small{color:inherit!important}
body .financial-statements td:first-child button{min-width:16px;margin-right:3px;color:var(--sherlock-control-text)!important;background:var(--sherlock-control-bg)!important;padding:0!important;border:0!important}
body [data-statement-readout],body [data-statement-meta]{font-size:11px!important;line-height:16px!important;color:var(--sherlock-muted);overflow-wrap:anywhere;margin:0}
body[data-sherlock-market] .financial-statements .fundamental-controls{margin-bottom:2px!important}
body .financial-statements .fundamental-controls:has(>label[hidden]+label[hidden]):has([data-statement-tabs][hidden]):has(.statement-dates>label[hidden]+[hidden]){display:none!important}
body .financial-statements .statement-dates,body .financial-statements .statement-stepper{
 display:flex;align-items:center;justify-content:flex-end;gap:4px;min-width:0;max-width:100%;flex-wrap:wrap
}
body .financial-statements .statement-stepper{flex-wrap:nowrap}
body .financial-statements .statement-stepper button{width:26px!important;height:26px!important;padding:0!important;font-size:19px!important;line-height:20px!important}
body .financial-statements .statement-stepper button:disabled{opacity:.36;cursor:default}
body .financial-statements .statement-stepper select{max-width:min(168px,54vw)!important}
body .financial-statements [data-statement-meta]{display:flex;flex-wrap:wrap;gap:1px 14px;overflow:clip;margin:0!important;white-space:normal!important}
body .financial-statements [data-statement-meta]>span{position:relative;max-width:100%;overflow-wrap:anywhere}
body .financial-statements [data-statement-meta]>span+span::before{content:"";position:absolute;top:.7em;left:-8px;width:2px;height:2px;background:currentColor;border-radius:50%}
body .financial-statements [data-statement-readout]{white-space:normal!important;overflow:visible!important}
body .financial-statements [data-statement-readout]:empty{display:none!important}
body .financial-statements .company-financial-table-wrap{min-height:72px;max-height:none;flex:0 1 auto;scrollbar-gutter:auto}
body .financial-statements th small{font-size:11px!important;line-height:16px!important}
body .financial-statements table{font-variant-numeric:tabular-nums!important}
body[data-sherlock-market] .financial-profile.financial-statements .company-financial-table-wrap table{
 min-width:0!important;width:100%!important;table-layout:fixed!important;border-collapse:separate!important;border-spacing:0!important
}
body[data-sherlock-market] .financial-profile.financial-statements table :is(th,td){
 min-width:0!important;max-width:none!important;white-space:normal!important;overflow-wrap:anywhere!important;
 text-overflow:clip!important;padding-block:7px!important;line-height:18px!important;border:none!important;
 box-shadow:inset 0 -1px var(--sherlock-border)!important
}
body[data-sherlock-market] .financial-profile.financial-statements table :is(th,td):not(:first-child){padding-inline:6px!important;text-align:right!important}
body[data-sherlock-market] .financial-profile.financial-statements table :is(th,td):first-child{width:var(--subject-width)!important;text-align:left!important}
body[data-sherlock-market] .financial-profile.financial-statements.statement-one table :is(th,td):first-child{width:35%!important}
@media(min-width:720px){
 body[data-sherlock-market] .financial-profile.financial-statements.statement-one table :is(th,td):first-child{width:230px!important}
}
@media(max-width:280px){
 body[data-sherlock-market] .financial-profile.financial-statements.statement-one table :is(th,td){font-size:12px!important;padding-inline:4px!important}
}
body[data-sherlock-market] .financial-profile.financial-statements table td{background:transparent!important}
body[data-sherlock-market] .financial-profile.financial-statements table th{vertical-align:bottom!important;white-space:normal!important;background:var(--sherlock-surface-muted,var(--sherlock-bg))!important}
body[data-sherlock-market] .financial-profile.financial-statements table th small{white-space:pre-line!important;margin-top:1px!important}
body[data-sherlock-market] .financial-profile.financial-statements table th[data-current-report]{color:var(--sherlock-control-primary)!important}
body[data-sherlock-market] .financial-profile.financial-statements table td[data-current-report]{font-weight:610!important}
body[data-sherlock-market] .financial-profile.financial-statements table tr[aria-selected=true] td{
 background:var(--sherlock-row-selected)!important
}
body[data-sherlock-market] .financial-profile.financial-statements table tr[aria-selected=true] td:first-child{
 box-shadow:inset 2px 0 var(--sherlock-control-primary),inset 0 -1px var(--sherlock-border)!important
}
body[data-sherlock-market] .financial-profile.financial-statements table tbody tr:not([aria-selected=true]):hover td{
 background:color-mix(in srgb,var(--sherlock-control-primary) 6%,var(--sherlock-bg))!important
}
body .financial-statements.statement-one :is(th,td):first-child{position:static}
body .financial-statements.statement-one th:first-child{position:sticky}
body .financial-statements.statement-one th small{white-space:pre-line!important}
body .financial-statements.statement-one td:not(:first-child){font-weight:560}
body .financial-statements.statement-one td:first-child small{display:inline;margin-inline-start:4px}
body .financial-statements.statement-one tr{height:auto!important}
body[data-sherlock-market] .financial-statements th small{font-weight:400!important;color:var(--sherlock-muted)}
body .financial-statements tbody tr{cursor:pointer}
body .financial-statements tbody tr:hover td{box-shadow:inset 0 0 0 999px color-mix(in srgb,var(--sherlock-control-primary) 5%,transparent)}
body .financial-statements [data-statement-readout]{border-top:1px solid var(--sherlock-border);margin-top:4px!important;padding-top:8px;flex:0 1 auto;min-height:56px;max-height:45vh;overflow:auto!important}
body .financial-statements [data-statement-readout] strong{display:block;color:var(--sherlock-text);margin-bottom:4px;font-size:12px}
body .financial-statements [data-report-end]{display:grid!important;grid-template-columns:minmax(38px,16%) 1fr minmax(0,max-content);align-items:center;column-gap:8px;text-align:left;background:none!important;color:var(--sherlock-muted)!important;border:none!important;width:100%;box-sizing:border-box;padding:4px!important;min-height:26px;font-size:12px!important;line-height:17px;white-space:normal!important;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
body .financial-statements [data-report-end]>span:last-child{justify-self:end;min-width:clamp(74px,19ch,42vw);text-align:right;color:var(--sherlock-text)!important}
body .financial-statements [data-report-end]:is([aria-pressed=true],:hover){background:var(--sherlock-row-selected)!important;color:var(--sherlock-text)!important}
body .financial-statements .statement-bar{position:relative;display:block;height:6px;border-radius:2px;background:var(--sherlock-surface-muted)}
body .financial-statements .statement-bar i{position:absolute;top:0;height:100%;background:var(--sherlock-control-primary);border-radius:2px;opacity:.64}
body .financial-statements [aria-pressed=true] .statement-bar i{opacity:1}
@media(max-width:345px){
 body .financial-statements.statement-one :is(th,td){padding:5px 4px!important}
}
}
`
export function renderFinancialFundamental(s){
 if(financialFundamentalDataIssue(s))return null
 if(s.variant==='company-profile'){
  const value=(r,k)=>r[k]===null?`未提供 <small>· ${esc(r.missing[k])}</small>`:k==='website'?`<a href="${esc(r[k])}" target="_blank" rel="noopener noreferrer">${esc(r[k])} ↗</a>`:k==='employeeCount'?r[k].toLocaleString('en-US')+' 人':esc(r[k])
  return {body:`<section class="financial-profile company-profile" data-workbench-chart-view="{}" data-workbench-view-key="company-profile"><div class="fundamental-controls"><label>公司<select data-company-select aria-label="选择公司资料">${s.companies.map(r=>`<option value="${esc(r.symbol)}">${esc(r.symbol+' · '+r.name)}</option>`).join('')}</select></label></div>${s.companies.map(r=>`<article data-company="${esc(r.symbol)}"><h3>${esc(r.name)}</h3><p><small>${esc(r.symbol+' · '+r.period)}</small></p><dl>${Object.entries(companyFields).map(([k,label])=>`<dt>${label}</dt><dd data-refresh-key="company:${esc(r.symbol)}:${k}" data-refresh-value="${esc(r[k])}">${value(r,k)}</dd>`).join('')}</dl><p>${r.registrations.length?r.registrations.map(v=>esc(v.label)+'：'+esc(v.value)).join(' · '):'登记信息未提供：'+esc(r.registrationsMissing)}</p><div class="company-introduction"><h4>公司简介</h4>${r.description.length?r.description.map(v=>`<p>${esc(v)}</p>`).join(''):`<p>未提供：${esc(r.descriptionMissing)}</p>`}</div></article>`).join('')}</section>`,script:`(${companyRuntime.toString()})();`}
 }
 if(s.variant==='financial-statements')return {body:'<section class="financial-profile financial-statements" data-workbench-chart-view="{}" data-workbench-view-key="financial-statements"><div class="fundamental-controls" data-market-toolbar><div data-statement-tabs data-market-views role="group" aria-label="报表公司" hidden></div><label>公司<select data-statement-symbol aria-label="报表公司"></select></label><label>报表<select data-statement-kind aria-label="财务报表类型"></select></label><div class="statement-dates" data-market-time><label>期间<select data-statement-period aria-label="报表期间"></select></label><div class="statement-stepper" role="group" aria-label="查看披露期"><button type="button" data-statement-prev aria-label="上一期" title="上一期">‹</button><select data-statement-window aria-label="选择报表截止期"></select><button type="button" data-statement-next aria-label="下一期" title="下一期">›</button></div></div></div><p data-statement-meta></p><div class="company-financial-table-wrap"><table aria-label="财务报表"><thead><tr></tr></thead><tbody></tbody></table></div><div data-statement-readout role="group" aria-label="选中科目各期对照"></div></section>',script:`(${statementRuntime.toString()})(${encode(s.datasets)},${encode(statements)});`}
 return null
}
