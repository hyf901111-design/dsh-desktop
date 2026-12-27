// Include variant-specific workbench styles only in the corresponding
// quote frame. This keeps non-financial and unrelated cards small.
export const MARKET_READING_CSS={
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
