// A quote feed is a set of instruments at their own observed times.
// Price, published movement and traded value share a row and selection.
export const turnoverStyle=`
.analysis:has(>.qt-list){row-gap:5px}
.qt-list{display:grid;font-variant-numeric:tabular-nums;line-height:1.42}
.qt-grid{display:grid;grid-template-columns:minmax(84px,1.26fr) minmax(60px,.9fr) minmax(66px,.98fr) minmax(89px,1.36fr);gap:clamp(5px,2cqi,22px);padding:0 9px;align-items:center}
.qt-labels{font-size:12px;color:var(--muted);padding-block:1px 4px;border-bottom:1px solid var(--rule)}
.qt-labels button{white-space:nowrap;padding:3px 0;justify-self:stretch;text-align:right;font-size:12px;min-height:27px}
.qt-labels button:first-child{text-align:left;background:none}
.qt-labels button[aria-pressed=true]:not(:first-child){background:none;color:var(--action);font-weight:600}
.qt-time{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.qt-select{position:relative;border-radius:0;text-align:right;min-height:51px;padding-block:6px;border-bottom:1px solid var(--rule);font-size:clamp(13px,2.36cqi,15px)}
.qt-select[aria-pressed=true]::before{content:"";position:absolute;inset:5px auto 5px 0;width:2px;background:var(--primary)}
.qt-id{text-align:left;display:grid;gap:1px}
.qt-id b{font-size:13px;font-weight:560}
.qt-id small,.qt-meta,.qt-detail small{color:var(--muted);font-size:12px}
.qt-direction,.qt-level{font-weight:560}
.qt-level,.qt-direction,.qt-amount{white-space:nowrap}
.qt-amount{position:relative;line-height:1.35;padding-block:3px}
.qt-track{display:block;position:absolute;inset:auto 0 -2px 0;height:3px;background:color-mix(in srgb,var(--muted) 14%,transparent)}
.qt-track i{display:block;height:100%;background:var(--action)}
.qt-meta{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;padding:9px 8px 6px}
.qt-meta strong{font-size:13px;color:var(--sherlock-text);font-weight:600}
.qt-detail{display:grid;grid-template-columns:repeat(4,minmax(0,.85fr)) minmax(154px,1.65fr);padding-block:5px;align-items:start}
.qt-detail>div{display:grid;gap:4px;padding-inline:9px}
.qt-detail>div+div{border-left:1px solid var(--rule)}
.qt-detail>div:last-child{text-align:right}
.qt-detail b{font-size:13px;font-weight:550}
.qt-meta time{font-variant-numeric:tabular-nums}
@container reading (max-width:468px){
 .qt-grid{gap:4px;grid-template-columns:minmax(68px,1.15fr) minmax(50px,.9fr) minmax(63px,.98fr) minmax(85px,1.24fr);padding-inline:5px}
 .qt-detail{grid-template-columns:repeat(4,minmax(0,1fr));row-gap:9px}
 .qt-detail>div{padding-inline:5px}
 .qt-detail>div:last-child{grid-column:1/-1;display:flex;gap:10px;align-items:baseline;justify-content:space-between;border:none}
 .qt-meta{padding-inline:5px}
 .qt-meta strong{font-size:12px}
 .qt-id b,.qt-select{font-size:12px}
}
@container reading (max-width:287px){
 .qt-grid{grid-template-columns:1.12fr .88fr 1.02fr;gap:2px 5px}
 .qt-id{grid-row:span 2}
 .qt-select{min-height:60px}
 .qt-amount{grid-column:2/-1}
 .qt-amount:before{content:"成交额";padding-right:4px;font-size:11px;color:var(--muted);float:left}
 .qt-labels{align-items:baseline}
 .qt-labels button:first-child{grid-row:span 2}
 .qt-labels button:last-child{grid-column:2/-1}
 .qt-detail{grid-template-columns:1fr 1fr}
 .qt-detail>div:nth-child(3){border:none}
}
`

export function drawTurnover(box,{data,person,el,btn,named,choose,quoteTone,quoteNumber,order,sort}){
 const {columns,rows}=data
 const amount=columns.indexOf('成交额（元）')
 const max=Math.max(...rows.map(r=>r[amount]))
 const unit=max>=1e8?'亿':max>=1e4?'万':''
 const divisor=unit==='亿'?1e8:unit==='万'?1e4:1
 const formatted=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:6})
 const money=v=>formatted.format(v)+' 元'
 const scaled=v=>v>0&&v/divisor<.005?'<0.01':(v/divisor).toFixed(2)
 const movement=v=>(v>0?'+':'')+quoteNumber(v)+'%'
 const list=el(box,'div','qt-list')
 list.setAttribute('role','group')
 list.setAttribute('aria-label','沪深个股报价，单价为人民币元')
 const headers=el(list,'div','qt-grid qt-labels')
 const key=Math.abs(order)
 for(const [index,title] of [[0,'证券'],[2,'现价'],[8,'涨跌幅'],[amount,'成交额('+(unit||'元')+')']]){
  const selected=key===index
  const label=title+(selected&&index?(order>0?'↓':'↑'):'')
  const button=btn(headers,'',label,()=>sort(!index?0:selected&&order>0?-index:index),'qt-sort-'+index)
  button.setAttribute('aria-pressed',String(selected))
  named(button,index?'按'+title+(selected&&order>0?'升序':'降序'):'恢复证券原顺序')
 }
 const sorted=rows.map((r,i)=>i)
 if(key)sorted.sort((a,b)=>Math.sign(order)*(rows[b][key]-rows[a][key])||a-b)
 for(const [pos,i] of sorted.entries()){
  const r=rows[i],change=r[8]
  const line=btn(list,'qt-grid qt-select','',()=>choose(i),'qt-pick-'+i)
  const name=el(line,'span','qt-id')
  el(name,'b','',r[0])
  el(name,'small','',r[1])
  el(line,'span','qt-level',quoteNumber(r[2]))
  const delta=el(line,'span','qt-direction',movement(change))
  if(change)delta.style.color=quoteTone(change)
  const level=el(line,'span','qt-amount',scaled(r[amount]))
  const track=el(level,'span','qt-track')
  track.setAttribute('aria-hidden','true')
  el(track,'i').style.width=(max?r[amount]/max*100:0)+'%'
  level.title=money(r[amount])
  line.setAttribute('aria-pressed',String(i===person))
  line.setAttribute('aria-label',[r[0],r[1],'最新价 '+quoteNumber(r[2])+' 元','涨跌幅 '+movement(change),'成交额 '+money(r[amount]),r[7]].join('，'))
  line.addEventListener('keydown',e=>{
   if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
   e.preventDefault()
   const to=e.key==='Home'?0:e.key==='End'?sorted.length-1:pos+(e.key==='ArrowDown'?1:-1)
   if(sorted[to]!==undefined){
    choose(sorted[to])
    box.querySelector('[data-key="qt-pick-'+sorted[to]+'"]')?.focus()
   }
  })
 }
 const r=rows[person]
 const meta=el(box,'div','qt-meta')
 el(meta,'strong','',r[0]+' · 报价（元）')
 const stamp=el(meta,'time','','腾讯财经 '+r[7].slice(11)+' 北京时间')
 stamp.dateTime=r[7].replace(' ','T')+'+08:00'
 stamp.title=data.asOf
 const detail=el(box,'div','qt-detail')
 for(const [title,index] of [['今开',3],['昨收',4],['最低',6],['最高',5],['成交额',amount]]){
  const cell=el(detail,'div')
  el(cell,'small','',title)
  el(cell,'b','',index===amount?money(r[index]):r[index]>0?quoteNumber(r[index]):'—')
 }
}
