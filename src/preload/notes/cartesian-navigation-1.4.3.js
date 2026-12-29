// Frozen host programs emitted by EWork Odyssey 1.4.3 (commit 8894fdf16).
// Only imported as text to recognize existing read-only chart journals.

export function cartesianChartSvg(spec, width = 620, visible = spec.series.map(() => true), availableHeight = 240) {
  const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const node = (tag, attributes = {}, children = []) => ({tag, attributes, children});
  const serialize = el => typeof el === 'string' ? esc(el) : `<${el.tag}${Object.entries(el.attributes).map(([k,v]) => ` ${k}="${esc(v)}"`).join('')}>${el.children.map(serialize).join('')}</${el.tag}>`;
  const fmt = v => Number(v.toPrecision(5)).toLocaleString('en-US',{maximumSignificantDigits:5});
  const color = i => `var(--sherlock-chart-${i % 8 + 1},var(--sherlock-chart-${i % 6 + 1}))`;
  const n = spec.labels.length, kind = spec.variant;
  const horizontal = ['horizontal','lollipop','dumbbell'].includes(kind);
  const stacked = ['stackedArea','stackedBar','percentBar'].includes(kind);
  const percent = kind === 'percentBar';
  const w = Math.max(280, width), h = horizontal ? Math.max(160, n * 30 + 50, Math.min(240, availableHeight)) : Math.max(160, Math.min(240, availableHeight));
  const left = horizontal ? Math.min(110, w * .27) : 48, right = 16, top = 16, bottom = 30;
  const pw = w-left-right, ph = h-top-bottom;
  const totals = spec.labels.map((_, i) => spec.series.reduce((sum,s,si) => sum + (visible[si]?s.values[i]:0), 0));
  const values = spec.series.map(s => s.values.map((v,i) => percent ? (totals[i] ? v / totals[i] * 100 : 0) : v));
  const positive = Array(n).fill(0), negative = Array(n).fill(0);
  const ranges = values.map((series,si) => series.map((value,i) => {
    if (!stacked) return [0,value];
    const sums = value >= 0 ? positive : negative, start = sums[i];
    if(visible[si])sums[i] += value; return [start,sums[i]];
  }));
  const fullPositive=spec.labels.map((_,i)=>spec.series.reduce((sum,s)=>sum+Math.max(0,s.values[i]),0)),fullNegative=spec.labels.map((_,i)=>spec.series.reduce((sum,s)=>sum+Math.min(0,s.values[i]),0));
  const all = stacked ? [...fullPositive,...fullNegative] : values.flat();
  let low = Math.min(0,...all), high = Math.max(0,...all);
  // Lines and paired dots compare positions, so fit the observed range. Bars,
  // stems and filled areas measure distance from zero and retain that baseline.
  // Include every series even when hidden so legend toggles cannot rescale it.
  if (['line','step','dumbbell'].includes(kind)) {
    low = Math.min(...all); high = Math.max(...all);
    const padding = high === low ? Math.abs(low)*.05 || 1 : (high-low)*.05;
    low -= padding; high += padding;
  }
  if (percent) {low=0;high=100;}
  if (high===low) high=low+1;
  const pos = value => horizontal ? left+(value-low)/(high-low)*pw : top+(high-value)/(high-low)*ph;
  const cat = i => horizontal ? top+(i+.5)*ph/n : left+(i+.5)*pw/n;
  const tickText = value => fmt(value)+(percent?'%':'');
  const axes = [];
  for (let i=0;i<=4;i++) {
    const v=low+(high-low)*i/4, p=pos(v);
    axes.push(node('line', horizontal ? {class:'grid',x1:p,x2:p,y1:top,y2:h-bottom} : {class:'grid',x1:left,x2:w-right,y1:p,y2:p}));
    axes.push(node('text', horizontal ? {x:p,y:h-9,'text-anchor':'middle'} : {x:left-8,y:p+4,'text-anchor':'end'}, [tickText(v)]));
  }
  const every = horizontal ? 1 : Math.max(1,Math.ceil(n / Math.max(2,Math.floor(pw/75))));
  for (let i=0;i<n;i++) if (i%every===0 || i===n-1) {
    const label=spec.labels[i], short=label.length>(horizontal?12:10)?label.slice(0,horizontal?11:9)+'…':label;
    axes.push(node('text', horizontal ? {x:left-8,y:cat(i)+4,'text-anchor':'end'} : {x:cat(i),y:h-10,'text-anchor':'middle'}, [node('title',{},[label]),short]));
  }
  const groups=[], count=spec.series.filter((s,si)=>visible[si] && (kind!=='combo'||(s.kind??(si===0?'bar':'line'))==='bar')).length || 1;
  let barIndex=0;
  for (const [si,s] of spec.series.entries()) {
    if(!visible[si])continue;
    const type = kind==='combo' ? s.kind??(si===0?'bar':'line') : kind;
    const marks=[];
    const line = ['line','area','stackedArea','step'].includes(type);
    if(line) {
      const points=ranges[si].map((r,i)=>[cat(i),pos(r[1])]);
      const d=points.map(([x,y],i)=>i===0?`M${x},${y}`:type==='step'?`H${x}V${y}`:`L${x},${y}`).join(' ');
      if(type==='area'||type==='stackedArea') {
        const base=[...ranges[si]].map((r,i)=>[cat(i),pos(r[0])]).reverse();
        marks.push(node('path',{class:'plot-area',d:`${d} ${base.map(([x,y])=>`L${x},${y}`).join(' ')} Z`,fill:color(si),'fill-opacity':type==='area'?.18:.65}));
      }
      marks.push(node('path',{class:'plot-line',d,fill:'none',stroke:color(si),'stroke-width':2}));
      points.forEach(([x,y],i)=>marks.push(node('circle',{'data-point':i,cx:x,cy:y,r:3,fill:color(si)})));
    } else if(type==='dumbbell') {
      for(let i=0;i<n;i++) {
        if(si===0&&visible[1])marks.push(node('line',{class:'plot-connector',x1:pos(values[0][i]),x2:pos(values[1][i]),y1:cat(i),y2:cat(i),stroke:'var(--sherlock-muted)','stroke-width':3}));
        marks.push(node('circle',{'data-point':i,cx:pos(values[si][i]),cy:cat(i),r:4,fill:color(si)}));
      }
    } else {
      const band=(horizontal?ph:pw)/n*.7, thickness=band/(stacked?1:count), offset=stacked?0:barIndex*thickness;
      for(let i=0;i<n;i++) {
        const [a,b]=ranges[si][i], p=pos(a), q=pos(b), at=cat(i)-band/2+offset;
        if(type==='lollipop') {
          marks.push(node('line',{class:'plot-stem',x1:p,x2:q,y1:at+thickness/2,y2:at+thickness/2,stroke:color(si),'stroke-width':2}));
          marks.push(node('circle',{'data-point':i,cx:q,cy:at+thickness/2,r:4,fill:color(si)}));
        } else marks.push(node('rect',horizontal
          ? {'data-point':i,x:Math.min(p,q),y:at,width:Math.abs(q-p),height:Math.max(.5,thickness-2),fill:color(si),'data-grow-axis':'x','data-grow-origin':b<a?'right center':'left center'}
          : {'data-point':i,x:at,y:Math.min(p,q),width:Math.max(.5,thickness-2),height:Math.abs(q-p),fill:color(si),'data-grow-origin':b<a?'center top':'center bottom'}));
      }
      barIndex++;
    }
    groups.push(node('g',{'data-series':si},marks));
  }
  // Full-band targets keep small points and zero values keyboard/pointer usable.
  const hits=spec.labels.map((label,i)=>node('rect',horizontal
    ? {class:'hit','data-point':i,x:left,y:top+i*ph/n,width:pw,height:ph/n,fill:'transparent'}
    : {class:'hit','data-point':i,x:left+i*pw/n,y:top,width:pw/n,height:ph,fill:'transparent'}));
  const cursor=node('line',horizontal?{class:'chart-cursor',x1:left,x2:w-right,y1:cat(0),y2:cat(0)}:{class:'chart-cursor',x1:cat(0),x2:cat(0),y1:top,y2:h-bottom});
  const elements=[...axes,...groups,cursor,...hits];
  return {markup:elements.map(serialize).join(''),elements,width:w,height:h,horizontal,categoryStart:horizontal?top:left,categorySize:(horizontal?ph:pw)/n};
}

export function cartesianChartRuntime(spec, geometry) {
  const svg=document.querySelector('.template-chart'),readout=document.querySelector('.chart-readout');
  const legend=[...document.querySelectorAll('[data-chart-series]')], visible=spec.series.map(()=>true);
  let selected=0, size=null, frame=0;
  const describe=()=>{
    const total=spec.series.reduce((sum,s,i)=>sum+(visible[i]?s.values[selected]:0),0);
    const parts=spec.series.flatMap((s,i)=>visible[i]?[s.name+' '+s.values[selected]+(spec.unit?' '+spec.unit:'')+(spec.variant==='percentBar'?' ('+(total?s.values[selected]/total*100:0).toFixed(1)+'%)':'')]:[]);
    readout.textContent=spec.labels[selected]+' · '+parts.join(' · ');
    svg.setAttribute('aria-label',readout.textContent+'；左右方向键查看相邻数据');
    if(size){const p=size.categoryStart+(selected+.5)*size.categorySize,cursor=svg.querySelector('.chart-cursor');for(const key of size.horizontal?['y1','y2']:['x1','x2'])cursor.setAttribute(key,String(p));}
  };
  // createElementNS/textContent work under the preview's Trusted Types policy.
  // No HTML parsing or model-supplied markup enters the live SVG.
  const mount=part=>{
    if(typeof part==='string')return document.createTextNode(part);
    const el=document.createElementNS('http://www.w3.org/2000/svg',part.tag);
    for(const [key,value] of Object.entries(part.attributes))el.setAttribute(key,String(value));
    el.append(...part.children.map(mount));return el;
  };
  let lastWidth=0,lastHeight=0;
  const draw=()=>{
    frame=0;lastWidth=svg.parentElement.clientWidth;lastHeight=window.innerHeight;describe();
    const outerHeight=element=>{const style=getComputedStyle(element);return element.getBoundingClientRect().height+parseFloat(style.marginTop||0)+parseFloat(style.marginBottom||0);};
    const bodyStyle=getComputedStyle(document.body);
    const chrome=[...document.querySelectorAll('.chart-context,.legend,.chart-readout,figcaption,summary')].reduce((sum,el)=>sum+outerHeight(el),0)+parseFloat(bodyStyle.paddingTop)+parseFloat(bodyStyle.paddingBottom)+16;
    size=geometry(spec,lastWidth,visible,lastHeight-chrome);svg.setAttribute('viewBox',`0 0 ${size.width} ${size.height}`);svg.style.height=size.height+'px';svg.replaceChildren(...size.elements.map(mount));describe();
  };
  const select=i=>{selected=Math.max(0,Math.min(spec.labels.length-1,i));describe();};
  svg.addEventListener('pointermove',event=>{const el=event.target.closest('[data-point]');if(el)select(Number(el.dataset.point));});
  svg.addEventListener('click',event=>{const el=event.target.closest('[data-point]');if(el)select(Number(el.dataset.point));});
  svg.addEventListener('keydown',event=>{const i=['ArrowLeft','ArrowUp'].includes(event.key)?selected-1:['ArrowRight','ArrowDown'].includes(event.key)?selected+1:event.key==='Home'?0:event.key==='End'?spec.labels.length-1:null;if(i===null)return;event.preventDefault();select(i);});
  legend.forEach((button,i)=>button.addEventListener('click',()=>{
    if(visible[i]&&visible.filter(Boolean).length===1)return;
    visible[i]=!visible[i];button.setAttribute('aria-pressed',String(visible[i]));draw();
  }));
  const schedule=()=>{if((svg.parentElement.clientWidth!==lastWidth||window.innerHeight!==lastHeight)&&!frame)frame=requestAnimationFrame(draw);};
  const observer=new ResizeObserver(schedule);observer.observe(svg.parentElement);window.addEventListener('resize',schedule);draw();
  window.addEventListener('pagehide',()=>{observer.disconnect();window.removeEventListener('resize',schedule);if(frame)cancelAnimationFrame(frame);},{once:true});
}
