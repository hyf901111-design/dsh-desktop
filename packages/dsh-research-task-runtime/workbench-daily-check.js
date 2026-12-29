// A user may specify a civil time for the single public feed on a board.
// Only the original instruction can select a clock. The model's title,
// component prompt, article text and query parameters never participate.
export function readDailyCheck(value){
 if(value&&typeof value==='object'&&Object.keys(value).length===2&&
    typeof value.time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value.time)&&
    ['local','Asia/Shanghai','UTC'].includes(value.zone))
  return {time:value.time,zone:value.zone}
}

// Carry only the verified time and session flag into the status projection.
export function componentCheckSchedule(row){
 const plan=row?.mapping?.observedWorkbench
 if(row?.marketHours===true||plan?.kind==='measurements'&&plan.settings?.profile==='equity-prices'&&plan.settings.marketHours===true)
  return {marketHours:true}
 const daily=readDailyCheck(row?.dailyCheck??plan?.dailyCheck)
 return daily?{dailyCheck:Object.freeze(daily)}:{}
}

function number(word){
 if(/^\d{1,2}$/u.test(word))return Number(word)
 const digit=s=>'零一二三四五六七八九'.indexOf(s)
 if(!/^(?:[零一二三四五六七八九]|零[一二三四五六七八九]|[一二三四五]?十[一二三四五六七八九]?)$/u.test(word))return NaN
 if(!word.includes('十'))return digit(word.at(-1))
 const [a,b]=word.split('十')
 return 10*(a?digit(a):1)+(b?digit(b):0)
}
const feeds=new Set(['ecb-cny-comparison','journal-latest','treasury-curve','github-releases','github-release-activity','npm-daily','npm-downloads','usgs-earthquakes'])
export function dailyCheckFor(raw,source,count){
 if(source?.intervalMinutes!==1440||count!==1||!feeds.has(source.profile))return
 return dailyInstruction(raw)
}

export function dailyInstruction(raw){
 return dailyRequest(raw)?.check
}

// Retain the exact requested clock separately from quantities such as
// prices, date ranges and totals. Only a validated check may be elided.
export function dailyRequest(raw){
 if(typeof raw!=='string'||raw.length>1600)return
 const text=raw.normalize('NFKC').replace(/两(?=点|时)/gu,'二')
 if(/(?:不(?:需要|要|用|必|再|在)?|无需|禁止|(?<!分)别|取消|停[止用]|请勿)[^。;,\n]{0,10}(?:每天|每日|检查|更新|刷新|同步|查询)|仅手动|工作日|交易日|周末|周[一二三四五六日]|每周|隔天|每隔|截止|改到|改成|定时任务|提醒|外发|推送|发送|假期|假日|节假日|时区|[“”「」"\x60]/u.test(text))return
 const zones=text.match(/北京(?:时间|时刻)|上海时间|本地时间|UTC(?![+\-−0-9])/giu)??[]
 if(zones.length>1||/(?:当地|美东|纽约|东京|伦敦|欧洲|美西|香港|台湾|新加坡)时间|GMT\b|UTC\s*[+\-−0-9]/iu.test(text.replace(/UTC\s+(?=\d{1,2}:\d{2})/iu,'')))return
 const q=zones.length?text.replace(/(?:按\s*)?(?:北京(?:时间|时刻)|上海时间|本地时间|UTC(?![+\-−0-9]))/iu,''):text
 if(/(?:时间|时区|时刻)(?=\s*(?:每天|每日|\d|早|晚|上午|下午))|\b(?:[PCEAM][SD]T|CET|CEST|BST|JST|KST|HKT|SGT)\b/iu.test(q))return
 if((q.match(/(?:\d{1,2}:|[\d零一二三四五六七八九十]+[点时])/gu)??[]).length!==1)return
 const slot=/(?:每天|每日)\s*(?:于|在)?\s*(凌晨|清晨|早上?|上午|中午|下午|晚上?)?\s*([\d零一二三四五六七八九十]{1,3})(?::(\d{2})|(?:点|时)(?:整|(半)|([\d零一二三四五六七八九十]{1,3})分)?)\s*(?:自动|重新|准时|定时)?(?:检查|更新|刷新|同步|查询?|获取|拉取)(?:一次|一遍)?(?=$|[。;!?,\s]|最新|数据|列表|期刊|论文|新文|文章|记录|并)/u.exec(q)
 if(!slot)return
 const [,part,h,minutes,half,spoken]=slot
 let hour=number(h)
 const minute=minutes?Number(minutes):half?30:spoken?number(spoken):0
 if(part){
  if(hour>12)return
  if(/下午|晚/u.test(part)){
   if(hour===0||hour===12)return
   hour+=12
  }else if(part==='中午'){
   if(hour===1||hour===2)hour+=12
   else if(hour!==11&&hour!==12)return
  }else if(hour===12)return
 }
 const pad=n=>String(n).padStart(2,'0')
 const zone=!zones.length||zones[0]==='本地时间'?'local':zones[0].toUpperCase()==='UTC'?'UTC':'Asia/Shanghai'
 const check=readDailyCheck({time:pad(hour)+':'+pad(minute),zone})
 if(check)return {check,withoutTime:q.replace(slot[0],'每天刷新')}
}

export function bindingDailyCheck(mapping,minutes){
 const plan=mapping?.observedWorkbench
 if(minutes===1440&&(plan?.kind==='journal'||plan?.kind==='measurements'&&feeds.has(plan.settings?.profile)||
    plan?.kind==='ecb-cross-rate'&&plan.view==='comparison'))
  return readDailyCheck(plan.dailyCheck)
}

export function dailyTarget(check,now,next=false){
 const [h,m]=check.time.split(':').map(Number)
 // Use calendar days for local times across a change in UTC offset.
 if(check.zone==='local'){
  const d=new Date(+now)
  if(next)d.setDate(d.getDate()+1)
  return d.setHours(h,m,0,0)
 }
 const offset=check.zone==='Asia/Shanghai'?8*3600000:0
 const d=new Date(+now+offset)
 if(next)d.setUTCDate(d.getUTCDate()+1)
 return d.setUTCHours(h,m,0,0)-offset
}
