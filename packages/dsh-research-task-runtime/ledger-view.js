// Render one comparable pair from a long table. Each row uses its own
// unit and zero baseline. Switching dates or metrics never rewrites data.
export const ledgerStyle=`
.ledger-slot{container:ledger / inline-size}
.ledger{font-size:13px;overflow-wrap:anywhere}
.ledger-strip{display:flex;flex-wrap:wrap;gap:3px 12px;align-items:baseline;padding:0 6px 8px}
.ledger-strip strong{font-size:14px;line-height:1.5;font-weight:540}
.ledger-strip .ledger-amount{font-size:clamp(15px,2.7cqi,19px);font-weight:650;font-variant-numeric:tabular-nums}
.ledger-strip .ledger-basis{color:var(--muted);font-size:12px;margin-inline-start:auto}
.ledger-strip .ledger-metric{font-weight:570}
.ledger-years{display:flex;align-items:center;justify-content:flex-end;max-width:100%;gap:2px}
.ledger-years button{min-width:32px;padding:4px clamp(1px,calc(3cqi - 5px),8px);text-align:center;white-space:nowrap;font-size:12px;border-radius:4px}
.ledger-years button[aria-pressed=true]{color:var(--action);font-weight:650}
.ledger-head,.ledger-row{display:grid;grid-template-columns:1.08fr repeat(2,1fr) 1.05fr;align-items:center;gap:clamp(5px,3cqi,22px);text-align:right;width:100%;padding:7px 6px}
.ledger-head{font-size:12px;color:var(--muted);padding-block:3px}
.ledger-head .link{padding-inline-start:0}
.ledger-head .link:hover{text-decoration:underline;text-underline-offset:3px}
.ledger-head button,.ledger-head select{font-size:12px;padding:3px 4px}
.ledger-name{position:relative;display:flex;min-width:0;align-items:center;gap:4px;justify-content:flex-end;color:var(--sherlock-text);font-size:12px;font-weight:590}
.ledger-name>span{min-width:0;line-height:1.35;overflow-wrap:anywhere;text-wrap:balance}
.ledger-name:has(select){min-height:28px;border-radius:4px;padding-block:3px}
.ledger-name:has(select:hover){background:var(--wash)}
.ledger-name:has(select:focus-visible){outline:2px solid var(--primary);outline-offset:1px}
/* Native selects cannot wrap. Give the live control the full cell as
   its hit area and paint the selected name on as many lines as it needs. */
.ledger-head .ledger-name select{position:absolute;inset:0;width:100%;height:100%;max-width:none;opacity:0;cursor:pointer}
.ledger-strip .ledger-amount{display:inline-block;max-width:100%}
.ledger-name i{display:inline-block;width:8px;height:8px;flex:none;border-radius:2px;background:var(--series)}
.ledger-head .ledger-name:has(select) i{order:1;background:none;width:6px;height:6px;border:solid var(--series);border-width:0 2px 2px 0;border-radius:0;transform:translate(-1px,-1px) rotate(45deg);margin-inline:1px 2px}
.ledger-head>*:first-child,.ledger-field{text-align:left}
.ledger-row{border-top:1px solid var(--rule);border-radius:0;min-height:39px;font-size:clamp(12px,2.1cqi,15px)}
.ledger-row[aria-pressed=true]{box-shadow:inset 3px 0 var(--primary)}
.ledger-field{font-weight:560;font-size:13px}
.ledger-field small,.ledger-delta small{display:inline-block;color:var(--muted);font-size:11px;font-weight:420;margin-left:4px}
.ledger-bar{display:block;position:relative;height:4px;margin-top:3px;background:var(--soft);border-radius:1px}
.ledger-bar i{display:block;position:absolute;height:100%;background:var(--series);border-radius:inherit}
.ledger-bar b{position:absolute;top:-2px;height:8px;width:1px;background:var(--muted)}
.ledger-delta{font-weight:610}
.ledger-audit{padding:4px 6px;border-block:1px solid var(--rule);font-size:12px}
.ledger-audit summary{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 16px;position:relative;cursor:pointer;line-height:1.6;padding:5px 0 5px 14px;min-height:29px}
.ledger-audit summary::-webkit-details-marker{display:none}
.ledger-audit summary::before{content:"";position:absolute;left:1px;top:11px;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
.ledger-audit[open] summary::before{transform:rotate(45deg)}
.ledger-audit summary:hover,.ledger-audit[open] summary{color:var(--action)}
.ledger-audit[open] summary{border-bottom:1px solid var(--rule)}
.ledger-audit summary:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
.ledger-audit strong{font-weight:580}
.ledger-source{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 12px;padding:9px 0}
.ledger-source b{font-size:13px;margin-inline-start:auto;font-variant-numeric:tabular-nums}
.ledger-source .operands{flex-basis:100%;display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 12px;font-variant-numeric:tabular-nums}
.ledger-source .operands span{display:inline-flex;gap:5px;align-items:baseline;flex-wrap:wrap}
.ledger-source .operands small{font-size:11px;color:var(--muted)}
.ledger-source+.ledger-source,.ledger-audit>.hint{border-top:1px solid var(--rule)}
.ledger-audit>.hint{padding:8px 0 6px;line-height:1.65}
.ledger-asof{display:flex;flex-wrap:wrap;gap:0 14px;overflow:clip;color:var(--muted);font-weight:400}
.ledger-asof span{position:relative;max-width:100%;text-wrap:pretty}
.ledger-asof span+span::before{content:"";position:absolute;left:-8px;top:.75em;width:2px;height:2px;background:currentColor;border-radius:50%}
.ledger-sources{display:flex;align-items:baseline;flex-wrap:wrap;gap:1px 14px;color:var(--muted);border-top:1px solid var(--rule);padding-top:4px}
.ledger-sources ::slotted(a){display:inline-block;color:var(--action);text-decoration:none;line-height:24px}
.ledger-sources ::slotted(a:hover){text-decoration:underline}
@container ledger (max-width:485px){
 .ledger-row,.ledger-head{padding:4px 5px;gap:6px}
 .ledger-field{font-size:12px}
 .ledger-field small,.ledger-delta small{display:block;margin:0}
 .ledger-strip{gap:2px 9px;padding:0 5px 5px}
 .ledger-strip strong{font-size:13px}
 .ledger-strip .ledger-basis{margin-inline-start:0;flex-basis:100%}
 .ledger-source{gap:3px 8px}
 .ledger-source .operands{display:grid;gap:3px}
 .ledger-source .operands>span{justify-content:space-between}
 .ledger-name{gap:3px}
 .ledger-audit{padding-inline:5px}
 .ledger-asof,.ledger-sources{font-size:11px}
 .ledger-sources{column-gap:10px}
 .ledger-head{font-size:11px}
}
@container ledger (max-width:315px){
 .ledger-row,.ledger-head{grid-template-columns:minmax(60px,1.08fr) repeat(2,minmax(0,1fr)) minmax(0,1.11fr);padding-inline:3px;gap:4px}
 .ledger-name{gap:3px}
 .ledger-name i{width:6px;height:6px}
 .ledger-head .difference-label{display:none}
}
/* Keep digits and the sign together. In a narrow column the comparison
   uses a label line with the difference, then two aligned amounts. */
.ledger-value{font-variant-numeric:tabular-nums;word-break:normal}
.ledger-years button,.ledger-head button{min-height:28px}
@container ledger (max-width:262px){
 .ledger-row,.ledger-head{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:10px;row-gap:4px}
 .ledger-head{font-size:12px}
 .ledger-head>:last-child{grid-area:1/2}
 .ledger-head .difference-label{display:inline}
 .ledger-head .ledger-name:nth-child(2){grid-row:2}
 .ledger-head .ledger-name:nth-child(3){grid-area:2/2}
 .ledger-delta{grid-area:1/2}
 .ledger-field{grid-area:1/1}
 .ledger-field small,.ledger-delta small{display:inline-block;margin-left:4px}
 .ledger-value{grid-row:2}
 .ledger-row .ledger-bar{height:3px}
 .ledger .ledger-row{padding-block:5px}
 .ledger-name i{width:7px;height:7px}
}
@container ledger (max-width:315px){
 .ledger-audit,.ledger-strip{padding-inline:3px}
 .ledger-source b{flex-basis:100%;margin:0}
}
`
export function drawLedger(panel,ctx,peer,selectPeer,selectMetric,{overview,compare,toggle,growth}={}){
 const {node,el,btn,named,pick,fmt,pigment,scale,choose,navigate,d,measures,active,current,person,data}=ctx
 const {ledger,ticks,series}=d
 const at=ticks[current],ids=[person,peer],unit=u=>u==='%'?'百分点':u
 const {sourceRow:source,exact}=ctx
 const pair=m=>ids.map(i=>m.series[i].values[current])
 const diff=([a,b])=>[a,b,a-b].every(Number.isFinite)?a-b:null
 // Keep the decimal point aligned in a pair of monetary columns.
 // Very small amounts retain significant digits instead of showing zero.
 const number=(value,m,signed=false)=>{
  if(m.rawUnit!=='元'||Math.abs(value)<.1&&value!==0)return fmt(value,signed,!!m.rate)
  return (signed&&value>0?'+':'')+(Object.is(value,-0)?0:value).toLocaleString('zh-CN',{
   minimumFractionDigits:2,maximumFractionDigits:2
  })
 }
 const drawBar=(cell,i,v,lo,hi)=>{
  if(!Number.isFinite(v)||!Number.isFinite(hi-lo)||hi===lo)return
  const bar=el(cell,'span','ledger-bar')
  const mark=el(bar,'i')
  bar.style.setProperty('--series',pigment(i))
  const zero=scale(0,lo,hi)*100,end=scale(v,lo,hi)*100
  mark.style.left=Math.min(zero,end)+'%'
  mark.style.width=Math.abs(zero-end)+'%'
  if(lo<0)el(bar,'b').style.left=zero+'%'
 }
 const area=el(panel,'div','ledger')
 if(growth){
  sourcesNote(growth(area))
  return
 }
 const multi=overview&&series.length>2&&data.columns[ledger.when]==='年报'&&data.columns[0]==='公司'&&
  ledger.metadata.some(i=>/^(?:披露日|披露日期|公告日期)$/u.test(data.columns[i]))&&measures.length>=3&&
  measures.some(m=>m.rate)&&ticks.every(t=>/^\d{4}$/u.test(t))
 const switchMode=host=>{
  const next=compare?'全部公司':'两两对比'
  named(btn(host,'link filing-toggle',next,toggle,'filing-switch'),'切换到'+next)
 }
 let inspect=ids
 if(multi&&!compare){
  inspect=overview(area,ctx,{selectMetric,number,switchMode,drawBar})
 }else{
  const top=el(area,'div','ledger-strip')
  const delta=diff(pair(d))
  const who=delta>0?person:peer
  const result=delta===null?'缺少同期数值':delta===0?'两者相同':series[who].name+'高出 '
  el(top,'span','ledger-metric',d.name)
  const summaryLine=el(top,'strong','',result)
  if(delta)el(summaryLine,'span','ledger-amount',number(Math.abs(delta),d)+' '+unit(d.unit))
  if(d.rate)el(top,'span','ledger-basis',d.rate.profit+' ÷ '+d.rate.label+' × 100%')
  if(multi)switchMode(top)
  const head=el(area,'div','ledger-head')
  named(btn(head,'link','交换 ⇄',()=>choose(peer,current),'ledger-swap'),'交换对照顺序')
  for(const i of ids){
   const name=el(head,'span','ledger-name')
   name.style.setProperty('--series',pigment(i))
   el(name,'i')
   const label=el(name,'span','',series[i].name)
   if(series.length>2){
    label.setAttribute('aria-hidden','true')
    pick(name,series.map(s=>s.name),i,i===person?'第一项':'第二项',
     j=>i===person?choose(j,current):selectPeer(j),'ledger-'+(i===person?'a':'b'))
   }
  }
  const deltaTitle=el(head,'span')
  el(deltaTitle,'span','difference-label','差额 · ')
  el(deltaTitle,'span','','左减右')
  named(deltaTitle,'差额，左侧数值减去右侧数值')
  measures.forEach((m,j)=>{
   const values=pair(m),u=m.unit
   const gap=diff(values)
   const row=btn(area,'ledger-row','',()=>selectMetric(j),'ledger-row-'+m.column)
   row.setAttribute('aria-pressed',String(j===active))
   const field=el(row,'span','ledger-field',m.name)
   el(field,'small','',u)
   const lo=Math.min(0,...values.filter(Number.isFinite)),hi=Math.max(0,...values.filter(Number.isFinite))
   values.forEach((v,x)=>{
    const cell=el(row,'span','ledger-value',v===null?'缺测':number(v,m))
    if(v===null)return
    const raw=source(ids[x])[m.column]
    cell.title=exact(raw)+(String(raw).endsWith('%')?'':' '+(m.rawUnit??m.unit))
    drawBar(cell,ids[x],v,lo,hi)
   })
   const value=el(row,'span','ledger-delta',gap===null?'—':number(gap,m,true))
   if(u==='%'&&gap!==null)el(value,'small','','百分点')
   row.title=m.rate?m.name+' = '+m.rate.profit+' ÷ '+m.rate.label+' × 100%':'选择'+m.name+'并核对原值'
  })
 }
 const {income,profit,sales}=d.rate??{}
 const audit=el(area,'details','ledger-audit')
 const summary=el(audit,'summary')
 el(el(summary,'span'),'strong','',at+' · 核对'+d.name+'原值')
 for(const i of inspect){
  const sourceRow=source(i)
  const line=el(audit,'div','ledger-source')
  el(line,'strong','',series[i].name)
  if(!sourceRow){el(line,'span','hint','缺少该期记录');continue}
  if(ledger.code!==undefined)el(line,'span','hint',sourceRow[ledger.code])
  const raw=sourceRow[d.column]
  for(const col of ledger.metadata)
   el(line,'span','hint',data.columns[col]+' '+(sourceRow[col]??'未提供'))
  el(line,'b','',!Number.isFinite(series[i].values[current])?'缺测':exact(raw)+(String(raw).endsWith('%')?'':' '+(d.rawUnit??d.unit)))
  if(d.rate&&Number.isFinite(raw)){
   const operands=el(line,'div','operands')
   for(const [name,column] of [[profit,income],[d.rate.label,sales]]){
    const field=el(operands,'span')
    el(field,'small','',name)
    el(field,'span','',exact(sourceRow[column])+' 元')
   }
   operands.setAttribute('role','group')
   operands.setAttribute('aria-label',profit+' ÷ '+d.rate.label+' × 100%')
  }
 }
 if(data.note)el(audit,'div','hint',data.note)
 sourcesNote(audit)
 function sourcesNote(details){
  // Reuse only host-validated links already present in this artifact.
  // In light DOM the normal trusted-click and destination checks still run.
  const trigger=details.querySelector('summary')
  if(data.asOf){
   // Wrap provenance at a whole source or date, not midway through a year.
   const asOf=el(trigger,'span','ledger-asof')
   for(const part of String(data.asOf).split(/\s*·\s*/u)){
    if(part)el(asOf,'span','',part)
   }
  }
  const sources=Array.isArray(data.sources)?data.sources:[]
  if(!sources.some(s=>s?.label))return
  trigger.querySelector('strong').append('与来源')
  const links=el(details,'div','ledger-sources')
  const anchors=[...document.querySelectorAll('footer.market-footer a[href],.component-reading-footer a[href]')]
  for(const [i,s] of sources.entries()){
   if(!s?.label)continue
   const src=anchors.find(a=>a.getAttribute('href')===s.url)
   if(!src){el(links,'span','',s.label);continue}
   const link=src.cloneNode(false)
   link.textContent=s.label+' ↗'
   link.slot='ledger-link-'+i
   node.append(link)
   el(links,'slot').name=link.slot
  }
 }
}
