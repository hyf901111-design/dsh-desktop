// Include variant-specific workbench styles only in the corresponding
// quote frame. This keeps non-financial and unrelated cards small.
export const MARKET_READING_CSS={
 'ticker-information':`
@layer ework-workbench.quote{
 body[data-sherlock-market="ticker-information"]:has(.ticker-summary){
  display:block!important;min-height:0!important;height:auto!important;font-variant-numeric:tabular-nums
 }
 body .financial-profile:has(>.ticker-summary){min-width:0!important;overflow:visible!important;height:auto!important}
 body .financial-profile:has(>.ticker-summary)>.financial-symbol{
  font-size:12px!important;color:var(--sherlock-text)!important;line-height:18px!important;margin:0 0 7px!important
 }
 body .ticker-summary{
  display:grid!important;grid-template-columns:minmax(0,1fr)!important;
  grid-template-areas:"latest" "reading" "history" "axis" "table";
  align-items:start!important;gap:3px 18px!important;min-width:0
 }
 body .ticker-summary>.ticker-spark+div{grid-area:latest;min-width:0;padding-bottom:6px}
 body .ticker-summary .ticker-quotes{
  display:grid!important;grid-template-columns:minmax(0,.9fr) minmax(0,1.25fr)!important;gap:6px!important;margin:0!important
 }
 body .ticker-summary .ticker-quotes dt,body .ticker-summary .ticker-info span{
  font-size:11px!important;font-weight:400;color:color-mix(in srgb,var(--sherlock-muted) 80%,var(--sherlock-text))!important
 }
 body .ticker-summary .ticker-quotes dd{
  font-size:15px!important;line-height:23px!important;font-weight:600;margin:1px 0 0!important;
  text-wrap:balance;word-break:normal!important;overflow-wrap:normal!important;font-variant-numeric:tabular-nums
 }
 body .ticker-summary .ticker-quotes>div:last-child{text-align:right}
 body .ticker-summary [data-tone="positive"]{color:color-mix(in srgb,var(--sherlock-market-positive) 60%,var(--sherlock-text))!important}
 body .ticker-summary [data-tone="negative"]{color:color-mix(in srgb,var(--sherlock-market-negative) 60%,var(--sherlock-text))!important}
 body .ticker-summary .ticker-info{
  display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;
  gap:4px 18px!important;margin:8px 0 0!important;padding:7px 0 0!important;
  border-top:1px solid var(--sherlock-border);font-size:12px!important;line-height:18px!important
 }
 body .ticker-summary .ticker-info:empty{display:none}
 body .ticker-summary .ticker-info li{
  display:flex!important;justify-content:space-between;align-items:baseline;gap:2px;
  min-width:0;text-align:right;overflow-wrap:anywhere
 }
 body .ticker-summary .ticker-info span{max-width:54%;text-align:left}
 body .ticker-summary>.ticker-spark{display:contents!important}
 body .ticker-summary [data-ticker-spark]{
  grid-area:history;display:block!important;width:100%!important;max-width:none!important;
  height:78px!important;max-height:none!important;cursor:crosshair;outline-offset:-1px
 }
 body .ticker-summary [data-ticker-spark]:focus-visible{outline:1px solid var(--sherlock-control-primary)}
 body .ticker-summary [data-ticker-readout],body .ticker-summary>.ticker-spark>.ticker-missing{
  grid-area:reading;display:flex;justify-content:space-between;align-items:baseline;
  gap:3px 6px;flex-wrap:wrap;margin:0!important;border-top:1px solid var(--sherlock-border);
  padding:7px 0 0!important;font-size:12px!important;line-height:18px!important;color:var(--sherlock-text)!important
 }
 body .ticker-summary [data-ticker-readout]::before{
  content:'历史报价';font-size:11px;color:color-mix(in srgb,var(--sherlock-muted) 80%,var(--sherlock-text))
 }
 :root:is(:lang(en),[data-odyssey-locale=en]) body .ticker-summary [data-ticker-readout]::before{content:'History'}
 body .ticker-axis{
  grid-area:axis;display:flex;justify-content:space-between;gap:8px;min-width:0;
  font-size:11px;line-height:16px;color:color-mix(in srgb,var(--sherlock-muted) 80%,var(--sherlock-text))
 }
 body .ticker-axis span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 body .ticker-summary .ticker-history{
  grid-area:table;margin:4px 0 0!important;max-height:none!important;overflow:visible!important;min-width:0
 }
 body .ticker-summary .ticker-history summary{min-height:24px!important;line-height:18px!important;padding-block:3px!important}
 body .ticker-history-scroll{
  overflow:auto;max-height:156px;overscroll-behavior:contain;scrollbar-width:thin;
  font-variant-numeric:tabular-nums
 }
 body .ticker-history-scroll table{table-layout:fixed!important;width:100%!important;min-width:0!important;margin:0!important}
 body .ticker-history-scroll thead{position:sticky;top:0;z-index:1}
 body .ticker-history-scroll :is(td,th){padding:4px 6px!important;line-height:18px!important;font-size:12px!important}
 body .ticker-history-scroll :is(td,th):first-child{text-align:left!important}
 body .ticker-history-scroll :is(td,th):last-child{text-align:right!important}
 :root[data-workbench-style=enterprise] body .ticker-history-scroll th{color:var(--sherlock-text)!important}
 body .ticker-history-scroll tbody tr{cursor:pointer}
 body .ticker-history-scroll tr[aria-current=true] td{background:var(--sherlock-row-selected)!important;font-weight:550}
 body .ticker-history-scroll tbody tr:focus-visible{outline:1px solid var(--sherlock-control-primary);outline-offset:-1px}
 @media(min-width:615px){
  body .ticker-summary:has([data-ticker-spark]){
   grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;
   grid-template-areas:"latest reading" "latest history" "latest axis" "table table";
   grid-template-rows:auto 1fr auto auto
  }
  body .ticker-summary [data-ticker-readout]{border-top:0;padding-top:0!important}
  body .ticker-summary .ticker-info{margin-top:11px!important;padding-top:10px!important}
  body .ticker-summary .ticker-quotes dd{font-size:16px!important}
 }
 @media(max-width:309px){
  body .ticker-summary .ticker-quotes{grid-template-columns:minmax(0,1fr)!important;gap:2px!important}
  body .ticker-summary .ticker-quotes>div{display:flex;align-items:baseline;gap:4px;justify-content:space-between}
  body .ticker-summary .ticker-quotes dt{flex:none}
  body .ticker-summary .ticker-quotes dd{font-size:14px!important;line-height:20px!important;text-align:right}
  body .ticker-summary .ticker-info{column-gap:10px!important}
 }
 @media(max-width:247px){
  body .ticker-summary .ticker-info{grid-template-columns:minmax(0,1fr)!important;row-gap:2px!important}
  body .ticker-summary .ticker-quotes dd{font-size:12px!important}
  body .ticker-summary [data-ticker-readout]::before{display:none}
  body .ticker-summary [data-ticker-readout]{font-size:11px!important}
  body .ticker-summary [data-ticker-spark]{height:62px!important}
  body .ticker-history-scroll :is(td,th){padding-inline:2px!important;font-size:11px!important}
 }
}
`,
 breadth:`
@layer ework-workbench.breadth{
 body[data-sherlock-market=breadth]{height:auto!important;min-height:0!important}
 body .market-breadth{
  height:auto!important;display:grid!important;grid-template-columns:max-content minmax(0,1fr)!important;
  grid-template-areas:"label bar" "percentage counts" "metrics metrics" "note note";
  gap:3px 22px!important;align-items:center!important;font-variant-numeric:tabular-nums
 }
 body .market-breadth .market-distribution{display:contents!important}
 body .market-distribution>.market-label{grid-area:label}
 body .market-distribution>.market-participation{
  grid-area:percentage;margin:0!important;font-size:23px!important;font-weight:600;line-height:27px!important
 }
 body .market-breadth .market-bar{grid-area:bar;height:9px!important;margin:0!important}
 body .market-breadth .market-counts{grid-area:counts;gap:4px!important;line-height:18px!important;font-size:12px!important}
 body .market-counts [data-tone=positive]{color:color-mix(in srgb,var(--sherlock-market-positive) 62%,var(--sherlock-text))!important}
 body .market-counts [data-tone=negative]{color:color-mix(in srgb,var(--sherlock-market-negative) 62%,var(--sherlock-text))!important}
 body .market-breadth .market-metrics{
  grid-area:metrics;grid-template-columns:repeat(auto-fit,minmax(min(105px,100%),1fr))!important;
  align-content:start;gap:10px 12px!important;border-top:1px solid var(--sherlock-border)!important;
  margin:6px 0 0!important;padding:9px 0 0!important
 }
 body .market-breadth .market-metric{
  min-width:0!important;min-height:0!important;padding:0!important;align-content:start
 }
 body .market-breadth .market-value{font-size:16px!important;line-height:22px!important;margin-top:2px!important}
 body .market-distribution>.market-detail{
  grid-area:note;display:block!important;border-top:1px solid var(--sherlock-border);
  margin-top:6px!important;padding-top:6px!important;line-height:17px!important;
  color:color-mix(in srgb,var(--sherlock-muted) 77%,var(--sherlock-text))!important;
  overflow-wrap:anywhere;font-size:11px!important;white-space:normal!important
 }
 body .market-distribution>.market-detail:empty{display:none!important}
 @media(min-width:252px){
  body .market-breadth .market-metrics:has(>:nth-child(3):last-child){
   grid-template-columns:repeat(3,minmax(0,1fr))!important
  }
 }
 @media(min-width:360px){
  body .market-breadth .market-metrics:has(>:nth-child(3n):last-child){
   grid-template-columns:repeat(3,minmax(0,1fr))!important
  }
 }
 @media(min-width:625px){
  body .market-breadth .market-metrics:has(>:nth-child(4n):last-child){
   grid-template-columns:repeat(4,minmax(0,1fr))!important
  }
 }
 @media(max-width:409px){
  body .market-breadth{
   grid-template-columns:minmax(0,1fr) auto!important;gap:5px 6px!important;
   grid-template-areas:"label percentage" "bar bar" "counts counts" "metrics metrics" "note note"
  }
  body .market-distribution>.market-participation{font-size:20px!important;line-height:24px!important}
  body .market-breadth .market-counts{font-size:11px!important}
  body .market-breadth .market-metrics{gap:8px!important;margin-top:3px!important;padding-top:7px!important}
  body .market-breadth .market-value{font-size:14px!important;line-height:19px!important}
 }
 @media(max-width:251px){
  body .market-breadth .market-metrics{grid-template-columns:minmax(0,1fr)!important;gap:4px!important}
  body .market-breadth .market-metric{
   display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);
   column-gap:6px;align-items:baseline
  }
  body .market-breadth .market-metric .market-value{text-align:right;margin:0!important}
  body .market-breadth .market-metric .market-detail{grid-column:1/-1}
 }
}
`,
}
