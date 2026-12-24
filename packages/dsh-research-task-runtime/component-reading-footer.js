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
 if(!kpi&&!chart&&!market)return html;
 // Replace only our previous display layer. The original model and every
 // existing control remain in their original DOM positions for saved replay.
 html=html.replace(/<footer class="component-reading-footer"[^]*?<\/footer>/u,'').replace(/<style data-component-reading-footer="v(?:[1-9]|1[0-2])">[^]*?<\/style>/u,'').replace(/<script>\(function installReadingTabs\(\)[^]*?<\/script>/u,'');
 // Only real disclosure markup in verified host templates receives the new
 // default. Source JSON and executable strings must remain byte-for-byte intact.
 const ranges=kpi&&html.includes('<section class="indicator-grid range-groups"')
 html=html.replace(/<(script|style|textarea)\b[^>]*>[^]*?<\/\1\s*>|<details\b[^>]*>/giu,tag=>{
  if(!/^<details\b/i.test(tag))return tag;
  if(ranges&&/\sclass="indicator-tile"/u.test(tag))return tag;
  if(/\sdata-component-narrative\b|\sclass="market-methodology"/u.test(tag))return tag.replace(/\sopen(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=\s|>)/i,'');
  if(!/\sdata-workbench-default-open\s*=/i.test(tag))tag=tag.slice(0,-1)+' data-workbench-default-open="component-details-v1">';
  if(cartesian||relationship)return tag.replace(/\sopen(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=\s|>)/i,'');
  return /\sopen(?:\s|=|>)/i.test(tag)?tag:tag.slice(0,-1)+' open>';
 });
 if(kpi&&!ranges)html=html.replaceAll('current={version:1,open:[]}','current={version:1,open:tiles.map((_,i)=>i)}').replaceAll('current=valid(s)?s:{version:1,open:[]}','current=valid(s)?s:{version:1,open:tiles.map((_,i)=>i)}');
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
