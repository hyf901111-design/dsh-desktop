// Render one comparable pair from a long table. Each row uses its own
// unit and zero baseline. Switching dates or metrics never rewrites data.
export const ledgerStyle=`
.ledger-slot{container:ledger / inline-size}
.ledger{font-size:13px;overflow-wrap:anywhere}
.ledger-strip{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between;padding:0 4px 9px}
.ledger-strip strong{font-size:clamp(14px,2.6cqi,18px);line-height:1.4;letter-spacing:-.01em}
.ledger-strip .ledger-basis{color:var(--muted);font-size:12px}
.ledger-years{display:flex;align-items:center;justify-content:flex-end;max-width:100%;gap:2px}
.ledger-years button{min-width:32px;padding:4px clamp(1px,calc(3cqi - 5px),8px);text-align:center;white-space:nowrap;font-size:12px;border-radius:4px}
.ledger-years button[aria-pressed=true]{color:var(--action);font-weight:650}
.ledger-head,.ledger-row{display:grid;grid-template-columns:1.08fr repeat(2,1fr) 1.05fr;align-items:center;gap:clamp(5px,3cqi,22px);text-align:right;width:100%;padding:7px 6px}
.ledger-head{font-size:12px;color:var(--muted);padding-block:4px}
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
.ledger-audit{padding:6px 5px;border-top:1px solid var(--rule);font-size:12px}
.ledger-audit summary{cursor:pointer;line-height:1.6}
.ledger-audit strong{font-weight:580}
.ledger-source{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 12px;margin:7px 0}
.ledger-source b{font-size:13px}
.ledger-source .operands{flex-basis:100%;display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 7px;font-variant-numeric:tabular-nums}
.ledger-source .operands span{display:inline-flex;gap:4px;align-items:baseline;flex-wrap:wrap}
.ledger-source .operands small{font-size:11px;color:var(--muted)}
.ledger-source+.ledger-source{padding-top:6px;border-top:1px solid var(--rule)}
.ledger-note{font-size:12px;color:var(--muted);padding:0 5px}
.ledger-note ::slotted(a){color:var(--action);text-decoration:none}
.ledger-note ::slotted(a:hover){text-decoration:underline}
@container ledger (max-width:485px){
 .ledger-row,.ledger-head{padding:4px 5px;gap:6px}
 .ledger-field{font-size:12px}
 .ledger-field small,.ledger-delta small{display:block;margin:0}
 .ledger-strip{gap:4px;padding-bottom:4px}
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
@media(max-height:390px){
 @container ledger (max-width:610px){
  .ledger-strip{padding-bottom:2px}
  .ledger-row{line-height:1.18;min-height:34px;padding-block:3px}
  .ledger-head{padding-block:2px}
  .ledger-audit{padding-block:4px}
 }
}
`
export function drawLedger(panel,ctx,peer,selectPeer,selectMetric){
 const {node,el,btn,named,pick,fmt,pigment,scale,choose,navigate,d,measures,active,current,person,data}=ctx
 const {ledger,ticks,series}=d
 const at=ticks[current],ids=[person,peer],unit=u=>u==='%'?'百分点':u
 const source=i=>data.rows[ledger.members.get(series[i].name).get(at)]
 const pair=m=>ids.map(i=>m.series[i].values[current])
 const diff=([a,b])=>[a,b,a-b].every(Number.isFinite)?a-b:null
 const gauge=(m,[a,b])=>{
  const size=Math.max(Math.abs(a??0),Math.abs(b??0))
  if(m.unit==='元'&&size>=1e8)return [1e8,'亿元']
  if(m.unit==='元'&&size>=1e4)return [1e4,'万元']
  return [1,m.unit]
 }
 const exact=n=>typeof n==='number'?n.toLocaleString('zh-CN',{maximumSignificantDigits:17}):String(n??'缺测')
 const area=el(panel,'div','ledger')
 const top=el(area,'div','ledger-strip')
 const delta=diff(pair(d)),[k,label]=gauge(d,pair(d))
 const who=delta>0?person:peer
 const result=delta===null?'缺少同期数值':delta===0?'两者相同':series[who].name+'高 '
 const summaryLine=el(top,'strong','',d.name+' · '+result)
 if(delta)el(summaryLine,'span','ledger-amount',fmt(Math.abs(delta)/k)+' '+unit(label))
 if(d.rate)el(top,'span','ledger-basis',d.rate.profit+' ÷ '+d.rate.label)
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
  const values=pair(m),[factor,u]=gauge(m,values)
  const gap=diff(values)
  const row=btn(area,'ledger-row','',()=>selectMetric(j),'ledger-row-'+m.column)
  row.setAttribute('aria-pressed',String(j===active))
  const field=el(row,'span','ledger-field',m.name)
  el(field,'small','',u)
  const lo=Math.min(0,...values.filter(Number.isFinite)),hi=Math.max(0,...values.filter(Number.isFinite))
  values.forEach((v,x)=>{
   const cell=el(row,'span','ledger-value',v===null?'缺测':fmt(v/factor))
   if(v===null)return
   const raw=source(ids[x])[m.column]
   cell.title=exact(raw)+(String(raw).endsWith('%')?'':' '+(m.rawUnit??m.unit))
   if(!Number.isFinite(hi-lo)||hi===lo)return
   const bar=el(cell,'span','ledger-bar')
   const mark=el(bar,'i')
   bar.style.setProperty('--series',pigment(ids[x]))
   const zero=scale(0,lo,hi)*100,end=scale(v,lo,hi)*100
   mark.style.left=Math.min(zero,end)+'%'
   mark.style.width=Math.abs(zero-end)+'%'
   if(lo<0)el(bar,'b').style.left=zero+'%'
  })
  const value=el(row,'span','ledger-delta',gap===null?'—':fmt(gap/factor,true))
  if(u==='%'&&gap!==null)el(value,'small','','百分点')
  row.title=m.rate?m.name+' = '+m.rate.profit+' ÷ '+m.rate.label+' × 100%':'选择'+m.name+'并核对原值'
 })
 const {income,profit,sales}=d.rate??{}
 const audit=el(area,'details','ledger-audit')
 const summary=el(audit,'summary')
 el(summary,'strong','',at+' · 核对'+d.name+'原值')
 for(const i of ids){
  const sourceRow=source(i)
  const line=el(audit,'div','ledger-source')
  el(line,'strong','',series[i].name)
  if(!sourceRow){el(line,'span','hint','缺少该期记录');continue}
  if(ledger.code!==undefined)el(line,'span','hint',sourceRow[ledger.code])
  const raw=sourceRow[d.column]
  el(line,'b','',!Number.isFinite(series[i].values[current])?'缺测':exact(raw)+(String(raw).endsWith('%')?'':' '+(d.rawUnit??d.unit)))
  for(const col of ledger.metadata)
   el(line,'span','hint',data.columns[col]+' '+(sourceRow[col]??'未提供'))
  if(d.rate&&Number.isFinite(raw)){
   const operands=el(line,'div','operands')
   for(const [name,column] of [[profit,income],[d.rate.label,sales]]){
    if(column===sales)el(operands,'span','hint','÷')
    const field=el(operands,'span')
    el(field,'small','',name)
    el(field,'span','',exact(sourceRow[column])+' 元')
   }
   el(operands,'span','hint','× 100%')
  }
 }
 if(data.note)el(audit,'div','hint',data.note)
 // Reuse only host-validated links already present in this artifact.
 // In light DOM the normal trusted-click and destination checks still run.
 const footer=el(area,'div','ledger-note',data.asOf||'')
 const anchors=[...document.querySelectorAll('footer.market-footer a[href],.component-reading-footer a[href]')]
 const sources=Array.isArray(data.sources)?data.sources:[]
 for(const [i,s] of sources.entries()){
  if(!s?.label)continue
  if(footer.childNodes.length)footer.append(' · ')
  const src=anchors.find(a=>a.getAttribute('href')===s.url)
  if(!src){el(footer,'span','',s.label);continue}
  const link=src.cloneNode(false)
  link.textContent=s.label+' ↗'
  link.slot='ledger-link-'+i
  node.append(link)
  el(footer,'slot').name=link.slot
 }
}
