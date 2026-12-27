import {NOTE_TOOLBAR_GEOMETRY_CSS} from './note-toolbar-style.js'
import {OPEN_TERMINAL_LAYOUT_CSS} from './openterminal-layout.js'
import {TIMELINE_PRESENTATION_CSS,WORKBENCH_TIMELINE_CSS} from './timeline-presentation.js';
import {KPI_PRESENTATION_CSS} from './kpi-presentation.js';
import {RANGE_CSS} from './kpi-range.js';
import {WORKBENCH_MODE_CSS} from './workbench-style.js'
import {MARKET_READING_CSS} from './workbench-market-reading.js'
import {CALENDAR_PRESENTATION_CSS} from './calendar-presentation.js'
import {WORKBENCH_TABLE_COLUMNS_CSS} from './workbench-table-columns.js'
// Presentation only: the artifact's data, DOM and event handlers stay intact.
export const WORKBENCH_DISCLOSURE_CSS = `
body details:not(.ew-dividend-event)>summary{list-style:none!important;cursor:pointer;position:relative;padding-inline-start:18px!important}
body details:not(.ew-dividend-event)>summary::-webkit-details-marker{display:none}
body details:not(.ew-dividend-event)>summary::before{content:'';display:block;position:absolute;inset-inline-start:0;top:calc(.5lh - 6px);width:12px;height:12px;margin:0;flex:0 0 12px;background:currentColor;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' fill='none' stroke='black' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/contain no-repeat;transform:rotate(-90deg);transform-origin:center}
body details[open]:not(.ew-dividend-event)>summary::before{transform:rotate(0deg)}
/* Narrative summaries already center their text in a padded flex row. */
body details[data-component-narrative]>summary{padding-inline-start:4px!important}
body details[data-component-narrative]>summary::before{position:static}
/* Price-volume labels are centered in a padded flex row. Saved cards use the same markup. */
body .price-volume>details>summary::before{top:50%;translate:0 -50%}
`
export const WORKBENCH_PRESENTATION_CSS = `/* EWORK_OPENBB_COMPONENT_V1 */
@layer ework-workbench {
:root{--sherlock-price-up:#df4f57!important;--sherlock-price-down:#00a83e!important}
:root[data-sherlock-theme="dark"]{--sherlock-price-up:#ee5962!important;--sherlock-price-down:#00c84a!important}
:root{--sherlock-bg:#fff!important;--sherlock-surface:#fff!important;--sherlock-surface-muted:#f4f4f6!important;--sherlock-text:#25252b!important;--sherlock-muted:#777781!important;--sherlock-border:#dedee3!important;--sherlock-row-alternate:#f4f4f6!important;--sherlock-row-selected:#e8f2fc!important;--sherlock-control-bg:#f4f4f6!important;--sherlock-control-border:#d1d1d8!important;--sherlock-control-text:#25252b!important;--sherlock-control-primary:#168cf0!important;--sherlock-control-on-primary:#fff!important;--sherlock-link:#168cf0!important;--sherlock-chart-label:#777781!important;--sherlock-chart-grid:#dedee3!important;--sherlock-chart-crosshair:#a0a0ab!important;--sherlock-market-positive:#00a83e!important;--sherlock-market-negative:#df4f57!important}
:root[data-sherlock-theme="dark"]{--sherlock-bg:#151518!important;--sherlock-surface:#151518!important;--sherlock-surface-muted:#24242b!important;--sherlock-text:#e8e8ed!important;--sherlock-muted:#a0a0ab!important;--sherlock-border:#303036!important;--sherlock-row-alternate:#24242b!important;--sherlock-row-selected:#223147!important;--sherlock-control-bg:#1d1d23!important;--sherlock-control-border:#45454e!important;--sherlock-control-text:#e8e8ed!important;--sherlock-chart-label:#a0a0ab!important;--sherlock-chart-grid:#3c3c43!important;--sherlock-market-positive:#00c84a!important;--sherlock-market-negative:#ee5962!important}
:root{--sherlock-font-sans:Inter,"Noto Sans SC",system-ui,sans-serif!important;--sherlock-font-mono:Inter,"Noto Sans SC",system-ui,sans-serif!important;--sherlock-chart-1:#5b9bd5!important;--sherlock-chart-2:#f2a746!important;--sherlock-chart-3:#509760!important;--sherlock-chart-4:#ded800!important;--sherlock-chart-5:#25b6cd!important;--sherlock-chart-6:#9b73c5!important;--sherlock-market-table-text:var(--sherlock-text)!important;--sherlock-market-table-muted:var(--sherlock-muted)!important;--sherlock-market-table-heading:var(--sherlock-surface-muted)!important;--sherlock-market-row-highlight:var(--sherlock-surface)!important;--sherlock-market-row-alternate:var(--sherlock-row-alternate)!important;--terminal-heading:var(--sherlock-text)!important;--terminal-link:var(--sherlock-link)!important;--fund-bg:var(--sherlock-bg)!important;--fund-surface:var(--sherlock-surface)!important;--fund-muted:var(--sherlock-surface-muted)!important;--fund-row:var(--sherlock-row-alternate)!important;--fund-text:var(--sherlock-text)!important;--fund-secondary:var(--sherlock-muted)!important;--fund-line:var(--sherlock-border)!important;--fund-track:var(--sherlock-surface-muted)!important;--fund-blue:var(--sherlock-chart-1)!important;--fund-cyan:var(--sherlock-chart-5)!important;--fund-positive:var(--sherlock-market-positive)!important}
/* A nonempty source attribute annotates its owner; it does not turn the
   business container into a source-only block. Preserve saved DOM/handlers. */
body :is([data-component-source-info=""],.source-info,.chart-source):not([data-component-source-info]:not([data-component-source-info=""])):not(:has(table,svg,canvas,button,input,select,textarea,[data-sherlock-structure],[data-node-id])){display:none!important}
html,body{background:var(--sherlock-bg)!important;color:var(--sherlock-text)!important;font:400 12px/18px var(--sherlock-font-sans)!important;font-variant-numeric:tabular-nums!important;scrollbar-width:thin;scrollbar-color:var(--sherlock-scrollbar-thumb,#0000001a) transparent}
body{margin:0!important;padding:8px 10px!important;box-sizing:border-box!important;min-width:0!important;min-height:0!important;overflow:auto!important;backdrop-filter:none!important}
body :is(p,span,label,div,button,input,select,textarea,th,td,summary,small,strong,h1,h2,h3,h4){font-family:var(--sherlock-font-sans)!important}
body :is(button,input,select,textarea){font-size:12px!important;line-height:18px!important;border-radius:3px!important;box-shadow:none!important;accent-color:var(--sherlock-control-primary)}
${NOTE_TOOLBAR_GEOMETRY_CSS}
/* Record selectors and evidence headers can contain several lines. Keep the
   toolbar minimum, while allowing their content to determine the height. */
body :is(button:not(.market-tile),[role="button"]:not(rect):not(circle)){height:auto!important;min-height:26px!important;padding:4px 8px!important}
body :is(input,select,textarea){background:var(--sherlock-control-bg)!important;color:var(--sherlock-control-text)!important;border:1px solid var(--sherlock-control-border)!important;padding:2px 7px!important;box-sizing:border-box!important;min-width:0!important;max-width:100%!important}
body :is(input,textarea)::placeholder{color:var(--sherlock-control-muted,var(--sherlock-muted))!important;opacity:1}
body :is(input:not([type="checkbox"]):not([type="radio"]),select){height:26px!important;min-height:26px!important}
body :is(button,input,select,textarea):focus-visible{outline:1px solid var(--sherlock-control-primary)!important;outline-offset:-1px!important}
body :is(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]),select,textarea):focus{border-color:var(--sherlock-control-primary)!important;outline:1px solid var(--sherlock-control-primary)!important;outline-offset:-1px!important}
body :is(.controls,.fund-filters,.fund-industry-filters,.market-candle-controls,.price-volume-controls,.order-book-controls,.fund-flow-controls,.valuation-controls,.equity-controls,.risk-controls,.event-filters,.terminal-table-toolbar){gap:6px!important;flex-wrap:wrap!important}
body :is(.controls,.fund-filters,.fund-industry-filters,.market-candle-controls,.price-volume-controls,.order-book-controls,.fund-flow-controls,.valuation-controls,.equity-controls,.risk-controls,.event-filters,.terminal-table-toolbar) button{background:var(--sherlock-control-bg)!important;color:var(--sherlock-control-text)!important;border:1px solid var(--sherlock-control-border)!important;min-height:26px!important;padding:2px 7px!important}
body button[aria-pressed="true"]:not(:where(.market-tile)){background-color:var(--sherlock-control-primary)!important;color:var(--sherlock-control-on-primary)!important;border-color:var(--sherlock-control-primary)!important}
body .series-controls button[aria-pressed="true"]{background:var(--sherlock-row-selected)!important;color:var(--sherlock-control-text)!important}
body[data-research-kind="view"] .dv-section h3:has([data-toggle-record-key]){display:flex!important;justify-content:space-between!important;align-items:center!important;gap:10px!important}
body[data-research-kind="view"] .dv-section [data-toggle-record-key]{flex:none!important;font-size:11px!important;font-weight:400!important;min-height:24px!important;line-height:18px!important;padding:2px 3px!important;border:0!important;background:none!important;color:var(--sherlock-control-primary)!important}
body[data-research-kind="view"] .dv-section [data-toggle-record-key]:hover{background:var(--sherlock-control-bg)!important}
body[data-research-kind="view"] .dv-section:has(.dv-records:not([data-record-pages])>colgroup) [data-toggle-record-key],
body[data-research-kind="view"] .dv-records[data-fold-record-key]:is([data-record-pages],:not(:has(>colgroup))) .dv-identity{display:none!important}
body[data-research-kind="view"] .dv-records[data-fold-record-key]:not(:has(>colgroup)) tr>*:nth-child(2){position:sticky!important;left:0!important;z-index:1!important;box-shadow:1px 0 var(--sherlock-border)!important}
body[data-research-kind="view"] .dv-records[data-fold-record-key]:not(:has(>colgroup)) tbody td:nth-child(2){background:inherit!important}
@container dv (min-width:640px){
 body[data-research-kind="view"] .dv-main[data-layout=stack] .dv-detail dl{grid-template-columns:repeat(2,minmax(100px,18%) minmax(0,1fr))!important}
 body[data-research-kind="view"] .dv-main[data-layout=stack] .dv-detail dd{padding-right:16px!important}
}
@container dv (min-width:1000px){
 body[data-research-kind="view"] .dv-main[data-layout=stack] .dv-detail dl{grid-template-columns:repeat(3,minmax(100px,12%) minmax(0,1fr))!important}
}
/* Opaque backgrounds keep a moving cell from bleeding through either
   pinned edge. Use the same row colour on keys, values and controls. */
html body[data-research-kind="view"] .dv-records tbody tr{--record-row-fill:var(--sherlock-bg)}
html body[data-research-kind="view"] .dv-records tbody tr:nth-child(even){--record-row-fill:var(--sherlock-row-alternate)}
html body[data-research-kind="view"] .dv-records tbody tr:hover{
 --record-row-fill:color-mix(in srgb,var(--sherlock-control-primary) 7%,var(--sherlock-bg))
}
html body[data-research-kind="view"] .dv-records tbody tr[aria-selected=true]{
 --record-row-fill:color-mix(in srgb,var(--sherlock-control-primary) 10%,var(--sherlock-bg));
 --record-rule:color-mix(in srgb,var(--sherlock-control-primary) 32%,transparent)
}
html body[data-research-kind="view"] .dv-records tr>.dv-actions{
 position:sticky!important;right:0!important;z-index:3;
 background:var(--record-row-fill,var(--sherlock-bg))!important;box-shadow:inset 1px 0 var(--sherlock-border)!important;
 text-align:center!important;padding-inline:6px!important
}
html body[data-research-kind="view"] .dv-records tr>th.dv-actions{z-index:6;background:var(--sherlock-surface-muted)!important}
html body[data-research-kind="view"] .dv-records[data-fixed-record-rank] tr>.dv-rank{
 position:sticky!important;left:0!important;z-index:2
}
html body[data-research-kind="view"] .dv-records[data-record-pages] th>button[data-view-sort]{
 position:relative!important;display:block!important;box-sizing:border-box;min-width:0!important;
 padding-inline:0 11px!important;white-space:normal!important;overflow-wrap:anywhere!important;text-wrap:balance
}
html body[data-research-kind="view"] .dv-records[data-record-pages] th>button[data-view-sort]::after{
 position:absolute;right:0;top:50%;transform:translateY(-50%);margin:0!important
}
html body[data-research-kind="view"] .dv-records[data-record-pages] th[data-column-align=right]>button[data-view-sort]{padding-inline:11px 0!important}
html body[data-research-kind="view"] .dv-records[data-record-pages] th[data-column-align=right]>button[data-view-sort]::after{right:auto;left:0}
html body[data-research-kind="view"] .dv-records[data-record-pages] tr>.dv-rank{
 padding-inline:4px!important;text-align:center!important
}
html body[data-research-kind="view"] .dv-records[data-record-pages] tr>.dv-actions{
 padding-inline:5px!important;min-width:68px!important
}
html body[data-research-kind="view"] .dv-records[data-record-pages] .dv-action-buttons{gap:2px}
html body[data-research-kind="view"] .dv-records[data-record-pages] .dv-action-buttons button{
 width:27px!important;min-width:27px!important
}
/* Keep the record identity next to every metric in a narrow sortable table. */
html body[data-research-kind="view"] .dv-records[data-stack-record-actions] tr>.dv-actions{
 min-width:0!important;white-space:normal!important;padding-inline:4px!important;text-wrap:balance
}
html body[data-research-kind="view"] .dv-records[data-stack-record-actions] .dv-action-buttons{
 flex-direction:column;align-items:center;gap:0
}
html body[data-research-kind="view"] .dv-records[data-stack-record-actions] .dv-action-buttons button{
 height:22px!important;min-height:22px!important
}
html body[data-research-kind="view"] .dv-records[data-fixed-record-rank] tr>:is(.dv-identity,.dv-records[data-fold-record-key] tr>:nth-child(3)){position:sticky!important;left:46px!important;z-index:2}
html body[data-research-kind="view"] .dv-records[data-fixed-record-rank] tr>th:is(.dv-rank,.dv-identity,.dv-records[data-fold-record-key] tr>:nth-child(3)){
 z-index:6!important;background:var(--sherlock-surface-muted)!important
}
html body[data-research-kind="view"] .dv-records[data-fixed-record-rank] tr>td:is(.dv-rank,.dv-identity,.dv-records[data-fold-record-key] tr>:nth-child(3)){
 background:var(--record-row-fill)!important
}
html body[data-research-kind="view"] .dv-records[data-record-pages] tr>[data-fixed-record-key]{
 position:sticky!important;left:var(--record-left)!important;z-index:2;box-shadow:1px 0 var(--sherlock-border)
}
html body[data-research-kind="view"] .dv-records[data-peer-needed] tr>[data-record-peer]::after{
 content:attr(data-record-peer);display:block;font-size:11px;font-weight:450;
 line-height:15px;color:var(--sherlock-muted);overflow-wrap:anywhere;white-space:normal
}
html body[data-research-kind="view"] .dv-records[data-record-pages] th[data-fixed-record-key]{
 z-index:5;background:var(--sherlock-surface-muted)!important
}
html body[data-research-kind="view"] .dv-records[data-record-pages] td[data-fixed-record-key]{background:var(--record-row-fill)!important}
html body[data-research-kind="view"] .dv-shell .dv-records tbody tr[aria-selected=true]>td{
 background:var(--record-row-fill)!important;
 box-shadow:inset 0 1px var(--record-rule),inset 0 -1px var(--record-rule)!important
}
html body[data-research-kind="view"] .dv-records tr[aria-selected=true]>td:first-child,
html body[data-research-kind="view"] .dv-records[data-fold-record-key] tr[aria-selected=true]>.dv-identity:first-child+td{
 box-shadow:inset 2px 0 var(--sherlock-control-primary),inset 0 1px var(--record-rule),inset 0 -1px var(--record-rule)!important
}
html body[data-research-kind="view"] .dv-records[data-record-pages] td>a{
 white-space:nowrap!important;max-inline-size:100%!important;text-overflow:ellipsis!important;overflow:hidden!important
}
html body[data-research-kind="view"] .dv-section h3[data-record-tools]{
 display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:5px 9px!important;flex-wrap:wrap!important;
 padding-bottom:7px!important;margin-bottom:7px!important;border-bottom:1px solid var(--sherlock-border);
 font-weight:400!important
}
html body[data-research-kind="view"] [data-record-tools] .dv-search{
 min-width:min(100%,100px)!important;flex:1 1 110px!important;max-width:224px!important;border:0!important
}
html body[data-research-kind="view"] [data-record-tools] .dv-count{margin-left:0}
html body[data-research-kind="view"] [data-record-tools] [data-record-columns]{margin-left:auto!important}
@container dv (max-width:363px){
 html body[data-research-kind="view"] [data-record-tools] .dv-search{max-width:none!important;flex-basis:calc(100% - 125px)!important}
 html body[data-research-kind="view"] [data-record-tools] .dv-count{margin-left:auto}
}
@container dv (max-width:241px){
 html body[data-research-kind="view"] .dv-section h3[data-record-tools]{
  display:grid!important;grid-template-columns:minmax(0,1fr) auto
 }
 html body[data-research-kind="view"] [data-record-tools] .dv-search{min-width:0!important;width:100%!important}
 html body[data-research-kind="view"] .dv-section h3[data-record-tools] [data-toggle-record-key]{margin-left:0!important;justify-self:start}
 html body[data-research-kind="view"] .dv-section h3[data-record-tools] [data-record-columns]:not([hidden]){justify-self:end;padding-left:0;border:0}
}
@container dv (max-width:282px){
 html body[data-research-kind="view"] .dv-records[data-record-pages] td:not(.dv-actions,.dv-rank){padding-inline:5px!important;font-size:11px!important}
 html body[data-research-kind="view"] .dv-records[data-record-pages] .dv-record-select{font-size:11px!important}
}
html body[data-research-kind="view"] .dv-records [data-record-stamp]{
 display:inline-block;max-width:100%;font:inherit;line-height:17px;vertical-align:middle;overflow-wrap:anywhere
}
html body[data-research-kind="view"] .dv-records [data-record-stamp]>span{
 display:block;color:var(--sherlock-muted);font-size:11px;line-height:16px
}
html body[data-research-kind="view"] .dv-records [data-record-source]{
 display:inline-block;max-width:100%;line-height:22px;color:var(--sherlock-control-primary)!important;
 vertical-align:middle;white-space:nowrap;overflow:hidden;text-overflow:ellipsis
}
html body[data-research-kind="view"] .dv-records [data-record-source]::after{content:'GitHub ↗'}
html body[data-research-kind="view"] .dv-records [data-record-source]:hover{text-decoration:underline!important}
html body[data-research-kind="view"] .dv-records :is([data-record-stamp]>i,[data-record-source]>span){
 display:inline-block;width:0;height:1px;overflow:hidden;white-space:nowrap
}
html body[data-research-kind="view"] .dv-records[data-context-column]:has([data-record-amount]) .dv-number{
 padding-inline:5px!important
}
html body[data-research-kind="view"] .dv-records[data-context-column] td:has(>[data-record-amount])+td:has(>[data-record-amount]){
 background-image:linear-gradient(var(--sherlock-border),var(--sherlock-border))!important;
 background-position:left center!important;background-repeat:no-repeat!important;
 background-size:1px calc(100% - 14px)!important
}
@container dv (max-width:194px){
 html body[data-research-kind="view"] .dv-records[data-peer-needed] td[data-record-peer]::after{
  margin-inline-end:-3px;letter-spacing:-.02em
 }
}
html body[data-research-kind="view"] .dv-records [data-record-amount]{
 display:inline-block;white-space:nowrap;font-variant-numeric:tabular-nums
}
html body[data-research-kind="view"] [data-record-amount]>span:not([data-record-decimal]){padding-inline-start:.21em}
html body[data-research-kind="view"] [data-record-decimal]{display:inline-block;text-align:left!important}
html body[data-research-kind="view"] [data-record-unit]{display:inline-block!important;inline-size:0!important;height:1px!important;overflow:hidden!important;white-space:nowrap!important;vertical-align:middle}
html body[data-research-kind="view"] :is([data-record-subject],[data-record-measure]){display:inline-block;max-width:100%;vertical-align:top}
html body[data-research-kind="view"] [data-record-measure]{font-size:11px;color:var(--sherlock-muted);font-weight:400;text-spacing-trim:space-all;overflow-wrap:anywhere!important}
html body[data-research-kind="view"] .dv-record-select{font-variant-numeric:tabular-nums!important}
html body[data-research-kind="view"] [data-record-name]{display:inline-block;max-width:100%;vertical-align:top}
html body[data-research-kind="view"] .dv-records[data-record-pages] .dv-record-select{
 white-space:normal!important;overflow-wrap:anywhere!important;max-inline-size:100%!important
}
html body[data-research-kind="view"] .dv-table-wrap:has(>table[data-record-pages]){scroll-snap-type:x mandatory}
html body[data-research-kind="view"] .dv-records th[data-record-start]{scroll-snap-align:start}
html body[data-research-kind="view"] .dv-action-buttons button{
 background:transparent!important;border:none!important;box-shadow:none!important;min-width:28px!important;
 padding:0!important;height:26px!important;min-height:26px!important;font-weight:500!important
}
html body[data-research-kind="view"] .dv-action-buttons button:enabled:hover{background:var(--sherlock-control-bg)!important;color:var(--sherlock-control-primary)!important}
html body[data-research-kind="view"] .dv-records[data-release-actions] tr>.dv-actions{right:auto!important}
html body[data-research-kind="view"] .dv-records[data-release-key] tr>.dv-identity,
html body[data-research-kind="view"] .dv-records[data-fold-record-key][data-release-key]:not(:has(>colgroup)) tr>*:nth-child(2){left:auto!important;box-shadow:none!important}
html body[data-research-kind="view"] [data-record-actions]{
 display:inline-flex;gap:7px;align-items:center;max-width:100%;flex-wrap:wrap;justify-content:flex-end;margin-left:auto
}
html body[data-research-kind="view"] .dv-section [data-record-actions]>[data-toggle-record-key]{margin-left:0!important}
/* Keep the match count with the search and the related selectors together.
   The calendar control stays at the trailing edge of the toolbar. */
@container dv (min-width:501px){
 html body[data-research-kind="view"] .dv-toolbar:has(label)>.dv-search{order:-2}
 html body[data-research-kind="view"] .dv-toolbar:has(label)>.dv-count{order:-1;margin-inline:0 auto!important}
}
@container dv (max-width:500px){
 html body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3)))>label{
  justify-self:stretch!important
 }
}
@container dv (max-width:358px){
 html body[data-research-kind="view"] .dv-toolbar:has(>label:only-of-type){
  display:grid!important;grid-template-columns:minmax(0,1fr) auto
 }
 html body[data-research-kind="view"] .dv-toolbar:has(>label:only-of-type)>.dv-count{order:-1}
 html body[data-research-kind="view"] .dv-toolbar:has(>label:only-of-type)>.dv-search{
  order:-2;min-width:0!important;width:100%!important
 }
 html body[data-research-kind="view"] .dv-toolbar>label:only-of-type select{max-width:none!important}
 html body[data-research-kind="view"] .dv-toolbar>label:only-of-type{
  grid-column:1/-1;grid-template-columns:auto minmax(55px,1fr)
 }
}
@container dv (max-width:258px){
 html body[data-research-kind="view"] .dv-toolbar .dv-count{line-height:15px!important;text-wrap:balance}
 html body[data-research-kind="view"] .dv-toolbar .dv-search{padding-inline:5px!important;font-size:11px!important}
 html body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3)))>.dv-count{
  font-size:10.5px!important;letter-spacing:-.15px
 }
}
html body[data-research-kind="view"] .dv-section h3:has([data-record-columns]:not([hidden])){
 display:flex!important;align-items:center!important;justify-content:flex-start!important;
 gap:4px 8px!important;flex-wrap:wrap!important
}
html body[data-research-kind="view"] .dv-section [data-toggle-record-key]{margin-left:auto!important}
html body[data-research-kind="view"] [data-record-columns]:not([hidden]){
 display:inline-flex!important;align-items:center!important;gap:2px!important;flex:none!important;margin-left:auto!important
}
html body[data-research-kind="view"] h3:has([data-toggle-record-key]):not(:has(+.dv-table-wrap .dv-records:not([data-record-pages])>colgroup)) [data-record-columns]:not([hidden]){
 margin-left:0!important;border-left:1px solid var(--sherlock-border);padding-left:6px
}
html body[data-research-kind="view"] [data-record-columns] button{
 display:grid!important;place-items:center!important;min-width:24px!important;width:24px!important;height:24px!important;min-height:24px!important;
 padding:0!important;background:none!important;border:0!important;color:var(--sherlock-text)!important
}
html body[data-research-kind="view"] [data-record-columns]:has(select:not([hidden])){position:relative}
html body[data-research-kind="view"] [data-record-columns]:has(select:not([hidden]))::before{
 content:attr(data-record-page-label);position:absolute;z-index:1;inset-inline:26px;text-align:center;pointer-events:none;
 font:400 11px/24px var(--sherlock-font-sans);font-variant-numeric:tabular-nums;color:var(--sherlock-muted)
}
html body[data-research-kind="view"] [data-record-page-picker]:not([hidden]){
 display:block!important;inline-size:42px!important;min-width:42px!important;height:24px!important;min-height:24px!important;
 padding:0!important;appearance:none!important;color:transparent!important;background:none!important;
 border:none!important;border-radius:3px!important;box-shadow:none!important;cursor:pointer
}
html body[data-research-kind="view"] [data-record-page-picker] option{color:var(--sherlock-text);background:var(--sherlock-bg)}
html body[data-research-kind="view"] [data-record-page-picker]:hover{background:var(--sherlock-control-bg)!important}
html body[data-research-kind="view"] [data-record-columns] button::before{
 content:"";width:6px;height:6px;box-sizing:border-box;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)
}
html body[data-research-kind="view"] [data-record-columns] button:first-child::before{transform:rotate(135deg)}
html body[data-research-kind="view"] [data-record-columns] button:hover:enabled{background:var(--sherlock-control-bg)!important;color:var(--sherlock-control-primary)!important}
html body[data-research-kind="view"] [data-record-columns] button:disabled{opacity:.32!important}
body[data-research-kind="view"] .dv-records tr[data-record-break]>td{border-top:1px solid color-mix(in srgb,var(--sherlock-text) 24%,var(--sherlock-border))!important}
body[data-research-kind="view"] .dv-records tr[data-record-break]>td,
body[data-research-kind="view"] .dv-records tr:has(+tr[data-record-break])>td{padding-block:6px!important}
body[data-research-kind="view"] .dv-records[data-fold-record-key]:not(:has(>colgroup)) tr:focus-visible td:nth-child(2){box-shadow:inset 2px 0 var(--sherlock-control-primary),inset 0 2px var(--sherlock-control-primary),inset 0 -2px var(--sherlock-control-primary)!important}

/* Dataset views share the title gutter. Keep the record-first search below
   a short table, and group filters above all other sections. */
body[data-research-kind="view"] .dv-shell{padding:0!important;gap:8px!important;font-size:12px!important;line-height:18px!important}
body[data-research-kind="view"] .dv-heading{font-size:13px!important;line-height:20px!important;margin:0!important}
body[data-research-kind="view"] .dv-heading+.dv-meta{margin-top:-5px!important}
body[data-research-kind="view"] :is(.dv-toolbar,.dv-compare-controls,.dv-pagination){gap:6px 12px!important;flex-wrap:wrap!important}
body[data-research-kind="view"] .dv-shell:not([data-records-first])>.dv-toolbar{border-bottom:1px solid var(--sherlock-border)!important;padding-bottom:8px!important}
body[data-research-kind="view"] .dv-toolbar :is(.dv-search,select),
body[data-research-kind="view"] :is(.dv-compare-controls,.dv-pagination) select{border:0!important;max-width:min(100%,224px)!important}
body[data-research-kind="view"] .dv-search{flex:1 1 136px!important;min-width:min(112px,100%)!important}
body[data-research-kind="view"] :is(.dv-toolbar,.dv-compare-controls) label{gap:6px!important;max-width:100%!important;overflow-wrap:anywhere!important}
body[data-research-kind="view"] :is(.dv-count,.dv-pagination output){color:var(--sherlock-muted)!important;font-size:11px!important}
/* Calendar filters follow the status count at the trailing edge. */
body[data-research-kind="view"] .dv-toolbar label:has(select:is([data-view-filter="year" i],[data-view-filter="period" i],[data-view-filter="date" i],[aria-label*="日期"],[aria-label*="时间"],[aria-label*="报告期"],[aria-label*="年份"],[aria-label*="年度"],[aria-label*="月份"],[aria-label*="季度"])){
 order:1;flex:0 1 auto!important
}
body[data-research-kind="view"] .dv-toolbar{justify-content:flex-end!important}
/* When two filters wrap, keep the match count on the search line and put
   both filters together. The period keeps its trailing position. */
@container dv (max-width:500px){
 body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3))){
  display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px!important
 }
 body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3)))>.dv-search{
  width:100%!important;min-width:0!important;max-width:none!important;order:-2
 }
 body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3)))>.dv-count{
  order:-1;max-width:100%;white-space:normal!important;text-align:right
 }
 body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3))) label:has(select:is([data-view-filter="year" i],[data-view-filter="period" i],[data-view-filter="date" i],[aria-label*="日期"],[aria-label*="时间"],[aria-label*="报告期"],[aria-label*="年份"],[aria-label*="年度"],[aria-label*="月份"],[aria-label*="季度"])){
  justify-self:end
 }
 body[data-research-kind="view"] .dv-toolbar label>select{min-width:0!important}
}
/* Give the field name its natural width before shrinking a long option.
   In the smallest panels reserve one line per filter, not per character. */
body[data-research-kind="view"] .dv-toolbar label:has(>select){
 display:grid!important;grid-template-columns:auto minmax(55px,1fr);align-items:center!important;
 min-width:0!important;max-width:100%!important;line-height:18px!important
}
body[data-research-kind="view"] .dv-toolbar label>select{min-width:0!important;width:100%!important;text-overflow:ellipsis!important}
@container dv (max-width:288px){
 body[data-research-kind="view"] .dv-toolbar:has(>label:nth-of-type(2)):not(:has(>label:nth-of-type(3))) label{
  grid-template-columns:minmax(0,1fr);justify-self:stretch!important;gap:3px!important;align-self:end
 }
}
body[data-research-kind="view"] .dv-shell>.dv-meta{
 font-size:11px!important;line-height:17px!important;color:color-mix(in srgb,var(--sherlock-muted) 74%,var(--sherlock-text))!important;
 text-wrap:balance;overflow-wrap:anywhere
}
body[data-research-kind="view"] .dv-shell>.dv-meta time{display:inline-block;max-width:100%;font:inherit!important;color:inherit!important;vertical-align:top}
body[data-research-kind="view"] .dv-heading{text-wrap:balance}
body[data-research-kind="view"] :is(.dv-section h3,.dv-detail dt,[data-record-subject],[data-record-measure]){text-wrap:balance}
body[data-research-kind="view"] .dv-detail:has(dl) h3{
 display:flex;align-items:baseline;gap:2px 8px;flex-wrap:wrap;padding-top:2px!important
}
body[data-research-kind="view"] .dv-detail h3 span{font-size:11px;color:var(--sherlock-muted);font-weight:400}
body[data-research-kind="view"] .dv-detail dd{font-variant-numeric:tabular-nums}
body[data-research-kind="view"] .dv-detail :is(dt,dd){min-width:0}

body[data-research-kind="view"] .dv-tabs{justify-content:flex-start!important;gap:0 14px!important;padding:0!important}
body[data-research-kind="view"] .dv-tabs [role=tab]{padding:2px 0 6px!important;min-height:28px!important;border:0!important;border-radius:0!important;background:none!important;color:var(--sherlock-muted)!important;overflow-wrap:anywhere!important;white-space:normal!important}
body[data-research-kind="view"] .dv-tabs [aria-selected=true]{color:var(--sherlock-text)!important;font-weight:600!important;box-shadow:inset 0 -2px var(--sherlock-control-primary)!important}
body[data-research-kind="view"] .dv-tabs button:enabled:hover{color:var(--sherlock-control-primary)!important}
body[data-research-kind="view"] :is(.dv-main,.dv-sections){gap:10px!important}
body[data-research-kind="view"] .dv-section h3{font-size:12px!important;line-height:18px!important;margin:0 0 5px!important;overflow-wrap:anywhere!important}
body[data-research-kind="view"] :is(.dv-table-wrap,.dv-compare-wrap,.dv-schedule-wrap){border-inline:0!important}
body[data-research-kind="view"] .dv-records :is(.dv-number,.dv-number button){text-align:right!important}
body[data-research-kind="view"] .dv-records .dv-record-select:disabled{color:inherit!important;opacity:1!important;cursor:default!important}
body[data-research-kind="view"] .dv-detail{border:0!important;padding:0!important}
body[data-research-kind="view"] .dv-detail h3{font-size:12px!important;line-height:18px!important;margin:0!important;overflow-wrap:anywhere!important}
body[data-research-kind="view"] .dv-detail:not(:has(dl)) h3{color:var(--sherlock-muted)!important;font-size:11px!important;font-weight:400!important}
body[data-research-kind="view"] .dv-detail:not(:has(dl)) p{display:none!important}
body[data-research-kind="view"] .dv-detail dl{display:grid!important;grid-template-columns:minmax(84px,36%) minmax(0,1fr)!important;margin:4px 0 0!important;gap:0!important}
body[data-research-kind="view"] .dv-detail :is(dt,dd){border-top:1px solid var(--sherlock-border)!important;margin:0!important;padding:5px 0!important;line-height:18px!important;overflow-wrap:anywhere!important}
body[data-research-kind="view"] .dv-detail dt{padding-right:10px!important}
@container dv (min-width:960px){
 body[data-research-kind="view"] .dv-main[data-layout=split]:has(.dv-detail:not([hidden]) p){grid-template-columns:1fr!important}
 body[data-research-kind="view"] .dv-main[data-layout=split]>.dv-detail:has(dl){border-left:1px solid var(--sherlock-border)!important;padding-left:12px!important}
}
/* Schedule rows are record selectors, not fixed-height toolbar controls. */
body[data-research-kind="gantt"] .gantt-task{height:auto!important;min-height:0!important;max-height:none!important;white-space:normal!important;overflow:visible!important;padding:3px 0!important;border:0!important;border-radius:0!important;background-color:transparent!important;color:var(--sherlock-text)!important;text-align:left!important}
body[data-research-kind="view"] :is(.dv-record-select,.dv-schedule-select){height:auto!important;min-height:0!important;max-height:none!important;padding:3px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--sherlock-text)!important;text-align:left!important}
body[data-research-kind="view"] .dv-schedule-select{white-space:normal!important;overflow:visible!important}
body .series-legend button{background:var(--sherlock-control-bg)!important;color:var(--sherlock-control-text)!important;border-color:var(--sherlock-control-border)!important}
body button.fund-industry{background:var(--sherlock-row-alternate)!important;color:var(--sherlock-text)!important;border:0!important;border-radius:0!important;outline:0!important;min-height:30px!important;padding:4px 8px!important;grid-template-columns:minmax(72px,90px) minmax(0,1fr) 48px!important;gap:8px!important}
body button.fund-industry:is(:hover,[aria-pressed="true"]){background:var(--sherlock-row-selected)!important;color:var(--sherlock-text)!important;border:0!important;outline:0!important}
body button.fund-industry:focus-visible{outline:1px solid var(--sherlock-muted)!important;outline-offset:-1px!important}
body button.fund-industry :is(.fund-industry-label,.fund-industry-value){color:var(--sherlock-text)!important;font-size:12px!important;line-height:18px!important}
body .fund-industry-readout:empty{display:none!important}
body :is(table,.fund-table){width:100%!important;border-collapse:collapse!important;font:400 12px/18px var(--sherlock-font-sans)!important;color:var(--sherlock-text)!important;background:var(--sherlock-bg)!important}
body:not([data-sherlock-market]) table{table-layout:auto!important}
body :is(th,td){height:26px!important;box-sizing:border-box!important;padding:4px 8px!important;border:0!important;white-space:nowrap!important;overflow-wrap:normal!important;word-break:normal!important;font-size:12px!important;line-height:18px!important}
/* Keep full source values on one line; wider data scrolls horizontally. */
body .financial-profile :is(th,td){white-space:nowrap!important;overflow-wrap:normal!important}
/* The map encodes values in the background. Separate observations with
   thin inset rules that leave the scale, cell widths and row stride intact. */
body[data-chart-template] .comparison-map{
 --map-line:color-mix(in srgb,var(--sherlock-border) 74%,transparent);
 /* The source template sets an unlayered scroll-padding shorthand.
    Its 38px estimate can snap a partial row under the measured header. */
 scroll-padding-block:var(--map-head,26px) 0!important;scroll-snap-type:y proximity
}
body[data-chart-template] .comparison-map tbody tr{scroll-snap-align:start}
body[data-chart-template] .comparison-map td{
 box-shadow:inset 0 -1px var(--map-line),inset -1px 0 var(--sherlock-surface)
}
body[data-chart-template] .comparison-map td:hover{box-shadow:inset 0 0 0 1px var(--sherlock-muted)}
body[data-chart-template] .comparison-map tbody th{box-shadow:inset 0 -1px var(--map-line),1px 0 var(--sherlock-border)}
body[data-chart-template] .comparison-map thead th{box-shadow:inset 0 -1px var(--sherlock-border)}
body[data-chart-template] .comparison-map :is(th[data-active],tr:has([aria-selected=true]) th){
 background:color-mix(in srgb,var(--sherlock-chart-1) 10%,var(--sherlock-surface))!important;
 color:var(--sherlock-text)!important;font-weight:650!important
}
body[data-chart-template] figure:has(svg.template-chart){--workbench-fit-chart:1}
/* Give source scatter plots a single axis/condition row, then a live
   readout, the plot and its own interpretation key. */
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) .special-plot{--workbench-scatter:1}
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) figure{
 display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:6px 12px!important
}
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) figure>.chart-context{
 float:none!important;margin:0!important;max-width:100%!important;min-height:24px!important;font-size:11px!important
}
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) figure>:is(.chart-breadcrumb:empty,.chart-series[data-default-series],figcaption:empty,.chart-method:empty){display:none!important}
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) figure>:is(.chart-summary,.chart-main,.chart-method,figcaption){
 flex:1 0 100%;max-width:100%;box-sizing:border-box
}
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) figure>.chart-summary{
 padding:6px 0 0!important;border-top:1px solid var(--sherlock-border)!important;border-radius:0!important;
 background:none!important;min-height:24px!important;height:auto!important;line-height:18px!important;margin:0!important;
 white-space:normal!important;overflow-wrap:anywhere;font-weight:550;font-variant-numeric:tabular-nums
}
body:is([data-chart-template="scatter"],[data-chart-template="bubble"]) .chart-method{font-size:11px!important;line-height:17px!important}
body[data-chart-template="scatter"] figure>.scatter-condition{
 display:flex!important;flex:0 1 auto;align-items:center;justify-content:end;flex-wrap:wrap;gap:4px 5px;margin-left:auto;
 font-size:11px;color:var(--sherlock-muted);min-width:0;max-width:100%;overflow-wrap:anywhere
}
body[data-chart-template="scatter"] .scatter-condition :is(input,button,select){
 font:inherit!important;font-size:12px!important;min-width:0!important;height:26px!important;min-height:26px!important;
 border:0!important;border-radius:3px!important;padding:2px 6px!important;color:var(--sherlock-text)!important
}
body[data-chart-template="scatter"] .scatter-condition input{
 width:62px!important;background:var(--sherlock-surface-muted)!important;text-align:right;font-variant-numeric:tabular-nums
}
body[data-chart-template="scatter"] .scatter-condition input::-webkit-inner-spin-button{appearance:none}
body[data-chart-template="scatter"] .scatter-condition button{background:none!important;color:var(--sherlock-control-primary)!important}
body[data-chart-template="scatter"] .scatter-condition select{width:44px!important;background-color:var(--sherlock-surface-muted)!important}
body[data-chart-template="scatter"] .scatter-condition :is(select,button):enabled:hover{background-color:var(--sherlock-control-bg)!important}
body[data-chart-template="scatter"] .special-chart text.scatter-tally{font-size:10px!important;font-weight:600!important;fill:var(--sherlock-bg)!important}
body[data-chart-template="scatter"] tr[data-match]>td:last-child{font-weight:600;color:var(--sherlock-control-primary)!important}
body[data-chart-template="scatter"] .chart-series:not([data-default-series]){flex-basis:100%;margin:0}
body[data-chart-template="scatter"] figure>.chart-summary[data-match-summary]{
 order:-2;flex:0 1 auto;width:auto!important;display:flex!important;align-items:center;
 gap:6px;min-height:26px!important;padding:0!important;border:0!important
}
body[data-chart-template="scatter"] .chart-summary[data-match-summary]::before{
 content:"";box-sizing:border-box;flex:none;width:10px;height:10px;border-radius:50%;
 border:1px solid var(--sherlock-control-primary);background:var(--sherlock-chart-1);box-shadow:inset 0 0 0 2px var(--sherlock-bg)
}
body[data-chart-template="scatter"] figure>.scatter-condition{order:-1}
body[data-chart-template="scatter"] .scatter-bound{
 display:inline-flex;align-items:center;flex:none;gap:4px;white-space:nowrap;font-variant-numeric:tabular-nums
}
body[data-chart-template="scatter"] .special-chart .inspected>.point{
 stroke:var(--sherlock-text)!important;stroke-width:2px
}
body[data-chart-template="scatter"] figure:has(.scatter-condition) .chart-method{
 border-top:1px solid var(--sherlock-border);padding-top:5px
}
@media(max-width:305px){
 body[data-chart-template="scatter"] figure>.scatter-condition{width:100%;column-gap:3px!important}
 body[data-chart-template="scatter"] .scatter-axis{margin-right:auto}
 body[data-chart-template="scatter"] .scatter-condition select{width:36px!important;padding-inline:3px!important}
 body[data-chart-template="scatter"] .scatter-condition input{width:clamp(44px,20vw,60px)!important;padding-inline:4px!important}
 body[data-chart-template="scatter"] .scatter-condition button{padding-inline:2px!important;margin:0!important}
}
body[data-chart-template="scatter"] .chart-method.scatter-inspection{
 display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 12px;line-height:18px!important;font-size:12px!important
}
body[data-chart-template="scatter"] .chart-method.scatter-inspection>*{max-width:100%;overflow-wrap:anywhere}
body[data-chart-template="scatter"] .chart-method.scatter-inspection strong{font-weight:590}
body[data-chart-template="scatter"] .chart-method.scatter-inspection .scatter-index{color:var(--sherlock-muted)}
@media(max-width:500px){
 body[data-chart-template="scatter"] .chart-method.scatter-inspection strong{flex:1 0 100%}
}
body[data-chart-template="scatter"] figure:has(.scatter-condition) .chart-main{
 border-top:1px solid var(--sherlock-border);padding-top:7px
}
body[data-chart-template="scatter"] figure>.chart-context[hidden]{display:none!important}
body[data-chart-template="scatter"] .chart-method.scatter-inspection{color:var(--sherlock-text)!important;font-variant-numeric:tabular-nums}
/* Leave the tab strip clear when an undated comparison places its legend
   on the same row. A narrow card can give the legend its own full row. */
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-context .comparison-switch):not(:has(>.chart-dates,.chart-exceptions)){
 grid-template-columns:minmax(0,auto) minmax(0,1fr)!important;column-gap:10px!important
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-context .comparison-switch):not(:has(>.chart-dates,.chart-exceptions))::before{
 content:"";display:block;grid-area:2/1/3/-1;height:1px;background:var(--sherlock-border);margin-block:2px 5px
}
body[data-chart-template]:not([data-reading-mounted]) figure[data-comparison]:not(:has(>.chart-dates))>.chart-context{grid-column:1/-1!important}
body[data-chart-template]:not([data-reading-mounted]) .chart-context:has(.comparison-switch){min-width:0;gap:4px 12px!important}

/* A thin stroke requires more contrast than a filled area. Only
   scale the light series inks, equally in the trace and its legend. */
:root:is([data-workbench-style="light"],:not([data-workbench-style],[data-sherlock-theme="dark"])) body:is([data-chart-template="line"],[data-chart-template="step"]){
  --line-1:color-mix(in srgb,var(--sherlock-chart-1) 90%,black);
  --line-2:color-mix(in srgb,var(--sherlock-chart-2) 76%,black);
  --line-3:color-mix(in srgb,var(--sherlock-chart-3) 94%,black);
  --line-4:color-mix(in srgb,var(--sherlock-chart-4) 62%,black);
  --line-5:color-mix(in srgb,var(--sherlock-chart-5) 78%,black)
}
:root:is([data-workbench-style="light"],:not([data-workbench-style],[data-sherlock-theme="dark"])) body:is([data-chart-template="line"],[data-chart-template="step"])>figure{
  --sherlock-chart-1:var(--line-1);--sherlock-chart-2:var(--line-2);--sherlock-chart-3:var(--line-3);
  --sherlock-chart-4:var(--line-4);--sherlock-chart-5:var(--line-5)
}
/* Once a chart's modes live in the shared toolbar, the unit needs only
   its own width. Let the legend consume the remaining space first. */
body[data-reading-mounted] figure:has(>.chart-context:not(:empty)+.legend>button[data-chart-series]):not(:has(>.chart-dates,.chart-exceptions)){
 grid-template-columns:fit-content(34%) minmax(0,1fr)!important;column-gap:10px!important
}
body[data-reading-mounted] figure:not(:has(>.chart-dates,.chart-exceptions))>.chart-context:not(:empty)+.legend:has(>button[data-chart-series]){
 grid-column:2!important;justify-content:flex-end!important;gap:1px 9px!important
}
@media(max-width:359px){
 body[data-reading-mounted] figure:not(:has(>.chart-dates))>.legend:has(>button[data-chart-series]){
  column-gap:6px!important
 }
 body[data-reading-mounted] figure:not(:has(>.chart-dates))>.legend button[data-chart-series]{
  gap:4px!important;padding-inline:2px!important;min-height:24px!important;height:auto!important
 }
 body[data-reading-mounted] figure:not(:has(>.chart-dates))>.legend button[data-chart-series] i{width:9px!important}
}
/* A daily chart inside a multi-view component has one date selector
   in the common toolbar. Keep each visible series and its unit together
   as the legend changes, without a divider on the next line's left edge. */
body[data-reading-calendar] figure:has(>.chart-dates):not([data-comparison]){
  grid-template-columns:fit-content(38%) minmax(0,1fr)!important;column-gap:9px!important
}
body[data-reading-calendar] figure:has(>.chart-dates)>.chart-context:not(:empty)+.legend{
  grid-column:2!important;justify-content:flex-end!important;gap:1px 8px!important
}
@media(max-width:518px){
  body[data-reading-calendar] figure:has(>.chart-dates)>.legend button[data-chart-series]{
    gap:4px!important;padding-inline:2px!important;min-height:24px!important
  }
  body[data-reading-calendar] figure:has(>.chart-dates)>.legend i{width:10px!important}
}
body[data-reading-calendar] figure:has(>.chart-dates) .chart-readout{
  margin:6px 0 4px!important;border-radius:0!important;padding:7px 9px!important
}
body[data-reading-calendar] .chart-readout-content{
  display:grid;width:100%;grid-template-columns:repeat(auto-fit,minmax(min(142px,100%),1fr));
  align-items:stretch;gap:8px 20px;overflow:clip;font-variant-numeric:tabular-nums
}
body[data-reading-calendar] :is(.chart-readout-category,.chart-break){display:none}
body[data-reading-calendar] .chart-readout-series{
  display:flex;gap:2px 7px;align-items:baseline;justify-content:center;flex-wrap:wrap;
  position:relative;min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.4
}
body[data-reading-calendar] .chart-readout-series::before{
  content:'';position:absolute;inset-block:0;inset-inline-start:-11px;border-inline-start:1px solid var(--sherlock-border)
}
body[data-reading-calendar] .chart-name{color:var(--sherlock-muted);font-size:12px}
body[data-reading-calendar] .chart-amount{max-width:100%;text-wrap:balance}
body[data-reading-calendar] .chart-amount strong{font-size:13px;font-weight:610}
@media(max-width:675px){
  body[data-reading-calendar] .chart-readout-content{grid-template-columns:repeat(auto-fit,minmax(min(90px,100%),1fr));column-gap:12px}
  body[data-reading-calendar] .chart-readout-series{
    display:grid;grid-row:span 2;grid-template-rows:subgrid;grid-template-columns:minmax(0,1fr);
    text-align:center;align-items:start
  }
  body[data-reading-calendar] .chart-readout-series::before{inset-inline-start:-7px}
  body[data-reading-calendar] .chart-name{align-self:end}
  body[data-reading-calendar] .chart-readout-series::after{
    content:'';position:absolute;inset-inline:-6px;bottom:-5px;border-bottom:1px solid var(--sherlock-border)
  }
}
@media(min-width:284px) and (max-width:370px){
  body[data-reading-calendar] .chart-readout-content:has(>.chart-readout-series:nth-child(4):last-child){
    grid-template-columns:repeat(3,minmax(0,1fr))
  }
}
@media(min-width:398px) and (max-width:518px){
  body[data-reading-calendar] .chart-readout-content:has(>.chart-readout-series:nth-child(5):last-child){
    grid-template-columns:repeat(4,minmax(0,1fr))
  }
}
@media(min-width:218px) and (max-width:397px){
  body[data-reading-calendar] .chart-readout-content:has(>.chart-readout-series:nth-child(5):last-child){
    grid-template-columns:repeat(2,minmax(0,1fr))
  }
}
/* Non-calendar series need a visible category. Keep each amount with its
   unit, and let a long series label wrap inside its own column. */
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout:has(.chart-amount){
 margin:6px 0 4px!important;border-radius:0!important;padding:6px 8px!important
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content:has(.chart-amount){
 display:flex;width:100%;flex-wrap:wrap;align-items:stretch;gap:5px 0
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content .chart-break{display:none}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-category{
 align-self:center;overflow-wrap:anywhere;padding-right:10px;max-width:36%
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-series:has(.chart-amount){
 display:flex;flex:1 1 86px;align-items:baseline;flex-wrap:wrap;gap:1px 6px;min-width:0;
 justify-content:space-between;padding-inline:10px;border-left:1px solid var(--sherlock-border);overflow-wrap:anywhere
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-series:last-child{padding-right:0}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-name{font-size:11px;color:var(--sherlock-muted)}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-amount{font-variant-numeric:tabular-nums;text-wrap:balance}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-amount strong{font-size:13px}
/* A single measure needs one baseline for its unit and legend. Keep
   the selected category and its value together below the plot. */
body[data-chart-template] figure:not(:has(>.chart-dates,.comparison-switch,.chart-exceptions)):has(>.chart-context:not(:empty)+.legend>button[data-chart-series]:only-child){
 grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important
}
body[data-chart-template] figure:not(:has(>.chart-dates,.comparison-switch,.chart-exceptions))>.chart-context:not(:empty)+.legend:has(>button[data-chart-series]:only-child){
 grid-column:2!important;justify-content:flex-end!important
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content:has(>.chart-readout-category+.chart-readout-series:last-child .chart-amount){
 display:grid;grid-template-columns:fit-content(56%) minmax(0,1fr)
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-category:has(+.chart-readout-series:last-child .chart-amount){
 max-width:none;text-wrap:balance;word-break:normal
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-category+.chart-readout-series:last-child{
 align-content:center
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-category+.chart-readout-series:last-child .chart-amount{
 margin-left:auto;text-align:end
}
@media(max-width:548px){
 body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content:has(.chart-readout-series + .chart-readout-series) .chart-readout-series{
  flex-direction:column;align-items:center;text-align:center;justify-content:flex-start;padding-inline:4px
 }
}
@media(max-width:335px){
 body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content:has(.chart-readout-series + .chart-readout-series) .chart-readout-category{
  flex-basis:100%;max-width:none
 }
 body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content:has(.chart-readout-series + .chart-readout-series) .chart-readout-series{
  flex-basis:78px
 }
}
/* Anchor the period across every row. The remaining labels and amounts
   share a column edge, including wide counts and a missing period. */
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content[data-row-readings]:has(.chart-amount){
 display:grid;grid-template-columns:fit-content(28%) minmax(0,1fr);gap:0 9px;align-items:baseline
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content[data-row-readings]:has(.chart-amount) .chart-readout-category{
 grid-row:1/span var(--chart-series);max-width:none;padding:0;align-self:start
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content[data-row-readings]:has(.chart-amount) .chart-readout-series{
 grid-column:2;flex-direction:row;align-items:baseline;justify-content:space-between;text-align:start;
 padding:1px 0 1px 8px;border-left:1px solid var(--sherlock-border)
}
body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-content[data-row-readings] .chart-amount{
 margin-inline-start:auto
}
/* Large counts share a single visible unit in narrow readouts. The
   per-value suffix stays available in the accessible chart description. */
@media(max-width:490px){
 body[data-chart-template] figure:not(:has(>.chart-dates)) .chart-readout-category[data-shared-unit]::after{
  content:attr(data-shared-unit);display:block;font-size:11px
 }
 body[data-chart-template] figure:not(:has(>.chart-dates)) .shared-count-unit{display:none}
}
/* Let a dated, standalone chart put modes and the actual observation
   selector on one baseline. Composed charts own their own date control. */
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates){
  grid-template-columns:minmax(0,auto) minmax(0,1fr) auto!important;column-gap:8px!important
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)>.chart-context{
  grid-area:1/1!important;min-width:0;padding:0!important;gap:4px 10px!important;overflow-wrap:anywhere
}
body[data-chart-template]:not([data-reading-mounted]) figure[data-comparison]:has(>.chart-dates)>.chart-context{
  grid-column:1/3!important
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)>.legend{
  grid-area:1/2!important;justify-content:center!important;min-width:0
}
body[data-chart-template]:not([data-reading-mounted]) .chart-dates{
  display:flex!important;align-items:center;justify-self:end;grid-area:1/3;min-height:31px;gap:1px
}
body .chart-dates :is(button,select){
  border:0!important;border-radius:3px!important;background:transparent!important;font-variant-numeric:tabular-nums;
  color:var(--sherlock-text)!important;padding:2px 3px!important;height:26px!important;cursor:pointer
}
body .chart-dates select{max-width:118px;font-weight:550}
body .chart-dates button{display:grid;place-items:center;width:25px}
body .chart-dates button::before{
  content:'';display:block;width:7px;height:7px;border:solid currentColor;border-width:1.5px 1.5px 0 0;
  transform:translateX(1px) rotate(-135deg)
}
body .chart-dates button:last-child::before{transform:translateX(-1px) rotate(45deg)}
body .chart-dates button:disabled{opacity:.3;cursor:default}
body .chart-dates :is(button,select):enabled:hover{background:var(--sherlock-surface-muted)!important}
@media(min-width:266px) and (max-width:609px){
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-content:has(>.chart-readout-series:nth-child(4):last-child){
    grid-template-columns:repeat(3,minmax(0,1fr))
  }
}
body[data-chart-template] .comparison-switch{
  padding:0!important;gap:14px;background:transparent!important;border-radius:0!important
}
body[data-chart-template] .comparison-switch button[aria-pressed]{
  position:relative;color:var(--sherlock-muted)!important;border:0!important;border-radius:0!important;
  padding:3px 0!important;background:transparent!important;min-width:24px;min-height:28px!important;font-weight:500
}
body[data-chart-template] .comparison-switch button:is([aria-pressed="true"],:hover){
  color:var(--sherlock-text)!important;font-weight:600
}
body[data-chart-template] .comparison-switch button[aria-pressed="true"]::after{
  content:'';position:absolute;inset:auto 0 0;height:2px;background:var(--sherlock-control-primary)
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)::before{
  content:'';grid-area:2/1/3/-1;margin-top:3px;background:var(--sherlock-border);height:1px
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout{
  margin:4px 0!important;border-radius:0!important;padding:6px 8px!important;min-height:30px
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-content{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(156px,100%),1fr));row-gap:6px;width:100%
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) :is(.chart-readout-category,.chart-break){display:none}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-series{
  display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:1px 6px;
  min-width:0;overflow-wrap:anywhere;padding:0 12px;border-inline-start:1px solid var(--sherlock-border)
}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-category+.chart-readout-series{border:0!important;padding-inline-start:2px!important}
body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-series:last-child{padding-inline-end:2px!important}
body[data-chart-template]:not([data-reading-mounted]) .chart-name{font-size:11px;color:var(--sherlock-muted)}
body[data-chart-template]:not([data-reading-mounted]) .chart-amount strong{font-size:13px}
@media(max-width:609px){
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-content{
    grid-template-columns:repeat(auto-fit,minmax(min(88px,100%),1fr))
  }
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .chart-readout-series{
    flex-direction:column;align-items:center;justify-content:start;text-align:center;padding:0 4px
  }
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .legend button[data-chart-series]{
    gap:3px!important;font-size:11px!important;padding-inline:0!important;height:auto!important;min-height:24px!important;line-height:16px!important
  }
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates) .legend i{width:9px!important}
}
body[data-component-reading-tabs]:not([data-reading-mounted]):has(>figure>.chart-dates)>figure{grid-row:1!important}
body[data-component-reading-tabs]:not([data-reading-mounted]):has(>figure>.chart-dates)>[data-component-body]{
  grid-row:2!important;margin:3px 0 0!important;color:var(--sherlock-muted)!important;font-size:11px!important;line-height:17px!important
}
body[data-component-reading-tabs]:has(>figure>.chart-dates) .component-reading-tabs{margin-top:6px!important}
body[data-reading-active][data-component-reading-tabs]>[data-component-body]:has(>[data-component-narrative]){
  margin:2px 0 0!important
}
body[data-reading-active][data-component-reading-tabs]:has(>[data-component-body]>[data-component-narrative]) .component-reading-tabs{
  margin-top:3px!important
}
body[data-reading-active][data-component-reading-tabs] details[data-component-narrative]>summary{
  font-size:12px!important;padding-inline-start:0!important;gap:6px
}
@media(max-width:669px){
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)>.legend{
    grid-area:3/1/4/-1!important;justify-content:flex-start!important;gap:0 7px!important;padding-top:4px
  }
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)>.chart-context{grid-column:1/3!important}
}
@media(max-width:275px){
  body[data-chart-template]:not([data-reading-mounted]) .chart-dates{grid-area:2/1/3/-1}
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)::before{grid-row:3}
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)>.legend{grid-row:4!important}
  body[data-chart-template]:not([data-reading-mounted]) figure:has(>.chart-dates)>.chart-context{grid-column:1/-1!important}
}
/* Each key in a daily chart toggles a series and displays
   its selected reading. Use the button's own space, not the viewport,
   to put the amount beside the name or directly underneath it. */
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys]{
  gap:0!important;padding-block:0;overflow:clip;align-items:stretch
}
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys] button[data-chart-series]{
  container:date-key / inline-size;flex:1 1 min(108px,100%);display:grid!important;
  grid-template-columns:9px minmax(0,1fr) auto;align-items:center;column-gap:clamp(3px,1vw,6px)!important;row-gap:1px!important;
  height:auto!important;min-height:28px!important;font-size:clamp(11px,3.12vw,12px)!important;line-height:17px!important;text-align:start;
  padding:5px clamp(5px,1.35vw,10px)!important;outline-offset:-2px;position:relative;border-radius:0!important
}
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys] button[data-chart-series] i{width:9px!important}
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys] button[data-chart-series]:enabled:hover{
  background:var(--sherlock-surface-muted)!important
}
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) .legend[data-date-keys] button[data-chart-series]::before{
  content:'';position:absolute;inset:-1px 0 0 -1px;
  border-inline-start:1px solid var(--sherlock-border);border-top:1px solid var(--sherlock-border);pointer-events:none
}
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) .legend button[data-date-value]::after{
  content:attr(data-date-value);font-variant-numeric:tabular-nums;
  font-size:13px;font-weight:610;text-align:end;max-width:51cqi;overflow-wrap:anywhere
}
@container date-key (max-width:172px){
  body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) .legend button[data-date-value]::after{
    grid-column:2/-1;grid-row:2;max-width:100%;text-align:start
  }
}
/* Keep the existing live region, including the selected date for
   assistive technology. It must no longer consume a second visual row. */
body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys]~.chart-readout{
  position:absolute!important;clip-path:inset(50%);width:1px!important;height:1px!important;
  min-height:0!important;padding:0!important;margin:0!important;overflow:hidden;white-space:nowrap
}
@media(max-width:457px){
  body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys="4"] button[data-chart-series]{
    flex-basis:50%
  }
}
@media(max-width:348px){
  body[data-chart-template]:is([data-reading-calendar],:not([data-reading-mounted])) figure>.legend[data-date-keys="3"] button[data-chart-series]{
    flex-basis:100%;padding-inline:0!important
  }
}
body[data-chart-template]:not([data-reading-mounted]) figure>.legend[data-date-keys]{grid-area:3/1/4/-1!important}
body[data-reading-calendar] figure:not([data-comparison])>.chart-context[data-date-unit]{display:none!important}
body[data-reading-calendar] figure:not([data-comparison])>.chart-context[data-date-unit]+.legend[data-date-keys]{
  grid-column:1/-1!important;gap:0!important
}
@media(max-width:275px){
  body[data-chart-template]:not([data-reading-mounted]) figure>.legend[data-date-keys]{grid-row:4!important}
}
/* This disclosure opens the sortable source table even when the chart
   already has a comparison matrix. Keep the full row clickable. */
body[data-component-reading-tabs] .component-reading-tabs{
  margin-top:8px!important;box-sizing:border-box;border-top:1px solid var(--sherlock-border);
  flex:none;min-height:34px;font-size:12px
}
body[data-component-reading-tabs] .component-reading-tabs .component-reading-toggle{
  padding:0 5px 0 0!important;border:0!important;border-radius:3px!important;
  color:var(--sherlock-muted)!important;font-size:12px!important
}
body[data-component-reading-tabs=collapsed] .component-reading-tabs .component-reading-toggle{
  width:100%!important;justify-content:flex-start
}
body[data-component-reading-tabs] .component-reading-tabs .component-reading-toggle:is(:hover,[aria-expanded=true]){
  color:var(--sherlock-control-primary)!important
}
body[data-component-reading-tabs=collapsed] button.component-reading-toggle[data-source-rows]::after{
  content:attr(data-source-rows) ' 行 · ' attr(data-source-columns) ' 列';
  margin-inline-start:auto;font-size:11px;font-variant-numeric:tabular-nums;
  font-weight:400;color:var(--sherlock-muted);padding-inline-end:1px
}
:root:is(:lang(en),[data-odyssey-locale=en]) body[data-component-reading-tabs=collapsed] button.component-reading-toggle[data-source-rows]::after{
  content:attr(data-source-rows) ' × ' attr(data-source-columns)
}
@media(max-width:219px){
  body[data-component-reading-tabs=collapsed] button.component-reading-toggle[data-source-rows]::after{display:none}
}
body[data-sherlock-market] :is([data-market-views],[data-price-views],.action-switches)[role=group]>button:first-child{
  padding-inline-start:0!important;min-width:28px!important
}
body[data-sherlock-market] :is([data-market-views],[data-price-views],.action-switches)[role=group]>button:first-child[aria-pressed=true]::after{
  inset-inline-start:0!important
}
body .financial-statements table thead th{
  box-shadow:inset 0 -1px var(--sherlock-border)!important;padding-block:6px!important;
  font-weight:620!important;font-variant-numeric:tabular-nums
}
body .financial-statements table thead th small{margin-top:3px;font-weight:400!important}
body .financial-statements tr[data-statement-row]{cursor:pointer}
body .financial-statements:not(.statement-one) tr[data-statement-row] td+td{
  box-shadow:inset 1px 0 color-mix(in srgb,var(--sherlock-border) 65%,transparent)
}
body .financial-statements tr[data-statement-row]:not([aria-selected=true]):hover td{
  background:color-mix(in srgb,var(--sherlock-control-primary) 6%,var(--sherlock-bg))!important
}
body .financial-statements tr[data-statement-row][aria-selected=true] td:first-child{
  box-shadow:inset 2px 0 var(--sherlock-control-primary)!important;color:var(--sherlock-control-primary)!important
}
body .financial-statements [data-statement-readout]:not(:empty){max-height:216px}
/* Native calendar icons follow the board even if the desktop uses the
   other appearance. Only override the host when a board theme is set. */
:root[data-workbench-control-theme=light] body .financial-profile input[type=date]{color-scheme:light!important}
:root[data-workbench-control-theme=dark] body .financial-profile input[type=date]{color-scheme:dark!important}
@media(min-width:541px) and (max-width:780px){
  /* Prefer room for unabridged amounts. A long subject may still wrap
     before the table needs its own horizontal scrollbar. */
  body .financial-profile.financial-statements:not(.statement-one) :is(th,td):first-child{
    min-width:92px!important;white-space:normal!important;overflow-wrap:anywhere!important
  }
}
@media(min-height:300px){
  body .corporate-actions .action-controls{
    position:sticky;top:0;z-index:5;background:var(--sherlock-surface)
  }
}
body th{position:sticky;top:0;z-index:1;background:var(--sherlock-surface-muted)!important;color:var(--sherlock-text)!important;font-weight:600!important}
body th button{border:0!important;background:none!important;color:inherit!important;padding:0!important;text-align:inherit!important;font:inherit!important;min-height:0!important}
/* A disabled sort action still contains the column's visible label. */
body th button:disabled{opacity:1!important}
body th button[data-view-sort]{color:inherit!important}
/* Detail navigation owns its geometry in component-reading-footer.js. */
body tbody tr{background:var(--sherlock-bg)!important}body tbody tr:nth-child(even){background:var(--sherlock-row-alternate)!important}body tbody tr:hover,body tbody tr[aria-selected="true"]{background:var(--sherlock-row-selected)!important}
body td{background:transparent!important}body:where([data-sherlock-market]) td{color:var(--sherlock-text)!important}body:where(:not([data-sherlock-market])) :where(td){color:var(--sherlock-text)}body :is(td,th)[data-numeric="true"]{text-align:right!important}body :is(td,th)[data-numeric="false"]{text-align:left!important}
/* Native observed-source tables retain explicit business markings under host defaults. */
body[data-sherlock-source-view] tbody tr.highlight{background:var(--sherlock-row-selected)!important}
body[data-sherlock-source-view] td.inflow{color:var(--sherlock-status-danger-fg)!important}
body[data-sherlock-source-view] td.outflow{color:var(--sherlock-status-success-fg)!important}
body [data-tone="positive"],body:where([data-sherlock-market]) :is(.positive,.up):not(button,summary,[role="button"],input,select,textarea){color:var(--sherlock-market-positive)!important}body [data-tone="negative"],body:where([data-sherlock-market]) :is(.negative,.down):not(button,summary,[role="button"],input,select,textarea){color:var(--sherlock-market-negative)!important}
/* Class names alone do not define the business color convention of an authored
   page. Keep a fallback, but let its explicit host-role color win (e.g. red
   inflow / green outflow). Native market and explicit data-tone stay owned. */
body:where(:not([data-sherlock-market])) :where(.positive,.up){color:var(--sherlock-market-positive)}body:where(:not([data-sherlock-market])) :where(.negative,.down){color:var(--sherlock-market-negative)}
body :is(.market-metrics,.fund-kpis){display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px 12px!important;border:0!important;min-height:0!important}
body :is(.market-metric,.fund-kpi,.research-metric,.kpi-card,.kpi-row>.kpi){padding:0!important;min-height:0!important;background:none!important;border:0!important;border-radius:0!important}
body :is(.market-label,.fund-label,.research-metric-label,.kpi-label){font-size:12px!important;font-weight:400!important;color:var(--sherlock-muted)!important;line-height:18px!important}
body :is(.market-value,.fund-value,.research-metric-value,.kpi-value){font-size:18px!important;line-height:25px!important;font-weight:600!important;overflow-wrap:anywhere!important}
body :is(.market-value,.fund-value,.research-metric-value,.kpi-value):where(:not(.positive):not(.negative):not(.up):not(.down):not([data-tone])){color:var(--sherlock-text)!important}
body :is(.market-detail,.fund-detail,.research-metric-detail,.kpi-detail){font-size:11px!important;line-height:17px!important;color:var(--sherlock-muted)!important}
body :is(.market-footer,.fund-footer,.fund-industry-footer,.market-ohlc,.trend-readout,.scatter-readout,.terminal-table-readout){font-size:11px!important;line-height:17px!important;color:var(--sherlock-muted)!important;background:transparent!important;border-color:var(--sherlock-border)!important;min-width:0!important;overflow-wrap:anywhere!important}
body :is(.market-table-wrap,.fund-table-wrap){min-width:0!important;min-height:0!important;overflow:auto!important;max-height:calc(100vh - 68px)!important;border:0!important}
body[data-sherlock-market="table"]{display:flex!important;flex-direction:column!important;height:100vh!important;overflow:hidden!important}
body[data-sherlock-market="table"]>.terminal-table-toolbar,body[data-sherlock-market="table"]>.terminal-table-readout{flex:0 0 auto!important}
body[data-sherlock-market="table"] .market-table-wrap{flex:1 1 auto!important;max-height:none!important}
body[data-sherlock-market="table"]>.market-footer{flex:0 0 auto!important;max-height:40%;overflow:auto!important;margin-top:8px!important}
body[data-sherlock-market="table"]>.market-footer>span{flex:1 1 100%;min-width:0}
body[data-sherlock-market="table"]>.market-footer>span:empty,body[data-sherlock-market="table"]>.terminal-table-readout:empty{display:none!important}
body[data-sherlock-market="metrics"]{display:flex!important;flex-direction:column!important;height:100vh!important;overflow:hidden!important}
body[data-sherlock-market="metrics"] .market-metrics{flex:1 1 auto;overflow:auto!important;align-content:start!important;grid-auto-rows:max-content!important}
body[data-sherlock-market="metrics"] .market-metric{display:flex!important;flex-direction:column!important;align-items:stretch!important}
body[data-sherlock-market="metrics"] .market-metric>:is(.market-label,.market-value,.market-detail){display:block!important;flex:none!important}
body[data-sherlock-market="metrics"]>.market-footer{flex:0 0 auto;max-height:35%;overflow:auto;min-height:17px;margin-top:8px!important}
body[data-sherlock-market="metrics"]>.market-footer>span{flex:1 1 100%;min-width:0}
body[data-sherlock-market="fund-holdings"]{display:flex!important;flex-direction:column!important;height:100vh!important;overflow:hidden!important}
body[data-sherlock-market="fund-holdings"] .fund-filters{flex:0 0 auto;margin-bottom:12px!important}
body[data-sherlock-market="fund-holdings"] .fund-table-wrap{flex:1 1 auto;max-height:none!important}
body[data-sherlock-market="fund-holdings"] .fund-footer{flex:0 0 auto;min-height:17px;margin-top:6px!important}
/* The trusted full-record reader owns document-flow pagination and disclosures.
   Origin metadata must not impose a native market viewport on that reader. */
body[data-readable-snapshot][data-sherlock-market]{display:block!important;height:auto!important;min-height:0!important;overflow:visible!important}
body :is(.market-candle,.market-trend,.market-scatter,.market-price-volume,.market-fund-flow){min-width:0!important;min-height:0!important;background:transparent!important;border:0!important}
body :is(.trend-head,.trend-legend){font-size:11px!important;line-height:17px!important;gap:8px!important;flex-wrap:wrap!important;color:var(--sherlock-muted)!important}
body :is(.trend-key,.sample-entry,.allocation-legend button){background:transparent!important;border:0!important;border-radius:0!important;min-height:22px!important;padding:1px 4px!important;color:var(--sherlock-text)!important}
body button[data-chart-series][aria-pressed]{background:transparent!important;border:0!important;border-radius:0!important;min-height:22px!important;height:22px!important;padding:1px 4px!important;color:var(--sherlock-text)!important}
body .trend-1{color:var(--sherlock-chart-1)!important}body .trend-2{color:var(--sherlock-chart-2)!important}body .trend-3{color:var(--sherlock-chart-3)!important}
body :is(.research-feed-item,.risk-item,.event){background:none!important;border:0!important;border-bottom:1px solid var(--sherlock-border)!important;border-radius:0!important;padding:8px 0!important}
body :is(.feed-copy h2,.event strong){font-size:12px!important;line-height:18px!important;font-weight:500!important;color:var(--sherlock-text)!important}
body :is(.feed-meta,.feed-details,.event small){font-size:11px!important;line-height:17px!important;color:var(--sherlock-muted)!important}
body .research-feed-item{min-width:0!important;grid-template-columns:104px minmax(0,1fr)!important;column-gap:10px!important}
body .feed-meta{display:flex!important;flex-direction:column!important;align-items:flex-start!important;min-width:0!important;max-width:100%!important;white-space:normal!important;overflow-wrap:anywhere!important;gap:2px!important}
body .feed-meta :is(time,.feed-category){max-width:100%!important;white-space:normal!important;overflow-wrap:anywhere!important}
body .feed-copy{min-width:0!important;overflow-wrap:anywhere!important}
body a{color:var(--sherlock-link)!important}body summary{background:transparent!important;color:var(--sherlock-muted)!important;font-size:11px!important;line-height:17px!important}
${WORKBENCH_DISCLOSURE_CSS}

body :is(.rScV5Q_containerTableScroll,.rScV5Q_containerMarkdown){padding:var(--ework-native-reading-padding,8px 10px)!important;min-height:0!important;overflow:auto!important}
body .rScV5Q_containerKpis{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;padding:8px 10px!important;gap:6px 12px!important;overflow:auto!important}
body .rScV5Q_containerKpis>div{padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;min-width:0!important}
body .rScV5Q_containerKpis strong{font-size:18px!important;line-height:25px!important;font-weight:600!important;color:var(--sherlock-text)!important;overflow-wrap:anywhere!important}
body .rScV5Q_containerKpis :is(span,em){font-size:12px!important;line-height:18px!important;color:var(--sherlock-muted)!important}
body .rScV5Q_chartLegend{padding:8px 10px!important;gap:10px!important;font-size:11px!important;color:var(--sherlock-muted)!important}
body .rScV5Q_mindMap{padding:12px!important;gap:20px!important;background:var(--sherlock-bg)!important}
body .rScV5Q_mindMapNode{border:1px solid var(--sherlock-border)!important;border-radius:3px!important;background:var(--sherlock-surface-muted)!important;color:var(--sherlock-text)!important;padding:8px 10px!important;font-size:12px!important}
@media(max-width:440px){body :is(.controls,.terminal-table-toolbar){align-items:stretch!important}body .terminal-table-toolbar input{flex:1!important;width:100%!important}body .research-feed-item{grid-template-columns:minmax(0,1fr)!important;gap:3px!important}body .feed-meta{flex-direction:row!important;flex-wrap:wrap!important;align-items:baseline!important;gap:2px 6px!important}body[data-research-kind="calendar"]{display:block!important}body .market-value{font-size:16px!important}}
@media(max-width:480px){body :is(.market-metrics,.fund-kpis){grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media(max-width:240px){body :is(.market-metrics,.fund-kpis){grid-template-columns:minmax(0,1fr)!important}}
${KPI_PRESENTATION_CSS}
${RANGE_CSS}
${TIMELINE_PRESENTATION_CSS}
${WORKBENCH_TIMELINE_CSS}
${CALENDAR_PRESENTATION_CSS}
${WORKBENCH_TABLE_COLUMNS_CSS}
${WORKBENCH_MODE_CSS}
/* Existing price renderers read the document palette from both canvas
   and SVG. Keep market direction local to the quote frame. Business
   indicators and arbitrary positive/negative metrics keep their colors. */
:root:has(>body:is([data-sherlock-market="candlestick"],[data-sherlock-market="price-performance"],
 [data-sherlock-market="charting"],[data-sherlock-market="price-volume"],[data-sherlock-market="ticker-information"],
 [data-sherlock-market="breadth"],[data-sherlock-market="heatmap"])){
 --sherlock-market-positive:var(--sherlock-price-up)!important;
 --sherlock-market-negative:var(--sherlock-price-down)!important
}
body .terminal-table-toolbar{display:flex!important;align-items:center!important;gap:12px!important;margin-bottom:6px!important}body .terminal-table-toolbar input{flex:1 1 160px!important;min-width:80px!important}body .terminal-table-toolbar [data-market-count]{flex:none!important;white-space:nowrap!important}
${OPEN_TERMINAL_LAYOUT_CSS}
/* Period buttons stay a single right-hand group. Let their whole
   group wrap before it competes with an instrument or record label. */
body[data-sherlock-market] .market-candle-controls .market-candle-ranges,
body[data-sherlock-market] .price-volume-controls{
 margin-inline-start:auto!important;justify-content:flex-end!important;max-width:100%!important;gap:3px!important
}
body[data-sherlock-market] :is(.market-candle-ranges,.price-volume-controls) button{
 padding:3px 6px!important;white-space:nowrap!important
}
body[data-sherlock-market] :is(.market-ohlc,.price-volume-readout){
 font-size:12px!important;line-height:19px!important;white-space:normal!important;overflow:visible!important;
 font-variant-numeric:tabular-nums
}
body[data-layout-profile="openterminal"] .ot-price-volume .ot-price-volume-toolbar>.price-volume-controls{
 margin:0 0 0 auto!important
}
body[data-layout-profile="openterminal"] .ot-price-volume .ot-price-volume-toolbar>span{
 font-size:11px!important;overflow-wrap:anywhere;white-space:normal!important
}
@media(min-width:621px){
 body[data-layout-profile="openterminal"] .ot-price-volume .ot-price-volume-layout{
  grid-template-columns:minmax(0,1fr) minmax(254px,.57fr)!important
 }
}
@media(max-width:330px){
 body[data-sherlock-market] :is(.market-candle-ranges,.price-volume-controls) button{
  padding:2px 4px!important;font-size:11px!important
 }
}
body[data-layout-profile="openterminal"] .ot-price-volume-toolbar time{
 display:inline-block;white-space:nowrap;font-variant-numeric:tabular-nums
}
body[data-layout-profile="openterminal"][data-sherlock-market="price-volume"] .ot-chart-snapshot{
 gap:3px 12px!important
}
body[data-layout-profile="openterminal"][data-sherlock-market="price-volume"] .ot-chart-snapshot>span{
 font-size:11px!important
}
body[data-layout-profile="openterminal"] .ot-chart-snapshot>*{
 min-width:0!important;overflow-wrap:anywhere
}
body[data-layout-profile="openterminal"] .ot-chart-snapshot>[data-tone] small:first-child{
 white-space:nowrap
}
body[data-sherlock-market] .market-ohlc [data-close=rise] b,
body[data-sherlock-market="price-volume"] .ot-chart-snapshot>[data-tone=positive]{
 color:color-mix(in srgb,var(--sherlock-market-positive) 64%,var(--sherlock-text))!important
}
body[data-sherlock-market] .market-ohlc [data-close=fall] b,
body[data-sherlock-market="price-volume"] .ot-chart-snapshot>[data-tone=negative]{
 color:color-mix(in srgb,var(--sherlock-market-negative) 64%,var(--sherlock-text))!important
}
@media(max-width:754px){
 body[data-layout-profile="openterminal"][data-sherlock-market="price-volume"] .ot-chart-snapshot{
  display:grid!important;grid-template-columns:minmax(0,1fr) fit-content(48%)!important
 }
 body[data-layout-profile="openterminal"] .ot-chart-snapshot>span{grid-area:1 / 2}
 body[data-layout-profile="openterminal"] .ot-chart-extremes{justify-self:end}
}
@media(max-width:411px){
 body[data-layout-profile="openterminal"][data-sherlock-market="price-volume"] .ot-chart-snapshot{
  display:flex!important;gap:2px 14px!important
 }
 body[data-layout-profile="openterminal"] .ot-chart-snapshot>span{order:4!important}
}
body[data-sherlock-market="price-volume"] .price-volume>details table{
 min-width:0!important;table-layout:auto!important;font-variant-numeric:tabular-nums
}
body[data-sherlock-market="price-volume"] .price-volume>details :is(td,th):not(:first-child){
 text-align:right!important
}
@media(max-width:419px){
 body[data-sherlock-market="price-volume"] .price-volume>details :is(td,th){
  padding:2px 4px!important;font-size:11px!important;white-space:nowrap!important
 }
 body[data-sherlock-market="price-volume"] .price-volume>details td time{white-space:pre-line}
}
body[data-sherlock-market="price-volume"] .price-volume-legend span::first-letter{font-weight:700}
body[data-sherlock-market="price-volume"] .price-volume-legend span:first-child::first-letter{color:var(--sherlock-chart-1)}
body[data-sherlock-market="price-volume"] .price-volume-legend span:last-child::first-letter{color:var(--sherlock-chart-2)}

}`

export function applyWorkbenchPresentation(html) {
  if (typeof html !== 'string') return html
  const page = html.replace(/<style>\/\* ODYSSEY_TERMINAL_20260926 \*\/[\s\S]*?<\/style>/g, '')
  const variant = page.match(/<body\b[^>]*\bdata-sherlock-market="(breadth|ticker-information)"[^>]*\bdata-sherlock-design=/)?.[1]
  if (!variant || page.includes('<style data-market-reading=')) return page
  return page.replace('</head>',()=>`<style data-market-reading="${variant}">${MARKET_READING_CSS[variant]}</style></head>`)
}
