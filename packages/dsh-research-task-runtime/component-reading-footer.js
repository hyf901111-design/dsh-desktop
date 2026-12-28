// Display-only refinement for known host templates. Append after existing
// controls so saved interaction paths and the inert source model stay intact.
// Kept self-contained because the preview client serializes this function.
export function refineComponentReadingFooter(html){
 if(typeof html!=='string')return html;
 if(!html.includes('data-component-narrative-style')){
  let compact=html.replace(/(<section\s+data-component-body\s+style="[^"]*">)([^<]+)(<\/section>)/gu,(all,start,body,end)=>{
   const text=body.replace(/&(?:amp|lt|gt|quot|#39);/gu,'x').trim();
   const columns=Array.from(text,value=>/[\u3000-\uffef]/u.test(value)?2:1).reduce((total,width)=>total+width,0);
   if(columns<=160&&!/\n\s*\n/u.test(text))return all;
   return start+'<details data-component-narrative><summary>分析说明</summary><div>'+body+'</div></details>'+end;
  });
  if(/<body\b[^>]*\bdata-sherlock-market="table"/u.test(html)&&html.includes('class="market-table-wrap"')){
   const readout='<div class="terminal-table-readout" role="status"></div>';
   compact=compact.replace(readout,'<details data-component-narrative><summary>所选行详情</summary>'+readout+'</details>');
  }
  if(compact!==html){
   const style=`<style data-component-narrative-style>
   [data-component-body]:has([data-component-narrative]){margin-bottom:8px!important}
   [data-component-narrative]{color:var(--sherlock-muted);font:11px/18px var(--sherlock-font-sans,system-ui)}
   [data-component-narrative]>summary{display:flex;align-items:center;gap:7px;width:fit-content;min-height:24px;padding:2px 4px;cursor:pointer;list-style:none}
   [data-component-narrative]>summary::-webkit-details-marker{display:none}
   [data-component-narrative]>summary::before{content:"";width:5px;height:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg)}
   [data-component-narrative][open]>summary::before{transform:rotate(45deg)}
   [data-component-narrative]>summary:hover{color:var(--sherlock-text)}
   [data-component-narrative]>summary:focus-visible{outline:1px solid var(--sherlock-control-primary);outline-offset:1px}
   [data-component-narrative]>div{color:var(--sherlock-text);padding:6px 8px;max-height:160px;overflow:auto;background:var(--sherlock-surface-muted);border-radius:4px}
   [data-component-narrative]:has(>.terminal-table-readout:empty){display:none}
   </style>`;
   html=compact.includes('</head>')?compact.replace('</head>',style+'</head>'):style+compact;
  }
 }
 if(html.includes('data-component-reading-footer="v13"'))return html;
 const encoded=html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/)?.[1];
 if(!encoded||encoded.length>512000)return html;
 let model;try{model=JSON.parse(encoded);}catch{return html;}
 const data=model?.data;if(!data||data.version!==1)return html;
 const kpi=model.templateId==='kpi'&&model.version==='21z-kpi-20261001'&&data.type==='kpi'&&html.includes('EWORK_KPI_SOURCE_V1');
 const chart=model.version==='22a-20260930'&&data.type==='chart'&&model.templateId==='chart.'+data.variant&&html.includes('data-chart-template="'+data.variant+'"');
 const cartesian=chart&&html.includes('svg class="template-chart"');
 const relationship=chart&&['scatter','bubble'].includes(data.variant);
 const market=model.version==='21m-20260923-v1'&&data.type==='market'&&model.templateId==='market.'+data.variant&&html.includes('data-sherlock-market="'+data.variant+'"');
 // A table with a separate narrative is retained as type=table even when
 // rendered by the market table host. Keep its own source footer intact.
 const composedTable=model.version==='21m-20260923-v1'&&data.type==='table'&&model.templateId==='table'&&
  /<body\b[^>]*\bdata-sherlock-market="table"[^>]*\bdata-sherlock-design="21m-20260923-v1"/u.test(html)&&
  html.includes('class="market-table-wrap"')&&html.includes('class="terminal-table-toolbar"')&&html.includes('class="terminal-table-readout"');
 if(!kpi&&!chart&&!market&&!composedTable)return html;
 // Replace only our previous display layer. The original model and every
 // existing control remain in their original DOM positions for saved replay.
 html=html.replace(/<footer class="component-reading-footer"[^]*?<\/footer>/u,'').replace(/<style data-component-reading-footer="v(?:[1-9]|1[0-2])">[^]*?<\/style>/u,'').replace(/<script>\(function installReadingTabs\(\)[^]*?<\/script>/u,'');
 // Only real disclosure markup in verified host templates receives the new
 // default. Source JSON and executable strings must remain byte-for-byte intact.
 const compactKpi=kpi&&/<section class="indicator-grid (?:range-groups|compare-groups (?:conversion|earnings))"/u.test(html)
 html=html.replace(/<(script|style|textarea)\b[^>]*>[^]*?<\/\1\s*>|<details\b[^>]*>/giu,tag=>{
  if(!/^<details\b/i.test(tag))return tag;
  if(compactKpi&&/\sclass="indicator-tile"/u.test(tag))return tag;
  if(/\sdata-component-narrative\b|\sclass="market-methodology"/u.test(tag))return tag.replace(/\sopen(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=\s|>)/i,'');
  if(!/\sdata-workbench-default-open\s*=/i.test(tag))tag=tag.slice(0,-1)+' data-workbench-default-open="component-details-v1">';
  if(cartesian||relationship)return tag.replace(/\sopen(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=\s|>)/i,'');
  return /\sopen(?:\s|=|>)/i.test(tag)?tag:tag.slice(0,-1)+' open>';
 });
 if(kpi&&!compactKpi)html=html.replaceAll('current={version:1,open:[]}','current={version:1,open:tiles.map((_,i)=>i)}').replaceAll('current=valid(s)?s:{version:1,open:[]}','current=valid(s)?s:{version:1,open:tiles.map((_,i)=>i)}');
 html=html.replace(/(<summary\b[^>]*>)[▸▶►▼▾]\s*/gu,'$1');
 const text=value=>typeof value==='string'&&value.trim()&&value.length<=8000?value.trim():'';
 const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const link=value=>{try{const u=new URL(value);return typeof value==='string'&&value.length<=2048&&!/[\u0000-\u0020\u007f]/.test(value)&&['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}};
 const sourceRows=[...(Array.isArray(data.sources)?data.sources:[]),data.source].map(source=>{
  const name=text(source)||text(source?.name)||text(source?.label)||text(source?.title)||text(source?.provider),url=link(source?.url);
  return name?(url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>`:esc(name)):'';
 }).filter(Boolean);
 const rows=[['数据时点',text(data.asOf)],['统计区间',text(data.range)],['统计口径',text(data.note)],['补充说明',kpi&&text(data.subject).length>48?text(data.subject):'']].filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`);
 if(sourceRows.length)rows.push(`<div><dt>数据来源</dt><dd>${[...new Set(sourceRows)].join('<br>')}</dd></div>`);
 // Hide only metadata reproduced below. Never collapse chart legends,
 // selected-record readouts, per-metric missing states, or full data controls.
 const hidden=[...(kpi?['.indicator-asof','.indicator-footer']:[]),...(chart?['figure>figcaption']:[]),...(market?['body>footer.market-footer']:[])];
 const style=`<style data-component-reading-footer="v13">${hidden.map(selector=>selector+'{display:none!important}').join('')}
 body>.component-reading-footer:not(:has(.component-reading-tabs)){display:none!important}
 @layer ework-workbench{
  body[data-sherlock-template=kpi] .indicator-grid:not(.range-groups,.compare-groups) details.indicator-tile>summary>.indicator-label{padding-inline-start:16px!important}
 }
 body>.component-reading-footer>details{display:none!important}
 body>.component-reading-footer{box-sizing:border-box;display:block;clear:both;flex:none;margin:8px 0 0!important;padding:6px 0 2px!important;border:0;border-top:1px solid var(--sherlock-border,#8883);color:var(--sherlock-muted,#888);font:11px/18px var(--sherlock-font-sans,system-ui);text-align:left}
 .component-reading-footer details{margin:0!important;padding:0!important;border:0;background:transparent;font:inherit}
 .component-reading-footer summary{display:flex;align-items:center;gap:6px;min-height:26px;padding:2px 0!important;cursor:pointer;color:inherit;font:inherit}
 summary:not(.indicator-summary){list-style:none!important}
 summary:not(.indicator-summary)::-webkit-details-marker{display:none}
 .component-reading-footer summary:focus-visible{outline:1px solid var(--sherlock-control-primary);outline-offset:2px}
 body>.component-reading-footer{max-height:240px;overflow:auto}
 .component-reading-footer dl{margin:6px 0 0;padding:0;display:grid;gap:6px}
 .component-reading-footer dl>div{display:grid;grid-template-columns:5em minmax(0,1fr);gap:10px;align-items:start}
 .component-reading-footer dt,.component-reading-footer dd{margin:0;padding:0;font:inherit;min-width:0}
 .component-reading-footer dd{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--sherlock-text,#ddd)}
 .component-reading-footer a{color:var(--sherlock-link);text-underline-offset:3px}
 /* Flatten only the two host disclosures into one visual row. Original
    parents stay intact, preserving data controls and old interaction routes. */
 body[data-chart-template]:has(svg.template-chart) .chart-readout{display:flex;align-items:center;min-height:32px;padding:8px 10px;margin:12px 0 4px;line-height:18px;border-radius:4px;overflow-wrap:anywhere}
 body[data-chart-template]:has(svg.template-chart) .chart-readout-category{color:var(--sherlock-muted)}
 body[data-chart-template]:has(svg.template-chart) .chart-readout-series strong{font-weight:650}
 body[data-chart-template]:has(svg.template-chart) details table :is(th,td)[hidden]{display:none!important}
 body[data-component-reading-tabs]{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}
 body[data-component-reading-tabs]>figure{grid-row:1;grid-column:1}
 body[data-component-reading-tabs]>details,body[data-component-reading-tabs]>.component-reading-footer,body[data-component-reading-tabs]>.component-reading-footer>details{display:contents!important}
 body[data-component-reading-tabs]>.component-reading-footer>details{display:none!important}
 body[data-component-reading-tabs]>details>summary,body[data-component-reading-tabs]>.component-reading-footer>details>summary{display:none!important}
 .component-reading-tabs{grid-row:2;grid-column:1;display:flex;align-items:center;position:sticky;top:0;z-index:3;margin-top:12px;height:34px;background:var(--sherlock-surface);color:var(--sherlock-muted);font:11px/18px var(--sherlock-font-sans,system-ui)}
 .component-reading-tabs[hidden],.component-reading-tabs [hidden]{display:none!important}
 @layer ework-workbench{
 body .component-reading-tabs .component-reading-toggle{appearance:none;box-sizing:border-box;display:flex;align-items:center;gap:6px;height:28px!important;min-height:0!important;margin:0!important;padding:0 8px!important;border:1px solid var(--sherlock-border)!important;border-radius:6px!important;background:transparent!important;color:var(--sherlock-text)!important;font:inherit!important;white-space:nowrap;cursor:pointer}
 body .component-reading-tabs .component-reading-toggle:hover{background:var(--sherlock-surface-muted)!important}
 body .component-reading-tabs .component-reading-toggle:focus-visible{outline:1px solid var(--sherlock-control-primary)!important;outline-offset:1px!important}
 /* Replace the legacy market triangle rather than drawing a border around
    its glyph. A fixed icon box keeps the label and hit target stationary. */
 body summary:not(.indicator-summary)::before,body .component-reading-toggle::before{content:""!important;display:block!important;box-sizing:border-box;width:12px!important;height:12px!important;flex:0 0 12px!important;margin:0!important;padding:0!important;border:0!important;background:currentColor!important;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' fill='none' stroke='black' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/12px 12px no-repeat!important;transform:rotate(-90deg)!important;transform-origin:center!important}
 body details[open]>summary:not(.indicator-summary)::before,body .component-reading-toggle[aria-expanded=true]::before{transform:rotate(0deg)!important}
 }
 body[data-component-reading-tabs]>details>.data-scroll{grid-row:3;grid-column:1;min-width:0;max-width:100%;margin-top:8px}
 body[data-component-reading-tabs]:has(>[data-component-body])>[data-component-body]{grid-column:1;grid-row:1}
 body[data-component-reading-tabs]:has(>[data-component-body])>figure{grid-row:2}
 body[data-component-reading-tabs]:has(>[data-component-body]) .component-reading-tabs{grid-row:3}
 body[data-component-reading-tabs]:has(>[data-component-body])>details>.data-scroll{grid-row:4}
 body[data-component-reading-tabs]>details>.data-scroll[hidden]{display:none!important}
 @media(max-width:360px){.component-reading-footer dl>div{grid-template-columns:1fr;gap:1px}}
 </style>`;
 // Enhance the host table in place. Its renderer continues to own sorting,
 // pagination, search and selection. In particular, don't copy any source
 // data into executable HTML or replace cells referenced by saved actions.
 function installTableReader(){
  const pane=document.querySelector('body[data-sherlock-market="table"] .market-table-wrap')
  const toolbar=document.querySelector('.terminal-table-toolbar')
  const status=document.querySelector('.terminal-table-readout')
  const details=status?.closest('details'),summary=details?.querySelector('summary')
  const table=pane?.querySelector('table'),fields=[...(table?.querySelectorAll('thead th')??[])]
  if(!fields.length||!summary||!toolbar||toolbar.querySelector('.table-move')||typeof ResizeObserver!=='function')return
  const child=(parent,tag,text)=>{
   const element=document.createElement(tag)
   if(text!==undefined)element.textContent=text
   parent.append(element)
   return element
  }
  // A long source note can be taller than every data row combined.
  // Keep qualifiers visible. For strictly plain, matching host text only,
  // group the methodology with its existing expandable analysis. Move
  // the actual text so the copy, disclosure and refresh paths stay intact.
  const groupNote=document.currentScript?.dataset.readingNote
  if(groupNote){
   const narrative=document.querySelector('body > [data-component-body] > details[data-component-narrative]')
   const content=narrative?.querySelector(':scope > div')
   const title=narrative?.querySelector(':scope > summary')
   const footer=document.querySelector('body > footer.market-footer')
   const note=footer?.firstElementChild
   if(content&&title?.textContent==='分析说明'&&note?.matches('span')&&!note.childElementCount&&
      note.textContent.trim()===groupNote&&footer.textContent.trim()===groupNote&&
      [...footer.children].slice(1).every(el=>el.tagName==='SPAN'&&!el.childNodes.length)){
    title.textContent='分析与口径'
    note.setAttribute('data-reading-method','')
    content.append(note)
    footer.setAttribute('data-method-grouped','')
   }
  }
  // Compare the same measure across countries (WDI) or places (hourly
  // forecasts). Use the typed source and verify the rendered values.
  // Never infer measurements from a numeric-looking cell alone.
  let fitBars
  function annualBars(data,records){
   if(data.columns[0]!=='年份'||fields.length<3||fields.length>13||records.length<2||
      records.length>100||data.sources?.length!==1)return
   const source=/^https:\/\/api\.worldbank\.org\/v2\/country\/([A-Z;]+)\/indicator\/[A-Z0-9.]+\?/u.exec(data.sources[0]?.url)
   const units=data.columns.slice(1).map(label=>/（([^（）]+)）$/u.exec(label)?.[1])
   if(!source||source[1].split(';').length!==units.length||!units[0]||units.some(u=>u!==units[0]))return
   const cells=[]
   for(const [j,r] of records.entries()){
    const row=data.rows[j]
    if(!Array.isArray(row)||row.length!==fields.length||!/^\d{4}$/u.test(row[0])||
       r.cells[0]?.textContent!==String(row[0]))return
    for(let i=1;i<fields.length;i++){
     const value=row[i],td=r.cells[i]
     if(value==='来源缺失')continue
     if(!Number.isFinite(value)||!td||td.childElementCount||td.textContent!==String(value))return
     cells.push({td,value})
    }
   }
   // The country and its unit form one sort key. Keep its full label
   // in the DOM and on the button, even when the unit takes a second line.
   const buttons=fields.slice(1).map(th=>th.querySelector('button[data-column]'))
   if(buttons.every((b,i)=>b&&!b.childElementCount&&b.textContent===data.columns[i+1])){
    const suffix='（'+units[0]+'）'
    for(const b of buttons){
     const label=b.textContent
     b.replaceChildren()
     const name=child(b,'span',label.slice(0,-suffix.length))
     const unit=child(name,'span')
     unit.className='annual-unit'
     child(unit,'span','（')
     unit.append(units[0])
     child(unit,'span','）')
     b.title=label
    }
    table.setAttribute('data-annual-columns',units[0])
   }
   return valueBars(cells,false)
  }
  function hourBars(data,records,q){
   if(q.fields.length!==1||q.labels.length>8||records.length<2||records.length>192)return
   const field=q.fields[0],cells=[]
   for(const [j,r] of records.entries()){
    const row=data.rows[j]
    if(!Array.isArray(row)||row.length!==fields.length||r.cells[0]?.textContent!==row[0])return
    for(const i of field.fields){
     const value=row[i],td=r.cells[i]
     if(!Number.isFinite(value)||!td||td.childElementCount||td.textContent!==String(value))return
     cells.push({td,value})
    }
   }
   if(!cells.length||field.name!=='气温'&&cells.some(c=>c.value<0))return
   if(fields.length===3)table.setAttribute('data-paired-hours','')
   if(cells.every(c=>c.value===cells[0].value)){
    const name=field.name==='下一小时降水量'?'降水':field.name
    const label=child(toolbar,'span','全表'+name+'均为 '+cells[0].value+' '+field.unit)
    label.className='table-uniform'
    label.hidden=true
    return ()=>{label.hidden=pane.clientWidth<296||pane.scrollWidth>pane.clientWidth+2}
   }
   const sizes=valueBars(cells,true)
   if(field.name!=='下一小时降水量')return sizes
   // Use the actual rendered records. Sort and paging can move them.
   const wet=new Set(cells.filter(c=>c.value>0).map(c=>c.td.parentElement))
   if(!wet.size||wet.size>records.length/2)return sizes
   const jump=child(toolbar,'button','降水 > 0 · '+wet.size+' 行')
   toolbar.querySelector('[data-market-count]')?.after(jump)
   jump.className='table-wet'
   jump.type='button'
   jump.hidden=true
   jump.title='至少一个地点下一小时降水量大于 0 mm，按当前排序定位下一条'
   jump.setAttribute('aria-label',jump.textContent+'，定位下一个有降水的时段')
   jump.addEventListener('click',()=>{
    if(filter?.value.trim())return
    const rows=Array.from(table.tBodies[0].rows)
    const current=rows.findIndex(r=>r.getAttribute('aria-selected')==='true')
    const target=rows.find((r,i)=>i>current&&wet.has(r))??rows.find(r=>wet.has(r))
    if(!target)return
    if(target.hidden){
     const pager=pane.nextElementSibling
     const [size,page]=pager?.matches('.terminal-table-pagination')?pager.querySelectorAll('select'):[]
     if(!size||!page)return
     const next=String(Math.floor(rows.indexOf(target)/Number(size.value)))
     if(![...page.options].some(o=>o.value===next))return
     page.value=next
     page.dispatchEvent(new Event('change',{bubbles:true}))
     if(target.hidden)return
    }
    target.click()
    const top=target.getBoundingClientRect().top-pane.getBoundingClientRect().top
    const head=table.tHead.offsetHeight
    if(top<head||top+target.offsetHeight>pane.clientHeight)
     pane.scrollTop+=top-head-Math.floor((pane.clientHeight-head-target.offsetHeight)/2)
   })
   return ()=>{
    sizes?.()
    jump.hidden=!!filter?.value.trim()||pane.clientWidth<284||pane.scrollWidth>pane.clientWidth+2
   }
  }
  function valueBars(cells,hourly){
   const values=cells.map(c=>c.value)
   const low=Math.min(0,...values),high=Math.max(0,...values),range=high-low
   if(new Set(values).size<2||!Number.isFinite(range)||range<=0)return
   const pos=v=>100*((v-low)/range)+'%'
   table.toggleAttribute('data-bar-two-sides',low<0&&high>0)
   table.style.setProperty('--bar-origin',pos(0))
   for(const {td,value} of cells){
    td.style.setProperty('--bar-end',pos(value))
    if(!hourly||value!==0||low<0)td.dataset[hourly?'hourValue':'wdiValue']=value<0?'negative':'positive'
   }
   const toggle=child(toolbar,'button')
   toggle.className='data-bars'
   toggle.type='button'
   toggle.title=hourly?'同一指标共用零点与刻度，按所有时刻绘制，筛选不改变刻度':'各国共用零点与刻度，按全部年份的原数绘制，筛选不改变刻度'
   toggle.hidden=true
   let enabled=true
   const display=()=>{
    toggle.textContent=enabled?'隐藏数据条':'显示数据条'
    table.toggleAttribute('data-show-bars',enabled&&!toggle.hidden)
   }
   toggle.addEventListener('click',()=>{enabled=!enabled;display()})
   return ()=>{
    const width=Math.min(...fields.slice(1).map(th=>th.offsetWidth))
    const rounded=table.hasAttribute('data-table-rounded')
    const digits=Math.max(...cells.map(({td,value})=>(rounded&&td.dataset.shortNumber||String(value)).length))
    const font=parseFloat(getComputedStyle(cells[0].td).fontSize)
    const reserve=Math.ceil(font*.67*digits)+19
    // Empty cell space only. Never squeeze the digits, change the table's
    // column widths or add a bar to a page of horizontally scrolled fields.
    const size=Math.min(hourly?302:184,width-reserve-19)
    const show=pane.clientWidth>=(hourly?360:490)&&size>=48&&pane.scrollWidth<=pane.clientWidth+2&&
     !pane.hasAttribute('data-reader-sets')
    if(show){
     table.style.setProperty('--bar-width',size+'px')
     table.style.setProperty('--bar-space',reserve+'px')
    }
    if(show===toggle.hidden){toggle.hidden=!show;display()}
   }
  }
  // Associate separators with the field itself, so column paging, sorting
  // and resizing do not move the rule onto an unrelated value.
  const gridRows=table.tBodies[0]?.rows
  const boundary=(i,kind)=>{
   if(i<1||i>=fields.length||!gridRows||gridRows.length>2000)return
   fields[i].dataset.readingGroup=kind
   for(const row of gridRows){
    if(row.cells.length===fields.length)row.cells[i].dataset.readingGroup=kind
   }
  }
  // One time axis, potentially several cities. Keep labels, values and
  // date keys intact. Split the city and its measurement only when both
  // the saved schema and all the rendered columns agree.
  function hourHeadings(data,records){
   const q=data.exploration
   if(q?.clock!==0||q.locationClock||!['北京时间','UTC'].includes(q.zone)||
      !Array.isArray(q.labels)||!Array.isArray(q.fields)||!q.fields.length||
      table.hasAttribute('data-forecast-table')||table.querySelector('colgroup')||
      data.columns[0]!=='预报有效时间（'+q.zone+'）'||data.columns.length!==1+q.fields.length*q.labels.length)return
   const titles=[],units={气温:'°C',风速:'m/s',下一小时降水量:'mm'}
   for(const field of q.fields){
    if(!field||!Object.hasOwn(units,field.name)||units[field.name]!==field.unit||
      !Array.isArray(field.fields)||field.fields.length!==q.labels.length)return
    for(const [k,i] of field.fields.entries()){
     const place=q.labels[k]
     if(!Number.isInteger(i)||i<=0||i>=fields.length||titles[i]||!place||
       data.columns[i]!==place+' '+field.name+'（'+field.unit+'）')return
     titles[i]=[place,(field.name==='下一小时降水量'?'下小时降水':field.name)+' '+field.unit]
    }
   }
   const years=new Set()
   for(const row of records){
    const date=row.cells[0]
    if(!date||date.childElementCount||!/^\d{4}-\d\d-\d\d \d\d:\d\d$/u.test(date.textContent))return
    years.add(date.textContent.slice(0,4))
   }
   const common=years.size===1
   titles[0]=[q.zone,common?[...years][0]+' 年':'日期与时刻']
   const buttons=fields.map(h=>h.querySelector('button[data-column]'))
   if(!buttons.every((b,i)=>b&&!b.childElementCount&&b.textContent===data.columns[i]))return
   for(const [i,b] of buttons.entries()){
    const label=b.textContent
    b.replaceChildren()
    child(b,'span',label).className='hour-label'
    b.title=label
    if(!b.hasAttribute('aria-label'))b.setAttribute('aria-label',label)
    const brief=child(b,'span')
    brief.className='hour-mark'
    brief.dataset.place=titles[i][0]
    brief.dataset.field=titles[i][1]
    brief.setAttribute('aria-hidden','true')
   }
   for(const row of records){
    const cell=row.cells[0],date=cell.textContent
    cell.title=date
    cell.replaceChildren()
    if(common)child(cell,'span',date.slice(0,5)).className='hour-year'
    child(cell,'span',date.slice(common?5:0,10)).className='hour-day'
    child(cell,'span',date.slice(10)).className='hour-time'
   }
   // The time key and each city's measurements form separate groups.
   // Only mark the first field in contiguous runs of the same place.
   for(let i=1;i<titles.length;i++){
    if(i===1||titles[i][0]!==titles[i-1][0])boundary(i,'measure')
   }
   table.setAttribute('data-hour-cities','')
   return hourBars(data,records,q)
  }
  // Round only genuine numeric cells in the retained typed table. Text in
  // the original cell stays exact for sorting, search and row inspection.
  // Leave different values distinguishable or keep the whole column exact.
  function precision(){
   const script=document.getElementById('sherlock-template-data')
   let data
   try{data=JSON.parse(script?.textContent).data}catch{return}
   if(!(data?.type==='table'||data?.type==='market'&&data.variant==='table')||!Array.isArray(data.rows)||
      !Array.isArray(data.columns)||data.columns.length!==fields.length)return
   const records=[...table.querySelectorAll('tbody tr')]
   if(!records.length||records.length!==data.rows.length||records.length*fields.length>20000)return
   if(table.hasAttribute('data-forecast-table'))boundary(2,'measure')
   fitBars=hourHeadings(data,records)??annualBars(data,records)
   const changes=[]
   for(let i=1;i<fields.length;i++){
    if(/代码|编号|序号|排名|日期|^id$/iu.test(data.columns[i]))continue
    const cells=records.map((r,j)=>({td:r.cells[i],v:data.rows[j]?.[i]})).filter(c=>Number.isFinite(c.v))
    if(!cells.length||cells.some(({td,v})=>!td||td.childElementCount||td.textContent!==String(v))||
        !cells.some(({v})=>/\.\d{6,}$/u.test(String(v))))continue
    const values=[...new Set(cells.map(c=>c.v))]
    const start=/汇率|单价|价格|净值|兑/u.test(data.columns[i])?4:2
    for(let digits=start;digits<=6;digits++){
     if(values.some(n=>Math.abs(n)>=1e12||n!==0&&Math.abs(n)<10**(-digits)))continue
     const labels=new Map(values.map(n=>[n,n.toFixed(digits)]))
     if(new Set(labels.values()).size!==values.length)continue
     if(!cells.some(({v})=>labels.get(v).length<String(v).length))break
     for(const {td,v} of cells)changes.push([td,labels.get(v)])
     break
    }
   }
   if(!changes.length)return
   for(const [td,short] of changes){
    const span=document.createElement('span')
    span.className='table-exact'
    span.append(...td.childNodes)
    td.append(span)
    td.dataset.shortNumber=short
    td.title='原数 '+td.textContent
   }
   const toggle=child(toolbar,'button')
   toggle.className='table-precision'
   toggle.type='button'
   const display=exact=>{
    table.toggleAttribute('data-table-rounded',!exact)
    const mode=exact?'约数':'原数'
    toggle.replaceChildren()
    child(toggle,'span','显示')
    toggle.append(mode)
    toggle.setAttribute('aria-label','显示'+mode)
    toggle.title=exact?'保留不同值的区分，缩短小数':'当前显示约数，点此查看原始精度'
    for(const [td,short] of changes){
     if(exact)td.removeAttribute('aria-label')
     else td.setAttribute('aria-label','约 '+short+'，'+td.title)
    }
   }
   display(false)
   toggle.addEventListener('click',()=>display(table.hasAttribute('data-table-rounded')))
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',precision,{once:true})
  else precision()
  // Permit a line break between owner and project without adding
  // spacing to the identifier used in search and row inspection.
  for(const link of table.querySelectorAll('td:first-child>a[href^="https://github.com/"]')){
   if(link.childNodes.length!==1||link.firstChild.nodeType!==3)continue
   const path=link.textContent
   if(/^[\w.-]+\/[\w.-]+$/u.test(path)){
    const project=link.firstChild.splitText(path.indexOf('/')+1)
    link.insertBefore(document.createElement('wbr'),project)
   }
  }
  // Keep seconds and fractional seconds in the raw data and search
  // value. A markup-only break lets an ISO timestamp use two lines.
  for(const cell of table.querySelectorAll('tbody td:not(:first-child)')){
   if(!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z?$/u.test(cell.textContent))continue
   if(cell.textContent[10]==='T'&&cell.childNodes.length===1&&cell.firstChild.nodeType===3){
    const tail=cell.firstChild.splitText(11)
    cell.insertBefore(document.createElement('wbr'),tail)
   }
   cell.setAttribute('data-reading-time','')
   fields[cell.cellIndex]?.toggleAttribute('data-reading-time',true)
  }
  const controls=child(toolbar,'span')
  controls.className='table-move'
  controls.hidden=true
  // Allocate the scrollable area in whole columns. Keep the browser's
  // natural minimums, including actual digits, units and sort affordances.
  // Respect manual widths and renderer colgroups. Long names can wrap.
  // Keep wide prose available in the row inspector without stretching
  // each row to the height of an offscreen abstract.
  const filter=toolbar.querySelector('input[data-market-search]')
  const defaultLabel=filter?.placeholder
  // A package name or metric can be longer than all its values. Let
  // the header wrap without compressing even the longest signed figure.
  // Count separators rendered by the reader, including hidden pages.
  const numericFits=(i,room)=>{
   const list=Array.from(table.tBodies[0]?.rows??[],r=>r.cells[i])
   if(!list.length||list.length>2000||list.some(c=>!c))return false
   const td=list.find(c=>!c.parentElement.hidden)??list[0]
   const style=getComputedStyle(td)
   const space=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+4
   const context=document.createElement('canvas').getContext('2d')
   if(!context||!Number.isFinite(space)||room<64)return false
   context.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily
   const seen=new Set()
   for(const cell of list){
    const raw=cell.textContent.trim()
    if(!/^(?:[+−-]?[\d,]+(?:\.\d+)?%?|—|缺测|未披露)$/u.test(raw))return false
    const label=(cell.querySelector('.filing-triad')?raw.replace(/\B(?=(\d{3})+(?!\d))/gu,','):raw)+(cell.dataset.filingPad||'')
    const size=label.replace(/\d/gu,'8')
    if(!seen.has(size)&&context.measureText(size).width+space>room)return false
    seen.add(size)
   }
   return true
  }
  let slices=[],fittedWidth=-1,fits=false
  const fitColumns=()=>{
   const width=pane.clientWidth
   // Sorting affordances and font metrics can arrive after a width
   // change. Recheck an unpaged table if it no longer fits the pane.
   if(!width||width===fittedWidth&&(!fits||table.scrollWidth<=width+1))return
   fits=false
   const old=slices.find(s=>s.start<=pane.scrollLeft+1&&s.end>pane.scrollLeft+1)
   fittedWidth=width
   slices=[]
   pane.removeAttribute('data-reader-sets')
   pane.removeAttribute('data-reader-dual')
   pane.removeAttribute('data-reader-compact')
   pane.removeAttribute('data-reader-hours')
   pane.removeAttribute('data-reader-annual')
   pane.removeAttribute('data-reader-places')
   const forecast=table.hasAttribute('data-forecast-table')
   if(width<176||fields.length<3||fields.length>32||
      table.querySelector('colgroup'))return
   // The column handles mirror body padding into header variables. On
   // a resize they can still carry the compact insets of the previous
   // width. Measure the actual unpaged cells before reserving space
   // for the sort arrows, otherwise a two-character year can wrap.
   const first=table.tBodies[0]?.querySelector('tr:not([hidden])')
   if(table.hasAttribute('data-workbench-table-columns')&&first?.cells.length===fields.length){
    const insets=Array.from(first.cells,cell=>{
     const style=getComputedStyle(cell)
     return [style.paddingLeft,style.paddingRight]
    })
    fields.forEach((h,i)=>{
     h.style.setProperty('--workbench-column-padding-left',insets[i][0])
     h.style.setProperty('--workbench-column-padding-right',insets[i][1])
    })
   }
   if(table.scrollWidth<=width+1){fits=true;return}
   // Try the narrower headings before splitting the comparison into
   // pages. The data cells still set a floor in either precision mode.
   if(table.hasAttribute('data-annual-columns')){
    pane.setAttribute('data-reader-annual','')
    if(table.scrollWidth<=width+1){fits=true;return}
   }
   if(table.hasAttribute('data-hour-cities')){
    pane.setAttribute('data-reader-hours','')
    if(table.scrollWidth<=width+1)return
   }
   if(!forecast&&(hasSymbols||table.scrollWidth-width<=fields.length*6)){
    pane.setAttribute('data-reader-compact','')
    if(table.scrollWidth<=width+1)return
   }
   pane.toggleAttribute('data-reader-frozen',fields[0].offsetWidth<width*.42)
   const scale=pane.getBoundingClientRect().width/pane.offsetWidth||1
   const widths=fields.map(el=>Math.ceil(el.getBoundingClientRect().width/scale))
   if(widths.some(w=>!w))return
   let key=Math.min(widths[0],Math.round(width*.4))
   // Reserve a pair of coordinates on one page. When a place name
   // wraps, a date and time can use those same two lines.
   const latitude=headings.findIndex(h=>/^纬度|^latitude\b/iu.test(h))
   const coordinates=latitude>0&&/^(?:经度|longitude\b)/iu.test(headings[latitude+1])
   const places=coordinates&&latitude>2&&!!first?.cells[0]?.querySelector('a')
   pane.toggleAttribute('data-reader-places',places)
   if(places&&widths[0]>key){
    // Grow the label into unused space without displacing a pair that
    // already fits, or obscuring the identifier beside a wrapped time.
    const pairs=[widths[1]+widths[2],widths[latitude]+widths[latitude+1]]
    const raw=fields.findIndex((field,i)=>i>latitude+2&&field.hasAttribute('data-reading-time'))
    if(raw>0)pairs.push(widths[raw-1]+110)
    const keep=Math.max(Math.min(118,width-key),...pairs.filter(n=>n<=width-key))
    const budget=Math.min(widths[0],Math.floor(width*.54),width-keep)
    if(budget>key){
     key=budget
     // A fully visible single-line time is preferable whenever possible.
     if(width-key<widths[latitude-1]+widths[latitude]||width-key<widths.at(-1)+widths.at(-2))
      for(let i=1;i<fields.length;i++){
       if(fields[i].hasAttribute('data-reading-time'))widths[i]=Math.min(widths[i],i<latitude?104:110)
      }
    }
   }
   // A reporting year distinguishes the same company across filings.
   // Keep the real sortable year column when every other field can
   // still fit in full. Narrow cards repeat the year below the name.
   const dual=periodColumn()===1&&key+widths[1]+Math.max(...widths.slice(2))<=width
   const fixed=key+(dual?widths[1]:0)
   const room=width-fixed
   for(let i=1;i<fields.length;i++){
    if(widths[i]<=room)continue
    if(fields[i].dataset.columnAlign==='right'&&!numericFits(i,room))return
    widths[i]=room
   }
   if(narratives){
    // Preview prose shares space with adjacent fields. Do not size an
    // entire horizontal page around a long, ellipsized cell.
    for(let i=1;i<fields.length;i++){
     if(!fields[i].hasAttribute('data-reading-prose'))continue
     const preview=/标题|题名|论文|title/iu.test(headings[i])?190:144
     widths[i]=Math.min(widths[i],Math.max(preview,Math.min(254,Math.ceil(room*.39))))
    }
   }
   // Arrange contiguous groups in source order. Minimize turns first,
   // then share spare width across pages so that a final value does
   // not expand to fill an otherwise empty card.
   const keepPair=coordinates&&widths[latitude]+widths[latitude+1]<=room
   const firstPair=places&&widths.slice(1,latitude+2).reduce((a,b)=>a+b,0)<=room
   const last=fields.length
   const best=Array(last+1)
   best[last]={pages:0,cost:0}
   for(let from=last-1;from>0;from--){
    let used=0
    for(let end=from+1;end<=last;end++){
     used+=widths[end-1]
     if(used>room)break
     if(keepPair&&end===latitude+1)continue
     // With the same number of turns, prefer the coordinates on the
     // first page if both can follow the event time.
     const split=firstPair&&from===1&&end<=latitude
     const pages=1+best[end].pages,cost=(room-used)**2+best[end].cost+(split?room**2:0)
     if(!best[from]||pages<best[from].pages||pages===best[from].pages&&cost<best[from].cost)
      best[from]={pages,cost,end}
    }
   }
   const sizes=dual?[key,widths[1]]:[key]
   for(let i=sizes.length;i<last;){
    const from=i
    let used=0
    // Keep forecast clocks together, followed by the hourly readings.
    const end=forecast&&i===1&&last>3&&widths.slice(2).reduce((a,b)=>a+b,0)<=room?2:best[i].end
    while(i<end)used+=widths[i++]
    const extra=room-used,count=i-from
    for(let j=from;j<i;j++)sizes.push(widths[j]+Math.floor(extra/count)+(j-from<extra%count?1:0))
    const start=room*slices.length
    slices.push({start,end:start+room,from,to:i-1})
   }
   // After shortening a narrative or wrapping a long numeric header a
   // single page may now fit. Apply its widths as well. Dropping the
   // only slice here would restore the overflowing, unpaged table.
   if(!slices.length)return
   fields.forEach((el,i)=>{
    el.style.setProperty('--reader-field-width',sizes[i]+'px')
    el.toggleAttribute('data-reader-stop',slices.some(s=>s.from===i))
    el.querySelector('[data-workbench-column-resize]')?.setAttribute('aria-valuenow',String(sizes[i]))
   })
   pane.style.setProperty('--reader-key-width',key+'px')
   pane.toggleAttribute('data-reader-dual',dual)
   pane.style.setProperty('--reader-first-width',fixed+'px')
   pane.style.setProperty('--reader-table-width',(fixed+room*slices.length)+'px')
   pane.setAttribute('data-reader-sets','')
   if(slices.length===1)slices=[]
   if(old)pane.scrollLeft=slices.find(s=>s.from<=old.from&&old.from<=s.to)?.start??0
  }
  const navigate=direction=>{
   if(slices.length){
    const target=direction>0?slices.find(s=>s.start>pane.scrollLeft+2):slices.findLast(s=>s.start<pane.scrollLeft-2)
    if(target)pane.scrollLeft=target.start
    return
   }
   const edge=Math.max(0,pane.scrollWidth-pane.clientWidth)
   const pinned=pane.hasAttribute('data-reader-frozen')?fields[0].offsetWidth:0
   const page=Math.max(48,pane.clientWidth-pinned-8)
   const pos=pane.scrollLeft+page*direction
   const x=pane.getBoundingClientRect().left
   const offsets=fields.slice(pinned?1:0).map(el=>el.getBoundingClientRect().left-x+pane.scrollLeft-pinned)
   const aligned=direction>0?offsets.filter(v=>v<=pos&&v>pane.scrollLeft+6).at(-1):offsets.find(v=>v>=pos&&v<pane.scrollLeft-6)
   pane.scrollLeft=Math.max(0,Math.min(edge,pos>=edge||pos<=0?pos:aligned??pos))
  }
  const button=(direction,label)=>{
   const b=child(controls,'button')
   b.type='button';b.title=label;b.setAttribute('aria-label',label)
   b.addEventListener('click',()=>navigate(direction))
   return b
  }
  const prev=button(-1,'查看左侧列'),next=button(1,'查看右侧列')
  const readColumns=child(controls,'span')
  readColumns.className='table-visible-columns'
  readColumns.setAttribute('role','status')
  readColumns.setAttribute('aria-atomic','true')
  const columnText=readColumns.appendChild(document.createTextNode(''))
  // Tabbing to an offscreen sort button should reveal the whole
  // corresponding group without moving the sticky identifier.
  table.addEventListener('focusin',event=>{
   const field=event.target.closest('th')
   if(!field||!slices.length)return
   const i=fields.indexOf(field),slice=slices.find(s=>s.from<=i&&i<=s.to)
   if(slice)pane.scrollLeft=slice.start
  })
  table.addEventListener('keydown',event=>{
   if(controls.hidden||event.target.tagName!=='TR'||event.altKey||event.ctrlKey||event.metaKey||
      !['ArrowRight','ArrowLeft'].includes(event.key))return
   event.preventDefault()
   navigate(event.key==='ArrowRight'?1:-1)
  })
  const label=child(summary,'span')
  label.className='table-reading-key'
  // A rank or trading date alone is ambiguous when multiple instruments
  // share a day. Keep the identifier visible while moving across columns.
  const headings=fields.map(field=>field.textContent.trim())
  // Long narrative fields can make a row as tall as the panel even
  // when the field itself is outside the visible column group. Bound
  // the preview, never the text used by search, sorting or the inspector.
  const records=table.tBodies[0]?.rows
  const proseColumns=[]
  let narratives=false
  if(records?.length>=1&&records.length<=2000&&!table.querySelector('colgroup')&&
     !table.hasAttribute('data-forecast-table')){
   const all=Array.from(records)
   const summaryField=/(?:简介|摘要|描述|abstract|description)$/iu
   const prose=/^(?:(?:文章|论文|研究|报道|新闻|文献|报告|公告|项目)?(?:标题|题名|摘要|描述|简介)|(?:本批上线)?论文|发表载体|期刊名称|(?:同论文)?合作者|合作作者|abstract|(?:paper |article )?title|description|co.?authors?|journal|venue)$/iu
   for(let i=1;i<headings.length;i++){
    const cells=all.map(row=>row.cells[i])
    if(cells.some(c=>!c))continue
    if(/^(?:论文链接|原文链接|doi(?:链接)?|paper link)$/iu.test(headings[i])){
     for(const cell of cells){
      const anchor=cell.querySelector(':scope>a:only-child')
      if(!anchor||anchor.textContent!==anchor.getAttribute('href'))continue
      const doi=/^https:\/\/doi\.org\/10\.\d{4,9}\/[^\s]+$/iu.test(anchor.textContent)
      const article=/^https:\/\/www\.sciencedirect\.com\/science\/article\/pii\/[A-Z0-9]+$/iu.test(anchor.textContent)
      if(!doi&&!article)continue
      anchor.title=anchor.textContent
      anchor.dataset.readingLink=doi?'DOI':document.documentElement.lang.startsWith('en')?'Article':'原文'
     }
     continue
    }
    if((all.length<4&&!summaryField.test(headings[i]))||!prose.test(headings[i])||cells.some(c=>c.childElementCount||c.dataset.numeric==='true'))continue
    if(cells.filter(c=>c.textContent.replace(/[^\x00-\x7f]/gu,'xx').length>38).length<Math.min(summaryField.test(headings[i])?1:2,all.length))continue
    narratives=true
    proseColumns.push(i)
    fields[i].setAttribute('data-reading-prose','')
    for(const cell of cells){
     if(!cell.textContent.trim())continue
     const clip=document.createElement('span')
     clip.setAttribute('data-reading-clip','')
     clip.title=cell.textContent
     clip.append(...cell.childNodes)
     cell.append(clip)
    }
   }
   if(narratives){
    const pager=pane.nextElementSibling
    const [size,page]=pager?.matches('.terminal-table-pagination')?pager.querySelectorAll('select'):[]
    if(size?.value==='20'&&page?.value==='0'&&!filter?.value&&!table.querySelector('th[aria-sort]')&&
       size.querySelector('option[value="10"]')){
     size.value='10'
     size.dispatchEvent(new Event('change'))
    }
   }
  }
  const identify=/^(?:排名|名次|序号|交易日|日期|报告期|rank|date|#)$/iu.test(headings[0])
  const name=identify?headings.findIndex(s=>/^(?:公司|证券|基金|企业|股票|产品|资产)?(?:名称|简称|全称|名字|name)$/iu.test(s)):-1
  const symbol=identify?headings.findIndex(s=>/^(?:(?:证券|基金|股票|产品)?代码|symbol|ticker)$/iu.test(s)):-1
  const subjectColumn=narratives&&/^(?:年度?|年份|year)$/iu.test(headings[0])?
   headings.findIndex(h=>/^(?:论文|标题|题名|(?:article |paper )?title)$/iu.test(h)):-1
  const identity=name>0?name:symbol>0?symbol:subjectColumn
  // Use the visible rows after each filter/sort/page change. A group
  // must remain contiguous. Never imply a period when dates interleave.
  const datesFirst=/^(?:交易日|日期|报告期|date)$/iu.test(headings[0])
  // Repeated dates identify a session but not the instrument. Retain
  // the current row's short code once both code and name have scrolled
  // away. Leave the source strings untouched for the renderer.
  const hasSymbols=datesFirst&&symbol>0&&(()=>{
   const rows=Array.from(table.tBodies[0]?.rows??[])
   if(rows.length<2||rows.length>2000)return false
   const days=new Map()
   let shared=false
   for(const row of rows){
    const day=row.cells[0]?.textContent.trim(),code=row.cells[symbol]?.textContent.trim()
    if(!/^\d{4}-\d\d-\d\d$/u.test(day)||!/^[-A-Z0-9._]{1,10}$/iu.test(code))return false
    if(days.has(day)&&days.get(day)!==code)shared=true
    days.set(day,code)
   }
   if(shared)for(const row of rows)row.cells[0].dataset.readingCode=row.cells[symbol].textContent.trim()
   return shared
  })()
  if(hasSymbols){
   const rows=Array.from(table.tBodies[0].rows)
   const firstPrice=headings.findIndex(h=>/^(?:开盘|收盘|最高|最低)价|^(?:open|close|high|low)\b/iu.test(h))
   const activity=headings.findIndex(h=>/^成交[量额]|^(?:volume|turnover)\b/iu.test(h))
   // Mark the groups on the cells, not by viewport position. They follow
   // horizontal paging, manually adjusted widths and the original sort.
   if(firstPrice>Math.max(symbol,name)&&activity>firstPrice){
    for(const i of [firstPrice,activity]){
     fields[i].setAttribute('data-reading-measure','')
     for(const row of rows)row.cells[i]?.setAttribute('data-reading-measure','')
    }
   }
   // Start at a whole number of sessions for a regular, contiguous
   // security panel. Never rewrite the user's sort, filter or page size.
   // Install on the reader so boards saved with older tables benefit too.
   const pager=pane.nextElementSibling
   const [size,page]=pager?.matches('.terminal-table-pagination')?pager.querySelectorAll('select'):[]
   if(size?.value==='20'&&page?.value==='0'&&!filter?.value&&!table.querySelector('th[aria-sort]')){
    const days=rows.map(r=>r.cells[0].textContent.trim())
    const count=days.findIndex(d=>d!==days[0])
    const limit=Math.floor(20/count)*count
    if(count>1&&limit>=15&&limit<20&&rows.length%count===0&&new Set(days).size===rows.length/count&&
       days.every((d,i)=>d===days[i-i%count])){
     const option=size.selectedOptions[0].cloneNode(true)
     option.textContent=option.textContent.replace('20',String(limit))
     option.value=String(limit)
     size.insertBefore(option,size.selectedOptions[0])
     size.value=option.value
     size.dispatchEvent(new Event('change'))
    }
   }
  }
  // Separate a run of raw amounts from ratios and disclosure metadata.
  if(hasSymbols){
   boundary(symbol,'key')
   boundary(name,'caption')
  }else if(fields.length>=6&&/^(?:公司|企业|证券|名称|简称|股票|股票名称|证券简称|公司名称)$/u.test(headings[0])){
   const normalized=headings.map(label=>label.normalize('NFKC').replace(/\s/gu,''))
   const group=label=>/\((?:亿|万|千)?元\)$/u.test(label)?'amount':
    /\((?:%|百分点)\)$/u.test(label)?'rate':'meta'
   const categories=normalized.map(group)
   if(categories.filter(g=>g==='amount').length>=2){
    for(let i=1;i<fields.length;i++){
     const kind=categories[i]
     if(kind!==categories[i-1])boundary(i,'measure')
     else if(kind==='amount'&&/利润|营业收入|现金流|资产|负债/u.test(normalized[i]))boundary(i,'dense')
    }
   }
  }
  const articleKey=narratives?headings.findIndex(h=>/^(?:论文链接|原文链接|doi(?:链接)?|paper link)$/iu.test(h)):-1
  const periodColumn=()=>Number(table.dataset.readingPeriod??(datesFirst?0:-1))
  // Compare the displayed dates on the provider's own clocks, never
  // the machine's date. A value sort breaks the chronological groups.
  const hourBands=()=>{
   const ordered=!fields.slice(1).some(h=>h.matches('[aria-sort=ascending],[aria-sort=descending]'))
   const local=table.hasAttribute('data-forecast-table')
   let previousDay,previousLocalDay
   for(const row of gridRows){
    if(row.hidden)continue
    const [stamp,city]=row.cells
    const next=stamp.textContent.slice(0,10)
    row.toggleAttribute('data-reading-break',ordered&&previousDay!==undefined&&previousDay!==next)
    stamp.toggleAttribute('data-hour-repeat',ordered&&previousDay===next)
    previousDay=next
    if(local){
     const date=city.textContent.slice(0,10)
     city.toggleAttribute('data-local-break',ordered&&previousLocalDay!==undefined&&previousLocalDay!==date)
     city.toggleAttribute('data-hour-repeat',ordered&&previousLocalDay===date)
     previousLocalDay=date
    }
   }
  }
  const bands=()=>{
   if(gridRows&&table.matches('[data-hour-cities],[data-forecast-table]'))return hourBands()
   const period=periodColumn()
   if(!Number.isInteger(period)||(period<0&&articleKey<0)||period>=fields.length)return
   const rows=[...table.querySelectorAll('tbody tr:not([hidden])')]
   if(period>0)for(const row of rows){
    const when=row.cells[period]?.textContent.trim()
    if(when)row.cells[0].dataset.readingYear=when
   }
   const groupedBy=i=>{
    const seen=new Set()
    let last,band=-1
    const ids=[]
    for(const row of rows){
     const key=row.cells[i]?.textContent.trim()
     if(!key)return
     if(last!==key){
      if(seen.has(key))return
      seen.add(key)
      last=key
      band++
     }
     ids.push(band)
    }
    if(band>0&&rows.length>=1.5*seen.size)return ids
   }
   const ids=period<0?groupedBy(articleKey):groupedBy(period)??(period?groupedBy(0):undefined)
   rows.forEach((row,i)=>{
    if(ids)row.dataset.readingBand=String(ids[i]%2)
    else row.removeAttribute('data-reading-band')
    row.toggleAttribute('data-reading-break',!!ids&&i>0&&ids[i-1]!==ids[i])
    if(hasSymbols)row.toggleAttribute('data-reading-repeat',!!ids&&i>0&&ids[i-1]===ids[i])
   })
  }
  bands()
  const regroup=new MutationObserver(changes=>{
   bands()
   if(changes.some(change=>change.attributeName==='data-reading-period')){
    invalidate()
    show()
   }
  })
  regroup.observe(table,{attributes:true,attributeFilter:['data-reading-period']})
  if(table.tBodies[0])regroup.observe(table.tBodies[0],{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']})
  const grid=child(details,'dl')
  grid.className='table-reading-row'
  // A short table and all its fields should fit together. A percentage
  // of the current viewport would shrink the details on every arrange.
  const cap=254
  grid.style.setProperty('--reader-cap',cap+'px')
  details.dataset.rowReader=''
  const updateControls=()=>{
   const selected=slices.find(s=>s.end>pane.scrollLeft+(s.end-s.start)/2)??slices.at(-1)
   // A summary on another horizontal page should not set the heights of
   // unrelated rows. Keep the original text for search and the inspector.
   if(narratives){
    const outside=!!selected&&!proseColumns.some(i=>i>=selected.from&&i<=selected.to)
    if(outside!==pane.hasAttribute('data-reader-offpage')){
     pane.toggleAttribute('data-reader-offpage',outside)
     rowGeometry=''
     resize()
    }
   }
   const period=periodColumn()
   if(hasSymbols||period>0){
    const visible=i=>i>=selected.from&&i<=selected.to
    const show=!!selected&&(period>0?!pane.hasAttribute('data-reader-dual')&&!visible(period):![symbol,name].some(visible))
    if(show!==pane.hasAttribute('data-reader-context')){
     pane.toggleAttribute('data-reader-context',show)
     resize()
    }
   }
   if(selected){
    const range=({from,to})=>from===to?String(from+1):(from+1)+'–'+(to+1)
    const span=range(selected),en=document.documentElement.lang?.startsWith('en')
    const short=pane.clientWidth<202
    const format=value=>short?value+'/'+fields.length:en?'Col '+value+'/'+fields.length:value+'/'+fields.length+' 列'
    const text=format(span)
    if(columnText.data!==text){
     columnText.data=text
     const key=fields.slice(0,pane.hasAttribute('data-reader-dual')?2:1).map(field=>field.textContent).join(' / ')
     readColumns.title=en?'Pinned: '+key+' · Columns '+span+' of '+fields.length:'固定'+key+' · 第 '+span+' 列，共 '+fields.length+' 列'
     readColumns.setAttribute('aria-label',readColumns.title)
    }
    // Reserve the largest label on this layout. A page with two fields
    // must not move the previous arrow or force the next control to wrap.
    const widest=format(slices.map(range).reduce((a,b)=>b.length>a.length?b:a))
    if(readColumns.dataset.widest!==widest)readColumns.dataset.widest=widest
   }else if(columnText.data){
    columnText.data=''
    readColumns.removeAttribute('title')
    readColumns.removeAttribute('aria-label')
    delete readColumns.dataset.widest
   }
   readColumns.hidden=!selected
   prev.disabled=pane.scrollLeft<1
   next.disabled=pane.scrollWidth-pane.scrollLeft-pane.clientWidth<2
  }
  // Distribute the last fraction of a row over a viewport of compact
  // records. Keep natural heights for wrapping, short or custom tables.
  // The initial reveal may precede this reader. Preserve the row index
  // on resize without snapping trackpad scrolling or changing columns.
  // Some source labels wrap to several lines. When revealing a selected
  // observation, keep the sticky header and a whole group of rows. Do
  // not snap individual wheel events or interfere with column widths.
  const fitWrapped=(rows,before,heading,room)=>{
   const heights=Array.from(rows,row=>row.offsetHeight)
   if(!heights.length||heights.some(n=>n<18||n>112)||room<130)return
   const offsets=[0]
   for(const h of heights)offsets.push(offsets.at(-1)+h)
   if(offsets.at(-1)<=room)return
   const selected=Array.prototype.findIndex.call(rows,r=>r.getAttribute('aria-selected')==='true')
   const last=rows.length
   let start=0
   while(start+1<last&&offsets[start]+heights[start]/2<=before)start++
   if(selected>=0){
    start=Math.min(start,selected)
    while(start<selected&&offsets[selected+1]-offsets[start]>room)start++
   }
   let end=start
   while(end<last&&offsets[end+1]-offsets[start]<=room)end++
   while(start>0&&offsets[end]-offsets[start-1]<=room)start--
   if(end-start<2)return
   pane.style.setProperty('--reader-page-height',heading+offsets[end]-offsets[start]+'px')
   pane.setAttribute('data-reader-page','')
   pane.scrollTop=offsets[start]
  }
  let rowGeometry='',rowPitch=0
  const fitRows=available=>{
   const heading=table.tHead?.offsetHeight||0
   const area=pane.clientHeight-heading
   if(area<=0||!pane.clientWidth)return
   const rows=table.querySelectorAll('tbody tr:not([hidden])')
   const custom=!!table.querySelector('colgroup')
   const places=pane.hasAttribute('data-reader-places')&&!custom&&rows.length<=500
   // A re-sort can leave the same selection and total height but move
   // a taller place to an edge of the viewport.
   const pattern=places?Array.from(rows,r=>r.offsetHeight).join(','):''
   const geometry=[pane.clientWidth,places?pattern:area,available,rows.length,custom,pane.hasAttribute('data-reader-context'),
    places?table.querySelector('tr[aria-selected=true]')?.rowIndex:-1].join('/')
   if(geometry===rowGeometry)return
   rowGeometry=geometry
   const before=pane.scrollTop,previous=rowPitch
   rowPitch=0
   pane.style.removeProperty('--reader-row-height')
   pane.removeAttribute('data-reader-page')
   delete pane.dataset.readerNatural
   if(custom||rows.length<5||rows.length>500)return
   if(places)return fitWrapped(rows,before,heading,Math.min(available,pane.clientHeight)-heading)
   const natural=rows[0].offsetHeight
   // A narrow forecast stacks day and local time. These are still
   // uniform rows, even though they need two lines plus padding.
   if(!natural||natural>(table.hasAttribute('data-forecast-table')||pane.hasAttribute('data-reader-hours')||pane.hasAttribute('data-reader-context')?44:34))return
   // Use surplus height for comfortable row spacing on a complete
   // page. Keep manual widths and short ledgers at their natural size.
   const room=available-heading
   const complete=rows.length>=8&&room>=natural*rows.length
   const count=complete?rows.length:Math.floor(area/natural)
   if(count<4||!complete&&(count>=rows.length||area/count>natural+5))return
   for(const row of rows)if(row.offsetHeight!==natural)return
   const prior=previous||natural
   const index=Math.round(before/prior)
   rowPitch=complete?Math.min(natural+6,Math.floor(room/count*32)/32):area/count
   if(rowPitch>natural){
    pane.dataset.readerNatural=String(natural)
    pane.style.setProperty('--reader-row-height',rowPitch+'px')
   }
   const active=Array.prototype.findIndex.call(rows,r=>r.getAttribute('aria-selected')==='true')
   const start=active<0?index:Math.max(active-count+1,Math.min(index,active))
   pane.scrollTop=Math.round(start*rows[0].getBoundingClientRect().height)
  }
  let userSelected=false,scheduled=false
  if(narratives){
   const reveal=()=>{
    userSelected=true
    details.open=true
    resize()
   }
   pane.addEventListener('click',event=>{
    const clip=event.target.closest('[data-reading-clip]')
    if(clip&&clip.scrollHeight>clip.clientHeight+1&&!window.getSelection()?.toString())reveal()
   })
   pane.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.target.tagName!=='TR'||!event.target.querySelector('[data-reading-clip]'))return
    event.preventDefault()
    reveal()
    summary.focus({preventScroll:true})
   })
  }
  summary.addEventListener('click',()=>{userSelected=true})
  pane.addEventListener('scroll',updateControls,{passive:true})
  const layout=()=>{
   scheduled=false
   fitColumns()
   fitBars?.()
   if(table.hasAttribute('data-hour-cities'))table.toggleAttribute('data-roomy-clock',fields[0].offsetWidth>=178)
   const overflow=pane.scrollWidth>pane.clientWidth+2
   controls.hidden=!overflow
   if(defaultLabel==='搜索表格内容'){
    const label=filter.clientWidth<104?'搜索':defaultLabel
    if(filter.placeholder!==label)filter.placeholder=label
   }
   pane.toggleAttribute('data-reader-frozen',overflow&&(pane.hasAttribute('data-reader-sets')||fields[0].offsetWidth<pane.clientWidth*.42))
   updateControls()
   // Keep the selected record next to a short table. With a narrative
   // below the row, the footer groups the two without an auto margin.
   // Measure that unused space after the LAST in-flow element instead.
   // If the card is too short for one whole row and the sticky header,
   // keep both readable and let the surrounding document scroll.
   const row=table.querySelector('tbody tr:not([hidden])')
   const minimum=(table.tHead?.offsetHeight||0)+(row?.offsetHeight||0)
   pane.style.setProperty('--reader-minimum',minimum+'px')
   const margin=parseFloat(getComputedStyle(details).marginBottom)||0
   const body=document.body
   let spare=margin
   if(!spare&&pane.clientHeight&&details.offsetHeight&&body.scrollHeight<=body.clientHeight){
    const bottom=body.getBoundingClientRect().bottom-(parseFloat(getComputedStyle(body).paddingBottom)||0)
    let end=details.getBoundingClientRect().bottom
    for(const item of body.children){
     if(!item.offsetHeight)continue
     const style=getComputedStyle(item)
     if(style.position==='absolute'||style.position==='fixed')continue
     end=Math.max(end,item.getBoundingClientRect().bottom+(parseFloat(style.marginBottom)||0))
    }
    spare=Math.max(0,Math.floor(bottom-end))
   }
   const space=spare+pane.clientHeight+(details.open?details.offsetHeight-summary.offsetHeight:0)-
    Math.max(0,body.scrollHeight-body.clientHeight)
   // Use natural, unpadded rows to decide if the inspector fits.
   // Otherwise its own expansion can change the next pass's decision.
   const natural=Number(pane.dataset.readerNatural)
   const reserved=natural&&rowPitch>natural?(table.tHead?.offsetHeight||0)+
    table.querySelectorAll('tbody tr:not([hidden])').length*natural:table.offsetHeight
   const free=space-reserved
   if(!userSelected){
    // Never shrink the visible row set just to fit an automatic disclosure.
    const open=!!grid.children.length&&free>=(overflow?80:92)
    if(details.open!==open)details.open=open
    const room=Math.max(0,Math.floor(free-1))
    grid.style.maxHeight=open?Math.min(cap,room)+'px':''
   }else grid.style.maxHeight=Math.min(cap,Math.max(54,Math.floor(space-minimum-2)))+'px'
   fitRows(Math.floor(space-(details.open?details.offsetHeight-summary.offsetHeight:0)))
   // On a resize or row change, reveal the record associated with the
   // readout below the sticky headers. Ordinary scrolling remains free
   // and the user's horizontal column group does not change.
   const selected=table.querySelector('tbody tr[aria-selected="true"]:not([hidden])')
   if(selected?.offsetHeight&&(details.open||selected.matches(':focus'))){
    const bounds=pane.getBoundingClientRect(),current=selected.getBoundingClientRect()
    const top=bounds.top+(table.tHead?.offsetHeight||0)
    if(current.top<top-0.5)pane.scrollTop-=Math.ceil(top-current.top)
    else if(current.bottom>bounds.bottom+0.5)pane.scrollTop+=Math.ceil(current.bottom-bounds.bottom)
   }
  }
  const resize=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(layout)}}
  const show=()=>{
   const row=table.querySelector('tbody tr[aria-selected="true"]:not([hidden])')
   grid.replaceChildren()
   const cells=row?[...row.cells]:[]
   const key=cells[0]?.textContent??status.textContent
   const period=periodColumn(),detail=period>0?period:identity
   const subject=detail>0&&cells[detail]?.textContent?.trim()
   label.textContent=subject&&subject!==key?key+' · '+subject:key
   label.title=label.textContent
   label.toggleAttribute('data-identity',!!subject&&subject!==key)
   for(let i=1;i<cells.length;i++){
    const pair=child(grid,'div')
    const heading=fields[i]?.querySelector('button')?.textContent??fields[i]?.textContent??''
    const unit=/^(.+?)([（(][^()（）]{1,5}[）)])$/u.exec(heading)
    const title=child(pair,'dt',unit?unit[1]:heading)
    if(unit)child(title,'span',unit[2])
    if(cells[i].querySelector('[data-reading-clip],[data-reading-link]'))pair.setAttribute('data-reading-wide','')
    if(pair.hasAttribute('data-reading-wide')&&/(?:简介|摘要|描述|abstract|description)$/iu.test(heading))pair.dataset.readingSummary=''
    const value=child(pair,'dd',cells[i].textContent)
    if(!pair.hasAttribute('data-reading-wide')){
     if(/(?:[（(](?:UTC|北京时间)[)）]|时间|时刻)$/iu.test(heading)&&/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/u.test(value.textContent))
      pair.dataset.readingTime=''
     else if(cells[i].dataset.numeric==='true'&&!/(?:编码|编号|代码|标识|ID)$/iu.test(heading))
      pair.dataset.readingMeasure=''
    }
    // Repeat only the visual thousands grouping, not markup or handlers
    // from the source cell. Selection still copies the exact number.
    if(cells[i].querySelector('.filing-triad')){
     const pieces=value.textContent.split(/(?<=\d)(?=(?:\d{3})+(?:\.\d{1,2})?$)/u)
     value.textContent=pieces.shift()
     for(const piece of pieces)child(value,'span',piece).className='filing-triad'
    }
   }
   // Short fields share a grid, followed by any full-width summary.
   // A prose block in the middle would strand fields on both sides.
   const small=grid.querySelectorAll(':scope>div:not([data-reading-wide])').length
   grid.dataset.fields=String(small)
   // Keep intertwined counts and timestamps together in the inspector
   // without reordering the source or losing any of its fields on copy.
   const paired=small===8&&grid.querySelectorAll(':scope>[data-reading-time]').length===2
   grid.toggleAttribute('data-reading-paired',paired)
   if(paired){
    const group=p=>p.hasAttribute('data-reading-wide')?3:p.hasAttribute('data-reading-time')?2:p.hasAttribute('data-reading-measure')?0:1
    grid.append(...Array.from(grid.children).sort((a,b)=>group(a)-group(b)))
   }
   grid.scrollTop=0
   resize()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(pane);observer.observe(table);observer.observe(document.body)
  const invalidate=()=>{fittedWidth=-1;rowGeometry='';resize()}
  new MutationObserver(invalidate).observe(table,{attributes:true,attributeFilter:['data-workbench-chart-view','data-table-rounded']})
  document.fonts?.ready.then(invalidate)
  new MutationObserver(invalidate).observe(document.documentElement,{attributes:true,attributeFilter:['data-sherlock-font-status']})
  new MutationObserver(show).observe(status,{childList:true,characterData:true,subtree:true})
  details.addEventListener('toggle',resize)
  show()
 }
 if(composedTable||market&&data.variant==='table'&&html.includes('class="terminal-table-readout"')){
  const tableStyles=`<style data-table-reader>
   @layer ework-workbench{
    body[data-sherlock-market="table"]>.market-footer[data-method-grouped]{display:none!important}
    /* The ranked rows already end with a rule. A second rule and the
       original chart caption margins separate the method from its table. */
    body[data-sherlock-market="table"]:is([data-reading-active],[data-period-view]):has(>.market-footer[data-method-grouped])>[data-component-body]{
      margin:3px 0 0!important
    }
    body[data-sherlock-market="table"]:is([data-reading-active],[data-period-view])>[data-component-body]>details:has([data-reading-method]){
      margin:0!important;padding:0!important
    }
    body[data-sherlock-market="table"][data-reading-active]>[data-component-body]>details:has([data-reading-method]){
      border-top:0!important
    }
    body[data-sherlock-market="table"]:is([data-reading-active],[data-period-view])>[data-component-body]>details:has([data-reading-method])>summary{
      font-size:12px!important;padding:3px 0!important;min-height:28px!important;gap:7px!important
    }
    body details[data-component-narrative] [data-reading-method]{
      display:block;white-space:pre-wrap;line-height:1.6;overflow-wrap:anywhere;
      color:var(--sherlock-muted);margin-top:7px;padding-top:7px;border-top:1px solid var(--sherlock-border)
    }
    body details[data-component-narrative] [data-reading-method]::before{
      content:"取数口径";font-weight:550;color:var(--sherlock-text);margin-right:7px
    }
    /* The original template places the filter after a short audit table.
       Keep saved interaction routes and use a single visual order, with
       pagination below the data and notes beside the selected record. */
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile]):has(>[data-row-reader]){
      reading-flow:flex-visual
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>.terminal-table-toolbar{
      order:-1!important;align-items:center!important;gap:6px!important;margin:0 0 6px!important;
      padding-bottom:5px;border-bottom:1px solid var(--sherlock-border);min-width:0
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>.terminal-table-toolbar input[data-market-search]{
      flex:1 1 68px!important;min-width:64px!important;width:auto!important;max-width:360px!important;
      padding:3px 7px!important;background:var(--sherlock-surface-muted)!important;border-color:transparent!important
    }
    body[data-sherlock-market="table"]>.terminal-table-toolbar input[data-market-search]:focus-visible{
      outline:1px solid var(--sherlock-control-primary)!important;outline-offset:-1px!important
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>.terminal-table-toolbar [data-market-count]{
      margin-inline-start:2px;color:var(--sherlock-muted);font-size:11px
    }
    body[data-sherlock-market="table"]>.terminal-table-toolbar .table-move{gap:1px!important;margin-inline-start:auto}
    body[data-sherlock-market="table"]:not([data-layout-profile]) :is(.terminal-table-toolbar .table-move,.terminal-table-pagination) :is(button,select){
      padding:1px 3px!important;border-color:transparent!important;background:transparent!important;
      min-height:24px!important;height:25px!important;cursor:pointer
    }
    body[data-sherlock-market="table"] :is(.terminal-table-toolbar .table-move,.terminal-table-pagination) :is(button,select):enabled:hover{
      background:var(--sherlock-surface-muted)!important
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>.terminal-table-pagination{
      margin:5px 0 0!important;padding-top:4px;border-top:1px solid var(--sherlock-border)
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>[data-component-body]{
      order:2;margin:5px 0 0!important;color:var(--sherlock-muted)!important;font:11px/17px var(--sherlock-font-sans)!important
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>details[data-row-reader]{
      margin:5px 0 0!important
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>[data-component-body]:has(>[data-component-narrative]){
      margin-top:2px!important
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile]) details[data-component-narrative]>summary{
      font-size:12px!important;padding:4px 0!important;gap:6px!important;min-height:28px!important;max-width:100%
    }
    body[data-sherlock-market="table"]:not([data-reading-active],[data-period-view],[data-layout-profile])>.market-footer:not(:empty){
      order:3;margin-top:6px!important;padding-top:6px;border-top:1px solid var(--sherlock-border)
    }
    body .terminal-table-toolbar :is(.table-precision,.data-bars,.table-wet){flex:none!important;min-height:24px!important;padding:2px 5px!important;font-size:12px!important;line-height:18px!important;color:var(--sherlock-control-primary)!important;background:transparent!important;border:0!important;white-space:nowrap;cursor:pointer}
    body .terminal-table-toolbar :is(.table-precision,.data-bars,.table-wet):hover{text-decoration:underline}
    body .terminal-table-toolbar :is(.table-precision,.data-bars,.table-wet):focus-visible{outline:1px solid currentColor;outline-offset:1px}
    body .market-table-wrap table[data-table-rounded] td[data-short-number]>.table-exact{display:none!important}
    body .market-table-wrap table[data-table-rounded] td[data-short-number]::after{content:attr(data-short-number);font-variant-numeric:tabular-nums}
    body .terminal-table-toolbar .data-bars[hidden]{display:none!important}
    body .terminal-table-toolbar .data-bars{margin-inline-start:auto!important}
    body .market-table-wrap table[data-show-bars] td:not(:first-child){
      position:relative;font-variant-numeric:tabular-nums;
      box-shadow:inset 1px 0 color-mix(in srgb,var(--sherlock-text) 11%,transparent)
    }
    body .market-table-wrap table[data-show-bars][data-bar-two-sides]{
      --baseline:var(--sherlock-muted)
    }
    body .terminal-table-toolbar .table-uniform{border-inline-start:1px solid var(--sherlock-border);margin-inline-start:4px;padding-inline-start:10px;color:var(--sherlock-muted);font-size:11px;white-space:nowrap}
    body .terminal-table-toolbar button.table-wet{border-radius:3px!important}
    body .terminal-table-toolbar button.table-wet::after{content:'';display:inline-block;width:5px;height:5px;transform:rotate(45deg);border:solid currentColor;border-width:1.25px 1.25px 0 0;margin-inline-start:5px;vertical-align:2px}
    body .terminal-table-toolbar button.table-wet:hover{background:var(--sherlock-surface-muted)!important}
    body .terminal-table-toolbar :is(.table-wet,.table-uniform)[hidden]{display:none!important}
    body .market-table-wrap table[data-show-bars] td:is([data-wdi-value],[data-hour-value])::before{
      --start:min(var(--bar-origin),var(--bar-end));--stop:max(var(--bar-origin),var(--bar-end));
      --tint:color-mix(in srgb,var(--sherlock-chart-1) 80%,transparent);
      content:'';pointer-events:none;position:absolute;inset-inline-end:var(--bar-space);
      width:var(--bar-width);height:10px;top:calc(50% - 5px);
      background:
        linear-gradient(to right,transparent max(0%,calc(var(--bar-origin) - .5px)),var(--baseline,transparent) 0 calc(var(--bar-origin) + 1px),transparent 0) center / 100% 100% no-repeat,
        linear-gradient(to right,transparent var(--start),var(--tint) 0 var(--stop),transparent 0) center / 100% 6px no-repeat,
        linear-gradient(color-mix(in srgb,var(--sherlock-text) 8%,transparent) 0 0) center / 100% 2px no-repeat
    }
    body .market-table-wrap table[data-show-bars] td:is([data-wdi-value=negative],[data-hour-value=negative])::before{
      --tint:color-mix(in srgb,var(--sherlock-chart-2) 75%,transparent)
    }
    body .table-move{flex:none;align-items:center;gap:3px}
    body .table-move:not([hidden]){display:inline-flex}
    body .table-move[hidden]{display:none!important}
    body .table-move button{box-sizing:border-box;display:grid;place-items:center;min-width:24px;width:24px;height:24px;min-height:0;padding:0!important;border-radius:4px;border:1px solid var(--sherlock-border);background:transparent;color:var(--sherlock-text);cursor:pointer}
    body .table-move button:before{content:"";width:6px;height:6px;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:translateX(1px) rotate(-135deg)}
    body .table-move .table-visible-columns:not([hidden]){display:inline-block;min-width:42px;font:400 11px/16px var(--sherlock-font-sans);font-variant-numeric:tabular-nums;text-align:center;white-space:nowrap;color:var(--sherlock-muted)}
    body .table-move .table-visible-columns[data-widest]::before{
     display:block;height:0;visibility:hidden;white-space:nowrap;content:attr(data-widest)
    }
    body .table-move .table-visible-columns[hidden]{display:none!important}
    body .market-table-wrap[data-reader-compact] table:not(:has(colgroup)) :is(th,td){padding-inline:5px!important}
    body .market-table-wrap[data-reader-compact] td[data-reading-code]{font-size:11px!important}
    body .market-table-wrap[data-reader-sets][data-reader-context] :is(td[data-reading-code],td[data-reading-year]){line-height:16px!important;padding-block:3px!important}
    body .market-table-wrap[data-reader-sets][data-reader-context] td[data-reading-year]::after{content:attr(data-reading-year)}
    body .market-table-wrap[data-reader-sets][data-reader-context] td[data-reading-code]::after{content:attr(data-reading-code)}
    body .market-table-wrap[data-reader-sets][data-reader-context] :is(td[data-reading-code],td[data-reading-year])::after{display:block;font-weight:500;color:var(--sherlock-muted);font-variant-numeric:tabular-nums}
    /* Match the page boundary to the same single pinned column as the
       reader. A saved audit table may have its own sticky code column. */
    body .market-table-wrap[data-reader-sets]:not([data-reader-dual]) .market-audit-identity:not(:first-child){
     left:auto!important;box-shadow:none!important
    }
    /* Keep the full date context on every row, but make the hour
       the scan target within a day. The second clock can cross midnight
       at a different row and gets its own marker in that cell only. */
    body .market-table-wrap td[data-hour-repeat] :is(.hour-day,.hour-year,.fc-day){
     color:color-mix(in srgb,var(--sherlock-muted) 82%,currentColor)
    }
    body .market-table-wrap :is([data-hour-cities],[data-forecast-table]) :is(.hour-time,.fc-time){
     font-weight:570;font-variant-numeric:tabular-nums
    }
    body .market-table-wrap tbody tr[data-reading-break] td:first-child :is(.hour-day,.hour-year,.fc-day),
    body .market-table-wrap td[data-local-break] .fc-day{font-weight:650;color:inherit}
    body .market-table-wrap[data-reader-annual] .annual-unit{
     display:block;font-size:11px;line-height:15px;font-weight:450;color:var(--sherlock-muted)!important
    }
    body .market-table-wrap[data-reader-annual] .annual-unit>span{display:none}
    body .market-table-wrap[data-reader-annual] table[data-annual-columns="%"] .annual-unit{
     display:inline;margin-inline-start:3px
    }
    body .market-table-wrap[data-reader-annual] table[data-annual-columns]:not([data-annual-columns="%"]) th>button[data-column]{
     padding-block:4px!important
    }
    body .market-table-wrap[data-reader-annual] table:not(:has(colgroup)) :is(th,td){padding-inline:5px!important}
    body .market-table-wrap[data-reader-annual] th>button[data-column]::after{margin-inline:1px!important;width:9px!important}
    body .market-table-wrap .hour-mark{display:none}
    body .market-table-wrap [data-roomy-clock] .hour-time{float:inline-end;padding-inline-end:6px}
    @media(min-width:330px) and (max-width:379px){
     body .market-table-wrap[data-reader-hours] table[data-paired-hours]:not(:has(colgroup)) tbody td:first-child :is(.hour-day,.hour-time){display:inline;font-size:inherit;line-height:inherit}
     body .market-table-wrap[data-reader-hours] table[data-paired-hours]:not(:has(colgroup)) tbody td:first-child{white-space:nowrap!important}
    }
    body .market-table-wrap[data-reader-hours] table[data-hour-cities]:not(:has(colgroup)) :is(th,td){
     padding-inline:5px!important
    }
    body .market-table-wrap[data-reader-hours] table .hour-label,
    body .market-table-wrap[data-reader-hours] table .hour-year{display:none!important}
    body .market-table-wrap[data-reader-hours] th>button[data-column]{display:inline-flex!important;align-items:center;line-height:16px!important}
    body .market-table-wrap[data-reader-hours] table .hour-mark{display:block;min-width:0;max-width:100%}
    body .market-table-wrap[data-reader-hours] table .hour-mark::before{content:attr(data-place);display:block;overflow-wrap:anywhere}
    body .market-table-wrap[data-reader-hours] table .hour-mark::after{content:attr(data-field);display:block;font-size:11px;font-weight:480;color:var(--sherlock-muted)}
    body .market-table-wrap[data-reader-hours] :is(.hour-day,.hour-time){white-space:nowrap!important}
    @media(max-width:379px){
     body .market-table-wrap[data-reader-hours] table[data-hour-cities]:not(:has(colgroup)) :is(th,td){padding-inline:4px!important}
     body .market-table-wrap[data-reader-hours] .hour-day{display:block;font-size:11px;line-height:15px;color:var(--sherlock-muted)}
     body .market-table-wrap[data-reader-hours] .hour-time{display:block;line-height:16px}
     body .market-table-wrap[data-reader-hours] table[data-hour-cities] tbody td{padding-block:3px!important}
     body .market-table-wrap[data-reader-hours] th>button[data-column]::after{margin-inline:1px!important;width:9px!important}
     body .market-table-wrap[data-reader-hours] th .hour-mark{font-size:11px}
    }
    @media(max-width:305px){
     body .market-table-wrap[data-reader-hours] table[data-hour-cities]:not(:has(colgroup)) :is(th,td){padding-inline:3px!important}
    }
    body .market-table-wrap[data-reader-page]{max-height:var(--reader-page-height)!important}
    body .market-table-wrap[data-reader-places] td:first-child>a{
     color:color-mix(in srgb,var(--sherlock-control-primary) 67%,var(--sherlock-text))!important;
     text-decoration-line:none!important;font-weight:500
    }
    body .market-table-wrap[data-reader-places] td:first-child>a:is(:hover,:focus-visible){text-decoration-line:underline!important;text-underline-offset:2px}
    body .market-table-wrap[data-reader-places] th[data-reading-time]>button[data-column]{
     display:flex!important;align-items:center;min-width:0!important
    }
    body .market-table-wrap[data-reader-places] th[data-reading-time]>button[data-column]::after{flex-shrink:0}
    body .market-table-wrap[data-reader-places] td[data-reading-time]{box-shadow:inset 1px 0 var(--sherlock-border)}
    body .market-table-wrap[data-reader-sets]{scroll-padding-left:var(--reader-first-width);scroll-snap-type:x mandatory}
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)){width:var(--reader-table-width)!important;min-width:0!important;table-layout:fixed!important}
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) th{width:var(--reader-field-width)!important;box-sizing:border-box!important}
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) td:not(:first-child){white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) td[data-reading-time]:not(:first-child){white-space:normal!important;overflow-wrap:normal!important;word-break:keep-all!important}
    @media(max-width:242px){
     body .market-table-wrap[data-reader-sets][data-reader-frozen] table:not(:has(colgroup)) td[data-reading-time]{
      padding-inline:3px!important;font-size:11px!important
     }
     body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) th[data-reading-time]>button[data-column]{display:flex!important;align-items:center;font-size:11px!important;min-width:0!important}
    }
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) :is(th,td:first-child){white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important}
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) :is(td:first-child,th)>:is(a,button){white-space:normal!important;overflow-wrap:anywhere!important}
    body .market-table-wrap[data-reader-sets] th[data-reader-stop]{scroll-snap-align:none start}
    body[data-reading-mounted]>.terminal-table-toolbar:has(.table-move:not([hidden])){align-items:center!important}
    body[data-reading-mounted]>.terminal-table-toolbar:has(.table-move:not([hidden])) input[data-market-search]{min-width:68px!important;flex:1 1 78px!important}
    body[data-reading-mounted]>.terminal-table-toolbar .table-move{margin-inline-start:auto!important;gap:1px!important}
    @media(max-width:273px){
     body .market-table-wrap[data-reader-frozen] table:not(:is([data-forecast-table],:has(colgroup))) :is(th,td){padding-inline:5px!important}
     body .market-table-wrap[data-reader-frozen] table:not(:is([data-forecast-table],:has(colgroup))) th>button[data-column]::after{margin-left:2px!important;width:8px!important}
    }
    @media(max-width:261px){
     body .terminal-table-toolbar:has(.table-move:not([hidden])) [data-market-count]{position:absolute!important;clip-path:inset(50%);width:1px!important;height:1px!important;overflow:hidden}
    }
    @media(max-width:300px){
     body[data-reading-mounted]>.terminal-table-toolbar:has(.table-move:not([hidden])){gap:4px!important}
     body[data-reading-mounted]>.terminal-table-toolbar .table-move .table-visible-columns{min-width:35px}
     body[data-reading-mounted]>.terminal-table-toolbar .table-move button{min-width:24px!important;width:24px!important}
     body[data-reading-mounted]>.terminal-table-toolbar:has(.table-move:not([hidden])) input[data-market-search]{min-width:60px!important;flex-basis:60px!important;padding-inline:6px!important}
    }
    /* Keep the search, column navigation and precision on one line.
       Preserve the full action and live count for assistive technology. */
    @media(max-width:342px){
     body[data-sherlock-market="table"]>.terminal-table-toolbar:has(.table-precision):has(.table-move:not([hidden])){
       gap:4px!important;align-items:center!important
     }
     body[data-sherlock-market="table"]>.terminal-table-toolbar:has(.table-precision):has(.table-move:not([hidden])) input[data-market-search]{
       flex:1 1 60px!important;min-width:60px!important;padding-inline:5px!important
     }
     body .terminal-table-toolbar:has(.table-move:not([hidden])) .table-precision>span{display:none}
     body .terminal-table-toolbar:has(.table-precision) .table-move{gap:1px!important}
     body .terminal-table-toolbar:has(.table-precision) .table-move .table-visible-columns{min-width:35px}
    }
    @media(max-width:298px){
     body .terminal-table-toolbar .table-precision>span{display:none}
     body .terminal-table-toolbar:has(.table-precision):has(.table-move:not([hidden])) [data-market-count]{
       position:absolute!important;clip-path:inset(50%);width:1px!important;height:1px!important;overflow:hidden
     }
    }
    @media(max-width:222px){
     body[data-sherlock-market="table"]>.terminal-table-toolbar:has(.table-precision):has(.table-move:not([hidden])) input[data-market-search]{
      min-width:42px!important;flex-basis:42px!important;padding-inline:4px!important
     }
    }
    body .table-move button+button{order:1}
    body .table-move button+button:before{transform:translateX(-1px) rotate(45deg)}
    body .table-move button:disabled{opacity:.36;cursor:default}
    body .table-move button:not(:disabled):hover{color:var(--sherlock-control-primary);background:var(--sherlock-surface-muted)}
    body .table-move button:focus-visible{outline:1px solid var(--sherlock-control-primary)}
    body .market-table-wrap[data-reader-frozen] :is(th,td):is(:first-child,[data-reader-dual] tr>:nth-child(2)){left:var(--reader-left,0)!important;position:sticky!important;box-shadow:1px 0 var(--sherlock-border);background-color:var(--sherlock-bg)!important;z-index:1}
    body .market-table-wrap[data-reader-frozen] th:is(:first-child,[data-reader-dual] tr>:nth-child(2)){background-color:var(--sherlock-surface-muted)!important;z-index:4!important}
    body[data-sherlock-market="table"] .market-table-wrap[data-reader-frozen] tbody tr:nth-child(even):not([aria-selected=true]) td:is(:first-child,[data-reader-dual] tr>:nth-child(2)){background-color:var(--sherlock-surface-muted)!important}
    body .market-table-wrap[data-reader-frozen] tr[aria-selected=true] td:is(:first-child,[data-reader-dual] tr>:nth-child(2)){background-color:color-mix(in srgb,var(--sherlock-control-primary) 12%,var(--sherlock-bg))!important}
    body .market-table-wrap table:not(:has(colgroup)) tbody tr{height:var(--reader-row-height,revert-layer)}
    body[data-sherlock-market="table"] .market-table-wrap tbody tr[data-reading-band]:not([aria-selected=true]):not(:hover),
    body[data-sherlock-market="table"] .market-table-wrap[data-reader-frozen] tbody tr[data-reading-band]:not([aria-selected=true]):not(:hover) td:is(:first-child,[data-reader-dual] tr>:nth-child(2)){background-color:var(--sherlock-bg)!important}
    body[data-sherlock-market="table"] .market-table-wrap tbody tr[data-reading-band="1"]:not([aria-selected=true]):not(:hover),
    body[data-sherlock-market="table"] .market-table-wrap[data-reader-frozen] tbody tr[data-reading-band="1"]:not([aria-selected=true]):not(:hover) td:is(:first-child,[data-reader-dual] tr>:nth-child(2)){background-color:color-mix(in srgb,var(--sherlock-surface-muted) 68%,var(--sherlock-bg))!important}
    body .market-table-wrap[data-reader-dual] tr>:nth-child(2){--reader-left:var(--reader-key-width)}
    /* The sort glyph belongs with the city, not before two full lines.
       Give the measurement and its unit the entire second line. */
    body[data-sherlock-market="table"] .market-table-wrap[data-reader-hours] table[data-hour-cities] th[data-column-align="right"]>button[data-column]{
     display:inline-grid!important;grid-template-columns:minmax(9px,1fr) auto;grid-template-rows:auto auto;align-items:center;justify-items:end;gap:0
    }
    body .market-table-wrap[data-reader-hours] th[data-column-align="right"] .hour-mark{display:contents!important}
    body .market-table-wrap[data-reader-hours] th[data-column-align="right"] .hour-mark::before{grid-column:2;grid-row:1}
    body .market-table-wrap[data-reader-hours] th[data-column-align="right"] .hour-mark::after{grid-column:1/-1;grid-row:2}
    body .market-table-wrap[data-reader-hours] th[data-column-align="right"]>button[data-column]::after{grid-column:1;grid-row:1}
    /* Keep the numerical edge aligned. Sorting is still indicated by
       the original button, on the open side of the header. */
    body[data-sherlock-market="table"] .market-table-wrap table:not([data-forecast-table]) th[data-column-align="right"]>button[data-column]{
     display:inline-flex!important;align-items:center;justify-content:flex-end!important
    }
    body[data-sherlock-market="table"] .market-table-wrap table:not([data-forecast-table]) th[data-column-align="right"]>button[data-column]::after{
     order:-1;flex-shrink:0;margin:0 3px 0 0!important
    }
    body[data-sherlock-market="table"] .market-table-wrap [data-reading-measure],
    body[data-sherlock-market="table"] .market-table-wrap [data-reading-group=measure]{box-shadow:inset 1px 0 var(--sherlock-border)}
    body[data-sherlock-market="table"] .market-table-wrap[data-reader-compact] td:is([data-reading-group=dense],[data-reading-group=key],[data-reading-group=caption]){
     box-shadow:inset 1px 0 color-mix(in srgb,var(--sherlock-border) 58%,transparent)
    }
    /* Long names wrap inside their own column, never into a price. */
    body .market-table-wrap[data-reader-sets] table:not(:has(colgroup)) tbody td[data-reading-group=caption]:not(:first-child){
      white-space:normal!important;text-wrap:balance;overflow-wrap:anywhere!important;line-height:16px!important
    }
    body[data-sherlock-market="table"] .market-table-wrap tbody tr[data-reading-repeat]:not([aria-selected=true]):not(:hover)>td:first-child{color:color-mix(in srgb,var(--sherlock-muted) 80%,currentColor)}
    body[data-sherlock-market="table"] .market-table-wrap tbody :is(tr[data-reading-break],td[data-local-break]){--session-rule:color-mix(in srgb,var(--sherlock-muted) 32%,var(--sherlock-border))}
    body .market-table-wrap tbody tr[data-reading-break]>td,
    body .market-table-wrap tbody td[data-local-break]{background-image:linear-gradient(var(--session-rule),var(--session-rule))!important;background-position:top left!important;background-size:100% 1px!important;background-repeat:no-repeat!important}
    body .table-reading-row dd .filing-triad::before{content:","}
    @media(min-width:224px){
     body .market-table-wrap td .filing-triad::before{content:","}
    }
    @media(min-width:254px){
     body .market-table-wrap td[data-filing-pad]::after{content:attr(data-filing-pad);visibility:hidden}
    }
    body [data-row-reader]{flex:none;min-width:0}
    body[data-sherlock-market="table"]:has(>[data-row-reader]){overflow-y:auto!important}
    body[data-sherlock-market="table"]>.market-table-wrap:has(~ [data-row-reader]){flex-grow:0!important;min-height:var(--reader-minimum,0px)!important}
    body[data-sherlock-market="table"]>details[data-row-reader]{margin-block-end:auto!important;max-height:none!important}
    body[data-sherlock-market="table"][data-period-view=source]>details[data-row-reader]{margin-block-end:0!important}
    body[data-period-view=source]:has(>[data-dated-reader=daily-quotes])>[data-component-body]{
     border-top:1px solid var(--sherlock-border);padding-top:7px;color:var(--sherlock-muted)!important;
     font:11px/17px var(--sherlock-font-sans)!important
    }
    body[data-sherlock-market="table"]>.market-table-wrap th:has(>button[data-column]){padding-block:0!important}
    body[data-sherlock-market="table"]>.market-table-wrap th>button[data-column]{min-height:28px!important;vertical-align:middle!important}
    /* In a very narrow card the range is also available from the
       pager. Let the page size and number keep their native arrows. */
    @media(max-width:315px){
     body[data-sherlock-market="table"]>.terminal-table-pagination>span{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)}
     body[data-sherlock-market="table"]>.terminal-table-pagination>select:first-of-type{margin-inline-end:auto!important}
     body[data-sherlock-market="table"]>.terminal-table-pagination>button{flex-shrink:0!important;min-width:24px!important}
    }
    @media(max-width:249px){
     body[data-sherlock-market="table"]>.terminal-table-pagination{gap:1px!important}
     body[data-sherlock-market="table"]>.terminal-table-pagination>select{padding-inline:1px!important;font-size:11px!important}
     body[data-sherlock-market="table"]>.terminal-table-pagination>button{padding-inline:0!important;width:24px!important}
    }
    body [data-row-reader]>summary{max-width:100%;font-variant-numeric:tabular-nums;white-space:nowrap}
    body [data-row-reader]>summary:before{flex:none}
    body .table-reading-key{min-width:0;color:var(--sherlock-text);max-width:min(55vw,360px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:550}
    body .table-reading-key[data-identity]{
     max-width:100%;line-height:20px;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;
     display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2
    }
    body [data-row-reader]>.terminal-table-readout{position:absolute!important;clip-path:inset(50%);width:1px!important;height:1px!important;overflow:hidden!important;margin:0!important;padding:0!important}
    body .table-reading-row{
     display:grid!important;--reader-column:132px;
     grid-template-columns:repeat(auto-fit,minmax(min(max(var(--reader-column),calc(25% - 10px)),100%),1fr));
     gap:0 12px;padding:0 6px;max-height:var(--reader-cap);overflow:auto;margin:0!important;
     font-variant-numeric:tabular-nums;scroll-snap-type:y proximity
    }
    body .table-reading-row>div{
     min-width:0;display:grid;grid-row:span 2;grid-template-rows:subgrid;
     align-items:end;padding:6px 0;scroll-snap-align:start;box-shadow:0 1px var(--sherlock-border)
    }
    body .table-reading-row :is(dt,dd){display:block;overflow-wrap:anywhere;margin:0;font-size:11px;line-height:16px;color:var(--sherlock-muted);text-wrap:pretty}
    body .table-reading-row dt{text-wrap:pretty}
    body .table-reading-row dt span{display:inline-block}
    body .table-reading-row dd{font-size:13px;line-height:19px;font-weight:550;align-self:start;color:var(--sherlock-text)}
    @media(max-width:590px){body .table-reading-row{--reader-column:104px}}
    @media(max-width:350px){body .table-reading-row{--reader-column:clamp(86px,40vw,128px);column-gap:10px}}
    @media(max-width:305px){body .table-reading-row dd{font-size:12px;line-height:18px}}
    @media(max-width:233px){body .table-reading-row{padding-inline:4px;column-gap:8px}}
    /* Adjacent titles, venues and names have similar line lengths.
       Continue the header boundary through each pair of prose cells. */
    body .market-table-wrap tbody td:has(>[data-reading-clip])+td:has(>[data-reading-clip],[data-reading-link]){
      box-shadow:inset 1px 0 color-mix(in srgb,var(--sherlock-border) 70%,transparent)
    }
    body .market-table-wrap td>[data-reading-clip]{
     display:-webkit-box!important;-webkit-line-clamp:2;-webkit-box-orient:vertical;
     max-inline-size:34ch;overflow:hidden!important;white-space:normal!important;
     overflow-wrap:anywhere!important;line-height:17px!important;cursor:pointer
    }
    body .market-table-wrap[data-reader-sets] td>[data-reading-clip]{max-inline-size:none}
    body .market-table-wrap[data-reader-offpage] td>[data-reading-clip]{-webkit-line-clamp:1}
    body .market-table-wrap td>a[data-reading-link]{
     display:inline-flex!important;align-items:center;overflow:hidden!important;
     font-size:0!important;max-width:none!important;white-space:nowrap!important
    }
    body .market-table-wrap td>a[data-reading-link]::before{content:attr(data-reading-link) " ↗";font-size:12px;line-height:20px}
    body .table-reading-row>div[data-reading-summary]{order:1}
    body .table-reading-row:is([data-fields="3"],[data-fields="6"],[data-fields="9"]){
     grid-template-columns:repeat(auto-fit,minmax(min(max(var(--reader-column),calc(33.33% - 8px)),100%),1fr))
    }
    @media(min-width:778px){
     body .table-reading-row:is([data-fields="5"],[data-fields="10"]){grid-template-columns:repeat(5,minmax(0,1fr))}
    }
    /* Leave room for complete timestamps. Six short fields fit in
       two rows of three here, followed by a row of two longer values. */
    @media(min-width:356px) and (max-width:734px){
     body .table-reading-row[data-reading-paired]{grid-template-columns:repeat(6,minmax(0,1fr))}
     body .table-reading-row[data-reading-paired]>div:not([data-reading-wide]){grid-column:span 2}
     body .table-reading-row[data-reading-paired]>div[data-reading-time]{grid-column:span 3}
    }
    @media(max-width:355px){
     body .table-reading-row[data-reading-paired]>div[data-reading-time]{grid-column:1/-1}
    }
    body .table-reading-row>div[data-reading-wide]{grid-column:1/-1}
    body .table-reading-row>div[data-reading-wide] dd{font-weight:450;overflow-wrap:anywhere;text-wrap:wrap}
    body .table-reading-row:has(.filing-triad){--reader-column:132px}
    @media(max-width:349px){
     body .table-reading-row:has(.filing-triad){grid-template-columns:minmax(0,1fr)}
     body .table-reading-row:has(.filing-triad)>div{grid-row:auto;grid-template-rows:auto;grid-template-columns:1fr auto;align-items:center;column-gap:8px}
     body .table-reading-row:has(.filing-triad) dd{text-align:right;align-self:center}
    }
    @media(max-width:253px){body .table-reading-row:has(.filing-triad)>div{padding-block:4px}}
   }
  </style>`
  const note=composedTable&&text(data.note)
  const group=note&&data.body&&note.length>=54&&
    !/(?:缺失|缺少|缺测|失败|不完整|警告|风险|待核|待补|估算|预估|示例|未能|未核|未获取|未覆盖|暂无|停牌|延迟|已过期|不可用|不可比|仅供|不代表|部分数据|不足|注意|异常|模拟|⚠|warning|missing|unavailable)/iu.test(note)&&
    /(?:口径|数据来源|取自|核对|折算|换算|原始单位|交易日历|休市日|统计期|采集时间|单位为|不做复权|未复权)/u.test(note)
  const attr=group?' data-reading-note="'+esc(note)+'"':''
  html=html.replace('</body>',()=>tableStyles+'<script'+attr+'>('+installTableReader.toString()+')();</script></body>')
 }
 // A KPI with no global notes still loses its redundant internal refresh
 // button. The host owns the actual binding and its working refresh entry.
 if(!rows.length&&!cartesian)return html.replace('</body>',style+'</body>');
 function installReadingTabs(){
  const footer=document.querySelector('.component-reading-footer'),data=document.querySelector('body[data-chart-template]:has(svg.template-chart)>details');
  const bar=footer?.querySelector('.component-reading-tabs'),panel=data?.querySelector('.data-scroll');
  const toggle=bar?.querySelector('.component-reading-toggle'),legacyTab=bar?.querySelector('[role=tab]');
  if(!panel||!toggle)return;
  panel.id='component-reading-panel-0';
  toggle.setAttribute('aria-controls',panel.id);
  const render=()=>{
   const expanded=data.open;
   document.body.dataset.componentReadingTabs=expanded?'expanded':'collapsed';
   panel.hidden=!expanded;
   toggle.setAttribute('aria-expanded',String(expanded));
   toggle.textContent=expanded?'收起数据表':'展开数据表';
   window.dispatchEvent(new Event('sherlock-presentation-change'));
  };
  const setOpen=open=>{data.open=open;render();};
  toggle.addEventListener('click',()=>setOpen(!data.open));
  data.addEventListener('toggle',()=>{
   if((toggle.getAttribute('aria-expanded')==='true')!==data.open)render();
  });
  // Keep the old open-only target at its original route for saved interactions.
  legacyTab?.addEventListener('click',()=>setOpen(true));
  legacyTab?.addEventListener('keydown',event=>{
   if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key))setOpen(true);
  });
  bar.hidden=false;render();
 }
 const tabs=cartesian?'<div class="component-reading-tabs" hidden><button class="component-reading-toggle" type="button" aria-expanded="false">展开数据表</button><div role="tablist" hidden><button id="component-reading-tab-0" type="button" role="tab" tabindex="-1">完整数据</button></div></div>':'';
 return html.replace('</body>',`<footer class="component-reading-footer" aria-label="组件数据说明"><details open data-workbench-default-open="component-details-v1"><summary>口径与来源</summary><dl>${rows.join('')}</dl></details>${tabs}</footer>${style}${tabs?'<script>('+installReadingTabs.toString()+')();</script>':''}</body>`);
}
