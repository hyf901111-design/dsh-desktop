// Runs inside the sandbox. Totals and percentages always use the visible
// window. The date cursor only selects a daily observation, never a prefix.
export function drawPackageDays(slot,view,order,sort){
 const {d,s,el,btn,named,navigate,choose,person,current,plotTone}=view
 const multi=s.people.length>1,days=d.ticks.length
 const number=n=>n.toLocaleString('zh-CN')
 const unit=n=>number(n)+' 次'
 const stamp=j=>d.ticks[j].slice(5).replace('-','/')
 const entries=s.people.map(r=>({...r,total:r.values.reduce((a,b)=>a+b,0)}))
 const group=entries.reduce((a,b)=>a+b.total,0)
 const share=n=>!group?'—':n&&100*n/group<.01?'<0.01%':
  n<group&&100*n/group>99.99?'>99.99%':(100*n/group).toFixed(2)+'%'
 const root=el(slot,'div','downloads'+(multi?'':' single'))
 const length=Math.max(...entries.map(r=>r.name.length))
 if(length>12)root.classList.add('lengthy')
 root.style.setProperty('--names',Math.max(108,Math.min(280,34+length*7.3))+'px')
 // Reserve the widest value, including grouping marks, across the whole
 // period. Switching days must not move adjacent columns or the pointer.
 const reserve=(key,n,min)=>root.style.setProperty(key,Math.max(min,number(n).length*7)+'px')
 reserve('--day',s.high,60)
 reserve('--sum',Math.max(...entries.map(r=>r.total)),72)
 const period=el(root,'div','download-window')
 const start=d.ticks[0],end=d.ticks.at(-1)
 el(period,'span','window-wide',start+' 至 '+end+' · UTC')
 const brief=el(period,'span','window-short',stamp(0)+' – '+stamp(days-1)+' UTC')
 brief.title=start+' 至 '+end+' · UTC'
 const total=el(period,'span','window-total')
 el(total,'span','',multi?entries.length+' 个包合计':entries[0].name)
 el(total,'b','',unit(group))
 const rows=el(root,'div','download-rows')
 rows.setAttribute('role','group')
 rows.setAttribute('aria-label','逐日下载量，点选柱形或使用左右方向键查看日期')
 entries.sort((a,b)=>b[order]-a[order]||a.i-b.i)
 if(multi){
  const header=el(rows,'div','download-labels')
  el(header,'span','pkg-name','包名')
  el(header,'span','pkg-plot','每日走势 · 各行独立刻度')
  for(const [field,label] of [['level',stamp(current)],['total',days+' 天合计']]){
   const active=order===field
   const b=btn(header,'pkg-'+field,label,()=>sort(field),'downloads-'+field)
   b.setAttribute('aria-pressed',String(active))
   named(b,'按'+(field==='level'?d.ticks[current]+' 当日':label)+'下载次数从高到低排序')
   el(b,'span','pkg-sort',active?'↓':'↕').setAttribute('aria-hidden','true')
  }
  el(header,'span','pkg-share','组内占比')
 }
 const inspect=el(root,'div','download-inspect')
 const active=s.people[person]
 inspect.style.setProperty('--series-color',plotTone(person))
 if(multi)el(inspect,'strong','pkg-selected',active.name)
 const metric=(klass,label,j,n,key)=>{
  const cell=key?btn(inspect,klass,'',()=>choose(person,j),key):el(inspect,'span',klass)
  el(cell,'span','',label+' · '+stamp(j))
  el(cell,'b','',unit(n))
  if(key)named(cell,'查看 '+d.ticks[j]+'，'+label+' '+unit(n))
 }
 if(!multi)metric('pkg-today','当日',current,active.level)
 metric('pkg-point','最低',active.lowIndex,active.low,'min')
 metric('pkg-point','最高',active.highIndex,active.high,'max')
 let rank=0
 entries.forEach((r,index)=>{
  if(!index||r[order]!==entries[index-1][order])rank=index+1
  const day=d.ticks[current],color=plotTone(r.i)
  const row=btn(rows,'download-entry','',event=>{
   const bar=event.target.closest('[data-day]')
   choose(r.i,bar?Number(bar.dataset.day):current)
  },'pkg-'+r.i)
  row.setAttribute('aria-pressed',String(r.i===person))
  row.setAttribute('aria-label',r.name+'，'+day+' 下载 '+unit(r.level)+'，'+days+' 天共 '+unit(r.total)+
   (multi?'，组内占比 '+share(r.total):'')+'。左右方向键逐日查看')
  row.style.setProperty('--series-color',color)
  row.addEventListener('keydown',e=>navigate(e,r.i))
  if(multi){
   const id=el(row,'span','pkg-name')
   el(id,'span','pkg-rank',String(rank).padStart(2,'0'))
   el(id,'strong','',r.name)
  }
  const graph=el(row,'span','pkg-plot')
  graph.setAttribute('aria-hidden','true')
  const hint=el(graph,'span','pkg-tip')
  for(const [j,n] of r.values.entries()){
   const hit=el(graph,'span','pkg-bar')
   hit.dataset.day=String(j)
   const bar=el(hit,'i')
   bar.style.height=(r.high?100*n/r.high:0)+'%'
   if(n)bar.style.minHeight='1px'
   if(current===j)hit.classList.add('is-day')
   hit.addEventListener('pointerenter',()=>{
    hint.textContent=stamp(j)+' · '+unit(n)
    hint.style.left=(j+.5)*100/days+'%'
    hint.style.transform='translateX(-'+((j+.5)*100/days)+'%)'
   })
  }
  if(multi){
   const dayBox=el(row,'span','pkg-level')
   el(dayBox,'b','',number(r.level))
   const sum=el(row,'span','pkg-total')
   el(sum,'b','',number(r.total))
   const fraction=el(row,'span','pkg-share')
   el(fraction,'b','',share(r.total))
   const track=el(fraction,'span','pkg-weight')
   el(track,'i').style.width=(group?100*r.total/group:0)+'%'
  }else{
   const ticks=el(row,'span','pkg-boundaries')
   for(const j of [0,Math.floor((days-1)/2),days-1])el(ticks,'span','',stamp(j))
  }
 })
}

export const packageDayStyle=`
.downloads{--edge:8px;--cell-gap:clamp(9px,1.8cqi,20px);font-variant-numeric:tabular-nums}
.download-window,.window-total,.download-inspect,.pkg-name,.pkg-boundaries{
 display:flex;align-items:center;gap:6px
}
.download-window{justify-content:space-between;flex-wrap:wrap;gap:4px 12px;padding:0 var(--edge) 8px;color:var(--muted);font-size:12px}
.window-total{flex-wrap:wrap;gap:2px 8px;overflow-wrap:anywhere}
.window-total b{font-size:14px;font-weight:610;color:var(--sherlock-text)}
.download-labels,.download-entry{
 display:grid;width:100%;border-radius:0;align-items:center;column-gap:var(--cell-gap);
 padding:6px var(--edge);text-align:right;
 grid-template-columns:minmax(92px,min(31%,var(--names))) minmax(110px,1fr) max(12%,86px) max(13%,96px) clamp(72px,11%,132px);
 grid-template-areas:"name plot level total share"
}
.download-labels{color:var(--muted);font-size:12px;background:var(--soft);border-block:1px solid var(--rule);padding-block:2px}
.download-labels button{display:flex;align-items:center;justify-content:end;min-height:26px;padding:2px 0;gap:2px;white-space:nowrap}
.download-labels button[aria-pressed=true]:hover{background-color:var(--wash)}
.download-labels button[aria-pressed=true]{color:var(--action);font-weight:620;background:none}
.pkg-sort{font-size:13px}
.download-entry{border-bottom:1px solid var(--rule);min-height:52px;position:relative}
.download-entry[aria-pressed=true]{background:var(--wash);box-shadow:inset 2px 0 var(--series-color)}
.pkg-name{grid-area:name;text-align:left;gap:7px}
.pkg-name strong{font-weight:540;overflow-wrap:anywhere;line-height:1.38}
.pkg-rank{font-size:11px;color:var(--muted);flex:none}
.pkg-level{grid-area:level}
.pkg-total{grid-area:total}
.pkg-share{grid-area:share}
.download-entry .pkg-level,.download-entry .pkg-total,.download-entry .pkg-share{display:grid;justify-items:end;gap:2px;overflow-wrap:anywhere}
.download-entry b{font-weight:500}
.download-entry .pkg-total b{font-weight:640}
.download-rows:has(.pkg-level[aria-pressed=true]) .pkg-total b{font-weight:500}
.download-rows:has(.pkg-level[aria-pressed=true]) .pkg-level b{font-weight:640}
.pkg-weight{width:100%;height:4px;display:block;background:color-mix(in srgb,var(--sherlock-text) 10%,transparent)}
.pkg-weight i{display:block;background:var(--series-color);height:100%}
.pkg-plot{grid-area:plot;text-align:center}
.download-entry .pkg-plot{position:relative;display:flex;align-items:end;height:36px;cursor:crosshair}
.pkg-bar{display:flex;flex:1;justify-content:center;height:100%;align-items:end;border-block-end:1px solid var(--rule);padding-inline:clamp(.5px,.16cqi,2px)}
.pkg-bar i{width:100%;background:color-mix(in srgb,var(--series-color) 62%,transparent);border-radius:1px 1px 0 0;pointer-events:none}
.pkg-bar.is-day::after{content:"";position:absolute;top:-2px;height:3px;width:100%;background:var(--series-color)}
.pkg-bar.is-day{position:relative;background:color-mix(in srgb,var(--series-color) 14%,transparent);border-block-end:2px solid var(--series-color)}
.pkg-bar.is-day i,.pkg-bar:hover i{background:var(--series-color)}
.pkg-bar:hover{outline:1px solid var(--series-color);outline-offset:-1px}
.pkg-tip{position:absolute;bottom:calc(100% + 3px);width:max-content;z-index:2;white-space:nowrap;pointer-events:none;
 background:var(--sherlock-text);color:var(--paper);font-size:12px;line-height:1.5;padding:3px 7px;border-radius:4px;display:none}
@media(hover:hover){.pkg-plot:has(.pkg-bar:hover) .pkg-tip:not(:empty){display:block}}
.download-inspect{justify-content:space-between;align-items:stretch;gap:0;padding:9px 0 1px}
.download-inspect>*{flex:1 1 0;padding:2px var(--edge);display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-start;gap:1px 12px;border-radius:0;overflow-wrap:anywhere}
.download-inspect>*+*{border-inline-start:1px solid var(--rule);padding-inline-start:var(--cell-gap)}
.download-inspect span span,.pkg-point span{font-size:12px;color:var(--muted)}
.download-inspect b,.pkg-selected{font-weight:580}
.pkg-selected{box-shadow:inset 2px 0 var(--series-color)}
.pkg-point span{color:var(--action)}
.window-short{display:none}
.downloads.single .download-entry{display:block;box-shadow:none;background:transparent;padding-block:8px}
.downloads.single .pkg-plot{height:clamp(116px,21cqi,200px)}
.downloads.single .pkg-bar{padding-inline:clamp(1px,.55cqi,8px)}
.pkg-boundaries{justify-content:space-between;margin-top:5px;color:var(--muted);font-size:12px}
@container(min-width:815px){
 .downloads:not(.single) .download-entry .pkg-plot{height:43px}
 .download-entry{padding-block:9px}
}
@container(max-width:675px){
 .download-labels,.download-entry{grid-template-columns:minmax(0,1fr) max(18%,86px) max(20%,96px) max(14%,72px);
  grid-template-areas:"name level total share" "plot level total share";row-gap:4px;--cell-gap:8px}
 .download-labels .pkg-plot{display:none}
 .download-labels{grid-template-areas:"name level total share"}
 .downloads:not(.single) .download-entry .pkg-plot{height:29px}
 .download-inspect>*{flex-direction:column;align-items:start;justify-content:center}
}
@container(max-width:486px){
 .downloads{--edge:6px;--cell-gap:7px}
 .downloads:not(.single) .download-window{font-size:11px}
 .download-window .window-short{display:inline}
 .download-window .window-wide{display:none}
 .download-window .window-total b{font-size:13px}
 .download-window .window-total{gap:3px}
 .download-labels,.downloads:not(.single) .download-entry{
  grid-template-columns:minmax(0,1fr) max(19%,var(--day)) max(22%,var(--sum)) max(15%,53px);
  grid-template-areas:"name level total share";--cell-gap:6px;column-gap:var(--cell-gap);font-size:12px
 }
 .download-labels{font-size:11px}
 .downloads:not(.single) .download-entry{
  grid-template-areas:"name level total share" "plot plot plot plot";row-gap:4px;padding-block:7px
 }
 .downloads:not(.single) .download-entry .pkg-plot{height:25px}
 .pkg-weight,.download-labels .pkg-sort{display:none}
 .pkg-name{gap:4px}
 .pkg-rank{font-size:10px}
 .download-labels button[aria-pressed=true] .pkg-sort{display:block;font-size:11px}
 .downloads.lengthy .download-labels,.downloads.lengthy .download-entry{
  grid-template-columns:minmax(0,1fr) max(21%,var(--day)) max(26%,var(--sum)) max(16%,53px);
  grid-template-areas:"plot level total share"
 }
 .downloads.lengthy .download-entry{grid-template-areas:"name name name name" "plot level total share"}
 .downloads.lengthy .download-labels .pkg-name{grid-area:plot}
 .download-inspect:has(.pkg-selected){flex-wrap:wrap;gap:6px 0}
 .pkg-selected{flex-basis:100%}
 .pkg-selected+.pkg-point{border-inline-start:none}
 .download-inspect span span,.pkg-point span{font-size:11px}
 .pkg-point b,.pkg-today b{font-size:clamp(11px,3.55cqi,13px)}
}
@container(max-width:322px){
 .download-labels,.downloads:not(.single) .download-entry{--cell-gap:4px;font-size:11px}
 .pkg-name .pkg-rank{display:none}
 .pkg-point,.pkg-today{padding-inline:3px}
}
@container(max-width:348px){
 .downloads.lengthy .download-entry .pkg-bar{padding-inline:.2px}
 .downloads.lengthy .pkg-plot:has(.pkg-bar:hover) .pkg-tip:not(:empty){transform:translateX(0)!important;left:0!important}
}
@container(max-width:283px){
 .downloads:not(.single) .download-labels,.downloads:not(.single) .download-entry{
  grid-template-columns:1fr 1.18fr .85fr;
  grid-template-areas:"level total share"
 }
 .downloads:not(.single) .download-labels .pkg-name{display:none}
 .downloads:not(.single) .download-entry{grid-template-areas:"name name name" "level total share" "plot plot plot"}
 .downloads:not(.single) .download-entry .pkg-plot{height:20px}
}
`
