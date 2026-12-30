import {foldMetricDetail} from './dashboard-detail.js'
import {validOpenTerminalLayout,openTerminalNewsItem} from './openterminal-layout.js'
import {renderCalendarArtifact} from './calendar-artifact.js';
import {CALENDAR_GUIDANCE} from './calendar-template-contract.js';
import {FEED_CONTEXT_CSS} from './feed-context.js';
// Deterministic, offline interactions. Data stays text; only vetted HTTP links leave the frame.
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text = (v, max = 2000) => typeof v === 'string' && v.trim() && v.length <= max;
const url = v => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } };
export const INTERACTIVE_ARTIFACT_PROMPT = [
 '新闻、动态、政策或交易信息流用 news；研究报告库用 reports；事件日历用 calendar；数据监控快照用 dashboard。宿主按类型提供必要交互：列表搜索、分类筛选、详情展开、来源链接或日历月份切换；少量指标的 dashboard 直接展示数据，不套列表工具栏，不必自己编写 HTML/JS。不要把这些交互需求退化成静态表格。',
 'OpenTerminal 新闻布局添加 layoutProfile:"openterminal"，条目可含 publisher 原来源；标题、摘要、日期与来源分层显示。news/reports 格式：{"version":1,"type":"news|reports","title":"标题","items":[{"title":"真实条目标题","summary":"有效摘要","date":"原始日期，日历确定日期用 YYYY-MM-DD，不确定日期保留原文","time":"可选原始时间","category":"分类","url":"真实来源 https 地址（没有则省略）"}]}。1–40 条，至少有摘要或来源；可选 asOf 和 note 为1–2000字的文字，填写来源时点、未取得的研究对象与限制，宿主会在列表前直接显示。条目 publisher 保留原来源或所属公司，不能用不相关记录填补缺失对象；不得伪造链接或日期。',
 CALENDAR_GUIDANCE,
 'dashboard 格式：{"version":1,"type":"dashboard","title":"标题","asOf":"数据时点","items":[{"label":"指标","value":"已核实数值及单位","detail":"定义、周期、缺失说明","url":"真实来源 https 地址（没有则省略）"}]}。默认 4–6 个与需求直接相关的指标，用户指定时遵从用户；仅展示实际获得的数据，没有持续更新服务时标注数据快照。行情面板优先最新价、涨跌幅、成交量或成交额等行情数据；不把数据来源网站、获取失败说明、研究方法放成指标卡，也不默认扩写财报、机构预测或商品价格。',
 '长文本对比只保留关键列，其余字段放可展开详情；来源使用短标签链接，禁止展示整段长网址挤占数据列。'
].join('\n');

export function renderInteractiveArtifact(spec) {
 if(!spec||!validOpenTerminalLayout(spec))return null;
 const ot=spec.layoutProfile==='openterminal';
 if(spec?.type==='calendar')return renderCalendarArtifact(spec);
 if (!['news','reports','calendar','dashboard'].includes(spec?.type)) return null;
 const emptyNews=spec?.type==='news'&&Array.isArray(spec.items)&&!spec.items.length&&spec.note==='本次未取得与用户主题相关的新闻；未用全市场或其他主题内容补齐。';
 if (spec.version !== 1 || !text(spec.title,256) || !Array.isArray(spec.items) || !spec.items.length&&!emptyNews || spec.items.length > 40) return null;
 const dashboard = spec.type === 'dashboard';
 // Journal titles must remain verbatim, including long study subtitles.
 const byline=spec.type==='reports'&&/^(?:Crossref|ScienceDirect RSS) · \d{4}-\d{3}[\dX]$/u.test(spec.sources?.[0]?.label)
 if (dashboard && !text(spec.asOf,256)) return null;
 for(const key of ['asOf','note'])if(spec[key]!==undefined&&!text(spec[key]))return null;
 for (const i of spec.items) {
  if (!i || !text(dashboard ? i.label : i.title,byline?1200:256) || (dashboard ? !text(i.value,256) : !text(i.summary) && !url(i.url))) return null;
  for (const k of ['summary','detail','date','time','category','publisher']) if (i[k] !== undefined && !text(i[k])) return null;
  if (i.url !== undefined && !url(i.url)) return null;
 }
 const categories = [...new Set(spec.items.map(i=>i.category).filter(Boolean))];
 const metricColumns = dashboard ? spec.items.length >= 5 ? 3 : spec.items.length === 4 ? 4 : Math.max(1,spec.items.length) : 1;
 const link = i => i.url ? `<a href="${escape(url(i.url))}" target="_blank" rel="noopener noreferrer">${escape(i.title ?? i.label)} · 来源 ↗</a>` : '<span class="muted">来源链接未提供</span>';
 const cards = spec.items.map(i=>{
  const fold = dashboard && foldMetricDetail(i.detail);
  return `<article class="${dashboard?'research-metric':ot?'ot-news-item':'research-feed-item'}" data-category="${escape(i.category)}" data-month="${escape(i.date?.match(/^\d{4}-\d{2}/)?.[0] ?? '')}" data-date="${escape(i.date)}">${dashboard ? `<h2 class="research-metric-label">${escape(i.label)}</h2><strong class="value research-metric-value">${escape(i.value)}</strong>${i.detail && !fold ? `<p class="research-metric-detail">${escape(i.detail)}</p>` : ''}${(fold || i.url) ? `<details><summary>${fold?'查看口径':'详情'}</summary>${fold ? `<p>${escape(i.detail)}</p>` : ''}${i.url ? link(i) : ''}</details>` : ''}` : ot ? openTerminalNewsItem(i) : `<div class="feed-meta"><time datetime="${escape(i.date ?? '')}">${escape([i.date, i.time].filter(Boolean).join(' '))}</time>${i.category ? `<span class="feed-category">${escape(i.category)}</span>` : ''}${i.publisher ? `<span class="feed-publisher">${escape(i.publisher)}</span>` : ''}</div><div class="feed-copy"><h2>${i.url ? `<a href="${escape(url(i.url))}" target="_blank" rel="noopener noreferrer">${escape(i.title)}</a>` : escape(i.title)}</h2><details class="feed-details"><summary>${escape(i.summary ?? '查看来源')}</summary>${i.url ? `<a href="${escape(url(i.url))}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>` : ''}</details></div>`}</article>`;
 }).join('');
 const context=[!dashboard&&spec.asOf,spec.note].filter(Boolean);
 const html = `<!doctype html><html><head><meta charset="utf-8">${ot&&spec.asOf?`<meta name="sherlock-header-note" content="${escape(spec.asOf)}">`:""}<style>
 body{margin:0;padding:8px 12px 12px;font:12px/18px var(--sherlock-font-sans);color:var(--sherlock-text);background:var(--sherlock-bg)}*{box-sizing:border-box}header{display:flex;gap:12px;align-items:center;flex-wrap:wrap}h1{font-size:18px;margin:0}h2{font-size:12px;line-height:18px;margin:4px 0}input,select,button{font:inherit;padding:7px 10px;border:1px solid var(--sherlock-border);color:inherit;background:var(--sherlock-surface);min-width:0}input{flex:1;min-width:160px}.controls{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}.list{display:grid;grid-template-columns:${dashboard?`repeat(${metricColumns},minmax(0,1fr))`:'1fr'};gap:10px}article{min-width:0;padding:8px 0;border:0;border-bottom:.5px solid var(--sherlock-border);background:var(--sherlock-surface);overflow-wrap:anywhere}article[hidden]{display:none}.meta,.muted{font-size:12px;color:var(--sherlock-muted)}.value{display:block;font-size:27px;font-variant-numeric:tabular-nums}summary{cursor:pointer}details p{white-space:pre-wrap}a{color:inherit;text-underline-offset:3px}button{cursor:pointer}button[aria-pressed=true]{background:var(--sherlock-control-primary);color:var(--sherlock-control-on-primary)}
 @media(max-width:420px){.list.research-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .research-metric{padding:6px 10px 4px;border:0;border-radius:5px;min-height:64px;background:var(--sherlock-surface-muted)}.research-metric-label{font-size:11px;line-height:14px;font-weight:400;color:var(--sherlock-muted);margin:0}.research-metric-value{font-size:23px;line-height:26px;font-weight:500;padding-top:3px}.research-metric-detail{font-size:11px;line-height:11px;color:var(--sherlock-muted);margin:0}.research-metric details{font-size:11px;line-height:14px}.controls{margin:4px 0 7px;gap:6px;align-items:center}.controls input,.controls select,.controls button{height:27px;padding:3px 7px;font-size:11px;border-radius:4px}.controls input{min-width:120px}.controls button{white-space:nowrap}.meta,.muted{font-size:11px;line-height:16px}details p{margin:8px 0}.research-feed-item:first-child{padding-top:0}
  body[data-research-kind="news"],body[data-research-kind="reports"]{padding:6px 10px 10px;background:var(--sherlock-surface)}.research-feed{gap:0}.research-feed-item{display:grid;grid-template-columns:104px minmax(0,1fr);column-gap:10px;padding:6px 2px 7px;min-height:52px;border-bottom:.5px solid var(--sherlock-border)}.research-feed-item:first-child{padding-top:6px}.feed-meta{display:flex;flex-direction:column;align-items:flex-start;gap:2px;white-space:nowrap;color:var(--sherlock-muted);font-size:11px;line-height:14px;font-variant-numeric:tabular-nums}.feed-category{padding:0 4px;border-radius:2px;background:var(--sherlock-surface-muted);color:var(--sherlock-chart-1);font-size:11px;line-height:14px}.feed-copy{min-width:0}.feed-copy h2{margin:0;font-size:12px;line-height:16px;font-weight:600;color:var(--sherlock-text)}.feed-details{margin:1px 0 0;color:var(--sherlock-muted);font-size:11px;line-height:14px}.feed-details summary{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden;cursor:pointer;list-style:none;color:var(--sherlock-muted)}.feed-details summary::-webkit-details-marker{display:none}.feed-details[open] summary{-webkit-line-clamp:unset}.feed-details a{display:inline-block;margin-top:3px;font-size:11px;color:var(--sherlock-link)}body[data-research-kind="news"] #count,body[data-research-kind="reports"] #count{margin:0 0 3px;font-size:11px}.research-feed-item:focus-within{background:var(--sherlock-surface-muted)}@media(max-width:390px){.research-feed-item{grid-template-columns:1fr;row-gap:2px}.feed-meta{flex-direction:row;gap:6px}.controls{flex-wrap:wrap}}

 ${FEED_CONTEXT_CSS}
 </style></head><body${ot?' data-layout-profile="openterminal"':''} data-research-kind="${spec.type}" aria-label="${escape(spec.title)}">${dashboard?`<p class="muted">数据快照 · ${escape(spec.asOf)}</p>`:''}${context.length?`<aside class="feed-context" aria-label="数据来源与范围说明">${context.map(value=>`<p>${escape(value)}</p>`).join('')}</aside>`:''}${!dashboard ? `<div class="controls"><input id="search" aria-label="搜索条目" placeholder="搜索标题与内容"><select id="category" aria-label="筛选分类"><option value="">全部分类</option>${categories.map(c=>`<option>${escape(c)}</option>`).join('')}</select><button id="expand">${ot?'收起全部':'展开全部'}</button></div>` : ''}${!dashboard ? '<p id="count" class="muted" role="status"></p>' : ''}<main class="list ${dashboard?'research-metrics':'research-feed'}">${cards}</main><p id="empty" hidden>没有符合条件的条目，请调整筛选。</p><script>
 const all=Array.from(document.querySelectorAll('article')),search=document.getElementById('search'),category=document.getElementById('category');let expanded=${ot};
 document.querySelectorAll('.ot-news-copy details').forEach(d=>d.addEventListener('toggle',()=>{d.querySelector('summary').textContent=d.open?'收起摘要':'展开摘要'}));
 function filter(){let count=0;all.forEach(a=>{a.hidden=!(a.textContent.toLowerCase().includes((search?.value ?? '').toLowerCase())&&(!category?.value||a.dataset.category===category.value));if(!a.hidden)count++});if(document.getElementById('count'))document.getElementById('count').textContent=count+' / '+all.length+' 条';document.getElementById('empty').hidden=count>0}
 if(search)search.oninput=filter;if(category)category.onchange=filter;if(document.getElementById('expand'))document.getElementById('expand').onclick=()=>{expanded=!expanded;document.querySelectorAll('details').forEach(d=>d.open=expanded);document.getElementById('expand').textContent=expanded?'收起全部':'展开全部'};
 filter();
 </script></body></html>`;
 return {version:1,type:'html',title:spec.title,html};
}
