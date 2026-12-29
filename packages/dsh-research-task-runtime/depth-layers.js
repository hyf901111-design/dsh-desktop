// Normalize only the provider name. Keep exclusions, time windows
// and all geographic qualifiers available to the scope checks.
export function eventSourceText(raw){
 return typeof raw==='string'?raw.replace(/(?:美国地质调查局|美国地震局)(?:\s*[（(]\s*USGS\s*[）)])?|USGS\s*[（(]\s*美国地质调查局\s*[）)]/giu,'USGS'):raw
}
// A rolling week is 168 hours. Calendar weeks, comparisons and
// unsupported horizons cannot be bound to a one-day feed.
export function eventWindow(text){
 const windows=[...text.matchAll(/(?:最近|过去|滚动|近|前)\s*(\d+|[一二两三四五六七八九十]+)\s*个?(小时|天|日|周|星期)/gu)]
 if(windows.length!==1||/(?:上周|本周|这周|自然周|上一周|上个星期|月初|年初)/u.test(text))return
 const [token,value,unit]=windows[0]
 const follows=text.slice(windows[0].index+token.length)
 if(/^\s*(?:[、,，和及与或]|以及|对比|相比|比较|到|至)\s*(?:前|再往前)?\s*(?:\d+|[一二两三四五六七八九十]+)\s*个?(?:小时|天|日|周|星期|月)/u.test(follows))return
 if(!/^(?:[1-9]\d{0,2}|[一二两三四五六七])$/u.test(value))return
 const count=/^\d+$/u.test(value)?Number(value):'一二三四五六七'.indexOf(value.replace('两','二'))+1
 const days=unit==='小时'?count/24:unit==='周'||unit==='星期'?count*7:count
 if(!Number.isInteger(days)||days<1||days>7)return
 return {days,token,label:days===1?'24 小时':days+' 天'}
}
const pickEpicentre=/(?:点(?:击|选|开)?|选中)(?:一下)?(?:地图上的?)?(?:某个|一个)?震中/u

const excludesEventMap=/(?:不要|无需|不想|不用|不必|不希望|不需要|(?<![分区辨])别|去掉|省略|禁止|取消).{0,8}(?:地图|地理|位置|震中)/u
export const requestsEventMap=(text,includeLocations=false)=>!excludesEventMap.test(text)&&(
 /地图|震中分布|地理分布/u.test(text)||pickEpicentre.test(text)||
 includeLocations&&/震中(?:位置|坐标)|空间分布|(?:第一眼|优先|先看).{0,15}发生在哪|发生地点|经纬度|哪里(?:发生|和深度)/u.test(text))

// A radius is geographic, a focal depth is an attribute of each
// event. Keep the matched words so only this exact numeric clause
// can be removed when checking for an unsupported geographic scope.
export function mapDepthCeiling(raw){
 if(typeof raw!=='string'||raw.length>2000)return
 const text=raw.normalize('NFKC')
 if(!requestsEventMap(text)||!/(?:筛|过滤|切换|挑出|单独(?:查?看|显示))/u.test(text)||
    /(?:不想|不必|不要|不需要|不用|无需|不按|取消|去掉|(?<![区分辨])别).{0,10}(?:深度|筛|过滤|地图)|(?:分成|分为|分层|分组|或是|或者|也要|自定义|阈值|半径)/u.test(text))return
 // "以内" includes the boundary. Keep a strict operator explicit
 // through save, reload and redraw, including a threshold at a real event.
 // A bare distance from the focus can be geographical. Only the
 // explicit “浅源” qualifier supplies the missing depth dimension.
 const depth=text.replace(/(?<!距|离|到|与|距该|离该|到该|与该)震源(?=\s*(?:小于|低于|<)\s*\d{1,3}(?:\.\d{1,4})?\s*(?:公里|千米|km)\s*的?浅源(?:事件|地震|震))/giu,'震源深度')
 const hits=[...depth.matchAll(/(?:震源)?深度\s*(?:(?:在|为)?\s*(\d{1,3}(?:\.\d{1,4})?)\s*(?:千米|公里|km)\s*(?:及?以内|之内)|(?:小于|低于|<)\s*(\d{1,3}(?:\.\d{1,4})?)\s*(?:千米|公里|km))/giu)]
 if(hits.length!==1)return
 const value=Number(hits[0][1]??hits[0][2])
 const rest=depth.replace(hits[0][0],'')
 if(!Number.isFinite(value)||value<=0||/(?:\d|[一二三四五六七八九十百])\s*(?:公里|千米|km)|以内|以外|之内|之外/iu.test(rest))return
 return {value,rest,...(hits[0][2]?{exclusive:true}:{})}
}

// Magnitude and depth are independent dimensions. A user-specified
// threshold or suppression must still go through the rule interpreter.
export function eventGridRequest(raw){
 if(typeof raw!=='string'||raw.length>2000||!requestsEventMap(raw,true))return false
 const text=raw.normalize('NFKC').replace(/\s+/gu,'')
 if(/(?:强震|浅源|深度|分界|分档|分级|震级分组).{0,12}(?:[<>=≥≤]|\d+(?:[.]\d+)?(?:级|公里|千米)|M\d)|(?:[>≥]=?|M)\d+(?:[.]\d+)?(?:级)?(?:的|算作|算|为|视为|定义为)?(?:浅源)?强震/iu.test(text))return false
 if(/(?:不要|不用|无需|不想|不按|不必|取消|去掉|(?<![区分辨])别).{0,12}(?:地图|强震|浅源|深度|震级|分类|分组|分层|划分|联动|筛选)|自定义|阈值|(?:深度|震源|强震).{0,8}\d+(?:[.]\d+)?(?:公里|千米|km|级)|\d+(?:公里|千米|km)|[一二三四五六七八九十百]+(?:公里|千米|级)/iu.test(text))return false
 return /(?:震级[、与和及×]?(?:震源)?深度|(?:震源)?深度[、与和及×]?震级)(?:交叉)?(?:分组|分档|分层|矩阵|交叉表|分类)|(?:标出|突出|重点看|标记|高亮|关注|标注)(?:出)?浅源强震/u.test(text)
}

// A cadence such as 每小时刷新 is not a request to group occurrences.
// Leave regional comparisons, predictions, rolling 60-minute windows
// and statistics other than returned event counts to the full planner.
export function wantsOccurrenceHours(raw){
 if(typeof raw!=='string'||raw.length>2000)return false
 const text=raw.replace(/\s+/gu,'')
 return /(?:按(?:每个?)?|逐)小时(?:来)?(?:查?看|划分|统计|分组|汇总|展示|计数|分布|分析|画|筛选?|哪些|哪个|对比)|每小时(?:的)?(?:地震|事件|发生|记录|数量|次数|频次|起数)|(?:小时|逐时)(?:分布|频次|直方图)/u.test(text)&&
  !/(?:不要|不必|不需要|不用|不想|无需|不看|不按|禁止|去掉|取消|(?<![分区辨])别).{0,9}(?:小时|频次|时段|直方图)|滚动(?:一|1|60)个?(?:小时|分钟)|平均|中位数|预测|趋势线|震级总和|按当地|按日期|各地时间|每小时(?:最[大小强]|更新|刷新).{0,2}震级/u.test(text)
}

export function depthReading(reading){
 if(reading?.depthFilter!==true)return {}
 const limit=reading.depthCeiling
 return {depthFilter:true,...(reading.eventGrid===true&&limit===undefined?{eventGrid:true}:{}),...(Number.isFinite(limit)&&limit>0&&limit<1000&&Number(limit.toFixed(4))===limit?{depthCeiling:limit,...(reading.depthExclusive===true?{depthExclusive:true}:{})}:{})}
}

// Parse only declared, contiguous depth intervals. Keep the numeric
// cut points, never an event count, as the user's viewing preference.
export function depthLayers(text){
 if(typeof text!=='string'||!/(?:地震|震级)/u.test(text)||!/(?:分[层组为成]|组内|[两二三四五六2-6][组档层]|分界|为界)/u.test(text)||
    /(?:不要|不用|取消|不必|无需|去掉|(?<!分)别).{0,12}(?:分[层组为成]|按深度|深度分布)/u.test(text))return
 const pattern=/(?:按|把|将|以)?(?:震源)?深度(?:来|划)?(?:分(?:成|为|层|组|档))?(?:为|成)?(?:[两二三四五六2-6][组层档])?[：:,，\s]*(?:用|以)?/gu
 for(const m of text.matchAll(pattern)){
  const part=text.slice(m.index+m[0].length).split(/[。；;\n！!?？]/u)[0].slice(0,160)
  const plain=part.replace(/\s+/gu,'').replace(/(?:公里|千米|km)/giu,'').replace(/(?:>=|≥|不低于|大于等于)/gu,'≥')
   .replace(/(?:小于|不足|不到|低于)/gu,'<').replace(/(?:到|至|[-~～—–])/gu,'–')
  const by=/^(\d+(?:\.\d+)?(?:[和及、与,，]\d+(?:\.\d+)?){0,3})(?:为|作(?:为)?)分?界/u.exec(plain)
  const cuts=by?by[1].split(/[和及、与,，]/u).map(Number):[]
  if(!by){
   const start=/^<(\d+(?:\.\d+)?)[，,、]/u.exec(plain)
   if(!start)continue
   cuts.push(Number(start[1]))
   let rest=plain.slice(start[0].length)
   for(let n=0;n<3;n++){
    const next=/^≥?(\d+(?:\.\d+)?)(?:–<?|且<)(\d+(?:\.\d+)?)[，,、]/u.exec(rest)
    if(!next||Number(next[1])!==cuts.at(-1))break
    cuts.push(Number(next[2]))
    rest=rest.slice(next[0].length)
   }
   const end=/^(?:≥(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)及以上)(?![\d.米–])/u.exec(rest)
   if(!end||Number(end[1]??end[2])!==cuts.at(-1))continue
  }
  if(!cuts.every((v,i)=>v>=0&&v<=1000&&(!i||v>cuts[i-1])&&/^\d{1,4}(?:\.\d{1,3})?$/u.test(String(v))))continue
  return cuts
 }
}
