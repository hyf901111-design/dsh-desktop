// Frozen 2.1.2 chart programs before the header-height fix (82e3ae69f).
// Exact saved-program matching only. Imported as text, never executed.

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
  const minimumHeight = horizontal ? Math.max(160, n <= 6 ? n * 24 + 46 : n * 30 + 50) : 160;
  const glyphWidth=c=>/[MW@%]/u.test(c)?11:/[\x00-\x7f]/u.test(c)?6.8:11;
  const textWidth=text=>Array.from(text).reduce((width,c)=>width+glyphWidth(c),0);
  const right=16,top=16,bottom=30;
  // Keep type at its measured size on narrow series. A long pair of
  // endpoint captions still needs room for both labels, the right inset
  // and the value axis (at most 38% of the plot width).
  // A daily chart has a full date on the picker and in each tick's
  // title. Within a single year keep month and day, instead of scaling
  // every mark and label down to fit two repeated year prefixes.
  const shortDays=width<262&&n>1&&['line','step'].includes(kind)&&
    spec.labels.every(day=>/^(?:19|20|21)\d{2}-\d{2}-\d{2}$/u.test(day)&&day.slice(0,4)===spec.labels[0].slice(0,4));
  const tickCaption=label=>shortDays?label.slice(5):label.length>10?label.slice(0,9)+'…':label;
  const endpoints=textWidth(tickCaption(spec.labels[0]))+(n>1?10+textWidth(tickCaption(spec.labels[n-1])):0);
  const minWidth=horizontal?208:Math.min(280,Math.max(184,Math.ceil((endpoints+right)/.62)));
  const w=Math.max(minWidth,width), h=Math.max(minimumHeight,Math.min(240,availableHeight));
  const totals = percent ? spec.labels.map((_, i) => spec.series.reduce((sum,s,si) => sum + (visible[si]?s.values[i]:0), 0)) : [];
  const values = spec.series.map(s => s.values.map((v,i) => percent ? (totals[i] ? v / totals[i] * 100 : 0) : v));
  const positive = Array(n).fill(0), negative = Array(n).fill(0);
  const ranges = values.map((series,si) => series.map((value,i) => {
    if (value===null) return null;
    if (!stacked) return [0,value];
    const sums = value >= 0 ? positive : negative, start = sums[i];
    if(visible[si])sums[i] += value; return [start,sums[i]];
  }));
  const all = stacked
    ? spec.labels.flatMap((_,i)=>[
        spec.series.reduce((sum,s)=>sum+Math.max(0,s.values[i]),0),
        spec.series.reduce((sum,s)=>sum+Math.min(0,s.values[i]),0)
      ])
    : values.flat().filter(value=>value!==null);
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
  // Five stable grid nodes keep saved interaction routes intact. Round the
  // display domain outwards to readable steps; never round the observations.
  const datedTrend=['line','step','dumbbell'].includes(kind)&&spec.labels.every(label=>
    /^(?:19|20|21)\d{2}(?:年(?:第?[一二三四1-4]季度|\d{1,2}月)?|[-/]\d{1,2}(?:[-/]\d{1,2})?|[- ]?Q[1-4])?$/iu.test(label));
  const scaledBars=['bar','groupedBar','stackedBar'].includes(kind)&&
    (low<0&&high>0||spec.asOf||spec.unit||spec.detailRows);
  if (datedTrend||scaledBars||['horizontal','lollipop'].includes(kind)) {
    // Use the real extrema to pick the smallest legible five-tick domain.
    // A constant line retains its padded range; a bar always includes zero.
    const observedMin=Math.min(...all),observedMax=Math.max(...all);
    const rangeMin=datedTrend&&observedMin!==observedMax?observedMin:low;
    const rangeMax=datedTrend&&observedMin!==observedMax?observedMax:high;
    const rawStep=(rangeMax-rangeMin)/4, magnitude=10**Math.floor(Math.log10(rawStep));
    for(const factor of [1,1.2,1.5,2,2.5,3,4,4.5,5,6,7.5,8,9,10,12,15,20]) {
      const step=factor*magnitude;
      if(!(step>0)||step+rawStep*1e-10<rawStep)continue;
      const floor=Math.floor(rangeMin/step+1e-10)*step;
      if(floor+4*step<rangeMax-step*1e-9)continue;
      low=Number(floor.toPrecision(14));high=Number((floor+4*step).toPrecision(14));break;
    }
  }
  const stepText=Number(((high-low)/4).toPrecision(12)).toString();
  const tickDigits=datedTrend&&/^\d+\.\d{1,6}$/u.test(stepText)?stepText.split('.')[1].length:0;
  const tickText = value => (tickDigits?value.toLocaleString('en-US',{minimumFractionDigits:tickDigits,maximumFractionDigits:tickDigits}):fmt(value))+(percent?'%':'');
  const ticks=Array.from({length:5},(_,i)=>{
    const raw=low+(high-low)*i/4;
    return Math.abs(raw)<(high-low)*1e-12?0:raw;
  });
  const tickLabels=ticks.map(tickText),widest=Math.max(...tickLabels.map(textWidth));
  const left=horizontal?Math.min(Math.max(w*.36,Math.min(100,w*.43)),180,Math.max(40,...spec.labels.map(label=>textWidth(label)+14))):
    Math.min(w*.38,Math.max(48,Math.ceil(widest+12)));
  const pw = w-left-right, ph = h-top-bottom;
  const pos = value => horizontal ? left+(value-low)/(high-low)*pw : top+(high-value)/(high-low)*ph;
  const cat = i => horizontal ? top+(i+.5)*ph/n : left+(i+.5)*pw/n;
  const axes = [];
  for (let i=0;i<=4;i++) {
    const v=ticks[i],p=pos(v);
    const grid=v===0&&low<0&&high>0?'grid chart-zero':'grid';
    axes.push(node('line', horizontal ? {class:grid,x1:p,x2:p,y1:top,y2:h-bottom} : {class:grid,x1:left,x2:w-right,y1:p,y2:p}));
    // Leave enough room for the final digit. Keep all five nodes so saved
    // selection paths are stable even if a narrow card hides alternate ticks.
    const x=Math.max(widest/2+2,Math.min(w-widest/2-2,p));
    const hidden=horizontal&&i!==0&&i!==4&&((i%2&&pw/4<widest*1.5+7)||pw/2<widest*1.5+7);
    axes.push(node('text', horizontal ? {x,y:h-9,'text-anchor':'middle',...(hidden?{visibility:'hidden','aria-hidden':'true'}:{})} :
      {x:left-8,y:p+4,'text-anchor':'end'},[tickLabels[i]]));
  }
  // Keep endpoint dates and a stable set of passive nodes on resize. Hide only
  // colliding labels, never observations or hit targets. Reserve the final date
  // before placing interior ticks, so it cannot overlap a nearby penultimate one.
  const tickCount=horizontal?n:Math.min(5,n);
  const indices=Array.from({length:tickCount},(_,i)=>tickCount===1?0:Math.round(i*(n-1)/(tickCount-1)));
  // Fund share classes and sales desks often differ only at the end of a name.
  // Keep both ends when the category gutter cannot fit the full label.
  const fitCategory=label=>{
    const budget=left-14;
    if(textWidth(label)<=budget)return label;
    const chars=Array.from(label),edgeBudget=(budget-glyphWidth('…'))/2;
    const edge=characters=>{
      let width=0,count=0;
      for(const c of characters){width+=glyphWidth(c);if(width>edgeBudget)break;count++;}
      return characters.slice(0,count);
    };
    return edge(chars).join('')+'…'+edge(chars.reverse()).reverse().join('');
  };
  const lastShort=tickCaption(spec.labels[n-1]);
  const categoryLabelX=(i,width)=>Math.max(left+width/2,Math.min(w-right-width/2,cat(i)));
  const lastWidth=textWidth(lastShort);
  const lastStart=categoryLabelX(n-1,lastWidth)-lastWidth/2;
  let previousEnd=-Infinity;
  for (const i of indices) {
    const label=spec.labels[i], short=horizontal?fitCategory(label):tickCaption(label);
    const size=textWidth(short),x=categoryLabelX(i,size);
    const start=x-size/2,end=start+size;
    const hidden=!horizontal&&i>0&&i<n-1&&(start<previousEnd+10||end>lastStart-10);
    if(!hidden)previousEnd=end;
    axes.push(node('text', horizontal ? {x:left-8,y:cat(i)+4,'text-anchor':'end'} : {x,y:h-10,'text-anchor':'middle',...(hidden?{visibility:'hidden','aria-hidden':'true'}:{})}, [node('title',{},[label]),short]));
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
      // Leave a larger gap between groups than within each group.
      // A fixed two-pixel gutter can swallow an entire dense series.
      const grouped=kind==='groupedBar';
      const band=(horizontal?ph:pw)/n*(grouped ? .82 : .7), thickness=band/(stacked?1:count);
      const gutter=grouped?Math.min(2,thickness*.15):2;
      const offset=(stacked?0:barIndex*thickness)+(grouped?gutter/2:0);
      for(let i=0;i<n;i++) {
        if(ranges[si][i]===null)continue;
        const [a,b]=ranges[si][i], p=pos(a), q=pos(b), at=cat(i)-band/2+offset;
        const signColors=spec.colorBySign===true||spec.colorBySign===undefined&&['bar','horizontal','lollipop'].includes(kind)&&/正绿负红/u.test(spec.subtitle??'');
        const fill=signColors?`var(--sherlock-${b>0?'market-positive':b<0?'market-negative':'muted'})`:color(si);
        if(type==='lollipop') {
          marks.push(node('line',{class:'plot-stem',x1:p,x2:q,y1:at+thickness/2,y2:at+thickness/2,stroke:fill,'stroke-width':2}));
          marks.push(node('circle',{'data-point':i,cx:q,cy:at+thickness/2,r:4,fill}));
        } else marks.push(node('rect',horizontal
          ? {'data-point':i,x:Math.min(p,q),y:at,width:Math.abs(q-p),height:Math.max(.5,thickness-2),fill,'data-grow-axis':'x','data-grow-origin':b<a?'right center':'left center'}
          : {'data-point':i,x:at,y:Math.min(p,q),width:grouped?thickness-gutter:Math.max(.5,thickness-2),height:Math.abs(q-p),fill,'data-grow-origin':b<a?'center top':'center bottom'}));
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
  if(kind==='horizontal')cursor.attributes.style='stroke:var(--sherlock-control-primary);stroke-opacity:.09;stroke-dasharray:none;stroke-width:'+ph/n;
  // A short observed series fits its actual values above the marks. Dense
  // series keep the interactive readout and never crowd the plot with labels.
  const observations=[];
  if(spec.series.length===1&&visible[0]&&['bar','line','step'].includes(kind)&&n>=2&&n<=6) {
    const labels=spec.series[0].values.map(value=>value===null?'':String(value));
    if(labels.every(label=>textWidth(label)+10<pw/n)) {
      for(const [i,label] of labels.entries()) {
        if(!label)continue;
        const value=spec.series[0].values[i],point=pos(value);
        // A clamped negative label straddles the bar end when the
        // observation is close to the plot floor. Use a full line inside
        // a tall bar, or the clear space above zero for a short one.
        let y=Math.max(11,point-7);
        if(kind==='bar'&&value<0){
          if(point+17<=h-bottom)y=point+14;
          else y=point-pos(0)>=22?point-7:pos(0)-7;
        }
        observations.push(node('text',{class:'observation-label',x:cat(i),y,'text-anchor':'middle','pointer-events':'none','aria-hidden':'true'},[label]));
      }
    }
  }
  // Shade only runs for which *all* original series are missing.
  // Hiding a series or observing a real zero never changes coverage.
  const missing=[];
  if(kind==='groupedBar'||kind==='bar'){
    const empty=i=>spec.series.every(s=>s.values[i]===null);
    for(let i=0;i<n;){
      if(!empty(i)){i++;continue;}
      const start=i;
      while(i<n&&empty(i))i++;
      const x=left+start*pw/n,span=(i-start)*pw/n;
      const period=spec.labels[start]+(start===i-1?'':'–'+spec.labels[i-1]);
      const title=period+' 无数据';
      const label=span>=textWidth(title)+14?title:'无数据';
      const band=[node('title',{},[title]),node('rect',{x,y:top,width:span,height:ph,fill:'var(--sherlock-muted)',opacity:.085})];
      if(span>=textWidth(label)+4)band.push(node('text',{x:x+span/2,y:top+ph*.375+4,'text-anchor':'middle'},[label]));
      missing.push(node('g',{class:'period-gap','pointer-events':'none'},band));
    }
  }
  const elements=[...axes,...groups,cursor,...missing,...hits,...observations];
  return {markup:elements.map(serialize).join(''),elements,width:w,height:h,minimumHeight,horizontal,categoryStart:horizontal?top:left,categorySize:(horizontal?ph:pw)/n};
}

export function cartesianChartRuntime(spec, geometry) {
  const svg=document.querySelector('.template-chart'),readout=document.querySelector('.chart-readout');
  const legend=[...document.querySelectorAll('[data-chart-series]')], visible=spec.series.map(()=>true);
  let selected=0, size=null, frame=0;
  const seriesName=name=>{
    const match=name.match(/\s*[（(]([^（）()]+)[）)]\s*$/u);
    return spec.unit&&match?.[1].trim()===spec.unit.trim()?name.slice(0,match.index).trimEnd():name;
  };
  // Old saved headers receive the same display-only normalization. Do not
  // replace buttons or column handles: their saved interaction paths persist.
  const headers=[...document.querySelectorAll('details table thead th')];
  spec.series.forEach((series,i)=>{
    const header=headers[i+1];if(!header)return;
    const label=seriesName(series.name)+(spec.unit?'（'+spec.unit+'）':'');
    const button=header.querySelector('button');
    const text=[...(button??header).childNodes].find(node=>node.nodeType===3);
    if(text)text.textContent=label;
    if(header.hasAttribute('data-column-label'))header.setAttribute('data-column-label',label);
    if(button?.hasAttribute('aria-label'))button.setAttribute('aria-label','按'+label+'排序');
  });
  const describe=()=>{
    const total=spec.variant==='percentBar'?spec.series.reduce((sum,s,i)=>sum+(visible[i]?s.values[selected]:0),0):0;
    const parts=spec.series.flatMap((s,i)=>{
      if(!visible[i])return [];
      const raw=s.values[selected],value=raw===null?'—':raw+(spec.unit?' '+spec.unit:'');
      const percent=spec.variant==='percentBar'?' ('+(total?raw/total*100:0).toFixed(1)+'%)':'';
      return [seriesName(s.name)+' '+value+percent];
    });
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
    const outerHeight=element=>{const style=getComputedStyle(element);return style.display==='none'?0:element.getBoundingClientRect().height+parseFloat(style.marginTop||0)+parseFloat(style.marginBottom||0);};
    const bodyStyle=getComputedStyle(document.body);
    const disclosures=[...document.querySelectorAll('body>details,body>.component-reading-footer')].map(el=>{
      const style=getComputedStyle(el),summary=el.querySelector('summary');
      return (summary?outerHeight(summary):0)+['marginTop','marginBottom','paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((sum,key)=>sum+(parseFloat(style[key])||0),0);
    });
    // Expanded records scroll naturally; they must not squash the chart.
    const compactFooter=document.querySelector('.component-reading-footer');
    const tabBar=document.querySelector('.component-reading-tabs:not([hidden])');
    const footerHeight=tabBar?outerHeight(tabBar):compactFooter?Math.max(0,...disclosures):disclosures.reduce((sum,h)=>sum+h,0);
    const chrome=[...document.querySelectorAll('.chart-exceptions,.chart-context,.legend,.chart-readout,figcaption')].reduce((sum,el)=>sum+outerHeight(el),0)+parseFloat(bodyStyle.paddingTop)+parseFloat(bodyStyle.paddingBottom)+footerHeight+2;
    // The host fits the card to its open records. Use an intrinsic plot height
    // here instead of feeding the newly enlarged iframe back into the plot.
    // This also keeps the tabs in place when switching between detail panels.
    const expanded=document.body.dataset.componentReadingTabs==='expanded'||!tabBar&&document.querySelector('body>details[open]');
    size=geometry(spec,lastWidth,visible,expanded?240:lastHeight-chrome);svg.setAttribute('viewBox',`0 0 ${size.width} ${size.height}`);svg.style.height=size.height+'px';svg.replaceChildren(...size.elements.map(mount));describe();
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
  const presentation=()=>{if(!frame)frame=requestAnimationFrame(draw);};
  window.addEventListener('sherlock-presentation-change',presentation);
  // Host metadata/styles are appended after this script in saved previews.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',draw,{once:true});
  window.addEventListener('pagehide',()=>{observer.disconnect();window.removeEventListener('resize',schedule);window.removeEventListener('sherlock-presentation-change',presentation);if(frame)cancelAnimationFrame(frame);},{once:true});
}
