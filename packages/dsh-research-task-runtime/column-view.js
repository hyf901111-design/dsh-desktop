// A row can encode independent measurements differently. Only the
// retained column numbers and a small mark vocabulary are serializable.
const compactColumns=`
 .field-head>span,.field-head small{display:none}
 .field-head{display:flex;gap:0;flex-wrap:wrap}
 .field-head button{align-items:start;padding:4px 6px}
 .field-row{grid-template-columns:repeat(var(--mobile),minmax(0,1fr));padding:5px 0;gap:4px 0}
 .field-row>span{padding:2px 6px;text-align:left}
 .field-object{grid-column:1/-1}
 .field-short{display:block;line-height:1.3}
 .field-value b{align-self:flex-start}
 .field-value{gap:2px}
 .field-meter{margin-block:3px}
`
export const columnStyle=`
.matrix-slot{flex:2.5 1 min(382px,100%)}
.column-view{display:grid;gap:5px}
.column-scroll{max-height:max(255px,60vh);overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.column-scroll:has(.field-row:nth-of-type(3):last-child){max-height:max(290px,70vh)}
.field-row,.field-head{
 display:grid;grid-template-columns:minmax(78px,1.3fr) repeat(var(--count),minmax(0,1fr));align-items:stretch;
 width:100%;padding:0;gap:0;border-bottom:1px solid var(--rule);border-radius:0
}
.field-head{background:var(--paper);position:sticky;top:0;z-index:2;align-items:stretch}
.field-head button,.field-object,.field-head>span,.field-value{padding:7px 7px;text-align:right;display:flex;flex-direction:column;align-items:stretch;justify-content:center}
.field-head button{font-size:12px;align-items:flex-end;gap:1px;color:var(--muted);border-radius:0}
.field-head button[aria-pressed=true]{color:var(--action);background:transparent;font-weight:600}
.field-head button small{font-size:11px;font-weight:400;color:var(--muted)}
.field-object,.field-head>span{text-align:left}
.field-object{font-weight:510}
.field-object.repository{display:block;align-self:center}
.repository>span{display:inline-block;max-width:100%;overflow-wrap:anywhere}
.repository .hint{font-weight:400}
.field-row[aria-pressed=true] .field-object{color:var(--action);font-weight:630}
.field-row[aria-expanded] .field-object{display:block;align-self:center}
.field-row[aria-expanded] .field-object::before{
 content:'›';font:16px/1 system-ui;display:inline-block;margin-right:6px;color:var(--muted)
}
.field-row[aria-expanded=true] .field-object::before{transform:rotate(90deg)}
.field-receipt{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));gap:7px 14px;
 padding:8px 10px 10px;background:var(--wash);border-bottom:1px solid var(--rule);margin:0}
.field-receipt dd{margin:1px 0 0;font-weight:540}
.field-value{justify-content:flex-start;gap:4px;position:relative;align-items:stretch}
.field-value b{font-weight:545}
.field-value b,.field-head button span{line-height:1.4}
.field-raw{align-self:flex-end}
.field-value.tint b{border-radius:3px;align-self:flex-end;padding-inline:4px;
 background:color-mix(in srgb,var(--tone) var(--intensity),transparent)}
.field-value.dot,.field-value.bar{padding-bottom:9px}
.field-value .field-meter{
 position:relative;display:block;height:3px;background:var(--rule);margin:2px 2px 0;
 border-radius:2px;align-self:stretch
}
.dot .field-meter{height:1px;margin:3px 3px 1px}
.field-meter .ink{position:absolute;top:0;height:100%;background:var(--tone);border-radius:2px}
.field-meter .axis-mark{position:absolute;top:-2px;width:1px;height:7px;background:var(--muted);opacity:.8}
.field-meter .spot{width:6px;height:6px;border-radius:50%;position:absolute;top:50%;transform:translate(-50%,-50%);background:var(--tone)}
.field-short{display:none}
.column-guide{font-size:12px;color:var(--muted)}
.column-guide summary{cursor:pointer;display:list-item;width:fit-content}
.column-guide p{margin:3px 0}
.column-map{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.column-map .label{flex:1 1 76px;overflow-wrap:anywhere}
.column-map select{font-size:12px}
.column-edit{display:grid;gap:5px}
.column-map .square{font-size:14px}
@container (max-width:407px){ .column-view:not(.two){${compactColumns}}}
@container (min-width:408px) and (max-width:545px){ .column-view.many{${compactColumns}}}
@container (max-width:288px){
 .field-head button,.field-object,.field-value,.field-head>span{padding-inline:3px;font-size:12px}
 .column-view:not(.two) .field-row{grid-template-columns:repeat(2,minmax(0,1fr))}
}
.project-columns .field-row[aria-pressed=true]{box-shadow:inset 2px 0 var(--action)}
.project-columns .field-object.repository>span{display:block}
.column-view.project-columns:is([data-layout=aligned],[data-layout=split]){
 .field-head,.field-row{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(var(--count),minmax(0,1fr));align-items:stretch;gap:0;padding:0}
 .field-head>span{display:flex}
 .field-head button,.field-value,.field-object{padding:6px 5px;gap:3px}
 .field-head button,.field-value{text-align:right;align-items:flex-end}
 .field-head button{min-height:31px}
 .field-object{grid-column:auto}
 .field-short{display:none}
 .field-value{justify-content:center;padding-bottom:12px}
 .field-value b{align-self:flex-end}
 .field-row{min-height:46px}
 .field-value .field-meter{position:absolute;inset:auto 5px 7px}
 .field-value.dot .field-meter{bottom:8px}
}
.column-view.project-columns[data-layout=split]{
 .field-head,.field-row{grid-template-columns:repeat(var(--count),minmax(0,1fr))}
 .field-head>span{display:none}
 .field-object.repository{grid-column:1/-1;padding-bottom:0}
 .field-object.repository>span{display:inline-block}
 .field-head button{white-space:nowrap}
 .field-object{font-weight:570}
 .field-value{padding-block:3px 14px}
 @container (max-width:280px){
  .field-value,.field-head button{padding-inline:3px;font-size:12px}
 }
}
.project-columns .field-value .field-meter{margin:0 3px}
.project-columns .field-value .spot{background:var(--action)}
.project-columns .column-notes{display:flex;flex-wrap:wrap;gap:3px 9px;align-items:baseline;justify-content:space-between}
.project-columns .column-notes>.hint{margin-inline-start:auto}
.column-view.quote-columns .field-object>.hint{display:block;padding-inline-start:13px;font-size:11px;font-weight:400}
.column-view.quote-columns .field-row,.column-view.quote-columns .field-head{
 grid-template-columns:minmax(167px,1.45fr) minmax(92px,1.85fr) repeat(2,minmax(66px,1fr))
}
.column-view.quote-columns .field-head{align-items:center;min-height:33px}
.column-view.quote-columns .field-head button{display:flex;flex-direction:row;align-items:center;justify-content:flex-end;gap:5px}
.column-view.quote-columns .field-value{justify-content:center}
.column-view.quote-columns .change-up{color:color-mix(in srgb,var(--sherlock-price-up,var(--sherlock-market-positive,#d32f34)) 64%,var(--sherlock-text))}
.column-view.quote-columns .change-down{color:color-mix(in srgb,var(--sherlock-price-down,var(--sherlock-market-negative,#00825c)) 64%,var(--sherlock-text))}
.column-view.quote-columns .field-meter{height:6px;background:var(--soft)}
.column-view.quote-columns .field-meter .axis-mark{top:-1px;height:8px}
.column-view.quote-columns .field-object{line-height:1.5}
@container (min-width:552px){
 .column-view.quote-columns .field-row,.column-view.quote-columns .field-head{grid-template-columns:minmax(167px,1.4fr) minmax(130px,2fr) repeat(2,minmax(78px,1fr))}
 .column-view.quote-columns .field-value.bar{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) var(--number-width);gap:9px;padding-block:7px}
 .column-view.quote-columns .bar .field-meter{align-self:center;grid-column:1;grid-row:1;margin-block:0}
 .column-view.quote-columns .bar b{grid-column:2;align-self:center}
}
@container (max-width:465px){
 .column-view.quote-columns .field-head,.column-view.quote-columns .field-row,.column-view.quote-columns:not(.two) .field-row{
  display:grid;grid-template-columns:minmax(0,1.15fr) repeat(2,minmax(0,1fr));padding:0;gap:0
 }
 .column-view.quote-columns .field-head>span,.column-view.quote-columns .field-short{display:none}
 .column-view.quote-columns .field-head button{flex-wrap:wrap;gap:0 3px;padding:4px;text-align:right;line-height:1.35;align-items:baseline}
 .column-view.quote-columns .field-head small{display:inline}
 .column-view.quote-columns .field-row .field-object{grid-column:1/-1;display:flex;flex-direction:row;align-items:baseline;justify-content:flex-start;padding:8px 4px 2px}
 .column-view.quote-columns .field-object>.hint{margin-left:auto;padding-left:5px;text-align:right;white-space:nowrap}
 .column-view.quote-columns .field-value{padding:4px 4px 8px;justify-content:flex-start;text-align:right;gap:3px}
 .column-view.quote-columns .field-value b{align-self:flex-end}
 .column-view.quote-columns .field-meter{margin:2px 0 0}
}
@container (max-width:264px){
 .column-view.quote-columns .field-head button{flex-direction:column;align-items:flex-end;justify-content:flex-start;min-height:39px}
 .column-view.quote-columns .field-head button span{font-size:11px}
 .column-view.quote-columns .field-value b{font-size:12px}
}
/* Preserve full source precision and a single thin divider per pair.
   Use one line per pair when three cells have room for both fields. */
.column-view.quote-columns .field-receipt{
 --fields:repeat(3,minmax(0,1fr));--inset:9px;
 gap:1px;padding:0;align-content:stretch;background:color-mix(in srgb,var(--rule) 76%,var(--soft))
}
.column-view.quote-columns .field-receipt:has(>div:nth-child(6):last-child){grid-template-columns:var(--fields)}
.column-view.quote-columns .field-receipt>div{
 display:grid;grid-template-rows:subgrid;grid-row:span 2;row-gap:1px;
 min-width:0;background:var(--soft);padding:6px var(--inset)
}
.column-view.quote-columns .field-receipt dt{align-self:end;line-height:1.38}
.column-view.quote-columns .field-receipt dd{align-self:start;margin:0;line-height:1.4}
@container (min-width:864px){
 .column-view.quote-columns .field-receipt{--fields:repeat(6,minmax(0,1fr))}
}
@container (min-width:616px) and (max-width:863px){
 .column-view.quote-columns .field-receipt>div{
  grid-row:auto;display:flex;flex-wrap:wrap;align-content:center;gap:2px 6px;padding-block:7px
 }
 .column-view.quote-columns .field-receipt :is(dt,dd){align-self:baseline}
 .column-view.quote-columns .field-receipt dd{margin-left:auto}
}
@container (max-width:465px){
 .column-view.quote-columns .field-receipt{--inset:6px;font-size:12px}
 .column-view.quote-columns .field-receipt>div{padding-block:4px}
 .column-view.quote-columns .field-receipt dt{font-size:11px}
}
@container (max-width:377px){
 .column-view.quote-columns .field-receipt{--fields:minmax(0,.89fr) minmax(0,1.11fr);--inset:5px}
}


/* One unit, one header. Pair a security with its code, and keep all
   prices in the same columns even when the name needs its own line. */
.column-view.session-prices .column-scroll:not(:has(.field-row:nth-of-type(4))){max-height:none}
.column-view.session-prices .field-object>.hint{display:block;margin-inline-start:13px;font-size:11px;font-weight:450;line-height:1.45}
.column-view.session-prices .field-value b{font-variant-numeric:tabular-nums}
.column-view.session-prices[data-layout=aligned] .field-row .field-object{padding-block:3px;line-height:1.35}
.column-view.session-prices[data-layout=aligned] .field-object>.hint{line-height:1.25}
.column-view.session-prices[data-inline] .field-object>.hint{display:inline;margin-inline-start:6px;white-space:nowrap}
.column-view.session-prices[data-inline] .field-row .field-object{white-space:nowrap;align-self:start;padding-top:5px}
.session-prices .column-notes>.quote-gap{margin-inline-start:auto}
.session-prices .column-notes{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 6px}
.session-prices .column-guide{order:-1}
.quote-pages:not([hidden]){display:flex;align-items:center;gap:5px;margin-inline-start:auto;font-size:12px;color:var(--muted)}
.quote-pages button{padding:2px 4px;min-width:22px;min-height:23px;font-size:14px;line-height:1}
.quote-pages button[aria-disabled=true]{opacity:.5;cursor:default}
.quote-window{white-space:nowrap;font-variant-numeric:tabular-nums}
.column-view.session-prices[data-layout]{
 --price-grid:minmax(var(--name-width),1.25fr) repeat(var(--count),minmax(0,1fr));
 .field-head,.field-row{display:grid;grid-template-columns:var(--price-grid);align-items:stretch;gap:0;padding:0}
 .field-head>span{display:flex}
 .field-head button,.field-head>span,.field-row>span{padding:5px 6px;line-height:1.45}
 .field-head button{align-items:flex-end;min-height:32px;white-space:nowrap}
 .field-head small,.field-short{display:none}
 .field-object{grid-column:auto}
 .field-row .field-value{text-align:right;align-items:stretch;gap:2px}
 .field-row .field-value b{align-self:flex-end}
 .field-row .field-value:nth-child(2) b{font-weight:640}
 .field-row .field-meter{margin:5px 3px 2px}
 .field-row .field-value:nth-child(3)::before{
   content:'';position:absolute;inset:7px auto 7px 3px;border-inline-start:1px solid var(--rule)
 }
}
.column-view.session-prices[data-layout=split]{
 --price-grid:repeat(var(--count),minmax(0,1fr));
 .field-head>span{display:none}
 .field-row .field-object{display:flex;grid-column:1/-1;align-items:baseline;flex-direction:row;justify-content:start;padding-bottom:0}
 .field-object>.hint{margin-inline-start:6px}
 .field-row .field-value{padding-top:2px}
}
@container (max-width:531px){
 .column-view.session-prices[data-layout] :is(.field-row>span,.field-head button,.field-head>span){font-size:12px;padding-inline:4px}
}

.column-view.session-prices[data-layout=paired]{
 .field-head{display:flex;gap:0;justify-content:space-between;flex-wrap:wrap}
 .field-head>span{display:none}
 .field-head button{align-items:center;min-width:28px;padding-inline:2px}
 .field-row{grid-template-columns:repeat(2,minmax(0,1fr));padding:5px 0;gap:1px 8px}
 .field-row .field-object{align-self:center;grid-column:auto;padding:0 0 0 2px;line-height:1.4}
 .field-row .field-object>.hint{margin-inline-start:11px}
 .field-row[aria-expanded] .field-object::before{margin-right:4px}
 .field-row .field-value{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:baseline;gap:0 3px;padding:2px 3px;line-height:1.45}
 .field-value .field-short{display:block;text-align:left;font-size:11px;white-space:nowrap}
 .field-value b{white-space:nowrap}
 .field-row .field-value:nth-child(3)::before{display:none}
 .field-row .field-value:nth-child(2){align-self:center;padding-block:5px}
 .field-row .field-meter{grid-column:1/-1;margin:4px 3px 1px}
 .field-head button span{font-size:0;line-height:0}
 .field-head button span::after{content:attr(data-label);font-size:12px;line-height:1.45}
}
@container (max-width:230px){
 .column-view.session-prices[data-layout=paired] .field-row{column-gap:8px}
 .column-view.session-prices[data-layout=paired] .field-row .field-value{padding-inline:2px}
 .column-view.session-prices[data-layout=paired] .field-head button{padding-inline:1px}
}
.column-view.session-prices .field-receipt{display:flex;flex-wrap:wrap;gap:0 12px;padding:6px;background:var(--soft)}
.column-view.session-prices .field-receipt>div{flex:1 1 max(22%,112px);min-width:0;padding-block:4px;border-bottom:1px solid var(--rule)}
@container (max-width:244px){
 .column-view.session-prices .field-receipt>div{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:1px 6px}
 .column-view.session-prices .field-receipt dd{margin-inline-start:auto}
}
.column-view.session-prices .field-receipt :is(dt,dd){font-size:12px;line-height:1.5}
.column-view.session-prices .field-receipt dd{font-variant-numeric:tabular-nums}
.controls .price-unit{white-space:nowrap}
`

// Keep original column ordinals across a change of sort order. A text
// column, identifier, empty measurement or second time axis never becomes
// a numerical mark. A projection without a comparable pair falls back to
// the existing single-measure reader.
export function columnPlan(measures,word='matrix'){
 const items=measures.filter(m=>Number.isInteger(m.column)&&m.column>0&&m.column<32&&m.ticks.length===1)
 if(items.length<2||items.length!==measures.length||new Set(items.map(m=>m.column)).size!==items.length)return []
 if(items.some(m=>m.series.length<2||m.series.length!==items[0].series.length||
   m.series.some((r,i)=>(r.key??r.name)!==(items[0].series[i].key??items[0].series[i].name))))return []
 const basis=items.slice().sort((a,b)=>a.column-b.column)
 const typed=basis.map(m=>{
  const data=m.series.map(s=>s.values[0]).filter(Number.isFinite)
  const low=Math.min(...data),high=Math.max(...data)
  const supported=Number.isFinite(high-low)&&low!==high
  // A difference in unit prices need not answer a performance question.
  // Use a dot for a tight range, and a zero-based bar for signed data.
  const kind=!supported||/价格|最新价|现价|净值|单价/u.test(m.name)?'value':
   low>0&&low>high*.6?'dot':low<0||m.unit==='%'?'bar':
   new Set(data).size<=4&&data.length>=12?'tint':'bar'
  return {m,low,high,kind}
 })
 if(word==='*')return typed
 if(word==='matrix'){
  const rank=items[0].ranking
  if(!rank)return typed.slice(0,5)
  const main=typed.find(c=>c.m.column===rank.metric)
  if(!main)return []
  const find=(name,unit)=>typed.filter(({m})=>name.test(m.name)&&m.unit===unit)
  const prices=find(/^(?:收盘价|最新价)$/u,'元'),changes=find(/^涨跌幅$/u,'%')
  // A quote's amount in a second unit remains in the expandable
  // original record. Do not take two headline slots for one measure.
  if(/^成交(?:金额|额)$/u.test(main.m.name)&&main.m.unit==='亿元'&&prices.length===1&&changes.length===1)
   return [{...main,kind:'bar'},{...changes[0],kind:'value'},{...prices[0],kind:'value'}]
  return [main,...typed.filter(c=>c!==main)].slice(0,5)
 }
 const requested=word.slice(8).split(' ').map(s=>{
  const [ordinal,kind]=s.split('='),match=typed.find(c=>c.m.column===Number(ordinal))
  if(match&&['value','bar','dot','tint'].includes(kind))return {...match,kind}
 }).filter(Boolean)
 return requested.length>=2?requested:typed.slice(0,5)
}

export function editColumns(p,all,visible,replace,{el,btn,pick,named}){
 const encode=fields=>'matrix: '+fields.map(c=>c.m.column+'='+c.kind).join(' ')
 const modes={value:'数值',bar:'零基线条形',dot:'区间点',tint:'深浅'}
 const edit=el(p,'div','column-edit')
 const reorder=(i,k)=>{
  const next=visible.slice()
  next.splice(k,0,...next.splice(i,1))
  replace(encode(next))
 }
 visible.forEach(({m,kind},i)=>{
  const item=el(edit,'div','column-map')
  el(item,'span','label',m.name)
  const type=Object.keys(modes)
  const update=j=>replace(encode(visible.map(c=>c.m===m?{...c,kind:type[j]}:c)))
  pick(item,Object.values(modes),type.indexOf(kind),m.name+'的显示方式',update,'form-'+m.column)
  for(const dir of [-1,1]){
   const move=named(btn(item,'square',dir===-1?'←':'→',()=>reorder(i,i+dir),'move-'+m.column+'-'+dir),m.name+(dir===-1?'左移':'右移'))
   move.disabled=i+dir<0||i+dir>=visible.length
  }
  named(btn(item,'square','×',()=>replace(encode(visible.filter(c=>c.m!==m))),'hide-'+m.column),'隐藏'+m.name).disabled=visible.length<=2
 })
 const unused=all.filter(c=>!visible.some(item=>item.m===c.m))
 if(visible.length<5&&unused.length){
  const extras=el(edit,'div','chips')
  for(const c of unused)btn(extras,'chip','＋ '+c.m.name,()=>replace(encode([...visible,c])),'show-'+c.m.column)
 }
}

export function drawColumns(slot,shown,{priceUnit,el,btn,named,scale,onResize,choose,person,active,sort,ascending,data,inspect,expanded}){
 const group=el(slot,'div','column-view'+(shown.length===2?' two':shown.length>3?' many':''))
 group.style.setProperty('--count',String(shown.length))
 group.style.setProperty('--mobile',shown.length===4?'2':'3')
 const selected=shown.find(c=>c.m===active)??shown[0]
 const value=(m,i)=>m.series[i].values[0]
 const title=m=>m.name+(m.unit?' · '+m.unit:'')
 const plain=(n,m)=>{
  if(!Number.isFinite(n))return '缺测'
  const digits=Number.isInteger(n)?n.toLocaleString('zh-CN'):String(n)
  return digits+(m.unit==='%'?m.unit:m.unit?' '+m.unit:'')
 }
 // Identify price/turnover lists by their fields, independent of
 // source and title. Custom column arrangements retain their own marks.
 const subject=shown[0].m.ranking?.subject??0
 const symbol=data.columns.findIndex(s=>/^(?:证券|产品|股票|基金)?代码$/u.test(s))
 const prices=symbol>0&&shown.length===3&&shown[0].kind==='bar'&&
  /成交[额金]/u.test(shown[0].m.name)&&shown[0].m.unit==='亿元'&&
  shown[1].m.unit==='%'&&/涨跌幅/u.test(shown[1].m.name)&&/收盘价|最新价/u.test(shown[2].m.name)&&
  shown.slice(1).every(c=>c.kind==='value')&&data.rows.every(r=>/^\d{6}\.(?:SH|SZ)$/u.test(r[symbol]))
 // A quote group can use a single unit and a common precision. Custom
 // units, formatted text and more precise source data keep their labels.
 const oneUnit=priceUnit&&symbol>0&&shown.length>=3&&
  shown.every(({m})=>m.unit==='元'&&/^(?:最新价|收盘价|开盘价|今开|昨收|最高价|最低价)$/u.test(m.name))&&
  data.rows.every(r=>/^\d{5,6}(?:\.(?:SH|SZ|BJ|HK))?$/u.test(r[symbol]))
 const decimals=oneUnit?[2,3,4].find(p=>shown.every(({m})=>data.rows.every((r,i)=>{
  const n=value(m,i)
  return !Number.isFinite(n)||typeof r[m.column]==='number'&&Number(n.toFixed(p))===n
 }))):undefined
 const session=decimals!==undefined
 const format=(m,i)=>{
  const raw=data.rows[i][m.column],n=value(m,i)
  if(!Number.isFinite(n))return '—'
  if(session)return n.toFixed(decimals)
  if(prices){
   if(m.unit==='%')return (n>0?'+':'')+(n&&Math.abs(n)<.005?String(n):n.toFixed(2))+'%'
   if(m.unit==='亿元')return n&&Math.abs(n)<.005?String(n):n.toFixed(2)
   if(m.unit==='元'&&Number(n.toFixed(3))===n)return n.toFixed(3)
  }
  const shown=typeof raw==='string'&&raw.length<=26?raw:Number.isInteger(n)?n.toLocaleString('zh-CN'):
   n.toLocaleString('zh-CN',{maximumSignificantDigits:8})
  return m.unit==='%'&&!shown.endsWith('%')?shown+'%':shown
 }
 if(prices){
  group.classList.add('quote-columns')
  const digits=Math.max(...data.rows.map((_,i)=>format(shown[0].m,i).length))
  group.style.setProperty('--number-width',(digits+1)+'ch')
 }
 if(session)group.classList.add('session-prices')
 const project=inspect&&active.record?.push&&data.columns[0]==='仓库'&&shown.length<=3
 const scroll=el(group,'div','column-scroll')
 if(project){
  group.classList.add('project-columns')
  // Reserve equal numeric tracks for the longest count. If the name
  // moves above the row, keep the column headings over the same values.
  const digits=Math.max(...shown.map(({m})=>Math.max(...data.rows.map((_,i)=>format(m,i).length))))
  const fit=()=>{
   if(!scroll.clientWidth)return
   const track=Math.max(60,Math.ceil(scroll.clientWidth<=280?digits*7.6+6:digits*8+10))
   const room=scroll.clientWidth-shown.length*track
   group.dataset.layout=room<0?'compact':room<144?'split':'aligned'
  }
  onResize(group,fit)
  fit()
  requestAnimationFrame(fit)
 }
 const head=el(scroll,'div','field-head')
 el(head,'span','hint',data.columns[subject])
 const colors={bar:'长度从零开始',dot:'点标出本列区间位置',tint:'底色随数值增大而加深',value:'数值'}
 const axes=[]
 for(const c of shown){
  const {m,kind,low,high}=c,by=selected===c
  const toggle=btn(head,'','',()=>sort(m,by&&!ascending),'sort-'+m.column)
  const mark=by?(ascending?' ↑':' ↓'):''
  const heading=project&&m.name==='开放项（含 PR）'?'开放项':m.name
  const label=el(toggle,'span','',heading+mark)
  if(heading!==m.name)toggle.title=m.name
  if(session)label.dataset.label=m.name.slice(0,2)+mark.trim()
  if(m.unit&&m.unit!=='%')el(toggle,'small','',m.unit)
  toggle.setAttribute('aria-pressed',String(by))
  const unavailable=m.record?.quote&&m.series.every(s=>s.values[0]===null)
  const range=unavailable?title(m)+'，暂无有效报价':title(m)+'，'+colors[kind]+(kind==='value'?'':'。最低 '+plain(low,m)+'，最高 '+plain(high,m))
  named(toggle,range+'。'+(by?(ascending?'当前升序，':'当前降序，'):'')+'点击'+(by&&!ascending?'升序':'降序')+'排列')
  if(kind!=='value'&&!unavailable)axes.push(range)
 }
 const order=selected.m.series.map((_,i)=>i)
 const finite=Number.isFinite
 order.sort((i,j)=>{
  const a=value(selected.m,i),b=value(selected.m,j)
  if(!finite(a)||!finite(b))return Number(finite(b))-Number(finite(a))
  return ascending?a-b:b-a
 })
 for(const i of order){
  const r=selected.m.series[i]
  const row=btn(scroll,'field-row','',()=>choose(i),'item-'+i)
  const owner=data.columns[0]==='仓库'&&r.name.indexOf('/')
  if(owner>0){
   const name=el(row,'span','field-object repository')
   el(name,'span','hint',r.name.slice(0,owner+1))
   el(name,'span','',r.name.slice(owner+1))
  }else{
   const name=el(row,'span','field-object',r.name)
   if(prices||session)el(name,'span','hint',data.rows[i][symbol])
  }
  row.setAttribute('aria-pressed',String(i===person))
  const open=expanded&&i===person
  if(!inspect)row.setAttribute('aria-expanded',String(open))
  const readings=prices||session?[r.name,data.rows[i][symbol]]:[r.name]
  for(const {m,kind,low,high} of shown){
   const n=value(m,i)
   const label=m.name+' '+plain(n,m)
   readings.push(label)
   const cell=el(row,'span','field-value '+kind)
   cell.title=label
   if(prices&&m.unit==='%'&&finite(n)&&n)cell.classList.add(n>0?'change-up':'change-down')
   el(cell,'span','hint field-short',session?m.name.slice(0,2):title(m))
   el(cell,'b','field-raw',format(m,i))
   if(!finite(n)||kind==='value'||low===high||!finite(high-low))continue
   const position=scale(n,low,high)
   cell.style.setProperty('--tone',n<0?'var(--sherlock-chart-2,var(--ink))':'var(--ink)')
   if(kind==='tint'){
    cell.style.setProperty('--intensity',(4+position*22)+'%')
    continue
   }
   const rail=el(cell,'span','field-meter')
   rail.setAttribute('aria-hidden','true')
   if(kind==='dot'){
    el(rail,'i','spot').style.left=(100*position)+'%'
   }else{
    const start=Math.min(0,low),end=Math.max(0,high)
    const zero=scale(0,start,end),level=scale(n,start,end)
    const ink=el(rail,'i','ink')
    ink.style.left=(100*Math.min(level,zero))+'%'
    ink.style.width=(100*Math.abs(level-zero))+'%'
    el(rail,'i','axis-mark').style.left=(zero*100)+'%'
   }
  }
  if(!inspect)readings.push(open?'收起原始字段':'查看原始字段')
  row.setAttribute('aria-label',readings.join('，'))
  if(!inspect&&open){
   const dl=el(scroll,'dl','field-receipt')
   dl.id='row-values'
   dl.setAttribute('aria-label',r.name+'原始字段')
   row.setAttribute('aria-controls',dl.id)
   data.columns.forEach((title,k)=>{
    if(k===subject)return
    const value=data.rows[i][k]
    const line=el(dl,'div')
    el(line,'dt','hint',title)
    el(line,'dd','',value??'—')
   })
  }
 }
 const clarify=project&&shown.some(({m})=>m.name==='开放项（含 PR）')
 const notes=clarify||session?el(group,'div','column-notes'):group
 if(session){
  if(shown.some(({m})=>m.record?.quote&&m.series.some(s=>s.values[0]===null)))
   el(notes,'span','hint quote-gap','— 暂无有效报价')
  // A scrollbar can be invisible on macOS. Show the records in view,
  // without changing the selected quote or opening its source fields.
  const items=Array.from(scroll.querySelectorAll('.field-row'))
  const receipt=scroll.querySelector('.field-receipt')
  const pager=items.length>3&&!receipt?el(notes,'div','quote-pages'):null
  let sync=()=>{}
  if(pager){
   pager.setAttribute('role','group')
   pager.setAttribute('aria-label','按当前顺序翻看报价')
   const show=index=>{
    if(items[index])scroll.scrollTop+=items[index].getBoundingClientRect().top-head.getBoundingClientRect().bottom
   }
   let first=0,last=0
   const prev=named(btn(pager,'','↑',()=>{if(first>0)show(Math.max(0,first-(last-first+1)))},'quotes-prev'),'上一屏报价')
   const counter=el(pager,'span','quote-window')
   const next=named(btn(pager,'','↓',()=>show(last+1),'quotes-next'),'下一屏报价')
   sync=()=>{
    pager.hidden=scroll.scrollHeight<=scroll.clientHeight+1
    if(pager.hidden)return
    const top=head.getBoundingClientRect().bottom,bottom=scroll.getBoundingClientRect().bottom
    first=items.findIndex(r=>r.getBoundingClientRect().bottom>top+1)
    last=items.findLastIndex(r=>r.getBoundingClientRect().top<bottom-1)
    if(first<0||last<first)return
    const label=(first+1)+'–'+(last+1)+' / '+items.length
    if(label!==counter.textContent)counter.textContent=label
    prev.setAttribute('aria-disabled',String(first===0))
    next.setAttribute('aria-disabled',String(last===items.length-1))
   }
   scroll.addEventListener('scroll',sync,{passive:true})
   items.forEach((row,i)=>row.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    const to={Home:0,End:items.length-1,ArrowUp:i-1,ArrowDown:i+1}
    if(!Object.hasOwn(to,e.key))return
    e.preventDefault()
    const target=items[to[e.key]]
    if(!target)return
    target.focus({preventScroll:true})
    const r=target.getBoundingClientRect(),top=head.getBoundingClientRect().bottom,bottom=scroll.getBoundingClientRect().bottom
    if(r.top<top)scroll.scrollTop+=r.top-top
    else if(r.bottom>bottom)scroll.scrollTop+=r.bottom-bottom
   }))
  }
  // Reserve the real formatted widths, including the sort arrow. Move
  // the identifier above the values before falling back to named cells.
  const length=Math.max(...shown.map(({m})=>Math.max(...data.rows.map((_,i)=>format(m,i).length))))
  const nameLength=Math.max(...selected.m.series.map((r,i)=>r.name.length*14+String(data.rows[i][symbol]).length*7+36))
  const fit=()=>{
   if(!scroll.isConnected||!scroll.clientWidth)return
   const wide=scroll.clientWidth>531
   const width=wide?98:82
   const price=Math.max(wide?64:58,(wide?8:7.3)*length+(wide?12:8))
   const usable=scroll.clientWidth-price*shown.length
   const inline=usable>=Math.max(width,nameLength)
   group.toggleAttribute('data-inline',inline)
   group.style.setProperty('--name-width',(inline?Math.max(width,nameLength):width)+'px')
   if(usable>=width)group.dataset.layout='aligned'
   else if(usable>=0)group.dataset.layout='split'
   else if(shown.length===5&&length*7.3+34<=scroll.clientWidth/2-3)group.dataset.layout='paired'
   else delete group.dataset.layout
   // Keep the selected quote joined to its source fields. A sticky
   // heading can otherwise expose half of a neighbouring code. Include
   // only complete rows, accounting for wrapped company names.
   scroll.style.scrollPaddingTop=head.offsetHeight+'px'
   if(items.length<=3)return
   const anchor=receipt?items.indexOf(receipt.previousElementSibling):0
   const ceiling=Math.max(280,innerHeight*.6)
   const height=node=>node.getBoundingClientRect().height
   let room=height(head)+height(items[anchor])+(receipt?height(receipt):0)
   let start=anchor
   while(start>0&&room+height(items[start-1])<=ceiling)room+=height(items[--start])
   for(let j=anchor+1;j<items.length&&room+height(items[j])<=ceiling;j++)room+=height(items[j])
   scroll.style.maxHeight=room+'px'
   if(receipt)scroll.scrollTop+=Math.round(items[start].getBoundingClientRect().top-scroll.getBoundingClientRect().top-height(head))
   sync()
  }
  onResize(group,fit)
  fit()
  requestAnimationFrame(fit)
 }
 if(prices){
  // Keep the tabs and sort controls on screen. Scroll only the body and
  // leave both the selected name and its raw values together when possible.
  const fit=()=>{
   if(!scroll.isConnected||!scroll.clientWidth)return
   const top=scroll.getBoundingClientRect().top
   const inset=parseFloat(getComputedStyle(document.body).paddingBottom)||0
   const available=window.innerHeight-top-window.scrollY-inset
   scroll.style.maxHeight=Math.max(126,Math.floor(available))+'px'
   const receipt=scroll.querySelector('.field-receipt')
   if(!receipt)return
   const row=receipt.previousElementSibling
   // At a fixed height a strip of the previous or next row would sit
   // above or below the disclosure. Share that fraction between its margins.
   receipt.style.minHeight=''
   const natural=receipt.getBoundingClientRect().height
   receipt.dataset.natural=String(natural)
   const pitch=row.getBoundingClientRect().height
   const roomForRows=scroll.clientHeight-head.getBoundingClientRect().height-natural
   if(pitch>0&&roomForRows>=pitch&&scroll.scrollHeight>scroll.clientHeight+1){
    const spare=(roomForRows+.1)%pitch
    if(spare>1)receipt.style.minHeight=(natural+spare-.1)+'px'
   }
   const room=row.getBoundingClientRect().top-top-head.offsetHeight
   const overflow=receipt.getBoundingClientRect().bottom-top-scroll.clientHeight
   if(room<0||overflow>0)scroll.scrollTop+=room<0?Math.floor(room):Math.min(Math.ceil(overflow),Math.round(room))
  }
  onResize(group,fit)
  requestAnimationFrame(fit)
 }
 if(axes.length&&(!prices||axes.length>1)){
  const guide=el(notes,'details','column-guide')
  el(guide,'summary','','各列独立刻度')
  for(const line of axes)el(guide,'p','',line)
 }
 if(clarify)el(notes,'span','hint','开放项含 PR')
 return order
}
