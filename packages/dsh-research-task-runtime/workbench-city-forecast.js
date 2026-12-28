import {forecastRequestContent} from './workbench-tabs.js'

// Selected unambiguous urban reference points, not boundaries or an
// inferred user location. Natural Earth populated places v5.1.2 (public
// domain). NAME_ZH and WGS84 geometry [y,x], rounded to MET's 4 decimals.
// https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/
// ne_10m_populated_places.zip SHA256 cd149186f03d2603e0410da399b980a4357d0ac32d3a2305a49ed3dffcc41d7b
const towns={
 包头:[40.6542,109.8201],北京:[39.9017,116.3942],长春:[43.867,125.338],长沙:[28.2019,112.968],
 常州:[31.7819,119.968],成都:[30.6719,104.0681],重庆:[29.5669,106.593],大连:[38.9248,121.6279],
 东莞:[23.0215,113.7505],福州:[26.0819,119.2981],广州:[23.1247,113.2618],桂林:[25.2819,110.2781],
 贵阳:[26.582,106.7181],海口:[20.05,110.32],杭州:[30.2519,120.1681],哈尔滨:[45.7519,126.648],
 合肥:[31.852,117.2781],呼和浩特:[40.8219,111.658],济南:[36.6769,116.9931],昆明:[25.0429,102.6974],
 兰州:[36.058,103.7901],拉萨:[29.645,91.1],洛阳:[34.6438,112.4445],南昌:[28.6819,115.8781],
 南京:[32.052,118.778],南宁:[22.8219,108.3181],宁波:[29.8819,121.5481],青岛:[36.0919,120.3281],
 三亚:[18.2591,109.504],上海:[31.2184,121.4346],汕头:[23.372,116.6681],沈阳:[41.8069,123.448],
 深圳:[22.5481,114.0612],石家庄:[38.052,114.478],苏州:[31.3024,120.6181],太原:[37.877,112.5431],
 天津:[39.0828,117.1966],乌鲁木齐:[43.807,87.5731],温州:[28.0219,120.6481],武汉:[30.582,114.2681],
 无锡:[31.5819,120.298],厦门:[24.4519,118.0781],西安:[34.277,108.8931],西宁:[36.6219,101.7681],
 烟台:[37.5324,121.3981],银川:[38.4699,106.2711],郑州:[34.7569,113.6631],珠海:[22.2789,113.5658],
 淄博:[36.8214,117.9965],
 // A city clock comes from the reference point, never the reader's
 // computer. Qualify duplicate NAME_ZH entries with ADM0_A3 in Chinese.
 巴黎:[48.8581,2.353,'Europe/Paris'],东京:[35.687,139.7495,'Asia/Tokyo'],
 横滨:[35.4307,139.602,'Asia/Tokyo'],大阪:[34.6911,135.5038,'Asia/Tokyo'],
 京都:[35.0319,135.7481,'Asia/Tokyo'],新加坡:[1.295,103.8539,'Asia/Singapore'],
 首尔:[37.5683,126.9978,'Asia/Seoul'],纽约:[40.7216,-73.9957,'America/New_York'],
 波士顿:[42.3319,-71.072,'America/New_York'],洛杉矶:[34.0492,-118.232,'America/Los_Angeles'],
 旧金山:[37.7843,-122.3996,'America/Los_Angeles'],西雅图:[47.6004,-122.3153,'America/Los_Angeles'],
 芝加哥:[41.848,-87.6352,'America/Chicago'],多伦多:[43.6646,-79.3895,'America/Toronto'],
 新德里:[28.6,77.2,'Asia/Kolkata'],孟买:[19.0684,72.8758,'Asia/Kolkata'],
 曼谷:[13.7519,100.5147,'Asia/Bangkok'],迪拜:[25.2149,55.2869,'Asia/Dubai'],
 雅加达:[-6.1725,106.8275,'Asia/Jakarta'],吉隆坡:[3.1398,101.6887,'Asia/Kuala_Lumpur'],
 河内:[21.0353,105.8481,'Asia/Ho_Chi_Minh'],马德里:[40.402,-3.6853,'Europe/Madrid'],
 里斯本:[38.7247,-9.1468,'Europe/Lisbon'],柏林:[52.5238,13.3996,'Europe/Berlin'],
 维也纳:[48.202,16.3647,'Europe/Vienna'],苏黎世:[47.3819,8.5481,'Europe/Zurich'],
 日内瓦:[46.21,6.14,'Europe/Zurich'],米兰:[45.4719,9.2031,'Europe/Rome'],
 赫尔辛基:[60.1638,24.9325,'Europe/Helsinki'],奥斯陆:[59.9186,10.748,'Europe/Oslo'],
 斯德哥尔摩:[59.3241,18.0663,'Europe/Stockholm'],布鲁塞尔:[50.8353,4.3314,'Europe/Brussels'],
 哥本哈根:[55.6805,12.5615,'Europe/Copenhagen'],阿姆斯特丹:[52.3519,4.9147,'Europe/Amsterdam'],
 珀斯:[-31.9531,115.8381,'Australia/Perth'],莫斯科:[55.7541,37.6136,'Europe/Moscow'],
 开罗:[30.0519,31.248,'Africa/Cairo'],墨西哥城:[19.4444,-99.1329,'America/Mexico_City'],
 布宜诺斯艾利斯:[-34.6107,-58.4325,'America/Argentina/Buenos_Aires'],利马:[-12.0461,-77.052,'America/Lima'],
 英国伦敦:[51.5019,-0.1187,'Europe/London'],英国曼彻斯特:[53.4753,-2.2487,'Europe/London'],
 英国爱丁堡:[55.9483,-3.2191,'Europe/London'],加拿大温哥华:[49.2754,-123.1236,'America/Vancouver'],
 意大利罗马:[41.8979,12.4813,'Europe/Rome'],澳大利亚悉尼:[-33.8714,151.2125,'Australia/Sydney'],
 澳大利亚墨尔本:[-37.8181,144.9731,'Australia/Melbourne'],爱尔兰都柏林:[53.3467,-6.257,'Europe/Dublin'],
 西班牙巴塞罗那:[41.3852,2.1814,'Europe/Madrid'],巴西圣保罗:[-23.5567,-46.627,'America/Sao_Paulo']
}
export function cityClock(name,lat,lon){
 return cityPoint(name,lat,lon)?towns[name][2]:undefined
}
export function cityPoint(name,lat,lon){
 const point=towns[name]
 return !!point&&point[0]===lat&&point[1]===lon
}

// Preserve the physical forecast hours as the only sorting key. A wall
// clock can skip an hour or repeat one. Each displayed time carries its
// own offset, including half-hour offsets and either side of a DST fold.
export function localForecastTimes(zone,instants){
 const format=new Intl.DateTimeFormat('en-GB',{
  timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'
 })
 return instants.map(instant=>{
  const parts=Object.fromEntries(format.formatToParts(new Date(instant)).map(p=>[p.type,p.value]))
  return parts.year+'-'+parts.month+'-'+parts.day+' '+parts.hour+':'+parts.minute+' '+parts.timeZoneName.replace(/^GMT/u,'UTC')
 })
}

const urbanNames=Object.keys(towns)

// A name shared by several countries needs a second signal. Use only a
// same-turn MET result for a single point in the named urban centre.
// Nearby data identify the city, but never substitute for the exact
// Natural Earth point requested by the managed, refreshable panel.
function confirmedCentre(text,observed){
 if(observed?.length!==1||!observed[0]||!/(?:市中心|中心城区)/u.test(text))return
 const {tool,args,response}=observed[0]
 if(tool!=='public_data_query'||args?.operation!=='query'||args.source!=='met-weather'||
    response?.sourceId!==args.source||response.quality!=='source-response'||!Array.isArray(response.records)||!response.records.length)return
 let point
 try{point=JSON.parse(args.parameters_json)}catch{return}
 if(!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lon))return
 const near=[]
 for(const name of urbanNames){
  const short=name.replace(/^(?:英国|加拿大|意大利|澳大利亚|爱尔兰|西班牙|巴西)/u,'')
  if(name===short||!text.includes(short)||text.includes(name))continue
  const [y,x]=towns[name]
  const km=Math.hypot(point.lat-y,(point.lon-x)*Math.cos(y*Math.PI/180))*111.32
  if(km<=2)near.push({name,short})
 }
 if(near.length===1)return near[0]
}

// Keep the place mentioned by a clock request distinct from a second
// forecast location. The rest of the request must independently resolve
// to this exact city, with a known local time zone.
function pairedClocks(text){
 const pair=/(^|[,。;?!])\s*(?:请|再|也|要|并)?\s*(?:比较|对照|对比|并排显示|同时显示|显示)\s*([\p{Script=Han}]{2,9}?)\s*(?:和|与|及|、)\s*([\p{Script=Han}]{2,9}?)的?(?:钟点|时间|时刻)\s*(?=$|[,。;?!])/u.exec(text)
 if(!pair)return
 const [,sep,a,b]=pair
 const name=a==='北京'?b:b==='北京'?a:''
 if(towns[name]?.[2])return {name,text:text.replace(pair[0],sep+'双时区')}
}

// Resolve a pair only when the user actually named both city centres,
// one rolling clock and a shared set of hourly tests. No device location,
// geocoded address or silent substitution for a third location.
// Compare the same instant at two representative points. "Both below
// the upper limit and at least one above the lower" is a range for
// the warmer city. Reversing the quantifiers selects the cooler one.
// A request for exactly one city, a named site, a daily extreme or a
// duration cannot be answered from that statistic.
export function jointTemperature(input){
 if(typeof input!=='string'||input.length>2000)return
 const words=forecastRequestContent(input.normalize('NFKC')).replace(/[ \t]/gu,'').replace(/−/gu,'-')
 if(!/气温|温度/u.test(words)||!/(?:预报|天气|逐小时|逐时)/u.test(words)||
    !/(?:标出|标记|高亮|关注|满足|哪些|哪几|什么时候|符合|筛选|找出|挑出)/u.test(words)||
    /(?:只有|仅有|恰好|刚好|正好|只能|仅限|仅一|只要一|一个且仅|另一|二选一|要么|否则|或者|或|不同时|不满足|排除|除了|例如|比如|假如|换成|改为|不要用|别用|禁止|不用看|不需要看)/u.test(words)||
    /湿度|概率|风速|风力|体感|实测|温差|日[均最]|平均|峰值|极值|最大|最小|最高|最低|雷达|雪|降雨|雨量|降水|连续(?:至少)?[一二两三四五六七八九十几\d]|累计|推送|报警|预警|短信|通知|地铁|机场|车站|场馆|站点|气象站|公园|附近|街道|坐标|路线|精确|定位|郊区|路口|景区|园区|全市|我家/u.test(words))return
 const scope=words.replace(/(?:METNorway|挪威气象局)/iu,'').replace(/北京时间|东八区|中国标准时间/gu,'')
 if(/气象局|天气通|高德|和风|墨迹|中央气象|经纬度|[A-Za-z]{2,}|周[一二三四五六日天末]|工作日|星期|白天|夜间|夜里|晨间|早上|晚上|上午|下午|当地|本地|时区|今天|明天|后天|每天|每日|[零一二两三四五六七八九十\d]点|整座|其他|多地|加上|再加|三地|三座|第三/u.test(scope))return
 const names=urbanNames.filter(n=>scope.includes(n)).sort((a,b)=>scope.indexOf(a)-scope.indexOf(b))
 if(names.length!==2||names.some(n=>towns[n][2]))return
 const [a,b]=names
 const pair=new RegExp('(?:^|[,。;:?!]|在|想看|看看|关注|查|比较|对比|对照|小时|天|为|用|给|看|把|做个?|做一个)'+
   a+'(?:市中心|市区|城区|市)?(?:和|与|、|及)'+b+'(?:市中心|市区|城区|市)?'+
   '(?=$|[,。;:?!]|两|气温|天气|预报|未来|接下来|往后|的|哪|逐时|都|均|温度|同时|工作台|看板|每)')
 const text=scope.replace(pair,'！')
 if(text===scope||names.some(n=>text.includes(n)))return
 const parts=[]
 const ops={高于:'gt',大于:'gt','>':'gt',达到:'gte',不低于:'gte',至少:'gte','>=':'gte','≥':'gte',
  低于:'lt',小于:'lt',不到:'lt','<':'lt',不超过:'lte',不高于:'lte','<=':'lte','≤':'lte'}
 const rest=text.replace(/(?:两个地方|两个城市|两座城市|两地|两处|两市|两城|两边)?(?:的?气温|的?温度)?(都|均|全|(?:至少有?|有)(?:一|1)(?:个地方|个城市|座城市|处|地|市|城))(?:的?气温|的?温度)?(?:要|需)?(高于|大于|达到|不低于|至少|低于|小于|不到|不超过|不高于|[<>]=?|≥|≤)([+-]?\d{1,2}(?:\.\d+)?)(?:°C|摄氏度|度)/gu,
  (_,q,op,v)=>{parts.push({each:/^[都均全]$/u.test(q),op:ops[op],b:Number(v)});return '※'})
 if(parts.length!==2||!/(?:^|[！,;:。]|当|在|需要|如果)※(?:[,、;]?(?:同时|并且|而且|但|并|且|还|并要求|同时要求)?[,、]?)※/u.test(rest)||
    /[<>≥≤=]|°C|摄氏度|负|零下|至少|低于|高于|达到|小于|大于|不超过|只要|不足|[、与和及](?!※|两地|逐时|预报|温度|气温|最低|最高)|[东西南北]区/u.test(rest))return
 const low=parts.find(r=>r.op.startsWith('g')),high=parts.find(r=>r.op.startsWith('l'))
 if(!low||!high||low.each===high.each||low.b>=high.b)return
 const cities=names.map(name=>({name,lat:towns[name][0],lon:towns[name][1]}))
 return {cities,basis:low.each?'min':'max',low,high}
}

export function pairedForecast(input){
 if(typeof input!=='string'||input.length>2000)return
 const text=forecastRequestContent(input.normalize('NFKC')).replace(/[ \t]/gu,'')
 if(!sharedBand(text))return jointTemperature(text)?.cities??rainCities(forecastWords(text))
 if(!/(?:市中心|市区|城区|中心城区)/u.test(text)||!/(?:天气|预报|看板|工作台|下一小时降[水雨])/u.test(text)||
    !/北京时间|中国标准时间|东八区/u.test(text)||
    /小时平均|实况|采集站|精确|定位|整座|全市|站点|经度|纬度|附近|公园|街道|机场|车站|场馆|本地|当地|半径|概率|大风|风速|温差|湿度|空气|降雪|雷暴|预警|预报站|气象台|博物馆|路线|景区|片区|城区外|只看白天|夜里|白天|上午|下午|晨跑|夜跑|晚上|傍晚|每日|工作日|本周|这周|下周|今天|明天|后天|(?:周|星期)[一二三四五六日天]|[0-9一二三四五六七八九十]点|[()]/u.test(text))return
 const scope=text.replaceAll('北京时间','').replace(/(?:只用|仅用|使用|用|通过|来自|根据|从|接入?)?(?:METNorway|挪威气象局)/iu,'')
  .replace(/(?:不要|不用|禁止|无需)(?:自动|定期|定时)?(?:刷新|更新)/gu,'')
 if(/不要|不用|别用|不用看|换成|改成|气象局|来源|指定|只用|拒绝|排除|或|之外|以外|不在|附近|还有|以及|另外|同时看|分别|多地|各地|自定义|再(?:做|看|加|比)|也(?:加|看)|加上|额外|其[他它]城市|具体地址|地区|郊区|地铁|乡镇|气象站|中央气象|中国天气|墨迹|高德|天气通|和风天气|[A-Za-z]{2,}/iu.test(scope.replace(/mm/giu,'')))return
 const names=urbanNames.filter(n=>scope.includes(n)).sort((a,b)=>scope.indexOf(a)-scope.indexOf(b))
 if(names.length!==2||names.some(n=>towns[n][2]))return
 const [a,b]=names
 const pair=new RegExp('(?:^|[,。?!;]|在|想看|看看|关注|查|比较|对比|比较一下|对照|选|小时|天|为|用|给|看)'+
    a+'(?:市中心|市区|城区|市)?(?:和|与|、|及)'+b+'(?:市中心|市区|城区|市)?'+
    '(?=$|[,。?!;]|之间|两地|两座城市|两个城市|气温|天气|预报|未来|接下来|往后|的|哪|逐时)','gu')
 const rest=scope.replace(pair,'！')
 if(rest===scope||names.some(n=>rest.includes(n))||/[、]|(和|与|及)(?!气温|温度|降水|降雨|北京时)|第三|三地|[东西南北]区/u.test(rest))return
 return names.map(name=>({name,lat:towns[name][0],lon:towns[name][1]}))
}

// Resolve only an explicit pair with one shared, hourly precipitation
// ceiling. A district, an extra place or a different time window needs
// the planner. Never use a numeric rainfall rule for probabilities.
function rainCities(text){
 if(!/北京时间|东八区|中国标准时间/u.test(text)||
    !/最长的?连续|连续(?:时段)?最长/u.test(text)||
    !/两(?:地|市|城|座城市|个城市)(?:同时)?的?(?:每个?小时|逐小时|下一小时)(?:的)?(?:预报)?(?:降水量|降雨量|雨量)(?:都|均|全)(?:小于(?:等于)?|低于|不超过|不高于|<=?|≤)\d+(?:\.\d+)?(?:mm|毫米)/u.test(text))return
 const scope=text.replaceAll('北京时间','').replace(/(?:METNorway|挪威气象局)/iu,'')
  .replace(/(?:不需要|无需|不用|不要)(?:自动|定时|定期)?(?:刷新|更新)/gu,'')
 const names=urbanNames.filter(n=>scope.includes(n)).sort((a,b)=>scope.indexOf(a)-scope.indexOf(b))
 // The point supplies coordinates, not a clock. Compare the two
 // MET series by UTC instant on the one explicitly requested timeline.
 // Local-day windows and comparisons across clocks still need a plan.
 if(names.length!==2||/时差|时区|双时|各自时间|世界时|当地|本地|夏令|冬令|晨间|傍晚|夜里/u.test(scope))return
 const [a,b]=names
 const pair=new RegExp('(?:^|[,。;:?!]|在|想看|看看|关注|查|比较|对比|对照|小时|为|用|给|看|安排)'+
  a+'(?:市中心|市区|城区|市)?(?:和|与|、|及)'+b+'(?:市中心|市区|城区|市)?'+
  '(?=$|[,。;:?!]|两地|两座城市|两个城市|分别|各|天气|预报|未来|接下来|往后|的|哪|什么时候|何时|逐时)')
 const rest=scope.replace(pair,'！')
 if(rest===scope||names.some(n=>rest.includes(n))||
    /[()、]|和|或|及|与|还有|另外|以及|改为|改成|其他|三地|三城|加上|再加|多地|除外|排除|不要|不用|别用|之外|以外|禁止|不在|指定|只用|唯一|来源|天气通|气象/u.test(rest)||
    /全市|附近|地址|定位|区|机场|路线|场馆|街道|公园|站点|郊|纬度|经度|本地|当地|郡|车站|概率|几率|可能性|气温|温度|湿度|风速|降雪|雷暴|雨强|预警|最大|峰值|平均/u.test(rest.replace(/东八区/gu,''))||
    /工作日|周末|上午|下午|夜间|白天|今天|明天|后天|晚上|早上|上周|本周|下周|[零一二两三四五六七八九十0-9]点|[a-z]{2,}/iu.test(rest.replace(/mm|东八区/gu,'')))return
 return names.map(name=>({name,lat:towns[name][0],lon:towns[name][1]}))
}

// “周末跑步” restricts which forecast instants are recommended. It must
// never override a request to fetch at a particular time of the week.
export function sharedBand(raw){
 const words=raw.normalize('NFKC').replace(/[ \t]/gu,'').replace(/−/gu,'-')
 if(!/(?:两地|两边|两座城市|两市|两个城市|两处|两城)/u.test(words)||
    !/哪些|哪几|哪个|哪段|适合|筛选|找出|连续|同时满足/u.test(words)||
    /(?:例如|比如|假如|不要看|不看|排除|不满足|不包括|不含|只要一(?!个快照)|任一|任意|其中一|二选一|分别|至少一|或者|总量|平均|一共|累计|过去)/u.test(words))return
 const weekend=/周末/u.test(words)
 if(weekend&&(!/周末的?(?:跑步|出发|出行|运动|骑行|骑车|散步|出门|适合|可以|符合|同时|整点|时段|时间段)/u.test(words)||words.split('周末').length!==2))return
 const text=words.replace(/零(上|下)(?=\d)/gu,(_,sign)=>sign==='下'?'-':'')
 const dry=/下一小时的?降[水雨]量?(?:都|均|全)(?:是|为|等于|=)?(?:0|零)(?:毫米|mm)(?=$|[,。?!;、]|且|并|同时|的|才|时|都)/iu
 const band=/(?:气温|温度)(?:都|均|全)(?:需|要|保持)?在([+-]?\d{1,2}(?:\.\d+)?)(?:°C|摄氏度|度)?(?:至|到|~)([+-]?\d{1,2}(?:\.\d+)?)(?:°C|摄氏度|度)(?:之间)?(?=$|[,。?!;]|的|才|时|且|并)/u
 const match=band.exec(text)
 if(!match||!dry.test(text)||Number(match[1])>Number(match[2]))return
 const rest=text.replace(dry,'').replace(band,'')
 if(/降[水雨]|雨量|毫米|mm|摄氏度|°C|(?<=\d)度|[<>≤≥=]|(?:高于|低于|超过|至少|最多|不少)|风速|风力|气温差|体感|温差|(?:气温|温度)(?:范围)?(?:小于|大于|为|等于|是|都?在|均在|不到|不高|不低)|不一定|至少|必须连续|连续(?:[0-9一二两三四五六七八九十])|排除|例外|不是|而非|不考虑|别看|不需要(?:气温|温度)/iu.test(rest))return
 return {low:Number(match[1]),high:Number(match[2]),weekend}
}

export function urbanForecast(input,observed){
 // Exclude only an expressly supported provider and a pair of clocks.
 // Do not treat “北京时间” as a second location, or strip a source ban.
 const content=forecastRequestContent(input.replace(/(?:只用|仅用|用|通过|从|根据)?\s*(?:MET\s+Norway\b|挪威气象局)\s*/iu,'')
  .replace(/(?:当地|本地)时间\s*(?:和|与|及|、)\s*北京时间|北京时间\s*(?:和|与|及|、)\s*(?:当地|本地)时间/gu,'双时区'))
 const clocks=pairedClocks(content)
 const text=clocks?.text??content
 if(!/(?:工作台|看板|研究页|预报|天气|逐小时|小时预报|下一小时降[水雨])/u.test(text)||
    !/(?:未来|接下来|往后)\s*(?:[一两二12]\s*天|\d+\s*个?小时)/u.test(text)||
    !/(?:雨|气温|温度|风速|降水)/u.test(text)||
    /(?:过去|上周|今天|明天|后天|昨天|周[一二三四五六日末]|每天的|每天下午|每日的|之后|午夜|[0-9一二三四五六七八九十]点|季节|按日|逐天|全市|降雨时长|天气现象|概率|可能性|是不是会|空气|雪|温差)/u.test(text)||
    /附近|我这|本人|所在位置|定位|我家|精确|具体地址|本地站|机场|公园|街道|地铁|片区|郊区|乡镇|厂区|以下城市|风力|阵风|路线|站点|空气质量|日出|降雨概率|天气预警|能见度|日落|气象台|气象局|中央气象|中国天气|墨迹|高德|天气通|和风天气|雅虎|预报站|自行提供|只用|仅用|指定|来自|来源|经度|纬度|只从|用.+的预报|[A-Za-z]{2,}|[()]|、(?!风速|气温|降水量|降雨量|温度)/iu.test(text.replace(/(?:m\/s|mm|°C)/giu,'')))return
 let scope=text.replaceAll('北京时间','').replace(/(?:不用|不要)(?:自动)?(?:刷新|更新)/gu,'')
 const centre=confirmedCentre(scope,observed)
 if(centre)scope=scope.replaceAll(centre.short,centre.name)
 const names=urbanNames.filter(name=>scope.includes(name))
 if(names.length!==1||clocks&&clocks.name!==names[0])return
 const name=names[0]
 // A trip preamble may repeat the same city before the actual request.
 if(scope.indexOf(name)!==scope.lastIndexOf(name))
  scope=scope.replace(new RegExp('^(?:我)?(?:去|到|在)?'+name+'(?=出差|旅行|旅游|开会|办事)','u'),'')
 const [before,after,...others]=scope.split(name)
 if(others.length||!/(?:^|[,。;?!]|(?:我|住|位于|现在|想看|在|去|查|看|给|关注|比较|了解|追踪|监控|盯|做个|一张|一个|为|的|帮我|小时|天))\s*$/u.test(before)||
    !/^(?:市中心|市区|城区|中心城区|市)?\s*(?:$|[,。;?!]|的|未来|接下来|往后|逐时|天气|预报|哪|有哪|风速|降雨|气温|有没有)/u.test(after)||
    /(?:地区|区域|地点|和|或|以及|还有|同时比较|分别|各地|[两二多]地|多个|其他|除外|排除|不在|不要看|别用|不要用|不用|不包括|改成|换成)/u.test(scope.replace(/(?:风速|气温|降水量|降雨量)和(?=风速|气温|降水量|降雨量)/gu,'')))return
 const [lat,lon,clock]=towns[name]
 if(!clock&&text.includes('双时区'))return
 return {name,lat,lon,clock}
}

// Convert spoken decimal units only next to the speed unit. A bare
// number, a scale of wind force and a clock time are separate inputs.
export function windUnits(text){
 const digit=ch=>ch==='两'?2:'零一二三四五六七八九'.indexOf(ch)
 return text.replace(/(?<![百千万十零一二三四五六七八九两点])([一二三四五六七八九两]?十[一二三四五六七八九]?|[零一二三四五六七八九两])(?:点([零一二三四五六七八九]{1,3}))?\s*(?=米每秒|m\/s)/gu,(_,n,f)=>{
  const [a,b]=n.split('十')
  const whole=b===undefined?digit(a):(a?digit(a):1)*10+(b?digit(b):0)
  return String(whole)+(f?'.'+[...f].map(digit).join(''):'')
 })
}

export function forecastWords(text){
 return windUnits(text)
  // A named hourly interval, quantitative bound and millimetres make
  // this an amount. Do not infer it for probabilities or rainfall rates.
  .replace(/((?:下一|每个?|逐)小时(?:的)?降[水雨])(?=\s*(?:都|均|全)?\s*(?:小于(?:等于)?|低于|不超过|不高于|<=?|≤)\s*\d+(?:\.\d+)?\s*(?:毫米|mm)(?!\s*(?:\/|每小时)))/giu,'$1量')
  .replace(/((?:下一|每个?)小时(?:的)?降[水雨])(?=\s*(?:都|均|全)(?:是|为|等于|=)?\s*(?:0|零)\s*(?:mm|毫米))/giu,'$1量')
  .replace(/((?:下一|每个?)小时(?:的)?降[水雨])量?\s*(?:0|零)\s*(?:毫米|mm)(?=\s*(?:$|[、,，。;；?!？！]|且|并且|同时|的))/gu,'$1量为0mm')
  .replace(/((?:下一|每个?)小时(?:的)?降[水雨])(?=\s*(?:是|为|=|等于)\s*(?:零|\d+(?:\.\d+)?)\s*(?:毫米|mm))/gu,'$1量')
  .replace(/(未来|接下来|往后)\s*([一两二12])\s*天/gu,(_,from,n)=>from+(/[一1]/u.test(n)?24:48)+'小时')
  .replace(/(?:不会下雨|不下雨|无雨|没(?:有)?雨|无降水|零降雨)(?!量|概率|的可能)/gu,'下一小时降水量为0mm')
  .replace(/(风速|气温|温度)(?:还要?|也要?|又|需|都要)(?=小于|不超过|不高于|高于|大于|低于|不到|不低于|[<>=≤≥])/gu,'$1')
  .replace(/(0mm|0毫米)\s*[,、，]\s*(?=风速|气温|温度)/gu,'$1且')
}
