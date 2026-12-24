// Each panel must supply a complete comparable set. Grouping is a layout
// decision only, never a way to infer a range or fill a missing quote.
export function comparableRanges(items){
 if(items.length<6||items.length%3)return
 const layout=[]
 for(let i=0;i<items.length;i+=3){
  const [quote,spread,volatility]=items.slice(i,i+3)
  const name=quote.label,lo=spread.最低,hi=spread.最高
  if(!name||spread.label!==name+' 区间振幅'||volatility.label!==name+' 日波动率'||
     ![quote.value,lo,hi,spread.value,volatility.value].every(Number.isFinite)||
     !Number.isFinite(hi-lo)||lo>quote.value||quote.value>hi||spread.unit!=='%'||volatility.unit!=='%')return
  layout.push({name,lo,hi,level:quote.value,digits:quote.minimumFractionDigits})
 }
 return layout
}

export function rangeMarker(range,esc){
 const {name,lo,hi,level,digits}=range
 const precision=Number.isInteger(digits)&&digits>=0&&digits<=12?digits:0
 const format=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:precision,maximumFractionDigits:20})
 if(hi===lo)return '<span class="range-endpoints">区间内价格未变</span>'
 const offset=(level-lo)/(hi-lo)*100
 const text=name+' 当前 '+format(level)+'，区间最低 '+format(lo)+'，最高 '+format(hi)
 return '<span class="range-location" role="img" aria-label="'+esc(text)+'" title="'+esc(text)+'">'+
  '<span class="range-track"><i style="left:'+offset.toFixed(4)+'%"></i></span>'+
  '<span class="range-endpoints"><span>低 '+esc(format(lo))+'</span><span>高 '+esc(format(hi))+'</span></span></span>'
}

export const RANGE_CSS=`
@layer ework-workbench {
 .range-asof{font-size:11px;min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
 body[data-sherlock-template=kpi]:has(.range-groups) .indicator-heading{gap:2px 8px;line-height:16px}
 body[data-sherlock-template=kpi] .indicator-grid.range-groups{grid-template-columns:repeat(auto-fit,minmax(min(246px,100%),1fr))!important;align-items:start!important;gap:10px!important}
 .range-group{--range-ink:var(--sherlock-chart-1);padding:2px 10px 6px;display:grid;min-width:0;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;column-gap:12px;border:1px solid var(--sherlock-border);border-radius:9px;background:var(--sherlock-surface)}
 .range-group:nth-child(2n){--range-ink:var(--sherlock-chart-3)}
 body[data-sherlock-template=kpi] .range-group .indicator-tile{background:none!important;box-shadow:none!important;border:none!important;color:var(--sherlock-text)!important;padding:8px 0 4px!important;margin:0!important;min-height:0!important}
 body[data-sherlock-template=kpi] .range-group .indicator-tile:first-child{grid-column:1/-1;border-radius:0!important;border-bottom:1px solid var(--sherlock-border)!important;padding-bottom:8px!important}
 body[data-sherlock-template=kpi] .range-group .indicator-tile:first-child .indicator-summary{display:grid!important;grid-template-columns:minmax(0,1fr) auto;align-items:baseline}
 body[data-sherlock-template=kpi] .range-group .indicator-label{color:var(--sherlock-muted)!important}
 body[data-sherlock-template=kpi] .range-group .indicator-tile:first-child .indicator-label{font-size:13px!important;font-weight:600!important;color:var(--sherlock-text)!important;letter-spacing:.015em}
 body[data-sherlock-template=kpi] .range-group .indicator-value{font-size:clamp(15px,16cqi,19px)!important;color:var(--sherlock-text)!important;letter-spacing:-.01em}
 body[data-sherlock-template=kpi] .range-group .indicator-tile:first-child .indicator-value{grid-row:2;grid-column:1/-1;font-size:clamp(21px,9cqi,29px)!important}
 body[data-sherlock-template=kpi] .range-group .indicator-unit{color:var(--sherlock-muted)!important;font-weight:400!important;font-size:11px!important}
 body[data-sherlock-template=kpi] .range-group .indicator-change{grid-row:1;grid-column:2;align-self:center;font-variant-numeric:tabular-nums;color:var(--sherlock-text)!important}
 .range-location{display:block;grid-column:1/-1;margin-top:3px}
 .range-track{margin:4px 5px 6px;height:4px;border-radius:3px;background:color-mix(in srgb,var(--range-ink) 27%,var(--sherlock-surface));position:relative;display:block}
 .range-track i{position:absolute;top:50%;transform:translate(-50%,-50%);width:10px;height:10px;border-radius:50%;background:var(--range-ink);box-shadow:0 0 0 2px var(--sherlock-surface)}
 .range-endpoints{grid-column:1/-1;display:flex;justify-content:space-between;flex-wrap:wrap;gap:2px;font-size:11px;line-height:16px;color:var(--sherlock-muted);font-variant-numeric:tabular-nums}
 body[data-sherlock-template=kpi] .range-group details>summary:before{display:none!important}
 body[data-sherlock-template=kpi] .range-group .indicator-summary{padding-inline-start:0!important}
 .range-group details .indicator-label:after{content:"";display:inline-block;width:5px;height:5px;margin:0 0 3px 6px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(45deg)}
 .range-group details[open] .indicator-label:after{transform:rotate(225deg);margin-bottom:1px}
 .range-group .indicator-fields{color:var(--sherlock-muted)!important;font-variant-numeric:tabular-nums}
 @media(max-width:540px){
  body[data-sherlock-template=kpi] .indicator-grid.range-groups{gap:7px!important}
  body[data-sherlock-template=kpi] .range-group .indicator-summary{gap:2px!important}
  body[data-sherlock-template=kpi] .range-group .indicator-tile{padding-block:6px 2px!important}
  body[data-sherlock-template=kpi] .range-group .indicator-tile:first-child{padding-bottom:6px!important}
  .range-group{padding-block:1px 5px}
 }
}
`
