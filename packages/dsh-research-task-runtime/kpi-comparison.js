// Purely a reading layout. Preserve tile order, rule out mismatched periods
// and units, and never infer a missing currency or financial measure.
export function comparisonLayout(items){
 if(!items.length)return
 if(items.every(row=>row.unit==='元'&&/^[A-Z]{3}$/u.test(row.币种)&&
    [row.value,row.外币金额,row.期初折合,row.变动金额,row.区间涨跌幅].every(Number.isFinite)&&
    row.外币金额>0&&row.期初折合>0&&typeof row.change==='string'&&row.change.endsWith('%'))){
  return {kind:'conversion',name:'折合人民币 · 较期初',columns:1,values:items.map(row=>row.区间涨跌幅)}
 }
 if(items.length<4||items.length%2)return
 const names=[],labels=[]
 for(let i=0;i<items.length;i+=2){
  const [growth,profit]=items.slice(i,i+2)
  const name=growth.label.match(/^(.+) · 营收复合增速$/u)?.[1]
  if(!name||names.includes(name)||!profit.label.startsWith(name+' · ')||
     ![growth,profit].every((row,index)=>row.unit==='%'&&Number.isFinite(row.value)&&
       typeof row.change==='string'&&row.change===items[index].change))return
  const margin=profit.label.slice(name.length+3)
  if(!['合并净利率','归母净利率'].includes(margin)||i&&margin!==labels[1])return
  names.push(name)
  labels.push('营收复合增速',margin)
 }
 return {kind:'earnings',name:'年报对比',columns:2,names,labels,values:items.map(row=>row.value)}
}

export function comparisonMarker(layout,item,index,esc){
 const series=layout.values.filter((_,i)=>i%layout.columns===index%layout.columns)
 const symmetric=layout.kind==='conversion'?Math.max(...series.map(Math.abs)):0
 const lower=Math.min(-symmetric,...series),upper=Math.max(symmetric,...series)
 const span=upper-lower
 const level=layout.values[index]
 const zero=span>0?(-lower/span)*100:0
 const width=span>0?(Math.abs(level)/span)*100:0
 const desc=(layout.labels?.[index]??'区间涨跌幅')+' '+level+'%，本列刻度 '+lower+'% 至 '+upper+'%'
 const delta=item.变动金额
 const change=layout.kind==='conversion'?'<span class="comparison-delta">'+
   (delta>0?'+':'')+esc(delta.toLocaleString('zh-CN',{maximumFractionDigits:12}))+' 元</span>':''
 return change+'<span class="comparison-track" role="img" aria-label="'+esc(desc)+'" title="'+esc(desc)+
  '" style="--zero:'+zero.toFixed(3)+'%;--from:'+(level<0?zero-width:zero).toFixed(3)+'%;--length:'+width.toFixed(3)+'%"><i></i></span>'
}

export function comparisonGroups(layout,tiles,esc){
 if(layout.kind==='conversion')return tiles.join('')
 return layout.names.map((name,i)=>'<section class="comparison-row" aria-label="'+esc(name)+
  '"><h3>'+esc(name)+'</h3>'+tiles.slice(i*2,i*2+2).join('')+'</section>').join('')
}

export function comparisonField(layout,key,label,value,esc){
 const unit=layout.kind==='conversion'
  ?['期初折合','变动金额','最低','最高'].includes(key)?'元':key==='区间涨跌幅'?'%':''
  :key==='value'?'%':''
 // Group the exact source string without rounding it again.
 const text=typeof value==='number'?String(value).replace(/^-?\d+/u,n=>n.replace(/\B(?=(\d{3})+(?!\d))/gu,',')):value
 return '<p><span>'+esc(label)+'</span> <b>'+esc(text)+(unit?' '+unit:'')+'</b></p>'
}

export const COMPARISON_CSS=`
/* Match the nested KPI fit layer the host installs in the workbench.
   Limit these overrides to cards using this layout. */
@layer ework-workbench.ework-workbench{
 .compare-asof{font-size:11px;line-height:16px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;word-break:keep-all;text-wrap:balance}
 .compare-asof span{display:inline-block}
 body[data-sherlock-template=kpi] .indicator-grid.compare-groups{grid-template-columns:minmax(0,1fr)!important;gap:0!important;--compare-ink:var(--sherlock-chart-1);border-top:1px solid var(--sherlock-border)}
 body[data-sherlock-template=kpi]:has(.compare-groups) .indicator-heading{gap:2px 8px;line-height:16px}
 .comparison-row{display:grid;align-items:start;gap:6px 22px;grid-template-columns:minmax(6em,.58fr) repeat(2,minmax(0,1fr));padding:12px 2px;border-bottom:1px solid var(--sherlock-border)}
 .comparison-row h3{font-size:14px!important;line-height:21px!important;align-self:center;font-weight:600!important;margin:0!important;overflow-wrap:anywhere}
 body[data-sherlock-template=kpi] .compare-groups .indicator-tile{color:var(--sherlock-text)!important;background:none!important;box-shadow:none!important;padding:0!important;min-height:0!important;border-radius:0!important;border:0!important}
 body[data-sherlock-template=kpi] .compare-groups>.indicator-tile{padding:11px 2px!important;border-bottom:1px solid var(--sherlock-border)!important}
 body[data-sherlock-template=kpi] .compare-groups .indicator-summary{display:grid!important;align-items:center;gap:3px 10px!important;grid-template-columns:minmax(0,1fr) auto!important;position:relative;padding:0!important;font-variant-numeric:tabular-nums}
 body[data-sherlock-template=kpi] .compare-groups .indicator-summary:before{display:none!important}
 body[data-sherlock-template=kpi] .compare-groups details .indicator-label:after{content:"";display:inline-block;width:5px;height:5px;margin:0 0 3px 6px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(45deg)}
 body[data-sherlock-template=kpi] .compare-groups details[open] .indicator-label:after{transform:rotate(225deg);margin-bottom:0}
 body[data-sherlock-template=kpi] .compare-groups .indicator-label{font-weight:550!important;font-size:12px!important;line-height:18px!important;color:var(--sherlock-text)!important;display:block!important;overflow:visible!important}
 body[data-sherlock-template=kpi] .compare-groups .indicator-value{font-size:clamp(18px,12cqi,24px)!important;color:var(--sherlock-text)!important;letter-spacing:-.02em}
 body[data-sherlock-template=kpi] .compare-groups .indicator-change{color:var(--sherlock-muted)!important}
 body[data-sherlock-template=kpi] .earnings .indicator-value{grid-row:2;grid-column:1/-1}
 body[data-sherlock-template=kpi] .earnings .indicator-change{grid-row:1;grid-column:2}
 body[data-sherlock-template=kpi] .compare-groups .indicator-unit{color:var(--sherlock-muted)!important;font-size:12px!important;font-weight:400!important}
 .comparison-track{grid-column:1/-1;height:5px;margin:4px 0;position:relative;border-radius:1px;background:var(--sherlock-surface-muted)}
 .comparison-track i{position:absolute;inset:0 auto 0 var(--from);width:var(--length);background:var(--compare-ink);border-radius:1px}
 .comparison-track:after{position:absolute;content:"";left:var(--zero);width:1px;top:-2px;bottom:-2px;background:var(--sherlock-muted)}
 .earnings .indicator-tile:last-child{--compare-ink:var(--sherlock-chart-3)}
 .comparison-delta{font-size:12px;color:var(--sherlock-text)}
 body[data-sherlock-template=kpi] .conversion .indicator-summary{grid-template-columns:minmax(0,.9fr) minmax(0,1.6fr) minmax(0,1.3fr) minmax(0,.85fr)!important;row-gap:5px!important}
 body[data-sherlock-template=kpi] .conversion .indicator-change{grid-column:4;grid-row:1;text-align:right;font-size:14px!important;font-weight:550;color:var(--sherlock-text)!important}
 body[data-sherlock-template=kpi] .conversion .indicator-label{font-size:13px!important}
 body[data-sherlock-template=kpi] .conversion .indicator-value,.comparison-delta{text-align:right}
 body[data-sherlock-template=kpi] .compare-groups .indicator-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:2px 8px;font-variant-numeric:tabular-nums;color:var(--sherlock-muted)!important}
 body[data-sherlock-template=kpi] .compare-groups .indicator-fields b{display:block;color:var(--sherlock-text);font-weight:500;font-size:12px}
 @media(max-width:589px){
  .comparison-row{grid-template-columns:repeat(2,minmax(0,1fr));padding:8px 1px;column-gap:16px}
  .comparison-row h3{grid-column:1/-1;font-size:13px!important}
  body[data-sherlock-template=kpi] .earnings .indicator-summary{grid-template-columns:minmax(0,1fr)!important;gap:1px!important}
  body[data-sherlock-template=kpi] .earnings .indicator-change{grid-column:1;grid-row:3}
  body[data-sherlock-template=kpi] .conversion>.indicator-tile{padding:8px 1px!important}
  body[data-sherlock-template=kpi] .conversion .indicator-summary{grid-template-columns:minmax(0,.95fr) minmax(0,1.45fr)!important;row-gap:1px!important}
  body[data-sherlock-template=kpi] .conversion .indicator-change{grid-column:2;grid-row:2;font-size:12px!important}
  .comparison-delta{text-align:left}
 }
 @media(max-width:315px){
  body[data-sherlock-template=kpi] .conversion .indicator-value{font-size:clamp(16px,8cqi,20px)!important}
  body[data-sherlock-template=kpi] .conversion .indicator-summary{grid-template-columns:minmax(0,.75fr) minmax(0,1.25fr)!important}
 }
}
`
