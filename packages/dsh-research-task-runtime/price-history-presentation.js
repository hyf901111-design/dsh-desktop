// Scope the trading controls to price history. Other financial series have
// their own layouts and do not need to carry this stylesheet.
export const PRICE_CONTROLS_CSS=`
@layer ework-workbench {
body [data-price-layout]{container:price / inline-size;font-variant-numeric:tabular-nums}
body [data-price-layout] [hidden]{display:none!important}
body [data-price-layout] [data-price-bar]{display:flex;justify-content:space-between;align-items:center;gap:5px 12px;padding-bottom:2px}
body [data-price-bar] [role=group],body [data-price-pan]{display:flex;gap:3px;align-items:center;max-width:100%}
body [data-price-views]{justify-content:flex-start}
body [data-price-dates]{margin-inline-start:auto;justify-content:flex-end}
body [data-price-layout] [data-price-bar] button{padding:2px 7px!important;min-height:28px!important;background:transparent!important;color:var(--sherlock-muted)!important;border:0!important;font-size:12px!important;white-space:nowrap}
body [data-price-layout] [data-price-bar] button:hover{background:var(--sherlock-control-bg)!important;color:var(--sherlock-text)!important}
body [data-price-layout] [data-price-dates] button[aria-pressed=true]{background:var(--sherlock-row-selected)!important;color:var(--sherlock-control-text)!important;font-weight:650!important}
body [data-price-layout] .price-domain{display:flex;align-items:center;justify-content:space-between;gap:4px 12px;min-width:0;border-bottom:1px solid var(--sherlock-border);padding-bottom:5px}
body [data-price-layout] .price-domain p{font-size:11px!important;line-height:16px!important;text-wrap:balance}
body [data-price-pan]{margin-inline-start:auto;gap:3px;flex:none}
body [data-price-pan] button{display:flex;align-items:center;justify-content:center;width:28px!important;height:27px!important;border:0!important;padding:1px!important;background:transparent!important;color:var(--sherlock-text)!important}
body [data-price-pan] button:hover:not(:disabled){background:var(--sherlock-control-bg)!important}
body [data-price-pan] button:disabled{opacity:.42!important}
body .financial-series [data-price-pan] svg{width:17px!important;height:17px!important;margin:0!important;flex:none}
body [data-price-layout] [data-series-readout]{display:grid;gap:3px;min-height:0!important;max-height:none!important;overflow:visible!important}
body .price-daily,body .price-detail{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 13px}
body .price-daily{font-size:12px!important;line-height:21px!important}
body .price-daily time,body .price-detail b{font-weight:500;color:var(--sherlock-text)}
body .price-daily strong{font-size:18px;font-weight:650;color:var(--sherlock-text)}
body [data-price-change]{font-size:13px;font-weight:600}
body [data-price-change][data-move=up]{color:var(--sherlock-market-positive)}
body [data-price-change][data-move=down]{color:var(--sherlock-market-negative)}
body [data-price-layout] canvas{cursor:crosshair;touch-action:pan-y;height:clamp(150px,100vh - 180px,320px)!important}
@container price (max-width:390px){
 body [data-price-layout] canvas{height:clamp(148px,100vh - 212px,286px)!important}
}
@media (max-height:320px){
 body [data-price-layout] .price-domain{gap:1px}
 body [data-price-layout] .price-domain p{font-size:10.5px!important}
 body [data-price-layout] .price-source{padding-top:4px}
}
body [data-price-layout] canvas.locked{cursor:pointer;outline:1px dashed var(--sherlock-border);outline-offset:-1px}
body .price-detail span{max-width:100%;font-size:12px!important;line-height:17px!important}
body [data-price-layout] .price-source{margin:2px 0 0!important;padding-top:6px;border-top:1px solid var(--sherlock-border);line-height:16px!important}
body [data-price-layout] [data-price-table]{position:relative;overflow:auto}
body [data-price-table] table{table-layout:auto!important}
body [data-price-table] table :is(th,td){vertical-align:middle;font-variant-numeric:tabular-nums;}
body [data-price-table] table :is(th,td):first-child{text-align:start}
body [data-price-table] table th{z-index:2;top:0;background:var(--sherlock-surface-muted)!important}
body [data-price-table] table th:first-child{z-index:3;background:var(--sherlock-surface-muted)!important}
body [data-price-table] table tr[aria-selected=true] td{background:var(--sherlock-row-selected)!important}
body [data-price-table] table :is(th,td):last-child{white-space:normal!important;overflow-wrap:anywhere}
body [data-price-table] [data-price-day]{cursor:pointer;scroll-margin-top:33px}
@container price (max-width:460px){
 body [data-price-layout] [data-price-bar] button{padding-inline:6px!important}
 body .price-daily,body .price-detail{gap:3px 9px}
 body .price-daily strong{font-size:16px}
}
body [data-price-window]{display:none!important}
body [data-price-layout] .price-domain p span::before{content:' · '}
body [data-price-change][data-move=up]{color:color-mix(in srgb,var(--sherlock-market-positive) 62%,var(--sherlock-text))}
body [data-price-change][data-move=down]{color:color-mix(in srgb,var(--sherlock-market-negative) 68%,var(--sherlock-text))}
body [data-price-layout] [data-series-readout]{position:relative}
body [data-price-layout] [data-price-pan] [data-price-pin]{font-size:11px!important;padding:0 6px!important;width:40px!important;min-width:40px!important;background:var(--sherlock-control-bg)!important;white-space:nowrap!important}
body [data-price-layout] [data-price-pan] [data-price-pin][aria-pressed=true]{background:var(--sherlock-row-selected)!important}
@container price (max-width:518px){
 body [data-price-layout] .price-domain p span{display:block}
 body [data-price-layout] .price-domain p span::before{content:''}
}
@container price (max-width:360px){
 body [data-price-dates] button{display:none!important}
 body [data-price-bar] [data-price-window]{display:block!important;width:auto!important;max-width:104px!important;min-width:84px!important;font-size:11px!important;min-height:28px!important}
 body [data-price-layout] [data-price-views] button{padding-inline:4px!important}
 body [data-price-layout] .price-domain p span{white-space:nowrap}
}
@container price (max-width:390px){
 body [data-price-pan]{justify-content:flex-end}
 body [data-price-pan] [data-price-pin]{margin-right:auto}
 body [data-price-layout] [data-price-bar]{gap:4px}
 body [data-price-layout] [data-price-bar] [role=group]{gap:2px}
}
}
`

// Saved v3 prices already include their controls. The same layout can
// upgrade those embedded tables without rebuilding any of their records.
export const PRICE_HISTORY_CSS=`
@layer ework-workbench.price-history{
 body [data-price-layout] .price-domain{border-bottom:1px solid var(--sherlock-border);padding-bottom:5px}
 body [data-price-layout] [data-price-bar]{padding-bottom:2px!important;border-bottom:0!important}
 body [data-price-layout] [data-series-readout]{padding:2px 0 3px}
 body [data-price-layout] [data-price-table]{
  flex:0 1 auto!important;min-height:122px!important;max-height:none!important;overscroll-behavior:contain
 }
 body [data-price-layout] [data-price-table][data-short="true"]{min-height:60px!important}
 body [data-price-layout] canvas{flex:1 1 auto!important;min-height:145px!important;max-height:none!important}
 body [data-price-layout] [data-price-table] table{
  min-width:0!important;width:100%!important;table-layout:auto!important;border-collapse:separate!important;border-spacing:0!important
 }
 body [data-price-layout] [data-price-table] :is(th,td){min-width:0!important;white-space:normal!important;overflow-wrap:anywhere!important}

 body [data-price-layout] [data-price-table] :is(th,td):nth-child(6){text-align:right!important}
 body [data-price-layout] [data-price-table] table:not(:has([data-price-day]:not([hidden]) td[title]:not([title=""]))) th:nth-child(6) [data-workbench-column-resize]{display:none!important}
 body [data-price-layout] [data-price-table] tr:focus-visible{outline:1px solid var(--sherlock-control-primary);outline-offset:-1px}
 body [data-price-layout] [data-price-table] tr:not([aria-selected=true]):hover td{background-color:var(--sherlock-control-bg)!important}
 body [data-price-layout] [data-price-table] tbody tr:has(td:first-child[title=""]) td:last-child,
 body [data-price-layout] [data-price-table] thead th:last-child{display:none!important}
 @container price (min-width:565px){
  body [data-price-layout] [data-series-readout]{display:flex!important;flex-wrap:wrap;align-items:baseline;gap:3px 18px}
  body [data-price-layout] .price-detail{margin-left:auto;column-gap:13px}
  body [data-price-layout] .price-detail span+span{border-inline-start:1px solid var(--sherlock-border);padding-inline-start:13px}
 }
 @container price (min-width:520px){
  body [data-price-layout] [data-price-table] tr[aria-selected=true] td:first-child{box-shadow:inset 2px 0 var(--sherlock-control-primary)!important}
  body [data-price-layout] [data-price-table] tr:not([aria-selected=true]):not(:hover) td:first-child{background:inherit!important}

  body [data-price-layout] [data-price-table] table:has([data-price-day]:not([hidden]) td[title]:not([title=""])) :is(td,th):last-child{
   display:table-cell!important;max-width:148px!important
  }
 }
 @container price (width < 520px){
  body [data-price-layout] [data-price-table] :is(table,thead,tbody){display:block!important}
  body [data-price-layout] [data-price-table] thead{position:sticky;top:0;z-index:2;background:var(--sherlock-surface-muted)!important}
  body [data-price-layout] [data-price-table] tr:not([hidden]){
   display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));align-items:baseline;
   gap:2px 6px!important;padding:5px 6px!important
  }
  body [data-price-layout] [data-price-table] tr th [data-workbench-column-resize]{display:none!important}
  body [data-price-layout] [data-price-table] [data-price-day]{border-bottom:1px solid var(--sherlock-border)}
  body [data-price-layout] [data-price-table] [data-price-day][aria-selected=true]{
   background:var(--sherlock-row-selected)!important;box-shadow:inset 2px 0 var(--sherlock-control-primary)
  }
  body [data-price-layout] [data-price-table] tr:not([hidden]) :is(td,th){
   position:static!important;padding:0!important;border:0!important;
   text-align:end!important;height:auto!important;line-height:17px!important;
   font-size:12px!important;background:transparent!important;box-shadow:none!important
  }
  body [data-price-layout] [data-price-table] tr:not([hidden]) :is(td,th):first-child{text-align:left!important;box-shadow:none!important}
  body [data-price-layout] [data-price-table] tr > :nth-child(6){grid-column:3;grid-row:1}
  body [data-price-layout] [data-price-table] tr > :nth-child(2){font-weight:600!important}
  body [data-price-layout] [data-price-table] tr:not([hidden]) th:is(:nth-child(3),:nth-child(4),:nth-child(5)){
   position:absolute!important;clip-path:inset(50%)!important;height:1px!important;width:1px!important;overflow:hidden
  }
  body [data-price-layout] [data-price-table] tr:not([hidden]) td:nth-child(3){text-align:left!important}
  body [data-price-layout] [data-price-table] tr td:nth-child(3)::before{content:'开 '}
  body [data-price-layout] [data-price-table] tr td:nth-child(4)::before{content:'高 '}
  body [data-price-layout] [data-price-table] tr td:nth-child(5)::before{content:'低 '}
  body [data-price-layout] [data-price-table] tr td::before{font-size:11px!important;color:var(--sherlock-muted)!important}
  body [data-price-layout] [data-price-table] tr td:last-child{grid-column:1/-1;color:var(--sherlock-muted)!important}
 }

 @container price (max-width:430px){
  body [data-price-layout] .price-domain{flex-wrap:wrap!important;gap:3px!important}
  body [data-price-layout] .price-domain p{white-space:nowrap!important}
  body [data-price-layout] .price-domain p span{display:none!important}
  body [data-price-layout] [data-price-pan]{width:auto!important;gap:2px}
  body [data-price-layout] [data-price-pan] button:not([data-price-pin]){width:26px!important}
 }
 @container price (width < 345px){
  body [data-price-layout] [data-price-pan]{width:100%!important;gap:4px}
 }
 @container price (max-width:282px){
  body [data-price-layout] [data-price-table] tr:not([hidden]){
   grid-template-columns:minmax(min(73px,38%),1.15fr) repeat(2,minmax(0,1fr));gap:2px!important;padding:4px 3px!important
  }
  body [data-price-layout] [data-price-table] tr:not([hidden]) td{font-size:11px!important}
  body [data-price-layout] [data-price-table] tr td::before{font-size:10.5px!important}
  body [data-price-layout] [data-price-bar] [data-price-window]{width:90px!important;min-width:0!important;padding-inline:2px!important}
  body [data-price-layout] [data-price-bar]{column-gap:4px!important}
  body [data-price-layout] [data-price-bar] [data-price-views]{gap:1px!important}
  body [data-price-layout] [data-price-bar] [data-price-views] button{padding-inline:3px!important}
  body [data-price-layout] .price-daily{gap:0 6px;justify-content:flex-start}
  body [data-price-layout] .price-daily time{flex:1 0 100%;font-size:11px;color:var(--sherlock-muted)}
  body [data-price-layout] .price-daily strong{font-size:15px}
  body [data-price-layout] .price-detail{gap:2px 4px}
  body [data-price-layout] .price-source{font-size:10.5px;line-height:15px!important}
 }
 @container price (width > 282px) and (max-width:390px){
  body [data-price-layout] .price-detail{display:flex!important;justify-content:space-between;gap:3px 7px}
 }
}
@layer ework-workbench{
/* Price change uses the prior close. Candle direction uses the open. */
body [data-price-layout] [data-price-change]:not(:empty) {
 display:inline-flex;align-items:baseline;gap:5px;white-space:nowrap
}
body [data-price-layout] [data-price-change]:not(:empty)::before {
 content:'较前收';font-size:11px;font-weight:400;
 color:color-mix(in srgb,var(--sherlock-muted) 78%,var(--sherlock-text))
}
:root:is(:lang(en),[data-odyssey-locale=en]) body [data-price-layout] [data-price-change]:not(:empty)::before {
 content:'vs prior close'
}
/* In a narrow quote, pair the close with its date and the percent
   with its baseline. Keep the price and change on the same line. */
@container price (max-width:282px){
 body [data-price-layout] .price-daily{
  display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 6px;align-items:baseline
 }
 body [data-price-layout] .price-daily time{grid-column:1}
 body [data-price-layout] .price-daily time+span{grid-area:2/1;min-width:0;overflow-wrap:anywhere}
 body [data-price-layout] [data-price-change]:not(:empty){
  grid-area:1/2/3/3;display:flex;flex-direction:column;align-items:flex-end;
  align-self:stretch;justify-content:space-between;gap:0
 }
}
@container price (max-width:225px){
 body [data-price-layout] .price-detail{
  display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:2px 6px
 }
 body [data-price-layout] .price-detail span:nth-child(even){justify-self:end}
}
@layer price-history{
 @container price (max-width:210px){
  body[data-sherlock-market="price-performance"] [data-price-layout] [data-price-bar] [data-price-views] button{padding-inline:2px!important;font-size:11px!important}
  body[data-sherlock-market="price-performance"] [data-price-layout] [data-price-bar] [data-price-window]{
   width:76px!important;padding-inline:1px!important;font-size:11px!important
  }
 }
}
}
`
