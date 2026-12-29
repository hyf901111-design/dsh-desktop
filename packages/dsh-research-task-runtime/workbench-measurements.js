import {curveTable,releaseTable,activityTable,checkDatedProgress} from './dated-measurements.js'
import {cityPoint,cityClock,localForecastTimes} from './workbench-city-forecast.js'

// A workbench measurement is an ordinary, inspectable table. The public
// adapter owns the endpoint, the units and the source identity. Optional
// visual encodings reference columns by index and never contain observations.
const specs={
 'treasury-curve':{source:'treasury-curve',max:1,minMinutes:60,standard:1440},
 'github-release-activity':{source:['github-repo','github-releases'],max:12,minMinutes:60,standard:1440},
 'github-releases':{source:'github-releases',max:6,minMinutes:60,standard:1440},
 'github-repositories':{source:'github-repo',max:8,minMinutes:15,standard:1440},
 'npm-daily':{source:'npm-downloads',max:6,minMinutes:60,standard:1440},
 'npm-downloads':{source:'npm-downloads',max:8,minMinutes:60,standard:1440},
 'equity-prices':{source:'tencent-quotes',max:1,minMinutes:1,standard:1},
 'repository-packages':{source:['github-repo','npm-downloads'],max:16,minMinutes:60,standard:1440},
 'usgs-earthquakes':{source:'usgs-earthquakes',max:1,minMinutes:5,standard:30},
 'met-hourly':{source:'met-weather',max:6,minMinutes:60,standard:60},
}
const clean=(value,max=256)=>typeof value==='string'&&value.trim()!==''&&value.length<=max&&!/[\u0000-\u001f]/u.test(value)
const positive=n=>Number.isSafeInteger(n)&&n>0
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const only=(v,fields)=>object(v)&&Object.keys(v).every(k=>fields.includes(k))
const unique=arr=>new Set(arr).size===arr.length
const check=(ok,why)=>{if(!ok)throw Error(why)}
export const repoName=value=>typeof value==='string'&&/^[a-z0-9_.-]{1,80}\/[a-z0-9_.-]{1,100}$/iu.test(value)&&
 value.split('/').every(part=>part!=='.'&&part!=='..')
const seconds=value=>Number.isFinite(Date.parse(value))?Date.parse(value):NaN
const isoTime=value=>clean(value,36)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u.test(value)&&Number.isFinite(seconds(value))
const isoDate=value=>clean(value,10)&&/^\d{4}-\d{2}-\d{2}$/u.test(value)&&Number.isFinite(seconds(value))&&new Date(value).toISOString().startsWith(value)
const dateTime=(t,local=false)=>new Date(seconds(t)+(local?28800000:0)).toISOString().slice(0,16).replace('T',' ')
const periodDays={'last-day':1,'last-week':7,'last-month':30}
const coordinate=(n,max)=>Number.isFinite(n)&&Math.abs(n)<=max&&Number(n.toFixed(4))===n

// Preserve the field order of saved temperature/wind views. Additional
// measures are opt-in and never alter the request URL or its cache key.
export const forecastFields={
 air_temperature:{name:'气温',unit:'°C',sourceUnit:'celsius'},
 wind_speed:{name:'风速',unit:'m/s',sourceUnit:'m/s'},
 precipitation_1h:{name:'下一小时降水量',unit:'mm',sourceUnit:'mm'}
}
export const hourlyFieldsOf=config=>config.hourlyFields??['air_temperature','wind_speed']

export const mainlandTradeSymbol=s=>typeof s==='string'&&/^(?:sh(?:60[0135]|688)|sz(?:00[0-3]|30[01]))\d{3}$/u.test(s)

export function measurementPanel(config){
 check(only(config,['profile','requests','intervalMinutes','locations','timeZone','hourlyFields','thresholdDays','quoteActivity','quoteTurnover','marketHours'])&&Object.hasOwn(specs,config.profile),'请保留该数据源的查询条件和更新频率。')
 const {profile}=config
 check(config.quoteActivity===undefined||profile==='equity-prices'&&config.quoteActivity===true,'行情涨跌与成交量只使用已核对的沪深股票报价。')
 check(config.quoteTurnover===undefined||profile==='equity-prices'&&config.quoteTurnover===true,'成交额只使用已核对的沪深股票报价。')
 check(config.marketHours===undefined||profile==='equity-prices'&&config.marketHours===true,'交易时段检查仅适用于沪深个股。')
 const {source:sources,max,minMinutes,standard}=specs[profile]
 const intervalMinutes=config.intervalMinutes??standard
 check(intervalMinutes===0||Number.isInteger(intervalMinutes)&&intervalMinutes>=minMinutes&&intervalMinutes<=10080,
  '此来源的自动检查间隔至少为 '+minMinutes+' 分钟，快照使用 0。')
 check(Array.isArray(config.requests)&&config.requests.length&&config.requests.length<=max,'此来源支持 1–'+max+' 项请求。')
 const paired=Array.isArray(sources)
 const activity=profile==='github-release-activity'
 if(activity)check(config.requests.length%2===0,'每个仓库需同时核对推送和稳定版。')
 else if(paired)check(config.requests.length>=4&&config.requests.length%2===0,'至少需要两组逐项匹配的仓库和包名。')
 const hourly=profile==='met-hourly'
 if(config.hourlyFields!==undefined){
  const fields=config.hourlyFields
  check(hourly&&Array.isArray(fields)&&fields.length>0&&fields.length<=3&&unique(fields)&&
    fields.every(key=>typeof key==='string'&&Object.hasOwn(forecastFields,key)),'请选择预报接口提供的逐小时字段，不能重复。')
 }
 const releases=profile==='github-releases'
 if(config.thresholdDays!==undefined)check(releases&&positive(config.thresholdDays)&&config.thresholdDays<=3650,'版本天数阈值应为 1 至 3650 的整数。')
 const zoned=hourly||activity||profile==='usgs-earthquakes'||releases
 const timeZone=config.timeZone??'UTC'
 check((zoned||config.timeZone===undefined)&&['UTC','Asia/Shanghai'].includes(timeZone),'可指定 UTC 或北京时间，其他时区请保留普通来源任务。')
 check(config.locations===undefined||hourly&&Array.isArray(config.locations)&&config.locations.length===config.requests.length&&
  unique(config.locations)&&config.locations.every(s=>clean(s,48)&&s===s.trim()&&!/[<>]/u.test(s)),'地点名需与坐标逐项对应。')
 const identities=[],ranges=new Set()
 const requests=config.requests.map((r,i)=>{
  const source=paired?sources[i%2]:sources
  check(only(r,['source','parameters_json'])&&r.source===source&&clean(r.parameters_json,1200),
   activity?'请按 github-repo、github-releases 顺序逐个核对同一仓库。':paired?'请按 GitHub 仓库、npm 包的顺序逐对请求。':'要求同一来源的标准查询。')
  let p
  try{p=JSON.parse(r.parameters_json)}catch{throw Error('来源 parameters_json 需为有效的参数对象。')}
  let args
  if(source==='treasury-curve'){
   check(only(p,[]),'美债曲线只查询最新两个已公布日期。')
   args={}
   identities.push(source)
  }else if(source==='github-repo'||source==='github-releases'){
   check(only(p,['repo'])&&repoName(p.repo),'请填写明确的 GitHub owner/repo。')
   args={repo:p.repo}
   if(activity&&i%2===1)check(JSON.parse(config.requests[i-1].parameters_json).repo===p.repo,'每组查询的仓库名称必须相同。')
   else identities.push('git:'+p.repo.toLowerCase())
  }else if(source==='npm-downloads'){
   const daily=profile==='npm-daily'
   check(only(p,daily?['package','period','dailyDays']:['package','period'])&&clean(p.package,214)&&/^(?:@[a-z0-9_.-]{1,100}\/)?[a-z0-9_.-]{1,100}$/u.test(p.package)&&
    p.package.replace(/^@/u,'').split('/').every(s=>s!=='.'&&s!=='..')&&typeof p.period==='string'&&Object.hasOwn(periodDays,p.period),'请指定 npm 包和 last-day、last-week 或 last-month。')
   if(daily)check(p.period==='last-month'&&positive(p.dailyDays)&&p.dailyDays>=7&&p.dailyDays<=30,
    '逐日下载统计使用 last-month 和 7 到 30 的整数天数。')
   args={package:p.package,period:p.period,...(daily?{dailyDays:p.dailyDays}:{})}
   identities.push('npm:'+p.package)
   ranges.add(daily?p.dailyDays:p.period)
  }else if(source==='tencent-quotes'){
   check(only(p,['symbols'])&&Array.isArray(p.symbols)&&p.symbols.length>=2&&p.symbols.length<=12&&unique(p.symbols)&&
    p.symbols.every(s=>typeof s==='string'&&/^(?:sh6|sz[03])\d{5}$/u.test(s)),'请提供已核实的 2 至 12 只沪深 A 股代码。')
   if(config.quoteTurnover)check(p.symbols.every(mainlandTradeSymbol),
    '成交额仅支持已核实字段与单位的沪深 A 股。')
   args={symbols:p.symbols.slice()}
   identities.push(source)
  }else if(source==='usgs-earthquakes'){
   check(only(p,['limit','minMagnitude','days'])&&(p.days===undefined||positive(p.days)&&p.days<=7)&&positive(p.limit)&&p.limit<=100&&Number.isFinite(p.minMagnitude)&&
    p.minMagnitude>=-2&&p.minMagnitude<=10,'请指定 1 到 7 天的窗口、震级下限和最多 100 个事件。')
   args={minMagnitude:p.minMagnitude,limit:p.limit,...(p.days!==undefined?{days:p.days}:{})}
   identities.push(source)
  }else{
   check(only(p,['lat','lon','limit'])&&coordinate(p.lat,90)&&coordinate(p.lon,180)&&positive(p.limit)&&p.limit>=2&&p.limit<=48,
    '预报需要逐项核实经纬度（最多四位小数）和连续 2–48 小时的窗口。')
   args={lat:p.lat,lon:p.lon,limit:p.limit}
   identities.push(p.lat+','+p.lon)
   ranges.add(p.limit)
  }
  return {source,parameters_json:JSON.stringify(args)}
 })
 check(unique(identities)&&ranges.size<=1,'同一对比不能重复对象或混用统计窗口。')
 return {profile,requests,intervalMinutes,...(config.locations?{locations:config.locations.slice()}:{}),
  ...(config.quoteActivity?{quoteActivity:true}:{}),
  ...(config.quoteTurnover?{quoteTurnover:true}:{}),
  ...(config.marketHours?{marketHours:true}:{}),
  ...(config.thresholdDays?{thresholdDays:config.thresholdDays}:{}),
  ...(config.hourlyFields?{hourlyFields:[...config.hourlyFields]}:{}),...(zoned?{timeZone}:{})}
}

const validCount=n=>Number.isSafeInteger(n)&&n>=0
const column=(field,name,unit='')=>({field,name,unit})
const missing='来源未提供'
const axis=(fields,extra)=>({version:1,fields,...extra})

function repositories(samples,ids,stamp){
 check(Array.isArray(ids)&&ids.length===samples.length&&ids.every(positive)&&unique(ids),'多个地址指向同一仓库或缺少仓库编号。')
 const links=[],sources=[],rows=[]
 for(const [i,{p,r}] of samples.entries()){
  const a=r.records[0]
  check(r.sourceUrl==='https://api.github.com/repos/'+p.repo&&r.records.length===1&&a&&repoName(a.name)&&a.repositoryId===ids[i]&&
    a.url==='https://github.com/'+a.name&&[a.stars,a.forks,a.openIssues].every(validCount)&&
    (a.pushedAt==null||isoTime(a.pushedAt))&&isoTime(a.time),'GitHub 地址、仓库编号、时间或计数未通过核实。')
  links.push(a.url)
  const renamed=a.name.toLowerCase()!==p.repo.toLowerCase()
  sources.push({label:renamed?p.repo+' → '+a.name:a.name,url:r.sourceUrl})
  rows.push([a.name,a.stars,a.forks,a.pushedAt?.replace('T',' ')??missing,a.license||'未标注',a.language||missing,a.openIssues,
   a.description||'仓库未填写简介',a.time.replace('T',' '),String(ids[i])])
 }
 return {asOf:'GitHub · '+stamp+' UTC 获取',sources,rowLinks:links,rows,
  columns:['仓库','Stars','Forks','最后推送（UTC）','许可证标识','主要语言','开放项（含 PR）','简介','仓库更新（UTC）','仓库编号'],
  note:'Stars、Forks 为获取时的计数。最后推送与仓库更新时间分开列示，许可证取自仓库的 SPDX 标识。开放项包含拉取请求。',
  exploration:axis([column(1,'Stars'),column(2,'Forks'),column(6,'开放项（含 PR）')],{
   identity:9,detail:[3,4,5],description:7,link:'原仓库',order:'high'
  })}
}

function packageDays(samples){
 const sources=[],labels=[],rows=[]
 let total=0
 for(const {p,r} of samples){
  const {records,sourceUrl,dataTime}=r
  check(sourceUrl==='https://api.npmjs.org/downloads/range/last-month/'+encodeURIComponent(p.package)&&
   records.length===p.dailyDays&&isoDate(dataTime)&&dataTime===records.at(-1)?.day&&dataTime<=r.receivedAt.slice(0,10),
   'npm 的实际查询窗口或统计截止日与请求不符，已停止整组计算。')
  const end=seconds(dataTime)
  for(const [i,item] of records.entries()){
   check(item?.package===p.package&&validCount(item.downloads)&&isoDate(item.day)&&
    seconds(item.day)===end-(records.length-1-i)*86400000,'npm 缺少连续的逐日记录，已停止整组计算。')
   if(!labels.length)rows.push([item.day])
   check(rows[i][0]===item.day,'各包的 npm 统计截止日尚未对齐，请稍后刷新。')
   rows[i].push(item.downloads)
   total+=item.downloads
  }
  sources.push({label:'npm · '+p.package,url:sourceUrl})
  labels.push(p.package)
 }
 check(Number.isSafeInteger(total),'下载量合计超出安全整数范围。')
 const through=rows.at(-1)[0]
 return {sources,rows,columns:['日期（UTC）',...labels],asOf:rows[0][0]+' 至 '+through+' · UTC',
  note:'npm 最近 '+rows.length+' 个已公布统计日。'+(labels.length>1?'占比按所选 '+labels.length+' 个包在同一区间的下载总次数计算。':'')+
   '统计含自动化下载，无法推断独立用户数。',
  exploration:axis([{name:'每日下载量',unit:'次',fields:labels.map((_,i)=>i+1)}],{calendar:0,labels,through})}
}

function packages(samples){
 const intervals=new Set(),sources=[],rows=[]
 for(const {p,r} of samples){
  const a=r.records[0]
  check(r.records.length===1&&a?.package===p.package&&r.sourceUrl==='https://api.npmjs.org/downloads/point/'+p.period+'/'+encodeURIComponent(p.package)&&
   validCount(a.downloads)&&isoDate(a.start)&&isoDate(a.end)&&r.dataTime===a.end&&a.end<=r.receivedAt.slice(0,10)&&
   seconds(a.end)-seconds(a.start)===(periodDays[p.period]-1)*86400000,'npm 返回的包名、统计窗口或下载计数与请求不符。')
  intervals.add(a.start+' 至 '+a.end)
  sources.push({label:'npm · '+a.package,url:r.sourceUrl})
  rows.push([a.package,a.downloads,a.start,a.end])
 }
 check(intervals.size===1,'不同包的有效统计日期还没有对齐，本次不计算差距。')
 return {sources,rows,columns:['包名','下载量（次）','统计开始','统计结束'],
  asOf:[...intervals][0]+' · UTC',
  note:'npm 最近 '+periodDays[samples[0].p.period]+' 个已有统计的日期，包含首尾日。下载次数不代表独立用户数，也可能包括自动化下载。',
  exploration:axis([column(1,'下载量','次')],{identity:0,detail:[],order:'high',through:rows[0][3]})}
}

// Keep the two provider receipts separate. The order in settings is
// fixed by the explicit (repository, package) pairs, never by ranking
// or similarity. Validate every source before publishing any row.
function projectRows(samples,ids){
 const git=samples.filter((_,i)=>i%2===0),npm=samples.filter((_,i)=>i%2===1)
 const repos=repositories(git,ids,stampOf(git)),downloads=packages(npm)
 const period=periodDays[npm[0].p.period]
 return {columns:['仓库','Stars','npm 包名','下载量（次）','统计开始','统计结束','仓库编号'],
  rows:repos.rows.map((r,i)=>[r[0],r[1],...downloads.rows[i],r[9]]),
  rowLinks:repos.rowLinks,sources:[...repos.sources,...downloads.sources],
  asOf:repos.asOf+' · npm '+downloads.asOf,
  note:'按指定的仓库和包一一对应。Stars 是获取时的计数。'+downloads.note,
  exploration:axis([column(1,'Stars'),column(3,'下载量','次')],{
   identity:6,detail:[2,4,5],link:'原仓库',order:'high',through:downloads.exploration.through,
   registry:{column:2,days:period,observed:git.map(s=>s.r.receivedAt)}
  })}
}
function stampOf(samples){
 const received=samples.map(({r})=>r.receivedAt).sort()
 const first=dateTime(received[0]),last=dateTime(received.at(-1))
 return first===last?last:first+' 至 '+last
}

// Keep the vendor's daily return as a distinct published column. Never
// substitute it for a comparison with today's open, high or low.
function priceRows({p,r},{quoteActivity:activity,quoteTurnover:turnover,marketHours}){
 const {symbols}=p
 check(r.records.length===symbols.length&&!r.missingSymbols?.length&&
  r.sourceUrl==='https://qt.gtimg.cn/?q='+encodeURIComponent(symbols.join(',')),
  '未取得整组证券的原始报价，本次不更新排名。')
 const numberOrNull=v=>v==null||Number.isFinite(v)
 const facts=symbols.map(symbol=>{
  const a=r.records.find(x=>x?.symbol===symbol)
  check(a&&a.code===symbol.slice(2)&&clean(a.name,48)&&a.currency==='CNY'&&a.priceUnit==='CNY'&&
   a.timezone==='Asia/Shanghai'&&/^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u.test(a.time)&&
   isoDate(a.time.slice(0,10))&&[a.price,a.open,a.previousClose,a.high,a.low].every(v=>numberOrNull(v)&&(v==null||v>=0))&&
   numberOrNull(a.changePercent),'证券代码、人民币单价或北京时间未通过校验。')
  if(turnover)check(a.price>0&&Number.isFinite(a.changePercent)&&a.turnoverUnit==='元'&&Number.isFinite(a.turnoverCny)&&
   a.turnoverCny>=0&&a.turnoverCny<=Number.MAX_SAFE_INTEGER,'最新价、涨跌幅或人民币成交额不全，保留上次完整行情。')
  if(activity)check(Number.isFinite(a.change)&&Number.isFinite(a.changePercent)&&
   a.volumeUnit==='手'&&Number.isSafeInteger(a.volumeLots)&&a.volumeLots>=0,
   '当日涨跌或成交量不全，未采用缺少原始值的报价。')
  return a
 })
 const times=facts.map(a=>a.time).sort()
 check(unique(facts.map(a=>a.name))&&times[0].slice(0,10)===times.at(-1).slice(0,10),
  '报价交易日期未对齐或简称重复，本次不更新跨证券比较。')
 const asOf='腾讯财经报价 · '+times[0]+(times.at(-1)===times[0]?'':'–'+times.at(-1).slice(-8))+'（北京时间）'
 const labels=['最新价','今开','昨收','最高价','最低价']
 const amount=activity?11:9
 const timing=marketHours?'按北京时间周一至周五 09:30–11:30、13:00–15:00 检查，节假日可能无新报价。':'休市期间保留最后报价。'
 return {asOf,sources:[{label:'腾讯财经 · 报价',url:r.sourceUrl}],
  columns:['名称','代码',...labels.map(v=>v+'（元）'),'最后报价（北京时间）','行情涨跌幅（%）',...(activity?['行情涨跌额（元）','成交量（手）']:[]),...(turnover?['成交额（元）']:[])],
  rows:facts.map(a=>[a.name,a.code,a.price??null,a.open??null,a.previousClose??null,a.high??null,a.low??null,a.time,a.changePercent??null,...(activity?[a.change,a.volumeLots]:[]),...(turnover?[a.turnoverCny]:[])]),
  note:turnover?'成交额为来源原报人民币金额，涨跌幅沿用来源口径。'+(activity?'成交量按整手取整。':'')+timing+'报价时间不代表逐笔成交时间。':
   activity?'涨跌幅、涨跌额和成交量均为腾讯报价原值。成交量按整手取整。休市时保留最后报价，报价时间不代表最后成交时间。':'行情涨跌幅为来源原值。相对变化按所选基准单独计算。缺报或无有效基准不参与排名。休市期间保留最后报价。来源提供报价时刻，未提供逐笔成交时间。',
  exploration:axis([...labels.map((name,i)=>column(i+2,name,'元')),column(8,'行情涨跌幅','%'),...(activity?[column(9,'涨跌额','元'),column(10,'成交量','手')]:[]),...(turnover?[column(amount,'成交额','元')]:[])],{
   identity:1,detail:[7],order:'high',quoteTime:7
  })}
}

function earthquakes({p,r},local){
 const {start,end}=r.coverage??{},zone=local?'北京时间':'UTC'
 const days=p.days??1,windowLabel=days===1?'24 小时':days+' 天'
 const query=new URL(r.sourceUrl)
 const args={format:'geojson',starttime:start,endtime:end,minmagnitude:p.minMagnitude,limit:p.limit,orderby:'time'}
 check(query.origin==='https://earthquake.usgs.gov'&&query.pathname==='/fdsnws/event/1/query'&&
  isoTime(start)&&isoTime(end)&&seconds(end)-seconds(start)===days*86400000&&r.records.length<=p.limit&&
  seconds(end)<=seconds(r.receivedAt)&&Object.entries(args).every(([k,v])=>query.searchParams.get(k)===String(v))&&
  query.searchParams.size===Object.keys(args).length&&r.units?.depth==='km','USGS 事件窗口或过滤条件无法核实。')
 const links=[],rows=[],ids=[]
 let prev=seconds(end)
 for(const a of r.records){
  check(clean(a?.id,80)&&/^[a-z\d_-]+$/iu.test(a.id)&&a.url==='https://earthquake.usgs.gov/earthquakes/eventpage/'+a.id&&
   isoTime(a.time)&&seconds(a.time)>=seconds(start)&&seconds(a.time)<=prev&&Number.isFinite(a.magnitude)&&a.magnitude>=p.minMagnitude&&
   (a.depth===null||Number.isFinite(a.depth))&&Number.isFinite(a.latitude)&&Math.abs(a.latitude)<=90&&
   Number.isFinite(a.longitude)&&Math.abs(a.longitude)<=180,'USGS 原始记录含无法核对的事件或位置。')
  prev=seconds(a.time)
  links.push(a.url)
  ids.push(a.id)
  rows.push([a.place||a.id,a.magnitude,a.depth??'缺测',dateTime(a.time,local)+a.time.slice(16,19),a.latitude,a.longitude,a.id,a.time])
 }
 check(unique(ids),'USGS 返回了重复的事件编号。')
 const scope='近 '+windowLabel+' · 震级 ≥ '+p.minMagnitude
 return {rows,rowLinks:links,columns:['位置','震级','深度（km）','发生时间（'+zone+'）','纬度（°）','经度（°）','事件编号','原始时间（UTC）'],
  asOf:scope+(rows.length===p.limit?' · 最新 '+p.limit+' 条':'')+' · 截至 '+dateTime(end,local)+' '+zone,
  note:'USGS · '+dateTime(start,local)+' 至 '+dateTime(end,local)+'（'+zone+'），按发生时间倒序，最多 '+p.limit+
   ' 条。分布仅覆盖返回的记录，震级类型以各事件页为准，初测值可能修订。',
  sources:[{label:'USGS · 最近 '+windowLabel+'查询',url:r.sourceUrl},
   {label:'USGS · 震源深度说明',url:'https://www.usgs.gov/faqs/what-depth-do-earthquakes-occur-what-significance-depth'}],
  exploration:axis([column(1,'震级'),column(2,'深度','km')],{identity:6,detail:[3,4,5],eventTime:3,link:'原始事件',order:'high',windowEnd:end,...(days>1?{windowStart:start}:{}),
   ...(!rows.length?{emptyResult:'USGS 该时间范围内没有符合条件的事件'}:{})})}
}

function hourlyForecast(samples,locations,local,keys){
 const {limit}=samples[0].p
 const names=locations??samples.map(({p})=>p.lat+', '+p.lon)
 const zone=local?'北京时间':'UTC'
 const issue=[],sources=[],columns=['预报有效时间（'+zone+'）'],timeline=[]
 const published=[]
 for(const [i,{r,p}] of samples.entries()){
  const url='https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+p.lat.toFixed(4)+'&lon='+p.lon.toFixed(4)
  check(r.sourceUrl===url&&keys.every(k=>r.units?.[k]===forecastFields[k].sourceUnit)&&isoTime(r.dataTime)&&
    r.records.length===limit&&seconds(r.dataTime)<=seconds(r.receivedAt),'未取得 MET Norway 对应位置、单位或发布时间的完整预报。')
  issue.push(names[i]+' '+dateTime(r.dataTime,local))
  published.push(r.dataTime)
  sources.push({label:'MET Norway · '+names[i]+' ('+p.lat+', '+p.lon+')',url})
  columns.push(...keys.map(k=>names[i]+' '+forecastFields[k].name+'（'+forecastFields[k].unit+'）'))
  const at=r.windowAt??r.receivedAt
  check(isoTime(at)&&seconds(at)>=seconds(r.receivedAt),'无法核对预报窗口。')
  r.records.forEach((a,j)=>{
   const t=seconds(a?.time)
   check(isoTime(a?.time)&&t%3600000===0&&
      (!j?t>=seconds(at)&&t<seconds(at)+3600000:t===seconds(r.records[j-1].time)+3600000),
     '请求的逐小时预报存在缺项或时距变化，不能插值补齐。')
   if(!i)timeline.push([dateTime(a.time,local)])
   check(timeline[j][0]===dateTime(a.time,local),'不同地点的预报有效时刻还未对齐，请稍后更新。')
   const values=keys.map(key=>{
    const value=a[key]
    if(value===null||value===undefined)return '缺测'
    check(Number.isFinite(value)&&(key==='air_temperature'||value>=0),'预报返回了无效的'+forecastFields[key].name+'。')
    return value
   })
   timeline[j].push(...values)
  })
 }
 sources.push({label:'CC BY 4.0',url:'https://creativecommons.org/licenses/by/4.0/'})
 const urban=samples.every(({p},i)=>cityPoint(names[i],p.lat,p.lon))
 const origin=urban?names.join('、')+'市区代表点':''
 if(urban)sources.push({label:'Natural Earth · 市区代表点',url:'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/'})
 const {lat,lon}=samples[0].p
 const locationClock=urban&&samples.length===1&&cityClock(names[0],lat,lon)
 if(locationClock){
  columns.splice(1,0,'当地时间（'+names[0]+'）')
  const times=localForecastTimes(locationClock,samples[0].r.records.map(row=>row.time))
  timeline.forEach((row,i)=>row.splice(1,0,times[i]))
 }
 return {columns,rows:timeline,sources,
  // Compare the same minute precision shown to the reader. Preserve
  // every original timestamp, including seconds, in exploration.published.
  asOf:(urban?origin+' · ':'')+'发布（'+zone+'） · '+(new Set(published.map(t=>dateTime(t,local))).size===1?dateTime(published[0],local):issue.join('；')),
  note:(urban?origin+'预报，具体地点可能不同。':'')+
   (locationClock?'当地时间按 '+locationClock+' 换算。':'')+'数据来自 MET Norway（CC BY 4.0）。按'+zone+'转换时间并对齐连续 '+limit+' 个逐小时预报值，非实测。'+
   (keys.includes('precipitation_1h')?'降水量为从所列时刻起下一小时的累计预报值，缺测不计为零，不拆分更长时段。':''),
  exploration:axis(keys.map((key,j)=>({
   name:forecastFields[key].name,unit:forecastFields[key].unit,fields:names.map((_,i)=>keys.length*i+(locationClock?2:1)+j)
  })),{labels:names,clock:0,zone,published,...(locationClock?{locationClock}:{})})}
}

export function measurementProjection(panel,settings,responses,omittedRepositories=[]){
 const repositoryIds=settings.profile==='github-release-activity'?responses.filter((_,i)=>i%2===0).map(r=>r.records[0]?.repositoryId):
  ['github-repositories','github-releases','repository-packages'].includes(settings.profile)?
  responses.filter((_,i)=>['github-repo','github-releases'].includes(settings.requests[i]?.source)).map(r=>r.records[0]?.repositoryId):undefined
 const mapping={version:1,type:panel.type,variant:'table',title:panel.title,
  observedWorkbench:{kind:'measurements',settings,...(repositoryIds?{repositoryIds}:{}),
   ...(omittedRepositories.length?{omittedRepositories}:{})}}
 const keyed=Object.fromEntries(responses.map((v,i)=>['q'+i,v]))
 return {mapping,data:measurementRows(mapping,keyed)}
}

export function measurementRows(mapping,results){
 const {settings,repositoryIds}=mapping.observedWorkbench
 const {profile,requests,timeZone,locations}=measurementPanel(settings)
 check(mapping.type==='market'&&mapping.variant==='table'&&object(results)&&Object.keys(results).length===requests.length,
  '数据列与查询数量不匹配。')
 const samples=requests.map(({source,parameters_json},i)=>{
  const r=results['q'+i]
  check(r?.sourceId===source&&isoTime(r.receivedAt)&&Array.isArray(r.records)&&r.records.length<=100&&
   (r.records.length||source==='usgs-earthquakes'&&r.quality==='empty-result'),'未取得该来源的完整查询结果。')
  return {r,p:JSON.parse(parameters_json)}
 })
 const local=timeZone==='Asia/Shanghai'
 const view=profile==='treasury-curve'?curveTable(samples[0]):
  profile==='github-release-activity'?activityTable(samples,repositoryIds,local):
  profile==='github-releases'?releaseTable(samples,repositoryIds,local,settings.thresholdDays):
  profile==='github-repositories'?repositories(samples,repositoryIds,stampOf(samples)):
  profile==='repository-packages'?projectRows(samples,repositoryIds):
  profile==='equity-prices'?priceRows(samples[0],settings):
  profile==='npm-daily'?packageDays(samples):
  profile==='npm-downloads'?packages(samples):profile==='usgs-earthquakes'?earthquakes(samples[0],local):
  hourlyForecast(samples,locations,local,hourlyFieldsOf(settings))
 // The saved subset must stay marked even after a successful refresh.
 const omitted=mapping.observedWorkbench.omittedRepositories
 if(omitted!==undefined){
  check(profile==='github-repositories'&&Array.isArray(omitted)&&omitted.length>0&&
   omitted.length+requests.length<=specs[profile].max&&omitted.every(repoName)&&
   unique([...samples.map(s=>s.p.repo),...omitted].map(s=>s.toLowerCase())),
   '未接入的仓库清单与已验证的来源不一致。')
  const names=omitted.join('、')
  const label=names.length<=130?names:names.slice(0,126)+'…'
  const summary='仅接入 '+requests.length+'/'+(requests.length+omitted.length)+' 个仓库'
  const detail='未接入（404） '+label
  view.exploration.coverage={summary,detail}
  view.note=summary+'，'+detail+'。'+view.note
 }
 return {version:1,type:'market',variant:'table',title:mapping.title,...view}
}

// Pin identity across renames; avoid moving on-screen windows backwards
// when a cache or provider returns an older edition.
// Keep a single earlier issuance, never a rolling series of editions.
// A new viewport or a later poll of the same forecast is not a revision.
export function nextMeasurement(prior,next){
 assertObservationProgress(prior,next)
 const a=prior.exploration,b=next.exploration
 if(b?.clock!==0||a?.clock!==0||b.published?.length!==2||a.published?.length!==2||
    b.fields?.length!==1||b.fields[0].name!=='下一小时降水量'||b.fields[0].unit!=='mm'||
    b.zone!==a.zone||next.columns.length!==3||!next.sources?.length||
    ![[prior.columns,next.columns],[prior.sources,next.sources],[a.labels,b.labels],[a.fields,b.fields]]
     .every(([left,right])=>JSON.stringify(left)===JSON.stringify(right)))return next
 const newer=b.published.some((t,i)=>seconds(t)>seconds(a.published[i]))
 const previous=newer?{published:a.published,rows:prior.rows}:a.previousRain
 const {published,rows}=previous??{}
 if(!Array.isArray(published)||published.length!==2||
    !published.every((t,i)=>isoTime(t)&&seconds(t)<=seconds(b.published[i]))||
    !published.some((t,i)=>seconds(t)<seconds(b.published[i]))||
    !Array.isArray(rows)||rows.length!==next.rows.length||rows.length>100||
    !rows.every((r,i)=>Array.isArray(r)&&r.length===3&&typeof r[0]==='string'&&
     /^\d{4}-\d\d-\d\d \d\d:00$/u.test(r[0])&&r.slice(1).every(x=>x==='缺测'||Number.isFinite(x)&&x>=0)&&
     (!i||Date.parse(r[0].replace(' ','T')+'Z')-Date.parse(rows[i-1][0].replace(' ','T')+'Z')===3600000))||
    rows[0][0]>next.rows[0][0]||rows.at(-1)[0]<next.rows[0][0])return next
 return {...next,exploration:{...b,previousRain:{published,rows}}}
}

export function assertObservationProgress(prior,next){
 checkDatedProgress(prior,next)
 const a=prior.exploration,b=next.exploration
 if(!a||!b)return
 if(b.published&&a.published){
  check(Array.isArray(a.published)&&Array.isArray(b.published)&&b.published.length===a.published.length&&
    a.published.every(isoTime)&&b.published.every(isoTime),'无法核对各地的预报发布时间，已保留上次数据。')
  const behind=b.published.findIndex((t,i)=>seconds(t)<seconds(a.published[i]))
  if(behind>=0){
   const city=b.labels?.[behind],zone=b.zone==='北京时间'?'北京时间':'UTC'
   const name=typeof city==='string'&&/^[\p{L}\d ·.()-]{1,24}$/u.test(city)?city:'第 '+(behind+1)+' 个地点'
   const stamp=value=>new Date(seconds(value)+(zone==='北京时间'?28800000:0)).toISOString().slice(0,19).replace('T',' ')
   // Two issuances within the same displayed minute are distinct. Never
   // replace one location or splice periods from a different edition.
   const detail=name+'的预报发布较早（'+zone+'）。本次 '+stamp(b.published[behind])+'，已保存 '+stamp(a.published[behind])+'。已保留整组预报。'
   throw Object.assign(Error(detail),{refreshIssue:'older-forecast'})
  }
  if(!(next.rows[0][0]>=prior.rows[0][0]))
   throw Object.assign(Error('本次预报的有效时段较早，已保留整组预报。'),{refreshIssue:'older-forecast'})
 }
 if(b.windowEnd&&a.windowEnd){
  const span=s=>s.windowStart?seconds(s.windowEnd)-seconds(s.windowStart):86400000
  check(span(b)===span(a),'地震目录的查询时长已改变，已保留原有范围。')
  check(seconds(b.windowEnd)>=seconds(a.windowEnd),'本次查询窗口较早，已保留较新的记录。')
 }
 if(b.through&&a.through)check(b.through>=a.through,'统计截止日早于上次，已保留较新的统计。')
 if(a.quoteTime!==undefined)check(b.quoteTime===a.quoteTime&&prior.rows.length===next.rows.length&&
  prior.rows.every((row,i)=>row[a.identity]===next.rows[i][b.identity]&&row[a.quoteTime]<=next.rows[i][b.quoteTime]),
  '证券列表变化或报价早于上次，已保留最近的整组数据。')
 if(a.registry?.observed)check(b.registry?.observed?.length===a.registry.observed.length&&
  b.registry.observed.every((date,i)=>seconds(date)>=seconds(a.registry.observed[i])),
  '仓库获取时间较早，已保留原来的排名。')
}
