export const priceMoveStyle=`
.move-surface{container:prices / inline-size;flex:2 1 min(430px,100%)}
.price-moves{display:grid;gap:10px;font-variant-numeric:tabular-nums;font-size:13px}
.price-toolbar,.price-bases,.price-summary,.move-name{display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap}
.price-toolbar{justify-content:space-between;gap:6px 16px;padding-bottom:6px;border-bottom:1px solid var(--rule)}
.price-toolbar .price-bases{margin-inline-start:auto}
.price-bases{gap:3px;flex-wrap:nowrap}
.price-bases .hint{padding-right:3px}
.price-base:disabled{color:var(--muted);opacity:.62;cursor:default;background:transparent}
.price-missing{font-size:12px;line-height:1.4}
.price-base{white-space:nowrap;min-height:28px;padding-inline:7px}
.price-base[aria-pressed=true]{color:var(--action);font-weight:590;background:var(--wash)}
.price-meta{display:flex;flex-wrap:wrap;align-items:center;gap:3px 12px}
.price-meta>.instrument-time{margin:0;line-height:1.4}
.price-meta>.price-summary{margin-inline-start:auto}
@container reading (max-width:470px){.price-meta>.price-summary{display:none}}
.price-summary{font-size:12px;gap:2px 12px}
:is(.price-moves,.price-summary) .rise{--sign:var(--sherlock-price-up,var(--sherlock-market-positive))}
:is(.price-moves,.price-summary) .fall{--sign:var(--sherlock-price-down,var(--sherlock-market-negative))}
.price-summary span,.move-item b{color:color-mix(in srgb,var(--sign,var(--sherlock-text)) 59%,var(--sherlock-text))}
.move-grid.move-waiting{grid-template-columns:minmax(0,1fr) auto auto}
.move-waiting .move-line{column-gap:12px}
.move-waiting .move-line .stock{display:flex;overflow-wrap:anywhere}
@container prices (max-width:339px){
 .move-waiting .move-line{column-gap:5px;font-size:12px;padding-inline:2px}
 .move-waiting .stock .ticker{display:none}
}
.move-grid{display:grid;overflow:auto;scrollbar-width:thin;grid-template-columns:minmax(142px,1.1fr) 88px 94px minmax(76px,2.5fr) 76px}
.move-line{display:grid;grid-template-columns:subgrid;grid-column:1/-1;align-items:center;column-gap:16px;padding:6px 7px;
 border-bottom:1px solid var(--rule);text-align:right;width:100%;max-width:none;border-radius:0}
.move-heading{position:sticky;top:0;z-index:1;background:var(--paper);color:var(--muted);font-size:12px}
.move-line .stock{display:flex;gap:2px 9px;flex-wrap:wrap;align-items:baseline;text-align:left}
.move-line .quote-pair{display:none;white-space:nowrap}
.move-heading .quote-now,.move-heading .quote-basis{white-space:nowrap}
.move-item .stock strong{font-size:14px;font-weight:530}
.move-item .ticker{color:var(--muted);font-size:11px;letter-spacing:.02em}
.move-item{min-height:43px;font-size:14px}
.move-item[aria-pressed=true] .stock strong{font-weight:640}
.move-item[aria-pressed=true]{box-shadow:inset 2px 0 var(--ink)}
.move-ruler{display:flex;justify-content:space-between;align-items:center;white-space:nowrap;position:relative;font-size:11px}
.move-ruler{container:price-axis / inline-size}
@container prices (min-width:449px){
 .move-line .quote-pair,.move-line .quote-now{padding-inline-end:6px}
 .move-heading .move-ruler::before{content:"";position:absolute;inset-block:0;inset-inline-start:-10px;border-inline-start:1px solid var(--rule)}
}
/* Align a midpoint cue with the bar track on wide, single-sided plots. */
.move-tick{display:none}
@container prices (min-width:740px){
 .move-tick{display:block;position:absolute;left:50%;height:100%;border-inline-start:1px dashed var(--rule)}
 .move-ruler[data-middle]::after{content:attr(data-middle);position:absolute;left:50%;transform:translateX(-50%)}
}
.move-ruler span:nth-child(2){position:absolute;left:var(--move-zero);transform:translateX(-50%)}
@container price-axis (max-width:218px){
 .move-ruler span:not(:nth-child(2)){visibility:hidden;font-size:0}
}
@container price-axis (min-width:88px){
 .move-distance .move-ruler span:not(:nth-child(2)){visibility:visible;font-size:11px}
}
.move-distance .move-track::before{transform:translateX(-.5px)}
.move-track{position:relative;display:block;align-self:stretch;min-height:22px;margin-block:-6px}
.move-track::before{content:'';position:absolute;height:100%;width:1px;left:var(--move-zero);top:0;background:color-mix(in srgb,var(--muted) 75%,transparent)}
.move-track::after{content:'';position:absolute;inset:50% 0 auto;border-top:1px solid var(--rule);z-index:-1}
.move-track i{position:absolute;height:10px;top:calc(50% - 5px);background:var(--sign,var(--muted));border-radius:2px}
.move-track i.even{min-width:7px;height:7px;top:calc(50% - 3px);transform:translateX(-50%);border-radius:50%}
.move-pct{text-align:right;font-weight:590}
.move-heading .move-pct{font-weight:550;min-height:26px;margin-block:-2px;padding:2px 0;color:var(--sherlock-text);white-space:nowrap}
.move-heading .move-pct:hover{text-decoration:underline;text-underline-offset:3px}
.move-detail{
 display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:12px;
 padding:0 6px 2px;line-height:1.55;align-items:center
}
.move-name{gap:2px 9px;min-height:24px}
.move-name strong{font-size:14px}
.move-subject{container:move-subject / inline-size}
.move-facts{display:flex;gap:2px 12px;flex-wrap:wrap;font-size:12px;margin-top:3px}
.move-facts>span{display:inline-flex;align-items:baseline;gap:4px}
.move-facts b{font-weight:540}
@container move-subject (max-width:268px){
 .move-facts:has([data-wide-price]){
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:6px
 }
 .move-facts:has([data-wide-price])>span{display:grid;gap:0}
}
.move-pager{display:flex;align-items:center;gap:2px;font-size:12px;color:var(--muted);white-space:nowrap}
.move-step{font-size:14px;min-width:26px;min-height:26px;line-height:1;padding:4px;text-align:center;color:var(--ink)}
.move-step[aria-disabled=true]{opacity:.48;color:var(--muted);cursor:default}
.move-formula{
 display:flex;align-items:baseline;justify-content:flex-end;gap:3px 9px;flex-wrap:wrap;
 padding-inline-start:12px;border-inline-start:1px solid var(--rule);text-align:right
}
.move-change{display:inline-flex;align-items:baseline;gap:7px;white-space:nowrap}
.move-amount{font-size:13px;font-weight:560}
.move-change b{border-inline-start:1px solid var(--rule);padding-inline-start:7px}
.move-formula b{font-size:16px;color:color-mix(in srgb,var(--sign,var(--sherlock-text)) 59%,var(--sherlock-text))}
.move-formula .equation{width:100%;font-size:12px;text-wrap:balance;color:var(--muted)}
@container prices (min-width:500px) and (max-width:739px){
 .move-formula{column-gap:6px;row-gap:1px}
 .move-change{gap:5px}
 .move-change b{font-size:14px;padding-inline-start:5px}
 .move-amount{font-size:12px}
}
/* On a narrow card the range belongs to the selected quote as much
   as the formula. Reflow its scale between the two endpoints. */
.move-range{container:quote-range / inline-size;display:grid;font-size:12px;align-content:center}
.day-values b{font-weight:540}
.day-values>span{display:flex;align-items:baseline;gap:4px;white-space:nowrap}
.day-key{color:var(--muted)}
.day-key::before,.day-scale i{content:"";width:7px;height:7px;border-radius:50%;background:var(--ink)}
.day-key::before{display:inline-block;align-self:center}
.day-scale{height:2px;background:color-mix(in srgb,var(--muted) 45%,transparent);position:relative;align-self:center;margin-inline:4px}
.day-scale i{position:absolute;top:50%;transform:translate(-50%,-50%);outline:2px solid var(--paper);width:9px;height:9px}
@container prices (min-width:546px){
 .move-detail:has(.move-range){grid-template-columns:minmax(190px,1fr) minmax(145px,1.14fr) minmax(165px,.96fr);gap:8px}
 .move-range{
  grid-template-rows:auto 18px;align-self:stretch;row-gap:4px;
  padding-inline:clamp(10px,2cqi,24px);border-inline:1px solid var(--rule)
 }
 .move-range+.move-formula{padding-inline-start:0;border:0}
 .day-values{display:flex;align-items:baseline;justify-content:space-between;gap:1px 4px}
}
@container prices (width < 546px){
 .move-detail:has(.move-range){padding-top:4px;row-gap:5px}
 .move-range{grid-template-columns:auto minmax(0,1fr) auto;column-gap:8px;align-items:center}
 .day-values{display:contents}
 .day-values .day-key{display:none}
 .day-values>span:last-child{grid-column:3;grid-row:1}
 .day-scale{grid-column:2;grid-row:1}
}
@container prices (min-width:500px) and (width < 546px){
 .move-range{grid-row:2;grid-column:1}
 .move-range+.move-formula{grid-column:2;grid-row:1/3}
}
@container prices (max-width:499px){
 .move-range+.move-formula{border-top:1px solid var(--rule);padding-top:5px}
}
@container quote-range (max-width:163px){
 .day-values .day-key{display:none}
}
@container quote-range (max-width:196px){
 .move-range[data-wide-price] .day-key{display:none}
}
@container prices (min-width:546px) and (max-width:649px){
 .move-formula .equation{word-spacing:-.1em}
 .move-detail:has(.move-range) .move-facts{column-gap:7px}
 .move-facts>span{column-gap:3px}
 .day-values>span{column-gap:3px}
}
.move-heading .stock{align-items:center;flex-wrap:nowrap;gap:4px;min-height:22px}
.move-heading .move-pager{font-weight:450;margin-inline-start:auto;font-size:11px}
.move-pager .move-step{margin-block:-2px}
@container move-subject (max-width:251px){
 .move-name:has(.move-pager:not([hidden])) .move-code{display:none}
}
@container prices (max-width:499px){
 .move-detail{grid-template-columns:minmax(0,1fr);gap:4px;padding:0 4px 2px}
 .move-formula{border:0;padding:0;justify-content:space-between;align-items:baseline;gap:1px 6px;text-align:left}
 .move-formula b{font-size:14px}
 .move-formula .hint{font-size:12px}
 .move-pager{margin-left:auto}
}
@container prices (max-width:595px){
 .move-grid{grid-template-columns:minmax(138px,1fr) minmax(126px,1.3fr) minmax(76px,2fr) 70px}
 .move-line{column-gap:12px}
 .move-line .quote-basis,.move-line .quote-now{display:none}
 .move-line .quote-pair{display:block;font-size:12px}
 .move-ruler span:not(:nth-child(2)){visibility:hidden;font-size:0}
 .price-summary{display:none}
}
@container prices (max-width:448px){
 .price-moves{gap:5px}
 .price-toolbar{padding-bottom:3px}
 .move-heading{padding-block:0}
 .move-item{min-height:37px;line-height:1.32;padding-block:2px}
 .move-track{margin-block:-2px}
 .move-step{min-height:24px}
 .move-name{min-height:20px}
 .move-detail{gap:2px;line-height:1.4}
 .move-facts{margin-top:1px}
 .move-grid{grid-template-columns:clamp(118px,37%,144px) minmax(54px,1fr) 69px}
 .move-line{column-gap:11px;padding-inline:5px}
 .move-line .quote-pair{grid-column:1;text-align:left}
 .move-heading .stock,.move-item .ticker{display:none}
 .move-item .quote-pair{word-spacing:-.08em}
 .move-item .quote-pair{grid-row:2;color:var(--muted)}
 .move-item .move-track,.move-item .move-pct{grid-row:1 / span 2}
 .move-track{grid-column:2}
 .move-pct{grid-column:3}
 .move-facts{width:100%;gap:0 10px}
}
/* Keep a complete price pair on two lines in compact cards. */
@container prices (max-width:448px){
 .move-detail:has(.move-range){padding-block:0;row-gap:2px}
 .move-range+.move-formula{padding-top:3px}
 .move-item{min-height:35px;line-height:1.24;padding-block:1px}
 .move-track{margin-block:-1px}
 .move-heading .stock{min-height:20px}
}
/* A six-row card must still fit at its suggested height. Do not let
   rows grow again when Arrange increases a short viewport. */
@container prices (min-width:449px){
 .price-moves{gap:7px}
 .move-heading{padding-block:2px}
 .move-item{min-height:35px;padding-block:4px}
 .move-track{margin-block:-4px}
 .move-name{min-height:21px}
 .move-detail{line-height:1.4}
 .move-facts{margin-top:1px}
}
@container reading (max-width:448px){
 header:has(.price-bases){margin-bottom:6px;padding-bottom:3px}
}
@container reading (max-width:266px){
 /* The selected quote always shows its full time in the detail line. */
 .price-meta .quote-clocks{display:none}
}
@container prices (max-width:310px){
 .price-base{padding-inline:6px;font-size:12px}
 .price-bases{gap:1px;flex-wrap:wrap}
 .price-bases .hint{padding-right:2px}
 .move-item,.move-item .stock strong{font-size:13px}
 .move-line{column-gap:7px;padding-inline:4px}
 .move-heading .quote-pair{font-size:11px}
 .move-line .quote-pair{word-spacing:-.25em}
 .move-grid{grid-template-columns:minmax(115px,max-content) minmax(54px,1fr) 60px}
 .move-formula{font-size:12px}
}
@container prices (max-width:231px){
 .move-line .quote-pair{font-size:11px}
 .move-line{column-gap:6px;padding-inline:2px}
 .move-step{min-width:21px;padding-inline:2px}
 .move-name{gap:2px 5px}
 .move-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:5px}
 .move-facts>span{display:grid;gap:0}
 .move-formula .equation{font-size:11px;word-spacing:-.08em}
}
@container prices (max-width:248px){
 .move-formula{border-top:1px solid var(--rule);padding-top:4px}
 .move-amount{font-size:12px}
 .move-change{gap:4px}
 .move-change b{font-size:13px;padding-inline-start:4px}
}
/* A side-by-side plot needs enough room for a short move on either
   side of zero. Give it its own measured row when the price pair and
   percentage would consume almost the whole width. */
@container prices (max-width:258px){
 /* The third line is a real part of the row. Under a height cap,
    scroll the list instead of squeezing the bar into the next item. */
 .move-grid{grid-template-columns:minmax(0,1fr) auto;grid-auto-rows:max-content;align-content:start}
 .move-line{column-gap:6px;padding-inline:4px}
 .move-line .move-pct{grid-column:2;grid-row:1}
 .move-heading .quote-pair,.move-item .stock{grid-column:1;grid-row:1}
 .move-item{padding-block:3px 5px}
 .move-item .quote-pair{grid-column:1/-1;grid-row:2;word-spacing:normal}
 .move-heading .move-ruler{grid-column:1/-1;grid-row:2;height:15px;margin-bottom:1px}
 .move-item .move-track{
  grid-column:1/-1;grid-row:3;min-height:6px;margin-block:3px 0;
  background:color-mix(in srgb,var(--muted) 9%,transparent)
 }
 .move-item .move-track::before{top:-2px;height:10px}
 .move-track i:not(.even){top:0;height:6px}
}
@container price-axis (min-width:147px){
 .move-ruler[data-spread] span:not(:nth-child(2)){visibility:visible;font-size:10px}
}
`

// Keep the scale fixed within each pair of references. High and low
// are one-sided distances, unlike changes from the open or prior close.
export function drawPriceMove(slot,ui,view,set){
 const {el,btn,named,person,choose,data}=ui
 const {a,b,items,ranked,other}=view
 const quote=a.record.quote,unit=a.unit
 const host=el(slot,'div','price-moves')
 const toolbar=ui.primaryTools||el(host,'div','price-toolbar')
 toolbar.hidden=false
 const filters=el(toolbar,'div','price-bases')
 filters.setAttribute('role','group')
 filters.setAttribute('aria-label',a.name+'相对哪一个价格')
 el(filters,'span','hint',a.name+'相对')
 const missing=[]
 for(const ref of other){
  const field=btn(filters,'price-base',ref.name,()=>set(ref),'move-base-'+ref.column)
  field.setAttribute('aria-pressed',String(ref===b))
  if(!items.some(r=>r.y>0&&ref.series[r.i].values[0]>0)){
   field.disabled=true
   missing.push(ref.name)
   field.title=ref.name+'暂无可比较的报价'
   named(field,field.title)
  }else named(field,'按'+a.name+'相对'+ref.name+'的变化率'+(view.magnitude?'绝对值':'')+'排序')
 }
 const valid=items.filter(r=>r.value!==null)
 const above=valid.filter(r=>r.value>0).length
 const below=valid.filter(r=>r.value<0).length
 const flat=valid.length-above-below
 let facts=toolbar
 if(ui.primaryTools&&ui.stamp){
  facts=el(ui.stamp.parentElement,'div','price-meta')
  ui.stamp.before(facts)
  facts.append(ui.stamp)
 }
 if(missing.length||valid.length!==items.length)
  el(facts,'span','price-missing hint',missing.length?missing.join('、')+'暂无可比报价':'— 暂无有效报价')
 const summary=el(facts,'div','price-summary')
 const fromHigh=b.name==='最高价'&&!above,fromLow=b.name==='最低价'&&!below
 const extreme=fromHigh||fromLow
 const label=fromHigh?'日高':'日低'
 const counts=extreme?[[above+below,fromHigh?'只低于日高':'只高于日低',fromHigh?'fall':'rise'],[flat,'只在'+label,'']]:
  [[above,'涨','rise'],[flat,'平',''],[below,'跌','fall']]
 for(const [count,description,css] of [...counts,[items.length-valid.length,'不可比','']]){
  if(count)el(summary,'span',css,count+' '+description)
 }
 const bases=other.filter(ref=>extreme===(ref.name==='最高价'||ref.name==='最低价'))
 // A quote outside the reported high/low range must remain visible.
 // In that case retain the full signed scale and all reference values.
 const levels=(bases.includes(b)?bases:other).flatMap(ref=>items.map(({i,y})=>{
  const x=ref.series[i].values[0]
  const v=x>0&&y>0?(y/x-1)*100:0
  return Number.isFinite(v)?v:0
 }))
 // Keep zero and the scale stable across both comparison bases. Reserve
 // space for two end labels only when prices actually straddle zero.
 const high=Math.max(0,...levels),low=-Math.min(0,...levels)
 const max=Math.max(low,high)
 const step=max?10**(Math.floor(Math.log10(max))-1)||max:1
 const units=n=>n?Math.max(Math.ceil(n/step),Math.ceil(max/step/3)):0
 const minus=fromHigh?units(max):fromLow?0:units(low)
 const plus=fromLow?units(max):fromHigh?0:units(high)
 const extent=(minus+plus)*step
 const zero=fromHigh?100:fromLow?0:extent?100*minus/(minus+plus):50
 const digits=n=>Math.min(10,Math.max(2,n?1-Math.floor(Math.log10(Math.abs(n))):2))
 const pct=n=>n===null?'—':(n>0?'+':n<0?'−':'')+Math.abs(n).toFixed(digits(n))+'%'
 const price=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:8}):'—'
 // The change from the selected reference is not the provider's
 // daily change. Keep both differences on the very same quote pair.
 const amount=({x,y})=>{
  const v=y-x,abs=Math.abs(v)
  const value=abs>0&&abs<1e-8?abs.toPrecision(2):price(abs)
  return (v<0?'−':v>0?'+':'')+value+unit
 }
 const grid=el(host,'div','move-grid')
 grid.dataset.fitRows='6'
 const head=el(grid,'div','move-line move-heading')
 grid.style.setProperty('--move-zero',zero+'%')
 if(zero===0||zero===100)grid.classList.add('move-distance')
 if(extent)grid.title=(extreme?'距日高和日低共用幅度刻度':'今开与昨收共用刻度')+' '+pct(-minus*step)+' 至 '+pct(plus*step)
 const company=el(head,'span','stock','名称')
 const waiting=!valid.length
 const oneSide=extent>0&&(!minus||!plus)
 const order=view.ascending?'由低到高':'由高到低'
 if(waiting){
  // A saved view may open before its requested reference exists. Keep
  // it selected. Show reported prices and times instead of an empty plot.
  grid.classList.add('move-waiting')
  grid.removeAttribute('title')
  el(head,'span','',a.name+'（'+unit+'）')
  el(head,'span','','报价时间')
 }else{
  el(head,'span','quote-pair',b.name+' → 现价 ('+unit+')')
  el(head,'span','quote-basis',b.name+'（'+unit+'）')
  el(head,'span','quote-now',a.name+'（'+unit+'）')
  const axis=el(head,'span','move-ruler')
  if(zero>=33&&zero<=67&&pct(-minus*step).length<=7&&pct(plus*step).length<=7)axis.dataset.spread=''
  if(oneSide)axis.dataset.middle=pct((plus-minus)*step/2)
  el(axis,'span','',minus?pct(-minus*step):'')
  el(axis,'span','','0')
  el(axis,'span','',plus?pct(plus*step):'')
  const reverse=view.ascending?'由高到低':'由低到高'
  const sort=btn(head,'move-pct',(view.magnitude?'幅度 ':'变化率 ')+(view.ascending?'↑':'↓'),()=>set(b,!view.ascending),'move-sort')
  named(sort,(view.magnitude?'变化率绝对值':'变化率')+order+'，切换为'+reverse)
  if(view.magnitude)sort.title='按变化率的绝对值排序，正负号保留涨跌方向'
 }
 for(const item of ranked){
  const {name,value,x,y,i}=item
  const side=value>0?'rise':value<0?'fall':''
  const row=btn(grid,'move-line move-item '+side,'',()=>choose(i),'move-'+i)
  row.setAttribute('aria-pressed',String(person===i))
  const stock=el(row,'span','stock')
  el(stock,'strong','',name)
  el(stock,'span','ticker',data.rows[i][quote.code])
  if(waiting){
   el(row,'span','',price(y))
   el(row,'span','hint',data.rows[i][quote.time].slice(-8))
  }else{
   // Keep both full prices visible on the one-line compact quote.
   el(row,'span','quote-pair',(price(x)+' → '+price(y)).replaceAll(',',''))
   el(row,'span','quote-basis',price(x))
   el(row,'span','quote-now',price(y))
   const track=el(row,'span','move-track')
   if(oneSide)el(track,'span','move-tick')
   if(value!==null){
    const mark=el(track,'i',value===0?'even':'')
    const width=extent?100*Math.abs(value)/extent:0
    mark.style.left=(value>=0?zero:Math.max(0,zero-width))+'%'
    mark.style.width=width+'%'
   }
   el(row,'b','move-pct',pct(value))
  }
  const spoken=v=>v>0?price(v)+unit:'暂无有效报价'
  named(row,name+'，'+data.rows[i][quote.time]+'，'+b.name+spoken(x)+'，'+a.name+spoken(y)+
   '，'+(value===null?'不可比，不参与排名':'变动 '+amount(item)+'，相对变化 '+pct(value)))
  row.addEventListener('keydown',event=>{
   const step=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0
   if(!step||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return
   event.preventDefault()
   const all=[...grid.querySelectorAll('.move-item')]
   all[all.indexOf(row)+step]?.focus()
  })
 }
 const s=items[person]??ranked[0]
 const record=data.rows[s.i]
 const detail=el(host,'div','move-detail')
 detail.setAttribute('role','status')
 el(detail,'span','sr',(waiting?'原表顺序':order+'排序')+'，第 '+(ranked.indexOf(s)+1)+' 行')
 const subject=el(detail,'div','move-subject')
 const identity=el(subject,'div','move-name')
 el(identity,'strong','',s.name)
 const stamp=el(identity,'span','hint')
 el(stamp,'span','move-code',record[quote.code]+' · ')
 stamp.append(record[quote.time].slice(-8))
 const cursor=ranked.findIndex(r=>r.i===s.i)
 const nav=el(identity,'div','move-pager')
 nav.setAttribute('role','group')
 nav.setAttribute('aria-label','按当前顺序查看报价')
 const addStep=(delta,key,icon,label)=>{
  const next=ranked[cursor+delta]
  const go=btn(nav,'move-step',icon,()=>{if(next)choose(next.i)},'move-'+key)
  named(go,next?label+'，'+next.name:label)
  go.setAttribute('aria-disabled',String(!next))
 }
 addStep(-1,'prev','↑','上一行')
 const index=el(nav,'span','',cursor+1+' / '+ranked.length)
 index.setAttribute('aria-label','第 '+(cursor+1)+' 行，共 '+ranked.length+' 行')
 addStep(1,'next','↓','下一行')
 nav.hidden=true
 const basis=other.find(ref=>ref.name==='今开')
 const close=other.find(ref=>ref.name==='昨收')
 if(basis&&close){
  const prices=el(subject,'div','move-facts')
  for(const [name,n] of [['今开',basis.series[s.i].values[0]],['现价',s.y],['昨收',close.series[s.i].values[0]]]){
   const fact=el(prices,'span','')
   el(fact,'span','hint',name)
   el(fact,'b','',price(n))
   if(price(n).length>5)fact.dataset.widePrice=''
  }
 }
 // Only same-row, positive and self-consistent observations can
 // support a position on the day's high-low range. No fallback price.
 const dayPrice=field=>other.find(v=>v.name===field)?.series[s.i].values[0]
 const floor=dayPrice('最低价'),ceiling=dayPrice('最高价')
 if([floor,ceiling,s.y].every(v=>Number.isFinite(v)&&v>0)&&floor<=s.y&&s.y<=ceiling&&floor<ceiling){
  const range=el(detail,'div','move-range')
  if(price(ceiling).length>6)range.dataset.widePrice=''
  range.setAttribute('role','img')
  named(range,s.name+' · 日内最低 '+price(floor)+unit+'，现价 '+price(s.y)+unit+'，日内最高 '+price(ceiling)+unit)
  range.title=range.getAttribute('aria-label')
  const text=el(range,'div','day-values')
  const limit=(label,v)=>{
   const group=el(text,'span')
   el(group,'span','hint',label)
   el(group,'b','',price(v))
  }
  limit('低',floor)
  el(text,'span','day-key','现价')
  limit('高',ceiling)
  const track=el(range,'div','day-scale')
  el(track,'i').style.left=100*(s.y-floor)/(ceiling-floor)+'%'
 }
 const formula=el(detail,'div','move-formula'+(s.value>0?' rise':s.value<0?' fall':''))
 formula.dataset.key='move-math'
 if(s.value===null){
  formula.textContent=(s.y>0?b.name:a.name)+'暂无有效报价，未计入排序'
 }else{
  el(formula,'span','hint','较'+b.name)
  const change=el(formula,'span','move-change')
  el(change,'span','move-amount',amount(s))
  el(change,'b','',pct(s.value))
  const [now,base]=[price(s.y),price(s.x)]
  const expression=now.length+base.length>13?'('+now+' ÷ '+base+' − 1) × 100%':'（'+now+' ÷ '+base+' − 1）× 100%'
  el(formula,'span','equation',expression)
 }
 // Hold the selected quote and its arithmetic together when the
 // card is short. Follow the same code after a sort or a resize.
 const selected=grid.querySelector('[aria-pressed=true]')
 const quotes=Array.from(grid.querySelectorAll('.move-item'))
 let pitch=0
 const fit=()=>{
  if(!grid.isConnected||!grid.clientWidth)return
  // Give the pager an existing line. Its appearance must not change
  // how many rows fit, or add a phantom row to the Arrange measurement.
  const target=host.getBoundingClientRect().width>448?company:identity
  if(nav.parentElement!==target)target.append(nav)
  const top=grid.getBoundingClientRect().top+window.scrollY
  const end=host.getBoundingClientRect().bottom-grid.getBoundingClientRect().bottom
  const inset=parseFloat(getComputedStyle(document.body).paddingBottom)||0
  const height=Math.ceil(window.innerHeight-top-end-inset)
  // Show at least the active row. A second one is useful only if it
  // leaves the full price range and calculation in view. The pager
  // always stays in the name line, including when a single row fits.
  let rowsHeight=head.getBoundingClientRect().height
  for(const [index,row] of quotes.entries()){
   const next=rowsHeight+row.getBoundingClientRect().height
   if(index>=1&&next>height+1)break
   rowsHeight=next
  }
  grid.style.maxHeight=rowsHeight+'px'
  grid.style.scrollPaddingTop=head.offsetHeight+'px'
  nav.hidden=grid.scrollHeight<=grid.clientHeight+1
  // Keep the same first row across the compact/wide breakpoint. Ordinary
  // scrolling stays free and the selected row can still take precedence.
  const nextPitch=quotes[0]?.getBoundingClientRect().height
  if(nextPitch&&pitch&&nextPitch!==pitch&&grid.scrollTop)
   grid.scrollTop=Math.round(grid.scrollTop/pitch)*nextPitch
  pitch=nextPitch
  if(selected){
   const y=selected.getBoundingClientRect().top-grid.getBoundingClientRect().top
   if(y<head.offsetHeight)grid.scrollTop+=y-head.offsetHeight
   else if(y+selected.offsetHeight>grid.clientHeight)grid.scrollTop+=y+selected.offsetHeight-grid.clientHeight
  }
 }
 ui.onResize(host,fit)
 requestAnimationFrame(fit)
}
