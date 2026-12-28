// The chart retains a separate raw table. Only offer month-to-month
// navigation when every subject, close, date and plotted return agrees.
// Never reconstruct a January base from a rounded percentage or prose.
export function monthEndRows(data){
 const {labels,series,detailColumns:cols,detailRows:rows}=data
 const n=series?.length
 if(data.variant!=='groupedBar'||data.unit!=='%'||!Array.isArray(series)||!n||n>4||!Array.isArray(labels)||labels.length<2||labels.length>12||
    !Array.isArray(cols)||cols.length!==3*n+2||cols[0]!=='月末交易日'||cols[1+2*n]!=='上月末交易日'||
    !Array.isArray(rows)||rows.length!==labels.length||!series.every(({name},i)=>
      cols[1+i*2]===name+'（点）'&&cols[2+i*2]===name+' 涨跌（%）'&&cols[2+2*n+i]===name+' 上月末（点）'))return
 const dates=new Map()
 const valid=t=>/^\d{4}-(?:0[1-9]|1[0-2])-\d\d$/u.test(t)&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString().slice(0,10)===t
 for(const [j,row] of rows.entries()){
  if(!Array.isArray(row)||row.length!==cols.length||row[0]!==labels[j]||
     typeof labels[j]!=='string'||typeof row[1+2*n]!=='string')return
  const stamp=row[0],prior=row[1+2*n]
  if(!valid(stamp)||!valid(prior)||stamp.slice(0,4)!==labels[0].slice(0,4)||j&&labels[j-1]!==prior||
     new Date(Date.UTC(+stamp.slice(0,4),+stamp.slice(5,7)-2,1)).toISOString().slice(0,7)!==prior.slice(0,7))return
  const entries=[]
  for(const [i,r] of series.entries()){
   const close=row[1+i*2],before=row[2+2*n+i],pct=row[2+i*2]
   if(![close,before,pct].every(Number.isFinite)||close<=0||before<=0||r.values[j]!==pct||
      j&&before!==rows[j-1][1+2*i])return
   const change=100*(close-before)/before
   if(pct!==(Math.abs(change)<.005?Number(change.toPrecision(3)):Number(change.toFixed(2))))return
   entries.push({name:r.name,i,close,before,change,pct})
  }
  dates.set(stamp,{prior,entries})
 }
 return dates
}

export const monthEndStyle=`
.month-end{container:month / inline-size;display:block;font-size:13px;--positive:var(--sherlock-price-up,var(--sherlock-market-positive,#d14343));--negative:var(--sherlock-price-down,var(--sherlock-market-negative,#198364))}
.month-end .gain{--shade:var(--positive)}
.month-end .loss{--shade:var(--negative)}
.month-guide{display:flex;align-items:center;justify-content:space-between;gap:5px 12px;flex-wrap:wrap;margin-bottom:8px}
.month-guide b{font-weight:550}
.month-guide .basis{display:flex;gap:4px 9px;align-items:baseline;flex-wrap:wrap}
.month-guide .basis span{color:var(--muted);font-size:12px}
.month-key{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12px}
.month-key i{width:clamp(32px,11cqi,112px);height:8px;background:linear-gradient(90deg,var(--negative),var(--paper) 50%,var(--positive));border-radius:1px}
.month-grid{display:grid;grid-template-columns:minmax(66px,max-content) repeat(var(--count),minmax(0,1fr));gap:3px;align-items:center}
.month-grid+.month-grid{margin-top:8px}
.month-grid .subject{padding-inline-end:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.month-grid .subject.active,.month-grid .stamp.active{color:var(--action);font-weight:650}
.month-grid .stamp{font-size:12px;color:var(--muted);text-align:center;white-space:nowrap}
@container month (min-width:510px){
 .month-grid .stamp:not(:empty)::after{content:'月'}
 .month-head .ends::after{content:' 收盘（点）'}
}
.month-grid .stamp.active{box-shadow:inset 0 -1px currentColor}
.month-grid .month-cell{padding:0 1px;display:flex;align-items:center;justify-content:center;width:100%;height:clamp(27px,4.1cqi,36px);
 border-radius:2px;cursor:pointer;outline-offset:-2px;--inked:var(--shade,var(--muted));font-size:12px;
 background:color-mix(in srgb,var(--inked) var(--tone),var(--paper));color:var(--sherlock-text)}
.month-grid .month-cell:is(:hover,.active){outline:1px solid var(--sherlock-text)}
.month-grid .month-cell:is([aria-current=true],:focus-visible){outline:2px solid var(--sherlock-text);box-shadow:inset 0 0 0 3px var(--paper)}
.month-grid .month-cell .sign{font-size:14px;font-weight:550;color:color-mix(in srgb,var(--inked) 37%,var(--sherlock-text))}
.month-grid:not(.digits) .value,.month-grid.digits .sign{display:none}
.month-table{border-top:1px solid var(--rule);padding-top:8px;margin-top:14px}
.month-head,.month-row{font-variant-numeric:tabular-nums;display:grid;width:100%;grid-template-columns:minmax(80px,1.25fr) repeat(2,minmax(74px,1fr)) minmax(82px,.94fr);
 align-items:center;padding:0 6px;gap:6px 9px;text-align:right}
.month-head{font-size:12px;color:var(--muted);padding-block:0 6px}
.month-head :first-child,.month-row .named{text-align:left}
.month-row{cursor:pointer;min-height:36px;border-radius:0;border-top:1px solid var(--rule)}
.month-row .named{display:flex;align-items:center;gap:8px}
.month-row .place{font-size:12px;color:var(--muted);text-align:center;min-width:14px}
.month-row .change{font-weight:600;color:color-mix(in srgb,var(--shade,var(--muted)) 68%,var(--sherlock-text))}
.month-row:is(:hover,[aria-pressed=true]){background:var(--wash)}
.month-row[aria-pressed=true] .named{font-weight:600;color:var(--action)}
.month-row[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary)}
.month-row .next::before,.month-dates{display:none}
@container month (max-width:490px){
 .month-grid{gap:2px}
 .month-grid .subject{padding-inline-end:5px;font-size:12px}
 .month-head,.month-row{padding-inline:4px;gap:4px;grid-template-columns:minmax(77px,1fr) minmax(67px,1fr) minmax(64px,1fr) minmax(76px,1fr)}
 .month-row .named{gap:4px}
 .month-table{margin-top:11px}
}
@container month (max-width:381px){
 .month-row{font-size:12px}
 .month-row .named{gap:3px}
 .month-row .place{min-width:10px}
}
@container month (max-width:323px){
 .month-head{display:none}
 .month-dates{display:block;color:var(--muted);font-size:12px;padding:0 0 6px}
 .month-row{padding:6px;grid-template-columns:auto 1fr;gap:3px 6px;font-size:13px}
 .month-row .change{grid-area:1/2}
 .month-row .prev,.month-row .next{grid-row:2;color:var(--muted);text-align:start;font-size:12px}
 .month-row .prev{padding-left:14px}
 .month-row .next::before{display:inline;content:'→';padding-right:6px}
}
`

export function drawMonthEnd(parent,ctx,dates){
 const {d,current,person,el,btn,named,choose,navigate,fmt,onResize}=ctx
 const stamp=d.ticks[current],{prior,entries}=dates.get(stamp)
 const root=el(parent,'div','month-end')
 const guide=el(root,'div','month-guide')
 const basis=el(guide,'div','basis')
 el(basis,'b','',stamp.slice(0,4)+' 年 · 月涨跌幅（%）')
 const sources=ctx.data.sources
 if(sources?.length&&sources.length===d.series.length){
  const title=sources.every(s=>s.label?.startsWith('新浪财经 · '))?'新浪财经日线':
    sources.every(s=>s.label?.startsWith('腾讯财经 · '))?'腾讯财经月线':''
  if(title)el(basis,'span','',title+' · 快照').title=ctx.data.note
 }
 const shades=el(guide,'span','month-key')
 const top=Math.max(...d.series.flatMap(s=>s.values.map(Math.abs)))
 shades.title='以零为中心，涨跌幅绝对值越大，颜色越深。两侧使用相同刻度。'
 el(shades,'span','','跌')
 el(shades,'i')
 el(shades,'span','','涨')
 if(top)el(shades,'span','','±'+fmt(top)+'%')
 const grids=el(root,'div','month-grids')
 const style=v=>v>0?' gain':v<0?' loss':''
 const quote=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:4})
 const pct=n=>n&&Math.abs(n)<.005?fmt(n,true):(n>0?'+':'')+n.toFixed(2)
 const sig=n=>n>0?'+':n<0?'−':'0'
 const summary=(r,t,p)=>r.name+'，'+t+' 月涨跌幅 '+pct(r.pct)+'%，'+p+' 收盘 '+quote(r.before)+' 点，'+t+' 收盘 '+quote(r.close)+' 点'
 let last
 function fit(){
  // Split only at month boundaries. Keep the same sized keyboard
  // targets in each block and preserve the focused tile on resize.
  const width=root.clientWidth
  if(!width)return
  const room=Math.max(1,Math.floor((width-73)/23))
  const count=d.ticks.length,per=Math.ceil(count/Math.ceil(count/room))
  if(per!==last){
   const focus=root.getRootNode().activeElement
   const saved=grids.contains(focus)?focus.dataset.key:null
   last=per
   grids.replaceChildren()
   for(let start=0;start<count;start+=per){
    const block=d.ticks.slice(start,start+per)
    const grid=el(grids,'div','month-grid')
    grid.style.setProperty('--count',per)
    el(grid,'span','stamp','')
    for(let offset=0;offset<per;offset++){
     const tick=block[offset]
     el(grid,'span','stamp'+(tick===stamp?' active':''),tick?Number(tick.slice(5,7)):'')
    }
    d.series.forEach(({name},i)=>{
     el(grid,'span','subject'+(i===person?' active':''),name).title=name
     for(let offset=0;offset<per;offset++){
      const tick=block[offset],j=start+offset
      if(!tick){el(grid,'span');continue}
      const {prior:p,entries:list}=dates.get(tick),r=list[i],v=r.pct
      const cell=btn(grid,'month-cell'+style(v)+(j===current?' active':''),'',()=>choose(i,j),'heat-'+i+'-'+j)
      named(cell,summary(r,tick,p))
      cell.style.setProperty('--tone',(v&&top?5+37*Math.sqrt(Math.abs(v)/top):6)+'%')
      el(cell,'span','sign',sig(v))
      el(cell,'span','value',v&&Math.abs(v)<.005?(v<0?'微跌':'微涨'):pct(v))
      const selected=i===person&&j===current
      cell.tabIndex=selected?0:-1
      if(selected)cell.setAttribute('aria-current','true')
      cell.addEventListener('keydown',e=>{
       if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault()
        choose(Math.max(0,Math.min(d.series.length-1,i+(e.key==='ArrowUp'?-1:1))),j)
       }else navigate(e,i)
      })
     }
    })
   }
   if(saved)grids.querySelector('[data-key="'+saved+'"]')?.focus({preventScroll:true})
  }
  for(const grid of grids.children){
   const width=grid.querySelector('.month-cell')?.clientWidth
   grid.classList.toggle('digits',width>=51)
  }
 }
 fit()
 onResize(root,fit)
 const table=el(root,'div','month-table')
 const date=t=>t.slice(0,4)===stamp.slice(0,4)?t.slice(5).replace('-','/'):'上年'+t.slice(5).replace('-','/')
 const head=el(table,'div','month-head')
 el(head,'span','','指数')
 el(head,'span','ends',date(prior)).title=prior+' 收盘点位'
 el(head,'span','ends',date(stamp)).title=stamp+' 收盘点位'
 el(head,'span','',entries.length>1?'月涨跌幅 ↓':'月涨跌幅')
 el(table,'div','month-dates',date(prior)+' → '+date(stamp)+'  收盘点位')
 let rank=1
 const ordered=[...entries].sort((a,b)=>b.change-a.change)
 ordered.forEach((r,k)=>{
  if(k&&r.change!==ordered[k-1].change)rank=k+1
  const row=btn(table,'month-row'+style(r.pct),'',()=>choose(r.i,current),'month-rank-'+r.i)
  named(row,summary(r,stamp,prior))
  row.setAttribute('aria-pressed',String(person===r.i))
  const name=el(row,'span','named')
  if(ordered.length>1)el(name,'span','place',rank)
  el(name,'span','',r.name)
  el(row,'span','prev',quote(r.before))
  el(row,'span','next',quote(r.close))
  el(row,'span','change',pct(r.pct)+'%')
 })
}
