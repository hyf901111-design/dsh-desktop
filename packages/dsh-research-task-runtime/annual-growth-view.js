// The only inputs are the published, unscaled amounts behind an
// already verified annual parent-margin series. Never divide amounts
// rounded for presentation, bridge a missing year, or sort rounded rates.
export function annualGrowth(data,fields){
 const margin=fields?.find(m=>m.name==='归母净利率'&&m.unit==='%'&&m.rate?.label==='营业收入')
 if(!margin?.ledger||data.columns[0]!=='公司'||data.columns[margin.ledger.when]!=='年报')return
 const {ticks,series,ledger,rate}=margin,release=data.columns.indexOf('披露日')
 if(release<0||series.length<2||series.length>4||ticks.length<3||ticks.length>10||
    !ticks.every((t,j)=>/^\d{4}$/u.test(t)&&(!j||Number(t)===Number(ticks[j-1])+1)))return
 const periods=[]
 for(const [j,year] of ticks.entries()){
  const ranked=[]
  for(const [i,{name}] of series.entries()){
   const index=ledger.members.get(name)
   const row=data.rows[index?.get(year)]
   const prior=j?data.rows[index?.get(ticks[j-1])]:undefined
   if(!row||typeof row[release]!=='string'||!Number.isFinite(row[rate.sales])||row[rate.sales]<=0||
      !Number.isFinite(row[rate.income])||!Number.isFinite(row[margin.column])||j&&!prior)return
   const sales=row[rate.sales],profit=row[rate.income],base=prior?.[rate.sales]
   const change=j?(sales/base-1)*100:null
   if(j&&!Number.isFinite(change))return
   ranked.push({i,name,sales,profit,base,change,margin:row[margin.column],date:row[release],previous:prior?.[release],code:row[ledger.code]})
  }
  if(j)ranked.sort((a,b)=>b.change-a.change||a.i-b.i)
  const spread=j?ranked[0].change-ranked.at(-1).change:null
  periods.push({year,ranked,spread})
 }
 return periods
}

// The source index and cursor are shared with the margin trend,
// annual statement and the original row selected in the table.
export function drawGrowth(area,ctx,periods){
 const {el,btn,named,pigment,choose,navigate,d,person,current,exact}=ctx
 const years=d.ticks.map((t,j)=>({...periods.find(p=>p.year===t),j}))
 const selected=years[current],known=years.filter(p=>p.spread!==null)
 const rates=known.flatMap(p=>p.ranked.map(r=>r.change))
 const low=Math.min(0,...rates),high=Math.max(0,...rates)
 const x=n=>high>low?100*(n-low)/(high-low):50
 const number=(v,n=2)=>v.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n})
 const pct=(v,n=2)=>v===null?'基期':(v>0?'+':'')+number(v,n)+'%'
 const amount=v=>Math.abs(v)<5e5&&v!==0?Number((v/1e8).toPrecision(3)).toString():number(v/1e8)
 const labels=r=>r.name+' '+pct(r.change,4)
 const grid=el(area,'div','yg')
 const heading=el(grid,'div','yg-heading')
 el(heading,'strong','',selected.year+' 年')
 if(selected.spread===null)el(heading,'span','hint','基期，不计算同比')
 else{
  const delta=el(heading,'span','yg-difference')
  el(delta,'span','yg-subject','营收同比')
  el(delta,'span','','相差')
  el(delta,'b','',number(selected.spread,4))
  el(delta,'span','','个百分点')
 }
 if(known.length){
  const peak=Math.max(...known.map(p=>p.spread))
  const maxima=known.filter(p=>Math.abs(p.spread-peak)<1e-10)
  const at=maxima.findIndex(p=>p.j===current)
  const top=maxima[(at+1)%maxima.length]
  const together=maxima.length>1
  const label=(together?'并列最大':'最大分化')+(at<0||together?' · '+top.year:'')
  if(at>=0&&!together)el(heading,'span','yg-tag',label)
  else named(btn(heading,'link yg-jump',label,()=>choose(person,top.j),'growth-peak'),
   '定位同比差距最大的年份 · '+maxima.map(p=>p.year).join('、'))
  // Reserve one shared numeric column for the entire series. Changing
  // the selected year must not shift the scale or change its precision.
  const places=Math.max(...known.map(p=>number(p.spread,4).length))
  grid.style.setProperty('--spread-width',Math.min(places+1,14)+'ch')
  const header=el(grid,'div','yg-line yg-axis')
  el(header,'span','','年报')
  const scale=el(header,'span','yg-scale')
  el(scale,'span','',number(low,1)+'%')
  el(scale,'span','hint','营收同比')
  el(scale,'span','',number(high,1)+'%')
  const gap=el(header,'span','','差距')
  gap.title='单位为百分点'
  for(const p of known){
   const row=btn(grid,'yg-line','',()=>choose(person,p.j),'growth-year-'+p.year)
   row.setAttribute('aria-pressed',String(p===selected))
   row.onkeydown=navigate
   const isPeak=maxima.includes(p)
   row.toggleAttribute('data-peak',isPeak)
   el(row,'span','yg-year',p.year)
   const band=el(row,'span','yg-band')
   const rail=el(band,'span','yg-rail')
   if(low<0&&high>0)el(rail,'i','yg-zero').style.left=x(0)+'%'
   const line=el(rail,'i','yg-span')
   line.style.left=x(p.ranked.at(-1).change)+'%'
   line.style.right=100-x(p.ranked[0].change)+'%'
   const dots=p.ranked.map(item=>{
    const dot=el(rail,'i','yg-point')
    dot.style.left=x(item.change)+'%'
    dot.style.backgroundColor=pigment(item.i)
    return {dot,at:x(item.change)}
   })
   // Same scale across years. Only stagger vertically when two markers
   // would hide each other. Coincident rates stay at the same x-position.
   const separate=()=>{
    const width=rail.clientWidth
    if(!width)return
    for(let i=0,j;i<dots.length;i=j){
     j=i+1
     while(j<dots.length&&(dots[j-1].at-dots[j].at)*width<960)j++
     const stride=j-i===4?7:j-i===3?9:10
     for(let k=i;k<j;k++){
      const dot=dots[k].dot
      dot.style.top='calc(50% + '+((k-i)-(j-i-1)/2)*stride+'px)'
      dot.toggleAttribute('data-dense',j-i>=3)
     }
    }
   }
   ctx.onResize(rail,separate)
   el(row,'b','yg-value',number(p.spread,4))
   named(row,p.year+' 年'+(isPeak?' · '+(together?'并列':'')+'最大差距':'')+' · '+number(p.spread,4)+' 个百分点 · '+p.ranked.map(labels).join('、'))
  }
 }
 const table=el(grid,'div','yg-readings')
 const fields=['公司','营收同比','归母净利率','营收','归母净利','披露日']
 const header=el(table,'div','yg-row yg-labels')
 for(const [i,name] of fields.entries()){
  const cell=el(header,'span','',name)
  if(i===3||i===4)el(cell,'small','','亿元')
 }
 for(const r of selected.ranked){
  const row=btn(table,'yg-row','',()=>choose(r.i,current),'growth-firm-'+r.i)
  row.setAttribute('aria-pressed',String(person===r.i))
  row.onkeydown=navigate
  const label=el(row,'strong','yg-name')
  el(label,'i').style.backgroundColor=pigment(r.i)
  el(label,'span','',r.name)
  el(row,'b','',pct(r.change))
  el(row,'span','',number(r.margin)+'%')
  el(row,'span','',amount(r.sales))
  el(row,'span','',amount(r.profit))
  el(row,'span','',r.date)
  named(row,selected.year+' 年 · '+labels(r)+' · 归母净利率 '+number(r.margin,4)+'% · 披露 '+r.date)
 }
 const r=selected.ranked.find(x=>x.i===person)
 const audit=el(grid,'details','ledger-audit yg-audit')
 const summary=el(el(audit,'summary'),'span')
 el(summary,'strong','',r.name+' · 核对原数')
 el(summary,'span','hint','披露 '+r.date)
 const line=el(audit,'div','yg-amounts')
 for(const [name,value] of [['营业收入',r.sales],['归母净利润',r.profit],['上年营业收入',r.base]]){
  if(value===undefined)continue
  const item=el(line,'div')
  el(item,'span','hint',name)
  el(item,'b','',exact(value)+' 元')
 }
 const text=el(audit,'div','yg-calc')
 if(r.change!==null)el(text,'div','','营收同比 = (本年营收 ÷ 上年营收 − 1) × 100% = '+pct(r.change,4))
 else el(text,'div','','基期只作下一年同比的分母，不引入区间外年报。')
 el(text,'div','','归母净利率 = 归母净利润 ÷ 营业收入 × 100% = '+number(r.margin,4)+'%')
 el(text,'div','hint',[r.code,'本期披露 '+r.date,r.previous?'上期披露 '+r.previous:''].filter(Boolean).join(' · '))
 if(selected.spread!==null)el(text,'div','hint','差距取当年最高与最低的营收同比之差，单位为百分点。各项均按原值计算。')
 return audit
}

export const growthStyle=`
.growth-slot{container:growth / inline-size}
.yg{font-size:13px;overflow-wrap:anywhere;line-height:1.45}
.yg-heading{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 7px;padding:0 6px 7px}
.yg-heading strong{font-size:15px}
.yg-difference{display:inline-flex;align-items:baseline;white-space:nowrap}
.yg-heading b{margin-inline:5px;font-size:clamp(17px,3.2cqi,21px);line-height:1.25}
.yg-tag,.yg-heading .yg-jump{margin-inline-start:auto;color:var(--action);font-size:12px;padding:3px 0}
.yg-heading .yg-jump{min-height:28px}
.yg-line{display:grid;align-items:center;grid-template-columns:40px minmax(0,1fr) max(var(--spread-width,56px),9%);gap:12px;padding-inline:6px;width:100%;text-align:start;font-size:12px}
.yg-scale{display:flex;justify-content:space-between;gap:6px;align-items:center}
.yg-scale span{white-space:nowrap}
.yg-line>:last-child{text-align:end}
.yg-band{min-width:0}
.yg-axis{color:var(--muted);padding-block:3px 5px;border-bottom:1px solid var(--rule)}
.yg-value{font-variant-numeric:tabular-nums;font-weight:540}
button.yg-line{min-height:30px;border-radius:3px}
.yg-band{display:block;padding-inline:4px}
.yg-rail{display:block;position:relative;height:12px;pointer-events:none}
.yg-rail i,.yg-rail::before{position:absolute;top:50%;transform:translateY(-50%)}
.yg-rail::before{content:'';inset-inline:0;height:1px;background:var(--rule)}
.yg-span{height:3px;border-radius:2px;background:var(--muted)}
.yg-zero{height:18px;width:1px;background:var(--muted)}
.yg-band .yg-point{transform:translate(-50%,-50%);width:8px;height:8px;border-radius:50%;box-shadow:0 0 0 1.5px var(--paper)}
.yg-point[data-dense]{width:6px;height:6px}
.yg-line[aria-pressed=true] .yg-span,.yg-line[data-peak] .yg-span{background:var(--primary)}
.yg-line[data-peak] .yg-value,.yg-line[aria-pressed=true] .yg-year{color:var(--action);font-weight:640}
.yg-line[aria-pressed=true],.yg-row[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary)}
.yg-readings{border-top:1px solid var(--rule);margin-top:8px}
.yg-row{display:grid;width:100%;align-items:center;text-align:end;grid-template-columns:minmax(95px,1.28fr) 1fr 1.04fr 1fr 1fr minmax(89px,1.12fr);gap:clamp(7px,1.7cqi,19px);border-radius:0;padding:8px 6px}
.yg-row>*:first-child{text-align:start}
.yg-row+.yg-row{border-top:1px solid var(--rule)}
.yg-row small{color:var(--muted);margin-inline-start:4px}
.yg-labels{color:var(--muted);font-size:12px;padding-block:7px}
.yg-name{display:flex;align-items:center;gap:6px;font-weight:540;text-wrap:balance}
.yg-name i{flex:none;width:8px;height:8px;border-radius:50%}
.yg-amounts>div{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;padding:5px 0}
.yg-amounts b{margin-inline-start:auto;font-weight:560;font-size:13px}
.yg-audit summary .hint{margin-inline-start:12px;white-space:nowrap}
.yg-calc{padding:7px 0;border-top:1px solid var(--rule);line-height:1.8}
@container growth (min-width:616px){
 .yg-audit summary .hint{display:none}
}
@container growth (width<616px){
 .yg-row{grid-template-columns:minmax(87px,1.16fr) 1fr 1.06fr 1fr 1fr;gap:7px}
 .yg-row>:nth-child(6){display:none}
}
@container growth (width<483px){
 .yg-row{grid-template-columns:1.15fr 1fr 1fr}
 .yg-row>:nth-child(n+4){display:none}
 .yg-heading{gap:2px 5px}
 .yg-row,.yg-line,.yg-heading{padding-inline:5px}
 .yg-line{gap:9px}
}
@container growth (width<360px){
 .yg-heading .yg-difference{order:1;flex-basis:100%}
 .yg-scale .hint{display:none}
 .yg-line{gap:7px;grid-template-columns:32px minmax(0,1fr) var(--spread-width,56px)}
 .yg-row{font-size:12px;padding-inline:3px;gap:4px}
 .yg-name{gap:3px}
 .yg-amounts b{font-size:12px}
 .yg-audit summary .hint{display:block;margin-inline-start:0}
 .yg-heading{padding-inline:3px}
}
@container growth (width<281px){
 .yg-row{grid-template-columns:1fr 1fr 1fr}
 .yg-heading .yg-subject{display:none}
 .yg-line,.yg-labels{font-size:11px}
 .yg-scale{font-size:10px;gap:2px}
 .yg-line{grid-template-columns:30px minmax(0,1fr) var(--spread-width,53px)}
 .yg-tag,.yg-heading .yg-jump{font-size:11px}
}
`
