export const quoteRankStyle=`
.qr-comparison{font-size:13px;font-variant-numeric:tabular-nums;line-height:1.45}
.qr-summary,.qr-tools,.qr-id,.qr-result,.qr-values,.qr-values>span{
 display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 9px
}
.qr-summary{justify-content:space-between;padding:1px 5px 7px}
.qr-summary>span:first-child,.qr-result b{font-weight:600}
.qr-tools{justify-content:flex-end}
button.qr-swap{font-size:12px;min-height:28px;padding-inline:6px;color:var(--action)}
.qr-wide{display:grid;grid-template-columns:minmax(0,1fr) clamp(72px,24cqi,275px) minmax(0,1fr)}
.qr-head,.qr-columns{color:var(--muted);font-size:12px}
.qr-head{padding:5px 6px;border-block:1px solid var(--rule)}
.qr-head>span:nth-child(2){text-align:center}
.qr-head>span:last-child{text-align:right}
.qr-side{display:grid;grid-auto-rows:clamp(33px,4.6cqi,41px);min-width:0}
.qr-links{position:relative;margin-inline:5px}
.qr-links svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.qr-links path{stroke:color-mix(in srgb,var(--muted) 56%,transparent);stroke-width:1.5}
.qr-links path.qr-focus{stroke:var(--action);stroke-width:2.8}
button.qr-option{
 display:grid;align-items:center;width:100%;min-width:0;max-width:none;
 border-radius:0;border:0;line-height:1.4;text-align:right;
 box-shadow:inset 0 -1px var(--rule);padding:4px 6px;font-size:13px
}
button.qr-edge{grid-template-columns:20px minmax(0,1fr) max-content;gap:8px}
.qr-side:last-child .qr-edge{grid-template-columns:max-content minmax(0,1fr) 20px}
.qr-side:last-child .qr-pos{grid-column:3;grid-row:1}
.qr-side:last-child .qr-pct{grid-column:1;grid-row:1;text-align:left}
.qr-side:last-child .qr-stock,.qr-side:last-child .qr-pos{text-align:right}
.qr-stock,.qr-pos{text-align:left}
.qr-stock{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:560}
.qr-pos{color:var(--muted);font-size:12px}
.qr-option:is(.qr-focus,[aria-pressed=true]) .qr-pos,.qr-option.qr-focus .qr-stock{color:var(--action)}
.qr-option[aria-pressed=true]{box-shadow:inset 2px 0 var(--action),inset 0 -1px var(--rule)}
.qr-side:last-child .qr-option[aria-pressed=true]{box-shadow:inset -2px 0 var(--action),inset 0 -1px var(--rule)}
.qr-pct,.qr-change{font-weight:560;white-space:nowrap}
.qr-pct.rise{color:color-mix(in srgb,var(--sherlock-price-up,var(--sherlock-market-positive)) 70%,var(--sherlock-text))}
.qr-pct.fall{color:color-mix(in srgb,var(--sherlock-price-down,var(--sherlock-market-negative)) 70%,var(--sherlock-text))}
.qr-omitted{padding:7px 5px;border-bottom:1px solid var(--rule)}
.qr-details{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 12px;padding:9px 6px 1px}
.qr-result{color:var(--action);justify-content:flex-end}
.qr-values{grid-column:1/-1;justify-content:space-between}
.qr-values>span{gap:2px 5px}
.qr-values b{font-weight:550}
.qr-compact{display:none}
@container (width<532px){
 .qr-wide{display:none}
 .qr-compact{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,auto)}
 .qr-cols,button.qr-cols{display:grid;grid-column:1/-1;grid-template-columns:subgrid;column-gap:10px;padding:6px 5px}
 .qr-columns{border-block:1px solid var(--rule);text-align:right}
 .qr-columns>span:first-child{text-align:left}
 .qr-result{font-size:12px;gap:1px 6px}
}
@container (width<360px){
 .qr-cols,button.qr-cols{column-gap:6px;font-size:12px}
 .qr-details{grid-template-columns:minmax(0,1fr) max-content;padding-inline:4px;gap:3px 5px}
 .qr-result{flex-direction:column;align-items:flex-end}
 .qr-id>.hint{font-size:11px}
 .qr-summary,.qr-values{gap:3px 5px}
 .qr-values>span{display:grid;gap:1px}
 .qr-values>span:last-child{text-align:right}
}
@container (width<280px){
 .qr-compact{grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto}
 .qr-columns>span:first-child{display:none}
 .qr-columns>span:nth-child(2){text-align:left}
 .qr-cols .qr-stock{grid-column:1/-1}
 .qr-cols .qr-pct:nth-child(2){text-align:left}
 .qr-cols,button.qr-cols{padding-inline:3px;row-gap:2px}
 .qr-details{display:flex;flex-direction:column;align-items:stretch}
 .qr-result,.qr-id{flex-direction:row;justify-content:space-between;align-items:baseline}
 .qr-values b{font-size:12px}
}
`

// Compare two returns calculated from the same quote. The connecting
// lines join ranks, never prices, and do not represent a path through time.
export function quoteRankData(space,source,recipe){
 if(!space||!/^ratio: 2\/[34] change$/u.test(recipe)||!Array.isArray(source.rows))return
 const opening=space.evaluate('ratio: 2/3 change')
 const prior=space.evaluate('ratio: 2/4 change')
 if(!opening||!prior||opening.b.name!=='今开'||prior.b.name!=='昨收'||opening.a!==prior.a)return
 const {quote}=opening.a.record??{}
 const {rows}=source
 if(!quote||rows.length<2||opening.items.length!==rows.length||
   new Set(rows.map(row=>row[quote.code])).size!==rows.length||
   rows.some(row=>typeof row[quote.time]!=='string')||
   new Set(rows.map(row=>row[quote.time].slice(0,10))).size!==1)return
 // If a quote is suspended, don't make the two rankings cover
 // different stocks. The ordinary quotation table still shows its row.
 const usable=opening.items.filter((r,i)=>r.value!==null&&prior.items[i].value!==null)
 if(usable.length<2)return
 const covered=new Set(usable.map(r=>r.i))
 const rank=view=>{
  let previous
  const ranked=view.ranked.filter(r=>covered.has(r.i)).map((r,j)=>{
   // Equal ratios share the rank even if their opening prices differ.
   const value=Number(r.value.toFixed(9))
   const place=value===previous?.value?previous.place:j+1
   previous={value,place}
   return {...r,place,slot:j}
  })
  return {name:view.b.name,ranked,positions:new Map(ranked.map(item=>[item.i,item]))}
 }
 const pair=[rank(prior),rank(opening)]
 return {pair,quote,unit:opening.a.unit,unranked:opening.items.filter(row=>!covered.has(row.i)),
   first:recipe.startsWith('ratio: 2/3')?1:0}
}

export function drawQuoteRanks(slot,ui,board,first,flip){
 const {el,vec,btn,named,choose,person,data}=ui
 const {pair,quote,unit,unranked}=board
 const a=pair[first],b=pair[1-first]
 const stock=r=>data.rows[r.i][quote.code], time=r=>data.rows[r.i][quote.time]
 const rate=n=>(n>0?'+':n<0?'−':'')+Math.abs(n).toFixed(Math.min(9,Math.max(2,n?1-Math.floor(Math.log10(Math.abs(n))):2)))+'%'
 const price=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:8})
 const tone=n=>n>0?'rise':n<0?'fall':''
 const change=(x,y)=>x.place===y.place?'持平':(x.place>y.place?'上升':'下降')+Math.abs(x.place-y.place)+'名'
 const selected=a.positions.get(person)
 const host=el(slot,'div','qr-comparison')
 const toolbar=ui.primaryTools||el(host,'div','qr-tools')
 toolbar.hidden=false
 const action=btn(toolbar,'qr-swap','⇄ 交换基准',flip,'qr-swap')
 named(action,'交换比较顺序，先看相对'+b.name+'的涨跌幅')
 const summary=el(host,'div','qr-summary')
 const title=el(summary,'span','',a.name+' → '+b.name)
 const changed=a.ranked.filter(r=>r.place!==b.positions.get(r.i).place).length
 el(summary,'span','hint',changed?'换基准后 '+changed+' 只名次变化':'换基准后名次一致')
 title.title='两组排名共用最新报价，均按涨跌幅从高到低排列'
 const head=el(host,'div','qr-wide qr-head')
 el(head,'span','','较'+a.name+'涨跌幅')
 el(head,'span','','名次')
 el(head,'span','','较'+b.name+'涨跌幅')
 const chart=el(host,'div','qr-wide qr-chart')
 const left=el(chart,'div','qr-side')
 const rail=el(chart,'div','qr-links')
 const right=el(chart,'div','qr-side')
 const svg=vec(rail,'svg',{viewBox:'0 0 100 '+(40*a.ranked.length),preserveAspectRatio:'none','aria-hidden':'true'})
 const compact=el(host,'div','qr-compact')
 const cols=el(compact,'div','qr-cols qr-columns')
 for(const label of ['名称','较'+a.name,'较'+b.name,'名次'])el(cols,'span','',label)
 const marks=new Map(),buttons=new Map()
 const point=(i)=>{
  for(const [j,path] of marks){
   path.classList.toggle('qr-focus',i===j)
   for(const button of buttons.get(j).values())button.classList.toggle('qr-focus',i===j)
  }
  if(marks.has(i))svg.append(marks.get(i))
 }
 const hearing=(x,y)=>x.name+'，较'+a.name+rate(x.value)+'，第'+x.place+'名，较'+b.name+rate(y.value)+'，第'+y.place+'名，'+change(x,y)
 const option=(parent,x,y,which)=>{
  const row=btn(parent,'qr-option '+(which==='both'?'qr-cols':'qr-edge'),'',()=>choose(x.i),'qr-'+which+'-'+x.i)
  row.setAttribute('aria-pressed',String(person===x.i))
  named(row,hearing(x,y))
  buttons.get(x.i).set(which,row)
  row.addEventListener('pointerenter',()=>point(x.i))
  row.addEventListener('pointerleave',()=>point(person))
  row.addEventListener('focus',()=>point(x.i))
  row.addEventListener('blur',()=>point(person))
  row.addEventListener('keydown',e=>{
   if(e.ctrlKey||e.altKey||e.shiftKey||e.metaKey)return
   if((which==='a'&&e.key==='ArrowRight')||(which==='b'&&e.key==='ArrowLeft')){
    e.preventDefault()
    buttons.get(x.i).get(which==='a'?'b':'a').focus()
    return
   }
   const delta=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0
   if(!delta)return
   e.preventDefault()
   const rows=Array.from(parent.querySelectorAll('.qr-option'))
   rows[rows.indexOf(row)+delta]?.focus()
  })
  return row
 }
 const display=(row,r)=>{
  el(row,'span','qr-pos',r.place)
  el(row,'span','qr-stock',r.name)
  el(row,'b','qr-pct '+tone(r.value),rate(r.value))
 }
 for(const x of a.ranked){
  const y=b.positions.get(x.i)
  buttons.set(x.i,new Map())
  const top=x.slot*40+20,end=y.slot*40+20
  marks.set(x.i,vec(svg,'path',{d:'M0 '+top+' C40 '+top+' 60 '+end+' 100 '+end,fill:'none','vector-effect':'non-scaling-stroke'}))
  display(option(left,x,y,'a'),x)
  const row=option(compact,x,y,'both')
  el(row,'span','qr-stock',x.name)
  for(const r of [x,y])el(row,'b','qr-pct '+tone(r.value),rate(r.value))
  el(row,'span','qr-change',x.place+' → '+y.place)
 }
 for(const y of b.ranked){
  const x=a.positions.get(y.i)
  display(option(right,x,y,'b'),y)
 }
 point(person)
 if(unranked.length)el(host,'div','qr-omitted hint',unranked.map(r=>r.name).join('、')+' 缺少有效基准价或最新价，未参与两组排名')
 const details=el(host,'div','qr-details')
 details.setAttribute('role','status')
 if(!selected){
  el(details,'span','hint','所选证券未参与排名，请选择可比证券或查看原始报价')
  return
 }
 const other=b.positions.get(person)
 const identity=el(details,'div','qr-id')
 el(identity,'strong','',selected.name)
 el(identity,'span','hint',stock(selected)+' · '+time(selected).slice(-8))
 const result=el(details,'div','qr-result')
 el(result,'b','',selected.place===other.place?'均为第 '+selected.place+' 名':'第 '+selected.place+' 名 → 第 '+other.place+' 名')
 if(selected.place!==other.place)el(result,'span','',change(selected,other))
 const levels=el(details,'div','qr-values')
 for(const [key,value] of [[a.name,selected.x],['最新价',selected.y],[b.name,other.x]]){
  const cell=el(levels,'span','')
  el(cell,'span','hint',key)
  named(el(cell,'b','',price(value)),key+' '+price(value)+unit)
 }
}
