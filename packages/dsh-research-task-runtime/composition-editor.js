// Only offer operations already validated for the observations in this card.
// Rank them by the data, not by the order of keys in the shared renderer.
export function drawAdditions(settings,choices,d,ctx){
 const {el,btn,named,names,opened,toggle,append}=ctx
 const source=d.record
 const priorities=d.ledger?['pair','trace','heat','ledger']:
  d.clock?['where','trace','pair','turn','focus']:
  source?.eventTime!==undefined?['map','bins','scatter','inspect']:
  source?.quote?['ratio','matrix','order','inspect']:
  source?.registry?['order','scatter','matrix','inspect']:
  source?.push?['age','order','scatter','ratio','matrix','inspect']:
  d.ticks.length>1?['trace','pair','rank','heat','turn','focus']:
  ['rank','share','low','offset','lead']
 const picks=[...new Set([...priorities,...choices])].filter(k=>choices.includes(k)).slice(0,choices.length<=5?5:3)
 const extra=choices.filter(k=>!picks.includes(k))
 const line=(parent,label)=>{
  const group=el(parent,'div','add-line')
  group.setAttribute('role','group')
  group.setAttribute('aria-label',label)
  el(group,'span','hint',label)
  return group
 }
 const buttons=(group,keys)=>{
  const actions=el(group,'div','add-actions')
  for(const k of keys)named(btn(actions,'add-option',names[k],()=>append(k),'add-'+k),'添加'+names[k])
 }
 const primary=line(settings,'添加')
 buttons(primary,picks)
 if(!extra.length)return
 const all=el(settings,'div','add-rest')
 all.id='other-views'
 const sections=[
  ['时间',['trace','heat','turn','slope','focus','peaks','shift','position','age','threshold']],
  ['对比',['ledger','pair','gap','matrix','offset','scatter','order','ratio']],
  ['分布',['share','rank','lead','low','map','depth','bins']],
 ]
 const placed=new Set()
 for(const [label,keys] of sections){
  const available=keys.filter(k=>extra.includes(k))
  if(!available.length)continue
  buttons(line(all,label),available)
  for(const key of available)placed.add(key)
 }
 const remaining=extra.filter(k=>!placed.has(k))
 if(remaining.length)buttons(line(all,'查阅'),remaining)
 const more=btn(primary,'add-more','',()=>{
  const next=all.hidden
  toggle(next)
  show(next)
 },'more-views')
 more.setAttribute('aria-controls',all.id)
 function show(open){
  all.hidden=!open
  more.setAttribute('aria-expanded',String(open))
  more.textContent=open?'收起':'更多'
  named(more,open?'收起其他视图':'展开其他 '+extra.length+' 种视图')
 }
 show(opened)
}

export const editorStyle=`
.settings{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding:7px 0 10px;border-block:1px solid var(--rule);margin:0 0 12px;font-size:12px}
.settings .stack,.settings .cells,.settings .cell,.toolbar{display:flex;gap:4px 7px;flex-wrap:wrap}
.settings .stack{flex-wrap:nowrap;align-items:center}
.settings .movers{display:grid;gap:2px}
.settings .cell,.settings .cells{flex:1 1 auto}
.settings .cell{flex-direction:column;align-items:stretch;padding:3px 0;min-width:min(140px,100%)}
.settings .stack+.stack{border-top:1px solid var(--rule);padding-top:4px}
.settings button{min-width:28px;min-height:28px;border-radius:4px}
.settings .chips{gap:2px}
.settings .chip{border:0;background:transparent}
.settings .chip[aria-pressed=true]{color:var(--action);background:var(--wash)}
.settings .chip:enabled:hover{background:color-mix(in srgb,var(--primary) 14%,transparent)}
.settings .cell>.toolbar{min-height:28px}
.settings .cell>.toolbar>span:first-child{font-weight:600}
.settings .add-line{display:grid;grid-template-columns:32px minmax(0,1fr) auto;align-items:start;gap:3px 8px}
.settings .add-line>.hint{line-height:28px}
.settings>.add-line{border-top:1px solid var(--rule);padding-top:7px}
.settings .add-actions{display:flex;flex-wrap:wrap;gap:2px 6px}
.settings .add-option{padding:3px 5px}
.settings .add-option::before{content:'+';color:var(--action);margin-right:4px;font-size:14px;line-height:1}
.settings .add-more{display:inline-flex;align-items:center;gap:7px;color:var(--action);padding-inline:5px}
.settings .add-more::after{content:'';height:6px;width:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
.settings .add-more[aria-expanded=true]::after{transform:translateY(2px) rotate(225deg)}
.settings .add-rest{display:grid;gap:4px}
.settings.single{grid-template-columns:minmax(0,1fr) auto;align-items:start}
.settings.single>.toolbar{grid-area:1/2}
.settings.single .stack{grid-area:1/1}
.settings.single .cell{padding:0}
.settings.single>.add-line,.settings.single>.add-rest{grid-column:1/-1}
@container reading (max-width:345px){
 .settings .add-line{gap:2px 4px;grid-template-columns:28px minmax(0,1fr) auto}
 .settings .add-actions{gap:2px}
 .settings .add-option{padding-inline:3px}
 .settings .add-option::before{margin-right:2px}
}
@container reading (max-width:284px){
 .settings>.add-line{grid-template-columns:1fr auto}
 .settings>.add-line>.add-actions{grid-area:2/1/3/-1}
}
`
