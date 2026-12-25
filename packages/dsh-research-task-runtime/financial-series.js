// Editable Figma defaults 1917:342876 / 344628 / 344811.
// Source observations are never interpolated or substituted by chart examples.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 2000
const finite = v => typeof v === 'number' && Number.isFinite(v)
const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v
const encode = v => JSON.stringify(v).replace(/</g,'\\u003c')
const metricNames = {'pe':'市盈率','ps':'市销率','pb':'市净率','evSales':'企业价值 / 营收','evEbitda':'企业价值 / EBITDA'}
export const FINANCIAL_SERIES_VARIANTS = Object.freeze(['price-performance','valuation-multiples','price-target'])
export const FINANCIAL_SERIES_FIELDS = Object.freeze({
 'price-performance':'"symbol":"代码","market":"交易市场","timezone":"报价时区","adjustmentBasis":"复权口径","priceUnit":"原币种价格单位","volumeUnit":"成交量单位","period":"日线等周期","candles":[{"date":"YYYY-MM-DD","open":正数,"high":正数,"low":正数,"close":正数,"volume":非负数或null,"missing":"成交量null时必填原因"}]；1–366个严格递增的真实日期，low≤open/close≤high；不插值或虚构OHLC，不把成交量缺失补0，范围只筛选已取得记录',
 'valuation-multiples':'"symbol":"代码","basis":"估值计算和财年口径","unit":"倍","datasets":[{"periodType":"annual或quarterly","periods":["2024"或"2024-Q1"],"series":[{"metric":"pe/ps/pb/evSales/evEbitda","values":[数字或null],"missing":"任一null时原因"}]}]；1–2组不同周期，每组1–160个严格递增期间、1–5条不重复指标、values等长。负市盈率保留并标明负盈利倍数；不同单位另用其他模板，不混进单轴；只切换实际已取得的周期组',
 'price-target':'"symbol":"代码","currency":"CNY等3位币种","evaluationDate":"YYYY-MM-DD（判断过期的查询日期）","currentPrice":正数或null,"currentAsOf":"当前价真实时点","currentMissing":"当前价null时原因","forecasts":[{"institution":"机构","targetPrice":正数或null,"issuedDate":"YYYY-MM-DD","validUntil":"可选有效截止日","missing":"targetPrice为null时原因"}]；1–100条，不重复机构+发布日期，发布不晚于evaluationDate；目标价与当前价必须是同一币种原价，目标价为预测不作成交价。可选history:[{date:"YYYY-MM-DD",value:正数或null,missing:"null原因"}]，2–366条实际收盘记录、递增且不晚于evaluationDate；预测散点、实际历史与当前参考价分别标注'
})
// The parent may submit supplied/simulated records without starting a panel
// model. Give that path the same exact contract as the child and registry;
// otherwise it guesses aliases and repeats a large batch for each rejection.
export const FINANCIAL_SERIES_GUIDANCE = ' 价格表现、估值倍数和分析师目标价已有独立预置模板。这三类自定义模拟工作台首次调用就附完整panel.artifact:{version:1,type:"market",title,variant,asOf,...以下对应字段}，保留用户记录，不填通用行情示例。字段名必须按契约，不猜别名或用嵌套对象代替数字；不确定时先research_component_data action=templates查看契约，再提交工作台。'
 + FINANCIAL_SERIES_VARIANTS.map(variant => `\nmarket.${variant} 的artifact.variant="${variant}"，数据字段：${FINANCIAL_SERIES_FIELDS[variant]}。`).join('')
export function inferFinancialSeriesVariant(value = '') {
 for (const [variant,pattern] of [['price-performance',/价格表现|price[.-]performance/iu],['valuation-multiples',/估值倍数|估值倍率|valuation[.-]multiples/iu],['price-target',/分析师目标价|机构目标价|目标价分布|price[.-]target/iu]]) if (pattern.test(value)) return variant
}
export function financialSeriesDataIssue(s) {
 if (!FINANCIAL_SERIES_VARIANTS.includes(s?.variant)) return null
 if (!text(s.symbol) || s.symbol.length > 80) return 'symbol 必须提供不超过80字的证券代码'
 if (s.variant === 'price-performance') {
  if (!['market','timezone','adjustmentBasis','priceUnit','volumeUnit','period'].every(k => text(s[k]))) return '必须提供市场、时区、复权、价格/成交量单位和周期'
  if (!Array.isArray(s.candles) || !s.candles.length || s.candles.length > 366) return 'candles 必须包含1–366个已取得交易日'
  for (const [i,c] of s.candles.entries()) {
   if (!date(c?.date) || i && c.date <= s.candles[i-1].date) return `candles[${i}].date 必须是真实递增且不重复日期`
   if (!['open','high','low','close'].every(k => finite(c[k]) && c[k] > 0) || c.low > Math.min(c.open,c.close) || c.high < Math.max(c.open,c.close)) return `candles[${i}] 的OHLC必须是同口径正数且满足高低边界`
   if (c.volume !== null && (!finite(c.volume) || c.volume < 0)) return `candles[${i}].volume 必须是非负来源数字或null`
   if (c.volume === null && !text(c.missing)) return `candles[${i}].missing 必须说明未提供的成交量`
  }
 }
 if (s.variant === 'valuation-multiples') {
  if (!text(s.basis) || s.unit !== '倍') return 'basis 必须保留财年/估值口径，unit 只能是倍；其他量纲使用独立模板'
  if (!Array.isArray(s.datasets) || !s.datasets.length || s.datasets.length > 2) return 'datasets 必须包含1–2组已取得的年度或季度记录'
  const types = new Set()
  for (const [i,d] of s.datasets.entries()) {
   if (!['annual','quarterly'].includes(d?.periodType) || types.has(d.periodType)) return 'periodType 必须为不重复的annual/quarterly'
   types.add(d.periodType)
   const pattern = d.periodType === 'annual' ? /^\d{4}$/ : /^\d{4}-Q[1-4]$/
   if (!Array.isArray(d.periods) || !d.periods.length || d.periods.length > 160 || d.periods.some((p,j) => typeof p !== 'string' || !pattern.test(p) || j && p <= d.periods[j-1])) return `datasets[${i}].periods 必须是1–160个严格递增且不重复的同类期间`
   if (!Array.isArray(d.series) || !d.series.length || d.series.length > 5) return `datasets[${i}].series 必须是1–5个倍数指标`
   const metrics = new Set()
   for (const row of d.series) {
    if (!Object.hasOwn(metricNames,row?.metric) || metrics.has(row.metric)) return 'metric 必须为不重复的pe/ps/pb/evSales/evEbitda'
    metrics.add(row.metric)
    if (!Array.isArray(row.values) || row.values.length !== d.periods.length || row.values.some(v => v !== null && !finite(v))) return 'values 必须与periods等长，保留数字或null'
    if (row.values.includes(null) && !text(row.missing)) return 'missing 必须解释空期间，不补0或跨空点连线'
   }
  }
 }
 if (s.variant === 'price-target') {
  if (!/^[A-Z]{3}$/.test(s.currency ?? '') || !date(s.evaluationDate) || !text(s.currentAsOf)) return '必须提供统一3位币种、查询日期及当前价时点'
  if (s.currentPrice !== null && (!finite(s.currentPrice) || s.currentPrice <= 0) || s.currentPrice === null && !text(s.currentMissing)) return 'currentPrice 必须是原币正数或null；null需currentMissing说明'
  if (!Array.isArray(s.forecasts) || !s.forecasts.length || s.forecasts.length > 100) return 'forecasts 必须包含1–100条机构记录'
  const seen = new Set()
  for (const [i,r] of s.forecasts.entries()) {
   if (!text(r?.institution) || r.institution.length > 80 || !date(r.issuedDate) || r.issuedDate > s.evaluationDate) return `forecasts[${i}] 必须保留机构与不晚于查询日期的发布日期`
   const id = r.institution + ':' + r.issuedDate
   if (seen.has(id)) return '不能重复同一机构同一天的目标价记录'
   seen.add(id)
   if (r.targetPrice !== null && (!finite(r.targetPrice) || r.targetPrice <= 0) || r.targetPrice === null && !text(r.missing)) return 'targetPrice 必须是同币种正数或null，null需missing说明'
   if (r.currency !== undefined && r.currency !== s.currency) return '机构目标价不能混入不同币种'
   if (r.validUntil !== undefined && (!date(r.validUntil) || r.validUntil < r.issuedDate)) return 'validUntil 必须是发布日之后的有效截止日期'
  }
  if (s.history !== undefined && (!Array.isArray(s.history) || s.history.length < 2 || s.history.length > 366 || s.history.some((p,i) => !date(p?.date) || p.date > s.evaluationDate || i && p.date <= s.history[i-1].date || p.value !== null && (!finite(p.value) || p.value <= 0) || p.value === null && !text(p.missing)))) return 'history 必须是递增的实际同币种报价，缺失保留null及原因，不能夹入预测目标价'
 }
 return null
}

function performanceRuntime(s) {
 const root = document.querySelector('.financial-series'), canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d'), readout = root.querySelector('[data-series-readout]'), coverage = root.querySelector('[data-series-coverage]'), buttons = [...root.querySelectorAll('[data-performance-range]')]
 if (!ctx) return
 let count = s.candles.length, selected = s.candles.length - 1, locked = null
 const table=root.querySelector('[data-price-table]'),pages=[...root.querySelectorAll('[data-price-page]')]
 const commands=[...root.querySelectorAll('[data-performance-action]')]
 const picker=root.querySelector('[data-price-window]'),pin=root.querySelector('[data-price-pin]')
 const dayRows=[...root.querySelectorAll('[data-price-day]')]
 const headline=readout.querySelector('.price-daily'),facts=readout.querySelector('.price-detail')
 const dailyClose=headline?.querySelector('[data-price-close]'),change=headline?.querySelector('[data-price-change]')
 const date=headline?.querySelector('time')
 const dateIndex=new Map(s.candles.map((v,i)=>[v.date,i]))
 let page='candle',plotWidth=0,lastWindow='',frozen=false
 const range = () => locked ? s.candles.filter(c => c.date >= locked.start && c.date <= locked.end) : s.candles.slice(-count)
 const describe=(c,rows)=>{
  // The previous observation can lie immediately outside the chosen
  // interval. Do not assume it is the preceding calendar day.
  const previous=s.candles[dateIndex.get(c.date)-1]
  const delta=previous?(c.close-previous.close)/previous.close*100:undefined
  const volume=c.volume===null?'未提供':c.volume+(s.volumeUnit.length<=7||!headline?' '+s.volumeUnit:'')
  if(headline){
   if(pin){
    pin.hidden=page==='table'
    pin.textContent=frozen?'解锁':'锁定'
    pin.title=frozen?'恢复跟随指针':'锁定所选日期，也可单击图表'
    pin.setAttribute('aria-pressed',String(frozen))
   }
   dailyClose.textContent=c.close
   date.dateTime=date.textContent=c.date
   change.textContent=Number.isFinite(delta)?(delta>0?'+':'')+delta.toFixed(2)+'%':''
   change.title=previous?'与 '+previous.date+' 收盘值对比':''
   change.setAttribute('aria-label',[change.title,change.textContent].join(' '))
   change.dataset.move=delta>0?'up':delta<0?'down':'same'
   facts.replaceChildren()
   for(const [key,value]of [['开',c.open],['高',c.high],['低',c.low],['成交量',volume]]){
    const item=document.createElement('span'),v=document.createElement('b')
    v.textContent=value
    if(key==='成交量')item.title=s.volumeUnit
    item.append(key+' ',v)
    facts.appendChild(item)
   }
   if(c.missing)facts.append(c.missing)
  }else readout.textContent=`${c.date} · 开 ${c.open} · 高 ${c.high} · 低 ${c.low} · 收 ${c.close} ${s.priceUnit} · 成交量 ${volume}${c.missing?' · '+c.missing:''}`
  const start=rows[0].date,end=rows.at(-1).date
  const key=start+end+page
  if(lastWindow!==key){
   lastWindow=key
   coverage.textContent=''
   const span=document.createElement('span')
   span.textContent=rows.length+' 个已取得交易日'
   coverage.append(start+(end===start?'':' — '+end),span)
   coverage.title=coverage.textContent
   const all=rows.length===s.candles.length
   const preset=all?'all':end===s.candles.at(-1).date?String(rows.length):''
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.performanceRange===preset)))
   if(picker){
    picker.querySelector('[value=""]').textContent='选中 '+rows.length+' 日'
    picker.value=buttons.some(b=>b.dataset.performanceRange===preset)?preset:''
   }
   for(const b of commands){
    const action=b.dataset.performanceAction
    b.disabled=action==='left'?start===s.candles[0].date:action==='right'?end===s.candles.at(-1).date:action==='in'?rows.length<=1:all&&action!=='reset'
   }
   if(page==='table'){
    dayRows.forEach(tr=>{tr.hidden=tr.dataset.priceDay<start||tr.dataset.priceDay>end})
    table.scrollTop=0
   }
  }
  if(table){
   canvas.hidden=page==='table'
   table.hidden=page!=='table'
   pages.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pricePage===page)))
   if(page==='table')for(const tr of dayRows)tr.setAttribute('aria-selected',String(tr.dataset.priceDay===c.date))
  }
  canvas.setAttribute('aria-label',`${page==='line'?'收盘线':'K线'}，${c.date}，收盘 ${c.close} ${s.priceUnit}，开盘 ${c.open}，最高 ${c.high}，最低 ${c.low}，成交量 ${volume}。左右键切换，回车锁定，双击恢复范围`)
 }
 const draw = () => {
  const rows = range(); if (!rows.length) return
  selected = Math.max(0,Math.min(rows.length - 1,selected))
  const w=Math.max(200,canvas.clientWidth),h=Math.max(144,canvas.clientHeight||240),dpr=window.devicePixelRatio||1
  const style=getComputedStyle(document.documentElement),color=key=>style.getPropertyValue('--sherlock-'+key).trim()
  const low=Math.min(...rows.map(c=>c.low)),high=Math.max(...rows.map(c=>c.high)),span=high-low||Math.max(high*.01,0.01)
  // Preserve a saved scale only while it still covers the observed data.
  const lo=locked?.lo<=low?locked.lo:Math.max(0,low-span*.08),hi=locked?.hi>=high?locked.hi:high+span*.08
  const point=rows[selected],start=rows[0].date,end=rows.at(-1).date
  const snapshot={lo,hi,start,end,symbol:s.symbol,...(table?{page,date:point.date,frozen}:{})}
  canvas.dataset.workbenchChartView=JSON.stringify(snapshot)
  describe(point,rows)
  if(page==='table')return
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
  ctx.font='11px sans-serif';ctx.textBaseline='middle';ctx.lineWidth=.6
  const maxDecimals=Math.max(2,Math.min(9,Math.ceil(-Math.log10((hi-lo)/3))+1))
  const ticks=Array.from({length:4},(_,i)=>lo+(hi-lo)*i/3)
  const labels=ticks.map(v=>v.toLocaleString('en-US',{maximumFractionDigits:maxDecimals}))
  const measure=text=>ctx.measureText(text).width
  const gutter=Math.min(w*.42,Math.max(60,Math.ceil(Math.max(...labels.map(measure)))+10))
  const right=plotWidth=w-gutter,x=i=>4+(right-4)*(i+.5)/rows.length
  const band=Math.max(18,Math.round(h*.125)),floor=h-29,base=floor-band-15
  const y=v=>base-(v-lo)/(hi-lo)*(base-13),volumeMax=Math.max(1,...rows.map(c=>c.volume??0))
  ticks.forEach((value,i)=>{
   const yy=y(value),label=measure(labels[i])<=gutter-7?labels[i]:value.toExponential(2)
   ctx.strokeStyle=color('chart-grid');ctx.beginPath();ctx.moveTo(4,yy);ctx.lineTo(right,yy);ctx.stroke()
   ctx.fillStyle=color('chart-label');ctx.fillText(label,right+5,yy)
  })
  const bw=Math.max(1,Math.min(12,(right-4)/rows.length*.65))
  rows.forEach((item,i)=>{
   ctx.strokeStyle=ctx.fillStyle=color(item.close>=item.open?'market-positive':'market-negative')
   if(page==='candle'){
    ctx.lineWidth=1; ctx.beginPath();ctx.moveTo(x(i),y(item.high));ctx.lineTo(x(i),y(item.low));ctx.stroke()
    ctx.fillRect(x(i)-bw/2,Math.min(y(item.open),y(item.close)),bw,Math.max(1,Math.abs(y(item.open)-y(item.close))))
   }
   if(item.volume!==null){
    const vh=item.volume/volumeMax*band
    ctx.fillRect(x(i)-bw/2,floor-vh,bw,vh)
   }
  })
  if(page==='line'){
   ctx.lineWidth=1.6;ctx.strokeStyle=color('chart-1');ctx.beginPath()
   rows.forEach((p,i)=>i?ctx.lineTo(x(i),y(p.close)):ctx.moveTo(x(i),y(p.close)))
   ctx.stroke()
  }
  ctx.fillStyle=color('chart-label');ctx.fillText('成交量',right+5,floor-band/2)
  const marks=[...new Set([0,Math.floor((rows.length-1)/2),rows.length-1])],lastStart=Math.max(4,right-ctx.measureText(rows.at(-1).date).width)
  let previousEnd=-Infinity
  for(const i of marks){const value=rows[i].date,width=ctx.measureText(value).width,start=i===0?4:i===rows.length-1?lastStart:Math.max(4,Math.min(right-width,x(i)-width/2));if(start<previousEnd+6||i!==0&&i!==rows.length-1&&start+width+6>lastStart)continue;ctx.fillText(value,start,h-8);previousEnd=start+width}
  const c=rows[selected];
  ctx.strokeStyle=color('chart-crosshair');ctx.lineWidth=1;ctx.setLineDash([2,3])
  ctx.beginPath();ctx.moveTo(x(selected),12);ctx.lineTo(x(selected),floor);ctx.stroke();ctx.setLineDash([])
  ctx.beginPath();ctx.arc(x(selected),y(c.close),frozen?4:3,0,2*Math.PI)
  ctx.fillStyle=color('chart-1');ctx.fill();ctx.strokeStyle=color('surface');ctx.stroke()
 }
 let dragStart=null,firstSelected=0
 const index=e=>Math.max(0,Math.min(range().length-1,Math.floor((e.clientX-canvas.getBoundingClientRect().left-4)/Math.max(1,plotWidth-4)*range().length)))
 const choose=i=>{if(selected!==i){selected=i;draw()}}
 const freeze=v=>{frozen=v;canvas.classList.toggle('locked',v)}
 canvas.addEventListener('pointermove',e=>{
  if(!frozen&&dragStart===null&&e.pointerType!=='touch')choose(index(e))
 })
 canvas.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   e.preventDefault()
   choose(e.key==='Home'?0:e.key==='End'?range().length-1:selected+(e.key==='ArrowLeft'?-1:1))
  }else if(e.key==='Enter'||e.key===' '||e.key==='Escape'){
   e.preventDefault();freeze(e.key!=='Escape'&&!frozen);draw()
  }
 })
 buttons.forEach(b=>b.addEventListener('click',()=>{
  locked=null
  count=b.dataset.performanceRange==='all'?s.candles.length:Number(b.dataset.performanceRange)
  selected=count-1;freeze(false);draw()
 }))
 picker?.addEventListener('change',()=>buttons.find(b=>b.dataset.performanceRange===picker.value)?.click())
 pin?.addEventListener('click',()=>{freeze(!frozen);draw()})
 const navigate=action=>{
  if(action==='reset'){
   locked=null;count=s.candles.length;selected=count-1;freeze(false);draw();return
  }
  const rows=range(),first=dateIndex.get(rows[0].date),last=dateIndex.get(rows.at(-1).date),length=rows.length
  let start=first,end=last
  if(action==='in'||action==='out'){
   const next=Math.max(1,Math.min(s.candles.length,action==='in'?Math.floor(length*.65):Math.max(length+1,Math.ceil(length/0.65))))
   const center=first+selected
   start=Math.max(0,Math.min(s.candles.length-next,center-Math.floor(next/2)));end=start+next-1
   selected=center-start
  }else{
   const shift=Math.max(1,Math.floor(length/3))*(action==='left'?-1:1)
   start=Math.max(0,Math.min(s.candles.length-length,first+shift));end=start+length-1
   if(frozen)selected=Math.max(0,Math.min(length-1,first+selected-start))
  }
  locked={start:s.candles[start].date,end:s.candles[end].date}
  draw()
 }
 commands.forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.performanceAction)))
 pages.forEach(b=>b.addEventListener('click',()=>{
  page=b.dataset.pricePage
  canvas.hidden=page==='table'
  draw()
  if(page==='table'){
   const active=table.querySelector('[aria-selected=true]')
   if(active)table.scrollTop=Math.max(0,active.offsetTop-table.clientHeight/2)
  }
 }))
 dayRows.forEach(tr=>{
  const select=()=>{if(!tr.hidden)choose(dateIndex.get(tr.dataset.priceDay)-dateIndex.get(range()[0].date))}
  tr.addEventListener('click',select)
  tr.addEventListener('keydown',e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();select();return}
   if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
   e.preventDefault()
   const visible=dayRows.filter(r=>!r.hidden),i=visible.indexOf(tr)
   const j=e.key==='Home'?0:e.key==='End'?visible.length-1:Math.max(0,Math.min(visible.length-1,i+(e.key==='ArrowDown'?1:-1)))
   visible[j]?.focus();visible[j]?.click()
  })
 })
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return
  firstSelected=selected;dragStart=e.clientX
  canvas.setPointerCapture?.(e.pointerId)
 })
 canvas.addEventListener('pointerup',e=>{
  if(dragStart===null)return
  const dx=e.clientX-dragStart;dragStart=null
  if(Math.abs(dx)>8){navigate(dx>0?'left':'right');return}
  selected=index(e);freeze(!frozen||firstSelected!==selected);draw()
 })
 canvas.addEventListener('pointercancel',()=>{dragStart=null})
 canvas.addEventListener('lostpointercapture',()=>{dragStart=null})
 canvas.addEventListener('sherlock-chart-restore',e=>{
  const v=e.detail
  if(!v||![v.lo,v.hi].every(Number.isFinite)||v.hi<=v.lo||v.symbol!==s.symbol)return
  const part=s.candles.filter(c=>c.date>=v.start&&c.date<=v.end)
  if(!part.length)return
  locked=v
  const index=part.findIndex(c=>c.date===v.date)
  selected=index<0?part.length-1:index
  page=table&&pages.some(b=>b.dataset.pricePage===v.page)?v.page:'candle'
  canvas.hidden=page==='table'
  freeze(v.frozen===true&&index>=0);draw()
 })
 canvas.addEventListener('dblclick',()=>navigate('reset'))
 new ResizeObserver(()=>{if(!canvas.hidden)draw()}).observe(canvas)
 window.addEventListener('sherlock-theme-change',draw)
 draw()
}

function multiplesRuntime(s,names) {
 const root=document.querySelector('.financial-series'), svg=root.querySelector('svg'), select=root.querySelector('[data-multiples-period]'), legend=root.querySelector('[data-series-legend]'), readout=root.querySelector('[data-series-readout]'), table=root.querySelector('tbody')
 let current=0,selected=s.datasets[0].periods.length-1,hidden=new Set(),locked=null
 const ns='http://www.w3.org/2000/svg', add=(tag,attrs,label)=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,String(v));if(label!==undefined)el.textContent=label;svg.appendChild(el);return el}
 const draw=()=>{
  const d=s.datasets[current],visible=d.series.filter(r=>!hidden.has(r.metric)),w=Math.max(300,svg.clientWidth),left=44,right=w-10
  let start=locked?d.periods.indexOf(locked.start):0,end=locked?d.periods.indexOf(locked.end):d.periods.length-1
  if(start<0||end<start){locked=null;start=0;end=d.periods.length-1}
  selected=Math.max(start,Math.min(end,selected));const known=visible.flatMap(r=>r.values.slice(start,end+1)).filter(v=>v!==null),low=Math.min(0,...known),high=Math.max(0,...known),span=high-low||1,min=locked?.min??low-span*.1,max=locked?.max??high+span*.1,x=i=>left+(right-left)*(i-start)/Math.max(1,end-start),y=v=>198-(v-min)/(max-min)*184
  svg.setAttribute('viewBox',`0 0 ${w} 230`);svg.replaceChildren();svg.dataset.workbenchChartView=JSON.stringify({min,max,start:d.periods[start],end:d.periods[end]})
  root.dataset.workbenchChartView=JSON.stringify({period:d.periodType,hidden:[...hidden],selected:d.periods[selected]})
  for(const b of legend.children)b.disabled=!hidden.has(b.dataset.seriesMetric)&&visible.length===1
  for(let i=0;i<5;i++){const v=min+(max-min)*i/4,yy=y(v);add('line',{class:'series-grid',x1:left,x2:right,y1:yy,y2:yy});add('text',{x:left-6,y:yy+4,'text-anchor':'end'},v.toLocaleString('en-US',{maximumFractionDigits:1}))}
  d.series.forEach((r,n)=>{if(hidden.has(r.metric))return;let pen=false;const path=r.values.slice(start,end+1).map((v,i)=>{if(v===null){pen=false;return ''}const part=(pen?'L':'M')+x(i+start)+','+y(v);pen=true;return part}).join(' ');add('path',{d:path,class:'series-line',style:`stroke:var(--sherlock-chart-${n+1})`,'data-series-metric':r.metric});r.values.slice(start,end+1).forEach((v,i)=>{if(v!==null)add('circle',{cx:x(i+start),cy:y(v),r:i+start===selected?3:1.6,style:`fill:var(--sherlock-chart-${n+1})`})})
  })
  for(const i of [...new Set([start,start+Math.floor((end-start)/2),end])])add('text',{x:x(i),y:224,'text-anchor':i===start?'start':i===end?'end':'middle'},d.periods[i])
  add('line',{class:'series-crosshair',x1:x(selected),x2:x(selected),y1:10,y2:202})
  const line=r=>`${names[r.metric]} ${r.values[selected]===null?'未提供':r.values[selected]+' 倍'}${r.metric==='pe'&&r.values[selected]<0?'（负盈利倍数）':''}${r.values[selected]===null?'：'+r.missing:''}`
  readout.textContent=d.periods[selected]+' · '+visible.map(line).join(' · ');svg.setAttribute('aria-label',readout.textContent+'；方向键读取期间')
 }
 const rebuild=()=>{
  const d=s.datasets[current];legend.replaceChildren();table.replaceChildren()
  d.series.forEach((r,n)=>{const b=document.createElement('button');b.type='button';b.dataset.seriesMetric=r.metric;b.textContent=names[r.metric];b.style.setProperty('--series-color',`var(--sherlock-chart-${n+1})`);b.setAttribute('aria-pressed',String(!hidden.has(r.metric)));b.addEventListener('click',()=>{if(!hidden.has(r.metric)&&d.series.filter(v=>!hidden.has(v.metric)).length===1)return;hidden.has(r.metric)?hidden.delete(r.metric):hidden.add(r.metric);b.setAttribute('aria-pressed',String(!hidden.has(r.metric)));draw()});legend.appendChild(b)})
  d.periods.forEach((p,i)=>{const row=document.createElement('tr');for(const v of [p,...d.series.map(r=>r.values[i]===null?'未提供 · '+r.missing:r.values[i]+' 倍'+(r.metric==='pe'&&r.values[i]<0?'（负盈利倍数）':''))]){const td=document.createElement('td');td.textContent=v;row.appendChild(td)}table.appendChild(row)})
  root.querySelector('thead tr').replaceChildren();for(const label of ['期间',...d.series.map(r=>names[r.metric]+'（倍）')]){const th=document.createElement('th');th.textContent=label;root.querySelector('thead tr').appendChild(th)}
  draw()
 }
 select.addEventListener('change',()=>{current=Number(select.value);locked=null;selected=s.datasets[current].periods.length-1;rebuild()})
 svg.addEventListener('pointermove',e=>{const r=svg.getBoundingClientRect(),d=s.datasets[current],start=locked?d.periods.indexOf(locked.start):0,end=locked?d.periods.indexOf(locked.end):d.periods.length-1;selected=start+Math.round((e.clientX-r.left-44)/Math.max(1,r.width-54)*(end-start));draw()})
 svg.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();selected=e.key==='Home'?0:e.key==='End'?s.datasets[current].periods.length-1:selected+(e.key==='ArrowLeft'?-1:1);draw()}})
 svg.addEventListener('sherlock-chart-restore',e=>{const v=e.detail,d=s.datasets[current];if(v&&[v.min,v.max].every(Number.isFinite)&&v.max>v.min&&d.periods.includes(v.start)&&d.periods.indexOf(v.end)>=d.periods.indexOf(v.start)){locked=v;draw()}})
 root.addEventListener('sherlock-chart-restore',e=>{if(e.target!==root)return;const v=e.detail,index=s.datasets.findIndex(d=>d.periodType===v?.period);if(index<0||!Array.isArray(v.hidden)||v.hidden.length>5||v.hidden.some(k=>!Object.hasOwn(names,k)))return;current=index;select.value=String(index);hidden=new Set(v.hidden);if(s.datasets[index].series.every(r=>hidden.has(r.metric)))hidden.delete(s.datasets[index].series[0].metric);selected=s.datasets[index].periods.indexOf(v.selected);locked=null;rebuild()})
 // SVG's observed box also changes when its own plot children are redrawn.
 // Observe the HTML container and redraw only when the available width changes.
 let observedWidth=svg.clientWidth
 new ResizeObserver(()=>{const width=svg.clientWidth;if(width===observedWidth)return;observedWidth=width;requestAnimationFrame(draw)}).observe(root)
 svg.addEventListener('dblclick',()=>{locked=null;draw()});rebuild()
}

function targetRuntime(s) {
 const root=document.querySelector('.financial-series'),svg=root.querySelector('svg'),sort=root.querySelector('[data-target-sort]'),expired=root.querySelector('[data-target-expired]'),table=root.querySelector('tbody'),readout=root.querySelector('[data-series-readout]')
 const key=r=>r.institution+':'+r.issuedDate,isExpired=r=>r.validUntil!==undefined&&r.validUntil<s.evaluationDate,ns='http://www.w3.org/2000/svg';let selected=''
 const saveView=()=>{root.dataset.workbenchChartView=JSON.stringify({selected,sort:sort.value,includeExpired:expired.checked})}
 const add=(tag,attrs,label)=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,String(v));if(label!==undefined)el.textContent=label;svg.appendChild(el);return el}
 const records=()=>s.forecasts.filter(r=>expired.checked||!isExpired(r)).sort((a,b)=>sort.value==='price'?(a.targetPrice===null?b.targetPrice===null?0:1:b.targetPrice===null?-1:b.targetPrice-a.targetPrice):b.issuedDate.localeCompare(a.issuedDate))
 const select=r=>{selected=key(r);readout.textContent=`${r.institution} · 预测目标 ${r.targetPrice===null?'未提供':r.targetPrice+' '+s.currency} · 发布 ${r.issuedDate} · ${r.validUntil?'有效至 '+r.validUntil:'未提供有效截止日'}${isExpired(r)?' · 已过期':''}${r.missing?' · '+r.missing:''}`;saveView();root.querySelectorAll('[data-target-key]').forEach(el=>el.setAttribute('aria-selected',String(el.dataset.targetKey===selected)))}
 const draw=()=>{
  const rows=records(),w=Math.max(300,svg.clientWidth),left=44,right=w-12,observations=[...rows.map(r=>r.targetPrice),s.currentPrice,...(s.history??[]).map(r=>r.value)].filter(v=>v!==null),lo=Math.min(...observations),hi=Math.max(...observations),span=hi-lo||Math.max(1,hi*.01),min=Number.isFinite(lo)?Math.max(0,lo-span*.15):0,max=Number.isFinite(hi)?hi+span*.15:1,dates=[s.evaluationDate,...rows.map(r=>r.issuedDate),...(s.history??[]).map(r=>r.date)].map(v=>Date.parse(v)),first=Math.min(...dates),last=Math.max(...dates),x=d=>last===first?(left+right)/2:left+(right-left)*(Date.parse(d)-first)/(last-first),y=v=>190-(v-min)/(max-min)*174
  svg.setAttribute('viewBox',`0 0 ${w} 230`);svg.replaceChildren();table.replaceChildren()
  for(let i=0;i<4;i++){const v=min+(max-min)*i/3,yy=y(v);add('line',{class:'series-grid',x1:left,x2:right,y1:yy,y2:yy});add('text',{x:left-6,y:yy+4,'text-anchor':'end'},v.toLocaleString('en-US',{maximumFractionDigits:2}))}
  for(const t of [...new Set([first,first+(last-first)/2,last])])add('text',{x:last===first?(left+right)/2:left+(right-left)*(t-first)/(last-first),y:224,'text-anchor':last===first?'middle':t===first?'start':t===last?'end':'middle'},new Date(t).toISOString().slice(0,10))
  if(s.currentPrice!==null)add('line',{class:'target-current',x1:left,x2:right,y1:y(s.currentPrice),y2:y(s.currentPrice)})
  if(s.history){let pen=false;const path=s.history.map(p=>{if(p.value===null){pen=false;return ''}const part=(pen?'L':'M')+x(p.date)+','+y(p.value);pen=true;return part}).join(' ');add('path',{class:'target-history',d:path})}
  for(const r of rows){const id=key(r),row=document.createElement('tr');row.tabIndex=0;row.dataset.targetKey=id;row.setAttribute('aria-selected',String(selected===id));for(const [i,label]of [r.institution,r.targetPrice===null?'未提供':r.targetPrice+' '+s.currency,r.issuedDate,r.validUntil??'未提供',isExpired(r)?'已过期':r.validUntil?'有效期内':'未提供有效期',r.missing??''].entries()){const td=document.createElement('td');td.textContent=label;if(i===1){td.dataset.refreshKey='target:'+id;td.dataset.refreshValue=String(r.targetPrice)}row.appendChild(td)}const show=()=>select(r);row.addEventListener('click',show);row.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();show()}});table.appendChild(row)
   if(r.targetPrice!==null){const dot=add('circle',{cx:x(r.issuedDate),cy:y(r.targetPrice),r:4,class:isExpired(r)?'target-dot target-expired':'target-dot',tabindex:0,role:'button','aria-label':`${r.institution}，${r.issuedDate}预测目标价${r.targetPrice} ${s.currency}${isExpired(r)?'，已过期':''}`,'data-target-key':id,'aria-selected':selected===id});const title=document.createElementNS(ns,'title');title.textContent=dot.getAttribute('aria-label');dot.appendChild(title);dot.addEventListener('click',show);dot.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show()}})}
  }
  root.querySelector('[data-target-count]').textContent=rows.length+' / '+s.forecasts.length+' 条机构预测'
  const r=rows.find(r=>key(r)===selected);if(r)select(r);else{selected='';readout.textContent=rows.length?'点选预测散点或机构记录，查看完整日期与状态':'没有当前筛选下的机构记录';saveView()}
 }
 sort.addEventListener('change',draw);expired.addEventListener('change',draw)
 root.addEventListener('sherlock-chart-restore',e=>{if(e.target!==root)return;const v=e.detail;if(typeof v?.selected!=='string'||v.sort!==undefined&&!['date','price'].includes(v.sort)||v.includeExpired!==undefined&&typeof v.includeExpired!=='boolean')return;selected=v.selected;if(v.sort!==undefined)sort.value=v.sort;if(v.includeExpired!==undefined)expired.checked=v.includeExpired;draw()})
 let observedWidth=svg.clientWidth
 new ResizeObserver(()=>{const width=svg.clientWidth;if(width===observedWidth)return;observedWidth=width;requestAnimationFrame(draw)}).observe(root);draw()
}

export const FINANCIAL_SERIES_CSS = `
${FINANCIAL_SERIES_VARIANTS.map(v=>`body[data-sherlock-market="${v}"]`).join(',')}{display:flex;flex-direction:column;height:100vh!important;overflow:hidden!important}
body .financial-series{display:flex;flex-direction:column;gap:4px;overflow:auto}
body .financial-series>*{flex:none;min-width:0}
body .series-controls,body .series-legend{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:var(--sherlock-muted)}
body .series-controls label{display:flex;align-items:center;gap:4px}
body .series-controls :is(button,select),body .series-legend button{--sherlock-control-secondary:var(--sherlock-control-bg);font:11px/16px var(--sherlock-font-sans);padding:3px 7px!important;min-height:25px!important;border:1px solid var(--sherlock-control-border)!important;color:var(--sherlock-control-text)!important;background:var(--sherlock-control-bg)!important}
body .series-controls button[aria-pressed=true]{background:var(--sherlock-control-primary)!important;color:var(--sherlock-control-on-primary)!important}
body .series-legend button::before{content:'';display:inline-block;width:12px;height:2px;background:var(--series-color);margin:0 5px 3px 0}
body .series-legend button[aria-pressed=false]{text-decoration:line-through}
body .financial-series :is(svg,canvas){display:block;width:100%;height:240px;max-width:100%;flex:none}
body .financial-series svg{height:230px}
body .financial-series svg text{fill:var(--sherlock-chart-label);font:11px var(--sherlock-font-sans)}
body .financial-series :is(svg,canvas):focus-visible{outline:2px solid var(--sherlock-control-primary);outline-offset:-2px}
body .series-grid{stroke:var(--sherlock-chart-grid);stroke-width:.6}
body .series-line{fill:none;stroke-width:1.6;vector-effect:non-scaling-stroke}
body .series-crosshair{stroke:var(--sherlock-chart-crosshair);stroke-width:.7;stroke-dasharray:2 3}
body .series-table-wrap{max-height:240px;overflow:auto;scrollbar-width:thin}
body .series-table-wrap table{min-width:520px}
body .series-table-wrap th{position:sticky;top:0;z-index:1;background:var(--sherlock-control-bg)}
body .financial-series p,body [data-series-readout]{font-size:11px;line-height:16px;margin:0;color:var(--sherlock-muted);overflow-wrap:anywhere}
body [data-series-readout]{min-height:18px;max-height:64px;overflow:auto}
body .target-current{stroke:var(--sherlock-chart-1);stroke-width:1.4;stroke-dasharray:4 3}
body .target-history{fill:none;stroke:var(--sherlock-market-positive);stroke-width:1.5}
body .series-legend [class^="target-legend-"]{display:inline-flex;align-items:center;gap:4px}
body .target-legend-current::before{content:'';width:12px;border-top:1.4px dashed var(--sherlock-chart-1)}
body .target-legend-forecast::before,body .target-legend-expired::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--sherlock-chart-2)}
body .target-legend-expired::before{background:var(--sherlock-muted)}
body .target-legend-history::before{content:'';width:12px;height:1.5px;background:var(--sherlock-market-positive)}
body .target-dot{fill:var(--sherlock-chart-2);stroke:var(--sherlock-surface);stroke-width:1;cursor:pointer}
body .target-dot[aria-selected=true]{stroke:var(--sherlock-text);stroke-width:2}
body .target-expired{fill:var(--sherlock-muted);stroke-dasharray:2 2}
body .financial-series [aria-selected=true] :is(td,small){color:var(--sherlock-text)!important}
body .series-controls input[type=checkbox]{width:14px;height:14px!important;min-height:14px!important}
@layer ework-workbench {
body [data-price-layout]{container:price / inline-size;font-variant-numeric:tabular-nums}
body [data-price-layout] [hidden]{display:none!important}
body [data-price-layout] [data-price-bar]{display:flex;justify-content:space-between;align-items:center;gap:5px 12px;border-bottom:1px solid var(--sherlock-border);padding-bottom:6px}
body [data-price-bar] [role=group],body [data-price-pan]{display:flex;gap:3px;align-items:center;max-width:100%}
body [data-price-views]{justify-content:flex-start}
body [data-price-dates]{margin-inline-start:auto;justify-content:flex-end}
body [data-price-layout] [data-price-bar] button{padding:2px 7px!important;min-height:28px!important;background:transparent!important;color:var(--sherlock-muted)!important;border:0!important;font-size:12px!important;white-space:nowrap}
body [data-price-layout] [data-price-bar] button:hover{background:var(--sherlock-control-bg)!important;color:var(--sherlock-text)!important}
body [data-price-layout] [data-price-views] button[aria-pressed=true]{box-shadow:inset 0 -2px var(--sherlock-control-primary)!important;border-radius:0!important;font-weight:650!important;color:var(--sherlock-text)!important}
body [data-price-layout] [data-price-dates] button[aria-pressed=true]{background:var(--sherlock-row-selected)!important;color:var(--sherlock-control-text)!important;font-weight:650!important}
body [data-price-layout] .price-domain{display:flex;align-items:center;justify-content:space-between;gap:4px 12px;min-width:0}
body [data-price-layout] .price-domain p{font-size:11px!important;line-height:16px!important;text-wrap:balance}
body [data-price-pan]{margin-inline-start:auto;gap:3px;flex:none}
body [data-price-pan] button{display:flex;align-items:center;justify-content:center;width:28px!important;height:27px!important;border:0!important;padding:1px!important;background:transparent!important;color:var(--sherlock-text)!important}
body [data-price-pan] button:hover:not(:disabled){background:var(--sherlock-control-bg)!important}
body [data-price-pan] button:disabled{opacity:.42!important}
body .financial-series [data-price-pan] svg{width:17px!important;height:17px!important;margin:0!important;flex:none}
body [data-price-layout] [data-series-readout]{display:grid;gap:3px;min-height:0!important;max-height:none!important;overflow:visible!important}
body .price-daily,body .price-detail{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 13px}
body .price-daily{font-size:12px!important;line-height:21px!important}
body .price-daily time,body .price-detail b{font-weight:500;color:var(--sherlock-text)}
body .price-daily strong{font-size:18px;font-weight:650;color:var(--sherlock-text)}
body [data-price-change]{font-size:13px;font-weight:600}
body [data-price-change][data-move=up]{color:var(--sherlock-market-positive)}
body [data-price-change][data-move=down]{color:var(--sherlock-market-negative)}
body [data-price-layout] canvas{cursor:crosshair;touch-action:pan-y;height:clamp(150px,100vh - 180px,320px)!important}
@container price (max-width:390px){
 body [data-price-layout] canvas{height:clamp(148px,100vh - 212px,286px)!important}
}
@media (max-height:320px){
 body [data-price-layout] .price-domain{gap:1px}
 body [data-price-layout] .price-domain p{font-size:10.5px!important}
 body [data-price-layout] .price-source{padding-top:4px}
}
body [data-price-layout] canvas.locked{cursor:pointer;outline:1px dashed var(--sherlock-border);outline-offset:-1px}
body .price-detail span{max-width:100%;font-size:12px!important;line-height:17px!important}
body [data-price-layout] .price-source{margin:2px 0 0!important;padding-top:6px;border-top:1px solid var(--sherlock-border);line-height:16px!important}
body [data-price-layout] [data-price-table]{min-height:80px;max-height:unset;flex:1 0 190px;position:relative;overflow:auto}
body [data-price-table] table{min-width:640px;table-layout:auto!important}
body [data-price-table] table :is(th,td){vertical-align:middle;font-variant-numeric:tabular-nums;white-space:nowrap!important}
body [data-price-table] table :is(th,td):first-child{min-width:93px;position:sticky;left:0;z-index:1;background:var(--sherlock-surface)!important}
body [data-price-table] table th{z-index:2;top:0;background:var(--sherlock-surface-muted)!important}
body [data-price-table] table th:first-child{z-index:3;background:var(--sherlock-surface-muted)!important}
body [data-price-table] table tr[aria-selected=true] td{background:var(--sherlock-row-selected)!important}
body [data-price-table] table :is(th,td):last-child{white-space:normal!important;overflow-wrap:anywhere;min-width:111px}
body [data-price-table] [data-price-day]{cursor:pointer;scroll-margin-top:33px}
@container price (max-width:460px){
 body [data-price-layout] [data-price-bar] button{padding-inline:6px!important}
 body .price-daily,body .price-detail{gap:3px 9px}
 body .price-daily strong{font-size:16px}
}
body [data-price-window]{display:none!important}
body [data-price-layout] .price-domain p span::before{content:' · '}
body [data-price-change][data-move=up]{color:color-mix(in srgb,var(--sherlock-market-positive) 62%,var(--sherlock-text))}
body [data-price-change][data-move=down]{color:color-mix(in srgb,var(--sherlock-market-negative) 68%,var(--sherlock-text))}
body [data-price-layout] [data-series-readout]{position:relative}
body [data-price-layout] [data-price-pan] [data-price-pin]{font-size:11px!important;padding:0 6px!important;width:40px!important;min-width:40px!important;background:var(--sherlock-control-bg)!important;white-space:nowrap!important}
body [data-price-layout] [data-price-pan] [data-price-pin][aria-pressed=true]{background:var(--sherlock-row-selected)!important}
body[data-sherlock-market] [data-price-layout] [data-price-views] button[aria-pressed=true]{border-bottom:2px solid var(--sherlock-control-primary)!important;padding-bottom:0!important;box-shadow:none!important}
@container price (max-width:518px){
 body [data-price-layout] .price-domain p span{display:block}
 body [data-price-layout] .price-domain p span::before{content:''}
}
@container price (max-width:360px){
 body [data-price-dates] button{display:none!important}
 body [data-price-bar] [data-price-window]{display:block!important;width:auto!important;max-width:104px!important;min-width:84px!important;font-size:11px!important;min-height:28px!important}
 body [data-price-layout] [data-price-views] button{padding-inline:4px!important}
 body [data-price-layout] .price-domain p span{white-space:nowrap}
}
@container price (max-width:390px){
 body [data-price-layout] .price-domain{flex-wrap:wrap}
 body [data-price-layout] .price-domain p span{display:none}
 body [data-price-pan]{gap:4px;justify-content:flex-end;width:100%}
 body [data-price-pan] [data-price-pin]{margin-right:auto}
 body .price-detail{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
 body .price-detail span:last-of-type{grid-column:1/-1}
 body [data-price-layout] [data-price-bar]{gap:4px}
 body [data-price-layout] [data-price-bar] [role=group]{gap:2px}
 body [data-price-layout] .price-domain p{white-space:nowrap}
 body [data-price-layout] .price-domain{gap:2px 6px}
 body [data-price-pan]{gap:3px}
 body [data-price-layout] .price-domain p{text-wrap:pretty}
}
}
`
export const FINANCIAL_PERFORMANCE_RUNTIME=performanceRuntime.toString()

export function renderFinancialSeries(s) {
 if (financialSeriesDataIssue(s)) return null
 if (s.variant === 'price-performance') {
  const periods=[[5,'5 日'],[20,'20 日'],[60,'60 日'],['all','全部']].filter(([n])=>n==='all'||n<s.candles.length)
  const choices=periods.map(([n,label])=>`<button type="button" data-performance-range="${n}" aria-label="${n==='all'?'全部交易日':'近'+n+'个交易日'}" aria-pressed="${n==='all'}">${label}</button>`).join('')
  const pages=[['candle','K 线'],['line','收盘线'],['table','明细']].map(([key,label])=>`<button type="button" data-price-page="${key}" aria-pressed="${key==='candle'}">${label}</button>`).join('')
  const menu=periods.map(([n])=>`<option value="${n}">${n==='all'?'全部交易日':'近 '+n+' 日'}</option>`).join('')
  const options=`<div class="series-controls" data-price-bar>
   <div role="group" aria-label="价格视图" data-price-views>${pages}</div>
   <div role="group" aria-label="已取得交易日范围" data-price-dates>${choices}<select data-price-window aria-label="交易日范围">${menu}<option value="" disabled hidden>当前范围</option></select></div>
  </div>`
  const actions=[
   ['left','前移','M11 4 6 9l5 5'],['right','后移','m7 4 5 5-5 5'],
   ['in','放大选中时段','M4 9h10M9 4v10'],['out','缩小至更长时段','M4 9h10'],
   ['reset','恢复全部范围','M3 3v5h5M3 8a6 6 0 1 1 1 5']
  ].map(([key,label,d])=>`<button type="button" data-performance-action="${key}" aria-label="${label}" title="${label}"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join('')
  const rows=s.candles.map(c=>`<tr data-price-day="${c.date}" aria-selected="false" tabindex="0">${['date','close','open','high','low','volume'].map(k=>`<td title="${esc(c.missing??'')}" data-refresh-key="performance:${c.date}:${k}" data-refresh-value="${esc(c[k])}">${c[k]===null?'未提供':esc(c[k])}</td>`).join('')}<td>${esc(c.missing??'—')}</td></tr>`)
  const cols=['日期','收盘','开盘','最高','最低'].concat('成交量','成交量缺失说明')
  const table=`<div class="series-table-wrap" data-price-table hidden>
   <table aria-label="所选范围内的价格与成交量"><thead><tr>${cols.map(v=>`<th>${v}</th>`).join('')}</tr></thead><tbody>${rows.reverse().join('')}</tbody></table>
  </div>`
  const readout=`<div data-series-readout role="status" aria-live="off">
    <div class="price-daily"><time></time><span>收 <strong data-price-close></strong> ${esc(s.priceUnit)}</span><span data-price-change></span></div>
    <div class="price-detail"></div>
  </div>`
  const identity=[s.symbol,s.market,s.period,s.adjustmentBasis].map(esc).join(' · ')
  return {body:`<section class="financial-profile financial-series" data-series-date-labels="v2" data-price-layout="v3">
   ${options}
   <div class="price-domain"><p data-series-coverage></p><div role="group" aria-label="调整区间" data-price-pan><button type="button" data-price-pin title="锁定十字线，也可单击图表">锁定</button>${actions}</div></div>
   ${readout}
   <canvas tabindex="0" role="img" data-workbench-chart-view="{}" data-workbench-view-key="performance" aria-label="价格与成交量共享时间轴"></canvas>
   ${table}
   <p class="price-source">${identity} · ${esc(s.timezone)}<br>价格单位 ${esc(s.priceUnit)} · 成交量单位 ${esc(s.volumeUnit)}</p>
   </section>`,script:`(${performanceRuntime.toString()})(${encode(s)});`}
 }
 if (s.variant === 'valuation-multiples') return {body:`<section class="financial-profile financial-series" data-workbench-chart-view="{}" data-workbench-view-key="multiples-controls"><p class="financial-symbol">${esc(s.symbol)} · ${esc(s.basis)} · 单位：倍</p><div class="series-controls"><label>期间<select data-multiples-period aria-label="估值期间">${s.datasets.map((d,i)=>`<option value="${i}">${d.periodType==='annual'?'财年':'季度'}</option>`).join('')}</select></label><span>只显示已取得期间</span></div><div class="series-legend" data-series-legend role="group" aria-label="估值系列"></div><div data-series-readout role="status"></div><svg tabindex="0" role="img" data-workbench-chart-view="{}" data-workbench-view-key="multiples-plot" aria-label="估值倍数走势"></svg><p>负市盈率保留为负盈利倍数；未提供期间断线，不补零。</p><details><summary>完整估值数据</summary><div class="series-table-wrap"><table><thead><tr></tr></thead><tbody></tbody></table></div></details></section>`,script:`(${multiplesRuntime.toString()})(${encode(s)},${encode(metricNames)});`}
 if (s.variant === 'price-target') return {body:`<section class="financial-profile financial-series" data-workbench-chart-view="{}" data-workbench-view-key="target-controls"><p class="financial-symbol">${esc(s.symbol)} · ${s.currency} · 查询日期 ${s.evaluationDate}</p><div class="series-controls"><label>机构记录<select data-target-sort aria-label="目标价排序"><option value="date">发布日期从新到旧</option><option value="price">目标价从高到低</option></select></label><label><input type="checkbox" data-target-expired checked>包含过期目标价</label><span data-target-count role="status"></span></div><p>当前价 ${s.currentPrice===null?'未提供':esc(s.currentPrice)+' '+s.currency} · ${esc(s.currentAsOf)}${s.currentMissing?' · '+esc(s.currentMissing):''}</p><div class="series-legend"><span class="target-legend-current">当前价</span><span class="target-legend-forecast">机构预测</span><span class="target-legend-expired">已过期</span>${s.history?'<span class="target-legend-history">实际历史价格</span>':''}</div><svg role="img" aria-label="按机构发布日期绘制的预测目标价分布"></svg><div data-series-readout role="status"></div><p>目标价是预测，不能作为成交价。横轴为发布日期；没有有效截止日的记录明确标为未提供有效期。</p><details><summary>全部机构目标价记录</summary><div class="series-table-wrap"><table aria-label="机构目标价"><thead><tr>${['机构','预测目标价','发布日期','有效至','有效状态','缺失说明'].map(v=>`<th>${v}</th>`).join('')}</tr></thead><tbody></tbody></table></div></details>${s.history?`<details><summary>完整实际历史报价</summary><div class="series-table-wrap"><table aria-label="实际历史报价"><thead><tr><th>日期</th><th>实际收盘价（${s.currency}）</th><th>缺失说明</th></tr></thead><tbody>${s.history.map(p=>`<tr><td>${p.date}</td><td data-refresh-key="target-history:${p.date}" data-refresh-value="${esc(p.value)}">${p.value===null?'未提供':esc(p.value)}</td><td>${esc(p.missing??'—')}</td></tr>`).join('')}</tbody></table></div></details>`:''}</section>`,script:`(${targetRuntime.toString()})(${encode(s)});`}
 return null
}
