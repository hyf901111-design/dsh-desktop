export const filingStyle=`
.filing-tools,.filing-gap,.filing-point{display:flex;align-items:baseline;flex-wrap:wrap}
.filing-tools{gap:4px 14px;align-items:center;padding:0 0 7px;font-size:12px}
.filing-tools select{padding-inline:3px;max-width:100%;field-sizing:content;background:transparent;border:none;font-size:13px;font-weight:590}
.filing-gap{gap:1px 6px;color:var(--muted)}
.filing-gap strong{font-size:clamp(14px,2.3cqi,17px);color:var(--sherlock-text)}
.ledger .filing-toggle{min-height:28px;margin-inline-start:auto;font-size:12px;color:var(--action);padding-inline:5px}
.ledger-strip:has(.filing-toggle){align-items:baseline;gap:2px 9px}
.ledger-strip:has(.filing-toggle) .ledger-basis{order:3;flex:1 0 100%;margin-left:0}
.ledger-strip:has(.filing-toggle) .filing-toggle{order:2}
.filing-cols,.filing-entry{
 display:grid;grid-template-columns:minmax(0,1.16fr) minmax(0,1.08fr) minmax(0,1fr) minmax(0,1.05fr) minmax(0,1fr) minmax(0,1.18fr);
 width:100%;gap:clamp(7px,1.8cqi,20px);text-align:right;align-items:center;padding-inline:6px
}
.filing-cols,.filing-entry small,.filing-date,.filing-point{font-size:12px;color:var(--muted);font-weight:400}
.filing-cols{border-top:1px solid var(--rule);padding-block:6px;align-items:end}
.filing-cols span:first-child,.filing-entry .filing-name{text-align:left}
.filing-cols .filing-primary{color:var(--sherlock-text);font-weight:620}
.filing-cols small{display:block;font-size:11px}
.filing-entry{font-size:clamp(12px,1.98cqi,15px);border-radius:0;padding-block:9px;border-top:1px solid var(--rule);min-height:43px}
.filing-entry[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary)}
.filing-entry .filing-name{font-size:13px;font-weight:560}
.filing-entry .filing-primary{font-weight:650}
.filing-entry .ledger-bar{height:3px}
.filing-entry .filing-secondary :is(small,i){display:none}
.filing-date{order:6}
@container ledger (min-width:345px){
 .filing-date+.filing-secondary,.filing-entry .filing-primary{position:relative}
 .filing-entry .ledger-bar{position:absolute;inset-inline:0;bottom:-5px;margin-top:0}
 .filing-date+.filing-secondary::before{content:'';position:absolute;left:2px;top:50%;height:1.3em;width:1px;background:var(--rule);transform:translateY(-50%)}
}
.filing-change{font-variant-numeric:tabular-nums}
.filing-point b{font-weight:560;color:var(--sherlock-text)}
.filing-point .filing-disclosure,.filing-point .filing-yoy{display:none}
.filing-point{border-top:1px solid var(--rule);padding:7px 6px;gap:4px 12px}
.filing-point strong{color:var(--sherlock-text)}
.filing-caption{font-size:11px;color:var(--muted);margin-left:auto}
@container ledger (max-width:636px){
 .filing-cols,.filing-entry{grid-template-columns:1.15fr 1.04fr 1fr 1fr .97fr}
 .filing-date,.filing-point .filing-readings{display:none}
 .filing-point .filing-disclosure{display:inline}
}
@container ledger (max-width:474px){
 .filing-tools{gap:3px 9px}
 .filing-gap{order:3;flex-basis:100%}
 .filing-cols,.filing-entry{grid-template-columns:1fr 1fr 1fr 1fr;gap:5px;font-size:12px;padding-inline:4px}
 .filing-cols{font-size:11px}
 .filing-entry .filing-name{font-size:12px}
 .filing-change,.filing-caption{display:none}
 .filing-point .filing-yoy{display:inline}
 .filing-date+.filing-secondary::before{display:none}
 .ledger-strip:has(.filing-toggle){display:grid;grid-template-columns:1fr auto;align-items:center;gap:3px}
 .ledger-strip:has(.filing-toggle) strong,.ledger-strip:has(.filing-toggle) .ledger-basis{grid-column:1/-1}
 .ledger-strip:has(.filing-toggle) .filing-toggle{grid-area:1/2}
 .filing-point{font-size:11.5px;padding-inline:4px}
}
@container ledger (max-width:344px){
 .filing-cols,.filing-entry{grid-template-columns:repeat(6,minmax(0,1fr));row-gap:3px;column-gap:7px}
 .filing-point .filing-yoy{display:none}
 .filing-change{display:block}
 .filing-cols .filing-secondary{display:none}
 .filing-entry .filing-secondary{font-size:11.5px;display:flex;align-items:baseline;gap:3px;flex-wrap:wrap;min-width:0}
 .filing-entry .filing-secondary :is(small,i){display:inline;font-size:11px;font-style:normal;font-weight:400}
 .filing-entry{padding-block:7px}
 :is(.filing-entry,.filing-cols)>span{grid-column:span 2}
 .filing-entry .filing-secondary{grid-column:span 3}
 .filing-entry .filing-secondary:last-child{justify-content:flex-end}
 .filing-tools{padding-inline:1px}
 .filing-cols .filing-primary,.filing-change{white-space:normal}
}
@container ledger (max-width:246px){
 .filing-cols,.filing-entry{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}
 :is(.filing-entry,.filing-cols)>span{grid-column:auto}
 .filing-point .filing-yoy{display:inline}
 .filing-change{display:none}
 .filing-entry .filing-secondary{grid-column:1/-1;justify-content:space-between}
 .filing-entry .filing-secondary:last-child{justify-content:space-between}
 .filing-tools .filing-toggle{padding-inline:2px}
}
`
// A filing has a company and a year. Keep all companies visible at once.
// Only show related amounts from the reconciled annual income schema, never
// infer a profit basis from how a number is formatted.
export function drawFilingGroup(area,ctx,{selectMetric,number,switchMode,drawBar}){
 const {el,btn,pick,d,measures,active,current,person,sourceRow,exact,choose,data}=ctx
 const {series,ledger,ticks}=d
 const stamp=ledger.metadata.find(i=>/^(?:披露日|披露日期|公告日期)$/u.test(data.columns[i]))
 const year=ticks[current]
 const previous=current>0&&Number(ticks[current-1])+1===Number(year)?current-1:-1
 const at=(m,i)=>m.series[i].values[current]
 const points=series.map((s,i)=>({s,i,v:at(d,i)})).sort((a,b)=>
  a.v===null?Number(b.v!==null):b.v===null?-1:b.v-a.v||a.i-b.i)
 const valid=points.filter(p=>Number.isFinite(p.v))
 const high=valid[0]?.v,low=valid.at(-1)?.v
 const deltaUnit=d.unit==='%'?'百分点':d.unit
 const selectedRate=d.rate?d:measures.find(m=>m.rate?.income===d.column)??measures.find(m=>m.rate?.profit==='归母净利润')
 const refs=selectedRate?[selectedRate.rate.sales,selectedRate.rate.income,selectedRate.column]:[]
 const related=[...new Set([...refs.map(i=>measures.find(m=>m.column===i)),...measures])].filter(m=>m&&m!==d).slice(0,2)
 const change=i=>{
  const a=at(d,i),b=series[i].values[previous]
  return Number.isFinite(a)&&Number.isFinite(b)&&Number.isFinite(a-b)?a-b:null
 }
 const tools=el(area,'div','filing-tools')
 pick(tools,measures.map(m=>m.name),active,'按指标从高到低排列',selectMetric,'filing-metric')
 const gap=el(tools,'span','filing-gap')
 if(valid.length>1&&Number.isFinite(high-low)){
  el(gap,'span','',valid.length===series.length?'最高与最低相差':valid.length+' 家有值，极差')
  el(gap,'strong','',number(high-low,d)+' '+deltaUnit)
 }else el(gap,'span','','同年有值的公司不足两家')
 switchMode(tools)
 const labels=el(area,'div','filing-cols')
 el(labels,'span','',data.columns[0])
 function column(cls,title,unit){
  const cell=el(labels,'span',cls,title)
  if(unit)el(cell,'small','',unit)
 }
 column('filing-primary',d.name+' ↓',d.unit)
 column('filing-change','较上年',deltaUnit)
 column('filing-date',data.columns[stamp])
 for(const m of related)column('filing-secondary',m.name,m.unit)
 const lo=Math.min(0,low??0),hi=Math.max(0,high??0)
 const amount=(v,m,signed=false)=>Number.isFinite(v)?number(v,m,signed):'—'
 const rowName=(s,i)=>s.name+'，'+d.name+' '+(at(d,i)===null?'缺测':amount(at(d,i),d)+d.unit)
 for(const {s,i,v} of points){
  const row=btn(area,'filing-entry','',()=>choose(i,current),'filing-'+i)
  row.setAttribute('aria-pressed',String(i===person))
  const source=sourceRow(i),day=source?.[stamp]??'—',diff=change(i)
  const name=el(row,'span','filing-name',s.name)
  const focus=el(row,'span','filing-primary',v===null?'缺测':number(v,d))
  name.title=ledger.code===undefined?s.name:source?.[ledger.code]??s.name
  focus.title=v===null?'缺测':exact(source?.[d.column])+' '+(d.rawUnit??d.unit)
  drawBar(focus,i,v,lo,hi)
  el(row,'span','filing-change',amount(diff,d,true))
  el(row,'span','filing-date',day)
  const assist=[rowName(s,i),'较上年 '+(diff===null?'无可比数据':number(diff,d,true)+deltaUnit),'披露日 '+day]
  for(const m of related){
   const value=amount(at(m,i),m)
   const field=el(row,'span','filing-secondary')
   el(field,'small','',m.name)
   const figure=el(field,'span','',value)
   if(value!=='—')el(figure,'i','',m.unit)
   field.title=m.name+' '+value+' '+m.unit
   assist.push(field.title)
  }
  row.setAttribute('aria-label',assist.join('，'))
 }
 const info=el(area,'div','filing-point')
 const diff=change(person),day=sourceRow(person)?.[stamp]
 el(info,'strong','',series[person].name)
 if(day)el(info,'span','filing-disclosure','披露日 '+day)
 const last=series[person].values[previous],now=at(d,person)
 const explain=diff!==null?'较 '+ticks[previous]+' 年 '+number(diff,d,true)+' '+deltaUnit:
  now===null?'当年缺测':'上年无可比数据'
 el(info,'span','filing-yoy',explain)
 const readings=el(info,'span','filing-readings')
 if(diff===null)readings.textContent=explain
 else{
  // Retain more precision here than in a compact rank. Calculate the
  // change from source amounts, never from the rounded display strings.
  const operand=n=>d.rawUnit==='元'&&Math.abs(n)>=.1?
   n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:4})+' '+d.unit:
   number(n,d)+(d.unit==='%'?'':' ')+d.unit
  el(readings,'span','',ticks[previous]+' 年 ')
  el(readings,'b','',operand(last))
  el(readings,'span','',' → '+year+' 年 ')
  el(readings,'b','',operand(now))
 }
 if(d.rate)el(info,'span','filing-caption',d.rate.profit+' ÷ '+d.rate.label+' × 100%')
 return points.map(p=>p.i)
}
