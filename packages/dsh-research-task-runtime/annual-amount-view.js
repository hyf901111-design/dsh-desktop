// Compare like-for-like annual line items. The upper columns have
// separate zero-based scales. The lower rows keep the unscaled figures.
export const amountStyle=`
.fy-list,.fy-rows{font-variant-numeric:tabular-nums}
.fy-cols,.fy-firm,.fy-year,.fy-labels{
 display:grid;grid-template-columns:minmax(0,.86fr) repeat(2,minmax(0,1.33fr)) minmax(96px,1fr);
 width:100%;text-align:right;align-items:center;gap:6px clamp(12px,3.2cqi,36px);padding-inline:7px
}
.fy-cols,.fy-labels{color:var(--muted);font-size:12px;align-items:baseline}
.fy-cols{padding-block:0 7px}
.fy-cols>span:first-child,.fy-firm>span:first-child,.fy-labels>span:first-child,.fy-year>span:first-child{text-align:left}
.fy-cols small{font-size:11px;margin-left:.38em;white-space:nowrap}
.fy-firm,.fy-year{border-radius:0;border-top:1px solid var(--rule);color:var(--sherlock-text);background:none}
.fy-firm{padding-block:8px 9px;font-size:clamp(13px,2.1cqi,15px);font-weight:560}
.fy-firm .ledger-bar{margin-top:5px;height:3px}
.fy-list .fy-date,.fy-year .fy-date{color:var(--muted);font-weight:400;font-size:12px}
.fy-firm[aria-pressed=true],.fy-year[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary);background:var(--wash)}
.fy-firm[aria-pressed=true] .fy-name,.fy-year[aria-pressed=true] .fy-stamp{color:var(--action);font-weight:650}
.fy-heading{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 8px;font-size:13px;padding:12px 7px 6px;border-top:1px solid var(--rule)}
.fy-heading strong{font-weight:620}
.fy-heading span{color:var(--muted);font-size:12px}
.fy-heading .fy-basis{margin-left:auto}
.fy-labels{padding-block:3px 6px}
.fy-year{min-height:32px;font-size:13px;font-weight:400;padding-block:6px}
.fy-year .fy-raw{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.fy-year .fy-raw small{display:none}
.fy-list .fy-firm:hover,.fy-rows .fy-year:hover{background:var(--soft)}
@container ledger (max-width:590px){
 .fy-year,.fy-cols,.fy-firm,.fy-labels{font-size:12px;padding-inline:5px}
 .fy-cols,.fy-firm,.fy-labels,.fy-year{grid-template-columns:minmax(0,.76fr) repeat(2,minmax(0,1.3fr)) 80px;column-gap:10px}
 .fy-cols small{display:block;font-size:11px}
 .fy-firm .fy-date,.fy-year .fy-date{font-size:11.5px}
 .fy-firm{font-size:13px}
 .fy-heading{padding-inline:5px}
}
@container ledger (max-width:488px){
 .fy-cols,.fy-firm{grid-template-columns:1fr 1fr 1fr;column-gap:12px}
 .fy-list .fy-date{display:none}
 .fy-labels{display:none}
 .fy-heading{padding-block:11px 8px}
 .fy-year{grid-template-columns:6em minmax(0,1fr);gap:1px 10px;font-size:12px;padding-block:6px}
 .fy-year .fy-date{grid-area:2/1;text-align:left;font-size:11px}
 .fy-year .fy-stamp{font-weight:570}
 .fy-year .fy-raw{grid-column:2;display:flex;gap:2px 6px;align-items:baseline;flex-wrap:wrap;justify-content:flex-end;white-space:normal}
 .fy-year .fy-raw small{display:inline;font-size:11px;color:var(--muted);margin-right:auto}
}
@container ledger (max-width:306px){
 .fy-cols,.fy-firm{column-gap:7px;font-size:12px;padding-inline:4px}
 .fy-cols{font-size:11px}
 .fy-cols small{margin:0}
 .fy-year{grid-template-columns:1fr auto;row-gap:3px}
 .fy-year .fy-date{grid-area:1/2;text-align:right}
 .fy-year .fy-raw{grid-column:1/-1}
 .fy-heading .fy-basis{margin-left:0}
}
/* The percentage has a distinct unit and range. Keep all three
   readings aligned with their amounts and original filing date. */
.fy-share :is(.fy-cols,.fy-firm,.fy-labels,.fy-year){
 grid-template-columns:minmax(0,.85fr) repeat(2,minmax(0,1.55fr)) minmax(92px,.85fr) 92px;
 column-gap:clamp(10px,2.1cqi,26px)
}
.fy-share .fy-value small{display:none}
.fy-share .fy-heading .fy-currency{margin-left:auto}
.fy-share .fy-heading .fy-basis{margin-left:0;white-space:normal;text-wrap:balance;text-align:right}
@container ledger (min-width:556px){
 .fy-share .fy-heading .fy-basis{border-left:1px solid var(--rule);padding-left:9px}
}
@container ledger (max-width:680px){
 .fy-share :is(.fy-cols,.fy-firm,.fy-labels,.fy-year){
  grid-template-columns:minmax(78px,.83fr) repeat(2,minmax(0,1.45fr)) minmax(78px,.85fr);
  column-gap:8px;font-size:12px
 }
 .fy-share .fy-cols .fy-date,.fy-share .fy-labels>span:last-child{display:none}
 .fy-share .fy-name,.fy-share .fy-stamp{grid-area:1/1}
 .fy-share .fy-year .fy-date,.fy-share .fy-firm .fy-date{display:block;grid-area:2/1;text-align:left;font-size:11px}
 .fy-share .fy-value,.fy-share .fy-raw{grid-row:1/3}
 .fy-share :is(.fy-year,.fy-firm){row-gap:2px}
}
@container ledger (max-width:555px){
 .fy-share .fy-heading .fy-basis{flex-basis:100%;text-align:left}
 .fy-share .fy-labels{display:none}
 .fy-share .fy-year{grid-template-columns:6em minmax(0,1fr);row-gap:2px;padding-block:8px;align-items:start}
 .fy-share .fy-year .fy-raw{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:1px 6px;grid-column:2;grid-row:auto}
 .fy-share .fy-year .fy-raw small{display:inline;margin-right:auto;font-size:11px;color:var(--muted)}
 .fy-share .fy-year .fy-stamp{font-weight:570}
 .fy-share .fy-firm .fy-date{display:none}
 .fy-share .fy-value{grid-row:auto}
}
@container ledger (max-width:414px){
 .fy-share .fy-cols{display:none}
 .fy-share .fy-firm{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px 7px;padding-block:8px 10px;font-size:12px}
 .fy-share .fy-firm .fy-name{grid-area:1/1/2/3;font-size:13px}
 .fy-share .fy-firm .fy-date{display:block;grid-area:1/3/2/4;text-align:right;white-space:nowrap;justify-self:end}
 .fy-share .fy-value{grid-row:2}
 .fy-share .fy-value small{display:block;color:var(--muted);font-size:10.5px;font-weight:400;line-height:1.35;margin-bottom:3px}
 .fy-share .fy-value:nth-child(2){text-align:left}
}
@container ledger (max-width:327px){
 .fy-share .fy-year{grid-template-columns:1fr auto}
 .fy-share .fy-year .fy-date{grid-area:1/2;text-align:right}
 .fy-share .fy-year .fy-raw{grid-column:1/-1}
}
`

export function drawReportedAmounts(area,ctx){
 const {btn,el,d,measures,person,current,choose,data,ledgerNumber,plotTone,scale}=ctx
 const {ledger,series,ticks}=d
 const share=measures.length===3
 const grouped=(cls,label)=>{
  const section=el(area,'div',share?cls+' fy-share':cls)
  section.setAttribute('role','group')
  section.setAttribute('aria-label',label)
  return section
 }
 const cell=(parent,text,cls)=>el(parent,'span',cls,text)
 const lookup=(i,t)=>data.rows[ledger.members.get(series[i].name)?.get(t)]
 const yuan=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:20})
 const raw=value=>Number.isFinite(value)?yuan.format(value):'缺测'
 const unit=m=>m.unit==='%'?'%':' 元'
 const reported=(row,m)=>{
  const value=row?.[m.column]
  return m.unit==='%'&&Number.isFinite(value)?value.toFixed(4):raw(value)
 }
 const top=grouped('fy-list',ticks[current]+' 年各公司年报，选择公司核对历年原值')
 const header=el(top,'div','fy-cols')
 cell(header,'公司')
 const range=measures.map(m=>{
  const h=cell(header,m.name)
  el(h,'small','',m.unit)
  const values=m.series.map(s=>s.values[current]).filter(Number.isFinite)
  return [Math.min(0,...values),Math.max(0,...values)]
 })
 cell(header,'披露日','fy-date')
 for(const [i,s] of series.entries()){
  const source=lookup(i,ticks[current])
  const row=btn(top,'fy-firm','',()=>choose(i,current),'fy-firm-'+i)
  row.setAttribute('aria-pressed',String(i===person))
  cell(row,s.name,'fy-name')
  const label=[s.name,ticks[current]+' 年报']
  measures.forEach((m,k)=>{
   const value=m.series[i].values[current]
   const v=cell(row,Number.isFinite(value)?ledgerNumber(value,m):'缺测','fy-value')
   if(share){
    const caption=el(v,'small','',m.name+' '+m.unit)
    v.prepend(caption)
   }
   const exactAmount=reported(source,m)
   label.push(m.name+' '+exactAmount+(exactAmount==='缺测'?'':unit(m)))
   v.title=label.at(-1)
   const [lo,hi]=range[k]
   if(!Number.isFinite(value)||!(hi>lo))return
   const bar=el(v,'span','ledger-bar')
   bar.setAttribute('aria-hidden','true')
   bar.style.setProperty('--series',plotTone(k))
   const left=scale(0,lo,hi)*100,right=scale(value,lo,hi)*100
   const mark=el(bar,'i')
   mark.style.left=Math.min(left,right)+'%'
   mark.style.width=Math.abs(left-right)+'%'
   if(lo<0)el(bar,'b').style.left=left+'%'
  })
  const day=source?.at(-2)??'—'
  label.push('披露日 '+day)
  row.setAttribute('aria-label',label.join('，'))
  cell(row,day,'fy-date')
 }
 const firm=series[person]
 const history=grouped('fy-rows',firm.name+(share?' 年报金额和归母净利率':' 年报原值，单位为人民币元'))
 const group=el(history,'div','fy-heading')
 el(group,'strong','',firm.name)
 const code=lookup(person,ticks[current])?.[ledger.code]
 if(code)cell(group,code)
 if(share)cell(group,'金额单位为元','fy-currency')
 cell(group,share?'归母净利率 = 归母净利润 ÷ 营业收入 × 100%':'年报原值 · 元','fy-basis')
 const headings=el(history,'div','fy-labels')
 for(const title of ['年报',...measures.map(m=>m.name),'披露日'])cell(headings,title)
 for(let j=ticks.length-1;j>=0;j--){
  const year=ticks[j],source=lookup(person,year)
  const row=btn(history,'fy-year','',()=>choose(person,j),'fy-year-'+j)
  row.setAttribute('aria-pressed',String(j===current))
  cell(row,year,'fy-stamp')
  const label=[firm.name,year+' 年报']
  for(const m of measures){
   const value=reported(source,m)
   const figure=el(row,'span','fy-raw')
   el(figure,'small','',m.name)
   cell(figure,value+(value!=='缺测'&&m.unit==='%'?'%':''))
   label.push(m.name+' '+value+(value==='缺测'?'':unit(m)))
  }
  const day=source?.at(-2)??'—'
  label.push('披露日 '+day)
  row.setAttribute('aria-label',label.join('，'))
  cell(row,day,'fy-date')
 }
 const audit=el(area,'details','ledger-audit')
 const summary=el(audit,'summary')
 el(el(summary,'span'),'strong','','口径')
 if(data.note)el(audit,'div','hint',data.note)
 el(audit,'div','hint','上表的横条按各自列的数值范围从零绘制，不能跨列比较长度。下表保留原始金额。')
 return audit
}
