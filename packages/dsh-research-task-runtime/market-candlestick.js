export const CANDLE_CONTROLS_CSS=`
body[data-sherlock-market="candlestick"] .market-candle{
 --sherlock-ma-short:#2377b7;--sherlock-ma-mid:#ae670d;--sherlock-ma-long:#8b59b9;
 container-type:inline-size;font-variant-numeric:tabular-nums
}
:root:is([data-sherlock-theme="dark"],[data-workbench-style="dark"]) body[data-sherlock-market="candlestick"] .market-candle{
 --sherlock-ma-short:#6bc4f8;--sherlock-ma-mid:#ffbd69;--sherlock-ma-long:#bd9deb
}
body[data-sherlock-market="candlestick"] .market-candle-controls{
 display:flex;align-items:center;justify-content:space-between;gap:6px 12px!important;flex-wrap:wrap;
 padding:0 0 7px;margin-bottom:8px;border-bottom:1px solid var(--sherlock-border)
}
body[data-sherlock-market="candlestick"] :is(.market-candle-symbol,[data-candle-range]){
 font:12px var(--sherlock-font-sans);color:var(--sherlock-control-text);background:var(--sherlock-control-bg);
 border:1px solid var(--sherlock-control-border);border-radius:5px;padding:3px 6px;cursor:pointer
}
body[data-sherlock-market="candlestick"] .market-candle-ranges{
 display:flex;margin-inline-start:auto;justify-content:flex-end;align-items:center;gap:3px;flex-wrap:wrap;min-width:0;max-width:100%
}
body[data-sherlock-market="candlestick"] .market-candle-controls button[data-candle-range]{
 flex:none;white-space:nowrap;min-width:max-content;line-height:18px;box-sizing:border-box;min-height:27px!important
}
body[data-sherlock-market="candlestick"] .market-candle-symbol{max-width:100%;min-width:0}
body[data-sherlock-market="candlestick"] .market-candle-controls button[data-candle-range][aria-pressed="true"]{background:var(--sherlock-control-primary);color:var(--sherlock-control-on-primary)}
body[data-sherlock-market="candlestick"] .market-ohlc{
 display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 13px;white-space:normal!important;
 overflow:visible;line-height:19px!important;font-size:12px;color:var(--sherlock-muted)
}
.market-ohlc span,.market-ohlc time,.market-ma span{white-space:nowrap}
.market-ohlc b,.market-ohlc time{font-weight:550;color:var(--sherlock-text)}
.market-ohlc [data-close=rise] b{color:var(--sherlock-market-positive)}
.market-ohlc [data-close=fall] b{color:var(--sherlock-market-negative)}
.market-footer .market-ma{display:flex;gap:3px 12px;flex-wrap:wrap;align-items:center}
.market-ma i{display:inline-block;vertical-align:middle;width:11px;height:2px;margin:0 3px 2px 0}
.market-candle canvas{height:clamp(176px,46vh,272px);margin:3px 0 4px}
.market-candle-coverage{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.market-candle-controls .market-candle-coverage{max-width:100%}
.market-candle-coverage:empty{display:none}
@container (max-width:330px){
 body[data-sherlock-market="candlestick"] .market-candle-controls button[data-candle-range]{padding:2px 5px!important;font-size:11px!important}
 body[data-sherlock-market="candlestick"] .market-ohlc{gap:1px 8px}
}`

export function candleRuntime(groups) {
 const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d'),label=document.querySelector('.market-ohlc');if(!ctx)return
 const symbol=document.querySelector('.market-candle-symbol'),ranges=[...document.querySelectorAll('[data-candle-range]')]
 let symbolIndex=0,rangeCount=groups[0].candles.length>20?20:Infinity,selected=0,locked=null
 const coverage=document.querySelector('.market-candle-coverage')
 // Moving averages include the preceding sessions even when the
 // current window is shorter than the lookback. Compute once per symbol.
 const periods=[[5,'ma-short'],[20,'ma-mid'],[60,'ma-long']]
 const lines=groups.map(group=>periods.map(([n,token])=>({
  n,token,values:group.candles.map((_,i)=>i+1<n?null:
   group.candles.slice(i+1-n,i+1).reduce((sum,d)=>sum+d.close,0)/n)
 })))
 const legend=document.querySelector('.market-candle .market-footer span')
 if(legend)legend.classList.add('market-ma')
 // Keep the existing sibling route to the canvas for saved panels.
 if(!symbol&&coverage){
  const anchor=document.createElement('span')
  anchor.hidden=true
  coverage.before(anchor)
  document.querySelector('.market-candle-controls')?.prepend(coverage)
 }
 const cell=(el,tag,value)=>{
  const part=document.createElement(tag)
  part.textContent=value
  el.append(part)
  return part
 }
 const valueAt=(d,averages,at,color,hasVolume)=>{
  label.replaceChildren()
  cell(label,'time',d.date)
  for(const [name,key] of [['开','open'],['高','high'],['低','low'],['收','close'],['成交量','volume']]){
   const box=cell(label,'span',name+' ')
   cell(box,'b',d[key]??'—')
   if(key==='close'&&d.close!==d.open)box.dataset.close=d.close>d.open?'rise':'fall'
  }
  canvas.setAttribute('aria-label',[...label.children].map(c=>c.textContent).join('，')+'。方向键切换交易日')
  if(!legend)return
  legend.replaceChildren()
  for(const {n,token,values}of averages){
   if(!values.some(Number.isFinite))continue
   const part=cell(legend,'span','')
   cell(part,'i','').style.background=color(token)
   part.append('MA'+n+' '+(Number.isFinite(values[at])?Number(values[at].toFixed(3)):'—'))
   part.title=n+' 个交易日收盘价均值'+(Number.isFinite(values[at])?'':' · 该日之前记录不足')
  }
  cell(legend,'span',hasVolume?'下栏成交量':'成交量暂不可用')
 }
 const syncRanges=()=>{const length=groups[symbolIndex].candles.length;if(rangeCount>=length)rangeCount=Infinity;ranges.forEach(button=>{const count=button.dataset.candleRange==='all'?Infinity:Number(button.dataset.candleRange);button.hidden=count===Infinity?!length:count>=length;button.disabled=false;button.setAttribute('aria-pressed',String(count===rangeCount))})}
 const visible=()=>{const all=groups[symbolIndex].candles;return locked?all.filter(d=>d.date>=locked.start&&d.date<=locked.end):all.slice(-rangeCount)}
 const draw=()=>{
  const all=groups[symbolIndex].candles,data=visible();selected=Math.min(selected,data.length-1)
  if(coverage)coverage.textContent=data.length?data[0].date+' — '+data.at(-1).date+' · '+data.length+' 个交易日':'来源未提供可用交易日'
  const w=canvas.clientWidth,h=Math.max(146,canvas.clientHeight),dpr=window.devicePixelRatio||1;canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0)
  if(!data.length){
   label.textContent=groups[symbolIndex].missing||'暂无可核验数据'
   legend?.replaceChildren()
   canvas.removeAttribute('data-workbench-chart-view')
   canvas.setAttribute('aria-label',label.textContent)
   return
  }
  const styles=getComputedStyle(canvas),color=n=>styles.getPropertyValue('--sherlock-'+n).trim()
  const left=3,right=Math.max(20,w-48),top=12,bottom=h-58,volumeBottom=h-26
  const start=all.indexOf(data[0])
  const averages=lines[symbolIndex].map(a=>({...a,values:a.values.slice(start,start+data.length)}))
  // A long average can lie well outside the visible candles. Include
  // those plotted values in the price domain, never in the volume range.
  const prices=averages.flatMap(a=>a.values.filter(Number.isFinite))
  const min=Math.min(...prices,...data.map(d=>d.low)),max=Math.max(...prices,...data.map(d=>d.high))
  const range=max-min||Math.max(Math.abs(max)*.01,1)
  const lo=locked&&locked.lo<=min?locked.lo:min-range*.08,hi=locked&&locked.hi>=max?locked.hi:max+range*.08
  const state={lo,hi,start:data[0].date,end:data.at(-1).date,symbol:groups[symbolIndex].symbol}
  canvas.setAttribute('data-workbench-chart-view',JSON.stringify(state))
  const y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top),step=(right-left)/data.length,x=i=>left+step*(i+.5),vol=Math.max(1,...data.map(d=>d.volume??0))
  ctx.font='11px "EWork DIN Pro", "Noto Sans SC",sans-serif';ctx.textBaseline='middle'
  for(let i=0;i<4;i++){const value=lo+(hi-lo)*i/3,yy=y(value);ctx.strokeStyle=color('chart-grid');ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillStyle=color('chart-label');ctx.fillText(value.toFixed(hi-lo<5?2:0),right+5,yy)}
  for(const [i,d]of data.entries()){ctx.strokeStyle=ctx.fillStyle=color(d.close===d.open?'muted':d.close>d.open?'market-positive':'market-negative');ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(i),y(d.high));ctx.lineTo(x(i),y(d.low));ctx.stroke();const bw=Math.max(1,Math.min(8,step*.65));ctx.fillRect(x(i)-bw/2,Math.min(y(d.open),y(d.close)),bw,Math.max(1,Math.abs(y(d.open)-y(d.close))));if(d.volume!==null)ctx.fillRect(x(i)-bw/2,volumeBottom-d.volume/vol*17,bw,d.volume/vol*17)}
  ctx.save()
  ctx.beginPath()
  ctx.rect(left,top,right-left,bottom-top)
  ctx.clip()
  for(const {values,token} of averages){
   ctx.strokeStyle=color(token)
   ctx.lineWidth=1.2
   ctx.beginPath()
   let point
   for(const [i,value] of values.entries()){
    if(!Number.isFinite(value))continue
    if(!point)ctx.moveTo(x(i),y(value))
    else ctx.lineTo(x(i),y(value))
    point=i+1
   }
   if(point)ctx.stroke()
   if(point&&values.filter(Number.isFinite).length===1){
    ctx.fillStyle=color(token)
    ctx.fillRect(x(point-1)-1.5,y(values[point-1])-1.5,3,3)
   }
  }
  ctx.restore()
  const marks=[...new Set([0,Math.floor((data.length-1)/2),data.length-1])];ctx.fillStyle=color('chart-label');ctx.textBaseline='top';let previousEnd=-Infinity;const lastWidth=ctx.measureText(data.at(-1).date).width,lastStart=Math.max(left,right-lastWidth);for(const i of marks){const text=data[i].date,width=ctx.measureText(text).width,start=i===0?left:i===data.length-1?lastStart:Math.max(left,Math.min(right-width,x(i)-width/2));if(start<previousEnd+6||i!==data.length-1&&i!==0&&start+width+6>lastStart)continue;ctx.fillText(text,start,h-14);previousEnd=start+width}
  valueAt(data[selected],averages,selected,color,data.some(d=>Number.isFinite(d.volume)))
  if(selected!==data.length-1){ctx.strokeStyle=color('chart-crosshair');ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x(selected),top);ctx.lineTo(x(selected),volumeBottom);ctx.stroke();ctx.setLineDash([])}
 }
 canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect(),data=visible();selected=Math.max(0,Math.min(data.length-1,Math.floor((e.clientX-r.left-3)/(Math.max(20,r.width-48)-3)*data.length)));draw()})
 canvas.addEventListener('pointerleave',()=>{selected=visible().length-1;draw()})
 canvas.addEventListener('keydown',e=>{
  const last=visible().length-1
  const move={Home:0,End:last,ArrowLeft:selected-1,ArrowRight:selected+1}
  if(!Object.hasOwn(move,e.key)||e.metaKey||e.ctrlKey||e.altKey||last<0)return
  e.preventDefault()
  selected=Math.max(0,Math.min(last,move[e.key]))
  draw()
 })
 symbol?.addEventListener('change',()=>{locked=null;symbolIndex=Number(symbol.value)||0;selected=visible().length-1;syncRanges();document.querySelectorAll('[data-candle-table]').forEach((table,index)=>{table.hidden=index!==symbolIndex});draw()})
 ranges.forEach(button=>button.addEventListener('click',()=>{locked=null;rangeCount=button.dataset.candleRange==='all'?Infinity:Number(button.dataset.candleRange);selected=visible().length-1;syncRanges();draw()}))
 canvas.addEventListener('sherlock-chart-restore',event=>{
  const v=event.detail,group=groups[symbolIndex]
  if(!v||v.symbol!==group.symbol||![v.lo,v.hi].every(Number.isFinite)||v.hi<=v.lo||
    typeof v.start!=='string'||typeof v.end!=='string'||v.start.length>100||v.end.length>100||
    !group.candles.some(d=>d.date>=v.start&&d.date<=v.end))return
  locked=v
  const slice=visible()
  for(const b of ranges){
   const n=b.dataset.candleRange==='all'?group.candles.length:Number(b.dataset.candleRange)
   b.setAttribute('aria-pressed',String(!b.hidden&&slice.length===n&&slice.at(-1)===group.candles.at(-1)))
  }
  selected=slice.length-1
  draw()
 })
 syncRanges();selected=visible().length-1
 new ResizeObserver(draw).observe(canvas);window.addEventListener('sherlock-theme-change',draw);draw()
}

export function candleControls(groups) {
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const length=groups[0].candles.length,initial=length>20?20:'all';
 return `<div class="market-candle-controls" data-candle-controls-v2>${groups.length>1?`<select class="market-candle-symbol" aria-label="选择标的">${groups.map((g,i)=>`<option value="${i}">${escape(g.name)} · ${escape(g.symbol)}</option>`).join('')}</select>`:''}<div class="market-candle-ranges" role="group" aria-label="时间区间">${[[5,'近5日'],[10,'近10日'],[20,'近20日'],[60,'近3月'],[120,'近6月'],[240,'近1年'],['all','全部']].map(([count,label])=>`<button type="button" data-candle-range="${count}" aria-pressed="${count===initial}"${count==='all'?!length?' hidden':'':count>=length?' hidden':''}>${label}</button>`).join('')}</div></div><div class="market-candle-coverage" role="status" style="font-size:11px;line-height:18px;color:var(--sherlock-muted)"></div>`;
}

// Upgrade only the trusted host's serialized candle runtime. Never execute it
// or discard saved source observations while refreshing presentation.
export function refineCandlestickHtml(html) {
 if(!html.includes('data-sherlock-market="candlestick"')||!html.includes('data-sherlock-design='))return html;
 const pattern=/<script>\(function candleRuntime\(groups\)[\s\S]*?\}\)\((\[[\s\S]*?\])\);<\/script>/;
 const match=html.match(pattern);if(!match)return html;
 let groups;try{groups=JSON.parse(match[1])}catch{return html}
 if(!Array.isArray(groups)||!groups.length||groups.length>6||groups.some(g=>!g||typeof g.name!=='string'||!Array.isArray(g.candles)||g.candles.length>300))return html;
 const controls=/<div class="market-candle-controls">[\s\S]*?<\/div><\/div>/;
 if(!html.includes('data-candle-controls-v2')&&!controls.test(html))return html;
 const data=JSON.stringify(groups).replace(/</g,'\\u003c').replace(/>/g,'\\u003e');
 const next=html.includes('data-candle-controls-v2')?html:html.replace(controls,()=>candleControls(groups));
 const upgraded=next.replace(pattern,()=>`<script>(${candleRuntime.toString()})(${data});</script>`);
 return upgraded.includes('data-candle-viewport="v4"')?upgraded:upgraded+`<style data-candle-viewport="v4">${CANDLE_CONTROLS_CSS}</style>`;
}
