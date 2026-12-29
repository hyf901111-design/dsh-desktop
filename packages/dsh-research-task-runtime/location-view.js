export const locationStyle=`
.earth-catalogue{font-variant-numeric:tabular-nums;align-items:stretch}
.earth-catalogue .earth-selected{display:grid;gap:3px;margin:3px 11px 9px;line-height:1.38}
.earth-catalogue .earth-caption{font-size:13px;justify-content:space-between}
.earth-catalogue .earth-caption b{overflow-wrap:anywhere;flex:1 1 138px}
.earth-catalogue .earth-caption slot{font-size:12px;font-weight:500}
.earth-catalogue.earth-by-depth:has(.earth-detail) .earth-selected .hint{display:flex;gap:1px 8px;justify-content:space-between;flex-wrap:wrap;font-size:11px}
.earth-catalogue.earth-by-depth .earth-heading{margin-block-end:5px;padding-block-end:4px;border-bottom:1px solid var(--rule)}
.earth-catalogue .earth-key-label{display:none}
.earth-catalogue .earth-time i{
 --half:1.5px;transform:none;
 margin-left:clamp(calc(0% - var(--at)),calc(0px - var(--half)),calc(100% - var(--at) - 2 * var(--half)))
}
.earth-catalogue .earth-time i.selected{--half:2.5px}
.earth-catalogue .event-grid-head button:disabled{opacity:1;cursor:default}
.earth-catalogue .earth-detail{container:events / inline-size;min-width:0}
.earth-catalogue .earth-signal.strong:not([aria-pressed=true])::before{box-shadow:0 0 0 2px var(--warning,#d36416)}
.earth-catalogue .event-grid-head,.earth-catalogue .event-list-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:2px 5px;font-size:12px}
.event-grid-head b{font-weight:600}
.event-grid-head button,.event-list-head button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:26px;padding:2px 4px;line-height:1.25;white-space:nowrap;color:var(--action);border-radius:3px}
.event-grid-head button:disabled,.event-list-head button:disabled{color:var(--muted)}
.event-grid-head button:not(:disabled):hover,.event-list-head button:not(:disabled):hover{background:var(--wash)}
.event-grid-matrix{display:grid;grid-template-columns:minmax(64px,1.5fr) repeat(3,minmax(0,1fr));align-items:stretch;gap:2px;font-size:12px;margin-top:3px}
.event-grid-matrix .threshold{text-align:center;color:var(--muted);font-size:11px;white-space:nowrap;line-height:1.7}
.event-grid-matrix .threshold:first-child{text-align:left}
.event-grid-matrix button{display:flex;align-items:center;justify-content:center;padding:2px 1px;min-height:26px;line-height:1.2;min-width:0;font-weight:550;background:color-mix(in srgb,var(--pin) var(--weight),transparent);border-radius:3px}
.event-grid-matrix button:not(:disabled):hover,.event-grid-matrix button[aria-pressed=true]{box-shadow:inset 0 0 0 1.5px var(--action);color:var(--action)}
.event-grid-matrix button:disabled{color:var(--muted);opacity:.8;cursor:default}
.event-grid-matrix .matrix-depth{gap:5px;justify-content:flex-start;font-size:11px;background:transparent;font-weight:450;white-space:nowrap}
.event-grid-matrix .matrix-depth i{width:7px;height:7px;flex:none;border-width:0}
.event-grid-matrix .focus-class{position:relative}
.event-grid-matrix .focus-class:after{content:'';position:absolute;inset:4px 4px auto auto;width:5px;height:5px;background:var(--warning,#d36416);border-radius:50%}
.event-grid-focus{font-size:11px;display:flex;align-items:center;gap:4px 6px;flex-wrap:wrap;padding:6px 0 8px;color:var(--muted);border-bottom:1px solid var(--rule)}
.event-grid-focus::before{content:'';height:6px;width:6px;background:var(--warning,#d36416);border-radius:50%}
.event-grid-focus b{font-weight:600;color:var(--sherlock-text)}
.event-grid-focus small{font-size:inherit}
.event-list-head{margin-block:6px 3px}
.event-list-head strong{font-weight:600;margin-inline-end:auto}
.event-list-head span{font-size:11px;color:var(--muted)}
.event-list-head button{min-width:24px;font-size:15px;height:26px;min-height:26px}
.event-list-head button:disabled{opacity:.5}
.earth-catalogue .event-item{display:grid;grid-template-columns:40px minmax(0,1fr) 52px;width:100%;column-gap:5px;align-items:center;min-height:30px;padding:3px 4px;border-bottom:1px solid var(--rule);font-size:12px;font-variant-numeric:tabular-nums;line-height:1.3;text-align:left;border-radius:0}
.earth-catalogue .event-item strong{font-weight:600}
.earth-catalogue .event-item span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.earth-catalogue .event-item small{text-align:end;color:var(--muted);font-size:11px;white-space:nowrap}
.earth-catalogue .event-item[aria-pressed=true]{background:var(--wash);color:var(--action);box-shadow:inset 2px 0 var(--action)}
.earth-catalogue .event-item:hover{background:var(--wash)}
.earth-catalogue .event-item:last-child{border-block-end:0}
@container (min-width:599px){
 .earth-catalogue{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(260px,1fr);gap:14px}
 .earth-catalogue .earth-view{min-width:0;width:100%;max-width:none;margin-inline:0}
 .earth-catalogue .earth-detail{padding-inline-start:14px}
}
@container (max-width:598px){
 /* Preserve half a hit target on both sides for epicentres near the seam. */
 .earth-catalogue.earth-by-depth .earth-heading,.earth-catalogue .earth-legend{margin-inline:11px}
 .earth-catalogue .earth-detail{padding-top:6px}
}
@container events (max-width:220px){
 .event-grid-matrix{grid-template-columns:61px repeat(3,minmax(0,1fr))}
 .event-grid-focus{column-gap:4px}
 .earth-catalogue .event-item{grid-template-columns:36px minmax(0,1fr) 47px;column-gap:3px;padding-inline:3px;font-size:11px}
 .earth-catalogue .event-item small{font-size:10px}
}
.earth-filters,.earth-filters button,.earth-caption{display:flex;align-items:center}
.earth-filters{gap:2px;flex-wrap:wrap;max-width:100%;justify-content:flex-end}
.earth-filters button{padding:4px 7px;gap:4px;min-height:28px;white-space:nowrap;border:1px solid transparent}
.earth-filters button[aria-pressed=true]{color:var(--action);border-color:color-mix(in srgb,var(--primary) 48%,transparent)}
.earth-filters button:first-child{margin-right:3px}
.earth-filters b{font-weight:550}
.earth-filters .earth-key{width:8px;height:8px;border:0}
.depth-name{font-size:11px;color:var(--muted);margin-left:5px}
.earth-caption{gap:5px;flex-wrap:wrap}
.earth-guide{font-size:12px;margin-top:9px;border-top:1px solid var(--rule);padding-top:7px;line-height:1.55}
.earth-guide p{margin:4px 0}
.earth-guide summary{cursor:pointer;color:var(--action);font-weight:550;min-height:24px}
.earth-guide summary:focus-visible{outline:2px solid var(--primary);outline-offset:1px;border-radius:2px}
.earth-guide .hint{font-size:11px}
.earth-by-depth .earth-selected b{flex:1 1 110px}
.earth-by-depth .earth-selected slot{white-space:nowrap}
.earth-by-depth .earth-scale .earth-key{--pin:var(--muted)}
.earth-by-depth .earth-time i:not(.selected){background:var(--event-tone)}
.earth-by-depth .earth-selected .hint{display:flex;gap:2px 6px;flex-wrap:wrap}
.earth-by-depth .earth-selected .hint time{white-space:nowrap}

.earth-by-depth .earth-map .preview{white-space:pre-line}
.earth-by-depth .earth-signal{width:23px;height:23px}
/* Keep the map key, time scale and the event controls on two distinct axes. */
.earth-by-depth .earth-heading,.earth-by-depth .earth-limits{margin-inline:11px}
.earth-by-depth .earth-time{margin-inline:11px}
.earth-by-depth .earth-limits time{font-variant-numeric:tabular-nums}
.earth-linked .facts{container:event-detail / inline-size}
.earth-linked .measures .picked{order:0}
.earth-linked .stepper{justify-content:center;border-block-end:1px solid var(--rule);padding-block-end:6px}
.earth-linked .record-heading{gap:6px 12px}
.earth-linked .facts.measures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0}
.earth-linked .facts.measures>div{min-width:0;padding:2px 12px 2px 0}
.earth-linked .facts.measures>div+div{border-inline-start:1px solid var(--rule);padding-inline:12px 0}
.earth-linked .measures b{font-size:21px}
.earth-linked dl.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:24px;padding-top:9px;border-block-start:1px solid var(--rule)}
.earth-linked dl.facts>div:first-child{grid-column:1/-1}
@container (min-width:328px) and (max-width:598px){
 .earth-linked dl.facts{grid-template-columns:50% repeat(2,minmax(0,1fr));column-gap:13px}
 .earth-linked dl.facts>div:first-child{grid-column:auto}
}
.earth-linked .event-scale{margin:9px 4px 5px;height:2px;background:var(--rule);position:relative}
.event-scale i{position:absolute;width:8px;height:8px;inset-block-start:-3px;transform:translateX(-50%);border-radius:50%;background:var(--marker,var(--action));box-shadow:0 0 0 2px var(--paper)}
.earth-linked .event-limits{color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap;font-size:11px;gap:2px 6px;font-variant-numeric:tabular-nums}
.earth-linked .event-limits>span{white-space:nowrap}
.earth-pick{position:relative;display:flex;align-items:center;justify-content:center;margin-inline:auto;min-width:0;padding:3px 8px;min-height:28px;border-radius:3px;font-size:12px;font-weight:500}
.earth-by-depth .earth-pick{margin-inline:clamp(0px,2cqi,12px)}
.earth-pick span{display:flex;gap:8px;align-items:baseline}
.earth-pick select{position:absolute;inset:0;min-width:100%;height:100%;opacity:0;cursor:pointer}
.earth-pick:hover{background:var(--wash)}
.earth-pick:focus-within{outline:2px solid var(--primary);outline-offset:-2px}
@container (min-width:599px){
 .earth-linked .earth-detail{align-self:stretch;padding-inline-start:16px;border-inline-start:1px solid var(--rule)}
 .earth-linked .observations.inspect{gap:12px}
}
@container (min-width:810px){
 .earth-linked .observations.inspect{gap:15px}
 .earth-by-depth .earth-guide{margin-top:14px}
}
@container (max-width:306px){
 .earth-by-depth .earth-heading .earth-key-label{display:none}
}
@container (max-width:270px){
 .earth-by-depth .earth-caption b{flex:1 1 100%}
 .earth-by-depth .earth-heading{gap:1px 10px}
 .earth-by-depth .earth-heading button{padding-inline-start:0}
 .earth-by-depth .earth-legend{margin-inline:0}
}
@container event-detail (max-width:264px){
 .earth-linked .measures b{font-size:18px}
}
@container event-detail (max-width:228px){
 .earth-linked dl.facts{column-gap:12px}
 .earth-linked .facts.measures>div{padding-inline-end:6px}
 .earth-linked .facts.measures>div+div{padding-inline:6px 0}
}
@container (max-width:598px){
 .earth-linked .earth-detail .record-heading{display:none}
 .earth-linked .earth-detail{flex-basis:100%;border-block-start:1px solid var(--rule);padding-block-start:4px}
 .earth-linked:has(.earth-detail) .earth-selected .hint{display:none}
 .earth-linked .earth-heading{margin-inline:0}
 .earth-linked .earth-selected{gap:3px;padding:3px 0 9px}
 .earth-linked .earth-heading button{min-height:24px}
}
@container (max-width:310px){
 .earth-filters button{padding-inline:4px;gap:3px;font-size:11px}
 .earth-filters button:first-child{margin-right:0}
 .earth-filters .earth-key{width:6px;height:6px}
}
.map-slot{flex:2.1 1 min(330px,100%)}
.places-layout{display:flex;gap:8px 19px;flex-wrap:wrap;align-items:flex-start}
.earth-view{flex:2.3 1 min(352px,100%);min-width:0;max-width:610px;margin-inline:auto}
.earth-detail{flex:1 1 min(219px,100%)}
.earth-heading,.earth-limits,.earth-legend,.earth-legend span{display:flex;align-items:center;gap:4px 9px;flex-wrap:wrap}
.earth-heading,.earth-limits{justify-content:space-between}
.earth-heading{font-size:12px;margin-bottom:5px}
.earth-heading button{min-height:25px;padding:2px 6px}
.earth-map{
 position:relative;isolation:isolate;aspect-ratio:2/1;background:color-mix(in srgb,var(--ink) 4%,var(--paper));
 border-radius:4px;margin:0 11px;touch-action:pan-y
}
.earth-map svg{display:block;width:100%;height:100%;border-radius:inherit;overflow:hidden}
.earth-grid{stroke:var(--rule);fill:none;stroke-width:.65;vector-effect:non-scaling-stroke}
.earth-land{fill:color-mix(in srgb,var(--muted) 28%,var(--paper));fill-rule:evenodd;stroke:var(--muted);stroke-opacity:.32;stroke-width:.48;vector-effect:non-scaling-stroke}
.earth-signal{position:absolute;width:19px;height:19px;border-radius:50%;padding:0;transform:translate(-50%,-50%);z-index:1}
.earth-signal::before,.earth-key{content:'';width:8px;height:8px;display:inline-block;background:var(--pin);border-radius:50%;border:1px solid var(--paper)}
.earth-signal::before{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:var(--size);height:var(--size)}
.earth-signal.missing::before{background:var(--paper);border:1px dashed var(--muted)}
.earth-scale .earth-key:first-child{width:6px;height:6px}
.earth-scale .earth-key:last-child{width:13px;height:13px}
.earth-signal,.earth-key{--pin:var(--sherlock-chart-1)}
.earth-signal[data-hit=true]{z-index:2}
.earth-signal[data-hit=false],.earth-key.faint{--pin:var(--muted);opacity:.68}
.earth-signal[data-hit=unknown]::before,.earth-key.unknown{background:var(--paper);border-color:var(--muted)}
.earth-map .earth-signal[aria-pressed=true],.earth-map .earth-signal:focus-visible,.earth-map .earth-signal:hover{
 z-index:3;opacity:1;outline:1.5px solid var(--sherlock-text);outline-offset:-2px;background:color-mix(in srgb,var(--paper) 38%,transparent)
}
.earth-map .earth-signal:hover{z-index:4}
.earth-map .preview{z-index:5;max-width:min(265px,85%);font-size:11px}
.earth-legend{margin:6px 11px 0;font-size:11px;color:var(--muted)}
.earth-legend span{gap:3px}
.earth-legend small{margin-left:auto;font-size:10px}
.earth-time{position:relative;height:24px;border-bottom:1px solid var(--rule);margin:5px 8px 0}
.earth-time i{position:absolute;bottom:0;width:3px;border-radius:2px 2px 0 0;transform:translateX(-50%);background:var(--ink)}
.earth-time i.faint{background:var(--muted);opacity:.44}
.earth-time i.selected{z-index:1;background:var(--sherlock-text);width:5px}
.earth-limits{font-size:11px;color:var(--muted);margin-top:3px}
.earth-status{font-size:12px;margin-bottom:7px;font-weight:550}
.earth-status[data-hit=true]{color:var(--action)}
.earth-selected{display:none}
@container (max-width:598px){
 .earth-selected{display:grid;gap:1px;font-size:12px;padding:1px 0 5px}
 .earth-selected b{overflow-wrap:anywhere}
 .earth-heading{margin-bottom:2px}
 .earth-time{height:17px}
 .earth-map .preview{max-width:95%}
}
@container query (min-width:540px){
 .predicate-top:has(.predicate-description){justify-content:flex-start}
 .predicate-top .predicate-description{margin-right:auto}
}
`

// Original coordinates and event keys survive every view switch. Moving
// the map seam changes only the projection, never the returned records.
export function drawLocations(slot,ctx,land,options) {
 const {el,btn,vec,choose,d,person,data,named,measures,withUnit}=ctx
 const {pacific,toggle,detail,result,band,groupAt,catalogue,hours}=options
 if(hours)hours.draw(slot,ctx,options.selectHours)
 const entries=d.record.locations
 const indices=hours?.indices??band?.indices??entries.map((_,i)=>i)
 const labels=entries.map((_,i)=>d.series[i].name+' · '+data.rows[i][d.record.eventTime])
 const stamp=i=>labels[i]+'\n'+measures.map(m=>m.name+' '+withUnit(m.series[i].values[0],m.unit)).join('　')
 const levels=d.series.map(s=>s.values[0])
 const numeric=levels.filter(Number.isFinite)
 const low=Math.min(...numeric),high=Math.max(...numeric)
 const variable=high>low&&Number.isFinite(high-low)
 // Use area for the selected measure and a separate ring for the
 // current record. Changing selection must not inflate its magnitude.
 const diameter=v=>!Number.isFinite(v)?8:!variable?9:
  Math.sqrt(36+133*((v-low)/(high-low)))
 const status=i=>!result?'all':result.status[i]===null?'unknown':String(result.status[i])
 const outcome=i=>!result?'':status(i)==='unknown'?'缺测':result.status[i]?'符合':'未满足'
 const root=el(slot,'div',band?'places-layout earth-by-depth':'places-layout')
 if(catalogue)root.classList.add('earth-catalogue')
 if(hours)root.classList.add('earth-by-hour')
 if(hours||band)root.classList.add('earth-linked')
 const body=el(root,'div','earth-view')
 const head=el(body,'div','earth-heading')
 const heading=el(head,'strong','',result?'符合条件的震中':options.colors&&variable?'震中 · 点越大震级越高':'震中位置')
 if(band){
  heading.textContent=band.id==='all'?'全球震中':options.ceiling&&band.id!=='other'?
   '震源深度 '+band.label:band.label+' · '+band.hint
  if(band.id==='all')el(heading,'span','earth-key-label',' · 颜色表示深度')
 }
 if(catalogue&&band.id!=='all'){
  heading.textContent=band.label+' · '+indices.length+' 起'
  heading.title=band.hint
 }
 const hits=result?.hits??indices
 if(result){
  const at=hits.indexOf(person)
  heading.textContent=!hits.length?'本期无明确符合项':at<0?'符合 '+hits.length+' 条':'第 '+(at+1)+' / '+hits.length+' 条符合'
  if(hits.length>1||hits.length&&at<0){
   const next=btn(head,'link',at<0?'定位符合项':'下一条符合项',()=>choose(hits[(at+1)%hits.length]),'world-next')
   named(next,'查看符合条件的 '+labels[hits[(at+1)%hits.length]])
  }
 }
 const center=btn(head,'link',pacific?'切换至大西洋':'切换至太平洋',toggle,'earth-center')
 named(center,'切换经度中线，'+center.textContent)
 const current=el(body,'div','earth-selected')
 if(!indices.length)current.hidden=true
 const caption=band||hours?el(current,'div','earth-caption'):current
 el(caption,'b','',d.series[person].name)
 if(band||hours&&indices.length)ctx.sourceLink(caption,person,'mobile-event','USGS 详情')
 const summary=el(current,'span','hint')
 const figures=measures.map(m=>m.name+' '+withUnit(m.series[person].values[0],m.unit))
 if(band){
  el(summary,'span','',[...figures,groupAt[person].label].join(' · '))
  el(summary,'time','',data.rows[person][d.record.eventTime])
 }else summary.textContent=[...figures,data.rows[person][d.record.eventTime],outcome(person)].filter(Boolean).join(' · ')
 const map=el(body,'div','earth-map')
 const svg=vec(map,'svg',{viewBox:'0 0 2880 1440','aria-hidden':true})
 const grid=[]
 for(let x=240;x<2880;x+=240)grid.push('M'+x+' 0v1440')
 for(let y=240;y<1440;y+=240)grid.push('M0 '+y+'h2880')
 vec(svg,'path',{d:grid.join(''),class:'earth-grid'})
 for(const shift of pacific?[-1440,1440]:[0]){
  vec(svg,'path',{d:land,transform:'translate('+shift+' 0)',class:'earth-land'})
 }
 const preview=el(map,'span','preview')
 preview.hidden=true
 const points=entries.map(({lon,lat})=>({x:((lon+(pacific?360:180))%360)/360,y:(90-lat)/180}))
 const show=i=>{
  const {x,y}=points[i]
  preview.textContent=stamp(i)+(result?' · '+outcome(i):'')
  preview.style.left=Math.max(.02,Math.min(.98,x))*100+'%'
  preview.style.top=y>.5?'4px':'auto'
  preview.style.bottom=y>.5?'auto':'4px'
  preview.style.transform='translateX(-'+x*100+'%)'
  preview.hidden=false
 }
 const hide=()=>{preview.hidden=true}
 // Use one tab stop for the whole group. An overlap can also be explored
 // in time order from the keyboard or through the full record selector.
 const keys=e=>{
  if(e.metaKey||e.altKey||e.ctrlKey||e.shiftKey)return
  const pos=indices.indexOf(person)
  const target={Home:indices.at(-1),End:indices[0],ArrowLeft:indices[pos+1],ArrowRight:indices[pos-1]}
  if(!Object.hasOwn(target,e.key))return
  e.preventDefault()
  const i=target[e.key]
  if(entries[i])choose(i)
 }
 map.tabIndex=indices.length?0:-1
 map.dataset.key='earth-map'
 map.setAttribute('role','group')
 map.setAttribute('aria-label',indices.length?'震中位置，左右键按时间切换事件。'+stamp(person):'所选时段内无记录')
 map.addEventListener('keydown',keys)
 for(const i of indices){
  const {x,y}=points[i]
  const key=result?.status[i]?'where-hit-'+i:'earth-pin-'+i
  const mark=btn(map,'earth-signal','',()=>{
   // Repeated clicks on a dense or coincident location cycle through
   // the actual neighbours rather than moving a point off its location.
   const {width,height}=map.getBoundingClientRect()
   const near=indices.filter(j=>Math.hypot((points[j].x-x)*width,(points[j].y-y)*height)<=6)
   if(person===i&&near.length>1)return choose(near[(near.indexOf(i)+1)%near.length])
   choose(i)
  },key)
  mark.dataset.hit=status(i)
  if(catalogue?.focus.indices.includes(i))mark.classList.add('strong')
  if(options.colors)mark.style.setProperty('--pin',options.colors[i])
  if(groupAt)mark.style.setProperty('--pin',groupAt[i].color)
  mark.dataset.row=String(i)
  mark.style.left=x*100+'%'
  mark.style.top=y*100+'%'
  mark.style.setProperty('--size',diameter(levels[i])+'px')
  if(!Number.isFinite(levels[i]))mark.classList.add('missing')
  mark.tabIndex=-1
  mark.setAttribute('aria-pressed',String(person===i))
  mark.setAttribute('aria-label',stamp(i)+(result?' · '+outcome(i):''))
  mark.addEventListener('pointerenter',()=>show(i))
  mark.addEventListener('pointerleave',hide)
 }
 const key=el(body,'div','earth-legend')
 const legend=(name,style='')=>{
  const label=el(key,'span')
  el(label,'i','earth-key '+style)
  el(label,'span','',name)
 }
 if(result){
  legend('符合')
  legend('未满足','faint')
  if(result.unknown.length)legend('缺测','unknown')
 }else if(band){
  if(band.id==='all')el(key,'span','',options.ceiling?'震源深度 · 以 '+options.ceiling+' km 分组':'浅源 <70 · 中源 70–<300 · 深源 ≥300 km')
  else el(key,'span','',indices.length+' 起事件')
 }else if(!options.colors)legend(indices.length+' 起事件')
 if(indices.length&&variable&&!options.colors){
  const size=el(key,'span','earth-scale')
  el(size,'i','earth-key')
  el(size,'span','',(band&&band.id!=='all'||hours?.range?'全部':'')+d.name+' '+withUnit(low,d.unit)+' – '+withUnit(high,d.unit))
  el(size,'i','earth-key')
 }
 if(indices.length&&numeric.length<entries.length)el(key,'span','','空心为缺测')
 el(key,'small','','陆地轮廓 Natural Earth')
 if(options.colors)return
 if(hours){
  const aside=el(root,'div','earth-detail')
  if(indices.length)detail?.(aside)
  else{
   const empty=el(aside,'div','earth-vacant')
   el(empty,'strong','','所选时段内无记录')
   el(empty,'span','','请切换时段，或点“全部”恢复本次返回的事件。')
  }
  return
 }
 const time=el(body,'div','earth-time')
 const stamps=entries.map(loc=>loc.ratio)
 for(const i of indices){
  const t=stamps[i]
  const pin=el(time,'i',(i===person?'selected':result&&!result.status[i]?'faint':''))
  pin.style.left=t*100+'%'
  if(catalogue)pin.style.setProperty('--at',pin.style.left)
  if(groupAt)pin.style.setProperty('--event-tone',groupAt[i].color)
  pin.style.height=i===person?'96%':'62%'
 }
 const locate=e=>{
  const bounds=time.getBoundingClientRect()
  const t=(e.clientX-bounds.left)/bounds.width
  return indices.reduce((nearest,i)=>Math.abs(stamps[i]-t)<Math.abs(stamps[nearest]-t)?i:nearest)
 }
 time.style.cursor='pointer'
 time.addEventListener('pointermove',e=>show(locate(e)))
 time.addEventListener('pointerleave',hide)
 time.addEventListener('click',e=>choose(locate(e)))
 const ends=el(body,'div','earth-limits')
 const start=Date.parse(data.exploration?.windowStart)
 const end=(band||Number.isFinite(start))&&Date.parse(data.exploration?.windowEnd)
 if(Number.isFinite(end)){
  for(const at of [Number.isFinite(start)?start:end-86400000,end]){
   if(at===end)el(ends,'span','','UTC')
   const value=new Date(at).toISOString()
   const label=el(ends,'time','',value.slice(5,16).replace('T',' '))
   label.dateTime=value
   label.title=value
  }
 }else for(const item of ['24 小时前','发生时刻','截至时点'])el(ends,'span','',item)
 function eventCatalogue(aside,grid){
  const top=el(aside,'div','event-grid-head')
  el(top,'b','','深度 × 震级')
  const reset=btn(top,'','全部 '+grid.all.indices.length,()=>grid.select(grid.all),'grid-all')
  named(reset,'查看全部 '+grid.all.indices.length+' 起地震')
  reset.disabled=band===grid.all
  const table=el(aside,'div','event-grid-matrix')
  table.setAttribute('role','group')
  table.setAttribute('aria-label','震源深度与震级分组，选择有记录的行或数字筛选，重复选择取消')
  for(const name of ['深度 km',...grid.bins.map(b=>'M '+b.label)])el(table,'span','threshold',name)
  const max=Math.max(1,...grid.cells.map(c=>c.indices.length))
  const entry=(g,spelling,label)=>{
   const n=g.indices.length
   const node=btn(table,spelling,label,()=>grid.select(g),'grid-'+g.id)
   node.style.setProperty('--pin',g.color)
   node.style.setProperty('--weight',n?Math.round(6+21*n/max)+'%':'4%')
   node.disabled=!n
   node.setAttribute('aria-pressed',String(g===band))
   named(node,g.label+'，'+g.hint+'，'+n+' 起')
   return node
  }
  for(const {depth,cells} of grid.groups){
   const label=entry(depth,'matrix-depth','')
   el(label,'i','earth-key').style.setProperty('--pin',depth.color)
   const range={shallow:'0–<70',middle:'70–<300',deep:'≥ 300',other:'其他'}[depth.id]
   el(label,'span','',range)
   for(const cell of cells)entry(cell,cell.strong?'focus-class':'',String(cell.indices.length))
  }
  const note=el(aside,'div','event-grid-focus')
  el(note,'b','','浅源强震 '+grid.focus.indices.length+' 起')
  el(note,'small','','0–<70 km · M ≥ 6')
  const list=el(aside,'div','event-items')
  // Keep the chosen event on screen after a card is resized. The map
  // has a 2:1 aspect ratio and each additional list row takes 30px.
  let pageSize
  const fit=()=>{
   const size=Math.max(5,Math.min(14,Math.round((root.clientWidth-150)/95)))
   if(size===pageSize)return
   pageSize=size
   list.replaceChildren()
   const head=el(list,'div','event-list-head')
   const n=indices.length,offset=size*Math.floor(indices.indexOf(person)/size)
   el(head,'strong','','最新事件')
   el(head,'span','',(offset+1)+'–'+Math.min(offset+size,n)+' / '+n)
   for(const [key,label,direction] of [['prev','‹',-1],['next','›',1]]){
    const index=offset+size*direction
    const go=btn(head,'',label,()=>choose(indices[index]),'grid-'+key)
    named(go,direction<0?'前一页事件':'后一页事件')
    go.disabled=index<0||index>=n
   }
   for(const i of indices.slice(offset,offset+size)){
    const item=btn(list,'event-item','',()=>choose(i),'event-'+i)
    item.setAttribute('aria-pressed',String(person===i))
    named(item,stamp(i))
    item.title=stamp(i)
    const magnitude=grid.magnitude[i]
    el(item,'strong','','M'+(Number.isInteger(magnitude)?magnitude.toFixed(1):String(magnitude)))
    el(item,'span','',d.series[i].name)
    const z=grid.depth[i]
    el(item,'small','',Number.isFinite(z)?(+z.toFixed(1))+' km':'缺测')
   }
  }
  fit()
  ctx.onResize(root,fit)
 }
 if(catalogue){
  eventCatalogue(el(root,'div','earth-detail'),catalogue)
 }else if(detail){
  const aside=el(root,'div','earth-detail')
  if(result){
   const verdict=el(aside,'div','earth-status',outcome(person)+' · '+result.rows.map(row=>
    row.a.name+' '+withUnit(row.a.values[person],row.a.unit)).join(' ／ '))
   verdict.dataset.hit=status(person)
  }
  detail(aside)
  if(band){
   const guide=el(aside,'details','earth-guide')
   const heading=el(guide,'summary','','深震与浅震有何不同？')
   heading.dataset.key='earth-guide'
   el(guide,'p','','在俯冲带，两块板块的接触面可以发生浅源地震。深源地震则发生在向下俯冲的板块内部。')
   el(guide,'p','','震级相同时，震源越深，地震波到震中地表的路程越长，震动通常越弱。')
   el(guide,'p','hint',(options.ceiling?'按指定上限筛选，恰好 '+options.ceiling+(options.strict?' km 计入较深一组。':' km 计入上限以内。'):'按 USGS 深度分组，70 和 300 km 计入较深一组。')+'仅凭震中与深度无法判断单次地震与海沟的关系。')
   const href='https://www.usgs.gov/faqs/what-depth-do-earthquakes-occur-what-significance-depth'
   const source=[...document.querySelectorAll('a[href]')].find(a=>a.getAttribute('href')===href)
   if(source){
    const read=source.cloneNode(false)
    read.textContent='USGS 深度说明 ↗'
    read.slot='source-link-depth'
    ctx.node.append(read)
    el(guide,'slot').name=read.slot
   }
  }
 }
}
