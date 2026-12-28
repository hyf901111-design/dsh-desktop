// The denominator is a published observation, never the first visible
// point. Only the inspection year and displayed window move with the brush.
export function drawAnnualBaseline(parent,ui,initial,basis){
 const {d,el,btn,named,choose,person,current,plotTone,onResize,data}=ui
 const finite=Number.isFinite
 const base=initial.ticks.indexOf(basis),year=d.ticks[current],at=initial.ticks.indexOf(year)
 const unit=d.unit,number=v=>finite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:4}):'—'
 const percent=v=>!finite(v)?'—':v>0&&v<.01?'<0.01%':v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%'
 const rawUnit=unit==='万人'?'人':unit==='亿美元'?'美元':unit
 // Preserve provider precision in the inspection line, even for series
 // scaled to 万人 or 亿美元 on the original chart.
 function reading(i,j){
  const row=data.detailRows?.[j]
  if(String(row?.[0])===initial.ticks[j]&&row?.length===initial.series.length+1&&finite(row[i+1])){
   return row[i+1].toLocaleString('zh-CN',{maximumFractionDigits:12})+' '+rawUnit
  }
  const value=initial.series[i].values[j]
  return finite(value)?number(value)+' '+unit:'缺测'
 }
 const series=d.series.map(({name,values},i)=>{
  const full=initial.series[i].values,den=full[base]
  const ratio=values.map(v=>{
   const q=finite(v)&&finite(den)&&den>0?v/den*100:null
   return finite(q)?q:null
  })
  const reason=!finite(den)?'基年缺测':!den?'基年为零':!finite(values[current])?'当年缺测':''
  return {name,i,values,den,full,ratio,reason}
 })
 const top=Math.max(100,...series.flatMap(s=>s.ratio.filter(finite)))
 const scale=top*1.065,position=v=>v/scale*100+'%'
 const box=el(parent,'div','base-compare')
 box.style.setProperty('--basis',position(100))
 const grid=el(box,'div','base-grid')
 const legend=el(grid,'div','base-line base-labels')
 el(legend,'span','',year+' 年')
 el(legend,'span','base-caption',basis+' = 100%')
 el(legend,'span','base-rate','占基年')
 el(legend,'span','base-level','原数 · '+rawUnit)
 for(const {i,name,ratio,reason} of series){
  const value=ratio[current],amount=reading(i,at)
  const row=btn(grid,'base-line base-row','',()=>choose(i,current),'basis-row-'+i)
  named(row,name+'，'+year+' 年 '+amount+'，'+(reason||'占本国 '+basis+' 年的 '+percent(value)))
  row.setAttribute('aria-pressed',String(i===person))
  row.addEventListener('keydown',e=>{
   if(!['ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault()
   const next=Math.max(0,Math.min(series.length-1,i+(e.key==='ArrowUp'?-1:1)))
   const root=row.getRootNode()
   choose(next,current)
   root.querySelector('[data-key="basis-row-'+next+'"]')?.focus({preventScroll:true})
  })
  row.style.setProperty('--tone',plotTone(i))
  el(row,'span','base-name',name)
  const rail=el(row,'span','base-rail')
  rail.setAttribute('aria-hidden','true')
  if(finite(value))el(rail,'span').style.width=position(value)
  el(row,'strong','base-rate',reason||percent(value))
  el(row,'span','base-level',finite(series[i].values[current])?amount.slice(0,-rawUnit.length).trimEnd():'—')
 }
 const active=series[person]
 const {name,i,ratio,full,den}=active
 const detail=el(box,'div','base-detail')
 detail.style.setProperty('--tone',plotTone(i))
 const title=el(detail,'div','base-title')
 el(title,'strong','',name+' · '+year+' 年')
 el(title,'span','',reading(i,at))
 const strip=el(detail,'div','base-strip')
 strip.setAttribute('role','group')
 strip.setAttribute('aria-label',name+' 各年占 '+basis+' 年的百分比')
 strip.style.setProperty('--n',String(d.ticks.length))
 for(const [j,tick] of d.ticks.entries()){
  const v=ratio[j],amount=reading(i,initial.ticks.indexOf(tick))
  const b=btn(strip,'base-point','',()=>choose(i,j),'basis-tick-'+j)
  named(b,tick+' 年，'+amount+'，'+(finite(v)?percent(v):'无可比值'))
  b.setAttribute('aria-pressed',String(current===j))
  b.tabIndex=j===current?0:-1
  b.addEventListener('keydown',e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
   e.preventDefault()
   const next=e.key==='Home'?0:e.key==='End'?d.ticks.length-1:Math.min(d.ticks.length-1,Math.max(0,j+(e.key==='ArrowRight'?1:-1)))
   const root=b.getRootNode()
   choose(i,next)
   root.querySelector('[data-key="basis-tick-'+next+'"]')?.focus({preventScroll:true})
  })
  const plot=el(b,'span','base-col')
  if(finite(v))el(plot,'span').style.height=position(v)
  else el(plot,'span','base-empty','—')
  el(b,'span','base-year',tick).dataset.short='’'+tick.slice(-2)
 }
 const selected=strip.children[current]
 // Only pan the year strip. Scrolling its page here would move the canvas.
 const reveal=()=>{
  if(selected&&strip.clientWidth>0&&strip.scrollWidth>strip.clientWidth){
   strip.scrollLeft=Math.max(0,selected.offsetLeft-(strip.clientWidth-selected.offsetWidth)/2)
  }
 }
 onResize(strip,reveal)
 reveal()
 const stats=el(detail,'div','base-stats')
 function fact(label,value){
  const group=el(stats,'div')
  el(group,'span','',label)
  el(group,'strong','',value)
 }
 fact('基年 · '+basis,reading(i,base))
 let low=-1,missing=false
 for(let j=base+1;j<=at;j++){
  if(!finite(full[j]))missing=true
  else if(low<0||full[j]<full[low])low=j
 }
 if(low>=0&&at>base+1){
  fact((missing?'已知低点':'基年后低点')+' · '+initial.ticks[low],reading(i,low))
  const diff=full[at]-full[low]
  fact('较低点增加 · '+unit,finite(full[at])?(diff>0?'+':'')+number(diff):'缺测')
 }else{
  const diff=full[at]-den
  fact('较基年差额 · '+unit,finite(full[at])&&finite(den)?(diff>0?'+':'')+number(diff):'缺测')
 }
 if(!finite(den)||den===0)el(detail,'div','base-note',basis+' 年'+(!finite(den)?'缺测':'为零')+'，无法计算相对比例。')
 if(missing)el(detail,'div','base-note','低点只比较 '+(Number(basis)+1)+'–'+year+' 年已披露值。')
}

export const annualBaselineStyle=`
.base-compare{display:grid;gap:14px}
.base-grid{display:grid;grid-template-columns:minmax(66px,17%) minmax(62px,1fr) minmax(72px,auto) minmax(110px,auto);column-gap:12px}
.base-line{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;gap:4px 12px;min-height:41px;border-radius:0;padding:5px 6px}
.base-row{border-top:1px solid var(--rule)}
.base-labels,.base-stats span,.base-note{color:var(--muted);font-size:12px}
.base-labels{min-height:28px;padding-block:1px 6px;align-items:end}
.base-caption{position:relative;padding-left:8px}
.base-caption::before{content:'';position:absolute;left:0;inset-block:3px;border-left:1px solid currentColor}
.base-rate,.base-level{text-align:end}
.base-name,.base-rate,.base-stats strong{font-weight:550}
.base-name{display:flex;gap:6px;align-items:center}
.base-name::before{content:'';width:7px;height:7px;flex:none;background:var(--tone);border-radius:50%}
.base-rail{display:block;position:relative;background:var(--soft);height:8px;border-radius:2px}
.base-rail>span{display:block;height:100%;border-radius:2px;background:var(--tone)}
.base-rail::after{content:'';position:absolute;left:var(--basis);inset-block:-4px;width:1px;background:var(--sherlock-text)}
.base-detail{display:grid;gap:9px;padding-top:13px;border-top:1px solid var(--rule)}
.base-title{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:3px 12px;font-size:14px}
.base-title strong{font-weight:600}
.base-strip{display:grid;position:relative;grid-template-columns:repeat(var(--n),minmax(24px,1fr));overflow-x:auto;overscroll-behavior-inline:contain;scrollbar-width:thin}
.base-point{container:base-point / inline-size;display:grid;gap:4px;padding:3px 0 2px;line-height:18px;text-align:center;border-radius:2px}
.base-year{font-size:12px;color:var(--muted)}
@container base-point (max-width:33px){
 .base-year{font-size:0;line-height:0}
 .base-year::after{content:attr(data-short);font-size:12px;line-height:18px}
}
.base-point[aria-pressed=true] .base-year{color:var(--sherlock-text);font-weight:600}
.base-col{position:relative;display:flex;height:clamp(58px,12cqi,100px);align-items:end;justify-content:center;border-bottom:1px solid var(--rule)}
.base-col::after{content:'';position:absolute;bottom:var(--basis);inset-inline:0;border-top:1px dashed var(--muted)}
.base-col>span:not(.base-empty){width:min(55%,34px);background:var(--tone);opacity:.54;border-radius:2px 2px 0 0}
.base-point[aria-pressed=true] .base-col>span,.base-point:hover .base-col>span{opacity:1}
.base-empty{color:var(--muted);font-size:12px}
.base-stats{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);padding-top:3px}
.base-stats>div{display:grid;gap:3px;align-content:start}
.base-stats>div+div{border-left:1px solid var(--rule);padding-inline-start:clamp(8px,2.4cqi,20px)}
.base-stats>div:not(:last-child){padding-inline-end:6px}
@container reading (max-width:540px){
 .base-grid{grid-template-columns:minmax(60px,19%) minmax(40px,1fr) minmax(68px,auto)}
 .base-line{gap:2px 8px;padding-inline:4px}
 .base-level{display:none}
 .base-caption{white-space:nowrap}
 .base-stats{display:grid;grid-auto-flow:row;grid-template-columns:1fr;row-gap:0;border-top:1px solid var(--rule);padding-top:5px}
 .base-stats>div,.base-stats>div+div,.base-stats>div:not(:last-child){padding:3px 0;border:0;display:flex;align-items:baseline;justify-content:space-between;gap:0 6px;flex-wrap:wrap}
 .base-stats strong{text-align:end;margin-left:auto}
}
@container reading (max-width:352px){
 .base-line{column-gap:5px;padding-inline:2px}
 .base-labels .base-caption{grid-column:2/-1;text-align:end}
 .base-caption::before,.base-labels .base-rate{display:none}
 .base-title{font-size:13px}
 .base-compare{gap:10px}
}
`
