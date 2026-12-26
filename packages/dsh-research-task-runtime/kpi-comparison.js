// Purely a reading layout. Preserve tile order, rule out mismatched periods
// and units, and never infer a missing currency or financial measure.
export function comparisonLayout(items){
 if(!items.length)return
 if(items.every(row=>row.unit==='元'&&/^[A-Z]{3}$/u.test(row.币种)&&
    [row.value,row.外币金额,row.期初折合,row.变动金额,row.区间涨跌幅].every(Number.isFinite)&&
    row.外币金额>0&&row.期初折合>0&&typeof row.change==='string'&&row.change.endsWith('%'))){
  return {kind:'conversion',name:'折合人民币 · 较期初',intervals:items.every(hasInterval),large:items.some(row=>row.外币金额>=10000||row.value>=1000||row.期初折合>=1000||row.最高>=1000||row.label.length>9),columns:1,values:items.map(row=>row.区间涨跌幅)}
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

// A per-currency range has its own unit scale. Keep it visually
// separate from the shared, zero-centred relative-change comparison.
function hasInterval(item){
 return [item.最低,item.最高].every(Number.isFinite)&&item.最低<=item.value&&item.value<=item.最高&&
  [item.最低日,item.最高日].every(d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/u.test(d)&&
    Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d))
}
function conversionMarks(layout,item,esc){
 const {最低:lo,最高:hi,最低日:start,最高日:end,变动金额:delta,期初折合:initial}=item
 const digits=Number.isInteger(item.minimumFractionDigits)?Math.min(8,Math.max(0,item.minimumFractionDigits)):0
 const fmt=n=>esc(n.toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:12}))
 const change='<span class="comparison-delta">'+(delta>0?'+':'')+fmt(delta)+' 元</span>'
 const currency='<span class="conversion-code">'+esc(item.币种)+'</span>'
 const before='<span class="conversion-base">期初 '+fmt(initial)+'</span>'
 if(!layout.intervals)return currency+before+change
 const mark=hi===lo?50:100*(item.value-lo)/(hi-lo)
 const tick=(n,d)=>'<span>'+fmt(n)+'<time datetime="'+esc(d)+'">'+esc(start.slice(0,4)===end.slice(0,4)?d.slice(5):d)+'</time></span>'
 const title='最低 '+lo+' 元（'+start+'），最高 '+hi+' 元（'+end+'），期末 '+item.value+' 元'
 return currency+before+change+'<span class="conversion-range" title="'+esc(title)+'">'+tick(lo,start)+
  '<span class="conversion-rule" style="--spot:'+mark.toFixed(3)+'%"></span>'+tick(hi,end)+'</span>'
}

export function comparisonMarker(layout,item,index,esc){
 const series=layout.values.filter((_,i)=>i%layout.columns===index%layout.columns)
 const symmetric=layout.kind==='conversion'?Math.max(...series.map(Math.abs)):0
 const lower=Math.min(-symmetric,...series),upper=Math.max(symmetric,...series)
 const span=upper-lower
 const level=layout.values[index]
 const zero=span>0?(-lower/span)*100:!layout.legacy&&layout.kind==='conversion'?50:0
 const width=span>0?(Math.abs(level)/span)*100:0
 const desc=(layout.labels?.[index]??'区间涨跌幅')+' '+level+'%，本列刻度 '+lower+'% 至 '+upper+'%'
 const delta=item.变动金额
 const change=layout.kind!=='conversion'?'':!layout.legacy?conversionMarks(layout,item,esc):'<span class="comparison-delta">'+
   (delta>0?'+':'')+esc(delta.toLocaleString('zh-CN',{maximumFractionDigits:12}))+' 元</span>'
 return change+'<span class="comparison-track"'+(layout.kind==='conversion'&&!layout.legacy?' data-direction="'+(level>0?'up':level<0?'down':'flat')+'"':'')+' role="img" aria-label="'+esc(desc)+'" title="'+esc(desc)+
  '" style="--zero:'+zero.toFixed(3)+'%;--from:'+(level<0?zero-width:zero).toFixed(3)+'%;--length:'+width.toFixed(3)+'%"><i></i></span>'
}

export function comparisonGroups(layout,tiles,esc){
 if(layout.kind==='conversion'){
  if(layout.legacy)return tiles.join('')
  const range=layout.intervals?'<span class="conversion-range"><span>区间最低</span><span>期末位置</span><span>区间最高</span></span>':''
  return '<div class="conversion-guide"'+(layout.large?' data-large':'')+' aria-hidden="true"><span>外币金额</span><span>期末折合</span>'+
   '<span>金额变化</span><span class="change-title">较期初涨跌</span>'+range+'</div>'+tiles.join('')
 }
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

// A conversion has a natural pair for each extreme and its published
// date. Group only verified pairs, leaving every other field intact.
export function comparisonFields(layout,fields,labels,esc){
 const field=([key,value])=>comparisonField(layout,key,labels[key]??key,value,esc)
 if(layout.legacy||layout.kind!=='conversion'||!layout.intervals)return fields.map(field).join('')
 const named=new Map(fields)
 const pair=(label,key,unit,ref,when=false)=>{
  const suffix=when?'<time datetime="'+esc(named.get(ref))+'">'+esc(named.get(ref))+'</time>':''
  return '<p><span>'+label+'</span> <b>'+esc(named.get(key).toLocaleString('zh-CN',{maximumFractionDigits:12}))+
    ' '+esc(unit)+'</b>'+suffix+'</p>'
 }
 const extra=fields.filter(([k])=>!['币种','外币金额','最低','最低日','最高','最高日'].includes(k))
 return pair('外币金额','外币金额',named.get('币种'))+extra.map(field).join('')+
  pair('最低','最低','元','最低日',true)+pair('最高','最高','元','最高日',true)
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
 .conversion{
  --money-columns:minmax(0,1.12fr) minmax(0,1.34fr) minmax(0,1fr) minmax(0,.98fr) 64px;
  --money-gutter:clamp(10px,1.6vw,20px)
 }
 .conversion-guide,body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-summary{
  display:grid;grid-template-columns:var(--money-columns)!important;gap:2px var(--money-gutter)!important;
  align-items:center;font-variant-numeric:tabular-nums
 }
 .conversion-guide{
  color:var(--sherlock-muted);font-size:12px;line-height:18px;padding:6px 2px;
  border-bottom:1px solid var(--sherlock-border);text-align:right
 }
 .conversion-guide>:first-child{text-align:left}
 .change-title{grid-column:4/6}
 body[data-sherlock-template=kpi] .conversion>.indicator-tile{padding:10px 2px!important}
 body[data-sherlock-template=kpi] .conversion>.indicator-tile:is(:hover,[open]) .indicator-label{color:var(--sherlock-link)!important}
 body[data-sherlock-template=kpi] .conversion .indicator-label{font-size:13px!important;grid-area:1/1}
 body[data-sherlock-template=kpi] .conversion .indicator-value{
  font-size:clamp(17px,2.3vw,21px)!important;grid-area:1/2;text-align:right
 }
 .conversion-code,.conversion-base{color:var(--sherlock-muted);font-size:12px;line-height:16px;grid-row:2}
 .conversion-code{grid-column:1}
 .conversion-base{grid-column:2;text-align:right}
 .conversion .comparison-delta{grid-column:3;grid-row:1/3;text-align:right;font-size:13px}
 .conversion .comparison-track{grid-column:4;grid-row:1/3;height:6px}
 .conversion .comparison-track[data-direction=up]{--compare-ink:var(--sherlock-market-positive)}
 .conversion .comparison-track[data-direction=down]{--compare-ink:var(--sherlock-market-negative)}
 body[data-sherlock-template=kpi] .conversion .indicator-change{
  grid-column:5;grid-row:1/3;font-size:13px!important;text-align:right;font-weight:560;color:var(--sherlock-text)!important
 }
 .conversion-range{display:none}
 @media(min-width:806px){
  .conversion:has(.conversion-range){
   --money-columns:minmax(0,1.15fr) minmax(0,1.36fr) minmax(0,1fr) minmax(0,1fr) 62px minmax(259px,3fr)
  }
  .conversion-range{
   grid-column:6;grid-row:1/3;display:grid;grid-template-columns:minmax(0,1fr) minmax(52px,.88fr) minmax(0,1fr);
   gap:8px;align-items:center;line-height:18px;font-size:13px;
   padding-left:var(--money-gutter);border-left:1px solid var(--sherlock-border);text-align:center
  }
  .conversion-guide .conversion-range{font-size:12px;grid-row:1;white-space:nowrap}
  .conversion-range>:first-child{text-align:left}
  .conversion-range>:last-child{text-align:right}
  .conversion-range time{display:block;font-size:11px;color:var(--sherlock-muted);overflow-wrap:normal}
  .conversion-rule{
   position:relative;height:2px;background:var(--sherlock-chart-grid);margin-inline:3px
  }
  .conversion-rule:after{content:"";position:absolute;top:-3px;left:var(--spot);width:8px;height:8px;
   border-radius:50%;background:var(--sherlock-control-primary);transform:translateX(-50%)}
 }
 @media(max-width:570px){
  .conversion{--money-columns:minmax(0,1fr) minmax(0,.52fr) 57px;--money-gutter:8px}
  .conversion-guide,.conversion-code,.conversion-base{display:none}
  body[data-sherlock-template=kpi] .conversion>.indicator-tile{padding:9px 1px!important}
  body[data-sherlock-template=kpi] .conversion .indicator-value{grid-column:2/4;font-size:clamp(16px,6vw,20px)!important}
  .conversion .comparison-delta{grid-area:2/1;text-align:left;font-size:12px}
  .conversion .comparison-track{grid-area:2/2;height:5px;margin:0}
  body[data-sherlock-template=kpi] .conversion .indicator-change{grid-area:2/3;font-size:12px!important}
 }
 body[data-sherlock-template=kpi] .compare-groups .indicator-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:2px 8px;font-variant-numeric:tabular-nums;color:var(--sherlock-muted)!important}
 body[data-sherlock-template=kpi] .compare-groups .indicator-fields b{display:block;color:var(--sherlock-text);font-weight:500;font-size:12px}
 body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-fields{
  grid-template-columns:repeat(6,minmax(0,1fr));gap:6px 14px;padding:10px 0 2px!important;margin-top:9px!important;
  border-top:1px dashed var(--sherlock-border)
 }
 body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-fields p{
  margin:0!important;display:grid;align-content:start;gap:2px;min-width:0
 }
 .conversion .indicator-fields time{color:var(--sherlock-muted)}
 body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-label{word-break:keep-all!important}
 @media(max-width:872px){
  body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-fields{grid-template-columns:repeat(3,minmax(0,1fr))}
 }
 @media(max-width:448px){
  body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-fields{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:10px}
 }
 @media(max-width:264px){
  body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-fields{grid-template-columns:1fr;gap:6px}
  body[data-sherlock-template=kpi] .compare-groups.conversion .indicator-fields p{
   grid-template-columns:minmax(0,1fr) auto;column-gap:4px;align-items:baseline
  }
  .conversion .indicator-fields time{grid-column:1/-1;text-align:right}
 }
 /* A large settlement or a long currency name needs more space than
    an ordinary quote. Move the range into details before breaking a value. */
 body[data-sherlock-template=kpi] .conversion:has([data-large]) .indicator-value{font-size:17px!important}
 .conversion:has([data-large]) .comparison-delta{font-size:12px}
 @media(min-width:571px){
  .conversion:has(.conversion-guide[data-large]){
   --money-columns:minmax(158px,1.3fr) minmax(154px,1.4fr) minmax(117px,1fr) minmax(16px,1fr) 56px;
   --money-gutter:clamp(8px,1.2vw,16px)
  }
  .conversion:has(.conversion-guide[data-large]) .conversion-range{display:none}
 }
 @media(min-width:1000px){
  .conversion:has(.conversion-guide[data-large]):has(.conversion-range){
   --money-columns:minmax(159px,1.3fr) minmax(163px,1.4fr) minmax(117px,1fr) minmax(40px,1fr) 58px minmax(346px,3fr)
  }
  .conversion:has(.conversion-guide[data-large]) .conversion-range{
   display:grid;grid-template-columns:minmax(103px,1fr) minmax(48px,.6fr) minmax(103px,1fr);font-size:12px
  }
 }
 @media(min-width:571px) and (max-width:620px){
  .conversion:has([data-large]) .comparison-track{visibility:hidden}
  body[data-sherlock-template=kpi] .conversion:has([data-large]) .indicator-label{font-size:12px!important}
 }
 @media(min-width:382px) and (max-width:570px){
  .conversion:has(.conversion-guide[data-large]){--money-columns:minmax(157px,1fr) minmax(92px,.7fr) 60px}
 }
 @media(max-width:381px){
  .conversion:has(.conversion-guide[data-large]){--money-columns:minmax(112px,1fr) minmax(0,.52fr) 55px}
  body[data-sherlock-template=kpi] .conversion:has([data-large]) .indicator-label{grid-column:1/3}
  .conversion:has([data-large]) .conversion-code{display:block;text-align:right;grid-area:1/3}
  body[data-sherlock-template=kpi] .conversion:has([data-large]) .indicator-value{grid-area:2/1/3/4;text-align:left}
  .conversion:has([data-large]) .comparison-delta,.conversion:has([data-large]) .comparison-track,
  body[data-sherlock-template=kpi] .conversion:has([data-large]) .indicator-change{grid-row:3}
 }
 @media(max-width:276px){
  .conversion,.conversion:has(.conversion-guide[data-large]){--money-columns:minmax(0,1fr) 39px 52px;--money-gutter:5px}
  body[data-sherlock-template=kpi] .conversion .indicator-label{grid-column:1/3;font-size:12px!important}
  body[data-sherlock-template=kpi] .conversion .indicator-value{grid-area:2/1/3/4;text-align:left}
  .conversion .conversion-code{display:block;text-align:right;grid-area:1/3}
  .conversion .comparison-delta,.conversion .comparison-track,
  body[data-sherlock-template=kpi] .conversion .indicator-change{grid-row:3}
  body[data-sherlock-template=kpi] .conversion:has([data-large]) .indicator-label{grid-column:1/-1}
  .conversion:has([data-large]) :is(.comparison-track,.conversion-code){display:none}
  .conversion:has([data-large]) .comparison-delta{grid-column:1/3}
 }
 @media(max-width:589px){
  .comparison-row{grid-template-columns:repeat(2,minmax(0,1fr));padding:8px 1px;column-gap:16px}
  .comparison-row h3{grid-column:1/-1;font-size:13px!important}
  body[data-sherlock-template=kpi] .earnings .indicator-summary{grid-template-columns:minmax(0,1fr)!important;gap:1px!important}
  body[data-sherlock-template=kpi] .earnings .indicator-change{grid-column:1;grid-row:3}
 }
}
`
