import { monthEndRows, drawMonthEnd, monthEndStyle } from './month-end-view.js'
import { annualSpreads,drawAnnualSpreads,annualSpreadStyle } from './annual-spreads.js'
import { compositionData, compositionStats, pairDifference, observationBins } from './composition-data.js'
import { drawObservation, observationStyle } from './observation-view.js'
import { rankAgreement, drawOrdering, orderingStyle } from './ordering-view.js'
import { countCoverage } from './count-coverage.js'
import { drawPackageDays, packageDayStyle } from './package-days-view.js'
import { drawCountShare, coverageStyle } from './coverage-view.js'
import { drawAnnualBaseline, annualBaselineStyle } from './annual-basis-view.js'
import { drawAnnualChange, annualChangeStyle } from './annual-change-view.js'
import { drawAnnualExtremes, annualStyle } from './annual-extremes-view.js'
import { firstObservation, drawFirstObservation, thresholdStyle } from './annual-threshold-view.js'
import {ratioSpace} from './ratio-data.js'
import {drawRatio,ratioStyle} from './ratio-view.js'
import {drawPriceMove,priceMoveStyle} from './price-move-view.js'
import {drawTurnover,turnoverStyle} from './quote-turnover-view.js'
import {quoteRankData,drawQuoteRanks,quoteRankStyle} from './quote-rank-view.js'
import { drawAdditions, editorStyle } from './composition-editor.js'
import { readingPerspectives } from './composition-perspectives.js'
import { drawOutlay,outlayStyle } from './fixing-outlay.js'
import { drawFixings,drawFixingOrder,fixingTableStyle } from './fixing-table.js'
import { datedLevels,drawTimelineRank,timelineRankStyle } from './timeline-rank.js'
import { drawDatePosition, positionStyle } from './timeline-position.js'
import {ecbLabels} from './workbench-ecb-currencies.js'
import { samePeriod, samePeriodStyle, drawSamePeriod } from './timeline-scatter.js'
import { connectDatedRows } from './dated-source-table.js'
import { mountDatedConversion,focusConversion } from './dated-conversion.js'
import { filingTrends,drawFilingTrends,filingTrendStyle } from './filing-trends.js'
import { drawLedger, ledgerStyle } from './ledger-view.js'
import { amountColumns, shareColumns } from './workbench-income-scope.js'
import { drawReportedAmounts, amountStyle } from './annual-amount-view.js'
import { annualGrowth, drawGrowth, growthStyle } from './annual-growth-view.js'
import { drawFilingGroup, filingStyle } from './ledger-overview.js'
import { drawLocations, locationStyle } from './location-view.js'
import { occurrenceHours, occurrenceStyle } from './occurrence-hours.js'
import { drawDepthLayers, depthStyle } from './depth-view.js'
import { landOutline } from './land-outline.js'
import { columnPlan, columnStyle, drawColumns, editColumns } from './column-view.js'
import { cleanComposition } from './workbench-composition.js'
import { cleanRules, conditionSpace } from './condition-data.js'
import { drawCondition, conditionStyle } from './condition-view.js'
import { drawHourConditions, hourStyle } from './condition-hours.js'
import { drawTemperatureBand, bandStyle } from './temperature-window.js'
import { drawRainSchedule, rainChanges, rainWindowStyle } from './rain-schedule.js'
import { dateBrushStyle, dateWindow, drawDateBrush } from './date-brush.js'

const css=`
:host{
 display:block;min-width:0;max-width:100%;color:var(--sherlock-text);
 --ink:var(--sherlock-chart-1,var(--sherlock-control-primary));--rule:var(--sherlock-border);
 --paper:var(--sherlock-bg);--primary:var(--sherlock-control-primary);
 /* Small labels sit on tinted selections as well as on the paper.
    Mix toward the current theme's text, keeping chart pigments intact. */
 --muted:color-mix(in srgb,var(--sherlock-muted) 76%,var(--sherlock-text));
 --action:color-mix(in srgb,var(--sherlock-link,var(--primary)) 65%,var(--sherlock-text));
 --wash:color-mix(in srgb,var(--primary) 9%,transparent);--soft:var(--sherlock-surface-muted);
 --left:clamp(66px,21cqi,168px);--end:clamp(50px,15cqi,144px);
 font:13px/1.45 var(--sherlock-font-sans,system-ui);font-variant-numeric:tabular-nums;
 container:reading / inline-size
}
*,*::before,*::after{box-sizing:border-box;min-width:0}
[hidden]{display:none!important}
button,select{
 appearance:none;border:none;border-radius:5px;line-height:inherit;font:inherit;font-variant-numeric:inherit;
 color:inherit;text-align:left;margin:0;cursor:pointer;max-width:100%;padding:4px 7px;background:transparent;
 overflow-wrap:anywhere;transition:background-color .14s
}
@media (prefers-reduced-motion:reduce){button,select{transition:none}}
button:disabled{opacity:.44;cursor:default}
button[aria-pressed=true]{background:var(--wash)}
button:enabled:hover,select:hover{background-color:color-mix(in srgb,var(--primary) 13%,transparent)}
button:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
select{
 appearance:auto;background-color:var(--sherlock-control-bg);max-width:min(100%,224px);
 text-overflow:ellipsis;padding:3px 4px;border:1px solid var(--sherlock-control-border);min-height:28px;
 font-weight:520;color:var(--sherlock-control-text,var(--sherlock-text))
}
::slotted(a){color:var(--action)!important}
::slotted(a[slot^="source-link-"]){display:inline-flex;align-items:center;min-height:26px}
.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;margin:0}
.hint,.labels,.axis,.date,.periods,.range{color:var(--muted);font-size:12px;font-weight:400}
h3,strong,b,.num{font-weight:610}
header,.controls,.dates,.switches,.guide,.toolbar,.chips,.details,.focal{
 display:flex;gap:6px;align-items:center;flex-wrap:wrap
}
.switches,.controls,.time-tools{max-width:100%}
header{
 gap:5px 14px;justify-content:space-between;font-size:12px;
 border-bottom:1px solid var(--rule);margin-bottom:10px;padding-bottom:5px
}
.switches{flex:1 0 auto;justify-content:flex-start;gap:2px 4px}
.controls{flex:0 1 auto;justify-content:flex-end;gap:5px 12px;margin-inline-start:auto}
:is(.controls,.peers,.ledger-head) select{
 border:0;border-radius:4px;background-color:transparent;color:inherit;min-height:28px
}
:is(.controls,.peers,.ledger-head) select:hover{background-color:var(--wash)}
.controls>select{padding-inline:5px;field-sizing:content;font-weight:550}
.controls>select+.time-tools{position:relative}
/* Reserve space for the longest forecast option so changing the
   plotted field never moves the date stepper to another line. */
.controls>select.forecast-metric{field-sizing:fixed;text-align:end}
@container reading (max-width:455px){
 .controls:has(.forecast-metric){column-gap:8px}
 .controls>select.forecast-metric{padding-inline:3px;font-size:12px}
 .forecast-metric+.time-tools{gap:2px}
 .forecast-metric+.time-tools>button{padding-inline:4px}
}
@container reading (max-width:324px){
 .controls:has(.forecast-metric){column-gap:5px}
 .forecast-metric+.time-tools .dates .square{width:24px}
 .forecast-metric+.time-tools .dates .hour-date{appearance:none;text-align:center}
}
.controls>select+.time-tools::before{content:'';height:12px;width:1px;background:var(--rule);position:absolute;inset-inline-start:-6px;top:calc(50% - 6px)}
@container reading (max-width:500px){.controls>select+.time-tools::before{display:none}}
.controls :is(.price-bases,.push-sort){display:flex;align-items:center;justify-content:flex-end;gap:2px}
.controls :is(.price-bases,.push-sort) button{min-height:28px;font-size:12px;white-space:nowrap;padding:3px 6px}
.controls :is(.price-bases,.push-sort) button[aria-pressed=true]{background:var(--wash);color:var(--action)}
.controls .price-bases .hint+button{margin-inline-start:4px}
.controls .push-sort select{field-sizing:content;padding-inline:3px;margin-inline-end:5px}
@container reading (min-width:500px) and (max-width:690px){
 header:has(.price-bases,.push-sort,.quotient-form) .switches .link{padding-inline:4px}
 header:has(.price-bases,.push-sort,.quotient-form) .switches .link span{display:none}
 header:has(.price-bases,.push-sort,.quotient-form) .switches .mode{padding-inline:4px}
}
@container reading (max-width:320px){
 .controls :is(.price-bases,.push-sort) button{padding-inline:4px}
 .controls .price-bases .hint+button{margin-inline-start:1px}
 .controls .push-sort select{margin-inline-end:1px;padding-inline:0}
}
@container reading (max-width:255px){
 .controls .price-bases>.hint{display:none}
}
.metric{font-size:13px}
.scope-note{margin:0 0 10px;padding:0 0 8px;line-height:1.55;font-size:12px;overflow-wrap:anywhere;border-bottom:1px solid var(--rule)}
.scope-note b{font-weight:600;margin-right:8px}
.scope-note span{color:var(--muted)}
.source-period{font-size:12px;font-variant-numeric:tabular-nums;color:var(--muted);text-align:end;overflow-wrap:anywhere}
.time-tools{
 display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:nowrap;
 font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap
}
/* Date stepping is one group. Reserve fills for hover and active ranges. */
.dates{gap:0;max-width:100%;flex-wrap:nowrap}
.dates select{
 color:var(--sherlock-text);background:transparent;border:none;border-radius:4px;
 min-height:28px;font-size:13px;padding:2px 3px;cursor:pointer;font-weight:550
}
.dates select:hover{background-color:var(--wash)}
.dates .square{flex:none}
.time-tools>button{flex:none;min-height:28px;padding:3px 5px}
.time-tools>button[aria-disabled=true]{cursor:default;background:none;color:var(--muted)}
.time-tools .period-toggle[data-sliced]{background:var(--wash)}
.time-tools .period-toggle{min-width:42px;text-align:center}
@container reading (width<226px){
 /* The complete day matters more than the native select arrow.
    Preserve the select itself, including keyboard and pointer access. */
 .time-tools:has(.period-toggle) .dates select:is(.iso-date,.hour-date){
  appearance:none;text-align:center;background:var(--wash);padding-inline:1px;min-height:26px
 }
}
.period-reset{justify-content:flex-end;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.period-reset .link{white-space:nowrap}
.period-reset,.period-editor{margin:0 0 10px}
.period-reset{padding-bottom:7px;border-bottom:1px solid var(--rule)}
header:has(+.settings:not([hidden])){margin-bottom:0}
header+.settings{border-top:0}
header+.settings[hidden]+.time-range:not(:empty){margin-top:-3px}
.instrument-time .stamp-sep{position:absolute;clip-path:inset(50%);white-space:pre;width:1px;height:1px;overflow:hidden}
.instrument-time .published-at{white-space:nowrap;font-variant-numeric:tabular-nums}
.instrument-time:has(.published-at){column-gap:10px;align-items:baseline}
.instrument-time .publication{display:inline-flex;gap:0 6px;align-items:baseline;flex-wrap:wrap}
.instrument-time .publication:not(:only-child){margin-inline-start:auto;justify-content:flex-end}
.instrument-time .publication>.published-at{color:var(--sherlock-text)}
.instrument-time .publication[data-shared-day]{gap:2px 12px;max-width:100%}
.publication .publication-head{display:inline-flex;gap:5px;flex-wrap:wrap}
.publication .issue-day::before{content:attr(data-day);font-variant-numeric:tabular-nums}
.publication .issue-sites{display:inline-flex;flex-wrap:wrap;max-width:100%;gap:2px 14px}
.publication .issue-site{display:inline-flex;max-width:100%;gap:0 4px;flex-wrap:wrap;align-items:baseline}
.publication .issue-site .published-at{color:var(--sherlock-text)}
@container reading (max-width:500px){
 .instrument-time .publication:not(:only-child){margin-inline-start:0;justify-content:flex-start}
}
.analysis>.instrument-time{margin:0;line-height:1.4}
.analysis:has(>.instrument-time,>.price-meta){row-gap:7px}
@container reading (max-width:380px){
 .time-tools{gap:2px}
 .time-tools>button{padding-inline:4px}
 .time-tools .period-toggle{min-width:33px}
 .time-tools .dates select{font-size:12px;padding-inline:1px}
 .analysis .instrument-time{font-size:11px;gap:0 3px}
 .analysis:has(>.instrument-time,>.price-meta){row-gap:5px}
}
.perspectives{display:flex;gap:4px;align-items:center;font-size:12px;border-bottom:1px solid var(--rule);padding-bottom:5px}
.perspectives button[aria-pressed=true]{color:var(--action);font-weight:610}
/* Short markers follow the label. They don't consume space when the row wraps. */
.switches .mode{
 position:relative;min-height:28px;min-width:30px;white-space:nowrap;line-height:20px;
 padding:3px 6px 5px;color:var(--muted);border-radius:4px
}
.switches .mode[aria-pressed=true]{background:transparent;color:var(--sherlock-text);font-weight:630}
.switches .mode[aria-pressed=true]::after{
 content:'';position:absolute;inset:auto 10% 0;height:2px;background:var(--primary);pointer-events:none
}
.switches .mode:hover{color:var(--action)}
/* Align the first label and indicator with the title above and table below.
   Keep the full hit area and spacing between adjacent tabs. */
header .switches>.mode:first-child{padding-inline-start:0!important}
header .switches>.mode:first-child[aria-pressed=true]::after{inset-inline-start:0}
.switches .link{display:inline-flex;justify-content:center;min-height:28px;min-width:28px;align-items:center;gap:4px;color:var(--sherlock-text);margin-inline-start:0;border-radius:5px}
.switches .link[aria-expanded=true]{background:var(--wash)}
.switches .link svg{width:15px;height:15px;flex:none;color:var(--muted)}
.switches .link[aria-expanded=true] svg{color:var(--action)}
@container reading (max-width:548px){
 .switches{gap:0 2px}
 .switches .mode{padding-inline:4px}
 .controls{gap:4px 9px}
}
@container reading (max-width:404px){
 .switches .link span{display:none}
 .switches .mode .scope-name{font-size:11px}
 .switches .mode:has(.scope-name){padding-inline:1px}
 .switches .mode{padding-inline:3px}
 .switches .link{padding:4px}
}
/* Prefer complete tab names. Remove the settings caption before
   abbreviating, and leave an unbroken group of dates at the right. */
header[data-fit] .switches .link{margin-inline-start:0;padding-inline:4px}
header[data-fit] .switches .link span,
header[data-fit] .switches .link::before{display:none}
header[data-fit]{column-gap:10px}
header[data-fit=compact]:has(.ledger-years){column-gap:8px}
header[data-fit] .switches{column-gap:2px}
header[data-fit="compact"] .switches .mode{font-size:12px}
header[data-stacked] .switches .link::before{display:none}
header[data-fit] .switches .mode:not(:has(.scope-name)){padding-inline:3px}
header[data-fit] .ledger-years button{padding-inline:3px}
@container reading (min-width:346px){
 header[data-fit="brief"] .switches .mode:not(:has(.scope-name)){padding-inline:5px}
}
@container reading (width<240px){
 header[data-fit="brief"] .switches:has(.mode:nth-child(5)){column-gap:1px}
 header[data-fit="brief"] .switches:has(.mode:nth-child(5)) .mode{padding-inline:2px;min-width:28px}
}
@container reading (width<202px){
 /* Keep the settings action with its tabs. Six short labels and the
    action fit the narrowest card without shrinking the text or targets. */
 header[data-fit="brief"] .switches:has(.mode:nth-child(6),.mode:nth-child(5)[data-key="original-matrix"][data-brief]) .mode{padding-inline:1px;min-width:24px}
 header[data-fit="brief"] .switches:has(.mode:nth-child(6),.mode:nth-child(5)[data-key="original-matrix"][data-brief]) .link{min-width:24px;padding-inline:2px}
}
header[data-fit="brief"] .switches .mode[data-brief]{font-size:0;line-height:0}
header[data-fit="brief"] .switches .mode[data-brief]::before{content:attr(data-brief);font-size:12px;line-height:20px}
.square{display:grid;place-items:center;width:26px;height:26px;font-size:16px;padding:0;line-height:1}
.dates .square{display:flex;align-items:center;justify-content:center;font-size:0;width:28px;height:28px}
.dates .square::before{
 content:'';width:7px;height:7px;border:solid currentColor;border-width:1.5px 1.5px 0 0;
 transform:translateX(1px) rotate(-135deg)
}
.dates .square:last-child::before{transform:translateX(-1px) rotate(45deg)}
@container reading (min-width:549px){
 /* Settings belong to the tab group. A view without filters should not
    send the same button to the opposite edge of the card. */
 header:not([data-fit],[data-stacked]) .switches:has(.mode) .link{margin-inline-start:6px}
 header:not([data-fit],[data-stacked]) .switches:has(.mode) .link::before{content:'';height:13px;width:1px;margin-inline-end:7px;background:var(--rule)}
 .switches .mode{font-size:13px}
}
@container reading (max-width:548px){
 header{gap:4px 10px;padding-bottom:4px;margin-bottom:8px}
 .switches .mode{padding-block:3px 5px}
}
@container reading (max-width:300px){
 .time-tools{gap:1px}
 .time-tools>button{padding-inline:3px}
 .time-tools .dates .square{width:24px}
 .time-tools .start-label{font-size:0}
 .time-tools .start-label::before{content:'起点';font-size:12px}
}
@container reading (max-width:239px){
 .controls:has(.forecast-metric){column-gap:2px}
 .controls>select.forecast-metric{
  width:36px;appearance:none;text-align:left;padding:0 10px 0 1px;cursor:pointer;
  background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);
  background-position:right 5px center,right 1px center;background-size:4px 4px;background-repeat:no-repeat
 }
 .forecast-metric+.time-tools{gap:1px}
 .forecast-metric+.time-tools .dates select.hour-date{padding-inline:0}
 .forecast-metric+.time-tools .start-label,.forecast-metric+.time-tools .period-toggle{
  min-width:26px;padding-inline:0
 }
 .forecast-metric+.time-tools .start-label{text-align:start}
 .forecast-metric+.time-tools .period-toggle{margin-inline-start:2px;text-align:end}
}
.link,.inline{color:var(--action);font-size:12px;padding:4px}
.settings,.analysis,.stack,.cells,.band,.details,.record-list,.guide{max-width:100%}
${editorStyle}
.toolbar>:first-child{flex:1 1 auto}
.chip{border:1px solid var(--rule);border-radius:6px;background:var(--paper)}
.chip[aria-pressed=true]{border-color:var(--primary)}
.analysis{display:grid;gap:12px;overflow-wrap:anywhere}
.band{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:start}
.slot{flex:1 1 min(212px,100%);container-type:inline-size}
.lead-slot,.shift-slot,.low-slot,.gap-slot{flex-basis:min(135px,100%)}
.series-slot,.rank-slot,.heat-slot,.slope-slot,.focus-slot{flex:2 1 min(318px,100%)}
.summary{display:grid;gap:3px}
.summary>.hint{padding-inline:5px}
.answer{display:grid;grid-template-columns:fit-content(72%) minmax(0,1fr);gap:0 10px;align-items:baseline;padding:3px 5px}
.answer .hint{grid-column:1/-1}
.big{font-weight:560;font-size:clamp(21px,7cqi,34px);letter-spacing:-.025em;line-height:1.28}
.unit{font-size:13px;letter-spacing:0;font-weight:470;margin-inline-start:3px}
.owner{font-size:14px;font-weight:520}
@container (max-width:224px){.owner{grid-column:1/-1;font-size:13px}}
.record-list{display:grid;grid-template-columns:var(--columns);overflow:auto;scrollbar-width:thin;max-height:max(254px,58vh);overscroll-behavior:contain}
.row{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;min-height:40px;border-radius:0;border-bottom:1px solid var(--rule);gap:0;padding:4px 0;max-width:none}
.row>span{padding-inline:7px}
.labels{position:sticky;top:0;min-height:29px;background:var(--paper);z-index:1}
.value,.change,.num{text-align:right}
.row:is(button){border-inline-start:2px solid transparent}
.record-list button.row[aria-pressed=true]{border-inline-start-color:var(--ink);background:var(--wash)}
.record-list button.row[aria-pressed=false]:hover{background:var(--soft)}
.record-list button.row[aria-pressed=true] .name>span{font-weight:600}
.name{display:flex;gap:8px;align-items:baseline}
.row-list-bars .row .name>span{text-wrap:balance}
.ordinal{white-space:nowrap;flex:none;font:11px/1.5 var(--sherlock-font-mono,monospace);color:var(--muted)}
.narrow{display:none}
.track{position:relative;display:block;height:2px;background:var(--rule);margin-inline:5px}
.bar .track{height:9px;margin-inline:0;background:var(--soft)}
.track>.fill,.track>.join{position:absolute;top:0;bottom:0;background:var(--ink);border-radius:2px}
.zero{position:absolute;top:-3px;bottom:-3px;border-left:1px solid var(--muted)}
.track>.dot{position:absolute;width:10px;height:10px;border-radius:50%;background:var(--ink);border:1.5px solid var(--paper);top:50%;transform:translate(-50%,-50%)}
.track>.start{background:var(--paper);border:1.5px solid var(--ink)}
.row>:is(.spark,.span,.bar){align-self:center}
.mini{display:block;height:30px;width:100%}
.trend-rows .spark{border-inline-start:1px solid var(--rule);padding-inline:10px 4px}
.trend-rows .labels .spark{display:flex;align-items:baseline;justify-content:space-between;gap:5px}
.trend-rows .labels .spark span{line-height:1.35}
.trend-rows .spark .mini{cursor:crosshair;--line:color-mix(in srgb,var(--ink) 56%,var(--sherlock-text))}
@supports (color:oklch(from white l c h)){
 .trend-rows .spark .mini{--line:oklch(from var(--ink) min(l,.54) c h)}
}
:host-context([data-workbench-style="dark"]),:host-context([data-workbench-style="openterminal"]),
:host-context([data-sherlock-theme="dark"]:not([data-workbench-style])){--native-mark:100%}
:host-context([data-workbench-style="dark"]) .trend-rows .spark .mini,
:host-context([data-workbench-style="openterminal"]) .trend-rows .spark .mini,
:host-context([data-sherlock-theme="dark"]:not([data-workbench-style])) .trend-rows .spark .mini{--line:var(--ink)}
.rank-coverage{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0 6px;margin-bottom:4px;padding:3px 4px 5px;border-bottom:1px solid var(--rule);color:var(--muted);font-size:12px;line-height:1.5}
.rank-coverage .link{flex:none;margin-inline-start:auto;padding-inline:0}
.trend-rows .mini-guide{visibility:hidden;pointer-events:none}
.trend-rows .mini:hover .mini-guide{visibility:visible}
.trend-rows .labels .spark small{font:inherit;text-align:center}
@container (min-width:391px) and (max-width:536px){
 .trend-rows .labels .spark{display:grid;grid-template-columns:1fr 1fr;row-gap:0}
 .trend-rows .labels .spark small{grid-row:1;grid-column:1/-1}
 .trend-rows .labels .spark span:last-child{text-align:right}
}
@container (max-width:390px){
 .trend-rows .labels{display:block;padding-block:2px 5px;min-height:0}
 .trend-rows .labels>span:not(.spark){display:none}
 .trend-rows .spark{border:0;padding-inline:2px}
 .trend-rows .row:not(.labels){padding-block:7px}
}
.details.trend-facts{
 display:grid;grid-template-columns:1.2fr repeat(2,1fr);gap:0;padding-left:0;align-items:stretch
}
.trend-facts>div,.trend-facts>.inline{
 display:flex;align-items:baseline;justify-content:space-between;gap:2px 10px;flex-wrap:wrap;
 border-radius:0;padding:4px 12px;text-align:start
}
.trend-facts>.inline{border-inline-start:1px solid var(--rule)}
.trend-facts .when{color:var(--muted);font-size:12px;margin-inline-start:6px}
.trend-facts b{font-size:13px;overflow-wrap:anywhere}
.trend-facts>.inline[aria-current=true]{background:var(--wash)}
@container reading (max-width:470px){
 .details.trend-facts{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:3px}
 .trend-facts>div{grid-column:1/-1;padding:0 7px 3px}
 .trend-facts>.inline{padding:3px 7px}
 .trend-facts>.inline:first-of-type{border:0}
}
@container reading (max-width:354px){
 .trend-facts>.inline{display:grid;gap:1px}
}
@container reading (max-width:295px){
 .details.trend-facts.wide-readings{grid-template-columns:minmax(0,1fr)}
 .trend-facts.wide-readings>.inline{display:flex;gap:2px 6px;border-inline-start:0;border-top:1px solid var(--rule)}
}
.analysis>.band:first-child .record-list:has(>.row:last-child:nth-child(-n+4)) .mini{height:clamp(40px,10cqi,66px)}
@container (max-width:390px){
 .record-list{display:block}
 .row{display:flex;flex-wrap:wrap;gap:3px 4px;padding:7px 4px}
 .row>span{padding:0 2px}
 .row .name{order:0;flex:1 1 37%}
 .row .value{order:1}
 .row .change{order:2}
 .row .spark,.row .span,.row .bar{order:3;flex:1 1 42%;min-width:90px;max-width:100%}
 .row .spark{flex-basis:100%}
 .narrow{display:inline;color:var(--muted)}
 .labels{display:none}
}
.record-list .labels{border-inline-start:2px solid transparent}
.row .narrow{margin-inline-start:3px}
.row .narrow:first-child{margin:0 3px 0 0}
@container (max-width:390px){
 .record-list button.row{width:100%}
 .row-list-bars .row:not(.labels){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 8px;padding:7px 5px 9px;align-items:baseline}
 .row-list-bars .row .bar{grid-column:1/-1;min-width:0;width:100%}
 .row-list-bars .track{height:6px}
 .row-list-bars .name{gap:6px}
}
.rank-board{row-gap:9px}
.rank-totals{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0}
.rank-totals .slot+.slot{border-inline-start:1px solid var(--rule);padding-inline-start:12px}
.rank-totals .answer{grid-template-columns:minmax(0,1fr);gap:2px;padding:2px 8px;text-align:left}
.rank-totals .big{font-size:clamp(18px,10cqi,25px);line-height:1.2}
.rank-totals .owner{font-size:13px;overflow-wrap:anywhere}
.rank-totals .gap-slot .owner{font-size:12px;color:var(--muted)}
@container (min-width:265px){
 .rank-totals .answer{grid-template-columns:fit-content(58%) minmax(0,1fr);column-gap:11px}
}
.rank-board .details{padding-left:9px}
@container reading (min-width:796px){
 .rank-board{grid-template-columns:clamp(184px,23cqi,264px) minmax(0,1fr);column-gap:16px}
 .rank-board>*{grid-column:1/-1}
 .rank-board .rank-totals{grid-column:1;grid-auto-flow:row;grid-template-columns:minmax(0,1fr);align-content:center;gap:10px;border-right:1px solid var(--rule);padding-right:16px}
 .rank-board .rank-totals+.band{grid-column:2;align-self:center}
 .rank-totals .slot+.slot{border-left:0;padding-left:0;border-top:1px solid var(--rule);padding-top:10px}
 .rank-totals .answer{padding:3px 7px}
}
@container reading (max-width:320px){
 .rank-totals .slot+.slot{padding-left:7px}
 .rank-totals .answer{padding-inline:3px}
 .rank-totals .owner{font-size:12px}
 .rank-totals .unit{font-size:11px}
}
.rank-extremes .rank-totals .answer{grid-template-columns:auto minmax(0,1fr);gap:2px 5px;padding-inline:5px}
.rank-extremes .rank-totals .hint{grid-column:1;grid-row:1}
.rank-extremes .rank-totals .unit{grid-column:2;grid-row:1;color:var(--muted);margin-inline-start:0;font-size:12px;line-height:1.4}
.rank-extremes .rank-totals :is(.big,.owner){grid-column:1/-1}
.rank-extremes .rank-totals .big{font-size:clamp(17px,13cqi,24px);font-variant-numeric:tabular-nums}
.rank-extremes .rank-totals .owner{font-weight:550}
@container reading (min-width:796px){
 .rank-extremes .rank-totals{gap:6px}
 .rank-extremes .rank-totals .slot+.slot{padding-top:6px}
 .rank-extremes .rank-totals .answer{align-items:baseline}
 .rank-extremes .rank-totals .owner{grid-column:2;grid-row:1;justify-self:end;text-align:right}
 .rank-extremes .rank-totals .big{grid-column:1;grid-row:2;font-size:18px}
 .rank-extremes .rank-totals .unit{grid-column:2;grid-row:2}
}
@container reading (max-width:400px){
 .rank-extremes .rank-totals .slot+.slot{padding-left:5px}
 .rank-extremes .rank-totals .unit{font-size:11px}
}
@container reading (max-width:335px){
 .rank-extremes .rank-totals{grid-auto-flow:row;grid-template-columns:minmax(0,1fr)}
 .rank-extremes .rank-totals .slot+.slot{padding:0;border:0;border-top:1px solid var(--rule)}
 .rank-extremes .rank-totals .answer{grid-template-columns:38px minmax(0,1fr) auto auto;align-items:center;gap:5px;padding:6px 4px}
 .rank-extremes .rank-totals .owner{grid-column:2;grid-row:1}
 .rank-extremes .rank-totals .big{grid-column:3;grid-row:1;font-size:14px;letter-spacing:0}
 .rank-extremes .rank-totals .unit{grid-column:4;grid-row:1}
 .rank-extremes .rank-totals .gap-slot .owner{display:none}
}
@container reading (max-width:236px){
 .rank-extremes .rank-totals .answer{grid-template-columns:36px minmax(0,1fr) auto auto;gap:3px;padding-inline:2px}
 .rank-extremes .rank-totals .unit{font-size:11px}
 .rank-extremes .rank-totals .big{font-size:13px}
}
.guide,.axis,.periods,.range{display:flex;align-items:center;gap:6px;justify-content:space-between}
.guide{justify-content:flex-start;font-size:12px;margin:0 0 7px}
.guide>:last-child{margin-left:auto}
.heat{--cool:var(--sherlock-chart-1);--warm:var(--sherlock-chart-3);--base:var(--paper)}
.ramp{display:inline-block;width:clamp(40px,19cqi,110px);height:8px;border-radius:2px;background:linear-gradient(90deg,color-mix(in srgb,var(--cool) 10%,var(--base)),var(--cool))}
.ramp.polar{background:linear-gradient(90deg,var(--warm),var(--base),var(--cool))}
.matrix{display:grid;align-items:center;grid-template-columns:minmax(52px,var(--left)) minmax(max(80px,calc(var(--count)*11px)),1fr) minmax(var(--end),max-content);row-gap:4px;overflow:auto;max-height:max(240px,60vh);scrollbar-width:thin}
.matrix .periods{grid-column:1/-1;grid-row:1;padding-inline:var(--left) var(--end)}
.matrix .category{grid-column:1;position:sticky;left:0;z-index:1;background:var(--paper);padding-right:6px;align-self:stretch;display:flex;align-items:center}
.matrix b{grid-column:3;padding-left:6px;position:sticky;right:0;background:var(--paper);text-align:right}
.matrix .row-key{grid-column:1;grid-row:1;background:var(--paper);position:sticky;left:0;z-index:1}
.matrix .periods.years{grid-column:2;padding:0;gap:2px;white-space:nowrap}
.years .at,.matrix .category.selected{color:var(--action);font-weight:610}
.years:not(.fitted)>:not(:first-child,:last-child){display:none}
.matrix .years.fitted{display:grid;grid-template-columns:repeat(var(--count),minmax(0,1fr));text-align:center}
.matrix .read-unit{grid-column:3;grid-row:1;text-align:right;background:var(--paper);position:sticky;right:0}
.tiles{grid-column:2;display:grid;grid-template-columns:repeat(var(--count),minmax(0,1fr));gap:2px}
.tile{--tint:var(--cool);width:100%;height:clamp(23px,5.8vh,32px);border-radius:2px;padding:0;background:color-mix(in srgb,var(--tint) var(--shade),var(--base))}
.negative{--tint:var(--warm)}
.tile.missing{background:repeating-linear-gradient(-45deg,var(--soft),var(--soft) 3px,var(--rule) 3px,var(--rule) 4px)}
.tile.at{outline:1px solid color-mix(in srgb,var(--sherlock-text) 48%,transparent);outline-offset:-1px}
.tile:enabled:hover{outline:1px solid var(--sherlock-text);outline-offset:-1px}
.tile:enabled:hover{background-color:color-mix(in srgb,var(--tint) var(--shade,20%),var(--base))}
.tile[aria-current=true]{box-shadow:inset 0 0 0 3px var(--paper);outline:2px solid var(--sherlock-text);outline-offset:-2px}
.tile:focus-visible{outline:2px dashed var(--sherlock-text)}
.pair{display:grid;width:100%;grid-template-columns:var(--left) minmax(50px,1fr) var(--end);gap:10px;align-items:center;padding:7px 4px;min-height:38px}
.slope .axis{padding-inline:calc(var(--left) + 15px) calc(var(--end) + 15px)}
.pair .join{top:-.5px;bottom:-.5px}
.focal{justify-content:space-between}
.focus:not(.with-extremes){container:focus-area / inline-size}
.focus .focal>select{border-color:transparent;background-color:transparent;padding-inline:0 4px;font-weight:610}
.focus .focal>select:hover{background-color:var(--soft)}
.focus-sample,.focus-at,.focus-rate{display:flex;align-items:baseline;justify-content:flex-end;flex-wrap:wrap;gap:1px 10px}
.focus-sample{margin-left:auto;font-variant-numeric:tabular-nums}
.focus-sample>*{overflow-wrap:anywhere;max-width:100%}
.focus-at{max-width:100%}
.focus-sample .focus-rate{padding-inline-start:12px;border-left:1px solid var(--rule)}
.focus-sample b{font-size:16px}
.focus:not(.with-extremes) .plot{margin:8px 5px 2px 0}
.focus-field{position:relative;width:0;flex:1;min-width:0}
.focus-field svg.trace{width:100%;overflow:visible}
.focus-field .peak-cursor{bottom:21px}
.focus-field .peak-cursor span{white-space:normal;overflow-wrap:anywhere;width:max-content;max-width:var(--available);text-align:center;box-shadow:none;line-height:1.4}
.focus-dates{position:relative;height:18px;overflow:hidden;margin-top:3px;cursor:default;font-size:12px;color:var(--muted);white-space:nowrap}
.focus-dates span{position:absolute;left:var(--at);transform:translateX(-50%)}
.focus-dates span:first-child{transform:none;left:0}
.focus-dates span:last-child:not(:first-child){transform:none;left:auto;right:0}
.focus .range{position:relative;padding:0;align-self:stretch;gap:0;justify-content:flex-start;font-variant-numeric:tabular-nums}
.focus:not(.with-extremes) .range{margin-bottom:21px}
.focus .range span{position:relative;line-height:1;height:0;transform:translateY(-.5em)}
@container focus-area (max-width:441px){
 .focus-sample:has(.focus-rate){flex:1 0 100%;justify-content:space-between;column-gap:7px}
 .focus-at,.focus-sample .focus-rate{gap:1px 5px}
 .focus:not(.with-extremes) .focal{row-gap:2px}
}
@container focus-area (max-width:308px){
 .focus-sample:has(.focus-rate) .focus-at,.focus-sample .focus-rate{width:100%;justify-content:space-between;padding:1px 0 0;border:0}
 .focus-at{column-gap:4px}
 .focus-sample b{font-size:14px}
 .focus-dates{font-size:11px}
}
.focal b,.turnpoint b{font-size:15px;line-height:1.4}
.plot{display:flex;gap:6px;margin-block:10px 3px;cursor:crosshair}
.range{flex-direction:column;padding-block:2px;flex:none;align-items:flex-end;white-space:nowrap}
@container (max-width:320px){.range{font-size:11px}.comparison .bridge{gap:7px}}
svg.trace{display:block;flex:auto;height:clamp(96px,25cqi,156px);width:0}
.extremes{display:flex;flex-wrap:wrap;gap:8px}
.turn>select,.turn>strong{display:block;margin:0 0 6px}
.turnpoint{display:grid;gap:2px;flex:1 1 106px;padding:6px 8px;border:1px solid var(--rule)}
.with-extremes .focal{gap:2px 12px;align-items:baseline}
.with-extremes .focus-sample{gap:1px 8px;max-width:100%}
.with-extremes .focal .hint{margin-left:auto}
.with-extremes .focal b{font-size:17px}
.with-extremes .axis{font-size:12px;color:var(--muted);justify-content:space-between}
.with-extremes .plot{margin:44px 8px 42px}
.with-extremes .plot:has(.peak-date){margin-bottom:68px}
.peak-date{position:absolute;color:var(--muted);font-size:12px;white-space:nowrap;
 top:calc(100% + 44px);left:var(--at);transform:translateX(calc(-1 * var(--at)))}
.peak-date.center,.peak-date.between{transform:translateX(-50%)}
@container (max-width:346px){.peak-date.between{display:none}}
.extreme-field{position:relative;width:100%;height:clamp(116px,27cqi,177px);align-self:center}
.extreme-field svg.trace{width:100%;height:100%;overflow:visible}
.peak-note{position:absolute;left:var(--at);transform:translateX(calc(-1 * var(--at)));line-height:20px;
 padding:3px 7px;display:flex;align-items:baseline;justify-content:center;gap:5px 8px;z-index:1;cursor:pointer;
 background:none;font-size:12px;white-space:nowrap;border-radius:4px;text-align:center}
.peak-note b{font-size:15px;letter-spacing:.1px}
.peak-note>*{flex:none}
.peak-note.compact{flex-wrap:wrap;line-height:16px;row-gap:0}
.peak-note.compact b{flex-basis:100%;font-size:12px}
.with-extremes .plot:has(.compact.high){margin-top:53px}
.with-extremes .plot:has(.compact.low){margin-bottom:79px}
.extreme-field:has(.compact.low) .peak-date{top:calc(100% + 54px)}
.peak-note.high{bottom:calc(100% + 7px);border-bottom:2px solid var(--tone)}
.peak-note.low{top:calc(100% + 7px);border-top:2px solid var(--tone)}
.peak-note[aria-pressed=true],.peak-note:enabled:hover{background:color-mix(in srgb,var(--tone) 13%,transparent)}
.peak-stem{position:absolute;pointer-events:none;border-left:1px solid var(--tone)}
.peak-stem.high{top:-7px}
.peak-stem.low{bottom:-7px}
.peak-cursor{position:absolute;inset-block:0;pointer-events:none;border-left:1px solid var(--muted)}
.peak-cursor span{position:absolute;bottom:1px;white-space:nowrap;background:var(--paper);padding:4px 7px;
 border:1px solid var(--rule);box-shadow:0 2px 10px #0002;border-radius:5px;font-size:12px;max-width:none}
.peak-cursor span.top{bottom:auto;top:1px}
@container (max-width:322px){
 .peak-note{padding:3px;gap:2px 5px;font-size:11px}
 .peak-note b{font-size:13px}
 .with-extremes .plot{margin-inline:1px}
 .with-extremes .range{display:none}
 .extreme-field{height:111px}
}
@container (min-width:248px) and (max-width:322px){
 .with-extremes .range.compact-axis{display:flex}
}
.details{border-inline-start:3px solid var(--ink);padding-left:9px;gap:4px 12px;align-items:baseline;font-size:13px}
.details.package-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px 0;align-items:stretch;padding:0}
.package-facts .pkg-fact{display:grid;grid-row:span 2;grid-template-rows:subgrid;gap:2px;padding-inline:10px;overflow-wrap:anywhere}
.pkg-fact+.pkg-fact{border-inline-start:1px solid var(--rule)}
.pkg-fact b{font-size:13px;font-weight:580}
@container (max-width:540px){
 .details.package-facts{grid-template-columns:repeat(2,minmax(0,1fr))}
 .package-facts .pkg-fact{padding-inline:7px}
 .package-facts .pkg-fact:nth-child(odd){border-inline-start:0}
 .package-facts .pkg-fact:nth-child(3):last-child{grid-column:1/-1;display:flex;align-items:baseline;flex-wrap:wrap;gap:1px 8px}
}
.record{display:flex;flex-wrap:wrap;flex-basis:100%;gap:8px 16px;margin:4px 0}
.record dl,.record dd{margin:0}
.record.source-meta{margin:0;color:var(--muted);gap:2px 14px;font-size:12px}
.record.source-meta>div{display:flex;flex-wrap:wrap;gap:0 5px}
.record.source-values{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11em),1fr));gap:8px 14px;
 padding-top:8px;border-top:1px solid var(--rule);font-variant-numeric:tabular-nums}
.source-values dt{color:var(--muted);font-size:12px}
.source-values dd{margin-top:2px;font-weight:520}
.source-values .measured dd{font-weight:650;color:var(--action)}
.details.quote-detail{
 container:quote / inline-size;display:grid;grid-template-columns:minmax(0,1fr);
 align-content:start;gap:7px;padding-inline:10px 5px
}
.quote-title,.quote-id,.quote-id>div,.quote-meta>div{
 display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px
}
.quote-detail .quote-meta{gap:5px}
@container reading (min-width:694px){
 .quote-rank .quote-detail.with-rail{row-gap:clamp(7px,1.2cqi,13px)}
 .with-rail .prices dd{font-size:17px}
}
.quote-activity .row:not(.labels){min-height:35px}
.quote-activity .row .value{font-variant-numeric:tabular-nums}
.quote-activity .row.signed .value,.quote-detail .quote-facts .signed dd{
 color:color-mix(in srgb,var(--ink) 64%,var(--sherlock-text))
}
.quote-activity .track{height:7px}
.quote-activity .row .value{white-space:nowrap}
@container (min-width:245px) and (max-width:390px){
 .row-list-bars.quote-activity .row:not(.labels){
  grid-template-columns:minmax(0,34%) minmax(0,1fr) auto;align-items:center;gap:5px;padding:4px;min-height:32px
 }
 .row-list-bars.quote-activity .row .bar{grid-column:auto;order:1}
 .row-list-bars.quote-activity .row .value{order:2;min-width:58px}
}
.quote-rail{display:grid;grid-template-columns:auto minmax(24px,1fr) auto;align-items:center;gap:9px;
 font-size:12px;font-variant-numeric:tabular-nums}
.quote-rail .track{height:4px;border-radius:2px}
.quote-rail .mark-price{position:absolute;top:50%;width:9px;height:9px;border-radius:50%;
 background:var(--action);box-shadow:0 0 0 2px var(--paper);transform:translate(-50%,-50%)}
.quote-rail b{font-weight:550;margin-inline-start:4px;color:var(--sherlock-text)}
.quote-rail .measured b{color:var(--action)}
@container quote (min-width:230px) and (width<286px){
 .with-rail .record.quote-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}
 .with-rail .record.quote-facts.prices{grid-template-columns:repeat(3,minmax(0,1fr))}
 .with-rail .record.quote-facts>div{display:grid;row-gap:2px}
 .with-rail .record.quote-facts dt{font-size:11px}
 .with-rail .record.quote-facts dd{margin-inline-start:0}
 .with-rail .record.quote-facts>div+div::before{display:block;inset-inline-start:-6px}
}
@container quote (min-width:286px){
 .with-rail .quote-facts:not(.prices)>div{display:flex;flex-wrap:wrap;gap:0 10px;align-items:baseline}
 .with-rail .quote-facts:not(.prices) dt{align-self:baseline}
}
.quote-detail .record{margin:0;font-size:12px;line-height:1.42}
.quote-title strong{font-size:15px}
.quote-title .quote-id{flex-basis:auto;gap:2px 12px}
.quote-id>div,.quote-meta>div{column-gap:5px}
.quote-meta dd{margin-inline-start:auto}
.quote-detail .quote-facts,.quote-detail .quote-meta{
 display:grid;grid-template-columns:minmax(0,1fr);border-top:1px solid var(--rule);padding-block-start:7px
}
.quote-detail .quote-facts{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 16px}
.quote-detail .quote-facts:where(:has(>div:nth-child(3):last-child)){grid-template-columns:repeat(3,minmax(0,1fr))}
.quote-facts>div{
 position:relative;display:grid;grid-row:span 2;grid-template-rows:subgrid;row-gap:2px;
 font-variant-numeric:tabular-nums
}
.quote-facts dt{align-self:end;text-wrap:balance}
.quote-facts dt span{display:inline-block}
.quote-facts dd{font-weight:560;font-size:13px}
.quote-facts.prices dd{font-size:15px}
.quote-facts .measured dd{font-weight:650;color:var(--action)}
.quote-facts>div+div::before{
 content:'';position:absolute;inset-block:2px;inset-inline-start:-9px;border-left:1px solid var(--rule)
}
@container quote (min-width:286px){
 .quote-facts:has(>div:nth-child(4)){grid-template-columns:repeat(4,minmax(0,auto));column-gap:12px}
 .quote-facts:has(>div:nth-child(4))>div+div::before{inset-inline-start:-7px}
}
@container quote (min-width:286px) and (width<362px){
 .quote-facts:has(>div:nth-child(4)) dt{font-size:11px}
}
@container quote (width<286px){
 .quote-detail .quote-facts{grid-template-columns:minmax(0,1fr);gap:3px}
 .quote-facts>div{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 5px}
 .quote-facts>div::before{display:none}
 .quote-facts dt{align-self:baseline}
 .quote-facts dd{margin-left:auto}
}
.quote-rank .rank-totals .answer{display:flex;align-items:baseline;gap:3px 10px;flex-wrap:wrap;padding:0 6px}
.quote-rank .rank-totals .big{font-size:20px}
@container reading (min-width:694px){
 .rank-board.quote-rank{grid-template-columns:minmax(0,1fr) clamp(305px,43cqi,468px);column-gap:16px;row-gap:6px;grid-template-rows:auto 1fr}
 .quote-rank .rank-totals{grid-column:1;grid-row:1;padding:0;border:0;align-self:start}
 .quote-rank .rank-totals+.band{grid-column:1;grid-row:2;align-self:start}
 .quote-rank .quote-detail{grid-column:2;grid-row:1/3;border-left:1px solid var(--rule);padding-left:16px;padding-right:0}
}
.details:has(>.scalar-facts){row-gap:5px}
.record.scalar-context{margin:0;gap:3px 16px;font-size:12px}
.scalar-context>div{display:flex;flex-wrap:wrap;gap:0 6px}
.scalar-context dd{font-variant-numeric:tabular-nums}
.record.scalar-facts{
 display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,112px),1fr));
 column-gap:18px;row-gap:9px;margin:3px 0 1px;padding-top:8px;border-top:1px solid var(--rule);
 overflow:clip;font-variant-numeric:tabular-nums
}
.scalar-facts>div{
 position:relative;display:grid;grid-template-rows:subgrid;grid-row:span 2;row-gap:3px;min-width:0;
 overflow-wrap:anywhere;line-height:1.38
}
.scalar-facts>div::before{
 content:'';position:absolute;inset-block:1px;inset-inline-start:-10px;border-inline-start:1px solid var(--rule)
}
.scalar-facts dt{text-wrap:balance;align-self:end}
.scalar-facts dd{font-weight:550}
.scalar-facts .measured dd{font-weight:650;color:var(--action)}
@container reading (min-width:360px) and (max-width:763px){
 .record.scalar-facts:has(>div:nth-child(6):last-child){grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container reading (min-width:245px) and (max-width:515px){
 .record.scalar-facts:has(>div:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:305px){
 .switches{margin-inline-start:0}
 .pair{grid-template-columns:1fr auto;gap:8px}
 .pair .track{grid-row:2;grid-column:1/-1;margin-bottom:6px}
 .slope .axis{padding:0 5px}
 .matrix{font-size:12px}
}
.peers{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:10px;align-items:center}
.peer{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap}
.peer:last-child{justify-content:flex-end}
.peer b{font-size:14px;line-height:1.35;word-break:keep-all;overflow-wrap:anywhere}
.peer:last-child b{text-align:end}
.peers .square{width:30px;height:28px;color:var(--action)}
.peer .fixed-name{display:flex;align-items:center;gap:5px;font-size:13px;font-weight:540;overflow-wrap:anywhere}
.peer .fixed-name::before{content:'';width:8px;height:8px;flex:none;border-radius:2px;background:var(--up)}
.peer:last-child .fixed-name::before{background:var(--down)}
.fixed-peers .peer{gap:2px 8px}
.fixed-peers .peer:last-child{text-align:right}
.rate-basis{display:flex;gap:5px 12px;align-items:baseline;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:0 4px 7px}
.difference .rate-basis{margin:0 0 0 auto}
@container reading (max-width:495px){
 .fixed-peers .peer{display:grid;gap:2px}
 .fixed-peers .peer:last-child{justify-items:end}
 .difference .rate-basis{flex-basis:100%;margin:0}
}
.comparison{--up:var(--sherlock-chart-1);--down:var(--sherlock-chart-2)}
.difference,.events,.extremes{display:flex;align-items:baseline;gap:4px 12px;flex-wrap:wrap;margin-top:7px}
.difference strong{font-size:clamp(14px,4.4cqi,16px);text-wrap:balance}
.difference .hint{line-height:1.45}
.difference .hint .unit{white-space:nowrap}
.events,.extremes{font-size:12px;gap:4px}
.extremes+.events{margin-top:2px}
.extremes>.events{margin-top:0;padding-inline:5px}
@container (min-width:660px){
 .extremes>.events{border-inline-start:1px solid var(--rule);padding-inline-start:12px;margin-inline-start:7px}
 .comparison.multi-pair{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 14px}
 .multi-pair>*{grid-column:1/-1}
 .multi-pair .peers{grid-column:1;grid-row:1;display:flex;gap:8px;max-width:47cqi}
 .multi-pair .peer{gap:2px 6px}
 .multi-pair .peer select{field-sizing:content}
 .multi-pair .difference{grid-column:2;grid-row:1;margin:0;padding-left:14px;align-self:center;border-inline-start:1px solid var(--rule)}
 .multi-pair .difference .hint{font-size:12px}
}
.events .hint{margin-right:6px}
.bridge{display:flex;gap:10px;align-items:stretch;height:clamp(105px,21cqi,160px);margin-block:10px 7px}
.bridge.level{height:44px}
.bridge.level .mark .even{background:var(--muted)}
.bridge.level .mark[aria-pressed=true] .even{background:var(--primary)}
.comparison:not(.multi-pair) .difference{margin-top:9px;padding-top:9px;border-top:1px solid var(--rule)}
.comparison .extremes{column-gap:12px}
.comparison .extremes,.comparison>.events:not(.extremes+.events){padding-block-start:6px;border-top:1px solid var(--rule)}
@container reading (min-width:600px){
 .comparison:has(>.fixed-peers){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.32fr);gap:0 18px}
 .comparison:has(>.fixed-peers)>*{grid-column:1/-1}
 .comparison>.fixed-peers{grid-column:1}
 .fixed-peers>.peer{display:grid;gap:4px}
 .fixed-peers>.peer:last-child{justify-items:end}
 .comparison>.fixed-peers+.difference{display:grid;grid-column:2;grid-row:1;gap:4px;margin:0;padding:0 0 0 18px;border-top:none;border-inline-start:1px solid var(--rule);align-content:center}
 .comparison>.fixed-peers+.difference .rate-basis{margin:0}
}
.delta-bars{display:flex;position:relative;flex:1}
.delta-bars::before{content:'';position:absolute;inset:var(--zero,50%) 0 auto;border-top:1px solid var(--muted)}
.mark{position:relative;flex:1;padding:0;border-radius:3px}
.mark[aria-pressed=true]{background:var(--wash);box-shadow:inset 0 0 0 1px var(--primary)}
.mark i{position:absolute;left:16%;right:16%;max-width:66px;margin-inline:auto;min-height:1px;pointer-events:none}
.mark .above{bottom:calc(100% - var(--zero));background:var(--up);border-radius:2px 2px 0 0}
.mark .below{top:var(--zero);background:var(--down);border-radius:0 0 2px 2px}
.mark .even{height:2px;top:var(--zero);background:var(--sherlock-text)}
.mark .missing{top:0;bottom:0;background:repeating-linear-gradient(-45deg,transparent,transparent 3px,var(--rule) 3px,var(--rule) 4px)}
.mark .stamp{position:absolute;text-align:center;inset-inline:0;font-size:11px;line-height:15px;white-space:nowrap;color:var(--muted);pointer-events:none}
.mark[aria-pressed=true] .stamp{color:var(--sherlock-text);font-weight:600}
.dense .mark i{inset-inline:0}
.delta-bars{container-type:inline-size}
@container (max-width:520px){.mark:not(.few) .stamp{display:none}}
@container (max-width:290px){.mark .stamp{display:none}}
.spreads{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;border-top:1px solid var(--rule);margin-top:6px;padding-top:5px;order:1}
.comparison{display:flex;flex-direction:column}
.alternative{font-size:12px;display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 7px}
.alternative b{font-size:13px}
.multi-pair .spreads{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 10px;align-items:stretch}
.multi-pair .spreads .hint{grid-column:1/-1;padding-block:2px;display:flex;flex-wrap:wrap;gap:2px 7px}
.multi-pair .spreads .hint>span{overflow-wrap:anywhere}
.multi-pair .spreads .hint>span+span:not(:empty){border-inline-start:1px solid var(--rule);padding-inline-start:7px}
.multi-pair .alternative{justify-content:space-between;gap:0 4px;text-align:start;padding:4px;align-items:baseline;border-radius:3px}
.multi-pair .alternative b{font-variant-numeric:tabular-nums;margin-inline-start:auto}
@container (max-width:271px){
 .multi-pair .spreads{grid-template-columns:minmax(0,1fr)}
}
@container (min-width:470px){
 .multi-pair .spreads:not([data-count="5"]){grid-template-columns:repeat(3,minmax(0,1fr));column-gap:16px}
}
@container (min-width:710px){
 .multi-pair .spreads:not([data-count="5"]){grid-template-columns:minmax(85px,14%) repeat(3,minmax(0,1fr))}
 .multi-pair .spreads:not([data-count="5"]) .hint{grid-area:1/1/auto/2;align-self:stretch;flex-direction:column;justify-content:center;padding-right:8px;border-inline-end:1px solid var(--rule)}
 .multi-pair .spreads:not([data-count="5"]) .hint>span+span{border:0;padding:0}
 .multi-pair .spreads[data-count="4"] .hint{grid-row:1/3}
}
@container (min-width:840px){
 .multi-pair .spreads[data-count="5"]{grid-template-columns:repeat(5,minmax(0,1fr))}
}
.pair-slot{flex:3 1 min(340px,100%)}
.comparison .range{padding-block:0;position:relative;justify-content:space-between;font-variant-numeric:tabular-nums}
.range .middle{position:absolute;top:var(--zero);transform:translateY(-50%)}
.axis.bar-legend{gap:10px;justify-content:space-between}
.bar-legend .hint{text-align:center}
.tick{position:absolute;top:calc(100% + 4px);font-size:11px;line-height:16px;color:var(--muted);pointer-events:none;white-space:nowrap;left:50%;translate:-50%}
.mark[aria-pressed=true] .tick{font-weight:610;color:var(--sherlock-text)}
.bridge:not(.labeled) .tick{display:none}
.bridge.labeled{margin-bottom:21px}
.bridge.labeled+.bar-legend{display:none}
@container (max-width:425px){
 .spreads>.hint{width:100%}
 .alternative{font-size:12px;padding:4px 3px;gap:3px}
 .peers{gap:4px}.peer{gap:2px 7px}.peer:last-child{justify-content:flex-end}
 .difference{gap:2px 10px}
 .extremes{gap:1px}
}
/* Keep both amounts on a shared baseline even when one label is longer. */
@container (max-width:640px){
 .comparison .peers{grid-template-rows:auto auto;gap:2px 8px}
 .peers .peer{display:grid;grid-template-rows:subgrid;grid-row:1/3;justify-items:start;justify-content:stretch;row-gap:2px;align-items:end}
 .peers .peer:last-child{grid-column:3;justify-items:end}
 .peers .peer select{field-sizing:content;padding-inline:0;max-width:100%}
 .peers .peer b{align-self:start}
 .peers .square{grid-column:2;grid-row:1/3}
}
@container (max-width:280px){.comparison .peers{column-gap:4px}}
${observationStyle}
${columnStyle}
${conditionStyle}
${dateBrushStyle}
/* document */
@layer ework-workbench.ework-workbench{
 body[data-reading-mounted][data-reading-integrated] figure .comparison-switch{display:none!important}
 body[data-reading-mounted]:is([data-chart-template],[data-reading-active]){display:flex!important;flex-direction:column!important;height:auto!important;overflow:auto!important}
 body[data-reading-mounted]>[data-reading-composition]{display:block!important;flex:none!important;order:-12!important;min-width:0;width:100%!important;max-width:100%!important}
 body[data-reading-mounted][data-reading-active]>:is(figure,.chart-readout,.market-table-wrap,.terminal-table-toolbar,.terminal-table-pagination,.terminal-table-readout,[data-row-reader],.table-wrap){display:none!important}
}
`

// Rendered inside the existing, network-isolated component preview. All
// interactions are local inspection state. No custom code or styles travel
// with the planner's design. Leave the original DOM intact for replay.
export function mountComposition(parse,stats,difference,clean,css,bins,draw,columns,drawMatrix,editMatrix,cleanRules,conditionSpace,renderRules,sliceWindow,drawBrush,perspectives,additions,samePeriod,drawSamePeriod,samePeriodStyle,connectRows,hourly,hourCss,rainSchedule,rainCss,rainChanges,temperature,temperatureCss,ledgerView,ledgerCss,filingView,filingCss,amountLayout,makeGrowth,showGrowth,growthCss,canPlotFilings,plotFilings,trendCss,agreement,drawOrdering,orderingCss,levels,drawRank,rankCss,conversion,pricePosition,positionCss,fxNames,convertFocus,drawFixings,drawFixingOrder,fixingCss,drawOutlay,outlayCss,drawDays,dayCss,coverage,drawShare,shareCss,ratios,ratioView,ratioCss,annual,annualCss,firstObservation,drawFirst,thresholdCss,drawChange,changeCss,drawBaseline,baselineCss,spans,drawSpans,spanCss,moveView,moveCss,readPairs,drawPairs,pairCss,tapeView,tapeCss,readMonths,drawMonths,monthCss,drawPlaces,land,placeCss,makeHours,occurrenceCss,depthView,depthCss){
 const source=document.querySelector('script#sherlock-template-data[type="application/json"]')
 if(!source||document.querySelector('[data-reading-composition]'))return
 let model
 try{model=JSON.parse(source.textContent)}catch{return}
 const proposed=clean(model?.reading?.rows)
 if(!proposed)return
 // Use a single monetary scale across years and all views, leaving
 // the retained values and column labels intact for source inspection.
 const parsed=parse(model.data)
 let magnitude=0
 for(const m of parsed)if(m.ledger&&m.unit==='元'){
  for(const line of m.series)for(const value of line.values){
   if(Number.isFinite(value))magnitude=Math.max(magnitude,Math.abs(value))
  }
 }
 const divisor=magnitude>=1e8?1e8:magnitude>=1e4?1e4:1
 const full=parsed.map(m=>{
  if(!m.ledger||m.unit!=='元'||divisor===1)return m
  return {...m,rawUnit:m.unit,unit:divisor===1e8?'亿元':'万元',series:m.series.map(s=>({...s,
   values:s.values.map(v=>v===null?null:v/divisor)}))}
 })
 let measures=full
 if(!measures.length)return
 const data=model.data,chart=data.type==='chart'
 const node=document.createElement('section')
 node.setAttribute('data-reading-composition','')
 node.setAttribute('data-workbench-view-key','composition-v1')
 node.setAttribute('aria-label',data.title||'数据对比')
 const root=node.attachShadow({mode:'open'})
 const el=(p,tag,cls,str)=>{
  const a=document.createElement(tag)
  if(cls)a.className=cls
  if(str!==undefined)a.textContent=String(str)
  p.append(a)
  return a
 }
 const btn=(p,cls,label,fn,key)=>{
  const a=el(p,'button',cls,label)
  a.type='button'
  if(key)a.dataset.key=key
  a.addEventListener('click',fn)
  return a
 }
 function named(a,label){
  a.title=label
  a.setAttribute('aria-label',label)
  return a
 }
 const vec=(p,tag,attrs)=>{
  const a=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v))
  p.append(a)
  return a
 }
 const finite=Number.isFinite
 const scale=(v,l,h)=>h===l?.5:Math.max(0,Math.min(1,(v-l)/(h-l)))
 // A verified filing rate is retained to four decimals. Keep both
 // operands and their difference at that precision in comparisons.
 // Dense axes, tick labels and other metrics retain the compact format.
 const fmt=(n,signed=false,rate=false)=>{
  if(!finite(n))return '—'
  const options=rate===true?{minimumFractionDigits:4,maximumFractionDigits:4}:
   Math.abs(n)<.1&&n!==0?{maximumSignificantDigits:3}:{maximumFractionDigits:2}
  return (n>0&&signed?'+':'')+(Object.is(n,-0)?0:n).toLocaleString('zh-CN',options)
 }
 // Keep the decimal point aligned in a pair of monetary columns.
 // Very small amounts retain significant digits instead of showing zero.
 const ledgerNumber=(value,m,signed=false)=>{
  if(m.rawUnit!=='元'||Math.abs(value)<.1&&value!==0)return fmt(value,signed,!!m.rate)
  return (signed&&value>0?'+':'')+(Object.is(value,-0)?0:value).toLocaleString('zh-CN',{
   minimumFractionDigits:2,maximumFractionDigits:2
  })
 }
 const withUnit=(n,unit,signed=false,rate=false)=>finite(n)?fmt(n,signed,rate)+(unit==='%'?unit:unit?' '+unit:''):'缺测'
 // Keep the reported rate available when the compact table aligns
 // percentages to a common precision. Do not apply this to differences.
 const reported=(n,unit)=>unit==='%'&&finite(n)?String(n)+'%':withUnit(n,unit)
 const pigment=i=>'var(--sherlock-chart-'+(i%5+1)+',var(--sherlock-control-primary))'
 // The lighter categorical swatches (notably yellow) disappear on
 // white or tinted rows. Preserve their hues and the dark palette.
 const plotTone=i=>'color-mix(in srgb,'+pigment(i)+' var(--native-mark,'+[78,62,89,52,70][i%5]+'%),var(--sherlock-text))'
 const names={
  pair:'两项差值',lead:'最高值',low:'最低值',gap:'最大差距',shift:'变化最大',slope:'首末对比',heat:'时间色阶',focus:'单项走势',turn:'极值日期',series:'按原序',rank:'按值排名',
  trace:'对齐走势',inspect:'选中记录',offset:'切换参照',bins:'区间分布',scatter:'双指标散点',matrix:'多列对照',where:'条件筛选',map:'震中与时刻',ledger:'同期对照',growth:'营收同比',trends:'双指标走势',
  age:'推送时间',order:'排名对照',share:'累计占比',ratio:'指标比值',threshold:'首次符合',peaks:'各项极值',endpoints:'首末变化',baseline:'基年对照',depth:'分层震级',position:'区间位置',fixings:'逐日明细',outlay:'逐笔折合'
 }

 const firstMetric=Number.isInteger(model.reading.metric)&&measures[model.reading.metric]?model.reading.metric:0
 const initial=measures[firstMetric],temporal=initial.ticks.length>1
 const months=chart&&readMonths?.(data)
 const clock=!!initial.clock,observations=clock||!!initial.record
 // These counts describe one common, verified window. Put that window
 // in the toolbar once. Compare the selection with its neighbour rather
 // than repeating the count and dates from the table underneath it.
 const packageWindow=!temporal&&initial.record&&data.columns?.length===4&&
  data.columns[0]==='包名'&&data.columns[1]==='下载量（次）'&&data.columns[2]==='统计开始'&&data.columns[3]==='统计结束'&&
  data.rows?.length>1&&data.rows.every(r=>Number.isSafeInteger(r[1])&&r[1]>=0&&
   data.asOf===r[2]+' 至 '+r[3]+' · UTC')
 const downloads=initial.downloads&&!!drawDays
 let downloadOrder='total'
 const packageCount=packageWindow?data.rows.reduce((sum,r)=>sum+r[1],0):0
 const packageShare=n=>{
  const rate=100*n/packageCount
  if(!packageCount||!finite(n))return '—'
  return (n>0&&rate<.01?'<0.01':n<packageCount&&rate>99.99?'>99.99':Number(rate.toFixed(2)))+'%'
 }
 const orderEnabled=!!drawOrdering&&!!agreement
 const hasAge=orderEnabled&&!!initial.record?.push
 // The table is a separate perspective. Its requested counts should
 // also stay next to the push times when that tab is not selected.
 const pushTable=hasAge&&proposed.flatMap(line=>line.split(' | ')).find(word=>word.startsWith('matrix:'))
 const pushFields=pushTable?columns(measures,pushTable).map(({m})=>m.column):[]
 const canOrder=orderEnabled&&!temporal&&initial.series.length>=2&&initial.series.length<=10&&measures.length>1
 const countFields=coverage&&drawShare&&!temporal?measures.filter(d=>coverage(d)):[]
 let shareGoal=''
 const basis=proposed.length===1&&/^baseline: ((?:19|20)\d\d)$/u.exec(proposed[0])?.[1]
 const firstRule=proposed.flatMap(r=>r.split(' | ')).find(r=>r.startsWith('threshold: '))
 let threshold=firstRule
 const byDepth=proposed.flatMap(r=>r.split(' | ')).find(t=>t.startsWith('depth: '))
 let depthRecipe=byDepth,depthMap=false
 const fractions=ratios&&ratioView&&!temporal&&!initial.record?.registry?ratios(measures):undefined
 let formula=''
 const fieldForShare=d=>countFields.includes(d)?d:countFields[0]
 const shareOnly=()=>rows.length===1&&rows[0].split(' | ').every(k=>['share','inspect'].includes(kind(k)))&&rows[0].includes('share')
 const paired=!!samePeriod&&temporal&&!clock&&!initial.pairedSource&&!initial.alreadyDifferenced&&initial.series.length>1
 if(paired)names.scatter='同期散点'
 if(initial.record?.quote)names.ratio='相对变动'
 const allColumns=columns(measures,'*')
 let scope=conditionSpace(measures)
 const defaultsFilter=cleanRules(model.reading.rules)
 const filter={rules:defaultsFilter,defaults:defaultsFilter,draft:undefined}
 const joined=chart&&temporal&&levels?levels(data):undefined
 const trends=canPlotFilings&&plotFilings&&ledgerView&&initial.ledger&&canPlotFilings(parsed)
 const growth=makeGrowth&&showGrowth&&ledgerView&&initial.ledger&&makeGrowth(data,parsed)
 const can=(key,d=initial)=>{
  const multi=d.series.length>1
  if(d.alreadyDifferenced&&['lead','low','gap','pair','shift','rank','slope','offset'].includes(key))return false
  if(key==='trends')return !!trends
  if(key==='growth')return !!growth
  if(key==='ledger')return !!d.ledger&&!!ledgerView
  if(key==='outlay')return !!drawOutlay&&can('fixings',d)&&joined.items.length>1&&
   joined.items.some(r=>r.amount>1)&&new Set(joined.items.map(r=>r.currency)).size===joined.items.length
  if(key==='fixings')return !!joined&&!!drawFixings&&!initial.pairedSource&&
   initial.series.length===data.series.length&&initial.series.every((s,i)=>s.name===data.series[i].name)&&
   initial.ticks.length===data.labels.length&&initial.ticks.every((t,j)=>t===data.labels[j])&&can('position',d)
  if(key==='position')return !!joined&&!!pricePosition&&temporal&&d.ticks.every((t,i)=>/^\d{4}-\d{2}-\d{2}$/u.test(t)&&Number.isFinite(Date.parse(t))&&(!i||t>d.ticks[i-1]))
  if(key==='age')return hasAge
  if(key==='order')return canOrder
  if(key==='share')return countFields.length>0
  if(key==='ratio')return !!fractions
  if(key==='threshold')return !!firstRule&&!!drawFirst&&!!firstObservation&&temporal&&!d.alreadyDifferenced&&!d.pairedSource&&d.series.length<=16&&d.ticks.every((t,j)=>/^\d{4}$/u.test(t)&&(!j||Number(t)>Number(d.ticks[j-1])))
  if(key==='baseline')return !!drawBaseline&&!!basis&&chart&&temporal&&initial.ticks.includes(basis)&&
    !d.alreadyDifferenced&&!d.pairedSource&&d.series.length<=12&&['人次','TEU','公里','百万吨公里','万人','亿美元','美元/人'].includes(d.unit)&&
    d.ticks.every((t,j)=>/^\d{4}$/u.test(t)&&(!j||Number(t)===Number(d.ticks[j-1])+1))&&
    d.series.every(r=>r.values.every(v=>v===null||Number.isFinite(v)&&v>=0))
  if(key==='endpoints')return !!drawChange&&multi&&temporal&&!d.alreadyDifferenced&&!d.pairedSource&&d.series.length<=16&&d.ticks.every((t,j)=>/^\d{4}$/u.test(t)&&(!j||Number(t)>Number(d.ticks[j-1])))
  if(key==='peaks')return !!annual&&multi&&temporal&&!d.alreadyDifferenced&&!d.pairedSource&&d.series.length<=16&&d.ticks.every((t,j)=>/^\d{4}$/u.test(t)&&(!j||Number(t)>Number(d.ticks[j-1])))
  if(key==='where')return !!scope
  if(key==='trace')return temporal&&d.series.length<=8
  if(key==='inspect')return !!d.record
  if(key==='map')return model.reading.noMap!==true&&!!d.record?.locations&&!!drawPlaces
  if(key==='depth')return !!byDepth&&!!depthView&&can('map',d)&&measures.some(m=>m.name==='震级')&&
   measures.some(m=>m.name==='深度'&&m.unit==='km')
  if(key==='matrix')return allColumns.length>1
  if(key==='scatter')return multi&&(paired||!temporal&&measures.length>1)
  if(['offset','bins'].includes(key))return multi
  if(key==='rank'&&downloads)return true
  if(['lead','low','gap','rank'].includes(key))return multi
  if(key==='pair')return temporal&&multi
  if(key==='slope')return temporal&&multi&&d.series.length<=10
  if(key==='heat')return temporal&&(!!months||d.series.length>1)&&d.ticks.length<=120
  if(['focus','turn','shift'].includes(key))return temporal
  return key==='series'
 }
 const available=Object.keys(names).filter(key=>can(key))
 const availableFields=temporal?['name','value','change','bar','span','spark']:['name','value','bar']
 if(initial.record?.detail?.length)availableFields.push('context')
 const kind=word=>word.split(':')[0]
 function fit(rows){
  const result=rows.map(line=>line.split(' | ').filter(t=>can(kind(t))&&(kind(t)!=='ratio'||fractions.evaluate(t))).map(block=>{
   // Only rank and series have a selectable list of fields. A mode
   // such as "outlay: total" belongs to its operation, not a column.
   if(!block.includes(':')||!['series','rank'].includes(kind(block)))return block
   const [key,fields]=block.split(': ')
   return key+': '+fields.split(' ').filter(f=>availableFields.includes(f)).join(' ')
  }).join(' | ')).filter(Boolean)
  return result.length?result:temporal?['focus','turn']:['series: name bar value']
 }
 // Adjust the suggested view only. An explicit arrangement saved by the
 // reader remains authoritative. Two objects have just one possible gap;
 // repeating that same number next to their comparison wastes the first row.
 function suggest(){
  if(initial.pairedSource)return ['pair']
  const offered=defaultsFilter?proposed:proposed.map(line=>line.split(' | ').filter(k=>k!=='where').join(' | ')).filter(Boolean)
  const base=fit(offered)
  if(model.reading.together===true)return base
  const all=base.flatMap(line=>line.split(' | ').map(kind))
  const normalized=temporal&&initial.series.every(r=>r.values[0]===0)
  const repeated=initial.series.length===2&&all.includes('pair')
  const result=base.map(line=>line.split(' | ').filter(t=>{
   if(repeated&&['lead','low','gap'].includes(t))return false
   if(all.includes('series')&&all.includes('rank')&&kind(t)==='series')return false
   if(all.includes('matrix')&&['series','rank'].includes(kind(t)))return false
   if(!all.includes('turn')&&all.includes('heat')&&all.includes('focus')&&all.includes('series')&&t==='heat')return false
   return true
  }).map(t=>normalized&&['series','rank'].includes(kind(t))&&t.includes(': ')?t.split(' ').filter(f=>f!=='change').join(' '):t).join(' | ')).filter(Boolean)
  return result.length?result:base
 }

 const rankable=!months&&drawRank&&(joined||proposed.some(row=>row.includes('heat'))&&
  proposed.some(row=>row.includes('rank:'))&&!proposed.some(row=>/rank:.*(?:change|spark|delta|context)/u.test(row)))
 const plan=perspectives(suggest(),available,initial,model.reading.together===true,rankable,{
  monthly:!!months,fixing:!!joined,original:model.reading.first==='original'&&!!nativeChart(),requested:model.reading.together===true,tabs:model.reading.tabs,rules:defaultsFilter
 })
 // An exhaustive pair dataset can also answer the question across
 // all subjects. Preserve the original 'analysis' key for saved pair
 // selections and an explicit request for two comparators.
 const allYears=spans&&initial.pairedSource&&initial.series.length>2&&
  initial.ticks.every(t=>/^\d{4}$/u.test(t))&&!model.reading.tabs&&!model.reading.together
 if(allYears){
  const pairFirst=proposed.some(line=>line.split(' | ').includes('pair'))
  plan[0].label='两两对照'
  plan.splice(pairFirst?1:0,0,{id:'angle-spread',rows:['pair'],label:'全体差距'})
 }
 // Two requested reference prices share every quote and the selection.
 // Keep ordinary switches and saved user layouts independent of this view.
 const pricePair=initial.record?.quote&&readPairs&&drawPairs&&!model.reading.tabs&&!model.reading.together&&
   ['alternate','parallel'].includes(model.reading.priceRanks)&&proposed.length===1&&plan[0].id==='analysis'
   ?readPairs(fractions,data,proposed[0]):undefined
 let basisFirst=pricePair?.first
 if(pricePair)plan.splice(model.reading.priceRanks==='parallel'?0:1,0,
   {id:'angle-bases',rows:plan[0].rows,label:'双基准排名'})
 // A multi-quote turnover request compares three different units at
 // once. Only use this layout with a complete, validated quote series.
 const tapeField=initial.record?.quote&&tapeView&&!model.reading.tabs&&!model.reading.together&&
  initial.name==='行情涨跌幅'&&proposed.join('|')==='lead|rank: name bar value'&&
  data.columns.indexOf('成交额（元）')
 const tape=tapeField>8&&data.columns[2]==='最新价（元）'&&data.columns[8]==='行情涨跌幅（%）'&&
  data.rows.every(r=>finite(r[2])&&finite(r[8])&&finite(r[tapeField])&&r[tapeField]>=0)
 let tapeOrder=0
 if(tape){
  plan[0].label='排行'
  plan.unshift({id:'angle-tape',rows:plan[0].rows,label:'行情'})
 }
 const defaults=plan[0].rows
 const namedViews=Number.isInteger(plan[0].place)?model.reading.tabs:undefined
 let layout=defaults,angle=plan[0].id,grid=!!(chart&&namedViews?.[0]==='raw')
 // An alternate view is a temporary way to inspect the same reading;
 // switching to it does not overwrite a custom arrangement.
 let restoredView
 const choices=()=>layout===defaults?plan:perspectives(layout,available,initial,true)
 let rows=defaults,active=firstMetric,current=clock?0:initial.ticks.length-1,person=0,peer=1,axis=active?0:1
 const annualRanking=lines=>temporal&&model.reading.together!==true&&lines.length===3&&
  lines[0]==='lead | low'&&lines[1]==='gap'&&lines[2]==='rank: name spark value'
 // The latest requested year can be entirely unreported. Only move
 // the initial ranking. An explicit year or restored date always wins.
 if(annualRanking(defaults)&&model.reading.first!=='original')
  current=annualRankSpan(initial)?.nearest??current
 if(angle==='angle-spread'&&model.reading.first!=='original'){
  const aim=/差(?:值|距|异).{0,4}最[小窄]|最[小窄].{0,3}差(?:值|距|异)/u.test(data.title)?'low':
    /差(?:值|距|异).{0,4}最[大宽]|最[大宽].{0,3}差(?:值|距|异)/u.test(data.title)||proposed[0]==='gap'?'high':null
  if(aim)current=spans(initial)[aim][0]?.j??current
 }
 let ascending=false,expanded=false,compareFilings=false
 const tableView=()=>rows.flatMap(line=>line.split(' | ')).find(word=>kind(word)==='matrix')
 const visibleColumns=()=>{
  const view=tableView()
  return view?columns(measures,view):[]
 }
 // A removed column cannot secretly continue to determine row order.
 const sortBy=(m,up=false)=>{
  const i=measures.indexOf(m)
  if(i===axis)axis=active
  active=i
  ascending=up
 }
 const adjustSort=()=>{
  const list=visibleColumns()
  if(list.length&&!list.some(c=>c.m===measures[active]))sortBy(list[0].m)
  if(!list.length&&!available.includes('matrix'))ascending=false
 }
 adjustSort()
 // A one-series trace and a two-series difference are independent tasks.
 // Let the reader switch between them while keeping the date and subjects.
 // A custom layout (including explicitly side-by-side charts) stays intact.
 const alternate=model.reading.together!==true&&defaults.includes('pair')&&defaults.some(line=>line.split(' | ').includes('focus'))
 const defaultPair=defaults[0]==='pair'
 let pairFirst=defaultPair
 const byTask=()=>alternate&&layout===defaults&&rows.join(';')===defaults.join(';')
 const primary=kind(rows[0].split(' | ')[0])
 const stream=initial.record?.eventTime!==undefined
 const mapped=available.includes('map')
 // Center the Pacific by default to keep nearby events on opposite
 // sides of the date line together. Only the projection changes.
 let pacific=true
 // Depth is a property of a published event. Keep the original row
 // index across the map, selector, timeline and the link to USGS.
 const depths=model.reading.depthFilter===true&&mapped&&stream&&
  measures.find(m=>m.name==='深度'&&m.unit==='km')
 // An explicit inclusive cut is a viewing preference, independent
 // of the USGS depth classes. Keep missing or negative values separate.
 const ceiling=model.reading.depthCeiling
 const bounded=depths&&Number.isFinite(ceiling)&&ceiling>0&&ceiling<1000
 const strict=bounded&&model.reading.depthExclusive===true
 const custom=bounded?[
  {id:'within',label:(strict?'< ':'≤ ')+ceiling+' km',hint:strict?'不含上限':'含上限',color:'color-mix(in srgb,#009893 78%,var(--sherlock-text))'},
  {id:'beyond',label:(strict?'≥ ':'> ')+ceiling+' km',hint:strict?'达到或超过上限':'高于上限',color:'color-mix(in srgb,#9262df 82%,var(--sherlock-text))'}
 ]:null
 const layers=depths&&[
  {id:'all',label:'全部',hint:'全部震源深度'},
  ...(custom??[
   {id:'shallow',label:'浅源',hint:'0 至不足 70 km',color:'color-mix(in srgb,#009893 78%,var(--sherlock-text))'},
   {id:'middle',label:'中源',hint:'70 至不足 300 km',color:'color-mix(in srgb,#d77c16 82%,var(--sherlock-text))'},
   {id:'deep',label:'深源',hint:'300 km 及以上',color:'color-mix(in srgb,#9262df 82%,var(--sherlock-text))'},
  ]),
  {id:'other',label:'其他',hint:'缺测或报告深度小于 0 km',color:'var(--muted)'}
 ].map(band=>({...band,indices:[]}))
 const groupAt=layers&&depths.series.map((row,i)=>{
  const z=row.values[0]
  const part=!finite(z)||z<0?layers.at(-1):
   bounded?((strict?z<ceiling:z<=ceiling)?layers[1]:layers[2]):layers[z<70?1:z<300?2:3]
  part.indices.push(i)
  layers[0].indices.push(i)
  return part
 })
 let depthBand=layers&&layers[0]
 const magnitudeGrid=model.reading.eventGrid===true&&layers&&!bounded&&measures.find(m=>m.name==='震级')
 const catalogue=(()=>{
  if(!magnitudeGrid)return
  const magnitude=magnitudeGrid.series.map(s=>s.values[0])
  if(!magnitude.every(finite)||magnitude.length!==groupAt.length)return
  const bins=[{label:'< 5',hint:'震级小于 5'},{label:'5–<6',hint:'震级 5 至不足 6'},{label:'≥ 6',hint:'震级不小于 6'}]
  const groups=layers.slice(1).filter(g=>g.id!=='other'||g.indices.length).map(g=>({
   depth:g, cells:bins.map((b,j)=>{
    const indices=g.indices.filter(i=>(magnitude[i]<5?0:magnitude[i]<6?1:2)===j)
    return {id:g.id+'-m'+j,indices,label:g.label+' · M '+b.label,hint:g.hint+' · '+b.hint,
     color:g.color,strong:g.id==='shallow'&&j===2}
   })
  }))
  const cells=groups.flatMap(g=>g.cells)
  return {groups,bins,cells,all:layers[0],magnitude,depth:depths.series.map(s=>s.values[0]),
   focus:cells.find(c=>c.strong),select:g=>{
    if(!g.indices.length)return
    depthBand=depthBand===g?layers[0]:g
    choose(depthBand.indices.includes(person)?person:depthBand.indices[0])
   }}
 })()
 const hours=model.reading.eventHours===true&&mapped&&stream&&!layers&&makeHours?.(data)
 const timeMap=()=>hours&&rows.length===1&&rows[0]==='map'&&!filter.rules
 const depthMapAlone=()=>!!layers&&rows.length===1&&rows[0]==='map'&&!filter.rules
 function mapControls(){
  if(catalogue){
   const stamp=el(controls,'span','source-period')
   const value=data.asOf??''
   const utc=value.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/u)
   if(!utc)stamp.textContent=value
   else{
    stamp.textContent=value.slice(0,utc.index)
    el(stamp,'time','',utc[0]).style.whiteSpace='nowrap'
   }
   return
  }
  const strip=el(controls,'div','earth-filters')
  strip.setAttribute('role','group')
  strip.setAttribute('aria-label','按震源深度筛选地图和事件')
  for(const band of layers){
   const n=band.indices.length
   if(!n&&band.id==='other')continue
   const b=btn(strip,'','',()=>{
    if(depthBand===band)return
    depthBand=band
    choose(band.indices.includes(person)?person:band.indices[0])
   },'earth-'+band.id)
   named(b,band.label+'，'+band.hint+'，'+n+' 起')
   b.setAttribute('aria-pressed',String(depthBand===band))
   b.disabled=!n
   if(band.color)el(b,'i','earth-key').style.setProperty('--pin',band.color)
   el(b,'span','',band.label)
   el(b,'b','',n)
  }
 }
 let follow=stream&&['lead','rank','inspect','bins','scatter','matrix','map'].includes(primary)
 // The detail cursor never determines either ranked year. Follow
 // the first reported row until the reader explicitly pins a series.
 let followEndpoint=primary==='endpoints'
 const absoluteOrder=defaults[0]==='endpoints: magnitude'
 const defaultEnd=absoluteOrder?'magnitude':defaults[0]==='endpoints: last'?'level':'change'
 const defaultAsc=defaults[0]==='endpoints: down'
 let endField=defaultEnd,endAsc=defaultAsc
 function orderedEnds(d){
  const people=stats(d,d.ticks.length-1).people
  if(absoluteOrder)for(const r of people)r.magnitude=finite(r.change)?Math.abs(r.change):null
  return people.sort((a,b)=>{
   const x=a[endField],y=b[endField]
   if(!finite(x)||!finite(y))return Number(finite(y))-Number(finite(x))
   return (endAsc?1:-1)*(x-y)
  })
 }
 function focusEndpoint(d){
  const lead=orderedEnds(d)[0]
  if(lead&&finite(lead[endField])){person=lead.i;peer=person?0:1}
 }
 function orderEnds(field){
  endAsc=field===endField&&!endAsc
  endField=field
  if(followEndpoint)focusEndpoint(selected())
  paint()
  record()
 }
 let moved=''
 const defaultRecent=defaults.some(r=>r.split(' | ').includes('age: recent'))
 const pushClocks=['elapsed','utc','beijing']
 const defaultPush=pushClocks.includes(model.reading?.pushClock)?model.reading.pushClock:'elapsed'
 let recent=defaultRecent,pushClock=defaultPush,other=-1
 // Lead with the first repository only until the reader picks a row.
 // Selecting even the current first row pins its stable source identity.
 let followPush=primary==='age'
 const defaultLow=defaults.some(r=>r.split(' | ').includes('peaks: low'))
 let useLow=defaultLow
 const firstPush=()=>{
  const times=initial.record.push.times
  const list=times.flatMap((t,i)=>finite(t)?[i]:[])
  return list.sort((a,b)=>recent?times[b]-times[a]:times[a]-times[b])[0]
 }
 if(downloads){
  const sums=initial.series.map(r=>r.values.reduce((a,b)=>a+b,0))
  person=sums.indexOf(Math.max(...sums))
  peer=person?0:1
 }
 else if(primary==='age')person=firstPush()
 else if(primary==='order'&&initial.record?.registry){
  const values=i=>measures[i].series.map(s=>s.values[0])
  const {a,opposite}=agreement(values(active),values(axis))
  person=opposite[0]?.[0]??a[0]?.i??0
  other=opposite[0]?.[1]??-1
  peer=person?0:1
 }
 else if(primary==='growth'){
  const maximum=growth.slice(1).reduce((best,p)=>p.spread>best.spread?p:best)
  current=growth.indexOf(maximum)
  person=maximum.ranked[0].i
  peer=maximum.ranked.at(-1).i
 }
 else if(primary==='threshold'){
  const j=firstObservation(initial.series[person].values,threshold)
  if(j>=0)current=j
 }
 else if(followEndpoint)focusEndpoint(initial)
 else if(primary==='peaks'){
  const point=stats(initial,current).people.find(r=>finite(r.high))
  if(point){person=point.i;current=useLow?point.lowIndex:point.highIndex;peer=person?0:1}
 }
 else if(primary==='ratio')person=angle==='angle-bases'?pricePair.pair[basisFirst].ranked[0].i:
   fractions.evaluate(rows[0].split(' | ')[0]).ranked[0].i
 else if(primary==='scatter'&&paired){
  const {extrema}=samePeriod(initial.series[person].values,initial.series[peer].values)
  if(extrema.length)current=extrema[0].i
 }else if(['lead','rank','low','shift','inspect','offset','bins','scatter','matrix','map','depth'].includes(primary)){
  const values=stats(measures[active],current)
  const chosen=primary==='shift'?values.changes[0]:primary==='low'?values.ranked.at(-1):values.ranked[0]
  if(chosen&&!tape){person=chosen.i;peer=person?0:1}
 }
 // The selected hour, interval controls and chart must agree on
 // elapsed hours. A missing forecast breaks a stretch even when the
 // two records are neighbours in the table.
 function hourlyGroups(labels,{hits,rows}){
  const stamp=t=>Date.parse(t.replace(' ','T')+'Z')
  const adjacent=(i,j)=>j<labels.length&&j===i+1&&stamp(labels[j])-stamp(labels[i])===3600000
  const runs=[]
  for(const i of hits){
   if(!runs.length||!adjacent(runs.at(-1).at(-1),i))runs.push([])
   runs.at(-1).push(i)
  }
  const [first,second]=rows
  const ceiling=rows.length===2&&first.a.key[2]!==second.a.key[2]&&
   ['lt','lte'].includes(first.op)&&finite(first.b[0])&&first.b[0]>=0&&rows.every(r=>
    r.a.key[0]==='下一小时降水量'&&r.a.unit==='mm'&&!r.other&&r.op===first.op&&r.b.every(v=>v===first.b[0]))
  return {runs,adjacent,stamp,ceiling,best:runs.reduce((a,b)=>a.length>=b.length?a:b,[])}
 }
 function initialHit(result){
  if(!result?.hits.length)return
  if(!clock)return stream?result.hits[0]:result.hits.at(-1)
  const {ceiling,best}=hourlyGroups(scope.labels,result)
  return ceiling&&filter.rules.join==='all'?best[0]:result.hits[0]
 }
 if(primary==='where'&&scope){
  const result=scope.score(filter.rules)
  const j=initialHit(result)
  if(j!==undefined){
   if(temporal){current=j;person=result.rows[0].a.s}
   else person=j
   peer=person?0:1
  }
 }
 let original=model.reading.first==='original',editing=false
 el(root,'style','',css.split('/* document */')[0])
 if(months)el(root,'style','',monthCss)
 if(mapped)el(root,'style','',placeCss)
 if(hours)el(root,'style','',occurrenceCss)
 if(available.includes('depth'))el(root,'style','',depthCss)
 if(trends&&trendCss)el(root,'style','',trendCss)
 if(growth&&growthCss)el(root,'style','',growthCss)
 if(initial.ledger&&ledgerCss)el(root,'style','',ledgerCss)
 const amountSheet=initial.ledger&&amountLayout&&[2,3].includes(full.length)&&initial.series.length<=4&&initial.ticks.length<=10&&
  initial.ticks.every(t=>/^\d{4}$/u.test(t))&&JSON.stringify(data.columns)===JSON.stringify(full.length===3?amountLayout.shares:amountLayout.columns)
 if(amountSheet)el(root,'style','',amountLayout.style)
 else if(initial.ledger&&filingCss&&initial.series.length>2)el(root,'style','',filingCss)
 if((hasAge||canOrder)&&orderingCss)el(root,'style','',orderingCss)
 if(downloads)el(root,'style','',dayCss)
 if(countFields.length)el(root,'style','',shareCss)
 if(fractions)el(root,'style','',ratioCss)
 if(initial.record?.quote&&moveCss)el(root,'style','',moveCss)
 if(pricePair&&pairCss)el(root,'style','',pairCss)
 if(tape)el(root,'style','',tapeCss)
 const showTape=()=>tape&&!editing&&layout===defaults&&angle==='angle-tape'
 if(available.includes('endpoints'))el(root,'style','',changeCss)
 if(available.includes('baseline'))el(root,'style','',baselineCss)
 if(available.includes('peaks'))el(root,'style','',annualCss)
 if(available.includes('threshold'))el(root,'style','',thresholdCss)
 if(available.includes('outlay'))el(root,'style','',outlayCss)
 if(available.includes('position'))el(root,'style','',positionCss)
 if(clock&&hourCss)el(root,'style','',hourCss)
 if(clock&&rainCss)el(root,'style','',rainCss)
 if(clock&&temperatureCss)el(root,'style','',temperatureCss)
 if(paired)el(root,'style','',samePeriodStyle)
 if(allYears)el(root,'style','',spanCss)
 if(joined||plan.some(p=>p.rankedDates))el(root,'style','',rankCss)
 if(joined&&fixingCss)el(root,'style','',fixingCss)
 // Reading order follows the visual order at every card width.
 const top=el(root,'header'),toggles=el(top,'div','switches')
 const controls=el(top,'div','controls')
 // Direction keys stay inside the current group. Enter or Space
 // activates a choice, so browsing alternatives preserves the reading.
 root.addEventListener('keydown',e=>{
  if(!e.target.matches?.('.switches>.mode,.price-bases>.price-base,.push-sort>.mode')||
    e.altKey||e.metaKey||e.ctrlKey||e.shiftKey)return
  const modes=[...e.target.parentElement.querySelectorAll(':scope > button[aria-pressed]:enabled')]
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||!modes.length)return
  e.preventDefault()
  const next=e.key==='Home'?0:e.key==='End'?modes.length-1:
   (modes.indexOf(e.target)+(e.key==='ArrowRight'?1:-1)+modes.length)%modes.length
  modes[next].focus()
 })
 const settings=el(root,'div','settings')
 const timeRange=el(root,'div','time-range')
 const repositoryCoverage=data.exploration?.coverage
 if(data.columns?.[0]==='仓库'&&typeof repositoryCoverage?.summary==='string'&&repositoryCoverage.summary.length<=36&&
    typeof repositoryCoverage.detail==='string'&&repositoryCoverage.detail.length<=160){
  const status=el(root,'div','scope-note')
  el(status,'b','',repositoryCoverage.summary)
  el(status,'span','',repositoryCoverage.detail)
 }
 const body=el(root,'div','analysis')
 const live=el(root,'p','sr')
 live.setAttribute('role','status')
 live.setAttribute('aria-live','polite')
 const selected=()=>measures[active]
 const identity=r=>r?.key??r?.name
 const tickDefault=d=>clock?0:d.ticks.length-1
 // Use immutable observations for the overview, and a single date
 // window for every calculation and interaction below it. Keep the
 // original table and chart (including their full source links) intact.
 const stamps=initial.ticks,last=stamps.length-1
 const adjustable=last>=2&&!!sliceWindow(full,0,last)
 const preset=adjustable&&model.reading.brush===true
 const anchored=chart&&initial.series.every(r=>r.values[0]===0)&&
  (/相对首个|相对期初|共同基期/u.test(data.note||'')||
   (Array.isArray(data.detailColumns)&&data.detailColumns.some(c=>typeof c==='string'&&c.includes('较期初'))))
 let rangeOpen=preset,from=0,to=last
 // A display preference only. The underlying dates, computations and
 // selected point are unchanged when an empty leading margin is folded.
 let fullTrace=false
 // A point clipped by a temporary window remains the preferred date
 // until the reader explicitly picks another one. Never serialize an
 // array offset that could refer to another date after a refresh.
 let clipped
 const sliced=()=>from!==0||to!==last
 function setWindow(a,b){
  const next=adjustable&&sliceWindow(full,a,b)
  if(!next)return false
  from=a;to=b
  measures=next
  scope=conditionSpace(next)
  return true
 }
 function focusWindow(a,b){
  const at=clipped??from+current
  const pinned=clipped===undefined&&current===tickDefault(selected())
  if(!setWindow(a,b))return
  current=pinned?tickDefault(selected()):Math.max(0,Math.min(to-from,at-from))
  clipped=!pinned&&sliced()&&(at<from||at>to||current===tickDefault(selected()))?at:undefined
  moved=''
  return true
 }
 function changeWindow(a,b){
  if(!focusWindow(a,b))return
  if(followEndpoint&&endpointMode())focusEndpoint(selected())
  paint()
  live.textContent='研读区间 '+stamps[from]+' 至 '+stamps[to]+'，共 '+(to-from+1)+' 期'
  record()
 }
 function restoreWindow(state){
  clipped=undefined
  fullTrace=false
  rangeOpen=adjustable&&(typeof state.zoom==='boolean'?state.zoom:preset)
  if(!adjustable)return
  setWindow(0,last)
  if(!Array.isArray(state.span)||state.span.length!==2||!state.span.every(t=>typeof t==='string'))return
  const [start,end]=state.span.map(t=>stamps.indexOf(t))
  if(!setWindow(start,end))moved='所选区间已不在当前数据中，现显示全部时段。'
  const i=stamps.indexOf(state.anchor)
  if(sliced()&&i>=0&&(i<from||i>to||i===(clock?from:to)))clipped=i
 }
 const setAxis=i=>{axis=i;other=-1;paint();record()}
 let markSource
 const save=()=>{
  const d=selected()
  const state={v:1,m:d.name,t:current===tickDefault(d)?'':d.ticks[current],s:identity(d.series[person]),o:original}
  if(adjustable&&rangeOpen!==preset)state.zoom=rangeOpen
  if(sliced())state.span=[stamps[from],stamps[to]]
  if(clipped!==undefined)state.anchor=stamps[clipped]
  if(d.column&&measures.some(m=>m!==d&&m.name===d.name))state.col=d.column
  if(angle!=='analysis')state.angle=angle
  if(tape&&tapeOrder)state.tapeOrder=tapeOrder
  if(pricePair&&basisFirst!==pricePair.first)state.priceFirst=basisFirst
  if(nativeChart())state.grid=grid
  // Preserve the peer and comparison axis while inspecting the same
  // object in a different view. Never convert an absent item into a key.
  if(available.includes('scatter'))state.x=measures[axis]?.name
  if((available.includes('pair')||d.ledger)&&d.series[peer])state.p=identity(d.series[peer])
  if(compareFilings&&d.ledger&&d.series.length>2)state.compareFilings=true
  if(follow||followEndpoint||followPush)state.follow=true
  if(available.includes('endpoints')&&(endField!==defaultEnd||endAsc!==defaultAsc))state.endSort=[endField,endAsc]
  if(mapped&&!pacific)state.pacific=false
  if(layers&&depthBand!==layers[0])state.depthBand=depthBand.id
  if(timeMap()&&hours.range)state.occurrence=hours.range
  if(downloads&&downloadOrder==='level')state.dailyOrder=true
  if(ascending&&available.includes('matrix'))state.asc=true
  if(hasAge&&recent!==defaultRecent)state.recent=recent
  if(hasAge&&pushClock!==defaultPush)state.pushClock=pushClock
  if(available.includes('peaks')&&useLow!==defaultLow)state.valley=useLow
  if(firstRule&&threshold!==firstRule)state.threshold=threshold
  if(byDepth&&depthRecipe!==byDepth)state.depth=depthRecipe
  if(byDepth&&depthMap)state.depthMap=true
  if(shareGoal&&countFields.length)state.cover=shareGoal
  if(formula&&fractions)state.ratio=formula
  if(canOrder&&other!==person&&d.series[other])state.against=identity(d.series[other])
  if(expanded&&tableView())state.open=true
  if(alternate&&pairFirst!==defaultPair)state.pair=pairFirst
  if(layout!==defaults)state.r=layout
  if(filter.rules&&(defaultsFilter||[...layout,...rows].some(line=>line.split(' | ').includes('where'))))state.q=filter.rules
  node.setAttribute('data-workbench-chart-view',JSON.stringify(state))
  markSource?.(from+current,person)
 }
 function record(){
  save()
  node.dispatchEvent(new Event('input',{bubbles:true}))
 }
 function choose(i,j,against=-1){
  other=against
  follow=false
  moved=''
  const d=selected()
  // A year-only inspection must not pin the default row when a
  // comparable interval becomes available. An explicit row pick does.
  if(i>=0&&i<d.series.length){
   followEndpoint=false
   followPush=false
   if(i===peer)peer=person
   person=i
  }
  if(j>=0&&j<d.ticks.length){
   current=j
   clipped=sliced()&&j===tickDefault(d)?from+j:undefined
  }
  if(original)sendDate()
  paint()
  const row=d.series[person]
  live.textContent=d.ticks[current]+' '+row.name+' '+withUnit(row.values[current],d.unit)
  record()
 }
 function navigate(e,row=person){
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
  const moves={ArrowLeft:-1,ArrowRight:1,Home:-current,End:selected().ticks.length-1-current}
  if(Object.hasOwn(moves,e.key)&&temporal){
   e.preventDefault()
   choose(endpointMode()?undefined:row,Math.min(selected().ticks.length-1,Math.max(0,current+moves[e.key])))
  }
 }
 function pick(p,items,index,label,fn,key){
  const select=named(el(p,'select'),label)
  select.dataset.key=key
  items.forEach((text,i)=>{const o=el(select,'option',null,text);o.value=String(i)})
  select.selectedIndex=index
  select.addEventListener('change',()=>{if(select.selectedIndex>=0)fn(select.selectedIndex)})
  return select
 }
 function mini(parent,r,d,large=false,comparison,span){
  const {start=0,end=r.values.length-1}=span??{}
  const domain=comparison??r
  const n=r.values.length,w=large?500:118,h=large?118:31,pad=large?7:3
  const x=j=>pad+(w-2*pad)*(j-start)/Math.max(end-start,1)
  const y=v=>h-pad-(h-2*pad)*scale(v,domain.low,domain.high)
  const graph=vec(parent,'svg',{viewBox:'0 0 '+w+' '+h,preserveAspectRatio:'none','aria-hidden':'true',class:large?'trace':'mini'})
  const ink='var(--line,var(--ink))'
  const stroke=(attrs)=>({'vector-effect':'non-scaling-stroke','stroke-width':1.5,fill:'none',stroke:ink,...attrs})
  if(!finite(r.low))return
  if(domain.low<0&&domain.high>0)vec(graph,'line',stroke({x1:0,x2:w,y1:y(0),y2:y(0),stroke:'var(--rule)','stroke-width':1}))
  const line=[],singles=[]
  let continuous=false
  r.values.forEach((v,j)=>{
   if(finite(v)){
    line.push((continuous?'L':'M')+x(j).toFixed(2)+' '+y(v).toFixed(2))
    if(!continuous&&!finite(r.values[j+1]))singles.push(j)
   }
   continuous=finite(v)
  })
  vec(graph,'path',stroke({d:line.join(' '),'stroke-linejoin':'round'}))
  // Non-scaling round caps keep the markers circular when the available
  // width changes independently of the sparkline's height.
  const dot=(j,value,size,color)=>vec(graph,'path',stroke({
   d:'M'+x(j)+' '+y(value)+'h0','stroke-linecap':'round','stroke-width':size,stroke:color
  }))
  // Mark sparse annual observations, keeping the active date distinct
  // and leaving gaps where a source has no reading.
  if((large&&n<=18||comparison&&end-start<12)&&d.ticks.every(t=>/^\d{4}$/u.test(t))){
   r.values.forEach((v,j)=>{
    if(j!==current&&finite(v)&&!singles.includes(j))
     dot(j,v,3.5,ink).classList.add('mini-point')
   })
  }
  for(const j of singles)dot(j,r.values[j],4,ink)
  if(current>=start&&current<=end)vec(graph,'line',stroke({x1:x(current),x2:x(current),y1:0,y2:h,'stroke-width':1,stroke:'var(--muted)','stroke-dasharray':'3 3'}))
  if(finite(r.level)){
   dot(current,r.level,large?10:7,'var(--paper)')
   dot(current,r.level,large?7:5,ink)
  }
  const locate=e=>{
   const box=graph.getBoundingClientRect()
   if(box.width<=0)return
   return start+Math.round(scale((e.clientX-box.left)*w/box.width,pad,w-pad)*(end-start))
  }
  if(comparison&&n>1){
   const guide=vec(graph,'line',stroke({y1:0,y2:h,'stroke-width':1,class:'mini-guide'}))
   let last=-1
   graph.addEventListener('pointermove',e=>{
    const j=locate(e)
    if(j===undefined||last===j)return
    last=j
    guide.setAttribute('x1',x(j))
    guide.setAttribute('x2',x(j))
    parent.title=d.ticks[j]+' · '+r.name+' '+(span?reported(r.values[j],d.unit):withUnit(r.values[j],d.unit))
   })
   graph.addEventListener('click',e=>{
    const j=locate(e)
    if(j===undefined)return
    e.stopPropagation()
    choose(r.i,j)
   })
  }
  if(large){
   graph.addEventListener('click',e=>{
    const j=locate(e)
    if(j!==undefined&&j!==current)choose(person,j)
   })
   return {graph,locate,at:j=>x(j)/w*100,ordinate:v=>y(v)/h*100,mark:dot}
  }
 }
 // Daily NAVs and prices often differ beyond cents. Preserve the
 // source scale across the headline, rows and selected comparison;
 // a basis such as "收盘价" belongs in the field name, not each unit.
 function quoteActivity(d){
  return d.record?.quote&&(tape||data.columns.includes('成交量（手）'))
 }
 function quoteTone(v){
  return v>0?'var(--sherlock-price-up,var(--sherlock-market-positive,#d14343))':
    'var(--sherlock-price-down,var(--sherlock-market-negative,#198364))'
 }
 function quoteNumber(value){
  if(!finite(value))return '—'
  const fixed=value.toFixed(2)
  // Subtraction of two published quotes can leave a binary rounding tail.
  return Math.abs(Number(fixed)-value)<=4*Number.EPSILON*Math.max(1,Math.abs(value))?fixed:fmt(value)
 }
 function rankScale(d,s){
  if(quoteActivity(d)&&['元','%'].includes(s.unit))s.formatValue=quoteNumber
  if(temporal&&s.unit==='%'&&s.people.every(p=>p.values.every(v=>!finite(v)||Number(v.toFixed(4))===v)))
   s.formatValue=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:4}).format
  if(temporal&&s.unit==='美元/人'){
   const currency=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
   s.formatValue=n=>n&&Math.abs(n)<.01?fmt(n):currency.format(n)
  }
  if(temporal||!/(?:价|净值|开盘|收盘|现值|\b(?:price|close|nav)\b)/iu.test(d.name))return
  const currency=/^(元|人民币|港元|美元|港币|CNY|USD|HKD)(?:[，,、] *(?:收盘价?|昨收价?|最新价|开盘价?|现价|盘后))?$/u.exec(s.unit)
  if(!currency)return
  s.differenceUnit=s.unit=currency[1]
  const levels=s.ranked.map(r=>r.level)
  if(!levels.length||levels.some(v=>Number(v.toFixed(6))!==v))return
  const digits=Math.max(2,...levels.map(v=>String(v).split('.')[1]?.length||0))
  s.formatValue=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits}).format
 }
 const valueText=(s,n)=>s.formatValue&&finite(n)?s.formatValue(Object.is(n,-0)?0:n):fmt(n)
 const valueLabel=(s,n,unit=s.unit)=>s.formatValue&&finite(n)?valueText(s,n)+(unit==='%'?'':' ')+unit:withUnit(n,unit)
 function summary(p,key,s,compact,extremes){
  const d=selected()
  const variable=key==='shift',interval=key==='gap'
  const row=variable?s.changes[0]:key==='low'?s.ranked.at(-1):s.ranked[0]
  let val=variable?row?.change:interval?s.gap:row?.level
  const unit=interval||variable?s.differenceUnit:s.unit
  const tied=variable?s.changes.filter(a=>Math.abs(a.change)===Math.abs(val)):s.ranked.filter(a=>a.level===val)
  const mixed=variable&&tied.some(a=>a.change!==val)
  if(mixed)val=Math.abs(val)
  const missing=variable?s.changes.length!==s.people.length:s.ranked.length!==s.people.length
  const group=el(p,'div','summary')
  if(!finite(val)){el(group,'span','hint',interval?'可比数据不足':'该期缺测');return}
  const title=variable?(s.people.length===1?'较期初':mixed?'较期初变动幅度最大':'较期初变化最大'):interval?'最高与最低之差':key==='low'?'最低':'最高'
  const label=interval?(val===0?'各项相同':s.ranked[0].name+' − '+s.ranked.at(-1).name):tied.length>1?tied.length+' 项并列':row.name
  const button=btn(group,'answer','',()=>choose(row.i,current),'answer-'+key)
  el(button,'span','hint',(extremes&&interval?'高低差':title)+(missing?' · 有缺测':''))
  const number=el(button,'span','big',variable?fmt(val,!mixed):valueText(s,val))
  if(unit)el(extremes?button:number,'small','unit',unit)
  if(compact&&!temporal&&interval&&val!==0){
   button.title=label
   el(button,'span','owner',valueText(s,s.ranked.at(-1).level)+' 至 '+valueText(s,s.ranked[0].level))
  }else el(button,'span','owner',label)
  const near=interval?null:s.ranked[key==='low'?s.ranked.length-2:1]
  let note=''
  if(variable)note=d.ticks[0]+' 至 '+d.ticks[current]
  else if(near&&tied.length===1)note=(key==='low'?'低于':'高于')+near.name+' '+withUnit(Math.abs(near.level-val),s.differenceUnit)
  if(note&&!compact)el(group,'span','hint',note)
  named(button,[title,label,variable?withUnit(val,unit,!mixed):valueLabel(s,val,unit),'查看'+row.name].join('，'))
 }
 // Split only verified owner/repository names. Keep both parts in
 // source order for copying and navigation, including the slash.
 const repoRank=initial.record?.push||initial.record?.registry?'rank: name bar value context':null
 const repositoryName=(parent,text)=>{
  const label=el(parent,'span','')
  const slash=text.indexOf('/')
  if(slash<1){label.textContent=text;return label}
  el(label,'span','repo-namespace',text.slice(0,slash+1))
  el(label,'span','repo-title',text.slice(slash+1))
  return label
 }
 const rankedRows=s=>[...s.ranked,...s.people.filter(r=>!finite(r.level))]
 // Narrow the shared time axis only where every annual series is
 // missing. Keep the original indices for year controls and hit tests.
 function annualRankSpan(d){
  if(!d.ticks.every((t,i)=>/^\d{4}$/u.test(t)&&(!i||+t===+d.ticks[i-1]+1)))return
  const counts=d.ticks.map((_,j)=>d.series.reduce((n,r)=>n+Number(finite(r.values[j])),0))
  const start=counts.findIndex(n=>n>0),end=counts.findLastIndex(n=>n>0)
  const gaps=[]
  if(start>=0){
   const span=(a,b)=>a===b?d.ticks[a]:d.ticks[a]+'–'+d.ticks[b]
   if(start>0)gaps.push(span(0,start-1))
   if(end+1<counts.length)gaps.push(span(end+1,counts.length-1))
  }
  const insufficient=counts[current]<2
  const message=counts[current]===1?d.ticks[current]+' 年仅 1 项有值':
    !counts[current]&&current>=start&&current<=end?d.ticks[current]+' 年全部缺测':
    start<0?'所选区间全部缺测':gaps.length?gaps.join('、')+' 年无数据':''
  let nearest
  if(insufficient)counts.forEach((n,j)=>{
   if(n>=2&&(nearest===undefined||Math.abs(j-current)<Math.abs(nearest-current)))nearest=j
  })
  return {start:end>start?start:0,end:end>start?end:counts.length-1,insufficient,nearest,message}
 }
 function rowList(p,recipe,s,span){
  const d=selected()
  const [key,content]=recipe.split(': ')
  const requested=content.split(' '),showContext=requested.includes('context')&&d.record
  const fields=requested.filter(x=>x!=='context')
  if(span?.message){
   const note=el(p,'div','rank-coverage')
   el(note,'span','',span.message)
   if(span.nearest!==undefined){
    btn(note,'link','查看 '+d.ticks[span.nearest]+' 年',()=>choose(person,span.nearest),'rank-nearest')
   }
  }
  const group=el(p,'div','record-list')
  if(!showContext&&fields.length===3&&['name','bar','value'].every(f=>fields.includes(f)))group.classList.add('row-list-bars')
  const projects=recipe===repoRank
  const activity=quoteActivity(d)&&group.classList.contains('row-list-bars')
  const signed=activity&&['行情涨跌幅','涨跌额'].includes(d.name)
  const order=key==='rank'?rankedRows(s):s.people
  const cols={name:'minmax(60px,1.35fr)',value:'minmax(54px,auto)',change:'minmax(60px,auto)',bar:'minmax(58px,1.9fr)',spark:'minmax(68px,2fr)',span:'minmax(62px,1.6fr)'}
  const caption={name:key==='rank'&&!span?.insufficient?'排名':'对象',value:s.unit||'数值',change:'较期初'+(s.differenceUnit?' · '+s.differenceUnit:''),bar:'数值比较',spark:'区间走势',span:'区间位置'}
  // Compare actual levels on one vertical scale when that still
  // leaves each varying series at least a quarter of the plot height.
  // Name the scale explicitly when magnitudes require local ranges.
  const nameWidth=()=>Math.max(...order.map(r=>Array.from(r.name).reduce((n,c)=>n+(/[一-龥]/u.test(c)?2:1),0)))
  const trends=temporal&&fields.includes('spark')
  if(temporal&&d.ticks.every(t=>/^\d{4}$/u.test(t))){
   if(group.classList.contains('row-list-bars')){
    group.classList.add('year-bars')
    caption.bar=d.ticks[current]+' 年'
   }
   if(trends&&s.unit)caption.value='当期 · '+s.unit
  }
  const shared=trends&&finite(s.low)&&finite(s.high)&&s.people.every(r=>
   !finite(r.low)||r.low===r.high||r.high-r.low>=(s.high-s.low)/4)
  if(trends){
   group.classList.add('trend-rows')
   caption.spark=shared?'走势 · 同一刻度':'走势 · 各行独立刻度'
   if(!showContext){
    const count=nameWidth()
    cols.name='minmax(60px,min(32%,'+Math.min(240,Math.max(110,count*7+(key==='rank'?56:36)))+'px))'
   }
  }
  if(group.classList.contains('row-list-bars')){
    // Keep a useful label width for long names while leaving the shared
    // scale enough room for comparisons between shorter names.
    const chars=nameWidth()
    const minimum=key==='rank'?98:76
    cols.name='minmax(64px,min(38%,'+Math.min(272,Math.max(minimum,chars*7+52))+'px))'
    if(packageWindow){
     caption.name=key==='rank'?'排名 · 包名':'包名'
     caption.bar='下载量对比'
     caption.value='下载量（次）'
    }
   }
  if(activity){
   group.classList.add('quote-activity')
   caption.name=key==='rank'?'排名 · 证券':'证券'
   caption.bar=signed?'涨跌对比':d.name
   caption.value=d.name.replace(/^行情/u,'')+'（'+s.unit+'）'
  }
  if(projects){
   group.classList.add('repository-list')
   cols.name='minmax(0,min(52%,254px))'
   cols.bar='minmax(34px,1fr)'
   cols.value='minmax(47px,auto)'
   caption.name='排名 · 仓库'
   caption.value=d.name+(d.unit?' ('+d.unit+')':'')
  }
  group.style.setProperty('--columns',fields.map(f=>cols[f]).join(' '))
  const labels=el(group,'div','row labels')
  for(const f of fields){
   if(f!=='spark'||!trends){el(labels,'span',f,caption[f]);continue}
   const cell=el(labels,'span',f)
   el(cell,'span','',d.ticks[span?.start??0])
   el(cell,'small','',caption[f])
   el(cell,'span','',d.ticks[span?.end??d.ticks.length-1])
  }
  for(const r of order){
   const hit=btn(group,'row','',()=>choose(r.i,current),'row-'+key+'-'+r.i)
   hit.style.setProperty('--ink',group.classList.contains('row-list-bars')?plotTone(r.i):pigment(r.i))
   hit.setAttribute('aria-pressed',String(person===r.i))
   if(activity){
    const move=signed&&finite(r.level)&&r.level!==0
    if(move)hit.classList.add('signed')
    hit.style.setProperty('--ink',move?quoteTone(r.level):'var(--action)')
   }
   if(temporal)hit.addEventListener('keydown',e=>navigate(e,r.i))
   const rank=key==='rank'&&!span?.insufficient&&finite(r.level)?1+s.ranked.findIndex(a=>a.level===r.level):null
   named(hit,[rank&&'第'+rank+'名',r.name,valueLabel(s,r.level),temporal&&'较期初 '+withUnit(r.change,s.differenceUnit,true),
    temporal&&'区间最低 '+withUnit(r.low,s.unit),temporal&&'最高 '+withUnit(r.high,s.unit)].filter(Boolean).join('，'))
   for(const f of fields){
    const cell=el(hit,'span',f)
    if(f==='name'){
     if(rank)el(cell,'i','ordinal',String(rank).padStart(2,'0'))
     if(projects)repositoryName(cell,r.name)
     else el(cell,'span','',r.name)
    }else if(f==='value'||f==='change'){
     if(f==='change')el(cell,'small','narrow','较期初 ')
     const amount=el(cell,'b','',f==='value'?(signed&&r.level>0?'+':'')+valueText(s,r.level):fmt(r.change,true))
     if(span&&s.unit==='%'&&f==='value'&&finite(r.level))
      amount.title=d.ticks[current]+' · '+r.name+' '+reported(r.level,s.unit)
     if(!span||finite(r.level))el(cell,'small','narrow',f==='value'?s.unit:s.differenceUnit)
    }else if(f==='spark')mini(cell,r,d,false,shared?s:r,span)
    else if(finite(r.level)){
     const track=el(cell,'i','track')
     if(f==='bar'){
      const start=scale(0,s.min,s.max),end=scale(r.level,s.min,s.max)
      const ink=el(track,'i','fill')
      ink.style.left=Math.min(start,end)*100+'%'
      ink.style.width=Math.abs(start-end)*100+'%'
      el(track,'i','zero').style.left=start*100+'%'
     }else{
      el(track,'i','dot').style.left=scale(r.level,r.low,r.high)*100+'%'
      cell.title='区间最低 '+withUnit(r.low,s.unit)+'，最高 '+withUnit(r.high,s.unit)
     }
    }
   }
   if(showContext){
    hit.classList.add('with-context')
    const record=data.rows[r.i],related=measures.find(m=>m!==d)
    const extras=related?[related.name+' '+withUnit(related.series[r.i].values[current],related.unit)]:[]
    for(const index of d.record.detail.slice(0,2)){
     const value=String(record[index]??'—')
     const title=data.columns[index]
     extras.push(title+' '+(/^\d{4}-\d\d-\d\d\s/u.test(value)?value.slice(0,10):value))
    }
    if(projects){
     const line=el(hit,'span','context')
     for(const detail of extras){
      const brief=detail.replace(/^最后推送（UTC） /u,'推送 ').replace(/^许可证标识 /u,'许可 ')
      el(line,'span','',brief).title=detail
     }
    }else el(hit,'span','context',extras.join(' · '))
    hit.setAttribute('aria-label',hit.getAttribute('aria-label')+'，'+extras.join('，'))
   }
  }
 }
 function heat(p,s){
  const d=selected(),n=d.ticks.length
  const panel=el(p,'div','heat')
  const guide=el(panel,'div','guide')
  el(guide,'span','',fmt(s.low))
  const polar=s.low<0&&s.high>0
  const gradient=el(guide,'span','ramp'+(polar?' polar':''))
  if(polar)gradient.title='零为中性，两侧按各自极值着色'
  el(guide,'span','',withUnit(s.high,s.unit))
  el(guide,'span','hint','点选色格查看'+(polar?' · 浅色为零':''))
  const matrix=el(panel,'div','matrix')
  matrix.style.setProperty('--count',n)
  const axes=el(matrix,'div','periods')
  if(d.ticks.every(t=>/^\d{4}$/u.test(t))){
   // Use the exact grid track occupied by the tiles. A long country
   // name or wide reading can otherwise displace the first/last year.
   axes.classList.add('years')
   el(matrix,'span','row-key hint',d.ledger?data.columns[0]:'')
   d.ticks.forEach((tick,i)=>el(axes,'span',i===current?'at':'',tick))
   const fit=()=>axes.classList.toggle('fitted',axes.clientWidth>=36*n-2)
   fit()
   onResize(axes,fit)
   if(d.unit&&d.unit.length<=3)el(matrix,'span','read-unit hint',d.unit)
  }else{
   el(axes,'span','',d.ticks[0])
   el(axes,'span','',d.ticks.at(-1))
  }
  for(const r of s.people){
   const label=el(matrix,'span',r.i===person?'category selected':'category',r.name)
   label.title=r.name
   const row=el(matrix,'div','tiles')
   r.values.forEach((v,j)=>{
    const tile=btn(row,'tile','',()=>choose(r.i,j),'heat-'+r.i+'-'+j)
    named(tile,[r.name,d.ticks[j],withUnit(v,s.unit)].join('，'))
    const same=j===current
    tile.tabIndex=same&&person===r.i?0:-1
    if(same)tile.classList.add('at')
    if(person===r.i&&same)tile.setAttribute('aria-current','true')
    if(finite(v)){
     const amount=polar?Math.abs(v/(v<0?s.low:s.high)):scale(v,s.low,s.high)
     tile.style.setProperty('--shade',(10+86*amount).toFixed(2)+'%')
     if(polar&&v<0)tile.classList.add('negative')
    }else tile.classList.add('missing')
    tile.addEventListener('keydown',e=>{
     if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault()
      choose(Math.min(Math.max(r.i+(e.key==='ArrowUp'?-1:1),0),s.people.length-1),current)
     }else navigate(e)
    })
   })
   el(matrix,'b','num',fmt(r.level))
  }
 }
 function slope(p,s){
  const d=selected(),graph=el(p,'div','slope')
  const endpoints=s.people.flatMap(r=>[r.base,r.level]).filter(finite)
  const low=Math.min(...endpoints),high=Math.max(...endpoints)
  const legend=el(graph,'div','guide')
  el(legend,'span','begin','○ '+d.ticks[0])
  el(legend,'span','end','● '+s.at)
  el(legend,'span','hint','变化'+(s.differenceUnit?' · '+s.differenceUnit:''))
  const group=el(graph,'div','pairs')
  for(const r of s.people){
   const row=btn(group,'pair','',()=>choose(r.i,current),'pair-'+r.i)
   row.setAttribute('aria-pressed',String(r.i===person))
   row.addEventListener('keydown',navigate)
   row.style.setProperty('--ink',pigment(r.i))
   named(row,r.name+'，期初 '+withUnit(r.base,s.unit)+'，'+s.at+' '+withUnit(r.level,s.unit)+'，变化 '+withUnit(r.change,s.differenceUnit,true))
   el(row,'span','category',r.name)
   const track=el(row,'span','track')
   const x=scale(r.base,low,high),y=scale(r.level,low,high)
   if(finite(r.change)){
    const line=el(track,'i','join')
    line.style.left=Math.min(x,y)*100+'%'
    line.style.width=Math.abs(x-y)*100+'%'
   }
   if(finite(r.base))el(track,'i','dot start').style.left=x*100+'%'
   if(finite(r.level))el(track,'i','dot').style.left=y*100+'%'
   el(row,'b','num',fmt(r.change,true))
  }
  const axis=el(graph,'div','axis')
  if(endpoints.length){
   el(axis,'span','',fmt(low))
   el(axis,'span','',withUnit(high,s.unit))
  }else el(axis,'span','hint','两期均缺测')
 }
 const layouts=new Map()
 const refreshLayouts=()=>{
  for(const [element,update] of layouts)if(element.isConnected)update()
 }
 window.addEventListener('resize',refreshLayouts)
 document.fonts?.addEventListener('loadingdone',refreshLayouts)
 function onResize(element,layout){
  layouts.set(element,layout)
  resize?.observe(element)
 }
 const resize=typeof ResizeObserver==='function'?new ResizeObserver(records=>{
  for(const {target,contentRect} of records){
   if(!target.isConnected)continue
   const update=layouts.get(target)
   if(update)requestAnimationFrame(()=>{if(target.isConnected)update()})
   else target.parentElement.classList.toggle('labeled',contentRect.width>=Number(target.dataset.ticks))
  }
 }):null
 // Pair readouts must reconcile at the same precision as the full
 // comparison, including years with fractional percentage points.
 function pairAmount(d,n,unit='',signed=false){
  if(!d.pairedSource||!finite(n))return withUnit(n,unit,signed,!!d.rate)
  const text=n.toLocaleString('zh-CN',n!==0&&Math.abs(n)<.001?{maximumSignificantDigits:4}:{maximumFractionDigits:6})
  return (signed&&n>0?'+':'')+text+(unit==='%'?unit:unit?' '+unit:'')
 }
 function differencePlot(group,s,deltas,describe,signed=true,format){
  const d=selected()
  const samples=deltas.flatMap((v,j)=>finite(v)?[{v,j}]:[])
  const wide=deltas.length>60
  if(samples.length){
   // Allocate the vertical range to the observed signs and reserve room
   // for the labels. Positive-only periods no longer leave half a plot blank.
   const high=Math.max(0,...samples.map(t=>t.v)),low=Math.min(0,...samples.map(t=>t.v))
   const domain=high-low
   const top=high?16:3,space=100-top-(low?16:3)
   const y=v=>!domain?50:top+space*((high-v)/domain)
   // Do not stretch coincident readings into a full-height plot. Keep
   // each mark and its accessible name, including any hatched gaps.
   const graph=el(group,'div',domain?'bridge':'bridge level')
   graph.style.setProperty('--zero',y(0)+'%')
   const axis=el(graph,'div','range')
   const tick=(value,signed=false)=>{
    const exact=format?format(value):d.pairedSource&&pairAmount(d,value,'',signed)
    return exact&&exact.length<=8?exact:fmt(value,signed)
   }
   if(high)el(axis,'span','',tick(high,signed))
   else if(low)el(axis,'span','')
   if(!domain||!high||!low||y(0)>25&&y(0)<75)el(axis,'span','middle','0')
   if(low)el(axis,'span','',tick(low))
   const bars=el(graph,'div','delta-bars')
   const period=d.ticks
   const years=period.every(t=>/^\d{4}年?$/u.test(t))
   const month=period.every(t=>/^\d{4}[-/]\d{2}[-/]\d{2}$/u.test(t)&&t.slice(0,4)===period[0].slice(0,4))
   const label=years?t=>t.slice(0,4):month?t=>t.slice(5):t=>t
   const labelWidth=years?34:month?40:70
   bars.dataset.ticks=String(period.length*labelWidth)
   resize?.observe(bars)
   const legend=el(group,'div','axis bar-legend')
   el(legend,'span','',d.ticks[0])
   el(legend,'span','hint',s.differenceUnit||'差值')
   el(legend,'span','',d.ticks.at(-1))
   if(wide)bars.classList.add('dense')
   deltas.forEach((v,j)=>{
    const mark=btn(bars,'mark', '',()=>choose(person,j),'bridge-'+j)
    mark.tabIndex=j===current?0:-1
    mark.setAttribute('aria-pressed',String(j===current))
    named(mark,describe(j,v))
    mark.addEventListener('keydown',navigate)
    el(mark,'span','tick',label(period[j]))
    const col=el(mark,'i',!finite(v)?'missing':v>0?'above':v===0?'even':'below')
    if(finite(v)&&v)col.style.height=Math.abs(y(v)-y(0))+'%'
    if(finite(v)&&deltas.length<=10){
     const repr=tick(v,signed)
     if(repr.length>7)return
     if(deltas.length<=5&&repr.length<=6)mark.classList.add('few')
     const tag=el(mark,'span','stamp',repr)
     const above=v>0||!v&&y(0)>50
     if(above)tag.style.bottom='calc('+(100-y(v))+'% + 1px)'
     else tag.style.top='calc('+y(v)+'% + 1px)'
    }
   })
  }
  return samples
 }
 function compare(p,s){
  const d=selected(),a=s.people[person],b=s.people[peer]
  const group=el(p,'div',d.pairedSource&&s.people.length>2?'comparison multi-pair':'comparison')
  const heads=el(group,'div','peers')
  const items=s.people.map(r=>r.name)
  // Two names have exactly one alternative ordering. Show the amounts
  // in-place, with a single reversible swap and consistent series colors.
  const fixed=items.length===2
  if(fixed||d.ledger){
   group.style.setProperty('--up',pigment(person))
   group.style.setProperty('--down',pigment(peer))
  }
  if(fixed)heads.classList.add('fixed-peers')
  // Long units shared across operands and delta belong with the comparison,
  // not beside every number. Percent changes still use percentage points.
  const common=s.unit?.length>=3&&s.unit===s.differenceUnit
  const amount=(p,value)=>{
   const text=pairAmount(d,value,s.unit)
   const label=el(p,'b','',common&&finite(value)?fmt(value):text)
   if(common)label.title=text
  }
  const left=el(heads,'div','peer')
  if(fixed)el(left,'span','fixed-name',a.name)
  else pick(left,items,person,'比较对象',i=>choose(i,current),'subject-a')
  amount(left,a.level)
  const swap=()=>{const i=peer;peer=person;choose(i,current)}
  named(btn(heads,'square','⇄',swap,'swap'),'互换两项')
  const right=el(heads,'div','peer')
  const select=i=>{if(i===person)swap();else {peer=i;choose(person,current)}}
  if(fixed)el(right,'span','fixed-name',b.name)
  else pick(right,items,peer,'参照对象',select,'subject-b')
  amount(right,b.level)
  const values=difference(a.values,b.values)
  const summary=el(group,'div','difference')
  const aligned=d.ticks.length>1&&d.ticks.every((_,i)=>values.deltas[i]===0)
  if(finite(values.deltas[current])){
   const diff=values.deltas[current]
   el(summary,'strong','',diff===0?(aligned?(d.clock?'全时段持平':'全期持平'):'两者持平'):(diff>0?a:b).name+'高出 '+pairAmount(d,Math.abs(diff),common?'':s.differenceUnit))
  }
  const basis=el(summary,'span','hint',finite(values.deltas[current])?s.at+' · '+a.name+' − '+b.name:s.at+' 缺测，无法比较')
  if(common)el(basis,'span','unit',' · '+s.unit)
  if(d.rate)el(summary,'span','rate-basis',d.rate.profit+' ÷ '+d.rate.label)
  const samples=differencePlot(group,s,values.deltas,(j,v)=>
   d.ticks[j]+'，'+a.name+' − '+b.name+'，'+pairAmount(d,v,s.differenceUnit,true))
  if(samples.length){
   const nearest=samples.reduce((a,b)=>Math.abs(a.v)<Math.abs(b.v)?a:b)
   const furthest=samples.reduce((a,b)=>Math.abs(a.v)>Math.abs(b.v)?a:b)
   if(Math.abs(furthest.v)>Math.abs(nearest.v)){
    const row=el(group,'div','extremes')
    for(const [hit,title] of [[furthest,'最大差距'],[nearest,'最接近']]){
     const jump=btn(row,'inline',title+' '+d.ticks[hit.j]+' · '+pairAmount(d,Math.abs(hit.v),s.differenceUnit),
      ()=>choose(person,hit.j),hit===nearest?'nearest':'furthest')
     jump.setAttribute('aria-pressed',String(current===hit.j))
    }
   }
  }
  if(d.pairedSource&&s.people.length>2&&s.people.length<=5){
   const choices=el(group,'div','spreads')
   choices.dataset.count=String(s.people.length)
   const groupLabel=el(choices,'span','hint')
   el(groupLabel,'span','',s.at+' 各组差距')
   el(groupLabel,'span','',s.differenceUnit)
   for(const left of s.people)for(const right of s.people.slice(left.i+1)){
    const delta=finite(left.level)&&finite(right.level)?Math.abs(left.level-right.level):null
    const label=left.name+' / '+right.name
    const select=btn(choices,'alternative','',()=>{
     peer=right.i
     choose(left.i,current)
    },'spread-'+left.i+'-'+right.i)
    el(select,'span','',label)
    el(select,'b','',finite(delta)?pairAmount(d,delta):'—')
    select.setAttribute('aria-pressed',String([person,peer].includes(left.i)&&[person,peer].includes(right.i)))
    named(select,'比较'+label+'，'+s.at+' 相差 '+pairAmount(d,delta,s.differenceUnit))
   }
  }
  if(aligned)return
  const extrema=group.querySelector('.extremes')
  const jumps=el(!values.flips.length&&extrema?extrema:group,'div','events')
  const caption=values.flips.length?'高低互换 '+values.flips.length+' 次':'未见高低互换'
  el(jumps,'span','hint',values.comparable?caption+(values.incomplete?' · 缺测处分段统计':''):'缺少可比区间')
  if(!values.flips.length)return
  const option=i=>d.ticks[i]+' · '+(values.deltas[i]>0?a:b).name+'更高'
  if(values.flips.length<=4){
   for(const j of values.flips){
    const hit=btn(jumps,'chip',d.ticks[j],()=>choose(person,j),'jump-'+j)
    named(hit,option(j))
    hit.setAttribute('aria-pressed',String(j===current))
   }
  }else{
   pick(jumps,['定位变化日期',...values.flips.map(option)],1+values.flips.indexOf(current),'高低互换日期',n=>{
    if(n>0)choose(person,values.flips[n-1])
   },'jump')
  }
 }
 function subject(p,s){
  const r=s.people[person]
  if(s.people.length===1)el(p,'strong','',r.name)
  else pick(p,s.people.map(a=>a.name),person,'查看对象',i=>choose(i,current),'subject')
 }
 // The labels live in separate lanes above and below the plot. Fractions
 // are computed by mini() with the very same padding as the line, not
 // from the container width or an offset into the full historical table.
 function labelExtremes(p,r,d,s,geometry,money){
  const valueText=(n,unit=true)=>money?money(n,unit):unit?withUnit(n,s.unit):fmt(n)
  const {graph,at,ordinate,mark}=geometry
  const n=d.ticks.length,years=d.ticks.every(t=>/^\d{4}$/u.test(t))
  if(n>2){
   const indices=new Set([0,n-1])
   if(years&&n>4){
    for(const part of [.25,.5,.75]){
     const j=Math.round(part*(n-1))
     indices.add(j)
    }
   }
   for(const j of indices){
    const tick=el(p,'span','peak-date',d.ticks[j])
    tick.style.setProperty('--at',at(j)+'%')
    if(j&&j<n-1){
     tick.classList.add(j===Math.round((n-1)/2)?'center':'between')
     const rule=vec(graph,'line',{x1:(at(j)*5),x2:(at(j)*5),y1:7,y2:111,
      stroke:'var(--rule)','stroke-dasharray':'2 4','stroke-width':1,'vector-effect':'non-scaling-stroke'})
     graph.prepend(rule)
    }
   }
  }
  const constant=r.high===r.low
  const fits=[]
  for(const [prop,name] of [['high','最高'],['low','最低']]){
   if(constant&&prop==='low')continue
   const value=r[prop],index=r[prop+'Index'],date=d.ticks[index]
   if(!finite(value)||index<0)continue
   const equal=r.values.flatMap((v,j)=>v===value?[j]:[])
   const label=constant?(equal.length>1?'可用值相同':'唯一观测'):name+(equal.length>1?' · 首次':'')
   const x=at(index),y=ordinate(value)
   const tone=constant?'var(--ink)':prop==='high'?pigment(1):pigment(2)
   const b=btn(p,'peak-note '+prop,'',()=>choose(person,index),'turn-'+prop)
   b.style.setProperty('--at',x+'%')
   b.style.setProperty('--tone',tone)
   b.setAttribute('aria-pressed',String(equal.includes(current)))
   named(b,date+' · '+label+' '+valueText(value)+(equal.length>1?'，共 '+equal.length+' 期同值':'')+'，跳到 '+date)
   el(b,'span','',date)
   el(b,'span','',label)
   const amount=el(b,'b','',valueText(value))
   const fit=()=>{
    // The current reading and accessible note always name the unit. Make
    // room for the date and value before allocating a second label line.
    b.classList.remove('compact')
    amount.textContent=valueText(value)
    if(b.scrollWidth>b.clientWidth+1&&s.unit!=='%')amount.textContent=valueText(value,false)
    b.classList.toggle('compact',b.scrollWidth>b.clientWidth+1)
   }
   fits.push(fit)
   const stem=el(p,'span','peak-stem '+prop)
   stem.style.left=x+'%'
   stem.style.height='calc('+(prop==='high'?y:100-y)+'% + 7px)'
   stem.style.setProperty('--tone',tone)
   if(!constant){
    for(const j of equal){
     mark(j,value,j===index?12:8,'var(--paper)')
     mark(j,value,j===index?8:5,tone)
    }
   }
  }
  const fitNotes=()=>fits.forEach(fit=>fit())
  fitNotes()
  onResize(p,fitNotes)
  hoverReading(p,d,geometry,j=>valueText(r.values[j]),r)
 }
 function hoverReading(p,d,geometry,read,r){
  const {graph,at,ordinate}=geometry
  const guide=el(p,'div','peak-cursor')
  const label=el(guide,'span')
  guide.hidden=true
  graph.addEventListener('pointermove',e=>{
   const j=geometry.locate(e)
   if(j===undefined)return
   guide.hidden=false
   guide.style.left=at(j)+'%'
   label.textContent=d.ticks[j]+' · '+read(j)
   label.style.transform='translateX(-'+at(j)+'%)'
   label.classList.toggle('top',finite(r.values[j])&&ordinate(r.values[j])>50)
  })
  graph.addEventListener('pointerleave',()=>{guide.hidden=true})
 }
 // Place labels and rules on the trace's actual numeric scale, including
 // its padding. Choose interior round numbers without changing the domain
 // or drawing points at unobserved dates. Keep a crossing at zero distinct.
 function traceScale(range,r,geometry,tick){
  const {graph,ordinate}=geometry
  const {width:w,height:h}=graph.viewBox.baseVal
  const seen=new Set(),positions=[]
  const add=value=>{
   if(!finite(value)||value<r.low||value>r.high)return
   const top=ordinate(value),text=tick(value)
   if(seen.has(text)||positions.some(y=>Math.abs(top-y)<20))return
   seen.add(text)
   positions.push(top)
   el(range,'span','',text).style.top=top+'%'
   // mini already draws the continuous baseline for a zero crossing.
   if(value===0&&r.low<0&&r.high>0)return
   const y=top*h/100
   graph.prepend(vec(graph,'line',{x1:0,x2:w,y1:y,y2:y,stroke:'var(--rule)','stroke-width':1,
    'vector-effect':'non-scaling-stroke','stroke-dasharray':'2 4','pointer-events':'none'}))
  }
  add(r.high)
  if(r.high===r.low)return
  add(r.low)
  if(r.low<0&&r.high>0)add(0)
  const span=r.high-r.low,unit=10**Math.floor(Math.log10(span/4))
  const step=[1,2,2.5,5,10].map(v=>v*unit).find(n=>n>=span/4)
  if(!finite(step)||step<=0)return
  const first=Math.ceil(r.low/step)
  // Bound the loop even when adjacent floating point values are large.
  for(let i=0;i<4;i++)add((first+i)*step)
 }
 // Put dates underneath the actual trace, after the variable-width
 // numeric scale. Use source indices, even when weekends are absent.
 function inspectSeries(field,r,d,s,geometry,quote){
  const {graph,at}=geometry
  const n=d.ticks.length
  const dates=el(field,'div','focus-dates')
  const daily=n>1&&d.ticks.every(t=>/^\d{4}-\d\d-\d\d$/u.test(t)&&t.slice(0,4)===d.ticks[0].slice(0,4))
  const {width:w,height:h}=graph.viewBox.baseVal
  const entries=[]
  const grid=(x1,x2,y1,y2)=>{
   const rule=vec(graph,'line',{x1,x2,y1,y2,stroke:'var(--rule)','stroke-width':1,
    'vector-effect':'non-scaling-stroke','stroke-dasharray':'2 4','pointer-events':'none'})
   graph.prepend(rule)
   return rule
  }
  const add=j=>{
   const text=d.ticks[j]
   const node=el(dates,'span','',daily?text.slice(5):text)
   node.title=text
   node.style.setProperty('--at',at(j)+'%')
   const x=at(j)*w/100
   entries.push({node,guide:j>0&&j<n-1?grid(x,x,0,h):null})
  }
  add(0)
  const parts=Math.min(n-1,4)
  for(let i=1;i<parts;i++)add(Math.round((n-1)*i/parts))
  if(n>1)add(n-1)
  const fit=()=>{
   const width=field.clientWidth
   field.style.setProperty('--available',width+'px')
   if(n===1)return
   const last=entries.at(-1).node
   const end=entries[0].node.offsetWidth,start=width-last.offsetWidth
   last.style.visibility=start>end+5?'visible':'hidden'
   // Try the full set, then the central label alone. Avoid keeping
   // three labels at one end while crowding the opposite endpoint.
   const bounds=entries.slice(1,-1).map(({node,guide})=>({
    node,guide,left:node.offsetLeft-node.offsetWidth/2,right:node.offsetLeft+node.offsetWidth/2
   }))
   const all=bounds.every(({left,right},i)=>left>(i?bounds[i-1].right:end)+9&&right<start-9)
   bounds.forEach(({node,guide,left,right},i)=>{
    const show=all||i===(bounds.length-1)/2&&left>end+9&&right<start-9
    node.style.visibility=show?'visible':'hidden'
    guide.style.display=show?'':'none'
   })
  }
  fit()
  onResize(field,fit)
  hoverReading(field,d,geometry,j=>withUnit(r.values[j],s.unit,!!quote)+(quote?' · '+quote(j):''),r)
 }

 function focus(p,s,peaks=false){
  const d=selected(),activeItem=s.people[person]
  const panel=el(p,'div','focus'+(peaks?' with-extremes':''))
  panel.style.setProperty('--ink',pigment(person))
  const caption=el(panel,'div','focal')
  const fixing=peaks&&sharedNames&&joined&&convertFocus?.({caption,el,pick,choose,joined,names:fxNames,person,current,from,ticks:d.ticks,data})
  const r=fixing?{...activeItem,...fixing.series}:activeItem
  // Only a validated, date-for-date cross rate can supplement the
  // percentage series with a converted amount in the same reading.
  const rates=!peaks&&sharedNames&&joined&&d.ticks.every((t,i)=>t===data.labels[from+i])?joined.items[person]:null
  const digits=rates?.prices.some(p=>p.value<.1)?6:4
  const quote=rates?j=>rates.prices[from+j].value.toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits})+' 元':null
  const reading=fixing?fixing.money(r.level):withUnit(r.level,s.unit,!!rates)
  if(!fixing){
   if(peaks&&s.people.length===1){
    const metric=/^世界银行 · (.{1,32})$/u.exec(data.sources?.[0]?.label)?.[1]
    const generic=/^(?:values?|数值|值|series\s*1)$/iu.test(r.name)
    const captionText=generic&&data.title?data.title:metric?r.name+' · '+metric:r.name
    el(caption,'strong','',captionText)
   }else if(rates){
    const names=joined.items.map(q=>q.amount+' '+(fxNames?.[q.currency]??q.currency))
    if(names.length===1)el(caption,'strong','',names[0])
    else pick(caption,names,person,'查看币种和金额',j=>choose(j,current),'subject')
   }else subject(caption,s)
   const sample=el(caption,'div','focus-sample')
   const at=rates?el(sample,'span','focus-at'):sample
   el(at,'span','hint',s.at)
   if(rates){
    const amount=el(at,'b','',quote(current))
    amount.title=rates.amount+' '+rates.currency+' = '+rates.prices[from+current].display+' 元'
    const delta=el(sample,'span','focus-rate')
    el(delta,'span','hint','较 '+joined.basis)
    el(delta,'b','',reading)
   }else el(sample,'b','',reading)
  }
  const plot=el(panel,'div','plot')
  const range=el(plot,'div','range')
  if(finite(r.low)){
   const tick=n=>fixing?fixing.money(n,false):fmt(n)+(s.unit==='%'?'%':'')
   const field=el(plot,'div',peaks?'extreme-field':'focus-field')
   const geometry=mini(field,r,d,true)
   traceScale(range,r,geometry,tick)
   if(peaks){
    if([...range.children].every(t=>t.textContent.length<=6))range.classList.add('compact-axis')
    labelExtremes(field,r,d,s,geometry,fixing?.money)
    const slider=geometry.graph
    slider.removeAttribute('aria-hidden')
    slider.setAttribute('role','slider')
    slider.setAttribute('aria-valuemin','1')
    slider.setAttribute('aria-valuemax',String(d.ticks.length))
    slider.setAttribute('aria-valuenow',String(current+1))
    slider.setAttribute('aria-valuetext',s.at+' '+reading)
    slider.setAttribute('aria-label',r.name+'，左右方向键查看读数')
    slider.setAttribute('tabindex','0')
    slider.dataset.key='inspect'
    slider.addEventListener('keydown',navigate)
   }else{
    inspectSeries(field,r,d,s,geometry,quote)
    if(temporal){
     plot.setAttribute('role','slider')
     plot.setAttribute('aria-valuemin','1')
     plot.setAttribute('aria-valuemax',String(d.ticks.length))
     plot.setAttribute('aria-valuenow',String(current+1))
     plot.setAttribute('aria-valuetext',s.at+' '+reading+(quote?' · '+quote(current):''))
    }
    plot.tabIndex=0
    plot.dataset.key='inspect'
    named(plot,'点选曲线或按左右方向键查看 '+r.name)
    plot.addEventListener('keydown',navigate)
   }
  }else el(plot,'span','hint','此项区间内无数据')

 }
 function turn(p,s,solo){
  const d=selected(),r=s.people[person]
  const panel=el(p,'div','turn')
  if(solo)subject(panel,s)
  const pair=el(panel,'div','extremes')
  for(const [prop,label] of [['low','区间最低'],['high','区间最高']]){
   const j=r[prop+'Index'],value=r[prop]
   const jump=btn(pair,'turnpoint','',()=>choose(person,j),'turn-'+prop)
   jump.disabled=!finite(value)
   if(!jump.disabled&&j===current)jump.setAttribute('aria-pressed','true')
   const tied=finite(value)&&r.values.filter(v=>v===value).length>1
   el(jump,'span','hint',label+(tied?' · 首次':''))
   el(jump,'b','',withUnit(value,s.unit))
   if(finite(value))el(jump,'span','date',d.ticks[j])
  }
 }
 // A long table can be sorted by any column and a window can start
 // mid-series. Only its full entity and original tick identify a row.
 function sourcePosition(i){
  const d=selected()
  if(!d.ledger)return temporal?from+current:i
  return d.ledger.members.get(d.series[i].name)?.get(d.ticks[current])
 }
 const sourceRow=i=>data.rows[sourcePosition(i)]
 const exact=n=>typeof n==='number'?n.toLocaleString('zh-CN',{maximumSignificantDigits:17}):String(n??'缺测')
 // A quote receipt separates its timestamp from the price levels.
 // If a column is unknown or extra, retain the complete generic view.
 function quoteFields(d){
  if(chart||temporal||d.ledger||d.ranking||!data.columns)return
  const identity=[],moves=[],session=[]
  let last,time,code,volume
  for(let i=1;i<data.columns.length;i++){
   const heading=data.columns[i]
   const key=heading.replace(/[（(](?:元|CNY|%|％)[）)]$/u,'')
   if(/^(?:证券|股票)?代码$/u.test(heading)&&!code){code=i;identity.push(i)}
   else if(heading==='单位')identity.push(i)
   else if(heading==='成交量（手）'&&!volume&&d.record?.quote)volume=i
   else if(/^(?:最后报价|最新行情时间|行情时间|报价时间)(?:[（(](?:北京时间|Asia\/Shanghai|UTC)[）)])?$/u.test(heading)&&!time)time=i
   else if(/^(?:现价|最新价)$/u.test(key)&&!last)last=i
   else if(/^(?:(?:较|相对)(?:今开|开盘价?|昨收(?:盘价?)?)|行情)?涨跌(?:额|幅)?$/u.test(key))moves.push(i)
   else if(/^(?:开盘|今开|昨收|(?:当日|日内)?(?:最高|最低))价?$/u.test(key))session.push(i)
   else return
  }
  if(!code||!last||!time||!moves.length||moves.length>2||session.length<2||session.length>4)return
  if(![last,...moves,...session,volume].includes(d.column))return
  return {identity,prices:[last,...moves],session,time:volume?[volume,time]:[time]}
 }
 function quoteDetail(box,r,s,d,fields,record){
  box.classList.add('quote-detail')
  if(quoteActivity(d))box.style.setProperty('--ink','var(--action)')
  if(body.classList.contains('rank-board')&&s.people.length<=(quoteActivity(d)?8:5)&&body.querySelector('.rank-totals')?.childElementCount===1)
   body.classList.add('quote-rank')
  const group=(parent,style,columns)=>{
   const dl=el(parent,'dl','record '+style)
   for(const i of columns){
    const term=el(dl,'div',i===d.column?'measured':'')
    term.dataset.field=String(i)
    const label=data.columns[i],dt=el(term,'dt','hint')
    const split=quoteActivity(d)&&/^行情涨跌/u.test(label)?null:label.match(/^(.+?)(涨跌.*)$/u)??label.match(/^((?:日内|当日)?(?:最高|最低)价?)([（(](?:元|CNY)[）)])$/u)
    if(split){el(dt,'span','',split[1]);el(dt,'span','',split[2])}
    else dt.textContent=quoteActivity(d)?label.replace(/^行情涨跌/u,'涨跌'):label
    const pending=d.record?.quote&&record[i]===0&&(fields.session.includes(i)||i===fields.prices[0])
    const v=record[i]
    if(quoteActivity(d)&&/^行情涨跌(?:额|幅)/u.test(label)&&finite(v)&&v!==0){
     term.classList.add('signed')
     term.style.setProperty('--ink',quoteTone(v))
    }
    const value=label==='成交量（手）'&&Number.isSafeInteger(v)?v.toLocaleString('zh-CN'):
     quoteActivity(d)&&finite(v)?(/涨跌/u.test(label)&&v>0?'+':'')+quoteNumber(v):v
    el(term,'dd','',pending?'—':value??'—')
   }
  }
  const heading=el(box,'div','quote-title')
  el(heading,'strong','',r.name)
  group(heading,'quote-id',fields.identity)
  if(s.ranked.length>1&&finite(r.level)){
   const other=s.ranked[r.i===s.ranked[0].i?1:0]
   el(box,'span','hint','与'+other.name+'相差 '+valueLabel(s,Math.abs(r.level-other.level),s.differenceUnit))
  }
  group(box,'quote-facts prices',fields.prices)
  const [last]=fields.prices,[open,close,high,low]=fields.session
  if(quoteActivity(d)&&data.columns[high]==='最高价（元）'&&data.columns[low]==='最低价（元）'&&
    [low,last,high].every(i=>finite(record[i])&&record[i]>0)&&record[high]>record[low]&&record[last]>=record[low]&&record[last]<=record[high]){
   box.classList.add('with-rail')
   group(box,'quote-facts',[open,close])
   const rail=el(box,'div','quote-rail')
   rail.setAttribute('role','img')
   const range='最低 '+quoteNumber(record[low])+' 元，最新价 '+quoteNumber(record[last])+' 元，最高 '+quoteNumber(record[high])+' 元'
   rail.setAttribute('aria-label',range)
   rail.title=range
   const bound=(i,label)=>{
    const span=el(rail,'span','hint'+(i===d.column?' measured':''),label)
    span.dataset.field=String(i)
    el(span,'b','',quoteNumber(record[i]))
   }
   bound(low,'最低')
   const track=el(rail,'i','track')
   el(track,'i','mark-price').style.left=scale(record[last],record[low],record[high])*100+'%'
   bound(high,'最高')
  }else group(box,'quote-facts',fields.session)
  group(box,'quote-meta',fields.time)
 }
 function detail(s){
  const r=s.people[person],d=selected()
  const box=el(body,'div','details')
  box.style.setProperty('--ink',body.querySelector('.row-list-bars')?plotTone(r.i):pigment(r.i))
  if(packageWindow&&s.ranked.length>1&&finite(r.level)){
   const ahead=s.ranked.findIndex(v=>v.i===r.i)
   const other=s.ranked[ahead===0?1:ahead-1]
   const cell=(label,text)=>{
    const term=el(box,'span','pkg-fact')
    el(term,'span','hint',label)
    el(term,'b','',text)
   }
   box.classList.add('package-facts')
   cell(r.name+' · 下载量',valueLabel(s,r.level))
   cell('占 '+s.ranked.length+' 个包总量',packageShare(r.level))
   if(other){
    const diff=r.level-other.level
    cell('与 '+other.name+' 相比',diff===0?'持平':(diff>0?'多 ':'少 ')+valueLabel(s,Math.abs(diff),s.differenceUnit))
   }
   return
  }
  // Keep the selected reading and both extremes together. The date
  // is useful before the user follows a minimum or maximum, especially
  // on touch screens where a title alone is not discoverable.
  if(temporal&&(chart||d.downloads)&&body.querySelector('.trend-rows,.year-bars')){
   box.classList.add('trend-facts')
   if([r.level,r.low,r.high].some(v=>finite(v)&&valueLabel(s,v).replace(/[^\x00-\xff]/gu,'00').length>14))
    box.classList.add('wide-readings')
   const fact=(parent,name,index,n)=>{
    const title=el(parent,'span','',name)
    if(finite(n))el(title,'span','when',d.ticks[index])
    el(parent,'b','',valueLabel(s,n))
   }
   fact(el(box,'div'),r.name,current,r.level)
   for(const [key,name,j,value] of [['min','最低',r.lowIndex,r.low],['max','最高',r.highIndex,r.high]]){
    const link=btn(box,'inline','',()=>choose(person,j),key)
    fact(link,name,j,value)
    link.disabled=!finite(value)
    if(!link.disabled){
     named(link,'定位到 '+d.ticks[j]+'，'+r.name+'区间'+name+' '+valueLabel(s,value))
     if(current===j)link.setAttribute('aria-current','true')
    }
   }
   return
  }
  const quote=quoteFields(d),record=!chart&&sourceRow(person)
  if(quote&&record)return quoteDetail(box,r,s,d,quote,record)
  el(box,'strong','',r.name)
  el(box,'span','',(s.at?s.at+' · ':'')+valueLabel(s,r.level))
  if(temporal){
   const a=btn(box,'inline','最低 '+withUnit(r.low,s.unit),()=>choose(person,r.lowIndex),'min')
   const b=btn(box,'inline','最高 '+withUnit(r.high,s.unit),()=>choose(person,r.highIndex),'max')
   a.disabled=b.disabled=!finite(r.low)
   if(!a.disabled){
    a.title='定位到 '+d.ticks[r.lowIndex]
    b.title='定位到 '+d.ticks[r.highIndex]
   }
  }else if(s.ranked.length>1&&finite(r.level)){
   const other=s.ranked[r.i===s.ranked[0].i?1:0]
   el(box,'span','hint','与'+other.name+'相差 '+valueLabel(s,Math.abs(r.level-other.level),s.differenceUnit))
  }
  if(!chart){
   if(!record){el(box,'span','hint','缺少该期记录');return}
   // A pre-ranked row starts with a rank. Its subject is already
   // the selected title. Keep identifiers and timestamps above the
   // comparable fields, preserving source values and column order.
   const context=d.ledger?[d.ledger.when,d.ledger.code,...d.ledger.metadata]:data.columns.flatMap((name,i)=>i&&i!==d.column&&
    /^(?:(?:基金|股票|证券|产品)?代码|交易日(?:期)?|数据日期|报告期|公告日期|日期|date|ticker|symbol)$/iu.test(name)?[i]:[])
   const meta=context.length&&el(box,'dl',d.ledger?'record source-meta':'record scalar-context')
   const dl=el(box,'dl',d.ledger?'record source-values':'record scalar-facts')
   record.forEach((v,i)=>{
    if(!i||d.ranking&&i===d.ranking.subject&&v===r.name)return
    const label=context.includes(i)
    const term=el(label?meta:dl,'div',i===d.column?'measured':'')
    el(term,'dt','hint',data.columns[i])
    el(term,'dd','',d.ledger?exact(v):v??'—')
   })
  }
 }

 function revise(next){
  const valid=clean(next)
  if(!valid)return
  layout=next===defaults?defaults:fit(valid)
  angle=layout===defaults?plan[0].id:'analysis'
  rows=layout
  if(!rows.some(line=>line.split(' | ').includes('where')))filter.draft=undefined
  expanded=false
  adjustSort()
  pairFirst=defaultPair
  original=false
  paint()
  record()
 }
 let moreViews=false
 function editor(){
  const labels={name:'名称',value:'数值',change:'较期初',spark:'走势',bar:'对比条',span:'区间位置',context:'记录摘要'}
  const used=new Set()
  const head=el(settings,'div','toolbar')
  const single=rows.length===1&&!rows[0].includes('|')
  settings.classList.toggle('single',single)
  if(!single)el(head,'strong','','视图与顺序')
  btn(head,'link','恢复建议',()=>{
   moreViews=false
   filter.rules=defaultsFilter
   threshold=firstRule
   shareGoal=''
   formula=''
   filter.draft=undefined
   if(adjustable){
    focusWindow(0,last)
    rangeOpen=preset
   }
   sortBy(initial)
   revise(defaults)
  },'reset')
  rows.forEach((line,i)=>{
   const parts=line.split(' | ')
   const stack=el(settings,'div','stack')
   const movers=rows.length>1&&el(stack,'div','movers')
   const move=direction=>{
    const next=rows.slice()
    next.splice(i+direction,0,...next.splice(i,1))
    revise(next)
   }
   if(movers)for(const k of [-1,1]){
    named(btn(movers,'square',k===-1?'↑':'↓',()=>move(k),'order-'+i+'-'+k),
     '第'+(i+1)+'行'+(k===-1?'上移':'下移')).disabled=i+k<0||i+k>=rows.length
   }
   const cells=el(stack,'div','cells')
   parts.forEach((part,j)=>{
    const [key,content]=part.split(': ')
    used.add(key)
    const section=el(cells,'div','cell')
    const update=next=>revise(rows.flatMap((row,t)=>t===i?next:[row]))
    const replace=word=>update([parts.map((v,t)=>t===j?word:v).filter(Boolean).join(' | ')].filter(Boolean))
    const tools=el(section,'div','toolbar')
    el(tools,'span','',names[key])
    if(parts.length===2&&!j&&rows.length<4){
     btn(tools,'link','拆行',()=>update(parts),'split-'+i)
    }else if(!j&&parts.length===1&&i&&rows[i-1].indexOf('|')<0){
     btn(tools,'link','与上行并排',()=>revise([...rows.slice(0,i-1),rows[i-1]+' | '+line,...rows.slice(i+1)]),'merge-'+i)
    }
    if(!single)named(btn(tools,'square','×',()=>replace(''),'remove-'+key),'移除'+names[key])
    if(key==='baseline'||key==='threshold'||key==='age'||key==='share'||key==='ratio'||key==='peaks'||key==='depth')return
    if(key==='matrix'){
     editMatrix(section,allColumns,columns(measures,part),replace,{el,btn,named,pick})
     return
    }
    if(!content)return
    const fields=content.split(' ')
    const chips=el(section,'div','chips')
    for(const field of availableFields){
     if(['name','value'].includes(field))continue
     const included=fields.includes(field)
     const alter=()=>replace(key+': '+(included?fields.filter(f=>f!==field):[...fields,field]).join(' '))
     btn(chips,'chip',labels[field],alter,'chip-'+key+'-'+field).setAttribute('aria-pressed',String(included))
    }
   })
  })
  const choices=available.filter(v=>!used.has(v))
  if(choices.length){
   const room=rows.findLastIndex(line=>!line.includes('|'))
   if(rows.length===4&&room<0)return
   const append=key=>{
    const word=key==='threshold'?threshold:key==='depth'?byDepth:key==='rank'||key==='series'?key+': name '+(temporal?'spark':'bar')+' value':key
    if(rows.length<4)revise([...rows,word])
    else revise(rows.map((line,i)=>i===room?line+' | '+word:line))
   }
   additions(settings,choices,initial,{el,btn,named,names,opened:moreViews,toggle:value=>{moreViews=value},append})
  }
 }
 function nativeChart(){
  const modes=chart&&document.querySelector('figure .comparison-switch')
  return modes&&modes.querySelectorAll('button').length===2?modes:null
 }
 // Cross the original chart boundary by observed label, never by the
 // offset of a brushed slice. A date explicitly chosen in the full chart
 // can leave that slice. Silent re-renders must not discard it.
 const sharedDate=chart&&temporal&&Array.isArray(data.labels)&&stamps.length===data.labels.length&&
  new Set(stamps).size===stamps.length&&stamps.every((t,i)=>t===data.labels[i])
 const dailySource=sharedDate&&stamps.length>1&&stamps.every(t=>/^\d{4}-\d\d-\d\d$/u.test(t))
 let syncSourceCalendar
 // A difference matrix contains derived columns, not the individual
 // subjects reconstructed from its detail. It can share dates only.
 const sharedNames=sharedDate&&!initial.pairedSource&&initial.series.length===data.series.length&&
  initial.series.every((s,i)=>s.name===data.series[i].name)
 const sendDate=()=>{
  if(!sharedDate||!original)return
  const svg=document.querySelector('svg.template-chart')
  svg?.dispatchEvent(new CustomEvent('sherlock-reading-date',{detail:selected().ticks[current]}))
  if(sharedNames)svg?.dispatchEvent(new CustomEvent('sherlock-reading-subject',{detail:initial.series[person].name}))
 }
 const acceptSubject=e=>{
  if(!sharedNames||!original||e.target!==document.querySelector('svg.template-chart'))return
  const i=initial.series.findIndex(s=>s.name===e.detail)
  if(i<0||i===person)return
  if(i===peer)peer=person
  person=i
  record()
 }
 const visitRow=i=>{
  let outside=false
  if(i<from||i>to){
   if(!setWindow(0,last))return
   outside=true
  }
  current=i-from
  clipped=undefined
  moved=outside?'在数据表中选中了区间外的日期，已显示全部时段。':''
  sendDate()
  if(!original||namedViews||sharedClock)paint()
  record()
 }
 const acceptDate=e=>{
  if(!sharedDate||!original||e.target!==document.querySelector('svg.template-chart'))return
  const pos=stamps.indexOf(e.detail)
  if(pos<0||pos===from+current)return
  if(pos<from||pos>to){
   if(!setWindow(0,last))return
   syncSourceCalendar=undefined
   moved='在全期图中选中了区间外的日期，已显示全部时段。'
  }
  current=pos-from
  clipped=undefined
  // The pointer can cross many days in one gesture. Do not rebuild
  // the toolbar, lose keyboard focus or reset the matrix on each point.
  if(syncSourceCalendar)syncSourceCalendar()
  else if(dailySource||namedViews&&layout===defaults)paint()
  save()
 }
 // Use the stable source key, never the current DOM offset. Sorting the
 // table must not change the selected entity. A search intentionally
 // hiding a record remains in place until the reader changes it.
 // Flat matrices have one label per original row. Require a one-to-one,
 // exact key match before linking selection across the two renderers.
 const matrixKey=initial.ranking?.subject??0
 const sharedMatrix=!temporal&&!chart&&!initial.record&&allColumns.length>1&&
  initial.series.length===data.rows?.length&&initial.series.every((r,i)=>
    r.name===data.rows[i][matrixKey]&&r.name.trim()===r.name)&&
  new Set(initial.series.map(r=>r.name)).size===initial.series.length
 const table=(initial.record||clock||downloads||initial.ledger||sharedMatrix)&&document.querySelector('.market-table-wrap table')
 const sharedLedger=table&&initial.ledger
 if((sharedLedger||downloads&&table)&&table.tBodies[0]){
  // Add visual punctuation only. Text, clipboard values, search
  // filters, selection keys and sort values stay at source precision.
  const records=[...table.querySelectorAll('tbody tr')]
  for(let i=1;i<data.columns.length;i++){
   if(!downloads&&!/[（(]元[）)]$/u.test(data.columns[i]))continue
   const values=records.map(r=>r.cells[i]).filter(c=>c&&!c.childElementCount&&/^-?\d+(?:\.\d{1,2})?$/u.test(c.textContent))
   if(!values.some(c=>/\d{5}/u.test(c.textContent)))continue
   const digits=Math.max(...values.map(c=>c.textContent.split('.')[1]?.length||0))
   for(const cell of values){
    const [whole,part]=cell.textContent.split('.')
    const pieces=whole.split(/(?<=\d)(?=(?:\d{3})+$)/u)
    const pad=digits-(part?.length||0)
    cell.replaceChildren(pieces.shift())
    for(const piece of pieces){
     const span=document.createElement('span')
     span.className='filing-triad'
     span.textContent=piece
     cell.append(span)
    }
    if(part)cell.append('.'+part)
    if(pad)cell.dataset.filingPad=(part?'':'.')+'0'.repeat(pad)
   }
  }
  // Only the source ledger knows which field is the reporting period.
  // The table reader also handles plain tables with a leading date.
  if(sharedLedger)table.dataset.readingPeriod=String(sharedLedger.when)
 }
 const sharedClock=table&&(clock&&data.exploration?.clock===0||downloads)&&stamps.length===data.rows?.length&&
   stamps.every((t,i)=>t===data.rows[i][0])
 const field=sharedClock?0:sharedMatrix?matrixKey:data.exploration?.identity
 const sourceIndex=sharedLedger?sharedLedger.members:sharedClock?new Map(stamps.map((t,i)=>[t,i])):
  table&&Number.isInteger(field)&&initial.series.length===data.rows?.length?
   new Map(initial.series.map((s,i)=>[sharedMatrix?s.name:String(s.key),i])):null
 const indexInSource=row=>sharedLedger?
  sourceIndex.get(row.cells[0]?.textContent.trim())?.get(row.cells[sharedLedger.when]?.textContent.trim()):
  sourceIndex?.get(row.cells[field]?.textContent.trim())
 // Reveal a linked key in the actual sorted and filtered table, without
 // clearing the search or assuming the first page still contains it.
 function revealSourceRow(target){
  if(!target.hidden)return true
  const size=document.querySelector('.terminal-table-pagination select[aria-label="每页显示数量"]')
  const page=document.querySelector('.terminal-table-pagination select[aria-label="表格页码"]')
  if(!page||!(Number(size?.value)>0))return false
  const query=document.querySelector('[data-market-search]')?.value.trim().toLocaleLowerCase()
  const matches=[...table.querySelectorAll('tbody tr')].filter(row=>!query||
    row.textContent.toLocaleLowerCase().includes(query)||[...row.cells].some(c=>c.dataset.shortNumber?.includes(query)))
  const index=matches.indexOf(target)
  if(index<0)return false
  const at=Math.floor(index/Number(size.value))
  if(!page.options[at]||page.selectedIndex===at)return false
  page.selectedIndex=at
  page.dispatchEvent(new Event('change',{bubbles:true}))
  return !target.hidden
 }
 function selectSource(){
  if(!sourceIndex||!original)return
  const index=sharedLedger?sourcePosition(person):sharedClock?from+current:person
  const target=index===undefined?null:[...table.querySelectorAll('tbody tr')].find(row=>indexInSource(row)===index)
  controls.querySelector('.clock-hidden')?.remove()
  controls.hidden=!controls.childElementCount
  if(!target||!revealSourceRow(target)){
   if(sharedLedger||(sharedClock||sharedMatrix)&&document.querySelector('[data-market-search]')?.value.trim()){
    const message=sharedLedger||sharedMatrix?(!target?'所选对象缺少该期记录':'搜索结果未包含所选记录'):'搜索结果未包含所选时刻'
    const note=el(controls,'span','hint clock-hidden',message)
    note.setAttribute('role','status')
    controls.hidden=false
   }
   return
  }
  if(target.getAttribute('aria-selected')!=='true')target.click()
  const pane=table.closest('.market-table-wrap')
  const bounds=pane.getBoundingClientRect(),rect=target.getBoundingClientRect()
  const start=bounds.top+(table.tHead?.offsetHeight||0)
  if(rect.top<start)pane.scrollTop+=rect.top-start
  else if(rect.bottom>bounds.bottom)pane.scrollTop+=rect.bottom-bounds.bottom
 }
 const acceptSource=e=>{
  if(!original||!sourceIndex)return
  const row=e.target.closest('tbody tr:not([hidden])')
  if(!row||row.closest('table')!==table)return
  const i=indexInSource(row)
  if(sharedLedger){
   if(i===undefined||i===sourcePosition(person))return
   const source=data.rows[i]
   const owner=selected().series.findIndex(s=>s.name===source[0])
   const period=stamps.indexOf(String(source[sharedLedger.when]))
   if(owner<0||period<0)return
   if(owner===peer)peer=person
   person=owner
   controls.querySelector('.clock-hidden')?.remove()
   controls.hidden=!controls.childElementCount
   visitRow(period)
   return
  }
  if(sharedClock){
   if(i!==undefined&&i!==from+current)visitRow(i)
   return
  }
  if(i===undefined||i===person)return
  if(i===peer)peer=person
  person=i
  record()
 }
 if(sourceIndex){
  table.addEventListener('click',acceptSource)
  table.addEventListener('focusin',acceptSource)
  if(sharedClock||sharedLedger||sharedMatrix){
   // Run after the native table has applied its sort, page size or text
   // filter. Preserve explicit page navigation until a row is chosen.
   const resync=()=>{if(original)queueMicrotask(selectSource)}
   table.tHead?.addEventListener('click',resync)
   document.querySelector('[data-market-search]')?.addEventListener('input',resync)
   document.addEventListener('change',e=>{
    if(e.target.matches('.terminal-table-pagination select[aria-label="每页显示数量"]'))resync()
   })
  }
 }
 function syncMode(){
  const native=nativeChart()
  if(!native)return
  const option=native.querySelectorAll('button')[grid?1:0]
  if(option&&option.getAttribute('aria-pressed')!=='true')option.click()
 }
 function switchReading(id){
  editing=false
  if(id==='original'||id==='original-matrix'){
   original=true
   grid=id==='original-matrix'
   sendDate()
   syncMode()
  }else{
   original=false
   const choice=choices().find(item=>item.id===id)
   angle=choice?.id||'analysis'
   rows=choice?.rows||layout
   adjustSort()
  }
  paint()
  record()
 }
 // Measure the actual tab group, including custom names and the active
 // typeface. A second line of dates is better than losing readable labels.
 function fitToolbar(){
  const first=toggles.firstElementChild,last=toggles.lastElementChild
  if(!first||!last)return
  const wraps=()=>last.offsetTop>=first.offsetTop+first.offsetHeight
  const stacked=()=>!controls.hidden&&controls.offsetTop>=toggles.offsetTop+toggles.offsetHeight
  // Keep the whole date group together. Abbreviations only pay for
  // themselves when they remove a line and still identify each view.
  const names=Array.from(toggles.querySelectorAll('.mode'),b=>b.dataset.short||b.dataset.brief||b.textContent)
  const distinct=new Set(names).size===names.length
  const fit=()=>{
   if(!top.clientWidth)return
   toggles.style.removeProperty('column-gap')
   delete top.dataset.fit
   delete top.dataset.stacked
   if(wraps()){
    top.dataset.fit='compact'
    if(distinct&&wraps())top.dataset.fit='brief'
   }else if((top.clientWidth>=346||controls.querySelector(':scope > .source-period:only-child'))&&stacked()){
    top.dataset.fit='compact'
    if(distinct&&stacked())top.dataset.fit='brief'
    if(stacked()||wraps())delete top.dataset.fit
   }
   top.toggleAttribute('data-stacked',stacked())
   // Use spare room within the tab group, without taking space from
   // dates or changing which labels fit. Leave room for the settings
   // separator in the full toolbar. Compact settings have no separator.
   if(names.length<2||wraps())return
   const padding=parseFloat(getComputedStyle(first).paddingInlineEnd)
   const goal=16-2*padding,current=parseFloat(getComputedStyle(toggles).columnGap)
   if(goal<=current)return
   const width=Array.from(toggles.children).reduce((sum,b)=>sum+b.getBoundingClientRect().width,0)
   const reserve=Math.ceil(parseFloat(getComputedStyle(last).marginInlineStart)||0)
   const gap=Math.min(goal,Math.floor((toggles.getBoundingClientRect().width-width-reserve)/names.length))
   if(gap>current)toggles.style.columnGap=gap+'px'
  }
  fit()
  onResize(toggles,fit)
 }
 function toolbar(d){
  const native=nativeChart()
  syncSourceCalendar=undefined
  document.body.toggleAttribute('data-reading-calendar',original&&dailySource)
  // Preserve the original comparison implementation and its keyboard
  // navigation. Give it a single, shared set of mode controls.
  document.body.toggleAttribute('data-reading-integrated',!!native)
  if(native&&original&&namedViews&&layout===defaults&&namedViews.includes('raw'))syncMode()
  if(native)grid=native.querySelector('button:last-child')?.getAttribute('aria-pressed')==='true'
  // The original comparison already provides the annual curves with
  // synchronized dates and source precision. Offer a second trace only
  // for a clipped window, where the original still covers all dates.
  const sharedTrace=plan[0].coordinated&&plan.some(v=>v.id==='angle-trace')
  const annualCompare=primary==='endpoints'||primary==='baseline'
  const useOriginal=((paired&&['scatter','peaks'].includes(primary))||primary==='threshold'||annualCompare||sharedTrace)&&native&&!sliced()&&layout===defaults&&angle!=='angle-trace'
  const options=choices().filter(v=>(!useOriginal||v.id!=='angle-trace')&&(!v.secondary||v.id===restoredView))
  const originalLabel=annualCompare&&native?'年度走势':useOriginal?(d.ticks.every(t=>/^\d{4}$/u.test(t))?'年度走势':'逐期走势'):native?'图表':'原图'
  const originalViews=[{id:'original',label:chart?originalLabel:'原表'}]
  if(native)originalViews.push({id:'original-matrix',label:['peaks','threshold','endpoints','baseline'].includes(primary)?sliced()?'原数':'逐年原数':'矩阵'})
  const requested=layout===defaults&&namedViews
  // Raw annual data uses the linked source matrix. Drop guessed views
  // only when the entire named list can be represented by this renderer.
  let list=model.reading.first==='original'?[...originalViews,...options]:[...options,...originalViews]
  if(requested){
   list=plan.slice()
   const pos=requested.indexOf('raw')
   if(pos>=0)list.splice(pos,0,{id:native?'original-matrix':'original',label:chart&&!native?'原图':'原数'})
  }
  if(tape&&layout===defaults)list=list.filter(item=>!['angle-matrix','angle-order'].includes(item.id))
  const currentKey=original?native&&grid?'original-matrix':'original':angle
  toggles.setAttribute('role','group')
  toggles.setAttribute('aria-label','查看方式')
  for(const item of list){
   // Keep the three tabs the same width when a missing endpoint forces
   // a shorter comparison. The source chart and matrix cover all years.
   const full=sliced()&&item.id.startsWith('original')
   const fullYear=full&&!requested&&native&&layout===defaults&&
    (annualCompare||endpointMode()&&angle==='angle-slope')
   const suffix=full&&!fullYear?' · 全期':''
   const label=fullYear?(item.id==='original'?'全期走势':'全期原数'):item.label
   const b=btn(toggles,'mode',label,()=>switchReading(item.id),item.id)
   // Keep the full name in the accessibility tree and on hover. Only
   // abbreviate the visible label in a crowded group of adjacent views.
   if(!suffix){
    const short={
     '双指标走势':'双图','汇率走势':'走势','涨跌排名':'排名','逐日明细':'明细','预算合计':'预算','逐笔折合':'折合','当期排名':'排名',
     '下载对比':'对比','每日走势':'走势','指标排名':'排名','与参照相比':'参照',
     '全体差距':'差距','两两对照':'对照','年度对比':'对比','下载排序':'排序','累计份额':'份额','年度对照':'对照','逐年差距':'差距','年度走势':'走势','逐年色阶':'色阶','逐期走势':'走势',
     '涨跌排行':'涨跌','双基准排名':'双基准','报价对照':'报价','逐时预报':'逐时','仓库对照':'对照','星标与下载':'排名',
     '指标关系':'散点','逐列比较':'多列','排名对照':list.some(v=>v.label==='排名')?'对照':'排名','指标比值':'比值','累计占比':'占比','推送时间':'推送',
     '区间位置':'位置','色阶与排名':'排名','走势对照':'走势','匹配时段':'时段','逐时对照':'逐时',
     '单项走势':'单项','走势与极值':'极值','两项差值':'差值','首末变化':'首末','地点差值':'差值','震中分布':'地图','事件分布':'事件','震级与深度':'散点',
     '分层震级':'分层','同期散点':'散点','指标对照':'对照','相对变动':'变动'
    }
    if(fullYear&&!annualCompare){
     b.dataset.brief=item.id==='original'?'全期图':'全期表'
     named(b,label)
    }else if(short[item.label]&&short[item.label]!==item.label){
     b.dataset.brief=short[item.label]
     named(b,item.label)
    }
   }
   if(!requested&&primary==='threshold'&&layout===defaults){
    const short={analysis:'首年',original:'走势','original-matrix':'原数','angle-trace':'走势'}
    if(short[item.id]){b.dataset.short=short[item.id];named(b,item.label+suffix)}
   }
   if(!requested&&annualCompare&&layout===defaults){
    const short={analysis:primary==='baseline'?'基年':'首末',original:sliced()?'全期图':'走势','original-matrix':sliced()?'全期表':'原数'}
    if(short[item.id]){b.dataset.short=short[item.id];named(b,label+suffix)}
   }
   if(!requested&&primary==='peaks'&&layout===defaults){
    const short={analysis:'极值',original:sliced()?'全期图':'走势','original-matrix':sliced()?'全期表':'原数','angle-pair':'差距','angle-trace':'走势'}
    if(short[item.id]){b.dataset.short=short[item.id];named(b,item.label+suffix)}
   }
   if(suffix){
    el(b,'span','scope-name',suffix)
    named(b,item.label+suffix)
   }
   b.setAttribute('aria-pressed',String(currentKey===item.id))
  }
  const edit=btn(toggles,'link','',()=>{
   editing=!editing
   moreViews=false
   original=false
   paint()
   record()
  },'edit')
  const icon=vec(edit,'svg',{viewBox:'0 0 18 18','aria-hidden':'true',fill:'none',stroke:'currentColor','stroke-width':1.6,'stroke-linecap':'round'})
  vec(icon,'path',{d:editing?'M3 9l4 4 8-9':'M2 5h4m4 0h6M2 13h7m4 0h3M7 3v4m5 4v4'})
  const description=editing?'完成':'调整视图'
  el(edit,'span','',description)
  named(edit,editing?'完成调整':'调整视图、列和排列顺序')
  edit.setAttribute('aria-expanded',String(editing))
  const period=packageWindow||namedViews&&d.record&&data.exploration?.through&&data.asOf&&!data.asOf.includes(' · npm ')
  if(period)el(controls,'span','source-period',data.asOf)
  if(original){
   if(sharedClock||dailySource||requested&&native&&sharedDate)dateTools(d,true)
   return
  }
  if(showTape()){
   const date=data.rows[person][7].slice(0,10)
   const stamp=el(controls,'time','qt-time',date)
   stamp.dateTime=date
   stamp.title=data.asOf
   return
  }
  // A condition already identifies all of its operands. A second selector
  // here would change a hidden sorting metric, not the displayed tests.
  const onlyRules=rows.length===1&&rows[0]==='where'&&!mapped&&filter.rules&&!filter.draft
  if(onlyRules&&!temporal)return
  if(depthMapAlone())return mapControls()
  const showMetric=!(onlyRules&&clock)&&!(rows.length===1&&['age','order','ratio','depth'].includes(kind(rows[0])))
  if(shareOnly()){
   if(countFields.length>1){
    const items=countFields.map(m=>m.name)
    pick(controls,items,countFields.indexOf(fieldForShare(d)),'累计指标',i=>{
     const next=measures.indexOf(countFields[i])
     if(next===axis)axis=active
     active=next
     choose(person)
    },'measure')
   }
  }else if(tableView()){
   const date=data.columns.findIndex(s=>/^交易日(?:期)?$/u.test(s)),day=data.rows[0]?.[date]
   if(date>=0&&/^\d{4}-\d\d-\d\d$/u.test(day)&&data.rows.every(r=>r[date]===day)){
    if(!period)el(controls,'span','source-period',day)
   }else if(d.record?.quote&&visibleColumns().every(({m})=>m.unit==='元')){
    el(controls,'span','hint price-unit','单位 元')
   }else el(controls,'span','hint','点列名排序')
  }else if(rows.length===1&&rows[0]==='growth'){
   dateTools(d,true)
   return
  }else if(rows.length===1&&['ledger','trends'].includes(rows[0])){
   if(d.ticks.length<=10&&d.ticks.every(t=>/^\d{4}$/u.test(t))){
    // A trailing year on its own line looks like a different filter.
    // Keep a single group on the right. At the point where the years
    // stop fitting, reuse the regular stepper and preserve keyboard focus.
    const dates=el(controls,'div','ledger-years')
    dates.setAttribute('role','group')
    dates.setAttribute('aria-label','切换年份')
    d.ticks.forEach((t,j)=>{
     const b=btn(dates,'',t,()=>choose(person,j),'year-'+j)
     b.setAttribute('aria-pressed',String(j===current))
     b.onkeydown=navigate
    })
    const fit=()=>{
     const compact=top.clientWidth<d.ticks.length*34-2
     if(compact===dates.hidden)return
     const stepper=controls.querySelector('.time-tools')
     const focused=controls.contains(root.activeElement)
     dates.hidden=compact
     if(compact)dateTools(d,true)
     else stepper?.remove()
     if(focused)(compact?controls.querySelector('[data-key="date"]'):dates.children[current])?.focus({preventScroll:true})
    }
    fit()
    onResize(top,fit)
    return
   }
  }else if(showMetric&&measures.length>1){
   const items=measures.map(a=>a.name+(a.unit?' ('+a.unit+')':''))
   const change=i=>{if(i===axis)axis=active;active=i;choose(person,current)}
   const field=pick(controls,items,active,'对比指标',change,'measure')
   if(clock){
    field.classList.add('forecast-metric')
    field.title=items[active]
   }
  }else if(!period&&showMetric&&d.name&&!downloads&&!clock&&(!temporal||!chart))el(controls,'strong','metric',d.name)
  if(endpointMode()){
   const group=el(controls,'div','end-tools')
   group.setAttribute('role','group')
   group.setAttribute('aria-label','首末比较年份')
   if(adjustable){
    pick(group,stamps.slice(0,to),from,'起始年份',i=>changeWindow(i,to),'end-from')
    el(group,'span','hint','至')
    pick(group,stamps.slice(from+1),to-from-1,'结束年份',i=>changeWindow(from,from+i+1),'end-to')
    const reset=named(btn(group,'link','重置',()=>changeWindow(0,last),'date-clear'),'重置年份至 '+stamps[0]+'–'+stamps[last])
    reset.disabled=!sliced()
   }else el(group,'span','hint',stamps[0]+' 至 '+stamps[last])
  }else if(temporal)dateTools(d)
 }
 function endpointMode(){return !original&&rows.length===1&&kind(rows[0])==='endpoints'}
 function dateTools(d,sourceOnly=false){
  const timing=el(controls,'div','time-tools')
  timing.setAttribute('role','group')
  timing.setAttribute('aria-label',(clock?'选择预报时刻':'选择日期')+(adjustable&&!sourceOnly?'和范围':''))
  const dates=el(timing,'div','dates')
  const prev=named(btn(dates,'square','‹',()=>choose(person,current-1),'prev'),clock?'上一小时':'上一期')
  prev.disabled=!current
  const picker=pick(dates,d.ticks,current,clock?'预报有效时刻（'+d.zone+'）':'查看日期',j=>choose(person,j),'date')
  if(!clock&&d.ticks.every(t=>/^\d{4}-\d\d-\d\d$/u.test(t))){
   picker.classList.add('iso-date')
   picker.title='选择日期 · '+d.ticks[current]
  }
  if(clock&&d.ticks.every(t=>/^\d{4}-\d\d-\d\d \d\d:00$/u.test(t))){
   // Hourly ranges can span New Year's Eve. Keep the date and hour
   // together, with the year and zone still explicit in the accessible text.
   picker.classList.add('hour-date')
   const labels=d.ticks.map(t=>t.slice(5,13)+'时')
   const field=controls.querySelector('.forecast-metric')
   let brief
   const fit=()=>{
    const width=top.clientWidth
    const mode=field?(width<294?2:width<=455?1:0):width<256?1:0
    if(mode===brief)return
    brief=mode
    const small=mode>0
    if(field)Array.from(field.options).forEach((o,i)=>{
     const name=measures[i].name
     o.label=!small?o.textContent:name==='下一小时降水量'?(mode===2?'雨量':'下小时雨量'):name
     o.setAttribute('aria-label',o.textContent)
    })
    Array.from(picker.options).forEach((o,j)=>{
     const prefix=d.zone==='北京时间'?'北京':d.zone
     o.label=small?labels[j]:d.city?prefix+' '+d.ticks[j].slice(5):d.ticks[j]
     o.setAttribute('aria-label',d.city?d.zone+' '+d.ticks[j]+' · '+d.city.name+' '+d.city.ticks[j]:d.ticks[j])
    })
    picker.title=d.ticks[current]+' · '+d.zone+(d.city?' · '+d.city.name+' '+d.city.ticks[current]:'')
   }
   fit()
   onResize(top,fit)
  }
  const next=named(btn(dates,'square','›',()=>choose(person,current+1),'next'),clock?'下一小时':'下一期')
  next.disabled=current===d.ticks.length-1
  let reset
  // Keep the date picker fixed while stepping away from the default.
  if(!(rows.length===1&&kind(rows[0])==='peaks')&&d.ticks.length>1){
   const atDefault=current===tickDefault(d)
   const resetLabel=clock?'首时刻':downloads||joined?sliced()?'末尾':'最新':'末期'
   reset=btn(timing,'link',resetLabel,()=>{
    if(current!==tickDefault(d))choose(person,tickDefault(d))
   },'latest')
   if(clock)reset.classList.add('start-label')
   named(reset,resetLabel+' · '+d.ticks[tickDefault(d)])
   if(atDefault){reset.setAttribute('aria-disabled','true');reset.tabIndex=-1}
  }
  if(dailySource&&sourceOnly)syncSourceCalendar=()=>{
   picker.selectedIndex=current
   picker.title='选择日期 · '+d.ticks[current]
   prev.disabled=!current
   next.disabled=current===d.ticks.length-1
   if(!reset)return
   if(current===tickDefault(d)){reset.setAttribute('aria-disabled','true');reset.tabIndex=-1}
   else{reset.removeAttribute('aria-disabled');reset.removeAttribute('tabindex')}
  }
  if(adjustable&&!sourceOnly){
   const range=btn(timing,'period-toggle','区间',()=>{rangeOpen=!rangeOpen;paint();record()},'date-range')
   named(range,(rangeOpen?'收起':'调整')+'研读区间，'+stamps[from]+' 至 '+stamps[to]+'，共 '+(to-from+1)+' 期')
   range.setAttribute('aria-expanded',String(rangeOpen))
   range.toggleAttribute('data-sliced',sliced())
  }
 }
 // Keep links in the light DOM so the host can check scheme, trusted
 // activation and target on the original, already validated table.
 const sourceLink=(slot,i,key,caption,registry=false,compact)=>{
  const d=selected(),col=registry?d.record?.registry?.column:0
  const href=registry?'https://www.npmjs.com/package/'+data.rows[i][col]:data.rowLinks?.[i]
  if(!d.record?.link||!Number.isInteger(col)||typeof href!=='string')return
  const src=[...document.querySelectorAll('.market-table-wrap tbody td:nth-child('+(col+1)+') a[href]')].find(a=>a.getAttribute('href')===href)
  if(!src)return
  const anchor=src.cloneNode(false)
  if(compact&&caption){
   // Keep the link glyph and its target on narrow cards. Shorten
   // owner/repo only if the slug is unique across this comparison.
   anchor.style.display='flex'
   anchor.style.gap='3px'
   const label=el(anchor,'span','',caption)
   label.style.cssText='min-width:0;overflow:hidden;text-overflow:ellipsis'
   const external=el(anchor,'span','','↗')
   external.setAttribute('aria-hidden','true')
   external.style.flex='none'
   if(compact!==caption)onResize(anchor,()=>{
    label.textContent=caption
    // scrollWidth rounds to whole pixels, but an ellipsis appears
    // even for fractional overflow after the board font has loaded.
    const range=document.createRange()
    range.selectNodeContents(label)
    const available=anchor.getBoundingClientRect().width-external.getBoundingClientRect().width-3
    if(range.getBoundingClientRect().width>available-.5)label.textContent=compact
   })
  }else anchor.textContent=(caption||d.record.link)+' ↗'
  anchor.slot='source-link-'+key
  if(caption)anchor.title=caption
  anchor.setAttribute('aria-label',registry?'打开 npm 包 '+data.rows[i][col]:'打开'+d.series[i].name+'的'+d.record.link)
  node.append(anchor)
  el(slot,'slot').name=anchor.slot
  return true
 }
 function paint(){
  layouts.clear()
  resize?.disconnect()
  const key=root.activeElement?.dataset.key
  const scrollers='.matrix,.record-list,.column-scroll,.predicate-matches,.ratio-list,.rain-table,.fixing-scroll'
  const oldScroll=[...root.querySelectorAll(scrollers)].map(el=>[el.scrollLeft,el.scrollTop])
  const guideOpen=root.querySelector('.column-guide')?.open
  const auditOpen=root.querySelector('.predicate-guide')?.open
  const ledgerOpen=root.querySelector('.ledger-audit')?.open
  const expandedDetail=['.matched-raw','.fx-formula','.earth-guide'].filter(s=>root.querySelector(s)?.open)
  for(const box of [settings,controls,toggles,timeRange,body])box.replaceChildren()
  node.replaceChildren()
  const d=selected()
  if(!original&&shareOnly()&&(!namedViews||rows[0].includes('inspect'))){
   const token=rows[0].split(' | ').find(key=>kind(key)==='share')
   const point=coverage(fieldForShare(d),shareGoal||token.split(': ')[1]||'1')
   person=point.ranked[(point.cutoff??1)-1].i
  }
  // A selection from another, unfiltered view stays authoritative.
  if(depthMapAlone()&&!depthBand.indices.includes(person))depthBand=layers[0]
  if(timeMap()&&hours.indices.length&&!hours.indices.includes(person))hours.reset()
  toolbar(d)
  settings.hidden=!editing
  body.classList.remove('rank-board','quote-rank','rank-extremes')
  body.hidden=original
  controls.hidden=!controls.childElementCount
  fitToolbar()
  document.body.toggleAttribute('data-reading-active',!original)
  if(original)selectSource()
  if(!original&&showTape()){
   tapeView(body,{data,person,el,btn,named,choose,quoteTone,quoteNumber,order:tapeOrder,
    sort:value=>{tapeOrder=value;paint();record()}})
  }else if(!original){
   if(editing)editor()
   const s=stats(d,current)
   let visible=rows
   if(byTask()&&!editing){
    const bar=el(body,'div','perspectives')
    bar.setAttribute('role','group')
    bar.setAttribute('aria-label','查看角度')
    for(const pair of [defaultPair,!defaultPair]){
     const show=()=>{pairFirst=pair;paint();record()}
     const name=pair?'两项差距':rows.some(r=>r.includes('turn'))?'走势与极值':'单项走势'
     btn(bar,'',name,show,pair?'view-pair':'view-trace').setAttribute('aria-pressed',String(pairFirst===pair))
    }
    visible=rows.filter(line=>(line==='pair')===pairFirst)
   }
   const kinds=visible.flatMap(line=>line.split(' | ').map(kind))
   const daily=downloads&&layout===defaults&&visible.length===1&&visible[0]==='rank: name spark value'
   if(d.rate&&!kinds.some(k=>k==='ledger'||k==='pair'||k==='growth'||k==='trends'))
    el(body,'div','rate-basis',d.name+' = '+d.rate.profit+' ÷ '+d.rate.label+' × 100%')
   const peaks=!editing&&model.reading.together!==true&&layout===defaults&&!clock&&kinds.length===2&&kinds.includes('focus')&&kinds.includes('turn')
   if(peaks)visible=['focus']
   const fixingOrder=!editing&&layout===defaults&&plan.some(p=>p.fixingOrder&&p.id===angle)
   const monthGrid=months&&kinds.length===1&&kinds[0]==='heat'
   const rankedDates=!editing&&layout===defaults&&plan.some(p=>p.rankedDates&&p.id===angle)
   const level=(n,unit,signed)=>joined&&unit==='%'&&finite(n)?
    (n>0?'+':'')+(n===0?'0':n.toFixed(4))+'%':withUnit(n,unit,signed)
   const observation={node,onResize,el,btn,named,pick,vec,fmt,ledgerNumber,withUnit:level,pigment,plotTone,scale,choose,navigate,
    fixing:sharedNames&&joined?{...joined,index:from+current,names:fxNames,expenses:model.reading.expenses}:undefined,
    mini,fullTrace,traceFocus:!sliced()&&!rangeOpen?(all,index)=>{
     fullTrace=all
     if(index!==undefined)choose(person,index)
     else paint()
    }:undefined,
    d,s,measures,active,current,person,data,bins,axis,setAxis,sourceLink,sourceRow,exact,hasInspect:kinds.includes('inspect'),
    // Keep local controls with their data in a split view. Only promote
    // controls affecting the entire active reading to the top right.
    primaryTools:kinds.length===1&&!controls.childElementCount?controls:null}
   const locations=(slot,result)=>drawPlaces(slot,observation,land,{
    result,pacific,toggle:()=>{pacific=!pacific;paint();record()},
    ...(timeMap()?{hours,selectHours:(index,focus)=>{
     if(index===undefined){
      moved=''
      follow=false
      paint()
      record()
      live.textContent='所选时段内无记录'
     }else choose(index)
     if(focus!==undefined){
      const target=root.querySelector('[data-key="hour-'+focus+'"]')
      if(target){
       const rail=target.closest('.hour-scroll')
       if(rail&&rail.scrollWidth>rail.clientWidth)rail.scrollLeft+=target.getBoundingClientRect().left-rail.getBoundingClientRect().left-rail.clientWidth/2
       target.focus({preventScroll:true})
      }
     }
    }}:{}),
    ...(depthMapAlone()?{band:depthBand,groupAt,catalogue,...(bounded?{ceiling,strict}:{})}:{}),
    detail:observation.hasInspect?undefined:aside=>draw(aside,'inspect',depthMapAlone()?
     {...observation,subset:depthBand.indices,groupAt}:timeMap()?{...observation,subset:hours.indices,occurrence:true}:observation)
   })
   if(observations&&data.asOf&&!controls.querySelector('.source-period')){
    const stamp=el(body,'div','instrument-time')
    observation.stamp=stamp
    if(d.record?.quote&&/\d{4}-\d\d-\d\d /u.test(data.asOf)){
     stamp.classList.add('quote-time')
     const head=data.asOf.match(/^.*?\d{4}-\d\d-\d\d /u)[0]
     el(stamp,'span','',head)
     const tail=data.asOf.slice(head.length)
     const span=el(stamp,'span')
     const clocks=tail.match(/^([0-9:]{8}(?:–[0-9:]{8})?)(（北京时间）)$/u)
     if(clocks){
      stamp.title=data.asOf
      el(span,'span','quote-clocks',clocks[1])
      span.append(clocks[2])
     }else span.textContent=tail
    }else if(d.record?.registry&&data.asOf.includes(' · npm ')){
     const [git,registry]=data.asOf.split(' · npm ')
     el(stamp,'span','',git+' · ')
     el(stamp,'span','','npm '+registry)
    }else if(clock&&data.asOf.includes(' · ')&&/\d{4}-\d\d-\d\d \d\d:\d\d$/u.test(data.asOf)){
     const mark=data.asOf.lastIndexOf(' · ')
     const label=data.asOf.slice(0,mark)
     const split=label.lastIndexOf(' · 发布')
     if(split>0){
      el(stamp,'span','',label.slice(0,split))
      el(stamp,'span','stamp-sep',' · ')
     }
     const issue=el(stamp,'span','publication')
     const segments=data.asOf.slice(mark+3).split('；')
     const times=segments.map(s=>/\d{4}-\d\d-\d\d \d\d:\d\d$/u.exec(s))
     const day=times[0]?.[0].slice(0,10)
     const shared=segments.length>1&&day&&times.every(t=>t?.index&&t[0].startsWith(day))
     const head=el(issue,'span','publication-head',split>0?label.slice(split+3):label)
     // All forecast sites share a zone. Fold only identical publication
     // days. Copying the line still includes each complete timestamp.
     if(shared){
      issue.dataset.sharedDay=day
      const common=el(head,'span','issue-day')
      common.dataset.day=day
      common.setAttribute('aria-hidden','true')
      stamp.title=data.asOf
     }
     el(issue,'span','stamp-sep',' · ')
     const cities=shared?el(issue,'span','issue-sites'):issue
     segments.forEach((segment,i)=>{
      const end=i+1<segments.length?'；':''
      const time=times[i]
      if(!time){el(issue,'span','',segment+end);return}
      const source=time.index?el(cities,'span',shared?'issue-site':'',segment.slice(0,time.index)):issue
      const at=el(source,'span','published-at')
      if(shared)el(at,'span','stamp-sep',time[0].slice(0,11))
      at.append(shared?time[0].slice(11):time[0]+end)
      if(shared&&end)el(source,'span','stamp-sep',end)
     })
    }else if(clock&&data.asOf.includes('；')){
     for(const part of data.asOf.split(/(?<=；)/u))el(stamp,'span','',part)
    }else stamp.textContent=data.asOf
   }
   if(moved)el(body,'div','hint',moved).setAttribute('role','status')
   if(rangeOpen&&!endpointMode())drawBrush(timeRange,{source:full[active],person,from,to,change:changeWindow,
    el,vec,btn,pick,pigment,withUnit,differenceUnit:s.differenceUnit,compact:rows.length===1&&kind(rows[0])==='peaks',normalized:anchored&&sliced()})
   else if(sliced()&&!endpointMode()){
    const hint=el(timeRange,'div','period-reset')
    el(hint,'span','hint',stamps[from]+' 至 '+stamps[to]+(anchored?' · 基准 '+stamps[0]:''))
    btn(hint,'link','全部时段',()=>changeWindow(0,last),'date-clear')
   }
   // Keep the headline and its ranking together. On wide cards they
   // can share a row. Do not restructure the reader's custom layout.
   // Keep three independently editable readings in the saved layout.
   // A default annual ranking can line them up above the same cursor.
   const annualRank=!editing&&layout===defaults&&annualRanking(visible)
   const span=annualRank?annualRankSpan(d):undefined
   const extremes=annualRank&&s.ranked.length>=2
   if(span?.insufficient)visible=[visible[2]]
   if(extremes){
    visible=['lead | low | gap',visible[2]]
    body.classList.add('rank-extremes')
   }
   const rankLayout=temporal?visible[0]?.endsWith(' | gap')&&visible[1]==='rank: name spark value'&&s.people.length>=3:
    /^rank: (?:name bar value|name value bar)$/u.test(visible[1])
   const compactRank=extremes||rankLayout&&!editing&&model.reading.together!==true&&layout===defaults&&
    visible.length===2&&/^(?:lead|low)(?: \| gap)?$/u.test(visible[0])&&s.ranked.length>=2
   if(compactRank){
    body.classList.add('rank-board')
    rankScale(d,s)
   }
   // Align the value column across years. Never round a small figure
   // into zero or infer decimal places beyond the supported precision.
   if(temporal&&d.ticks.every(t=>/^\d{4}$/u.test(t))&&/^(?:%|(?:百万|千万|万|亿|万亿)?元)$/u.test(s.unit)&&
      visible.some(line=>/^(?:rank|series): /u.test(line))){
    const levels=s.ranked.map(p=>p.level)
    if(levels.length&&levels.every(v=>Number(v.toFixed(4))===v)){
     const digits=levels.reduce((n,v)=>Math.max(n,String(v).split('.')[1]?.length??0),s.unit==='%'?0:2)
     s.formatValue=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:4}).format
    }else if(span&&s.unit==='%'){
     const rate=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
     s.formatValue=n=>n&&Math.abs(n)<.1?fmt(n):rate.format(n)
    }
   }
   for(const line of visible){
    const band=el(body,'div',compactRank&&line===visible[0]?'band rank-totals':'band')
    let matrixOrder
    for(const recipe of line.split(' | ')){
     const part=kind(recipe),slot=el(band,'div','slot '+part+'-slot')
     if(['lead','low','gap','shift'].includes(part))summary(slot,part,s,compactRank,extremes)
     else if(fixingOrder&&part==='rank')drawFixingOrder(slot,observation)
     else if(daily)drawDays(slot,observation,downloadOrder,field=>{
       if(downloadOrder===field)return
       downloadOrder=field
       paint()
       record()
      })
      else if(part==='series'||part==='rank')rowList(slot,recipe,s,span)
     else if(part==='matrix'){
      const inspect=kinds.includes('inspect')
      const select=i=>{
       expanded=!inspect&&(i!==person||!expanded)
       choose(i)
       if(expanded)root.querySelector('.field-receipt')?.scrollIntoView?.({block:'nearest',inline:'nearest',container:'nearest'})
       if(root.querySelector('.quote-columns,.session-prices'))window.dispatchEvent(new Event('sherlock-presentation-change'))
      }
      matrixOrder=drawMatrix(slot,visibleColumns(),{priceUnit:!!controls.querySelector('.price-unit'),el,btn,named,scale,onResize,choose:select,person,active:d,ascending,data,inspect,expanded,sort:(m,up)=>{
       sortBy(m,up)
       if(follow)person=stats(m,current).ranked[0]?.i??0
       paint()
       const scroll=root.querySelector('.column-scroll')
       if(scroll)scroll.scrollTop=0
       record()
      }})
      if(guideOpen&&slot.querySelector('.column-guide'))slot.querySelector('.column-guide').open=true
     }
     else if(part==='where'){
      const focusKey=next=>[...root.querySelectorAll('[data-key]')].find(e=>e.dataset.key===next)?.focus({preventScroll:true})
      const edit=next=>{paint();focusKey(next)}
      const commit=(result,key='where-edit')=>{
       const at=result.hits.includes(temporal?current:person)?(temporal?current:person):clock?initialHit(result):result.hits[0]
       if(at===undefined){paint();record()}
       else choose(temporal?result.rows[0].a.s:at,temporal?at:undefined)
       focusKey(key)
       if(key!=='where-edit')return
       root.querySelector('.predicate-matches [aria-current=true]')?.scrollIntoView?.({block:'nearest',inline:'nearest'})
      }
      renderRules(slot,scope,filter,{el,btn,named,pick,vec,fmt,pigment,cleanRules,choose,current,person,active,navigate,edit,commit,
       hours:clock?(p,h,o)=>hourly(p,h,{...o,city:d.city,data,rainChanges,hourlyGroups},rainSchedule,temperature):undefined,zone:d.zone,
       locations:mapped&&!kinds.includes('map')?locations:undefined})
     }
     else if(part==='trends')ledgerView(slot,observation,peer,null,null,{custom:area=>plotFilings(area,{...observation,pigment:plotTone},initial.name)})
     else if(part==='growth')ledgerView(slot,observation,peer,null,null,{custom:area=>showGrowth(area,observation,growth)})
     else if(part==='ledger'&&amountSheet)ledgerView(slot,observation,peer,null,null,{custom:area=>amountLayout.draw(area,observation)})
     else if(part==='ledger')ledgerView(slot,observation,peer,i=>{
      if(i===person)choose(peer,current)
      else{peer=i;choose(person,current)}
     },j=>{
      if(j===axis)axis=active
      active=j
      choose(person,current)
     },{overview:filingView,compare:compareFilings,toggle:()=>{
      compareFilings=!compareFilings
      choose(person,current)
     }})
     else if(part==='age'||part==='order')drawOrdering(slot,part,observation,agreement,{
      recent,other,pushFields,showStars:proposed.some(line=>line.startsWith('rank:')||line.startsWith('matrix |')),
      sort:r=>{
       recent=r
       if(followPush)person=firstPush()
       choose(undefined,undefined,other)
      },
      clockIndex:pushClocks.indexOf(pushClock),
      setClock:i=>{if(pushClocks[i]){pushClock=pushClocks[i];choose(undefined,undefined,other)}},
      setPrimary:i=>{
       if(i===axis)axis=active
       active=i
       if(d.record?.registry&&other>=0)choose(other,undefined,person)
       else choose(person)
      },
      compare:(i,j)=>choose(i,undefined,j)
     })
     else if(part==='ratio'){
      const comparison=fractions.evaluate(formula||recipe)
      const apply=next=>{formula=next;choose(person)}
      if(pricePair&&angle==='angle-bases'&&layout===defaults){
       drawPairs(slot,observation,pricePair,basisFirst,()=>{basisFirst=1-basisFirst;choose(person)})
      }else if(comparison.unit==='change'&&moveView){
       slot.classList.add('move-surface')
       moveView(slot,observation,comparison,(ref,ascending=comparison.ascending)=>
        apply(fractions.signature(comparison.a,ref,'change',ascending,comparison.magnitude)))
      }else ratioView(slot,observation,fractions,comparison,apply)
     }
     else if(part==='share'){
      const field=fieldForShare(d),saved=recipe.split(': ')[1]||''
      const goal=shareGoal||saved||'1'
      drawShare(slot,observation,field,coverage(field,goal),goal,saved,next=>{
       shareGoal=next
       const m=coverage(field,next)
       choose(m.ranked[(m.cutoff??1)-1].i)
      },coverage)
     }
     else if(part==='baseline')drawBaseline(slot,observation,initial,basis)
     else if(part==='endpoints')drawChange(slot,observation,{field:endField,ascending:endAsc,order:orderedEnds(d),sort:orderEnds,magnitude:absoluteOrder},
      (a,b)=>changeWindow(from+a,from+b))
     else if(part==='slope')slope(slot,s)
     else if(part==='pair'&&angle==='angle-spread'&&allYears&&layout===defaults){
      drawSpans(slot,observation,spans(d),(parent,values,label,format)=>differencePlot(parent,s,values,label,false,format),(a,b)=>{
       person=a
       peer=b
       switchReading('analysis')
      })
     }
     else if(part==='pair')compare(slot,s)
     else if(part==='heat'&&monthGrid)drawMonths(slot,observation,months)
     else if(part==='heat')rankedDates?drawRank(slot,observation,joined):heat(slot,s)
     else if(part==='outlay')drawOutlay(slot,observation,recipe==='outlay: total')
     else if(part==='fixings')drawFixings(slot,observation)
     else if(part==='position')pricePosition(slot,observation,joined,fxNames)
     else if(part==='threshold')drawFirst(slot,observation,firstObservation,threshold,firstRule,(next,j)=>{
      if(clean([next])?.[0]!==next)return
      threshold=next
      const focus=root.activeElement?.dataset.key
      choose(person,j<0?current:j)
      if(focus!=='first-op')root.querySelector('[data-key="first-bound"]')?.focus({preventScroll:true})
     })
     else if(part==='peaks')annual(slot,observation,useLow,low=>{
      useLow=low
      const row=s.people[person]
      choose(person,finite(row.high)?low?row.lowIndex:row.highIndex:current)
     })
     else if(part==='focus')focus(slot,s,peaks)
     else if(part==='turn')turn(slot,s,!kinds.includes('focus')&&!kinds.includes('pair'))
     else if(part==='depth')depthView(slot,observation,depthRecipe,{
      initial:byDepth,open:depthMap,swap:()=>{depthMap=!depthMap;paint();record()},
      set:value=>{depthRecipe=value;paint();record()},
      drawMap:(box,colors)=>drawPlaces(box,{...observation,d:measures.find(m=>m.name==='震级')},land,{pacific,colors,toggle:()=>{pacific=!pacific;paint();record()}})
     })
     else if(part==='map')locations(slot,scope?.score(filter.rules))
     else if(part==='scatter'&&paired)drawSamePeriod(slot,observation,peer,i=>{
      if(i===person)choose(peer,current)
      else{peer=i;choose(person,current)}
     },samePeriod)
     else if(part==='inspect'&&shareOnly()){
      // A manual selection from the detail pane is an explicit cut
      // at that object's rank. Do not immediately jump back to the
      // previous percentage target when repainting the same view.
      const ranked=coverage(fieldForShare(d)).ranked
      draw(slot,part,{...observation,choose:i=>{
       const rank=ranked.findIndex(r=>r.i===i)
       if(rank<0)return
       shareGoal=String(rank+1)
       choose(i)
      }})
     }
     else if(part==='inspect'&&repoRank&&(line===repoRank+' | inspect'||matrixOrder&&line.startsWith('matrix')&&line.endsWith(' | inspect'))){
      // Arrow keys and the selector follow the visible column order,
      // including ascending sorts and ties. The maximum stays absolute.
      draw(slot,part,{...observation,repositoryName,subset:matrixOrder??rankedRows(s).map(r=>r.i)})
     }else draw(slot,part,observation)
    }
   }
   if(!daily&&!monthGrid&&!fixingOrder&&!rankedDates&&!kinds.some(k=>['outlay','position','fixings','threshold','peaks','endpoints','baseline','focus','turn','pair','trace','inspect','map','depth','scatter','where','offset','matrix','ledger','growth','trends','age','order','share','ratio'].includes(k))&&(!chart||d.series.length>1))detail(s)
   const audit=root.querySelector('.predicate-guide')
   if(audit&&auditOpen!==undefined)audit.open=auditOpen
   if(ledgerOpen&&root.querySelector('.ledger-audit'))root.querySelector('.ledger-audit').open=true
   for(const selector of expandedDetail)root.querySelector(selector)?.setAttribute('open','')
  }
  if(key){
   const target=key.startsWith('fix-date-')?'fix-date-'+current:key.startsWith('fx-pick-')?'fx-pick-'+person:key.startsWith('year-')?'year-'+current:key.startsWith('heat-')?'heat-'+person+'-'+current:key.startsWith('bridge-')?'bridge-'+current:key
   const next=[...root.querySelectorAll('[data-key]')].find(a=>a.dataset.key===target&&!a.disabled)
   // Scatter captions start hidden until their new positions have been
   // measured. A keyboard step must return to its visible control now.
   if(next?.hidden&&next.classList.contains('point-label'))layouts.get(next.closest('.field'))?.()
   if(next)next.focus({preventScroll:true})
   else if(['prev','next','latest','rank-nearest'].includes(key)&&controls.querySelector('.dates select'))controls.querySelector('.dates select').focus({preventScroll:true})
   else (editing?toggles.lastElementChild:original?toggles.querySelector('[aria-pressed=true]'):controls.querySelector('select')||toggles.firstElementChild)?.focus({preventScroll:true})
   root.querySelectorAll(scrollers).forEach((el,i)=>{
    if(oldScroll[i]){el.scrollLeft=oldScroll[i][0];el.scrollTop=oldScroll[i][1]}
   })
   if(next&&target.startsWith('heat-'))next.scrollIntoView({block:'nearest',inline:'nearest'})
   if(next&&target==='where-ledger'){
    const table=root.querySelector('.rain-audit[open] .rain-table')
    const row=table?.querySelector('tbody tr[aria-current]')
    if(row){
     const y=row.getBoundingClientRect().top-table.getBoundingClientRect().top
     const top=table.querySelector('thead').offsetHeight
     if(y<top)table.scrollTop+=y-top
     else if(y+row.offsetHeight>table.clientHeight)table.scrollTop+=y+row.offsetHeight-table.clientHeight
    }
   }
  }
 }
 node.addEventListener('sherlock-chart-restore',e=>{
  const state=e.detail
  if(state?.v!==1||typeof state.o!=='boolean'||!['m','s','t'].every(k=>typeof state[k]==='string'))return
  moved=''
  restoreWindow(state)
  active=Math.max(0,measures.findIndex(m=>m.name===state.m&&(state.col===undefined||m.column===state.col)))
  const custom=clean(state.r)
  layout=custom?fit(custom):defaults
  const choice=choices().find(item=>item.id===state.angle)
  restoredView=choice?.secondary?choice.id:undefined
  angle=choice?.id||'analysis'
  rows=choice?.rows||layout
  filter.rules=cleanRules(state.q)??defaultsFilter
  filter.draft=undefined
  if(tape)tapeOrder=Number.isInteger(state.tapeOrder)&&[2,8,tapeField].includes(Math.abs(state.tapeOrder))?state.tapeOrder:0
  downloadOrder=state.dailyOrder===true?'level':'total'
  ascending=state.asc===true
  adjustSort()
  const d=selected()
  current=state.t?d.ticks.indexOf(state.t):-1
  if(!moved)moved=clock&&state.t&&current<0?'所选时刻不在本期预报内，已回到首个有效时刻。':''
  if(current<0)current=tickDefault(d)
  follow=stream&&state.follow===true
  followEndpoint=primary==='endpoints'&&state.follow===true
  const sorted=state.endSort
  const savedOrder=Array.isArray(sorted)&&['base','level',absoluteOrder?'magnitude':'change'].includes(sorted[0])&&typeof sorted[1]==='boolean'
  endField=savedOrder?sorted[0]:defaultEnd
  endAsc=savedOrder?sorted[1]:defaultAsc
  pacific=state.pacific!==false
  person=d.series.findIndex(r=>identity(r)===state.s)
  recent=typeof state.recent==='boolean'?state.recent:defaultRecent
  pushClock=pushClocks.includes(state.pushClock)?state.pushClock:defaultPush
  useLow=typeof state.valley==='boolean'?state.valley:defaultLow
  threshold=firstRule&&typeof state.threshold==='string'&&state.threshold.startsWith('threshold: ')&&
   !state.threshold.includes('|')&&clean([state.threshold])?.[0]===state.threshold?state.threshold:firstRule
  depthMap=!!byDepth&&state.depthMap===true
  depthRecipe=byDepth&&typeof state.depth==='string'&&state.depth.startsWith('depth: ')&&
   !state.depth.includes('|')&&clean([state.depth])?.[0]===state.depth?state.depth:byDepth
  shareGoal=typeof state.cover==='string'&&/^>?[0-9]{1,3}%?$/u.test(state.cover)&&clean(['share: '+state.cover])?state.cover:''
  if(pricePair)basisFirst=[0,1].includes(state.priceFirst)?state.priceFirst:pricePair.first
  formula=typeof state.ratio==='string'&&state.ratio.length<=28&&fractions?.evaluate(state.ratio)?state.ratio:''
  followPush=primary==='age'&&(state.follow===true||person<0)
  if(followPush)person=firstPush()
  other=canOrder&&typeof state.against==='string'?d.series.findIndex(r=>identity(r)===state.against):-1
  expanded=state.open===true&&person>=0
  const leftWindow=stream&&person<0
  if(leftWindow&&!follow){
   const hits=scope?.score(filter.rules)?.hits
   if(hits?.length){
    person=hits[0]
    moved='所选事件已离开当前范围，现显示最新的符合项。'
   }else{
    moved='所选事件已离开当前范围，现显示本批'+d.name+'最高项。'
    follow=true
   }
  }
  if(follow||person<0)person=d.record?(stats(d,current).ranked[0]?.i??0):0
  if(followEndpoint)focusEndpoint(d)
  if(timeMap()){
   const note=hours.restore(state.occurrence)
   if(note)moved=note
   if(hours.range&&hours.indices.length&&(leftWindow||!hours.indices.includes(person))){
    person=hours.indices[0]
    follow=false
    moved='所选事件已离开当前时段，现显示时段内最新事件。'
   }
  }
  if(layers){
   const group=layers.find(g=>g.id===state.depthBand)??catalogue?.cells.find(g=>g.id===state.depthBand)
   depthBand=group?.indices.length?group:layers[0]
   if(group&&!group.indices.length)moved=catalogue?'当前时段内该组没有事件，已显示全部记录。':'当前时段内没有该深度的事件，已显示全部深度。'
   // Do not let the global maximum chosen above hide a departed event
   // merely because that maximum happened to land in the same layer.
   if(depthMapAlone()&&depthBand!==layers[0]&&(leftWindow||!depthBand.indices.includes(person))){
    person=depthBand.indices[0]
    follow=false
    moved=leftWindow?'所选事件已离开当前时段，现显示组内最新事件。':'原事件已离开当前分组，现显示组内最新事件。'
   }
  }
  compareFilings=state.compareFilings===true&&!!d.ledger&&d.series.length>2
  peer=d.series.findIndex(r=>identity(r)===state.p)
  axis=measures.findIndex(m=>m.name===state.x)
  if(axis===active||axis<0)axis=active?0:1
  if(peer<0||peer===person)peer=person?0:1
  pairFirst=alternate&&typeof state.pair==='boolean'?state.pair:defaultPair
  original=state.o&&(layout!==defaults||!namedViews||namedViews.includes('raw'))
  if(typeof state.grid==='boolean'){
   grid=original&&namedViews&&layout===defaults?!!nativeChart():state.grid
   syncMode()
  }
  sendDate()
  editing=false
  paint()
  save()
 })
 try{
  paint()
  save()
  const sheet=el(document.head,'style','',css.split('/* document */')[1])
  sheet.setAttribute('data-composition-shell','')
  document.body.prepend(node)
  document.body.setAttribute('data-reading-mounted','')
  if(sharedDate){
   document.addEventListener('sherlock-chart-date',acceptDate)
   document.addEventListener('sherlock-chart-subject',acceptSubject)
   window.addEventListener('pagehide',()=>{
    document.removeEventListener('sherlock-chart-date',acceptDate)
    document.removeEventListener('sherlock-chart-subject',acceptSubject)
   },{once:true})
  }
  const integrate=()=>{
   // Reading mode stacks the chart and disclosure with flex. The original
   // grid rows no longer order them. Keep the keyboard route in visual order
   // as well, reusing the existing disclosure and its event handlers.
   const panel=document.querySelector('body[data-chart-template]>details>.data-scroll')
   const footer=document.querySelector('body>.component-reading-footer:has(.component-reading-toggle)')
   if(panel&&footer&&footer.querySelector('.component-reading-toggle').getAttribute('aria-controls')===panel.id&&
     panel.id&&(panel.compareDocumentPosition(footer)&Node.DOCUMENT_POSITION_FOLLOWING))
    panel.parentElement.before(footer)
   const table=panel?.querySelector('table')
   const toggle=footer?.querySelector('.component-reading-toggle')
   if(sharedDate&&connectRows){
    const day=sharedNames&&joined&&conversion?
     (pane,reveal)=>conversion(pane,reveal,stamps,initial.series,joined,visitRow):undefined
    markSource=connectRows(stamps,sharedNames?initial.series:undefined,visitRow,day)
    markSource?.(from+current,person)
   }
   const rows=table?.tBodies[0]?.rows.length,columns=table?.tHead?.rows[0]?.querySelectorAll('th:not([hidden])').length
   if(toggle&&rows&&columns){
    toggle.dataset.sourceRows=String(rows)
    toggle.dataset.sourceColumns=String(columns)
   }
   if(nativeChart()&&!document.body.hasAttribute('data-reading-integrated')) {paint();save()}
   sendDate()
   selectSource()
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',integrate,{once:true})
  else queueMicrotask(integrate)
 }catch{
  node.remove()
  document.body.removeAttribute('data-reading-active')
 }
}

// Ship the land outline and interactive map only to dated event previews.
export const COMPOSITION_RUNTIME=Object.freeze({common:[
 '<script data-composition-runtime>(',mountComposition.toString(),')(',
 compositionData.toString(),',',compositionStats.toString(),',',pairDifference.toString(),',',cleanComposition.toString(),
 ',',JSON.stringify(css),',',observationBins.toString(),',',drawObservation.toString(),',',
 columnPlan.toString(),',',drawColumns.toString(),',',editColumns.toString(),',',
 cleanRules.toString(),',',conditionSpace.toString(),',',drawCondition.toString(),',',dateWindow.toString(),',',drawDateBrush.toString(),',',readingPerspectives.toString(),',',drawAdditions.toString()
].join(''),
 relation:[',',samePeriod.toString(),',',drawSamePeriod.toString(),',',JSON.stringify(samePeriodStyle),',',connectDatedRows.toString()].join(''),
 hours:[',',drawHourConditions.toString(),',',JSON.stringify(hourStyle)].join(''),
 temperature:[',',drawTemperatureBand.toString(),',',JSON.stringify(bandStyle)].join(''),
 rainChanges:','+rainChanges.toString(),
 rain:[',',drawRainSchedule.toString(),',',JSON.stringify(rainWindowStyle)].join(''),
 ledger:[',',drawLedger.toString(),',',JSON.stringify(ledgerStyle)].join(''),
 trends:[',',filingTrends.toString(),',',drawFilingTrends.toString(),',',JSON.stringify(filingTrendStyle)].join(''),
 growth:[',',annualGrowth.toString(),',',drawGrowth.toString(),',',JSON.stringify(growthStyle)].join(''),
 filings:[',',drawFilingGroup.toString(),',',JSON.stringify(filingStyle)].join(''),
 amountHeaders:[amountColumns,shareColumns].map(columns=>'"columns":'+JSON.stringify(columns)),
 amounts:[',{columns:',JSON.stringify(amountColumns),',shares:',JSON.stringify(shareColumns),',draw:',drawReportedAmounts.toString(),',style:',JSON.stringify(amountStyle),'}'].join(''),
 ordering:[',',rankAgreement.toString(),',',drawOrdering.toString(),',',JSON.stringify(orderingStyle)].join(''),
 ranks:[',',datedLevels.toString(),',',drawTimelineRank.toString(),',',JSON.stringify(timelineRankStyle),',',mountDatedConversion.toString(),',',drawDatePosition.toString(),',',JSON.stringify(positionStyle),',',JSON.stringify(ecbLabels),',',focusConversion.toString(),',',drawFixings.toString(),',',drawFixingOrder.toString(),',',JSON.stringify(fixingTableStyle)].join(''),
 outlay:[',',drawOutlay.toString(),',',JSON.stringify(outlayStyle)].join(''),
 packages:[',',drawPackageDays.toString(),',',JSON.stringify(packageDayStyle)].join(''),
 coverage:[',',countCoverage.toString(),',',drawCountShare.toString(),',',JSON.stringify(coverageStyle)].join(''),
 ratio:[',',ratioSpace.toString(),',',drawRatio.toString(),',',JSON.stringify(ratioStyle)].join(''),
 months:[',',monthEndRows.toString(),',',drawMonthEnd.toString(),',',JSON.stringify(monthEndStyle)].join(''),
 priceRanks:[',',quoteRankData.toString(),',',drawQuoteRanks.toString(),',',JSON.stringify(quoteRankStyle)].join(''),
 turnover:[',',drawTurnover.toString(),',',JSON.stringify(turnoverStyle)].join(''),
 moves:[',',drawPriceMove.toString(),',',JSON.stringify(priceMoveStyle)].join(''),
 annual:[',',drawAnnualExtremes.toString(),',',JSON.stringify(annualStyle),',',firstObservation.toString(),',',drawFirstObservation.toString(),',',JSON.stringify(thresholdStyle)].join(''),
 spread:[',',annualSpreads.toString(),',',drawAnnualSpreads.toString(),',',JSON.stringify(annualSpreadStyle)].join(''),
 baseline:[',',drawAnnualBaseline.toString(),',',JSON.stringify(annualBaselineStyle)].join(''),
 annualChange:[',',drawAnnualChange.toString(),',',JSON.stringify(annualChangeStyle)].join(''),
 occurrence:[',',occurrenceHours.toString(),',',JSON.stringify(occurrenceStyle)].join(''),
 depth:[',',drawDepthLayers.toString(),',',JSON.stringify(depthStyle)].join(''),
 places:[',',drawLocations.toString(),',',JSON.stringify(landOutline),',',JSON.stringify(locationStyle)].join('')})

export function enhanceComposition(html) {
 if(typeof html!=='string'||!html.includes('"reading":{"rows":')||
    !html.includes('id="sherlock-template-data"')||html.includes('data-composition-runtime')||
    !/<body [^>]*(?:data-chart-template="[^"]+"|data-sherlock-market="table")/u.test(html))return html
 // Host recipes are appended after the saved body in older templates.
 // Run after the inert source tag in both generations of saved output.
 return html.replace(/<script id="sherlock-template-data" type="application\/json">[^<]*<\/script>/u,
   tag=>tag+COMPOSITION_RUNTIME.common+
    (tag.includes('"series":[')&&tag.includes('"labels":[')?COMPOSITION_RUNTIME.relation:',undefined,undefined,undefined,undefined')+
    (tag.includes('"clock":0')?COMPOSITION_RUNTIME.hours:',undefined,undefined')+
    (tag.includes('"clock":0')&&tag.includes('下一小时降水量')?COMPOSITION_RUNTIME.rain:',undefined,undefined')+
    (tag.includes('"previousRain":{')?COMPOSITION_RUNTIME.rainChanges:',undefined')+
    (tag.includes('"clock":0')&&tag.includes('气温')?COMPOSITION_RUNTIME.temperature:',undefined,undefined')+
    (tag.includes('"columns":[')&&tag.includes('"rows":[')&&!tag.includes('"exploration":{')?COMPOSITION_RUNTIME.ledger:',undefined,undefined')+
    (COMPOSITION_RUNTIME.amountHeaders.some(header=>tag.includes(header))?',undefined,undefined'+COMPOSITION_RUNTIME.amounts:
     (tag.includes('"columns":["公司"')&&tag.includes('"年报"')?COMPOSITION_RUNTIME.filings:',undefined,undefined')+',undefined')+
    (tag.includes('"columns":["公司"')&&tag.includes('"growth"')?COMPOSITION_RUNTIME.growth:',undefined,undefined,undefined')+
    (tag.includes('"columns":["公司"')&&(tag.includes('"trends"')||
      tag.includes('"rows":["ledger"]')&&tag.includes('"年报"')&&tag.includes('"归母净利率（%）"'))?COMPOSITION_RUNTIME.trends:',undefined,undefined,undefined')+
    (!tag.includes('"calendar":0')&&tag.includes('"columns":[')&&tag.includes('"rows":[')&&!tag.includes('"clock":')&&!tag.includes('"eventTime":')?COMPOSITION_RUNTIME.ordering:',undefined,undefined,undefined')+
    (tag.includes('"series":[')&&tag.includes('"labels":[')&&(tag.includes('较期初')||tag.includes('heat')&&tag.includes('rank:'))?COMPOSITION_RUNTIME.ranks:',undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined')+
    (tag.includes('"outlay')&&tag.includes('较期初')?COMPOSITION_RUNTIME.outlay:',undefined,undefined')+
    (tag.includes('"calendar":0')?COMPOSITION_RUNTIME.packages:',undefined,undefined')+
    (!tag.includes('"calendar":0')&&/下载[量数]|次数|件数|笔数|交易数|条数|篇数|引用数|论文数|文章数|开放项|Stars?|Forks?|downloads?|"share/iu.test(tag)?COMPOSITION_RUNTIME.coverage:',undefined,undefined,undefined')+
    (tag.includes('"columns":[')&&tag.includes('"rows":[')&&!tag.includes('"clock":')&&!tag.includes('"eventTime":')&&/Stars?|Forks?|最新价|最高价|最低价|收盘价|今开|次数|件数|引用数|文章数|"ratio/iu.test(tag)?COMPOSITION_RUNTIME.ratio:',undefined,undefined,undefined')+
    (tag.includes('"series":[')&&/"labels":\["\d{4}"/u.test(tag)?COMPOSITION_RUNTIME.annual:',undefined,undefined,undefined,undefined,undefined')+
    (tag.includes('"endpoints')||tag.includes('"series":[')&&/"labels":\["\d{4}"/u.test(tag)&&
      (tag.includes('"values":[null')||tag.includes(',null]'))?COMPOSITION_RUNTIME.annualChange:',undefined,undefined')+
    (tag.includes('"baseline: ')?COMPOSITION_RUNTIME.baseline:',undefined,undefined')+
    (tag.includes('"detailRows":[')&&tag.includes('"series":[')&&tag.includes(' − ')?COMPOSITION_RUNTIME.spread:',undefined,undefined,undefined')+
    (tag.includes('"quoteTime":')?COMPOSITION_RUNTIME.moves:',undefined,undefined')+
    (tag.includes('"quoteTime":')&&tag.includes('"priceRanks":')?COMPOSITION_RUNTIME.priceRanks:',undefined,undefined,undefined')+
    (tag.includes('"quoteTime":')&&tag.includes('成交额（元）')?COMPOSITION_RUNTIME.turnover:',undefined,undefined')+
    (tag.includes('"detailColumns":["月末交易日"')&&tag.includes('"上月末交易日"')?COMPOSITION_RUNTIME.months:',undefined,undefined,undefined')+
    (!tag.includes('"noMap":true')&&tag.includes('"eventTime":')?COMPOSITION_RUNTIME.places+
      (tag.includes('"eventHours":true')?COMPOSITION_RUNTIME.occurrence:',undefined,undefined')+
      (tag.includes('depth: ')?COMPOSITION_RUNTIME.depth:''):'')+')</script>')
}
