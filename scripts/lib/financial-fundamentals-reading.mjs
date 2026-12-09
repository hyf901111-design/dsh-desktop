export function FinancialReleaseSummary({reports,numeral}) {
 const {jsx,jsxs}=react_jsx_runtime,t=workbenchText
 const latest=reports[0]
 if(!latest)return null
 const previousEnd=/^\d{4}-\d{2}-\d{2}$/u.test(latest.periodEnd)
  ? String(Number(latest.periodEnd.slice(0,4))-1)+latest.periodEnd.slice(4):null
 const prior=previousEnd?reports.find(report=>report.periodEnd===previousEnd):null
 const reportedDate=date=>date?jsx('time',{dateTime:date,children:date}):t('未披露')
 const amount=(value,scale,digits,unit)=>jsxs('span',{className:'ew-release-amount',children:[
  jsx('span',{className:'ew-release-value',children:numeral(value,scale,digits)}),
  Number.isFinite(value)?jsx('small',{children:t(unit)}):null
 ]})
 const hero=[['revenue','营业收入'],['netProfit','归母净利润']]
 const secondary=[['eps','基本每股收益',1,4,'元 / 股'],['roe','加权净资产收益率',1,2,'%'],['operatingCashFlow','经营活动现金流净额',1e8,2,'亿元']]
 return jsxs('section',{className:'ew-fundamental-body ew-release-summary','data-financial-design':'release','aria-label':t('财务摘要'),children:[
  jsxs('dl',{className:'ew-release-meta',children:[
   jsxs('div',{children:[jsx('dt',{children:t('报告期')}),jsxs('dd',{children:[reportedDate(latest.periodEnd),jsx('span',{className:'ew-release-basis',children:t('累计')})]})]}),
   jsxs('div',{children:[jsx('dt',{children:t('披露日期')}),jsx('dd',{children:reportedDate(latest.disclosedAt)})]})
  ]}),
  jsx('dl',{className:'ew-release-hero',children:hero.map(([key,label])=>{
   const value=latest[key],priorValue=prior?.[key]
   const change=Number.isFinite(value)&&Number.isFinite(priorValue)&&priorValue>0?(value-priorValue)/priorValue*100:NaN
   const hasChange=Number.isFinite(change)
   const difference=hasChange&&Math.abs(change)>=.05?change:0
   return jsxs('div',{className:'ew-release-major',children:[
    jsx('dt',{children:t(label)}),
    jsxs('dd',{children:[amount(value,1e8,2,'亿元'),hasChange?jsxs('span',{
     className:'ew-release-change','data-direction':difference>0?'up':difference<0?'down':'flat',
     title:t('对比报告期')+' '+prior.periodEnd,children:[jsx('span',{children:t('同比')}),jsx('strong',{children:(difference>0?'+':'')+numeral(difference,1,1)+'%'})]
    }):null]})
   ]},key)
  })}),
  jsx('dl',{className:'ew-release-secondary',children:secondary.map(([key,label,scale,digits,unit])=>jsxs('div',{children:[
   jsx('dt',{children:t(label)}),jsx('dd',{children:amount(latest[key],scale,digits,unit)})
  ]},key))})
 ]})
}

export function FinancialDividendTimeline({dividends,numeral}) {
 const {jsx,jsxs}=react_jsx_runtime,t=workbenchText
 if(!dividends.length)return null
 const statuses={
  '预案':'proposal','董事会预案':'proposal','董事会决议通过':'proposal','预披露':'proposal',
  '股东大会通过':'approval','股东大会审议通过':'approval','股东大会决议':'approval',
  '实施':'implementation','实施方案':'implementation','实施公告':'implementation','实施分配':'implementation','已实施':'implementation',
  '已取消':'cancelled','取消分红':'cancelled'
 }
 const dates=new Map()
 const publishedAt=row=>row.lastAnnouncedAt??row.announcedAt??null
 const sorted=[...dividends].sort((a,b)=>(publishedAt(b)??'').localeCompare(publishedAt(a)??'')||b.periodEnd.localeCompare(a.periodEnd))
 for(const row of sorted){
  const day=publishedAt(row)
  if(!dates.has(day))dates.set(day,[])
  dates.get(day).push(row)
 }
 const date=value=>value?jsx('time',{dateTime:value,children:value}):t('未披露')
 return jsxs('section',{className:'ew-fundamental-body ew-dividend-timeline','data-financial-design':'dividend-timeline','aria-label':t('分红记录'),children:[
  jsx('p',{className:'ew-dividend-basis',children:t('按最新公告日排列 · 每股现金分红为税前金额')}),
  jsx('ol',{className:'ew-dividend-days',role:'list',children:[...dates].map(([day,events])=>jsxs('li',{className:'ew-dividend-day',children:[
   jsx('div',{className:'ew-dividend-day-stamp',children:day?jsx('time',{dateTime:day,children:day}):t('公告日未披露')}),
   jsx('div',{className:'ew-dividend-day-events',children:events.map((row,index)=>{
    const status=row.status||''
    const knownStatus=Object.hasOwn(statuses,status)
    const tone=knownStatus?statuses[status]:'unclassified'
    return jsxs('details',{className:'ew-dividend-event',children:[
     jsxs('summary',{children:[
      jsxs('span',{className:'ew-dividend-event-meta',children:[
       jsxs('span',{className:'ew-dividend-period',children:[t('报告期'), ' ',date(row.periodEnd)]}),
       jsxs('span',{className:'ew-dividend-status','data-status-tone':tone,children:[
        jsx('span',{className:'ew-dividend-status-label',children:t('来源状态')}),
        jsx('strong',knownStatus?{children:t(status)}:status?{'data-ui-preserve':'',children:status}:{children:t('未披露')})
       ]})
      ]}),
      jsxs('span',{className:'ew-dividend-sum',children:[
       jsx('span',{className:'ew-dividend-sum-value',children:numeral(row.amountPerShare,1,4)}),
       Number.isFinite(row.amountPerShare)?jsx('small',{children:t('元 / 股')}):null
      ]}),
      jsx('i',{className:'ew-dividend-chevron','aria-hidden':'true'})
     ]}),
     jsxs('dl',{className:'ew-dividend-detail',children:[
      row.announcedAt&&row.announcedAt!==day?jsxs('div',{children:[jsx('dt',{children:t('预案公告日')}),jsx('dd',{children:date(row.announcedAt)})]}):null,
      jsxs('div',{children:[jsx('dt',{children:t('股权登记日')}),jsx('dd',{children:date(row.recordDate)})]}),
      jsxs('div',{children:[jsx('dt',{children:t('除权除息日')}),jsx('dd',{children:date(row.exDate)})]}),
      jsxs('div',{className:'ew-dividend-plan',children:[
       jsx('dt',{children:t('分红方案')}),jsx('dd',row.plan?{'data-ui-preserve':'',children:row.plan}:{children:t('未披露')})
      ]})
     ]})
    ]},JSON.stringify([row.periodEnd,status,row.recordDate,row.exDate,index]))
   })})
  ]},day??'undated'))})
 ]})
}
