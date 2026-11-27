export function FinancialFundamentalTrend({rows,fields,period}) {
 const {jsx,jsxs}=react_jsx_runtime
 const values=rows.flatMap(row=>fields.map(([key])=>row[key])).filter(Number.isFinite)
 if(!values.length)return null
 const series=[...rows].reverse(),low=Math.min(0,...values),high=Math.max(0,...values),range=high-low||1
 const x=index=>24+index*432/Math.max(1,series.length-1),y=value=>14+(high-value)*92/range
 return jsxs('figure',{className:'ew-fundamental-trend',children:[
  jsxs('svg',{viewBox:'0 0 480 132',role:'img','aria-label':workbenchText('报告期财务走势'),'data-financial-fundamental-chart':'',children:[
   jsx('line',{x1:24,y1:y(0),x2:456,y2:y(0),stroke:'var(--fw-grid)'},'zero'),
   ...fields.flatMap(([key,label],i)=>{
    const color='var(--fw-ma-'+(i+1)+')'
    const points=series.map((row,j)=>{
     if(!Number.isFinite(row[key]))return null
     const prior=series[j-1],connected=Number.isFinite(prior?.[key])&&(period==='annual'||prior.periodEnd.slice(0,4)===row.periodEnd.slice(0,4))
     return {x:x(j),y:y(row[key]),value:row[key],period:row.periodEnd,connected}
    })
    const path=points.filter(Boolean).map(p=>(p.connected?'L':'M')+p.x+' '+p.y).join(' ')
    return [jsx('path',{d:path,stroke:color,fill:'none',strokeWidth:2,vectorEffect:'non-scaling-stroke'},key),...points.filter(Boolean).map(p=>jsx('circle',{cx:p.x,cy:p.y,r:3,fill:color,children:jsx('title',{children:p.period+' · '+workbenchText(label)+' '+(p.value/1e8).toFixed(2)})},key+p.period))]
   }),
   ...series.map((row,i)=>jsx('text',{x:x(i),y:125,fill:'var(--fw-muted)',textAnchor:i===0?'start':i===series.length-1?'end':'middle',fontSize:12,children:row.periodEnd.slice(0,4)+'-'+row.periodEnd.slice(5,7)},row.periodEnd))
  ]}),
  jsx('figcaption',{children:fields.map(([key,label],i)=>jsx('span',{style:{'--ew-fundamental-legend-color':'var(--fw-ma-'+(i+1)+')'},children:workbenchText(label)},key))})
 ]})
}

export function FinancialFundamentalsPanel({data,spec,busy,failed,status,canRefresh,readOnly,onPeriod,onRefresh}) {
 useWorkbenchLocale()
 const {jsx,jsxs}=react_jsx_runtime,t=workbenchText
 const type=spec.widget,dividends=type==='dividends',reports=data?.fundamentals?.reports??[],events=data?.fundamentals?.dividends??[]
 const items=dividends?events:reports
 if(!items.length){
  const message=!spec.symbols.length?spec.linkedSourceId?'等待上游选择有效的A股标的':'在标题栏搜索并选择个股':busy?'正在读取财务数据…':failed?status:dividends?'暂无分红记录':'暂无财务报告数据'
  return jsx(FinancialEmptyState,{message:t(message),busy,onRetry:failed&&canRefresh&&spec.symbols.length?onRefresh:null})
 }
 const numeral=(value,scale=1,digits=2)=>Number.isFinite(value)?(value/scale).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'—'
 const date=value=>value||'—'
 const table=(headers,rows)=>jsx('div',{className:'ew-fundamental-table-scroll',tabIndex:0,'aria-label':t(dividends?'分红记录':'报告期财务数据'),children:jsxs('table',{className:'ew-fundamental-table',children:[
  jsx('thead',{children:jsx('tr',{children:headers.map(label=>jsx('th',{scope:'col',children:t(label)},label))})}),
  jsx('tbody',{children:rows.map(([key,...cells])=>jsx('tr',{children:cells.map((value,i)=>i===0?jsx('th',{scope:'row',children:value},i):jsx('td',{children:value},i))},key))})
 ]})})
 if(dividends)return jsxs('div',{className:'ew-fundamental-body',children:[
  jsx('p',{className:'ew-fundamental-basis',children:t('现金分红为税前每股金额，按披露状态区分预案和实施记录。')}),
  table(['报告期','状态','税前现金 / 股','公告日','股权登记日','除权除息日','分红方案'],events.map((row,i)=>[
   row.periodEnd+'-'+i,date(row.periodEnd),t(row.status||'未披露'),numeral(row.amountPerShare,1,4),date(row.announcedAt),date(row.recordDate),date(row.exDate),jsx('span',{'data-ui-preserve':'',children:row.plan||'—'})
  ]))
 ]})
 if(type==='disclosure'){
  const latest=reports[0],cards=[['营业收入',numeral(latest.revenue,1e8),'亿元'],['归母净利润',numeral(latest.netProfit,1e8),'亿元'],['基本每股收益',numeral(latest.eps,1,4),'元 / 股'],['加权净资产收益率',numeral(latest.roe,1),'%'],['经营活动现金流净额',numeral(latest.operatingCashFlow,1e8),'亿元']]
  return jsxs('div',{className:'ew-fundamental-body',children:[
   jsxs('p',{className:'ew-fundamental-basis',children:[t('报告期')+' '+date(latest.periodEnd)+' · '+t('累计'),' · '+t('披露日期')+' '+date(latest.disclosedAt)]}),
   jsx('dl',{className:'ew-fundamental-kpis',children:cards.map(([label,value,unit])=>jsxs('div',{children:[jsx('dt',{children:t(label)}),jsxs('dd',{children:[value,jsx('small',{children:t(unit)})]})]},label))})
  ]})
 }
 const period=spec.fundamentalPeriod??'reported',rows=period==='annual'?reports.filter(row=>row.periodEnd.endsWith('-12-31')):reports
 const fields=type==='cashflow'?[['netProfit','归母净利润'],['operatingCashFlow','经营活动现金流净额']]:[['revenue','营业收入'],['netProfit','归母净利润']]
 return jsxs('div',{className:'ew-fundamental-body',children:[
  jsxs('div',{className:'ew-fundamental-tools',children:[
   jsx('div',{role:'group','aria-label':t('报告期筛选'),children:[['reported','全部报告期'],['annual','年报']].map(([id,label])=>jsx('button',{type:'button','aria-pressed':period===id,disabled:readOnly,onClick:()=>onPeriod(id),children:t(label)},id))}),
   jsx('p',{className:'ew-fundamental-basis',children:t('报告期累计 · 亿元')})
  ]}),
  rows.length?jsxs(react.Fragment,{children:[jsx(FinancialFundamentalTrend,{rows:rows.slice(0,8),fields,period}),table(['报告期',...fields.map(([,label])=>label),'披露日期'],rows.map(row=>[row.periodEnd,date(row.periodEnd),...fields.map(([key])=>numeral(row[key],1e8)),date(row.disclosedAt)]))]}):jsx(FinancialEmptyState,{message:t('暂无年报数据')})
 ]})
}
