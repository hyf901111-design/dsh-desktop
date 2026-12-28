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

// A sleeping computer or an invisible board may miss its due time.
// Do not catch up a missed after-hours update during the next session.
export function nextComponentCheck(mapping,minutes,now,retry=false){
 if(dailyEcbReference(mapping,minutes))return nextReferenceCheck(now,retry)
 return isFundClose(mapping)?nextFundClose(now,retry):now+minutes*minute
}
export function checkCloseInterval(mapping,minutes){
 if(isFundClose(mapping)&&![0,1440].includes(minutes))
  throw Error('基金收盘对照仅支持交易日盘后更新或手动刷新')
}
