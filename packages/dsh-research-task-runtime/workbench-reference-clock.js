// ECB euro reference rates are released around 16:00 CET on TARGET
// business days. A check can be late, but the observation keeps its own date.
// https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
// https://www.ecb.europa.eu/ecb/contacts/working-hours/html/index.en.html
const day=86400000,hour=3600000
const frankfurt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',hour:'2-digit',hourCycle:'h23'})

// Gregorian Easter (Meeus/Jones/Butcher). Compute the two movable
// TARGET holidays as UTC calendar dates, independent of the host zone.
function easterSunday(year){
 const a=year%19,b=Math.floor(year/100),c=year%100
 const d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3)
 const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4
 const l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451)
 const n=h+l-7*m+114
 return Date.UTC(year,Math.floor(n/31)-1,n%31+1)
}

function referenceDay(stamp){
 const date=new Date(stamp),weekday=date.getUTCDay()
 if(weekday===0||weekday===6)return false
 const key=(date.getUTCMonth()+1)*100+date.getUTCDate()
 if([101,501,1225,1226].includes(key))return false
 const easter=easterSunday(date.getUTCFullYear())
 return stamp!==easter-2*day && stamp!==easter+day
}

export const dailyEcbReference=(mapping,minutes)=>
 minutes===1440&&mapping?.observedWorkbench?.kind==='ecb-cross-rate'

export function nextReferenceCheck(now,retry=false){
 // Always run after the fixing. At 12:00 UTC the Frankfurt clock
 // already reflects the offset in force at 17:05 on that same date.
 const start=Math.floor(+now/day)*day
 for(let date=start;date<=start+7*day;date+=day){
  if(!referenceDay(date))continue
  const noon=date+12*hour
  const time=noon+(17-Number(frankfurt.format(noon)))*hour+5*60000
  if(time>+now)return time
  if(retry&&+now<time+2*hour)return +now+30*60000
 }
 throw Error('无法确定欧洲央行下一公布日')
}
