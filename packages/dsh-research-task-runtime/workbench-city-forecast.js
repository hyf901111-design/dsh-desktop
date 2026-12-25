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
 淄博:[36.8214,117.9965]
}
export function cityPoint(name,lat,lon){
 const point=towns[name]
 return !!point&&point[0]===lat&&point[1]===lon
}

const urbanNames=Object.keys(towns)
export function urbanForecast(text){
 if(!/(?:工作台|看板|研究页|预报|天气|逐小时|小时预报)/u.test(text)||
    !/(?:未来|接下来|往后)\s*(?:[一两二12]\s*天|\d+\s*个?小时)/u.test(text)||
    !/(?:雨|气温|温度|风速|降水)/u.test(text)||
    /(?:过去|上周|今天|明天|后天|昨天|周[一二三四五六日末]|每天的|每天下午|每日的|之后|午夜|[0-9一二三四五六七八九十]点|季节|按日|逐天|全市|降雨时长|天气现象|概率|可能性|是不是会|空气|雪|温差)/u.test(text)||
    /附近|我这|本人|所在位置|定位|我家|精确|具体地址|本地站|机场|公园|街道|地铁|片区|郊区|乡镇|厂区|以下城市|风力|阵风|路线|站点|空气质量|日出|降雨概率|天气预警|能见度|日落|气象台|气象局|中央气象|中国天气|墨迹|高德|天气通|和风天气|雅虎|预报站|自行提供|只用|仅用|指定|来自|来源|经度|纬度|只从|用.+的预报|[A-Za-z]{2,}|[()]|、(?!风速|气温|降水量|降雨量|温度)/iu.test(text.replace(/(?:m\/s|mm|°C)/giu,'')))return
 const scope=text.replaceAll('北京时间','').replace(/(?:不用|不要)(?:自动)?(?:刷新|更新)/gu,'')
 const names=urbanNames.filter(name=>scope.includes(name))
 if(names.length!==1)return
 const name=names[0]
 const [before,after,...others]=scope.split(name)
 if(others.length||!/(?:^|[,。;?!]|(?:我|住|位于|现在|想看|在|去|查|看|给|关注|比较|了解|追踪|监控|盯|做个|一张|一个|为|的|帮我|小时|天))\s*$/u.test(before)||
    !/^(?:市中心|市区|城区|中心城区|市)?\s*(?:$|[,。;?!]|的|未来|接下来|往后|逐时|天气|预报|哪|有哪|风速|降雨|气温|有没有)/u.test(after)||
    /(?:地区|区域|地点|和|以及|还有|同时比较|分别|各地|[两二多]地|多个|其他|除外|排除|不在|不要看|别用|不要用|不用|不包括|改成|换成)/u.test(scope.replace(/(?:风速|气温|降水量|降雨量)和(?=风速|气温|降水量|降雨量)/gu,'')))return
 const [lat,lon]=towns[name]
 return {name,lat,lon}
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
 return windUnits(text).replace(/(未来|接下来|往后)\s*([一两二12])\s*天/gu,(_,from,n)=>from+(/[一1]/u.test(n)?24:48)+'小时')
  .replace(/(?:不会下雨|不下雨|无雨|没(?:有)?雨|无降水|零降雨)(?!量|概率|的可能)/gu,'下一小时降水量为0mm')
  .replace(/(风速|气温|温度)(?:还要?|也要?|又|需|都要)(?=小于|不超过|不高于|高于|大于|低于|不到|不低于|[<>=≤≥])/gu,'$1')
  .replace(/(0mm|0毫米)\s*[,、，]\s*(?=风速|气温|温度)/gu,'$1且')
}
