export const observationStyle=`
.inspection,.record-heading,.stepper,.offset-head,.frequency-title,.bin-choice,.scatter-caption,.x-measure,.instrument-time{
 display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px
}
.instrument-time{font-size:12px;color:var(--muted);margin:-4px 0 1px;gap:0 4px;overflow-wrap:anywhere}
.record-heading,.offset-head,.frequency-title,.scatter-caption{justify-content:space-between}
.inspect-slot,.bins-slot{flex-basis:min(246px,100%)}
.offset-slot,.trace-slot,.scatter-slot{flex:2 1 min(320px,100%)}
.observations{display:grid;gap:9px;font-variant-numeric:tabular-nums}
.observations strong,.observations b{font-weight:600}
.observations .stepper{gap:2px;flex-wrap:nowrap}
.stepper select{width:0;flex:1;max-width:none;font-weight:450;font-size:12px}
.stepper .square{font-size:18px}
.record-heading{font-size:15px;line-height:1.35}
.record-heading strong{flex:1 1 130px}
::slotted(a){font-size:12px;white-space:nowrap;text-underline-offset:3px}
.facts{display:flex;flex-wrap:wrap;gap:7px 15px;margin:0}
.facts>div{flex:1 1 max-content}
.facts dt,.facts dd{padding:0;margin:0;overflow-wrap:anywhere}
.facts dd{font-weight:480}
.facts.measures{font-size:14px;gap:4px 14px}
.facts.measures>div{flex:0 1 auto}
.measures .hint{display:block}
.measures b{font-size:18px;line-height:1.35;letter-spacing:-.02em}
.measures .picked{order:-1;color:var(--action)}
.measures .unit{font-size:12px}
.high-tag{color:var(--action);margin-left:5px;font-size:11px}
.description{font-size:13px;line-height:1.55;overflow-wrap:anywhere;max-height:9.3em;overflow:auto;scrollbar-width:thin}
.jump{margin-right:auto}
.offset-list{grid-template-columns:minmax(74px,1fr) minmax(75px,auto) minmax(80px,1.65fr) minmax(80px,auto)}
.offset-head select{margin-right:auto}
.offset-row{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center;border-radius:0;
 border-bottom:1px solid var(--rule);padding:10px 5px;min-height:47px;gap:0 12px}
.offset-change,.offset-value{text-align:right}
.offset-row[aria-pressed=true] .offset-change{color:var(--action)}
.offset-row .offset-change{font-size:12px;font-weight:480}
.offset-name{overflow-wrap:anywhere}
.offset-rail{position:relative;height:2px;background:var(--rule);margin:0 6px}
.offset-rail>i{position:absolute;top:50%;translate:0 -50%;display:block}
.offset-base{height:18px;border-inline-start:1px dashed var(--muted)}
.offset-line{height:3px;background:var(--primary);opacity:.67}
.offset-point{width:10px;height:10px;background:var(--primary);border-radius:50%;margin-left:-5px;z-index:1;border:1px solid var(--paper)}
.offset-row[aria-pressed=true] .offset-point{background:var(--paper);border:2px solid var(--primary);width:12px;height:12px;margin-left:-6px}
@container (max-width:420px){
 .offset-list{display:grid;grid-template-columns:minmax(70px,1fr) minmax(68px,auto) minmax(59px,auto)}
 .offset-row{row-gap:10px;padding-block:8px 12px;column-gap:6px}
 .offset-row:not([aria-pressed=true]) .offset-rail{grid-column:1/-1;grid-row:2}
 .offset-row[aria-pressed=true]{padding-block:10px}
 .offset-row[aria-pressed=true] .offset-rail{display:none}
 .offset-head select{max-width:60%}
}
.frequencies{display:grid;grid-template-columns:minmax(65px,auto) minmax(48px,1fr) minmax(18px,auto)}
.frequency{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;
 gap:9px;padding:7px 5px;border-radius:4px;font-size:12px}
.frequency strong{text-align:right;font-size:13px}
.meter{height:10px;background:var(--soft);border-radius:2px;overflow:hidden}
.meter i{display:block;background:var(--ink);height:100%;opacity:.66;border-radius:2px}
.frequency[aria-pressed=true] .meter i{opacity:1}
.frequency[aria-pressed=true] span{font-weight:600}
.frequency:disabled{opacity:.72}
.bin-choice{font-size:12px;min-height:25px}
.bin-choice strong{margin-left:auto}
/* The distribution sets the height. Show comparisons only in the
   spare space under the selected event, without adding a scroll area. */
.bin-peers{display:none}
@container reading (min-width:520px){
 .inspect-slot:has(>.bin-peers){display:flex;flex-direction:column}
 .bin-peers{display:block;container:bin-space / size;flex:1 1 0;min-height:0}
}
@container reading (min-width:520px){
 .band:has(.frequencies>.frequency:nth-child(7)) .bin-peers{min-height:104px}
}
@container reading (min-width:700px){
 .band:has(.frequencies>.frequency:nth-child(6)) .bin-peers{min-height:104px}
}
.bin-table{display:none}
@container bin-space (min-height:102px) and (min-width:245px){
 .bin-table{display:grid;grid-template-columns:82px minmax(0,1fr) max-content max-content;
  margin-top:10px;border-top:1px solid var(--rule);column-gap:9px;font-size:12px;font-variant-numeric:tabular-nums}
 .bin-column-labels,.bin-peer{display:grid;grid-template-columns:subgrid;grid-column:1/-1;align-items:center;
  padding:0 6px;border-radius:2px;min-width:0;white-space:nowrap;text-align:left}
 .bin-column-labels{height:26px;color:var(--muted);font-size:11px}
 .bin-peer{height:31px;font-size:12px}
 .bin-peer+.bin-peer{border-top:1px solid var(--rule)}
 .bin-peer[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary)}
 .bin-place{overflow:hidden;text-overflow:ellipsis}
 .bin-table span:nth-child(n+3){text-align:right}
}
@container bin-space (min-height:141px){
 .bin-table:has(.bin-peer:last-child:nth-child(3)){
  .bin-peer{height:50px}
  .bin-place{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:17px}
 }
}
@container bin-space (max-width:324px){
 .bin-table{grid-template-columns:78px minmax(0,1fr) max-content;column-gap:6px}
 .bin-table .secondary-unit{display:none}
}
@container bin-space (height<134px){.bin-peer:nth-child(n+4){display:none}}
@container bin-space (height<165px){.bin-peer:nth-child(n+5){display:none}}
@container bin-space (height<196px){.bin-peer:nth-child(n+6){display:none}}
.frequency .bin-share{display:none}
@container (min-width:305px){
 .frequencies:has(.bin-share){grid-template-columns:minmax(65px,auto) minmax(54px,1fr) minmax(20px,auto) 54px}
 .frequency .bin-share{display:block;text-align:right;color:var(--muted);padding-inline-start:6px;border-inline-start:1px solid var(--rule)}
}
.band:has(>.inspect-slot:first-child+.bins-slot:last-child):has(.event-facts){
 display:grid;align-items:stretch;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;
 >.bins-slot{padding-inline-start:12px;border-inline-start:1px solid var(--rule)}
 .stepper,.frequency-title{min-height:34px;border-bottom:1px solid var(--rule);padding-bottom:5px}
 .measures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .measures>div{order:0}
 .measures>div+div{padding-inline-start:12px;border-inline-start:1px solid var(--rule)}
 .event-facts{display:grid;grid-template-columns:minmax(136px,1.7fr) repeat(2,minmax(0,1fr));gap:7px 12px;border-top:1px solid var(--rule);padding-top:8px}
 .frequencies{row-gap:2px}
 .frequency{border-radius:3px;gap:8px}
 .frequency[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary)}
 @container (max-width:315px){
  .event-facts{grid-template-columns:repeat(2,minmax(0,1fr))}
  .event-facts>div:first-child{grid-column:1/-1}
 }
}
@container reading (max-width:519px){
 .band:has(>.inspect-slot:first-child+.bins-slot:last-child):has(.event-facts){
  grid-template-columns:minmax(0,1fr);gap:9px;
  >.bins-slot{padding:9px 0 0;border-inline-start:0;border-block-start:1px solid var(--rule)}
  .frequency-title{min-height:0;padding-bottom:0;border-bottom:0}
  .observations{gap:7px}
  .frequency{padding-block:6px}
  .frequencies{row-gap:0}
 }
}
.plot-area{display:grid;grid-template-columns:fit-content(26%) 1fr;gap:0 11px;margin:8px 11px 4px 0}
.plot-axis,.x-axis{display:flex;font-size:11px;color:var(--muted);justify-content:space-between;gap:5px}
.plot-axis{text-align:right;flex-direction:column;line-height:16px;margin:-8px 0}
.x-axis{margin-top:10px}
.trace .x-axis{position:relative}
.trace .x-axis .center-tick{position:absolute;transform:translateX(-50%)}
.trace-coverage{display:flex;align-items:center;justify-content:space-between;gap:2px 8px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.trace-coverage .trace-gap{position:static;container-type:normal;background:none;display:flex;align-items:center;gap:5px}
.trace-coverage .trace-gap:before{content:'';width:11px;height:11px;border:1px solid var(--rule);
 background:repeating-linear-gradient(125deg,transparent 0 3px,color-mix(in srgb,var(--muted) 44%,transparent) 3px 4px)}
.trace-coverage button{font-size:inherit;color:var(--ink);min-height:26px;padding:1px 5px;margin-left:auto}
.x-axis span{white-space:nowrap}
@container (max-width:406px){.x-axis .center-tick{display:none}}
.field{height:clamp(116px,22cqi,173px);position:relative;isolation:isolate}
.field>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.h-line{position:absolute;left:0;right:0;top:0;border-top:1px solid var(--rule);pointer-events:none}
.h-line:nth-child(2),.h-line:nth-child(3):not(:last-of-type){border-top-style:dashed}
.h-line.zero{border-top:1px solid color-mix(in srgb,var(--muted) 64%,transparent)}
.scatter .field{height:clamp(135px,26cqi,192px)}
.scatter.few .field{height:clamp(132px,22cqi,160px)}
.scatter .x-axis{position:relative}
.scatter .x-axis span:nth-child(2){position:absolute;left:50%;transform:translateX(-50%)}
.scatter .point-label{
 position:absolute;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
 max-width:min(176px,52%);font-size:12px;line-height:18px;padding:0 3px;
 background:var(--paper);color:var(--sherlock-text);border-radius:2px;cursor:pointer;z-index:1
}
.scatter .point-label[aria-pressed=true]{color:var(--action);font-weight:620}
.scatter .point-label:hover{background:var(--wash);text-decoration:underline}
.scatter .point-label.coincident{
 display:flex;align-items:center;gap:3px;min-height:22px;line-height:19px;color:var(--action);
 font-variant-numeric:tabular-nums;padding:0 3px;z-index:2
}
.scatter .point-label.coincident::after{content:"";width:5px;height:5px;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:rotate(45deg)}
.scatter .point-label.coincident[aria-pressed=true]{background:var(--wash);box-shadow:inset 0 -2px var(--action)}
.scatter .point-label.coincident[hidden]{display:none}
.scatter .plot-dot.matched:before{opacity:1;background:var(--action)}
.scatter .point-leader{
 pointer-events:none;position:absolute;height:1px;transform-origin:left center;
 background:color-mix(in srgb,var(--muted) 62%,transparent)
}
/* Keep boundary markers inside the plot's hit area. Use the theme's
   foreground to keep small dots legible on dark and light backdrops. */
.scatter .plot-area{margin-inline-end:0;padding-inline-end:11px}
.scatter .plot-dot:before{background:color-mix(in srgb,var(--ink) 78%,var(--sherlock-text));opacity:.9}
.scatter .plot-dot[aria-pressed=true]{border-color:var(--action)}
.scatter .plot-dot[aria-pressed=true]:before{background:var(--action);opacity:1}
.scatter-caption{gap:5px 12px;min-height:26px}
.scatter-ordinate,.scatter .x-measure{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px}
.scatter-ordinate{align-items:baseline}
.scatter-ordinate>.hint:last-child{padding-inline-start:8px;border-inline-start:1px solid var(--rule)}
.scatter .x-measure{margin-inline-start:auto;font-size:13px;font-weight:580;justify-content:flex-end}
.scatter .x-measure select{field-sizing:content;min-width:min(58px,100%)}
.scatter .x-measure select,.band:has(>.scatter-slot) .inspect select{
 min-height:28px;font-size:13px;background-color:transparent;border-color:transparent;
 font-weight:530;border-radius:4px;padding-inline:4px;cursor:pointer
}
.scatter .x-measure select:hover,.band:has(>.scatter-slot) .inspect select:hover{background-color:var(--wash)}
.scatter .point-selection{display:flex;align-items:center;flex-wrap:wrap;gap:6px 16px;border-top:1px solid var(--rule);padding-top:8px}
.point-selection .stepper{flex:1 1 min(245px,100%);justify-content:flex-start}
.point-picker{display:flex;align-items:center;position:relative;gap:7px;font-size:13px;font-weight:550;padding:4px 6px;min-height:28px;border-radius:4px}
.point-picker>span{overflow-wrap:anywhere;text-wrap:pretty}
.point-picker:after{content:"";flex:none;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg);margin-right:1px}
.point-picker select{position:absolute;inset:0;min-width:100%;height:100%;opacity:0;cursor:pointer}
.point-picker:hover{background:var(--wash)}
.point-picker:has(:focus-visible){outline:2px solid var(--primary);outline-offset:-2px}
.point-selection .point-details{display:flex;gap:6px 14px;flex-wrap:wrap;align-items:baseline;flex:1 1 max-content;justify-content:flex-end}
.point-details>span{display:flex;gap:1px 6px;align-items:baseline;flex-wrap:wrap}
.point-details>span+span{padding-inline-start:14px;border-inline-start:1px solid var(--rule)}
.point-details b{font-size:14px}
.band:has(>.scatter-slot:first-child+.inspect-slot:last-child){
 display:grid;grid-template-columns:minmax(0,1.6fr) minmax(250px,1fr);gap:12px 14px;align-items:stretch
}
.scatter-slot+.inspect-slot{padding-inline-start:14px;border-inline-start:1px solid var(--rule)}
.scatter-slot+.inspect-slot .stepper{border-bottom:1px solid var(--rule);padding-bottom:6px}
.scatter-slot+.inspect-slot .measures{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(104px,100%),1fr));gap:8px 12px}
.scatter-slot+.inspect-slot .measures:has(>:nth-child(2):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}
.scatter-slot+.inspect-slot .measures:has(>:nth-child(2):last-child)>div{order:0}
.scatter-slot+.inspect-slot .measures>div:nth-child(2):last-child{border-inline-start:1px solid var(--rule);padding-inline-start:12px}
.scatter-slot+.inspect-slot dl.facts{border-top:1px solid var(--rule);padding-top:8px}
.scatter-slot+.inspect-slot .event-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.scatter-slot+.inspect-slot .event-facts>div:first-child{grid-column:1/-1}
@container reading (min-width:600.01px){
 .scatter-slot:has(+.inspect-slot) .scatter{min-height:100%;grid-template-rows:auto 1fr}
 .scatter-slot:has(+.inspect-slot) .scatter-caption{min-height:35px;padding-bottom:6px;border-bottom:1px solid var(--rule)}
 .scatter-slot:has(+.inspect-slot) .plot-area{grid-template-rows:1fr auto}
 .scatter-slot:has(+.inspect-slot) .field{height:auto;min-height:clamp(135px,26cqi,192px)}
}
@container reading (max-width:600px){
 .band:has(>.scatter-slot:first-child+.inspect-slot:last-child){grid-template-columns:minmax(0,1fr)}
 .scatter-slot+.inspect-slot{padding:8px 0 0;border-inline-start:0;border-block-start:1px solid var(--rule)}
}
@container (max-width:520px){
 .point-selection .point-details{flex:1 1 100%;justify-content:space-between;gap:6px 10px}
 .point-details>span{flex:1;justify-content:space-between;align-items:baseline}
 .point-details>span+span{padding-inline-start:10px}
 .point-selection .stepper{justify-content:space-between}
}
@container (max-width:319px){
 .scatter-caption{align-items:start}
 .scatter-ordinate{display:grid;grid-template-columns:auto 1fr;align-items:baseline}
 .scatter-ordinate>.hint:last-child{grid-column:1/-1;padding:0;border:0}
}
@container (max-width:360px){
 .point-selection .point-details{display:grid;grid-template-columns:1fr 1fr}
 .point-details>span{display:grid;gap:1px}
 .scatter .point-label{font-size:11px}
}

.plot-dot{position:absolute;width:17px;height:17px;padding:0;transform:translate(-50%,-50%);border-radius:50%}
.plot-dot:before{content:'';position:absolute;inset:4px;border-radius:inherit;background:var(--ink);opacity:.62}
.plot-dot[aria-pressed=true]{background:var(--paper);border:1px solid var(--ink);z-index:1}
.plot-dot[aria-pressed=true]:before,.plot-dot:hover:before{opacity:1;inset:3px}
.scatter.few .plot-dot[aria-pressed=true]{background:transparent}
.scatter.few .plot-dot[aria-pressed=true]:before{inset:4px;box-shadow:0 0 0 1px var(--paper)}
.trace-cursor,.trace-hover{position:absolute;height:100%;top:0;width:1px;pointer-events:none;left:0;border-left:1px solid var(--muted)}
.trace-dot{position:absolute;left:-.5px;width:9px;height:9px;border-radius:50%;background:var(--plot-color);border:1.5px solid var(--paper);transform:translate(-50%,-50%)}
.trace-dot.isolated{width:6px;height:6px}
.trace-dot.current{width:11px;height:11px;z-index:1}
.trace-reader{position:absolute;inset:-7px 0;cursor:crosshair;z-index:2;touch-action:pan-y}
.trace-hover{border-inline-start:1px dashed var(--muted)}
.preview{white-space:pre-line;overflow-wrap:anywhere;position:absolute;z-index:4;color:var(--sherlock-text);
 width:max-content;max-width:62%;padding:6px 8px;pointer-events:none;font-size:12px;line-height:1.5;
 border:1px solid var(--rule);background:var(--paper);box-shadow:0 2px 6px #0001;border-radius:6px}
.precip-summary{display:grid;gap:1px;container:rain / inline-size;border-block-end:1px solid var(--rule);padding-block-end:4px}
.precip-summary>:is(button,.place-total){min-height:28px;display:grid;align-items:center;grid-template-columns:auto 1fr auto auto;
 gap:2px 10px;padding:4px 5px;border-radius:0;text-align:start;font-size:13px;line-height:1.4;white-space:normal}
.precip-summary .place{display:flex;gap:6px;align-items:center;font-weight:560;overflow-wrap:anywhere}
.precip-summary .place:before{content:'';flex:none;width:10px;height:10px;background:var(--plot-color);border-radius:1px}
.precip-summary .interval{display:flex;gap:0 5px;flex-wrap:wrap;color:var(--muted)}
.precip-summary .interval span,.precip-summary strong{white-space:nowrap}
.precip-summary .jump{margin:0;font-size:12px;color:var(--primary)}
.precip-summary button:hover,.precip-summary button:focus-visible{background:var(--soft)}
.precip-summary>*+*{border-top:1px solid var(--rule)}
.trace.rain-trace .plot-area .field{height:clamp(82px,14cqi,108px)}
@container rain (max-width:310px){
 .precip-summary>:is(button,.place-total){grid-template-columns:1fr auto auto;column-gap:8px}
 .precip-summary .interval{grid-area:2/1/3/-1;font-size:12px}
}
@container rain (max-width:239px){
 .precip-summary>:is(button,.place-total){grid-template-columns:1fr auto}
 .precip-summary .jump{grid-area:2/2}
 .precip-summary .interval{grid-column:1}
}
.precip-summary.totals>:is(button,.place-total){grid-template-columns:minmax(0,1fr) 106px 104px 106px}
.precip-summary.totals :is(.interval,strong,.jump,.hint){justify-self:end;font-variant-numeric:tabular-nums}
.precip-summary.totals .jump{white-space:nowrap}
.precip-summary .wet-share{display:none}
@container rain (min-width:554px){
 .precip-summary.totals>:is(button,.place-total){grid-template-columns:minmax(108px,18%) minmax(0,1fr) 106px 104px 106px}
 .precip-summary .wet-share{display:block;height:5px;background:linear-gradient(to right,
   var(--plot-color) 0 var(--wet),var(--rule) var(--wet) 100%)}
}
@container rain (max-width:421px){
 .precip-summary.totals>:is(button,.place-total){grid-template-columns:1fr auto;gap:3px 6px}
 .precip-summary.totals .interval{grid-area:2/1;font-size:12px;justify-self:start}
 .precip-summary.totals .jump,.precip-summary.totals .hint{grid-area:2/2;font-size:12px}
}
.dry-note{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:3px 12px;margin-block:2px 0}
.dry-note strong{font-size:15px;line-height:1.4}
.dry-trace .plot-area{display:block;margin:0}
.dry-trace .plot-axis,.dry-trace .h-line{display:none}
.dry-trace .plot-area .field{height:30px}
.dry-slot{position:absolute;inset-block:3px;background:color-mix(in srgb,var(--primary) 12%,var(--paper));border-inline-end:1px solid var(--paper)}
.dry-slot::after{content:'';position:absolute;inset:50% 20% auto;border-block-start:2px solid var(--primary);opacity:.6}
.dry-trace .trace-cursor{box-sizing:border-box;border:1px solid var(--primary);border-radius:2px}
.dry-trace .trace-reader{inset:-3px 0;cursor:pointer}
.dry-trace .x-axis{margin-top:5px}
.dry-trace .trace-labels{border-top:1px solid var(--rule);padding-top:4px}
@container reading (max-width:310px){
 .trace-grid.hour-only{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}
 .trace-grid.hour-only .reading-label{padding-inline:4px;gap:4px}
 .trace-grid.hour-only div.reading-label,.trace-grid.hour-only div.reading-label .hint{font-size:11px}
}
.trace-gap{position:absolute;inset-block:0;pointer-events:none;container-type:inline-size;
 background:repeating-linear-gradient(125deg,transparent 0 5px,color-mix(in srgb,var(--muted) 12%,transparent) 5px 6px)}
.trace-gap>span{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;
 justify-content:center;font-size:11px;line-height:16px;color:var(--muted);white-space:nowrap}
.trace-gap small{font-size:inherit;font-variant-numeric:tabular-nums}
@container (max-width:74px){.trace-gap small{display:none}}
@container (max-width:32px){.trace-gap>span{display:none}}
/* The board fits this frame to its content. Reading the frame height
   here would shorten the plot again after each automatic resize. */
@container reading (max-width:410px){
 .trace-slot .field{height:108px}
 .trace-slot .reading-label{padding-block:4px;min-height:27px}
 .trace-slot .x-axis{margin-top:7px}
}
.trace-grid{display:grid;grid-template-columns:minmax(0,1.6fr) repeat(var(--measures),minmax(0,1fr))}
@container reading (max-width:346px){
 .trace-grid.one-value{grid-template-columns:minmax(0,1fr) minmax(0,1.32fr)}
 .trace-grid.one-value .reading-label{padding-inline:4px}
 .trace-grid.one-value .series-label{gap:4px}
}
.reading-label{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;padding:6px 7px;gap:6px}
div.reading-label{color:var(--sherlock-text);font-size:12px;border-bottom:1px solid var(--rule);padding-block:2px 6px}
.reading-label>:not(:first-child){text-align:right}
.trace-grid.hourly-values{grid-template-columns:minmax(0,1.65fr) var(--hour-columns)}
.hourly-values .hour-unit{font-variant-numeric:tabular-nums}
@container reading (max-width:475px){
 .hourly-values div.reading-label{align-items:start;padding:4px 5px;line-height:1.32}
 .hourly-values button.reading-label{padding-inline:5px}
 .hourly-values .hour-unit{display:block;white-space:nowrap;font-weight:420;color:var(--muted)}
 .hourly-values .hour-separator{display:none}
}
@container reading (max-width:300px){
 .hourly-values .reading-label{font-size:12px}
 .hourly-values :is(div,button).reading-label{gap:3px;padding-inline:2px}
 .hourly-values div.reading-label,.hourly-values div.reading-label .hint{font-size:11px}
 .hourly-values .series-label{gap:3px}
 .hourly-values .series-label svg{width:11px}
}
.trace-grid.context-lines{grid-template-columns:minmax(0,1fr) minmax(78px,1.12fr) minmax(0,1fr) minmax(0,1.05fr)}
.context-lines .reading-label{gap:12px}
.context-lines .reading-label+.reading-label+button{border-top:1px solid var(--rule);border-radius:0}
.context-lines .reading-label:has(+[aria-pressed=true]),.context-lines button[aria-pressed=true]{border-color:transparent}
.context-lines .reading-label .trace-local{text-align:center;line-height:1.3;font-size:12px}
.trace-local .mini{height:24px}
.context-lines .reading-label .trace-delta{color:var(--muted);font-weight:400}
@container reading (max-width:500px){
 .trace-grid.context-lines{grid-template-columns:minmax(0,1fr) minmax(0,1.07fr) minmax(0,1.22fr)}
 .trace-local{display:none}
 .context-lines .reading-label{gap:6px}
}
@container reading (max-width:324px){
 .trace-grid.context-lines{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr)}
 .trace-delta{display:none}
}
.trace-grid.trace-fixings{
 grid-template-columns:minmax(max-content,1.24fr) minmax(max-content,1fr) minmax(max-content,1.06fr) minmax(max-content,.94fr);
 border-top:1px solid var(--rule)
}
.trace-fixings .reading-label{border-radius:0;gap:8px;border-bottom:1px solid var(--rule);padding:7px 6px}
.trace-fixings div.reading-label{color:var(--muted);font-size:12px}
.trace-fixings button[aria-pressed=true]{box-shadow:inset 2px 0 var(--plot-color)}
.trace-fixings .converted{font-weight:600}
.trace-fixings .leg{color:var(--muted)}
.trace-fixings .relative{font-variant-numeric:tabular-nums}
.trace-fixings .series-label{font-weight:530;overflow-wrap:normal;white-space:nowrap}
.trace-fixings .series-label .name-local{color:var(--muted);font-size:12px}
.trace-fixing-note,.trace-basis{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;
 gap:3px 10px;text-wrap:pretty}
.trace-fixing-note{font-size:12px;margin-bottom:2px}
.trace-fixing-note b{font-weight:600;font-size:14px}
.trace-fixing-note .asof,.trace-basis{color:var(--muted)}
.trace-basis{padding:7px 6px 0;font-size:12px}
.trace-basis .legs{display:flex;flex-wrap:wrap;gap:1px 12px}
.trace-basis .legs span+span{border-inline-start:1px solid var(--rule);padding-inline-start:12px}
@container (width<542px){
 .trace-fixings .name-local{display:none}
}
@container (width<448px){
 .trace-grid.trace-fixings{grid-template-columns:minmax(max-content,1.06fr) minmax(max-content,1.12fr) minmax(max-content,1fr)}
 .trace-fixings .leg{display:none}
 .trace-fixings .reading-label{font-size:12px;gap:5px;padding-inline:4px}
 .trace-fixings .series-label{gap:4px}
 .trace-fixings .series-label svg{width:14px}
 .trace-basis{font-size:11px;padding-inline:4px}
}
@container (width<310px){
 .trace-fixings div.reading-label{font-size:11px}
 .trace-fixings .reading-label{font-size:11px;gap:3px}
 .trace-fixings .series-label svg{width:11px}
 .trace-fixing-note b{font-size:13px}
 .trace-basis .legs{gap:2px 8px}
 .trace-basis .legs span+span{padding-inline-start:0;border:none}
}
@container (width<252px){
 .trace-grid.trace-fixings{grid-template-columns:minmax(max-content,1fr) minmax(max-content,1.15fr) minmax(max-content,.94fr)}
 .trace-fixings .reading-label{padding-inline:3px;column-gap:3px}
 .trace-fixings .series-label{column-gap:2px}
 .trace-fixings .series-label svg{width:9px}
 .trace-fixings.long-amount .currency-code{display:block;color:var(--muted)}
 .trace-fixings.long-amount .series-label{line-height:1.32}
}
.trace-labels:has(>.trace-reports){container:report / inline-size}
.trace-grid.trace-reports{grid-template-columns:minmax(0,1.5fr) repeat(3,minmax(0,1fr)) minmax(94px,1.08fr);border-top:1px solid var(--rule)}
.trace-grid.trace-reports.first-period{grid-template-columns:minmax(0,1.4fr) 1fr 1fr}
.trace-reports .reading-label{gap:10px;padding:7px 6px;border-radius:0;border-bottom:1px solid var(--rule)}
.trace-reports button[aria-pressed=true]{box-shadow:inset 2px 0 var(--plot-color)}
.trace-reports div.reading-label,.trace-reports .report-date,.trace-reports .report-before{color:var(--muted)}
.trace-reports .report-code,.trace-reports .report-date{font-size:12px}
.trace-reports .report-code{color:var(--muted);font-weight:400}
.trace-reports .series-label{font-weight:530}
.trace-reports .report-value{font-weight:630}
@container report (width<820px){
 .trace-reports:not(.first-period) .report-code{display:none}
}
@container report (width<555px){
 .trace-grid.trace-reports:not(.first-period){grid-template-columns:minmax(0,1.35fr) repeat(3,minmax(0,1fr))}
 .trace-reports:not(.first-period) .report-date,.trace-reports .report-code{display:none}
 .trace-reports .reading-label{gap:6px;padding-inline:4px;font-size:12px}
 .trace-reports .series-label{gap:5px}
}
@container report (width<405px){
 .trace-grid.trace-reports:not(.first-period){grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.08fr)}
 .trace-reports .report-before{display:none}
 .trace-reports .series-label svg{width:14px}
 .trace-reports div.reading-label{font-size:11px}
 .trace-reports .reading-label{padding-inline:3px;gap:4px}
}
@container report (width<277px){
 .trace-grid.trace-reports:not(.first-period),.trace-grid.trace-reports.first-period{grid-template-columns:minmax(0,1.13fr) minmax(0,1fr)}
 .trace-reports .report-date,.trace-reports .report-change{display:none}
 .trace-reports .series-label{gap:3px}
}
.series-label{display:flex;align-items:center;gap:7px}
.series-label svg{flex:none}
.row .context{grid-column:1/-1;flex:1 0 100%;text-align:left;order:5;font-size:12px;margin-top:3px;color:var(--muted)}
.row.with-context{padding-block:8px}
.repository-list{--name-inset:7px}
.repository-list .row .name{padding-inline-start:var(--name-inset);gap:0}
.repository-list .ordinal{width:20px}
.repository-list:not(:has(>.row:nth-child(7))){max-height:none}
@container (min-width:641px){
 .rank-slot:has(>.repository-list):not(:has(>.repository-list>.row:nth-child(7))){display:grid}
 .repository-list:not(:has(>.row:nth-child(7))){grid-template-rows:auto;grid-auto-rows:minmax(min-content,1fr)}
}
.repository-list .name>span,.repository-detail .point-picker>span{line-height:1.38}
.repo-namespace,.repo-title{display:inline-block;vertical-align:baseline;max-width:100%;overflow-wrap:anywhere}
.repo-namespace{color:var(--muted);font-size:12px;font-weight:440}
.repo-title{font-weight:560}
.repository-list .context{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 12px;margin-top:4px;padding-inline-start:calc(20px + var(--name-inset))}
.repository-list .context span{overflow-wrap:anywhere}
.repository-list .row .bar .track{height:7px}
.repository-list .track .zero{display:none}
.repository-list .row.with-context{align-content:center}
.repository-list .bar .fill{background:color-mix(in srgb,var(--action) 61%,var(--paper))}
.repository-list .row[aria-pressed=true] .fill{background:var(--action)}
.repository-list.record-list .row[aria-pressed=true]{border-color:var(--rule);border-inline-start-color:var(--action)}
.repository-list .value{white-space:nowrap}
.repository-list .labels .value{white-space:normal}
.repository-list .labels .name{padding-inline-start:8px}
.band:has(>.rank-slot:first-child>.repository-list):has(>.inspect-slot:last-child){
 display:grid;grid-template-columns:minmax(0,1.5fr) minmax(266px,1fr);align-items:stretch;gap:12px 16px
}
.rank-slot:has(>.repository-list)+.inspect-slot{border-inline-start:1px solid var(--rule);padding-inline-start:16px}
.band:has(>.matrix-slot:first-child+.inspect-slot:last-child>.repository-detail){
 display:grid;grid-template-columns:minmax(0,1.6fr) minmax(278px,1fr);align-items:start;gap:12px 16px
}
.matrix-slot+.inspect-slot:has(>.repository-detail){border-inline-start:1px solid var(--rule);padding-inline-start:16px}
@container (max-width:657px){
 .band:has(>.matrix-slot:first-child+.inspect-slot:last-child>.repository-detail){grid-template-columns:minmax(0,1fr);gap:9px}
 .matrix-slot+.inspect-slot:has(>.repository-detail){padding:6px 0 0;border-inline-start:0;border-top:1px solid var(--rule)}
 .matrix-slot:has(.field-row:last-child):not(:has(.column-guide))+.inspect-slot:has(>.repository-detail){border-top:0;padding-top:0}
}
.repository-detail .stepper{justify-content:space-between}
.repository-detail .point-picker{justify-content:center;text-align:center}
.repository-detail .measures{display:flex;flex-wrap:wrap;gap:7px 12px;align-items:baseline}
.repository-detail .measures>div{order:0;flex:auto}
.repository-detail .measures>div+div{border-inline-start:1px solid var(--rule);padding-inline-start:10px}
.repository-detail .measures b{font-size:clamp(16px,6cqi,20px);font-variant-numeric:tabular-nums}
.repository-detail dl.facts{display:grid;grid-template-columns:minmax(0,max-content) minmax(0,1fr);gap:3px 14px;padding-top:8px;border-top:1px solid var(--rule)}
.repository-detail dl.facts>div{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:baseline}
.repository-detail .description{font-weight:420;text-wrap:pretty}
.repository-actions{display:flex;gap:3px 10px;flex-wrap:wrap;align-items:baseline;justify-content:flex-end;border-top:1px solid var(--rule);padding-top:6px}
@container (max-width:640px){
 .band:has(>.rank-slot:first-child>.repository-list):has(>.inspect-slot:last-child){grid-template-columns:minmax(0,1fr);gap:8px}
 .rank-slot:has(>.repository-list)+.inspect-slot{border:0;padding:0}
}
@container (max-width:390px){
 .repository-list.record-list{display:grid;--name-inset:2px}
 .repository-list .row{display:grid;grid-template-columns:subgrid;padding:7px 1px;gap:0;align-items:center}
 .repository-list .row.labels{padding-block:2px}
 .repository-list .row :is(.value,.bar){order:0;min-width:0}
 .repository-list .row .narrow{display:none}
 .repository-list .row .bar{padding-inline:6px}
 .repository-list .context{gap:1px 9px}
}
@container (max-width:314px){
 .repository-list.record-list{display:block}
 .repository-list .row.labels{display:none}
 .repository-list button.row{grid-template-columns:minmax(0,1fr) auto;gap:4px}
 .repository-list .row .bar{order:2;grid-column:1/-1;padding:1px 2px 1px 22px}
 .repository-list .context{margin:0}
 .repository-detail .measures{gap:6px 7px}
 .repository-detail .measures>div+div{padding-inline-start:7px}
 .repository-detail dl.facts{gap:4px 8px}
}
@container (max-width:226px){
 .repository-detail .measures>div+div{padding:0;border:0}
 .repository-detail dl.facts{grid-template-columns:minmax(0,1fr)}
}
@container (max-width:289px){
 .measures b{font-size:16px}.frequency{gap:4px}
 .offset-head{gap:4px}
 .offset-list{grid-template-columns:1fr auto}.offset-row{grid-template-columns:subgrid}
 .offset-name{grid-column:1/-1}.offset-value{text-align:left}
 .offset-row:not([aria-pressed=true]) .offset-rail{grid-row:3}
 .description{font-size:12px}
}
`

// Trusted rendering code, also serialized into the isolated preview. All
// views consume the same selection. Controls only address retained records,
// measures and ticks. No requests, selectors or links come from a recipe.
export function drawObservation(p,part,ctx){
 const {node,el,btn,named,pick,vec,fmt,withUnit,pigment,scale,choose,navigate,
  d,s,measures,active,person,current,data,bins,axis,setAxis,hasInspect}=ctx
 const finite=Number.isFinite
 const value=(r,m)=>m.series[r]?.values[current]
 const units=m=>m.name+(m.unit?' · '+m.unit:'')
 const label=(r,m)=>withUnit(value(r,m),m.unit)
 const who=s.people[person]
 const order=s.ranked
 const group=el(p,'div','observations '+part)
 const context=d.record
 const event=context?.eventTime!==undefined
 const name=i=>d.series[i].name
 const title=i=>name(i)+(event?' · '+data.rows[i][context.eventTime]:'')
 const set=(i,j=current)=>choose(i,j)
 const inspect=(i,keys)=>{
  const list=el(group,'dl',event?'facts event-facts':'facts')
  for(const k of keys){
   const part=el(list,'div')
   el(part,'dt','hint',data.columns[k])
   el(part,'dd','',data.rows[i][k]??'—')
  }
 }
 const chooseRecord=(slot,entries,index,action,key='select-record')=>{
  const bar=el(slot,'div','stepper')
  const n=entries.length
  const go=k=>{if(k>=0&&k<n)action(entries[k])}
  if(n===1){el(bar,'strong','',title(entries[0]));return}
  named(btn(bar,'square','‹',()=>go(index-1),key+'-prev'),'上一项').disabled=index<=0
  if((ctx.groupAt||event) && key==='select-record'){
   // Keep all location names in the native menu. The selected event's
   // untruncated name and source are already in the adjacent detail.
   const menu=el(bar,'div','earth-pick')
   const summary=el(menu,'span','','事件 '+(index+1)+' / '+n)
   summary.setAttribute('aria-hidden','true')
   el(summary,'span','hint','切换 ▾')
   pick(menu,entries.map(title),index,'查看记录',go,key)
  }else if(key==='point-record'||ctx.repositoryName){
   // The visible label can wrap in narrow cards. Keep the actual native
   // selector for keyboard and assistive navigation.
   const menu=el(bar,'div','point-picker')
   const text=title(entries[index])
   const shown=ctx.repositoryName?ctx.repositoryName(menu,text):el(menu,'span','',text)
   shown.setAttribute('aria-hidden','true')
   pick(menu,entries.map(title),index,ctx.repositoryName?'按当前排名选择仓库':'查看记录',go,key)
  }else pick(bar,entries.map(title),index,'查看记录',go,key)
  named(btn(bar,'square','›',()=>go(index+1),key+'-next'),'下一项').disabled=index>=n-1
 }
 if(part==='inspect'){
  const indices=ctx.subset??s.people.map(r=>r.i)
  const ranked=ctx.subset?order.filter(r=>indices.includes(r.i)):order
  if(indices.length>1){
   chooseRecord(group,indices,indices.indexOf(person),i=>set(i))
  }
  const project=ctx.repositoryName&&indices.length>1
  if(project)group.classList.add('repository-detail')
  else{
   const titleRow=el(group,'div','record-heading')
   el(titleRow,'strong','',name(person))
   ctx.sourceLink(titleRow,person,'inspect',ctx.groupAt?'USGS 详情':undefined)
  }
  const facts=el(group,'div','facts measures')
  for(const [idx,m] of measures.entries()){
   const box=el(facts,'div')
   const here=idx===active
   if(here)box.className='picked'
   const top=el(box,'span','hint',m.name||'数值')
   if(ctx.groupAt&&m.name==='深度')el(top,'span','depth-name',ctx.groupAt[person].label)
   const v=value(person,m)
   if(here&&ranked.length>1&&v===ranked[0].level){
    el(top,'span','high-tag',ranked[1].level===v?'并列最高':'最高')
   }
   // Preserve reported precision on the selected event. A rounded
   // depth can otherwise appear on the far side of a bin boundary.
   el(box,'b','',event&&finite(v)?ctx.exact(v):fmt(v))
   if(m.unit)el(box,'span','unit',m.unit)
   if((ctx.groupAt||ctx.occurrence)&&finite(v)&&indices.length>1){
    const values=indices.map(i=>value(i,m)).filter(finite)
    const low=Math.min(...values),high=Math.max(...values)
    if(high>low){
     const axis=el(box,'div','event-scale')
     axis.setAttribute('role','img')
     named(axis,'所选范围内'+m.name+'范围 '+withUnit(low,m.unit)+' 至 '+withUnit(high,m.unit)+'，当前 '+withUnit(v,m.unit))
     const dot=el(axis,'i')
     dot.style.left=100*scale(v,low,high)+'%'
     if(ctx.groupAt&&m.name==='深度')dot.style.setProperty('--marker',ctx.groupAt[person].color)
     const limits=el(box,'div','event-limits')
     el(limits,'span','',fmt(low))
     el(limits,'span','',fmt(high))
    }
   }
  }
  if(context?.detail?.length)inspect(person,context.detail)
  if(context?.description!==undefined){
   const intro=data.rows[person][context.description]
   if(intro)el(group,'div','description',intro)
  }
  const actions=project?el(group,'div','repository-actions'):group
  if(ranked.length>1&&ranked[0].i!==person){
   const jump=project?'查看 '+d.name+' 最高项':(indices.length<s.people.length?'定位组内':'定位')+(d.name||'数值')+'最高项'
   btn(actions,'link jump',jump,()=>set(ranked[0].i),'highest')
  }
  if(project)ctx.sourceLink(actions,person,'inspect')
  return
 }

 if(part==='offset'){
  const ref=finite(who.level)?who:order[0]
  if(!ref){el(group,'span','hint','本期没有可比较的数值');return}
  const head=el(group,'div','offset-head')
  el(head,'span','hint','参照')
  pick(head,order.map(r=>r.name),order.indexOf(ref),'参照对象',i=>set(order[i].i),'against')
  el(head,'span','hint','差额'+(s.differenceUnit?'（'+s.differenceUnit+'）':''))
  const start=scale(ref.level,s.min,s.max)*100
  const list=el(group,'div','offset-list record-list')
  for(const r of [...order,...s.people.filter(r=>!finite(r.level))]){
   const same=ref===r,has=finite(r.level)
   const delta=has&&finite(r.level-ref.level)?r.level-ref.level:null
   const b=btn(list,'offset-row','',()=>set(r.i),'offset-'+r.i)
   b.disabled=!has
   b.setAttribute('aria-pressed',String(same))
   named(b,title(r.i)+'，'+withUnit(r.level,s.unit)+'，'+(same?'当前参照':'比'+ref.name+' '+withUnit(delta,s.differenceUnit,true)+'，设为参照'))
   el(b,'strong','offset-name',r.name)
   el(b,'b','offset-value',fmt(r.level))
   const rail=el(b,'span','offset-rail')
   if(has){
    const end=scale(r.level,s.min,s.max)*100
    const line=el(rail,'i','offset-line')
    line.style.left=Math.min(start,end)+'%'
    line.style.width=Math.abs(start-end)+'%'
    const point=el(rail,'i','offset-point')
    point.style.left=end+'%'
    el(rail,'i','offset-base').style.left=start+'%'
   }
   el(b,'span','offset-change',same?'基准':fmt(delta,true))
  }
  return
 }
 if(part==='bins'){
  const results=bins(s.people)
  const head=el(group,'div','frequency-title')
  el(head,'strong','',(d.name||'数值')+'分布'+(s.unit?'（'+s.unit+'）':''))
  el(head,'span','hint',order.length+' 条'+(s.people.length>order.length?' · 另有 '+(s.people.length-order.length)+' 条缺测':''))
  if(!results.length){el(group,'div','hint','本期可用数值不足以划分区间');return}
  const max=Math.max(...results.map(r=>r.items.length))
  const list=el(group,'div','frequencies')
  for(const [i,{from,to,items}]of results.entries()){
   const index=items.indexOf(person),n=items.length,next=items[(index+1)%n]
   const exact=n=>Number(n).toLocaleString('zh-CN',{maximumSignificantDigits:14})
   const range=from===to?exact(from):exact(from)+' – <'+exact(to)
   const hit=btn(list,'frequency','',()=>set(next),'frequency-'+i)
   hit.disabled=!n
   hit.setAttribute('aria-pressed',String(index>=0))
   // Count only records with this measurement. The bar uses the
   // largest bin as its scale, the share uses the full valid sample.
   const share=event&&order.length?(100*n/order.length).toFixed(1).replace(/\.0$/u,'')+'%':''
   named(hit,(from===to?exact(from):'从 '+exact(from)+' 到小于 '+exact(to))+'，'+n+' 条'+(share?'，占 '+share:'')+(n?'，查看'+title(next):''))
   el(hit,'span','',range)
   const key=el(hit,'span','meter')
   el(key,'i').style.width=(100*n/max)+'%'
   el(hit,'strong','',n)
   if(share)el(hit,'span','bin-share',share)
  }
  const within=results.find(r=>r.items.includes(person))?.items
  if(within?.length){
   const cursor=within.indexOf(person)
   // Compare records inside the selected interval only. The current
   // record stays in one of the first two rows even at reduced heights.
   const detail=event?p.previousElementSibling:null
   if(within.length>1&&detail?.classList.contains('inspect-slot')&&detail.querySelector('.event-facts')){
    const other=measures.find((_,i)=>i!==active)
    const clock=context.eventTime
    const zone=data.columns[clock]?.match(/（(.+?)）/u)?.[1]??''
    const table=el(el(detail,'div','bin-peers'),'div','bin-table')
    const labels=el(table,'div','bin-column-labels')
    el(labels,'span','',zone?'时间 · '+zone:'发生时间')
    el(labels,'span','','同组震中')
    el(labels,'span','',units(d))
    if(other)el(labels,'span','secondary-unit',units(other))
    const start=Math.max(0,cursor-1)
    for(const i of within.slice(start,start+5)){
     const row=btn(table,'bin-peer','',()=>set(i),'bin-peer-'+i)
     row.setAttribute('aria-pressed',String(i===person))
     const stamp=String(data.rows[i][clock]??'—')
     const caption=title(i)+' '+zone+'，'+[d,other].filter(Boolean)
      .map(m=>m.name+' '+ctx.exact(value(i,m))+(m.unit?' '+m.unit:'')).join('，')
     named(row,caption)
     row.title=caption
     el(row,'span','',stamp.replace(/^\d{4}-(\d\d-\d\d \d\d:\d\d):\d\d$/u,'$1'))
     el(row,'span','bin-place',name(i))
     el(row,'span','',ctx.exact(value(i,d)))
     if(other)el(row,'span','secondary-unit',finite(value(i,other))?ctx.exact(value(i,other)):'—')
    }
   }
   const selected=el(group,'div','bin-choice')
   el(selected,'span','hint','区间内 '+(cursor+1)+' / '+within.length)
   if(within.length>1){
    btn(selected,'link','下一条',()=>set(within[(cursor+1)%within.length]),'bin-next')
   }
   if(!hasInspect)el(selected,'strong','',who.name+' · '+withUnit(who.level,s.unit))
  }
  return
 }
 // The plot scales inside the container. Axis text is in the DOM, not a
 // stretched SVG. Only marks and paths occupy the normalized plot area.
 const box=(labels,unit='')=>{
  const body=el(group,'div','plot-area')
  const gutter=el(body,'div','plot-axis')
  for(const str of labels)el(gutter,'span','',str+unit)
  const chart=el(body,'div','field')
  labels.forEach((value,i)=>{
   const origin=value==='0'&&i>0&&i<labels.length-1
   el(chart,'i','h-line'+(origin?' zero':'')).style.top=(i*100/(labels.length-1))+'%'
  })
  el(body,'span')
  const axis=el(body,'div','x-axis')
  const info=el(chart,'span','preview')
  info.hidden=true
  const tip=(msg,x,y)=>{
   info.style.left=Math.min(.68,Math.max(0,x))*100+'%'
   info.style.top=y>.54?'5px':'auto'
   info.style.bottom=y>.54?'auto':'5px'
   info.style.transform='translateX('+(x>.68?'-53%':x>.32?'-32%':'0%')+')'
   info.textContent=msg
   info.hidden=false
  }
  const hide=()=>{info.hidden=true}
  chart.addEventListener('pointerleave',hide)
  return {chart,axis,tip,hide}
 }
 const domain=values=>{
  const low=Math.min(...values),high=Math.max(...values)
  const range=high-low
  if(!finite(range))return
  if(!range){
   const half=Math.max(Math.abs(low)*.05,1)
   return [low-half,high+half]
  }
  return [low,high]
 }
 const tick=n=>n.toLocaleString('zh-CN',Math.abs(n)>=1e6?{notation:'compact',maximumFractionDigits:2}:{maximumSignificantDigits:6})
 if(part==='scatter'){
  const x=measures[axis],y=d
  const points=s.people.filter(r=>finite(r.level)&&finite(value(r.i,x)))
  const head=el(group,'div','scatter-caption')
  const verticalTitle=el(head,'div','scatter-ordinate')
  el(verticalTitle,'span','hint','纵轴')
  el(verticalTitle,'strong','',units(d))
  el(verticalTitle,'span','hint',points.length+' / '+s.people.length+' 条可对照')
  const axisMenu=el(head,'div','x-measure')
  el(axisMenu,'span','hint','横轴')
  if(measures.length>2){
   const choices=measures.filter(m=>m!==d)
   pick(axisMenu,choices.map(units),choices.indexOf(x),'横轴指标',j=>setAxis(measures.indexOf(choices[j])),'scatter-measure')
  }else el(axisMenu,'span','',units(x))
  if(!points.length){el(group,'span','hint','两个指标没有共同的有效记录');return}
  // Use three evenly spaced major ticks. Keep a measured origin on
  // both axes for narrow ranges, and never round the observations.
  const limits=values=>{
   const raw=domain(values)
   if(!raw||raw.some(v=>!finite(v)))return raw
   const [lo,hi]=raw,span=hi-lo
   if(span<=0||!finite(span))return raw
   const exp=10**Math.floor(Math.log10(span/2))
   if(!finite(exp)||exp<=0)return raw
   for(const factor of [1,1.25,1.5,2,2.5,3,4,5,6,7.5,8,10,12,15]){
    const step=factor*exp
    if(step*2<span||step*2>span*1.55)continue
    for(const grid of [step,exp/2]){
     const center=Math.round((lo+span/2)/grid)*grid
     const a=center-step,b=center+step
     if(a>lo||b<hi||a===b||![a,b].every(finite)||a<0&&lo>=0||b>0&&hi<=0)continue
     if(values.every(Number.isInteger)&&![a,b,center].every(Number.isInteger))continue
     return [a,b]
    }
   }
   return raw
  }
  const horizontal=limits(points.map(r=>value(r.i,x)))
  const vertical=limits(points.map(r=>r.level))
  if(!horizontal||!vertical)return
  const [xl,xh]=horizontal,[yl,yh]=vertical
  const {chart,axis:bottom,tip,hide}=box([tick(yh),tick(yl+(yh-yl)/2),tick(yl)])
  chart.setAttribute('role','group')
  chart.setAttribute('aria-label',units(d)+'与'+units(x)+'关系')
  for(const str of [tick(xl),tick(xl+(xh-xl)/2),tick(xh)])el(bottom,'span','',str)
  const few=!event&&points.length<=6,tags=[]
  group.classList.toggle('few',few)
  // Index the original measurements, never rounded coordinates or
  // formatted captions. Independent events can occupy the same pixel.
  const sites=new Map(),dots=[]
  const reading=(i,m)=>event?ctx.exact(value(i,m))+(m.unit?' '+m.unit:''):label(i,m)
  for(const {i,level} of points){
   const key=value(i,x)+'|'+level
   if(!sites.has(key))sites.set(key,{xx:scale(value(i,x),xl,xh),yy:1-scale(level,yl,yh),members:[]})
   const site=sites.get(key)
   const caption=title(i)+' · '+d.name+' '+reading(i,d)+' · '+x.name+' '+reading(i,x)
   const dot={i,caption,site}
   site.members.push(dot)
   dots.push(dot)
  }
  // Two 17px hit regions may overlap. Resolve the closest position in
  // screen coordinates, including when the entire board is zoomed.
  const nearest=(e,site)=>{
   const {left,top,width,height}=chart.getBoundingClientRect()
   let best=Infinity
   for(const candidate of sites.values()){
    const dx=e.clientX-left-candidate.xx*width,dy=e.clientY-top-candidate.yy*height
    const distance=dx*dx+dy*dy
    if(distance<best){best=distance;site=candidate}
   }
   return site
  }
  const at=({members},advance=false)=>{
   const selected=members.findIndex(m=>m.i===person)
   return members[selected<0?0:(selected+(advance?1:0))%members.length]
  }
  let highlighted
  const leave=()=>{highlighted?.classList.remove('matched');highlighted=null;hide()}
  const show=(e,site)=>{
   const here=nearest(e,site),member=at(here)
   if(highlighted===member.button)return
   leave()
   highlighted=member.button
   highlighted.classList.add('matched')
   const suffix=here.members.length>1?' · 同点 '+here.members.length+' 条，点击切换':''
   tip(member.caption+suffix,here.xx,here.yy)
  }
  for(const dot of dots){
   const {i,caption,site}=dot,{xx,yy,members}=site
   const point=btn(chart,'plot-dot','',e=>set(e.detail?at(nearest(e,site),true).i:i),'scatter-'+i)
   dot.button=point
   point.setAttribute('aria-label',caption)
   point.setAttribute('aria-pressed',String(i===person))
   point.style.left=(xx*100)+'%'
   point.style.top=(yy*100)+'%'
   const shared=!few&&members.length>1&&members[0]===dot
   if(few||shared){
    const line=el(chart,'i','point-leader')
    const text=shared?
     btn(chart,'point-label coincident',members.length+'条',()=>set(at(site,true).i),'coincident-'+i):
     btn(chart,'point-label',name(i),()=>set(i),'point-label-'+i)
    if(shared){
     named(text,'同一位置有 '+members.length+' 条，切换至 '+at(site,true).caption)
    }else{
     text.tabIndex=-1
     text.title=caption
    }
    // A shortened repository name is useful only if it remains unique.
    // Preserve the complete identifier for speech, focus and the tooltip.
    if(few&&context?.link==='原仓库'&&name(i).includes('/')){
     const slash=name(i).indexOf('/')+1,suffix=name(i).slice(slash)
     if(suffix&&points.filter(r=>name(r.i).endsWith('/'+suffix)).length===1){
      text.setAttribute('aria-label',name(i))
      text.textContent=''
      el(text,'span','',name(i).slice(0,slash))
      text.append(suffix)
     }
    }
    text.setAttribute('aria-pressed',String(shared?at(site).i===person:i===person))
    text.hidden=line.hidden=true
    tags.push({xx,yy,text,line})
   }
   point.addEventListener('pointerenter',e=>show(e,site))
   point.addEventListener('pointermove',e=>show(e,site))
   point.addEventListener('pointerleave',leave)
   point.addEventListener('focusin',()=>{if(point.matches(':focus-visible'))tip(caption,xx,yy)})
   point.addEventListener('blur',leave)
  }
  // Small comparisons are much easier to read with direct labels.
  // Place them in the chart's own coordinates, excluding every mark
  // and earlier label. A coincident mark keeps its exact location;
  // separate labels provide independent targets for both observations.
  ctx.onResize(chart,()=>{
   const w=chart.clientWidth,h=chart.clientHeight
   if(!w||!h)return
   const ticks=bottom.children,mid=ticks[1]
   mid.hidden=false
   mid.hidden=ticks[0].offsetWidth+mid.offsetWidth/2+6>w/2||
    ticks[2].offsetWidth+mid.offsetWidth/2+6>w/2
   const marks=Array.from(sites.values(),({xx,yy})=>[w*xx-11,h*yy-11,22,22])
   const busy=[...marks],leaders=[]
   // Test the two card axes and the normal of the segment. A label
   // must neither cover an earlier leader nor send its own through text.
   const cuts=([x,y,a,b],[sx,sy,dx,dy])=>Math.abs(x+a/2-sx-dx/2)*2<a+Math.abs(dx)&&
    Math.abs(y+b/2-sy-dy/2)*2<b+Math.abs(dy)&&
    Math.abs((x+a/2-sx)*dy-(y+b/2-sy)*dx)*2<a*Math.abs(dy)+b*Math.abs(dx)
   const vacant=(x,y,a,b)=>x>=0&&y>=1&&x+a<=w+.1&&y+b<=h&&
    !busy.some(([l,t,width,height])=>x<l+width&&x+a>l&&y<t+height&&y+b>t)&&
    !leaders.some(path=>cuts([x,y,a,b],path))
   // Place stacks top to bottom. Fit long names at the edges first
   // and keep the keyboard order tied to the original records.
   const ordered=tags.slice().sort((a,b)=>few?Math.abs(b.yy-.5)-Math.abs(a.yy-.5):a.yy-b.yy)
   for(const {xx,yy,text,line} of ordered){
    line.hidden=true
    if(text.hidden){
     text.style.visibility='hidden'
     text.hidden=false
    }
    const owner=text.firstElementChild
    if(owner){
     owner.hidden=false
     owner.hidden=text.scrollWidth>text.clientWidth+1
    }
    const x=w*xx,y=h*yy,a=text.offsetWidth,b=text.offsetHeight
    const clampX=u=>Math.min(w-a,Math.max(0,u))
    const clampY=v=>Math.min(h-b,Math.max(1,v))
    const above=y-12-b,below=y+12,center=clampX(x-a/2)
    const adjacent=[[x+11,clampY(y-b/2)],[x-11-a,clampY(y-b/2)]]
    const slots=[...(xx>.5?adjacent.reverse():adjacent)]
    for(const [u,v]of adjacent)for(const dy of [-6,6])slots.push([u,clampY(v+dy)])
    slots.push([center,above],[center,below])
    for(const dist of [0,1,2]){
     for(const u of [x+9,x-a-9,center])for(const v of [above-dist*(b+3),below+dist*(b+3)])
      slots.push([clampX(u),v])
    }
    // The closest empty rectangle can have another dot between it
    // and this mark. Check the actual visible leader segment, starting
    // just outside the marker. Search a free side before moving farther.
    const clear=(u,v)=>{
     const dx=Math.max(u,Math.min(u+a,x))-x,dy=Math.max(v,Math.min(v+b,y))-y
     const length=Math.hypot(dx,dy)
     if(length<=18)return true
     for(let j=marks.length;j<busy.length;j++)if(cuts(busy[j],[x,y,dx,dy]))return false
     return !marks.some(([l,t])=>{
      const sx=l+11-x,sy=t+11-y
      const f=Math.max(8/length,Math.min(1,(sx*dx+sy*dy)/(length*length)))
      return Math.hypot(sx-f*dx,sy-f*dy)<7
     })
    }
    for(const offset of [13,16,18,24,32,44,56,72,96]){
     for(const u of [x+offset,x-a-offset])for(const v of [y-b/2,above,below,above-10,below+10])
      slots.push([clampX(u),clampY(v)])
    }
    let slot=slots.find(([u,v])=>vacant(u,v,a,b)&&clear(u,v))
    if(!slot){
     // Two close points can exhaust the same set of preferred slots.
     // Try the nearest free edge, using actual text and mark bounds.
     let best=Infinity
     for(const [l,t,width,height] of busy){
      for(const u of [clampX(l-a-1),clampX(l+width+1),center,0,w-a]){
       for(const v of [clampY(t-b-1),clampY(t+height+1),clampY(y-b/2),1,h-b]){
        const dx=Math.max(u,Math.min(u+a,x))-x,dy=Math.max(v,Math.min(v+b,y))-y
        const cost=dx*dx+dy*dy
        if(cost<best&&vacant(u,v,a,b)&&clear(u,v)){best=cost;slot=[u,v]}
       }
      }
     }
    }
    if(!slot){text.hidden=true;continue}
    const [u,v]=slot
    busy.push([u-2,v-2,a+4,b+4])
    text.style.left=u+'px';text.style.top=v+'px'
    text.style.visibility=''
    const dx=Math.max(u,Math.min(u+a,x))-x,dy=Math.max(v,Math.min(v+b,y))-y
    const length=Math.hypot(dx,dy)
    if(length>18){
     line.hidden=false
     leaders.push([x,y,dx,dy])
     line.style.left=x+8*dx/length+'px';line.style.top=y+8*dy/length+'px'
     line.style.width=length-8+'px'
     line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)'
    }
   }
  })
  if(!hasInspect){
   const selection=el(group,'div','point-selection')
   chooseRecord(selection,s.people.map(r=>r.i),person,i=>set(i),'point-record')
   const detail=el(selection,'div','point-details')
   for(const m of [x,d]){
    const read=el(detail,'span')
    el(read,'span','hint',m.name)
    el(read,'b','',label(person,m))
   }
  }else if(!finite(value(person,x))||!finite(who.level))el(group,'span','hint','选中项缺测，未绘制该点')
  return
 }

 if(part!=='trace')return
 // Interval totals belong to the following hour. Keep their zero
 // baseline and draw one bar per place inside the exact clock cell.
 const observed=d.series.flatMap(r=>r.values).filter(finite)
 const totals=d.clock&&d.name==='下一小时降水量'&&d.unit==='mm'&&observed.every(v=>v>=0)
 // An all-zero record is a measured forecast, not an empty chart.
 // Missing or negative cells keep the original scale and coverage marks.
 const dry=totals&&d.ticks.length>1&&d.series.length>0&&d.series.every(r=>
  r.values.length===d.ticks.length&&d.ticks.every((_,i)=>r.values[i]===0))
 const cap=totals&&observed.length?[0,Math.max(...observed)||1]:domain(observed)
 if(!cap){
  el(group,'span','period-empty','所选时段没有可用观测，请扩大区间或查看原始数据。')
  return
 }
 // Geometry and tick labels use the same limits. Choose a small set
 // of evenly spaced decimal marks enclosing every observation. Include
 // zero for series that cross it, including very asymmetric declines.
 const steps=([bottom,top])=>{
  const span=top-bottom
  const fallback=[bottom,bottom+span/2,top]
  if(!(finite(span)&&span>0))return fallback
  const size=10**Math.floor(Math.log10(span/4))
  let best=Infinity,labels=fallback
  for(const multiple of [1,1.5,2,2.5,3,4,5,6,7.5,8,10,15,20]){
   const step=multiple*size
   if(!finite(step)||step<=0)continue
   const p=Math.floor(bottom/step+1e-9),q=Math.ceil(top/step-1e-9),count=q-p
   if(count<2||count>4||!Number.isSafeInteger(p)||!Number.isSafeInteger(q))continue
   const ticks=Array.from({length:count+1},(_,j)=>Number(((p+j)*step).toPrecision(13)))
   if(ticks[0]>bottom||ticks.at(-1)<top||!ticks.every(finite)||
      new Set(ticks.map(tick)).size!==ticks.length)continue
   const cost=(ticks.at(-1)-ticks[0])/span+.14*Math.abs(3.5-count)+
    (totals ? .015*Math.max(...ticks.map(n=>tick(n).length)):0)
   if(cost<best){best=cost;labels=ticks}
  }
  return labels
 }
 const valuesY=steps(cap)
 const lo=valuesY[0],hi=valuesY.at(-1)
 const total=d.ticks.length,last=total-1
 // Only fold a long prefix where ALL annual series are absent. Never
 // compress time between observations or hide a missing latest reading.
 // The date control and keyboard still address every original tick.
 const regularYears=!d.clock&&d.ticks.every((t,i)=>/^\d{4}$/u.test(t)&&Number(t)===Number(d.ticks[0])+i)
 const first=d.series.reduce((start,row)=>{
  const i=row.values.findIndex(finite)
  return i<0?start:Math.min(i,start)
 },total)
 const canFocus=ctx.traceFocus&&regularYears&&first>=3&&first*5>=total&&total-first>=4
 const begin=canFocus&&!ctx.fullTrace&&current>=first?first:0
 const span=Math.max(1,last-begin)
 const horizontal=i=>totals?(i+.5)/total:(i-begin)/span,vertical=v=>1-scale(v,lo,hi)
 if(canFocus){
  const head=el(group,'div','trace-coverage')
  if(begin){
   const dates=d.ticks[0]+'–'+d.ticks[first-1]
   const line=el(head,'span','trace-gap',dates+' 缺测')
   line.setAttribute('role','img')
   line.setAttribute('aria-label',dates+'，全部序列缺测')
  }else el(head,'span','','全期 '+d.ticks[0]+'–'+d.ticks[last])
  const jump=current<first
  const toggle=btn(head,'',begin?'展开全期':(jump?'跳到 ':'从 ')+d.ticks[first]+' 年'+(jump?'':'看'),
   ()=>ctx.traceFocus(!!begin,jump?first:undefined),'trace-focus')
  toggle.setAttribute('aria-expanded',String(!begin))
  named(toggle,begin?'展开全期走势，包含缺测年份':jump?'选中首个有数据的年份 '+d.ticks[first]:'从 '+d.ticks[first]+' 年开始绘图')
 }
 const paint=ctx.plotTone??pigment
 const style=i=>['','7 3','3 3','9 2 2 2','6 3 2 3','2 2','8 5','4 2'][i%8]
 // Keep compact units on the numeric scale itself. Longer names still
 // appear in the aligned readout and tooltip, without squeezing the plot.
 const suffix=['%','‰','℃','°C'].includes(d.unit)?d.unit:''
 if(dry){
  group.classList.add('dry-trace')
  const note=el(group,'div','dry-note')
  el(note,'strong','','全时段预报无降水')
  el(note,'span','hint',total+' 个时段 · 每小时 0 mm')
 }
 // Only summarize complete, consecutive local hours. The quantity at
 // 02:00 covers [02:00,03:00); keep the final hour even at midnight.
 const precipitation=()=>{
  if(!totals||dry||total<6||!['UTC','北京时间'].includes(d.zone)||
     observed.length!==total*d.series.length||!d.series.every(r=>r.values.length===total&&r.values.every(finite)))return
  const times=d.ticks.map(t=>/^\d{4}-\d\d-\d\d \d\d:00$/u.test(t)?Date.parse(t.replace(' ','T')+':00Z'):NaN)
  if(!times.every((time,j)=>finite(time)&&(!j||time===times[j-1]+3600000)))return
  const windows=[],cities=[]
  const wet=new Set()
  for(const r of s.people){
   let sum=0,peak=0,index=0,count=0
   for(let j=0;j<total;){
    if(!(r.values[j]>0)){j++;continue}
    const start=j
    let amount=0
    while(j<total&&r.values[j]>0){
     if(r.values[j]>peak){peak=r.values[j];index=j}
     wet.add(j)
     count++
     amount+=r.values[j++]
    }
    sum+=amount
    const end=new Date(times[j-1]+3600000).toISOString().slice(0,16).replace('T',' ')
    windows.push({r,start,end,amount})
   }
   if(!finite(sum))return
   cities.push({r,sum,peak,index,count})
  }
  if(!windows.length)return
  if(windows.length<=3&&wet.size<=total/3)return {windows:windows.sort((a,b)=>a.start-b.start||a.r.i-b.r.i)}
  if(cities.length<=4)return {cities}
 }
 const rain=precipitation()
 if(rain){
  const panel=el(group,'div','precip-summary')
  const title=(line,r)=>el(line,'span','place',r.name).style.setProperty('--plot-color',paint(r.i))
  if(rain.cities){
   panel.classList.add('totals')
   panel.setAttribute('role','group')
   panel.setAttribute('aria-label','所选时段降水预报')
   for(const {r,sum,peak,index,count} of rain.cities){
    // When the peak repeats, jumping to its first occurrence is
    // deterministic and never advances the hour on repeated clicks.
    const line=peak?btn(panel,'place-total','',()=>set(r.i,index),'peak-hour-'+r.i):el(panel,'div','place-total')
    title(line,r)
    const share=el(line,'span','wet-share')
    share.setAttribute('aria-hidden','true')
    share.style.setProperty('--plot-color',paint(r.i))
    share.style.setProperty('--wet',count/total*100+'%')
    el(line,'span','interval','降水 '+count+'/'+total+' 小时')
    el(line,'strong','','合计 '+tick(sum)+' mm')
    el(line,'span',peak?'jump':'hint',peak?'峰值 '+tick(peak)+' mm ›':'无降水')
    if(peak)named(line,r.name+'，'+total+' 小时内有 '+count+' 小时预报降水，合计 '+tick(sum)+
     ' mm，定位到首次峰值 '+tick(peak)+' mm，'+d.ticks[index]+' 起一小时（'+d.zone+'）')
   }
  }else{
   group.classList.add('rain-trace')
   for(const {r,start,end,amount} of rain.windows){
    const from=d.ticks[start],at=from.slice(11)+'–'+end.slice(end.startsWith(from.slice(0,10))?11:5)
    const value=tick(amount)+' mm'
    const line=btn(panel,'','',()=>set(r.i,start),'rain-'+r.i+'-'+start)
    named(line,'定位到'+r.name+' '+from+' 至 '+end+'，预计降水合计 '+value)
    title(line,r)
    const time=el(line,'span','interval')
    el(time,'span','',from.slice(5,10))
    el(time,'span','',at)
    el(line,'strong','','合计 '+value)
    el(line,'span','jump','定位')
   }
  }
 }
 const {chart,axis:bottom,tip,hide}=box(dry?[]:valuesY.slice().reverse().map(tick),suffix)
 const stamp=j=>d.clock?d.ticks[j].slice(5):d.ticks[j]
 // A blank across every series is a gap in coverage, not a run of
 // zeroes. Keep its time slots selectable. A gap in just one series
 // breaks only that line. Recompute boundaries in the current window.
 for(let start=begin;start<total;){
  if(d.series.some(r=>finite(r.values[start]))){start++;continue}
  let end=start
  while(end<last&&!d.series.some(r=>finite(r.values[end+1])))end++
  const left=totals?start/total:Math.max(0,horizontal(start-.5))
  const right=totals?(end+1)/total:Math.min(1,horizontal(end+.5))
  const gap=el(chart,'div','trace-gap')
  gap.style.left=left*100+'%'
  gap.style.width=(right-left)*100+'%'
  const dates=start===end?stamp(start):stamp(start)+'–'+stamp(end)
  gap.setAttribute('role','img')
  gap.setAttribute('aria-label',dates+'，全部序列缺测')
  const hint=el(gap,'span','','缺测')
  if(/^\d{4}(?:–\d{4})?$/u.test(dates))el(hint,'small','',dates)
  start=end+1
 }
 const axisTick=(j,cls='')=>el(bottom,'span',cls,stamp(j))
 axisTick(begin)
 if(span>1){
  const mid=begin+Math.floor(span/2)
  axisTick(mid,'center-tick').style.left=horizontal(mid)*100+'%'
 }
 axisTick(last)
 if(dry){
  d.ticks.forEach((_,j)=>{
   const slot=el(chart,'span','dry-slot')
   slot.style.cssText='left:'+j*100/total+'%;width:'+100/total+'%'
   slot.setAttribute('aria-hidden','true')
  })
 }
 const tracks=dry?null:vec(chart,'svg',{viewBox:'0 0 1000 200',preserveAspectRatio:'none','aria-hidden':true})
 const x=i=>1000*horizontal(i),y=v=>200*vertical(v)
 if(tracks)for(const row of [...s.people].sort((a,b)=>Number(a.i===person)-Number(b.i===person))){
  const color=paint(row.i),selected=person===row.i
  let path=''
  for(const [j,v] of row.values.entries()){
   if(!finite(v))continue
   if(totals){
    const step=1000/total,size=.88*step/s.people.length
    const bar={x:j*step+.06*step+size*(row.i+.04),width:.92*size,fill:color,opacity:selected?1:.76}
    // Rainfall of zero is an observation. Missing values stay blank.
    const h=v===0?2:Math.max(3,200-y(v))
    vec(tracks,'rect',{...bar,y:200-h,height:h})
    continue
   }
   const linked=finite(row.values[j-1])
   path+=(linked?'L':'M')+x(j)+','+y(v)
   if(!linked&&!finite(row.values[j+1])){
    const dot=el(chart,'span','trace-dot isolated')
    dot.style.cssText='left:'+horizontal(j)*100+'%;top:'+vertical(v)*100+'%;--plot-color:'+color
   }
  }
  if(path)vec(tracks,'path',{d:path,'vector-effect':'non-scaling-stroke',stroke:color,fill:'none',
   'stroke-linecap':'round','stroke-linejoin':'round','stroke-width':selected?2.5:1.9,'stroke-dasharray':style(row.i)||'none',opacity:1})
 }
 const strip=el(chart,'div','trace-cursor')
 strip.style.left=horizontal(current)*100+'%'
 if(totals){
  strip.style.cssText='left:'+current*100/total+'%;width:'+100/total+'%'+
   (dry?'':';background:var(--soft);border:1px solid var(--muted);border-radius:2px')
 }else for(const r of s.people)if(finite(r.level)){
  const pin=el(strip,'span','trace-dot'+(r.i===person?' current':''))
  pin.style.setProperty('--plot-color',paint(r.i))
  pin.style.top=vertical(r.level)*100+'%'
 }
 const reader=el(chart,'div','trace-reader')
 reader.setAttribute('role','slider')
 reader.setAttribute('aria-label',(d.name||'走势')+'，方向键选择时刻')
 reader.setAttribute('aria-valuemin','1')
 reader.setAttribute('aria-valuemax',String(total))
 reader.setAttribute('aria-valuenow',String(current+1))
 reader.setAttribute('aria-valuetext',d.ticks[current]+' '+s.people.map(r=>r.name+' '+withUnit(r.level,d.unit)).join('，'))
 reader.tabIndex=0
 reader.dataset.key='trace-reader'
 const locate=e=>{
  const {left,width}=reader.getBoundingClientRect()
  const ratio=width?(e.clientX-left)/width:0
  return Math.max(begin,Math.min(last,totals?Math.floor(ratio*total):begin+Math.round(ratio*span)))
 }
 const hover=el(chart,'i','trace-hover')
 hover.hidden=true
 reader.addEventListener('pointermove',e=>{
  const j=locate(e),x=horizontal(j)
  if(current===j){hover.hidden=true;hide();return}
  const msg=[stamp(j),...s.people.map(r=>r.name+' '+withUnit(r.values[j],s.unit))]
  hover.hidden=false
  hover.style.left=x*100+'%'
  tip(msg.join('\n'),x,.5)
 })
 reader.addEventListener('pointerleave',()=>{hover.hidden=true;hide()})
 reader.addEventListener('click',e=>{if(e.detail)set(person,locate(e))})
 reader.addEventListener('keydown',navigate)
 // The rates passed by the chart have been reconciled against all
 // source dates. A brushed window retains the original reference day.
 const fx=ctx.fixing
 if(fx){
  const leader=s.ranked[0]
  const tied=s.ranked.filter(r=>r.level===leader.level)
  const best=leader.level===0?'持平':withUnit(leader.level,d.unit)
  const winner=fx.items[leader.i].currency
  const money=fx.names?.[winner]||winner
  const allEqual=tied.length===s.people.length
  const note=el(group,'div','trace-fixing-note')
  const caption=allEqual?(leader.level?'相同涨跌':'与期初持平'):tied.length>1?'并列最高':money+(leader.level>0?'领涨':leader.level<0?'跌幅最小':'持平')
  el(note,'b','',caption+(leader.level?' '+best:''))
  el(note,'span','asof',d.ticks[current]+' · 折合人民币')
  group.prepend(note)
 }
 const readout=el(group,'div','trace-labels')
 const table=el(readout,'div','trace-grid')
 const columns=d.clock?measures:[d]
 // Annual filings have a known period and actual release date. Only
 // compare adjacent years in this window. Never reach outside a brush.
 const release=regularYears&&d.ledger&&data.columns[0]==='公司'&&data.columns[d.ledger.when]==='年报'
  ?d.ledger.metadata.find(i=>/^(?:披露日|披露日期|公告日期)$/u.test(data.columns[i])):undefined
 const filing=release!==undefined&&['元','万元','亿元','%'].includes(d.unit)
 const prior=filing&&current>begin&&s.people.some(r=>finite(r.values[current-1]))
 if(filing){
  table.classList.add('trace-reports')
  table.classList.toggle('first-period',!prior)
  const top=el(table,'div','reading-label')
  el(top,'span','',d.name+' · '+d.unit)
  if(prior)el(top,'span','report-before',d.ticks[current-1]+' 年')
  el(top,'span','report-value',s.at+' 年')
  if(prior)el(top,'span','report-change',d.unit==='%'?'变动 · 百分点':'较上年')
  el(top,'span','report-date','披露日')
 }
 const commonUnit=!filing&&!d.clock&&columns.length===1&&d.unit?.length>=3
 if(fx){
  table.classList.add('trace-fixings')
  // Keep a consistent first column for mixed lots. Only the smallest
  // view needs two lines, with the full number and ISO code intact.
  if(fx.items.some(item=>item.amount>=1000))table.classList.add('long-amount')
  const top=el(table,'div','reading-label')
  el(top,'span','','外币金额')
  el(top,'span','leg','每单位（元）')
  el(top,'span','','折合（元）')
  el(top,'span','','较期初')
  const {currency,prices}=fx.items[person]
  const {numerator,denominator}=prices[fx.index]
  const basis=el(readout,'div','trace-basis')
  const legs=el(basis,'div','legs')
  el(legs,'span','','EUR/CNY '+numerator)
  if(currency!=='EUR')el(legs,'span','','EUR/'+currency+' '+denominator)
  el(basis,'span','','期初 '+fx.basis)
 }
 if(!filing&&!fx&&columns.length===1&&!d.clock)table.classList.add('one-value')
 // A high-volume series can flatten the rest on the shared axis.
 // In that case add independent profiles to the actual value readout.
 const details=commonUnit&&span>=4&&s.people.length>=2&&s.people.length<=8&&
  regularYears&&!/[%‰]/u.test(d.unit)&&
  s.people.some(r=>finite(r.high)&&r.high>r.low&&r.high-r.low<(hi-lo)/5)
 if(details)table.classList.add('context-lines')
 if(commonUnit){
  const top=el(table,'div','reading-label')
  el(top,'span','hint',s.at)
  if(details){
   el(top,'div','trace-local','各自走势 · 独立纵轴')
   el(top,'div','trace-delta','较上年增减')
  }
  el(top,'span','hint',d.unit)
 }
 table.style.setProperty('--measures',String(columns.length))
 if(d.clock){
  if(columns.length===1)table.classList.add('hour-only')
  else{
   // Keep the wider rainfall label above its values in any request order.
   table.classList.add('hourly-values')
   table.style.setProperty('--hour-columns',columns.map(m=>m.name==='下一小时降水量'?
    'minmax(min(60px,31%),1.32fr)':'minmax(0,1fr)').join(' '))
  }
  const top=el(table,'div','reading-label')
  const caption=(name,unit,hint,join=' · ')=>{
   const label=el(top,'span',hint?'hint':'',name)
   if(unit){
    el(label,'span','hour-separator',join)
    el(label,'span','hour-unit',unit)
   }
   return label
  }
  caption(s.at.slice(11),d.zone,true)
  for(const m of columns){
   const rain=m.name==='下一小时降水量'&&m.unit==='mm'
   caption(rain?'下小时雨量':m.name,m.unit,m!==d,rain?' ':' · ').title=units(m)
  }
 }
 for(const r of s.people){
  const row=btn(table,'reading-label','',()=>set(r.i),'trace-'+r.i)
  row.setAttribute('aria-pressed',String(r.i===person))
  row.addEventListener('keydown',navigate)
  const item=el(row,'span','series-label')
  const swatch=vec(item,'svg',{width:18,height:12,viewBox:'0 0 18 12','aria-hidden':true})
  if(totals)vec(swatch,'rect',{x:3,y:1,width:12,height:10,rx:1,fill:paint(r.i)})
  else vec(swatch,'path',{d:'M0 6H18',stroke:paint(r.i),'stroke-width':2.5,'stroke-dasharray':style(r.i)||'none'})
  if(fx){
   const {currency,amount,prices}=fx.items[r.i]
   const {display,numerator,denominator}=prices[fx.index]
   const perUnit=numerator/denominator
   const amountText=display.toFixed(display<.1?8:4)
   const unitText=perUnit.toFixed(perUnit<.1?8:6)
   const percent=(r.level>0?'+':'')+r.level.toFixed(4)+'%'
   row.style.setProperty('--plot-color',paint(r.i))
   const lot=el(item,'span','denomination',amount+' ')
   el(lot,'span','currency-code',currency)
   if(fx.names?.[currency])el(item,'span','name-local',fx.names[currency])
   el(row,'span','leg',unitText)
   el(row,'b','converted',amountText)
   el(row,'span','relative',percent)
   named(row,d.ticks[current]+'，'+amount+' '+currency+' 折合 '+display+' 元，'+r.name+' '+unitText+'，较 '+fx.basis+' '+percent)
   continue
  }
  el(item,'span','',r.name)
  if(filing){
   const record=ctx.sourceRow(r.i),code=record?.[d.ledger.code],date=record?.[release]
   const before=r.values[current-1]
   const amount=(v,signed=false)=>finite(v)?ctx.ledgerNumber(v,d,signed):'缺测'
   const diff=finite(r.level)&&finite(before)?r.level-before:null
   const change=finite(diff)?amount(diff,true):'—'
   row.style.setProperty('--plot-color',paint(r.i))
   if(code)el(item,'span','report-code',code)
   if(prior)el(row,'span','report-before',amount(before))
   el(row,'b','report-value',amount(r.level))
   if(prior)el(row,'span','report-change',change)
   el(row,'span','report-date',date||'—')
   const description=[r.name,code,s.at+' 年'+d.name+' '+amount(r.level)+(finite(r.level)?d.unit:'')]
   if(prior)description.push(d.ticks[current-1]+' 年 '+amount(before)+(finite(before)?d.unit:''),
    finite(diff)?'较上年 '+change+s.differenceUnit:'无可比差额')
   if(date)description.push('披露日 '+date)
   named(row,description.filter(Boolean).join('，'))
   continue
  }
  let detail=''
  if(details){
   const cell=el(row,'span','trace-local')
   cell.style.setProperty('--ink',paint(r.i))
   ctx.mini(cell,r,d,false,begin)
   const prev=r.values[current-1],diff=finite(r.level)&&finite(prev)?r.level-prev:null
   const delta=finite(diff)?fmt(diff,true):'—'
   detail=delta==='—'?'无可比较的上年差值':'较上年增减 '+delta+' '+d.unit
   el(row,'span','trace-delta',delta).title=detail
  }
  for(const m of columns){
   const n=value(r.i,m)
   const missing=commonUnit&&!finite(n)
   el(row,m===d?'b':'span',missing?'hint':'',missing?'缺测':d.clock||commonUnit?fmt(n):label(r.i,m))
  }
  if(commonUnit)named(row,r.name+'，'+s.at+' '+label(r.i,d)+(detail?'，'+detail:''))
 }
}
