import {bindingDailyCheck,dailyTarget} from './workbench-daily-check.js'
import {dailyEcbReference,nextReferenceCheck} from './workbench-reference-clock.js'

// The Shanghai session closes on the same civil day throughout China.
// Schedule in local exchange time, not "24 hours after creation". The
// actual calendar is checked before requesting any daily bars.
export const isFundClose=mapping=>mapping?.observedWorkbench?.kind==='fund-close'
const shift=8*3600000
const minute=60000
const closeMinute=17*60+5
export function afterFundClose(now){
 const local=new Date(+now+shift)
 const day=local.getUTCDay()
 return day>0&&day<6&&local.getUTCHours()*60+local.getUTCMinutes()>=closeMinute
}
export function nextFundClose(now,retry=false){
 const date=new Date(+now+shift)
 if(retry&&afterFundClose(now)&&date.getUTCHours()<23)return +now+30*minute
 date.setUTCHours(17,5,0,0)
 if(date.getTime()<=+now+shift)date.setUTCDate(date.getUTCDate()+1)
 while(date.getUTCDay()===0||date.getUTCDay()===6)date.setUTCDate(date.getUTCDate()+1)
 return date.getTime()-shift
}

// Only the opt-in intraday quote recipe uses exchange hours. This is
// a weekday window, not a holiday calendar or evidence of trading. Include
// one last check during the closing minute, and leave explicit refresh alone.
export const sessionQuotes=mapping=>mapping?.observedWorkbench?.kind==='measurements'&&
 mapping.observedWorkbench.settings?.profile==='equity-prices'&&mapping.observedWorkbench.settings.marketHours===true
export function quoteWindow(at){
 const local=new Date(+at+shift)
 const time=local.getUTCHours()*60+local.getUTCMinutes()
 const weekday=()=>local.getUTCDay()>0&&local.getUTCDay()<6
 if(weekday()){
  if(time>=570&&time<=690||time>=780&&time<=900)return +at
  if(time>690&&time<780)return local.setUTCHours(13,0,0,0)-shift
  if(time>900)local.setUTCDate(local.getUTCDate()+1)
 }
 while([0,6].includes(local.getUTCDay()))local.setUTCDate(local.getUTCDate()+1)
 return local.setUTCHours(9,30,0,0)-shift
}

// A sleeping computer or an invisible board may miss its due time.
// Do not catch up a missed after-hours update during the next session.
export function nextComponentCheck(mapping,minutes,now,retry=false){
 if(sessionQuotes(mapping))return quoteWindow(+now+minutes*minute)
 const daily=bindingDailyCheck(mapping,minutes)
 if(daily){
  const today=dailyTarget(daily,now)
  return today>now?today:dailyTarget(daily,now,true)
 }
 // The publication calendar is the default only when no daily clock was requested.
 if(dailyEcbReference(mapping,minutes))return nextReferenceCheck(now,retry)
 return isFundClose(mapping)?nextFundClose(now,retry):now+minutes*minute
}
export function checkCloseInterval(mapping,minutes){
 if(isFundClose(mapping)&&![0,1440].includes(minutes))
  throw Error('基金收盘对照仅支持交易日盘后更新或手动刷新')
}
