// Only used after compositionData has reconciled every pair with the
// original observations. Missing values change the population, so never
// compare a partial year to the full group, even if two levels are known.
export function annualSpreads({ticks,series}){
 const years=ticks.map((year,j)=>{
  const levels=series.map(r=>r.values[j])
  if(!levels.every(Number.isFinite))return {year,j,v:null}
  const top=Math.max(...levels),bottom=Math.min(...levels)
  const v=top-bottom
  if(!Number.isFinite(v))return {year,j,v:null}
  const names=n=>series.filter((_,i)=>levels[i]===n).map(r=>r.name).join('、')
  return {year,j,v,basis:!v?'各项相同':names(top)+' − '+names(bottom)}
 })
 const complete=years.filter(y=>y.v!==null)
 const extreme=f=>{
  const n=f(...complete.map(y=>y.v))
  return complete.filter(y=>y.v===n)
 }
 return {years,missing:years.length-complete.length,high:extreme(Math.max),low:extreme(Math.min)}
}

export function drawAnnualSpreads(p,{s,d,current,btn,el,named,choose,pigment,scale,pick},spans,plot,open){
 const {years,high,low,missing}=spans
 // Keep the numbers aligned. Show enough digits to distinguish adjacent
 // ranks and full-year extremes, retaining raw observations on demand.
 const precise=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',Math.abs(v)<.001&&v!==0?
  {maximumSignificantDigits:4}:{maximumFractionDigits:6}):'—'
 const format=values=>{
  const distinct=new Set(values.filter(Number.isFinite).map(precise))
  let digits=2
  const text=v=>!Number.isFinite(v)?'—':Math.abs(v)<.1&&v!==0?v.toLocaleString('zh-CN',{maximumSignificantDigits:Math.max(3,digits)}):
   v.toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits})
  while(digits<6&&new Set(values.filter(Number.isFinite).map(text)).size<distinct.size)digits++
  return text
 }
 const number=format(years.map(y=>y.v)),level=format(s.ranked.map(r=>r.level))
 const amount=y=>y.v===null?'数据不全':number(y.v)+' '+s.differenceUnit
 const describe=y=>y.v===null?y.year+' 年数据不全':y.year+' 年，'+y.basis+'，相差 '+amount(y)
 const group=el(p,'div','annual-gap')
 const main=el(group,'div','comparison gap-plot')
 const heads=el(main,'div','gap-head')
 function jump(hits,title,key){
  const index=hits.findIndex(y=>y.j===current)
  const year=hits[Math.max(0,index)]
  const label=(hits.length>1?'并列':'')+title
  const block=el(heads,'div','gap-fact')
  const act=btn(block,'','',()=>choose(-1,year.j),key)
  el(act,'span','hint',label+' · '+year.year)
  const value=el(act,'b','',number(year.v))
  value.title=precise(year.v)+' '+s.differenceUnit
  el(value,'small','unit',s.differenceUnit)
  el(act,'span','gap-basis',year.basis)
  named(act,label+'，'+describe(year))
  act.setAttribute('aria-current',String(year.j===current))
  if(hits.length>1)pick(block,['查看 '+hits.length+' 个年份',...hits.map(y=>y.year)],index+1,label+'的年份',
   i=>{if(i>0)choose(-1,hits[i-1].j)},key+'-years')
 }
 if(high.length){
  if(high.length===years.length-missing)jump(high,high.length===1?'差距':'各年差距相同','gap-widest')
  else {
   jump(high,'最大差距','gap-widest')
   jump(low,'最小差距','gap-closest')
  }
  plot(main,years.map(y=>y.v),j=>describe(years[j]),number)
 }else el(heads,'span','hint','所选区间没有数据齐全的年份')
 if(missing)el(main,'span','hint gap-missing',missing+' 个年份数据不全，未纳入比较')
 const side=el(group,'div','gap-inspect')
 const reading=el(side,'div','gap-reading')
 el(reading,'b','',s.at+' 年排名')
 const here=years[current],prev=years[current-1]
 const gap=el(reading,'span','hint',here.v===null?'数据不全':'高低差 '+amount(here))
 if(here.v!==null)gap.title=precise(here.v)+' '+s.differenceUnit
 const table=el(side,'table','gap-ranks')
 table.setAttribute('aria-label',s.at+' 年各项原值排名')
 const body=el(table,'tbody')
 const order=[...s.ranked,...s.people.filter(r=>!Number.isFinite(r.level))]
 for(const row of order){
  const tr=el(body,'tr')
  const th=el(tr,'th')
  th.scope='row'
  const valid=Number.isFinite(row.level)
  el(th,'span','hint',valid?s.ranked.findIndex(r=>r.level===row.level)+1:'—')
  el(th,'span','',row.name)
  const meter=el(tr,'td','gap-meter')
  if(valid){
   const zero=scale(0,s.min,s.max),value=scale(row.level,s.min,s.max)
   const track=el(meter,'div')
   const bar=el(track,'i')
   bar.style.setProperty('--ink',pigment(row.i))
   bar.style.left=(100*Math.min(zero,value))+'%'
   bar.style.width=(100*Math.abs(value-zero))+'%'
   track.style.setProperty('--origin',(100*zero)+'%')
  }
  const cell=el(tr,'td','',valid?level(row.level)+s.unit:'缺测')
  if(valid)cell.title=precise(row.level)+s.unit
 }
 // A missing observation or a skipped calendar year breaks this comparison.
 const year=t=>/^\d{4}年?$/u.test(t)?parseInt(t,10):NaN
 if(Number.isFinite(here.v)&&Number.isFinite(prev?.v)&&year(here.year)===year(prev.year)+1){
  const diff=here.v-prev.v
  const delta=Math.abs(diff)<=Math.max(here.v,prev.v)*1e-12?0:diff
  const note=el(side,'div','gap-change')
  el(note,'span','hint','较 '+year(prev.year)+' 年')
  const exact=precise(Math.abs(delta))
  const result=el(note,'span','',delta===0?'持平':(delta>0?'扩大 ':'收窄 ')+number(Math.abs(delta))+' '+s.differenceUnit)
  result.title=delta===0?'持平':(delta>0?'扩大 ':'收窄 ')+exact+' '+s.differenceUnit
 }
 if(years[current].v>0){
  const a=s.ranked[0],b=s.ranked.at(-1)
  const link=btn(side,'inline','对照 '+a.name+' 与 '+b.name+' ›',()=>open(a.i,b.i),'gap-endpoints')
  named(link,'在两两对照中查看 '+s.at+' 年的'+a.name+'与'+b.name)
 }
}

export const annualSpreadStyle=`
.annual-gap{display:grid;gap:12px;font-variant-numeric:tabular-nums}
.gap-head{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.gap-fact{display:grid;justify-items:start;align-content:start;gap:2px}
.gap-fact+.gap-fact{border-inline-start:1px solid var(--rule);padding-inline-start:clamp(8px,2cqi,16px)}
.gap-fact>button{display:grid;gap:2px;text-align:start;padding:2px 6px;border-radius:3px;max-width:100%}
.gap-fact b{font-size:clamp(19px,4.2cqi,24px);font-weight:580;line-height:1.22}
.gap-fact .unit{font-size:12px;white-space:nowrap}
.gap-fact:first-child b,.gap-fact>button:hover .hint{color:var(--action)}
.gap-basis{font-size:12px;font-weight:500}
.gap-plot .bridge{flex:1 0 clamp(102px,18cqi,150px);height:clamp(102px,18cqi,150px);max-height:220px;margin-block-start:9px}
.gap-plot .range>span:not(.middle){position:relative;top:16%;transform:translateY(-50%)}
.gap-plot .delta-bars:has(.above)::after{content:'';position:absolute;inset:16% 0 auto;border-block-start:1px dashed var(--rule);pointer-events:none;z-index:-1}
.gap-plot .delta-bars{isolation:isolate}
.gap-plot .bridge.labeled{margin-block-end:18px}
.gap-plot .mark:not([aria-pressed=true]) .above{opacity:.68}
.gap-plot .mark[aria-pressed=true]{box-shadow:none;background:none}
.gap-plot .mark[aria-pressed=true] .above{background:var(--primary)}
.gap-plot .mark[aria-pressed=true] .tick{color:var(--action);font-weight:650}
.gap-inspect{border-block-start:1px solid var(--rule);padding-block-start:10px;display:grid;align-content:start;gap:5px}
.gap-reading{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 8px}
.gap-reading b{font-size:14px}
.gap-reading{padding-block-end:4px;border-block-end:1px solid var(--rule)}
.gap-change{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:3px 8px;font-size:12px;border-block-start:1px solid var(--rule);padding-block:8px 2px}
.gap-change>span+span{font-weight:550}
.gap-ranks{width:100%;font-size:13px;line-height:1.35;border-spacing:0}
.gap-ranks th,.gap-ranks td{padding:8px 0}
.gap-ranks tr+tr>*{border-top:1px solid var(--rule)}
.gap-ranks th{text-align:left;font-weight:500}
.gap-ranks th .hint{display:inline-block;width:20px}
.gap-ranks td:last-child{text-align:right;font-weight:560;white-space:nowrap}
.gap-ranks .gap-meter{width:35%;padding-inline:10px}
.gap-meter div{position:relative;height:7px;background:var(--wash)}
.gap-meter div:before{content:'';position:absolute;left:var(--origin);inset-block:-2px;border-inline-start:1px solid var(--muted)}
.gap-meter i{position:absolute;top:0;height:100%;background:color-mix(in srgb,var(--ink) 64%,var(--sherlock-text))}
@supports (color:oklch(from white l c h)){
 .gap-meter i{background:oklch(from var(--ink) min(l,.57) c h)}
}
:host-context([data-sherlock-theme="dark"]) .gap-meter i{background:var(--ink)}
.gap-inspect .inline{padding-inline:0;text-align:start;justify-self:start}
.gap-missing{margin-top:6px}
@container (min-width:590px){
 .annual-gap{grid-template-columns:minmax(0,1fr) clamp(248px,32cqi,350px);gap:18px}
 .gap-inspect{padding:3px 0 0 18px;border-block-start:none;border-inline-start:1px solid var(--rule)}
 .gap-inspect:not(:has(.gap-change)){gap:8px}
 .gap-ranks th,.gap-ranks td{padding-block:10px}
}
@container (max-width:265px){
 .gap-head{grid-auto-flow:row;gap:8px}
 .gap-fact+.gap-fact{border:0;border-block-start:1px solid var(--rule);padding:6px 0 0}
 .gap-ranks .gap-meter{display:none}
}
`
