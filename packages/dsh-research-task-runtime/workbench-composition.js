import {worldBankIndicatorUnit} from './workbench-world-bank.js'
import {dailyReferenceRequest,referenceSpending,namedExpenses,expenseReading} from './workbench-ecb-currencies.js'
import {defaultNavRanking} from './template-data-contract.js'
import {revenueGrowthStudy} from './annual-growth-scope.js'
import {annualLevels,amountColumns,shareColumns} from './workbench-income-scope.js'
import {filingTrends} from './filing-trends.js'
import {annualGrowth} from './annual-growth-view.js'
import {annualMovement,requestedViewTabs,cleanViewTabs} from './workbench-tabs.js'
import {compositionData} from './composition-data.js'
import {countShareRequest} from './workbench-share-request.js'
import {depthLayers,depthReading,mapDepthCeiling,requestsEventMap,eventGridRequest,wantsOccurrenceHours} from './depth-layers.js'
import {repositoryRatio,repositoryWords} from './workbench-repository-metrics.js'
import {priceReference,pricePairReading,priceRankSetting} from './workbench-price-reference.js'
import {financialPageScope} from './workbench-financial-pages.js'
import {countCoverage} from './count-coverage.js'
import {forecastFields,hourlyFieldsOf} from './workbench-measurements.js'
import {cleanRules} from './condition-data.js'
import {conditionIntent} from './workbench-condition-intent.js'

// A scatter of observations *across dates* has a different grain from
// two metrics for the objects in a table. The renderer still checks for
// two compatible series and never pairs across axes or interpolates.
export function pairedPeriods(text){
 if(typeof text==='string')text=text.replace(/([xy])\s+轴/giu,'$1轴')
 if(typeof text!=='string'||/(?:无需|不必|不想|不要|不用|禁止|别|取消|去掉).{0,10}(?:散点|相关|对角线|等值线)|错位|滞后|领先\d|回归|拟合|预测|偏相关|秩相关|移动相关|滚动相关|相关矩阵|斯皮尔曼|Spearman|Kendall/iu.test(text))return false
 if(/(?:横轴|纵轴|[xy]轴)\s*(?:为|是|用|取|放|设为|[：:])?\s*(?:年[份度]?|日期|时[间刻]|季度|月[份度])|(?:年份|日期|时间|季度|月份)(?:放在|作为|为|是)(?:横轴|纵轴|[xy]轴)/iu.test(text))return false
 if(/散点|(?:距|偏离|离).{0,6}(?:对角线|等值线)|(?:同期|同年|同日|两[者项地国]|线性|皮尔逊).{0,6}相关(?:性|系数)|Pearson/iu.test(text))return true
 const axes=/(?:横轴|x轴).{0,22}(?:纵轴|y轴)|(?:纵轴|y轴).{0,22}(?:横轴|x轴)/iu.test(text)
 const points=/(?:一个点|每个点|一点)(?:对应|代表|是|为)?(?:一|1|同一|每)[年日月期]|(?:逐|每|一)[年日月期](?:画|标)?(?:一个|一|1个)点/u.test(text)
 return axes||points&&/同步|相关|关联|关系|离群|偏离|分布/u.test(text)
}

// A small, editable layout program. It carries no observations, prose,
// HTML, styles, selectors, URLs or code. Only the retained data supplies
// labels, values, ordering, precision, provenance and missing states.
export const compositionSchema = {
 // The host tool DSL does not expose maxItems or maxLength. Keep the
 // bounds in cleanComposition so one invalid layout cannot block a board.
 type:'array',items:{type:'string'},
 description:'可选构图。每行一个字符串，用 | 并排，按任务组合度量、图形和点选操作。只写视图词或列号，不填观测值。'
}

export const compositionGuidance =
 '源数据 chart 或数值明细表可用 compose 自由编排首屏，保留原图、明细与更新。每行一个字符串，| 并排两块，可组合 1–4 行。'+
 '按要做的判断选元素：lead 当期最高，low 最低，gap 高低差，shift 首末变化最大，slope 首末连线，heat 时间色阶，focus 选中曲线，turn 极值日期，pair 两对象交叉、差值与换位，按需选择。'+
 '也可逐对象自行设计字段，在一行用 series: 或 rank:（按值降序）后加空格分隔的 name value change bar span spark，分别是对象、选中值、较期初差、对比条、区间位置、小趋势。'+
 '如需看分化可写 ["gap | low","series: name spark value change"]，重在拐点可用 ["focus","turn"]。同一工作台根据每卡目的单独构图，避免复制示例。'+
 '多条同单位时间序列可用 trace 同轴跟读，非时间对象可用 offset 任选参照看差额，bins 看区间分布，两个数值属性可用 scatter 逐点查验。'+
 '有多个数值列的非时间表可用 matrix 逐列设计。首列对象编号 0，后续列按原表从 1 编号，用 matrix: 2=bar 1=value 3=dot 指定顺序与视觉，value 原数、bar 从零起、dot 区间点、tint 色深。各列可点击排序，2–5 列。'+
 '时间序列支持选日期，明细表支持切换数值列，普通类别数据只用当期元素。用户明确要看的图或表可让原图优先。'

// Infer the dimensions from verified bindings or the retained artifact.
// The currency order and country set are supplied by the source contract,
// never by an example in the prompt. A table included for auditing should
// not receive the vocabulary for longitudinal comparisons.
function guidanceForShape(views) {
 const profile=v=>v.publicData?.profile
 const params=v=>{
  try{return JSON.parse(v.publicData.requests[0].parameters_json)||{}}catch{return {}}
 }
 const tip='compose 选填，每行一个字符串，| 并排两个元素。按问题选择，省略时由数据和需求决定首屏。'
 const crypto=views.some(v=>profile(v)==='crypto-quotes')
 if(crypto&&views.every(v=>v.type!=='chart'||profile(v)==='crypto-activity')){
  const market=views.find(v=>profile(v)==='crypto-quotes')
  const count=params(market).pairs?.length
  if(count===1)return '报价和量额已有同排精确数值。单个标的无需另设排名。'
  return tip+'报价表可用 matrix 自定列序与标记，列号为美元价(1)、日内涨跌(2)、成交额估算(3)、笔数(4)，格式为列号=该列的 value 原数、bar 从零起的条、dot 区间点或 tint 色深，在 matrix: 后用空格分隔各列。需要看两列关系可换 scatter。活跃度图自带金额排行，避免重复排序卡。'
 }
 const charts=views.filter(v=>v.type==='chart')
 if(!charts.length)return
 const count=v=>{
  const p=profile(v)
  if(p==='world-bank-trend'||p==='world-bank-gap')return typeof params(v).country==='string'?params(v).country.split(';').length:undefined
  if(p==='ecb-cny-comparison')return v.publicData.amounts?.length??2
  if(p==='index-monthly-returns')return v.publicData.requests?.length
  if(['line','groupedBar','area'].includes(v.artifact?.variant))return v.artifact.series?.length
 }
 const sizes=charts.map(count)
 if(!sizes.every(n=>Number.isInteger(n)&&n>0))return
 const single=sizes.every(n=>n===1)
 const gap=charts.some(v=>profile(v)==='world-bank-gap')
 const relative=charts.some(v=>profile(v)==='ecb-cny-comparison')
 return tip+'仅用于走势图，可选日期、切回原图查原数。focus 点选轨迹，turn 定位高低点。'+
  (charts.some(v=>profile(v)==='world-bank-trend'&&count(v)>1)?'多对象各自的最高年份用 peaks，最低年份用 peaks: low。':'')+
  (single?'只有一条序列，可把空间留给拐点或原图，不做对象间比较。':
    '多条时 trace 同步读数，pair 更换两项看差距与换位，heat 按日期看分化，slope 比较首末，lead 当期最高、low 最低、gap 当期最大值与最小值之差。'+
    '要逐项排布用 series: 或 rank:（降序）后接空格分隔的 name value bar span spark'+(relative?'':' change')+'，自定名称、数值、条、区间位置、走势'+(relative?'':'、较期初差')+'的取舍与顺序。')+
  (gap?'逐年差值图已支持选对象、换参照与查原数，省略其 compose。':'')+
  (relative?'图中相对期初变化和原始汇率口径不同。':'')+
  (views.some(v=>['world-bank-table','index-monthly-table'].includes(profile(v)))?'图已带原数，仅当要独立核对表时再单列明细。':'')
}

// Keep the model's choice local to the actual columns and task. Offering
// an entire chart vocabulary for a single cross-section encourages duplicate
// cards and makes it too easy to suggest a time series that does not exist.
export function readingGuidance(views){
 const id=views.length===1?views[0].publicData?.profile:''
 const forecast=id==='met-hourly'?hourlyFieldsOf(views[0].publicData).map(k=>forecastFields[k].name).join('、'):''
 const help={
  'github-repositories':'按 Stars、Forks 或开放项切换。rank: name bar value context 按值排列并展示推送与许可，inspect 查看选中仓库、简介和原链接，并列指标可用 matrix 或 matrix: 1=bar 2=dot 6=value（Stars、Forks、开放项），各列可排序。age 按最后推送时间从早到晚排列，age: recent 最新在前，order 查看两项指标是否同序、定位反例，scatter 看数值关系，offset 比参照差额。',
  'usgs-earthquakes':'map 震中分布、时间轴与可点选的详情，inspect 选中事件查看位置、时刻与原始链接，bins 点区间查看其中的记录，scatter 关联震级与深度。震级和深度可切换。只有一次窗口，不编造走势。',
  'npm-daily':'官方逐日下载量、同区间合计及组内比例。用一个绑定面板，按日点查并查看原表。',
  'npm-downloads':'同一窗口的下载次数，offset 点选参照并看逐项精确差额，rank: name bar value 从高到低排列。单个包用 inspect。仅按要求选一种视角。',
  'repository-packages':'用 order 分列展示 Stars 和 npm 下载排名，点选连接两站的同一项、查看反序对和原数。',
  'equity-prices':'相对变化按（最新价÷基准价−1）×100% 排序，组件内可切换今开、昨收、最高和最低，共用零线，附逐项原价与报价时间。无需另做图表。',
  'met-hourly':'trace 以一个光标查看同一时刻所有地点的'+forecast+'，turn 定位极值，pair 比较两地差值，heat 时序色阶。有效时刻可选，时间与单位随数据更新。'
 }
 if(Object.hasOwn(help,id)){
  return '这是可编排的交互视图，已包含完整原表、来源和实际时点。按所需决策设计首屏，字段与链接无需另外做卡或预查。'+
   'compose 选填，每行一个字符串，可用 | 并排两块，省略时按本次需求适配。'+help[id]+
   (id==='github-repositories'?' 若算每个仓库两列的比值，用 ratio: 分子列号/分母列号 口径，口径为 1（倍）、% 或每 100、1000、10000，列号 Stars=1、Forks=2、开放项=6。':'')+
   (['npm-downloads','github-repositories'].includes(id)?' 若问这组选定项目计数的占比或集中度，用 share 可选前几项、定位累计占比目标、核对单项和合计。无需另加相同口径的排名或合计卡。':'')
 }
 const scoped=guidanceForShape(views)
 if(scoped)return scoped
 return views.some(v=>v.type==='chart'||v.type==='table'||v.type==='market')?
  compositionGuidance+(views.some(v=>v.publicData?.profile==='crypto-quotes')?
   '多币种报价按行用 matrix 同看美元价(1)、日内涨跌(2)、成交额估算(3)、笔数(4)。如另有活跃度图，两张卡不要重复做排名。':''):''
}

// An independent first observation per series is not a filter on years
// when every economy passed the same test. Compare in the displayed unit.
export function firstAnnualTarget(panel,raw){
 if(typeof raw!=='string'||panel.publicData?.profile!=='world-bank-trend')return
 const text=raw.normalize('NFKC').replace(/\s+/gu,'').replace(/−/gu,'-')
 if(!/(?:首次|第一次|头一回|最早哪一?年)/u.test(text)||
    /同时|连续|连续性|累计|之前|之后|再度|再次|仍然|至少.{0,6}年|平均|均值|中位数|(?:最早|首个)的?(?:国家|经济体)|仅[看要]原表|拒绝|排除|(?:不想|不要|不用|无需|不是|不看|不必|别再).{0,6}(?:首次|第一次|最早)/u.test(text))return
 let params
 try{params=JSON.parse(panel.publicData.requests[0].parameters_json)}catch{return}
 const unit=params.indicator==='SP.DYN.CBRT.IN'?'‰':
  ['NY.GDP.MKTP.KD.ZG','FP.CPI.TOTL.ZG','SL.UEM.TOTL.ZS','EG.ELC.RNEW.ZS','NE.CON.PRVT.ZS'].includes(params.indicator)?'%':''
 if(!unit||typeof params.country!=='string'||params.country.split(';').length>1&&!/(?:各国|每个国家|每国|分别|各自|各地区|各经济体|每个经济体|各在哪|逐国|每一国)/u.test(text))return
 const ops={'严格低于':'lt','低于':'lt','小于':'lt','不到':'lt','跌破':'lt','低过':'lt','<':'lt','不高于':'lte','不超过':'lte','<=':'lte','≤':'lte',
  '高于':'gt','大于':'gt','超过':'gt','突破':'gt','>':'gt','不低于':'gte','达到':'gte','>=':'gte','≥':'gte'}
 const conditions=[...text.matchAll(/(严格低于|不高于|不超过|不低于|低于|小于|不到|跌破|低过|超过|高于|大于|突破|达到|<=|>=|[<>≤≥])((?:千分|百分)之)?([-+]?(?:\d{1,8})(?:\.\d{1,6})?|十|一|二|三|四|五|六|七|八|九|零)([%‰]?)/gu)]
 if(conditions.length!==1)return
 const m=conditions[0],suffix=text.slice(m.index+m[0].length)
 if(!/(?:首次|第一次|头一回|最早哪一?年)[^,。;?!、]{0,12}$/u.test(text.slice(0,m.index))||
    /^(?:[.万亿\d年月日]|个?百?分点|个?千分点|左右|至|到|以上|以下|或|且|附近|个百分点|[~-]\d)/u.test(suffix)||
    m[2]&&m[4]||m[2]&&m[2]!==(unit==='‰'?'千分之':'百分之')||m[4]&&m[4]!==unit)return
 const number=Number.isFinite(Number(m[3]))?Number(m[3]):'零一二三四五六七八九十'.indexOf(m[3])
 return 'threshold: '+ops[m[1]]+' '+number
}

// Use the same question to plan the annual views and to choose the
// initial chart. A pairwise difference is not the full annual spread.
export const widestAnnualSpread=text=>/差(?:异|距|值).{0,4}最(?:大|宽|悬殊)|最(?:大|宽|悬殊).{0,3}差(?:异|距|值)/u.test(text)

// A cross-sectional ranking is about different subjects in the same
// year, not the peak years of one series. Keep one common time cursor.
export function annualRangeRanking(panel,text){
 if(panel?.publicData?.profile!=='world-bank-trend'||typeof text!=='string'||panel.compose?.length)return false
 let params
 try{params=JSON.parse(panel.publicData.requests[0].parameters_json)}catch{return false}
 if(typeof params?.country!=='string'||params.country.split(';').length<3||!(params.start<params.end))return false
 const q=text.normalize('NFKC').replace(/\s+/gu,'')
 return /每一?年|逐年|各年|按年|切换年份/u.test(q)&&/最高|最大值/u.test(q)&&/最低|最小值/u.test(q)&&
   /差距|相差|差额|高低差|差多少|差几/u.test(q)&&
   !/同比|增幅|相对差|增长率最高|最高年份|最低年份|两两|倍数|最大差距|差距最大|差距变化|历年最高|历年最低|各自|各国的?最[高低]|峰值|谷值|哪一年|哪年|百分之|平均|超过|换位|首先|只看|别列|不用比|不要|不看|分开|散点|折线|热力|色阶|曲线/u.test(q)
}

export const endLevelOrder=/(?:按|依|根据)(?:期末|末年|最后一年|结束年)的?(?:值|总人口|人口总数|人数|水平)?(?:降序|从高到低|由高到低)?(?:排名|排序|排行)/u

// Match a ratio to the SAME series at an explicit year. A change,
// a share of another total and the level of a rate have different units.
// Keep unmatched text for each provider's existing exclusions.
export function annualBasis(text,{indicator,start,end}){
 const unit=worldBankIndicatorUnit(indicator)
 if(!unit||unit==='%'||unit==='‰'||typeof text!=='string'||!(end>start))return
 const compact=text.normalize('NFKC').replace(/\s+/gu,'')
 if(/增长|涨跌|跌幅|增减|上升|下降|降幅|变化率|变动率|增幅|百分点|增速|同比|环比|累计|净增|翻倍|倍数|份额|合计|总和|平均|中位|两两|相差|差额|差值|差距|加权|跨国|统一以|共同以|仅以|只以|改用|不要|不以|不能|插值|补零|填充|排名|排序|复合|门槛|阈值|超过|达到|首次/u.test(compact))return
 const references=new Set()
 let ratio=false
 const rest=compact.replace(/(?:以|用|把|按|将)(?:各自的?)?((?:19|20)\d\d)年?(?:的?(?:数值|值|水平))?(?:设为|定为|算作|为|作(?:为)?|当作)(基(?:年|准|期|数)(?:年)?(?:[(:=]100%?\)?)?|100%?(?![\d.]))|占(?:各自的?)?((?:19|20)\d\d)年(?:的?(?:数值|值|水平))?的?(百分比|百分之几|比例|比重|几成)|(?<![\d\p{Letter}])((?:19|20)\d\d)年?=100%?(?![\d.])/gu,
  (_,base,label,share,word,index)=>{
   references.add(Number(base||share||index))
   if(share||index||label.includes('100'))ratio=true
   return ''
  }).replace(/(?:恢复|还原)(?:到的?)?(?:比例|比重|百分比|率)/gu,()=>{ratio=true;return ''})
 const [year]=references
 if(!ratio||references.size!==1||year<start||year>end||
    [...rest.matchAll(/(?:19|20)\d\d/gu)].some(m=>![start,end].includes(Number(m[0])))||
    /(?:占|分母|百分|%|几成|比重|比例|基年|基期|基准|参照|对照国|参考国|之比|比值|归一|指数|折算|人均化)/u.test(rest))return
 return {year,rest}
}

export function annualBasisYear(panel,text){
 if(panel?.publicData?.profile!=='world-bank-trend'||panel.compose?.length)return
 try{return annualBasis(text,JSON.parse(panel.publicData.requests[0].parameters_json))?.year}catch{return}
}

// A signed difference between dates within each series, not the gap
// between two countries on one date or the largest absolute movement.
// A repeated end-minus-start question may reference the same two
// years already used to define the series. Do not infer a direction for
// a reversed interval or collapse a request for an interior year.
export function repeatedAnnualComparison(text){
 if(typeof text!=='string'||text.length>2000)return text
 const years=text.match(/(?:19|20)\d{2}/gu)
 if(years?.length!==4||years[0]>=years[1]||years[0]!==years[3]||years[1]!==years[2])return text
 return text.replace(/((?:19|20)\d{2})\s*年?\s*(?:比|较|相比于?|相较于?)\s*((?:19|20)\d{2})\s*年?\s*(分别|各自|各)?(?:变(?:化)?了?|变动了?)(?=多少个?(?:百分|千分)点)/u,
  (all,to,from,each)=>to===years[1]&&from===years[0]?'期末比期初'+(each||'')+'变化了':all)
}

// Only a request for an unsigned distance in the original units
// switches the ordering. Retain signed changes for the table and bars.
export const endpointMagnitude=/(?:绝对(?:变化|变动|增减)(?:量|值)?|(?:净?(?:变化|变动|增减)量?)的?绝对值)/u
export function annualEndpoints(panel,text){
 if(panel?.publicData?.profile!=='world-bank-trend'||typeof text!=='string')return
 let params
 try{params=JSON.parse(panel.publicData.requests[0].parameters_json)}catch{return}
 if(!params||typeof params.country!=='string'||params.country.split(';').length<2||
    !Number.isInteger(params.start)||!Number.isInteger(params.end)||params.end<=params.start)return
 const raw=repeatedAnnualComparison(text).normalize('NFKC').replace(/\s+/gu,'')
 // Ranking a population level and reading a change is different
 // from ranking changes. Do not convert a growth rate, a different
 // reference year, or a second ranking into this two-date view.
 if(params.indicator==='SP.POP.TOTL'&&/(?:按|依|根据)(?:期末|末年|最后一年|结束年)/u.test(raw)){
  const match=endLevelOrder.exec(raw)
  const request=raw.replace(/(?:不用|不要)自动(?:更新|刷新)/gu,'')
  if(!match||/不要|不按|不需要排|不看|别按|无需排|增长率|变化率|增减率|百分|%|年均|复合|平均|每一?年|逐年(?:增长|排名|排序)|同比|环比|增幅|速度|增速|相对|对数|预测|插值|倍数|翻倍|两两|差距|名次|最高|最低|波动|第[一二三四五六七八九十\d]|升序|从低到高|由低到高|倒数/u.test(request))return
  const rest=raw.replace(match[0],'')
  if(/排序|排名|排行|降序|增量最多|第几|谁最多|谁最少|前[一二三四五六七八九十\d]/u.test(rest))return
  const years=raw.match(/(?:19|20)\d{2}/gu)??[]
  if(years.some(y=>Number(y)!==params.start&&Number(y)!==params.end))return
  const base=/(?:相比于?|比|相较于?|对比)(期初|首年|起始年|(?:19|20)\d{2}年?)(?:的?总人口)?(?:增长|增加|减少|净增|净减|变动|多|少)(?:了)?(?:多少人|人数|几人)/u.exec(rest)
  if(base&&(!/^\d/u.test(base[1])||parseInt(base[1],10)===params.start))return 'endpoints: last'
  if(/(?:首末|首尾|起止|两端|期末(?:减去?|比)期初)(?:的)?(?:净增减|增减|变化|净增)(?:了)?(?:人数|量|多少人)/u.test(rest))return 'endpoints: last'
  return
 }
 // For rates, an explicit signed difference in points belongs to
 // the selected dates. A cumulative return or growth rate does not.
 const pointsChange=/(?:变化|变动|增加|减少|上升|下降|提高|降低)(?:的|了)?(?:多少个?|几个)?(?:百分|千分)点/u.test(raw)
 const changeText=pointsChange?raw.replace(/累计(?=变化|变动|增加|减少|上升|下降|提高|降低)/u,''):raw
 if(/同比|年均|复合|累计|增长率|回撤|转折|幅度|相关|离散|最大.*(?:年差|年度变化)|每年谁|每一?年(?:中|内)|按年度看谁|逐年(?:排|比较|对比|看)|年际|两两|净增加率|翻倍|倍数|比上年|峰值|谷值|最高年|最低年/u.test(changeText))return
 if(/(?:不看|不要|(?<!分)别|不必|不用|无需|不需要|排除|不比较).{0,8}(?:首尾|首末|两端|[涨跌降升增减]幅|上升|下降|增减|变化|变动|排名|排行)|(?:只要|只看|优先|先看|默认).{0,4}(?:曲线|折线|走势|原表|明细|散点|差距|极值)/u.test(raw))return
 // A fall in a rate can mean a relative percentage or a difference
 // in points. Only the latter has the same scale as the observations.
 if(/相对(?:增|降|升|变|跌|减)|百分之|百分比(?:变化|变动|计算)|按(?:百分比|%)/u.test(raw))return
 if(/百分点/u.test(raw)&&/千分点/u.test(raw))return
 const pointUnit=/百分点/u.test(raw)?'%':/千分点/u.test(raw)?'‰':null
 if(pointUnit&&pointUnit!==worldBankIndicatorUnit(params.indicator))return
 if(!pointUnit&&/[涨跌降升增减]幅/u.test(raw))return
 const up=/(?:上升|升高|提高|增加|增长|提升|上涨|多了|升幅|涨幅|增幅)(?:了|的|得)?(?:最多|最大|最高)|(?:上升|提高|增加|增长|提升)(?:了|的)?(?:百分|千分)点最多/u.test(raw)
 const down=/(?:下降|减少|降低|下滑|下跌|回落|降幅|跌幅|减幅|降得|少了)(?:了|的|得)?(?:最多|最大|最明显)|(?:下降|减少|降低|下滑|下跌|回落)(?:了|的)?(?:百分|千分)点最多/u.test(raw)
 const ends=/(?:首末|首尾|两端|起止|第一年(?:和|与|至|到|比)最后一年|期初[与到和至跟比]期末|期末(?:减去?|[与和比])期初)/u.exec(raw)
 if(up&&down)return
 if(endpointMagnitude.test(raw)){
  if(!ends||up||down||!['TEU','人次','公里','百万吨公里'].includes(worldBankIndicatorUnit(params.indicator)))return
  const after=raw.slice(ends.index+ends[0].length)
  const intent=raw.replace(/(?:不用|不要|无需|不必|不需要|不)自动(?:更新|刷新)/gu,'')
  const match=endpointMagnitude.exec(after)
  if(!match||!/^(?:两年|年份)?(?:的|之间的?)?$/u.test(after.slice(0,match.index)))return
  if(/不想|不对比|不比较|不计算|不要|别比|不按|不需要|相对|差距|离差|增长|占比|(?:变动|变化|增减|比)率|百分|千分|[%‰]|绝对值之差|年度变|年度增减|(?:每年|逐年)(?:的)?(?:变化|变动|绝对|增减)|从小到大|升序|由低到高/u.test(intent))return
  return 'endpoints: magnitude'
 }
 if(pointUnit&&pointsChange){
  const span=raw.replace(/(?:逐年|每年)(?:的)?(?:原始数据|原始?表格?|数据|原值|原数|明细|读数)/gu,'')
  if(/(?:逐|每|各|当|去)年|每隔?[两一二三四五六七八九十\d]+年|近年|环比/u.test(span))return
  const period=/(?:^|[^\d一二三四五六七八九十])(\d{1,2}|[一二三四五六七八九]?十[一二三四五六七八九]?|[两一二三四五六七八九])年(?:内|间|来)?的?(?:累计)?(?:变化|变动|增加|减少|上升|下降|提高|降低)/u.exec(span)
  if(period){
   const n=period[1].replace('两','二'),at=n.indexOf('十'),digit=c=>'零一二三四五六七八九'.indexOf(c??'零')
   const years=/^\d+$/u.test(n)?Number(n):at<0?digit(n):(at?digit(n[0]):1)*10+digit(n[at+1])
   if(years!==params.end-params.start)return
  }
  // Choosing two dates and reading each economy's change is the
  // same signed subtraction as the endpoints of a fixed range.
  const dates=/(?:选(?:择|取)?|切换|指定|挑(?:选)?)(?:任意)?[两二2]个?年份|(?:选(?:择)?|调整|指定|切换)起止年(?:份)?/u
  if(dates.test(span)){
   const intent=span.replace(/(?:不用|不要|无需|不必|不需要)自动(?:更新|刷新)/gu,'')
   if(/(?:不要|不必|不用|无需|(?<!分)别|禁止|不想|不能|不允许|不需要|不比较|不)[^,。;]{0,10}(?:选|指定|切换|调整|挑|变动|增加|减少|提高|降低|上升|下降)/u.test(intent))return
   if(/跨国差|差距|相差|之间|以.+为基准|差额|基年|逐期|涨幅|增幅|降幅|增速|平均|每隔/u.test(span))return
   if(!/(?:各(?:个)?(?:国|经济体|地区)|每一?个(?:国家|经济体|地区)|分别|各自)/u.test(span))return
   const years=span.match(/(?:19|20)\d{2}/gu)??[]
   if(years.some(y=>Number(y)!==params.start&&Number(y)!==params.end))return
   return down?'endpoints: down':'endpoints'
  }
  if(period||/期末|期初|首末|首尾|累计|整个区间/u.test(raw))return down?'endpoints: down':'endpoints'
 }
 if(!up&&!down){
  if(!ends)return
  const after=raw.slice(ends.index+ends[0].length)
  if(!/^.{0,8}(?:差|增减|变化|变动)/u.test(after))return
 }
 if(!ends&&!pointUnit&&!/期末|整个区间|这段时间|期间|相比|相较|净增|净减/u.test(raw))return
 return down?'endpoints: down':'endpoints'
}

// A series maximum is a different question from the largest
// cross-sectional gap. Keep all years and only collapse one question.
export function annualExtremes(panel,text){
 if(panel.publicData?.profile!=='world-bank-trend'||typeof text!=='string')return
 let ids
 try{ids=JSON.parse(panel.publicData.requests[0].parameters_json).country.split(';')}catch{return}
 if(ids.length<2||ids.length>16||!/(?:各国|每个国家|每国|分别|各自|各地区|同[一]?年|集中|放[在到]?一起|何时[回反]|开始回落|都在|最早|最晚)/u.test(text)||
   !/(?:哪.{0,4}年|年份|何时|什么时候|同一?年|集中|回落|反弹|见顶|见底|峰值|谷底)/u.test(text))return
 if(/(?:不[要想必用]|禁止|无需|去掉|(?<!分)别).{0,12}(?:高[峰点]|低[谷点]|最[高低]|见[顶底]|峰值|谷底)|(?:[两二三四五六七八九2-9]\s*张|另[画放做列给加]|分开|单独|独立|差[额值距]|相差|均值|平均|中位|排名|反超|交叉|热[力度]图|结论|原因|报告|导出|相关|散点|逐年表|明细表|按年(?:看|找)谁)/u.test(text))return
 const first=text.match(/最高|高[点峰]|峰值|见顶|最低|低[点谷]|谷底|见底/u)?.[0]
 if(first)return /低|谷|底/u.test(first)?'peaks: low':'peaks'
}

// The position of the current observation between two observed extrema is
// different from a return, a percentile or a comparison with a forecast.
export function quotePosition(text){
 if(typeof text!=='string'||/分位|百分位|分布|波动率|标准差|振幅|风险|概率|预测|建议|买入|卖出|高低点策略|涨跌幅排名|对比收益|止损|percentile/iu.test(text))return false
 if(/(?:无需|不用|不(?:想|要|看|用|必)|别|排除).{0,12}(?:区间|位置|高低|高点|低点)/u.test(text))return false
 return /(?:区间|高低[点位]?|最高.{0,6}最低|最低.{0,6}最高|[年月周日天]).{0,16}(?:位置|哪(?:一)?端|哪里|处于(?:什么|哪)|偏高|偏低|高位|低位|靠近哪)|(?:位置|高位|低位|距离|更靠近|偏高|偏低).{0,15}(?:区间|高低[点位]|最高|最低)|(?:低点|高点).{0,12}(?:更近|较近|有多远|有多近|哪个近|之间)|position (?:in|within) (?:the )?.{0,22}range/iu.test(text)
}

export function cleanComposition(value) {
 if(!Array.isArray(value)||!value.length||value.length>4)return
 const rows=[],used=new Set()
 for(const line of value) {
  if(typeof line!=='string'||line.length>96)return
  const cols=line.toLowerCase().trim().split(/\s*\|\s*/u)
  if(cols.length>2)return
  const row=[]
  for(const col of cols) {
   const [kind,...fields]=col.split(/[:：,\s]+/u)
   if(!kind||used.has(kind))return
   if(kind==='baseline'&&value.length===1&&cols.length===1&&fields.length===1&&/^(?:19|20)\d{2}$/u.test(fields[0]))row.push('baseline: '+fields[0])
   else if(kind==='endpoints'&&value.length===1&&cols.length===1&&(!fields.length||fields.length===1&&['down','last','magnitude'].includes(fields[0])))row.push(fields.length?'endpoints: '+fields[0]:'endpoints')
   else if(kind==='outlay'&&value.length===1&&cols.length===1&&(!fields.length||fields.length===1&&fields[0]==='total'))
    row.push(fields.length?'outlay: total':'outlay')
   else if(kind==='age'&&fields.length===1&&fields[0]==='recent')row.push('age: recent')
   else if(kind==='threshold'){
    if(fields.length!==2||!['lt','lte','gt','gte'].includes(fields[0])||
       !/^-?(?:0|[1-9]\d{0,7})(?:\.\d{1,6})?$/u.test(fields[1]))return
    row.push('threshold: '+fields[0]+' '+Number(fields[1]))
   }
   else if(kind==='depth'){
    if(!fields.length||fields.length>4||!fields.every((s,i)=>/^(?:0|[1-9]\d{0,3})(?:\.\d{1,3})?$/u.test(s)&&
     Number(s)<=1000&&(!i||Number(s)>Number(fields[i-1]))))return
    row.push('depth: '+fields.map(Number).join(' '))
   }
   else if(kind==='peaks'&&fields.length===1&&fields[0]==='low')row.push('peaks: low')
   else if(kind==='ratio'){
    if(!fields.length){row.push('ratio')}
    else{
     const pair=/^([1-9]|[12]\d|3[01])\/([1-9]|[12]\d|3[01])$/u.exec(fields[0])
     const scale=fields.slice(1).join(' ')||'1'
     if(!pair||pair[1]===pair[2]||!/^(?:1|100|1000|10000|%|change(?: abs)?(?: asc)?)$/u.test(scale))return
     row.push('ratio: '+pair[0]+' '+scale)
    }
   }
   else if(kind==='share'){
    if(fields.length>1||fields.length&& !/^(?:[1-9]|[12]\d|3[0-2]|>?(?:[1-9]\d?)%|100%)$/u.test(fields[0]))return
    row.push(fields.length?'share: '+fields[0]:'share')
   }
   else if(kind==='matrix'){
    // Column 0 is always the row label. Reference the actual table
    // columns, never their position in a sorted or filtered metric list.
    if(fields.length===1||fields.length>5||fields.some(f=>!/^(?:[1-9]|[12]\d|3[01])=(?:value|bar|dot|tint)$/u.test(f))||
       new Set(fields.map(f=>f.split('=')[0])).size!==fields.length)return
    row.push(fields.length?'matrix: '+fields.join(' '):'matrix')
   }else if(['series','rank'].includes(kind)){
    if(fields.some(f=>!['name','value','change','bar','span','spark','context'].includes(f))||
       new Set(fields).size!==fields.length)return
    if(!fields.includes('name'))fields.unshift('name')
    if(!fields.includes('value'))fields.push('value')
    row.push(kind+': '+fields.join(' '))
   }else if(['lead','low','gap','shift','slope','heat','focus','turn','peaks','position','fixings','pair','trace','bins','map','scatter','inspect','offset','where','ledger','growth','trends','age','order'].includes(kind)&&!fields.length)row.push(kind)
   else return
   used.add(kind)
  }
  rows.push(row.join(' | '))
 }
 return rows
}

const sideBySide=/(?:一行|同[一个]?行|同[一张个]?表|并排|横向|排在一起|逐列|各列|分列|多指标|多列|点列[名头]|按列|同时看|放[到在]一[行排]|column[ -]wise|same row)/iu
const encodedColumns=/(?:各|这几|第.{1,2}|数据|指标|数值)列.{0,24}(?:数据条|条[形带]|点位|位置点|色阶|深浅|色深)|(?:表格|表里|行内).{0,18}(?:数据条|条[形带]|色阶|位置点|色深)/u

// An elapsed duration can be less than 24 hours even when a push is
// dated yesterday. Persist the clock as part of the reading, never the
// computed number of days. Each refresh uses its own observation time.
export function pushDateReading(clock){
 return clock==='utc'||clock==='beijing'?{pushClock:clock}:{}
}

function requestedPushClock(text){
 if(/(?:不用|不按|不要|别按|不看|不是).{0,6}(?:几天|天数|日期|自然日)|按小时|实际(?:时长|间隔)|满(?:了)?几天|每\s*24\s*(?:h|小时)/iu.test(text))return
 if(!/(?:[距离差隔]|经过|过去|过了|已有|已经|推送后).{0,9}(?:几天|多少天|几日|几个?自然日)|(?:几天前|天数|按日期|日历日|自然日差)|(?:推送|push(?:ed)?)[为有]?\s*(?:多少天|几天)/u.test(text))return
 return /北京时间|北京日期|中国标准时间|UTC\s*\+\s*0?8\b/iu.test(text)?'beijing':'utc'
}

// A last-push question compares timestamps. A ranking question uses
// paired counts for each repository. Neither can be answered by ordering
// on stars alone, and the two can share the same source table.
function projectReadings(text,authored){
 const push=/(?:推送|push(?:ed)?)/iu
 const refused=/(?:不要|不是|别|不必|无须|无需|不关心|不用|不看|不需要).{0,10}(?:推送|push)/iu.test(text)
 const when=/(?:上(?:一)?次|最后(?:一)?次|最近(?:的一|一)?次|最近|最新).{0,5}(?:推送|push(?:ed)?).{0,8}(?:什么时候|几点|几[点号]|哪天|何时|哪一?日|多少时间)|(?:上次|最后|最近).{0,5}(?:什么时候|何时|哪天).{0,6}(?:推送|push(?:ed)?)/iu.test(text)
 // A more recent timestamp is a shorter elapsed duration. Keep explicit
 // oldest-first wording ahead of the noun phrase “最近一次推送”.
 const oldest=/(?:最久|最早|从旧到新|从早到晚|由远到近|最远|最先).{0,9}(?:推送|push)|(?:推送|push(?:ed)?).{0,10}(?:最早|最久|从旧到新|从早到晚|由远到近|升序|旧的?在前)/iu.test(text)
 const newest=/(?:按|以).{0,4}(?:最近|最新)(?:的一次|一次|的)?(?:推送|push(?:ed)?).{0,6}(?:为序|先后|顺序|排|看)|(?:最新|最晚|最近).{0,3}(?:推送|push(?:ed)?).{0,5}(?:在前|第一|放前|优先|排前)|(?:哪[家个项]|谁).{0,5}(?:最近|最新).{0,4}(?:推送|push)/iu.test(text)
 const reverse=/(?:推送|push(?:ed)?).{0,8}(?:降序|倒序|从新到旧|从晚到早|由近到远|最新的?在前)|(?:从新到旧|从晚到早|由近到远|最晚).{0,8}(?:推送|push)/iu.test(text)
 const age=!refused&&push.test(text)&&(when||newest||oldest||reverse||
  /(?:推送|push(?:ed)?).{0,11}(?:多久|距(?:离)?(?:现在|今天|今)|几天|多少天|过去了|先后|排序|远近)/iu.test(text)||
  /(?:多久|最迟|按.{0,6}(?:距今|最近一次)).{0,9}(?:推送|push)/iu.test(text))
 const descending=!oldest&&(newest||reverse||when||/(?:最近的排前|最近优先|最新的?推送)/iu.test(text))
 const order=/(?:stars?|星标)/iu.test(text)&&/forks?/iu.test(text)&&
  /(?:顺序|次序|排序|排名|名次).{0,8}(?:反|一致|一样|相同|相近|对得上|差|互换)|(?:反序|倒挂|逆序|排名变化|例外|反例)|[多少高低].{0,9}(?:也|越|一定|是不是|是否).{0,9}[多少高低]/u.test(text)&&
  !/(?:别|不要|无需|不必|不想|不用).{0,8}(?:排名|排序|名次|对比|比较|次序|顺序)/u.test(text)
 if(!age&&!order)return
 const asks=age?[descending?'age: recent':'age']:[]
 if(order)asks.push('order')
 const same=authored?.flatMap(line=>line.split(' | '))??[]
 const together=/(?:同时|一并|一起)(?:展示|列出|显示|对照|对比|比较|看到)/u
 const compare=age&&(sideBySide.test(text)||encodedColumns.test(text)||together.test(text))&&
  !/(?:无需|不要|不必|不需要|不用|别|不想).{0,6}(?:并排|比较|对比|横向|多列|同时|一并|一起)/u.test(text)
 const columns=[[/stars?|星标/iu,'1=bar'],[/forks?/iu,'2=dot'],[/开放(?:事)?项|未关闭/iu,'6=value']]
  .filter(([match])=>match.test(text)).map(([,col])=>col)
 const matrix=compare&&columns.length>1
 if(matrix){
  const recipe=same.find(col=>col.startsWith('matrix'))??'matrix: '+columns.join(' ')
  asks.push(recipe+' | inspect')
 }
 if(age&&!order&&!matrix&&/(?:关注度|人气|星标|stars?)/iu.test(text)&&!/不要|不看|仅看|只看/u.test(text))asks.push('rank: name bar value context | inspect')
 // Keep requested scatter and table encodings accessible without
 // requiring four panels or stacking complete views below one another.
 for(const col of same){
  if(matrix&&col.startsWith('matrix'))continue
  if(/^(?:matrix|scatter|bins|offset)\b/u.test(col)&&asks.length<4)asks.push(col)
 }
 return asks
}

// A source supplies the data shape. Choose a first reading from the
// requested comparison or interaction, then let the reader rearrange it.
function measurementReading(panel,request){
 const title=panel.title??''
 const text=title+' '+(request??'')
 // A model often quotes the target in a heading. Re-parsing both as a
 // single expression makes one threshold look like two, and may even
 // reverse the denominator. Use the heading only for unprompted views.
 const intent=request?.trim()||title
 const profile=panel.publicData?.profile
 const project=profile==='github-repositories',counts=profile==='npm-downloads'
 const events=profile==='usgs-earthquakes',hourly=profile==='met-hourly'
 const paired=profile==='repository-packages'
 const daily=profile==='npm-daily'
 if(!project&&!counts&&!events&&!hourly&&!paired&&!daily)return
 const onlyTable=/(?:只[做要看用需]|仅[看需]|直接|先看|先给|优先)(?:一[张个份])?.{0,4}(?:原表|原数|表格|明细|清单)|(?:原表|表格|明细)优先/u.test(text)
 if(daily)return {rows:['rank: name spark value'],first:onlyTable?'original':'composed'}
 if(paired)return {rows:['order'],first:onlyTable?'original':'composed'}
 const inspect=/哪[里个]|原文|原始事件|事件页|原仓库|原始记录|详情|推送|介绍|简介|许可证|位置|地点|何时|什么时候/u.test(text)
 const places=events&&requestsEventMap(text,true)
 const layers=places&&depthLayers(intent)
 if(layers&&!/(?:分开|单独|独立|另[画加做]|两张).{0,7}(?:卡|图|组件|看板)/u.test(text)){
  return {rows:['depth: '+layers.join(' ')],first:onlyTable?'original':'composed'}
 }
 const histogram=/分布|直方图|分组计数/u.test(text)
 const scatter=/散点|关系|关联|相关性/u.test(text)
 const offsets=/差距|相差|比.{0,7}[多少高低]|差额|参照|基准|差值|差多少|差异/u.test(text)
 const metricText=project?repositoryWords(text):text
 const priority=/(?:优先|主要|先看|重点|首先|按|突出|聚焦|最关心|第一眼.{0,4}看)\s*(?:的是|看)?\s*(降雨量|降水量|雨量|风速|深度|forks?|开放项|气温|温度|震级|stars?)/iu.exec(metricText)?.[1]
 const explicit=hourly&&panel.publicData.hourlyFields
 const focusField=priority==='风速'?'wind_speed':priority==='气温'||priority==='温度'?'air_temperature':
  /雨量|降水量/u.test(priority||'')?'precipitation_1h':''
 const metric=hourly?(explicit?Math.max(0,explicit.indexOf(focusField)):focusField==='wind_speed'||!priority&&!/气温|温度/u.test(text)?1:0):
  events?(/深度/u.test(priority||'')||!priority&&!/地震|震级/u.test(text)?1:0):
  project?(/forks?/iu.test(priority||'')||!priority&&/forks?/iu.test(metricText)&&!/stars?|星标/iu.test(metricText)?1:priority==='开放项'?2:0):0
 const authored=cleanComposition(panel.compose)
 // One ratio per subject has a different denominator from a share
 // of the whole group. A formula must never introduce another repo.
 const ratio=project&&repositoryRatio(intent)
 if(ratio){
  const rest=authored?.flatMap(line=>line.split(' | ')).filter(word=>/^(?:matrix|scatter|age|order)\b/u.test(word))??[]
  const rows=[ratio,...(inspect?['inspect']:[]),...rest.slice(0,2)]
  return {rows,first:onlyTable?'original':'composed'}
 }
 // A request about concentration uses the sum of the selected
 // counts, not the top value as the denominator. Keep separate
 // panels and explicit first readings in their requested order.
 const share=(project||counts)&&panel.publicData.requests?.length>1&&countShareRequest(intent)
 if(share&&!/(?:分开|单独|独立|另做|另加|分成|分别做|分别放|先看差距|先看排名)/u.test(text)){
  const rows=authored?.some(line=>line.includes('share'))?authored.map(line=>
    line.split(' | ').map(v=>v.split(':')[0]==='share'?share:v).join(' | ')):
    [share+(project&&inspect?' | inspect':'')]
  return {rows,first:onlyTable?'original':'composed',...(metric?{metric}:{})}
 }
 if(project&&panel.publicData.requests?.length>1){
  const requested=projectReadings(repositoryWords(intent),authored)
  if(requested)return {rows:requested,...(requested[0].startsWith('age')?pushDateReading(requestedPushClock(intent)):{}),first:onlyTable?'original':'composed',...(metric?{metric}:{})}
 }
 let rows=authored
 if(places&&!/(?:优先|首先|第一眼|重点|只看).{0,7}(?:散点|直方图|表格|震级分布|深度分布)/u.test(text)&&
   !/(?:分[为成]?|分别|单独).{0,6}(?:卡片|组件|张卡|两块)/u.test(text)){
  rows=['map']
  const ceiling=mapDepthCeiling(intent)
  if(ceiling)return {rows,first:onlyTable?'original':'composed',depthFilter:true,depthCeiling:ceiling.value,...(ceiling.exclusive?{depthExclusive:true}:{})}
  if(eventGridRequest(intent))return {rows,first:onlyTable?'original':'composed',depthFilter:true,eventGrid:true}
  // Offer the standard depth classes only on an unbounded map.
  // Custom cut points and numeric conditions have their own honest scales.
  if(/(?:震源)?深度.{0,6}(?:筛|过滤|挑|切换)|(?:按|区分|选择).{0,6}(?:深度|深浅)|(?:深|浅)(?:源)?地?震/u.test(intent)&&
     !/(?:不要|不用|不需要|不必|不按|无需|取消|不想|去掉|(?<![区分辨])别).{0,8}(?:深度|筛选|分[层组]|过滤)|(?:深度|震源).{0,12}[\d一二三四五六七八九十百]+\s*(?:公里|千米|km)|自定义分/u.test(intent))
   return {rows,first:onlyTable?'original':'composed',depthFilter:true}
  if(wantsOccurrenceHours(intent))return {rows,first:onlyTable?'original':'composed',eventHours:true}
 }
 if((project||events)&&!places&&!histogram&&!scatter&&!offsets&&(sideBySide.test(text)||encodedColumns.test(text))&&
    !authored?.some(line=>line.includes('matrix'))){
  rows=[inspect?'matrix | inspect':'matrix']
 }
 if(!rows){
  if(hourly){
   rows=/极值|高点|低点|最高|最低|最冷|最热|最强/u.test(text)?['trace','turn']:
    /热力图|色阶/u.test(text)?['heat']:['trace']
  }else{
   const reading=scatter?'scatter':histogram?'bins':offsets?'offset':'rank: name bar value'
   if(panel.publicData.requests?.length===1&&!events)rows=['inspect']
   else if(events&&inspect)rows=histogram||scatter?['inspect | '+reading]:['inspect','series: name value']
   else if(project&&inspect)rows=[(reading==='rank: name bar value'?'rank: name bar value context':reading)+' | inspect']
   else rows=[reading]
  }
 }
 return {rows,first:onlyTable?'original':'composed',...(metric?{metric}:{})}
}

// Make choices about the question and the geometry independently. A request
// for an actual chart/table stays on that view. Multiple cards with the same
// data shape should earn their place by supporting different actions.
function compositionPlan(panel,request,neighbors){
 const type=panel.type,variant=panel.artifact?.variant
 // The same retained rows can answer a comparison and an audit. Use a
 // side-by-side first reading only when the actual grain supports it.
 if((type==='market'||type==='table')&&panel.artifact?.rows){
  const metrics=compositionData(panel.artifact)
  if(metrics[0]?.ledger){
   const requested=cleanComposition(panel.compose)
   const compare=/对[比照]|比较|相差|[差落][距额值]|差多少|分化|哪[一]?[家方个]|谁|[切更]换.{0,4}(?:年份|年度|日期|报告期)|并排|放一起/u.test(request)
   const ownTable=neighbors?.length>1&&/(?:明细|原表|核对|原始|底表)/u.test(panel.title)
   const explicit=/(?:先看|先给|首先|只看|优先|默认|只要|只用|只做|仅需|仅看).{0,6}(?:原表|明细|原始|表格|台账)|不要.{0,5}(?:差额|并排|对比|比较)/u.test(request)
   // Keep dedicated audit tables and the model's own useful compositions.
   const simple=!requested||requested.every(line=>line.split(' | ').every(k=>/^(?:lead|low|gap|rank:|matrix|series:)/u.test(k)))
   if(!requested&&!ownTable&&!explicit){
    // A derived parent margin belongs with its two source amounts.
    const shares=metrics.length===3&&JSON.stringify(panel.artifact.columns)===JSON.stringify(shareColumns)
    // With just the two reported amounts, show all issuers for one
    // year, then the selected company's exact filings across years.
    if(metrics[0].series.length<=4&&metrics[0].ticks.length<=10&&
       (shares||metrics.length===2&&JSON.stringify(panel.artifact.columns)===JSON.stringify(amountColumns))&&
       !/差距|相差|差多少|差额|并排|两两|分别比较|色阶|热力|只(?:做|看)|图表优先|默认(?:看)?走势|不要图/u.test(request)&&
       /(?:[切更]?换|选择?|点[击开]?|选中)(?:一家|任意一?家|不同)?公司|(?:各年|逐年|历年|每年)(?:的)?(?:营收|营业收入|归母净利润)/u.test(request))
     return {rows:['ledger'],first:'composed',tabs:['annual','trace','raw']}
    const growth=revenueGrowthStudy(request)
    if(growth){
     const periods=annualGrowth(panel.artifact,metrics)
     if(periods?.[0].year===String(growth.start)&&periods.at(-1).year===String(growth.end))
      return {rows:['growth'],first:'composed',metric:metrics.findIndex(m=>m.name==='归母净利率')}
    }
    const levels=annualLevels(request,true)
    if(levels&&filingTrends(metrics)&&panel.artifact.columns[0]==='公司'&&panel.artifact.columns[metrics[0].ledger.when]==='年报'){
     const metric=metrics.findIndex(m=>m.name===levels.names[0])
     return {rows:['trends'],first:'composed',...(metric?{metric}:{})}
    }
    const movement=annualMovement(request)
    const metric=movement?metrics.findIndex(m=>m.name===movement):-1
    if(metric>=0)return {rows:['trace'],first:'composed',...(metric?{metric}:{})}
   }
   const rows=simple&&compare?['ledger']:requested??['ledger']
   // A question about a gap has a specific subject, which need not
   // be the first numeric column in the filing.
   const margin=/(归母|合并)?净利(?:润)?率(?:各自|分别|之间|的)?(?:相差|差距|差多少|差值|高出|高于|高低|低于|比较)|(?:比较|对比|关注|先看|重点看)(?:两家|两者|各自)?的?(归母|合并)?净利(?:润)?率/u.exec(request)
   const parentGap=!margin&&/归母净利(?:润)?率/u.test(request)&&/(?:[差落][距值]|差多少|相差)/u.test(request)&&
     !/净利润?(?:额|差额)|合并净利(?:润)?率|(?:营业收入|营收)(?:的)?(?:相差|差值|差距)/u.test(request)
   const field=(margin?.[1]||margin?.[2])==='归母'||parentGap?'归母净利率':'净利率'
   const metric=(margin||parentGap)&&!/(?:无需|不需要|不要|不用|别)(?:再|单独)?(?:比较|对比|看|关注)?(?:归母|合并)?净利(?:润)?率/u.test(request)?
    metrics.findIndex(m=>m.name===field&&m.unit==='%'):-1
   return {rows,first:explicit||ownTable||!compare&&!requested?'original':'composed',...(metric>0?{metric}:{})}
  }
 }
 const basis=type==='chart'&&annualBasisYear(panel,request)
 if(basis&&(!neighbors||neighbors.filter(v=>v.publicData?.profile===panel.publicData.profile).length<=1)){
  const first=/(?:先看|第一眼|优先|默认).{0,4}(?:原图|原表|原始|年度走势|折线)/u.test(request)?'original':'composed'
  return {rows:['baseline: '+basis],first}
 }
 const firstHit=type==='chart'&&firstAnnualTarget(panel,request)
 if(firstHit&&(!neighbors||neighbors.filter(v=>v.publicData?.profile===panel.publicData.profile).length<=1)){
  const first=/(?:先看|第一眼|优先|默认).{0,4}(?:原图|原表|原始|年度走势|折线)/u.test(request)?'original':'composed'
  return {rows:[firstHit],first}
 }
 const rules=conditionIntent(panel.publicData,request)
 if(rules){
  const kind=panel.publicData.profile
  // A single, switchable focal-depth filter can be read directly on
  // the requested map. Leave all other predicates in the rule editor.
  if(kind==='usgs-earthquakes'&&rules.rows.length===1){
   const rule=rules.rows[0]
   if(rule.a?.[0]==='深度'&&rule.a[1]==='km'&&['lt','lte'].includes(rule.op)){
    const mapped=measurementReading(panel,request)
    if(mapped?.depthCeiling===rule.b&&mapped?.depthFilter&&
       (mapped.depthExclusive===true)===(rule.op==='lt'))return mapped
   }
  }
  const authored=cleanComposition(panel.compose)
  const extra=authored?.flatMap(line=>line.split(' | ')).filter(word=>word!=='where')
  const context=['github-repositories','usgs-earthquakes'].includes(kind)&&
   /介绍|仓库链接|事件页|许可证|推送时间|原文|点[击选开]|详情|地点/u.test(request)
  const rows=['where']
  if(context&&kind!=='usgs-earthquakes')rows.push('inspect')
  else if(extra?.length&&extra.length<=2&&/(?:同时|还想|也想|另[加放]|保留|下方).{0,8}(?:折线|曲线|走势|分布|极值|散点|色阶|对比条|排名)/u.test(request)){
   rows.push(extra.join(' | '))
  }
  const original=/(?:优先|首先|先看|第一眼|默认).{0,4}(?:原数|明细|原表|原图|折线图|柱状图)/u.test(request)
  return {rows,rules,first:original?'original':'composed'}
 }
 if(panel.artifact&&['chart','market','table'].includes(type)){
  const share=countShareRequest(request)
  if(share){
   const metrics=compositionData(panel.artifact)
   const ids=metrics.flatMap((d,i)=>countCoverage(d)?[i]:[])
   if(ids.length===1&&!/(?:另外|另[做加]|分开|单独|分别|原表优先|只[要看]原表)/u.test(request))
    return {rows:[share],first:'composed',metric:ids[0]}
  }
 }
 if(type==='market'&&panel.publicData?.profile==='equity-prices'){
  if(panel.publicData.quoteActivity||panel.publicData.quoteTurnover)return {rows:['lead','rank: name bar value'],metric:5,first:'composed'}
  const ref=priceReference(request)??priceReference(panel.title)
  const rows=ref?['ratio: 2/'+ref.column+' change'+(ref.magnitude?' abs':'')+(ref.ascending?' asc':'')]:cleanComposition(panel.compose)??['matrix']
  const tableFirst=/(?:先看|优先|首先|第一眼|只看).{0,4}(?:表格|明细|原表)/u.test(request)
  const priceRanks=pricePairReading(request,ref)
  return {rows,...(priceRanks?{priceRanks}:{}),first:tableFirst?'original':'composed'}
 }
 const instrument=type==='market'&&measurementReading(panel,request)
 if(instrument)return instrument
 if(!['chart','table','market'].includes(type)||type==='market'&&variant!=='table'&&
    !['quotes-table','crypto-quotes'].includes(panel.publicData?.profile))return
 const profile=panel.publicData?.profile??''
 const title=panel.title??''
 const text=title+' '+(request??'')
 const table=type!=='chart'
 const temporal=!table&&!['horizontal','pie','donut','radar','scatter','bubble','treemap'].includes(variant)&&profile!=='crypto-activity'
 // This binding includes verified closing levels on both sides of
 // every monthly move. Keep a requested plot, comparison or custom
 // arrangement intact; prefer the linked calendar for a monthly review.
 if(temporal&&profile==='index-monthly-returns'&&!panel.compose?.length&&
    !/(?:不想|不要|不需要|不用|无需|拒绝|别).{0,8}(?:热[力度]图|色阶|色块|日历)|[柱条]状?图|柱形|折线|曲线|散点|轨迹|走势图|原图|只要.{0,5}表|只看.{0,5}表|差距|差额|反超|换位|累计|相关/u.test(text)){
  return {rows:['heat'],first:'composed'}
 }
 if(temporal&&profile==='ecb-cny-comparison'&&!panel.compose?.length&&(!neighbors||neighbors.length===1)){
  const purpose=referenceSpending(request,panel.publicData.amounts)
  if(purpose)return {...namedExpenses(request),rows:[purpose==='total'?'outlay: total':'outlay'],first:'composed',tabs:['outlay','trace','fixings']}
 }
 if(temporal&&profile==='ecb-cny-comparison'&&panel.publicData.amounts?.length>1&&
    dailyReferenceRequest(request)&&!panel.compose?.length&&
    (!neighbors||neighbors.filter(v=>v.publicData?.profile===profile).length<=1)){
  const ranked=/(?:按|依照)[^，。；;]{0,14}(?:涨幅|涨跌幅|涨得最多)[^，。；;]{0,8}(?:排序|从高到低|降序)/u.test(request)&&
    !/从低到高|升序|先看(?:曲线|走势)|不(?:要|用|按|需要).{0,6}(?:按|排序|涨幅)/u.test(request)
  return {rows:['trace'],first:'composed',tabs:ranked?['rank','trace','fixings']:['trace','rank','fixings']}
 }
 if(temporal&&profile==='ecb-cny-comparison'&&quotePosition(request)&&
    (!neighbors||neighbors.filter(v=>v.publicData?.profile===profile).length<=1))
  return {rows:['position'],first:'composed'}

 // A request for a cross rate does not imply crossings between two series.
 // Keep the requested currencies on the same plot, with daily ranks and
 // source amounts accessible at the very same date.
 if(temporal&&profile==='ecb-cny-comparison'&&panel.publicData.amounts?.length>1&&
    /(?:涨跌|变化|曲线|走势|趋势|折线).{0,9}(?:一起|同[图屏]|同一[张幅个]|一张图)|(?:同[图屏]|同一[张幅个]|一张图).{0,10}(?:涨跌|变化|走势|趋势|折线)/u.test(request)&&
    !/热[力度]|色阶|散点|换位|反超|切换参照|默认.{0,5}(?:排名|原表|原图)/u.test(request)&&
    !panel.compose?.length)return {rows:['trace'],first:'composed'}

 if(temporal&&profile==='world-bank-gap'){
  // A request for the widest gap across all countries must not be
  // answered with whichever two happen to be first in the source.
  let ids
  try{ids=JSON.parse(panel.publicData.requests[0].parameters_json).country.split(';')}catch{}
  if(ids?.length>2){
   const pair=/两两|每(?:一)?对|任[选意]两|逐对|两[者国]之间|互换|反超|切换(?:国家|参照)|交换对象/u.test(request)
   if(pair)return {rows:['pair'],first:'composed'}
   if(widestAnnualSpread(request)&&
      !/(?:先看|默认|优先|只要|只看|不要|不看).{0,8}(?:原图|原表|曲线|柱状图|差距)/u.test(request))
    return {rows:['gap'],first:'composed'}
  }
 }
 if(temporal&&annualRangeRanking(panel,request)&&(!neighbors||neighbors.filter(v=>v.publicData?.profile===profile).length<=1))
  return {rows:['lead | low','gap','rank: name spark value'],first:'composed'}
 const endpoints=temporal&&annualEndpoints(panel,request)
 if(endpoints&&(!neighbors||neighbors.filter(v=>v.publicData?.profile===profile).length<=1))return {rows:[endpoints],first:'composed'}
 const peak=temporal&&annualExtremes(panel,request)
 if(peak&&(!neighbors||neighbors.filter(v=>v.publicData?.profile===profile).length<=1))return {rows:[peak],first:'composed'}
 if(temporal&&profile!=='world-bank-gap'&&pairedPeriods(request)&&
    (neighbors?.filter(p=>p.type==='chart'&&p.publicData?.profile===profile).length<=1||!neighbors||/散点|同期|相关|对角线|等值线/u.test(title))&&
    !/(?:分开|独立|另[画加]|分别|两张).{0,8}(?:图|面板|组件)|(?:先看|默认|第一眼).{0,8}(?:走势|曲线|极值|差距|原表)/u.test(request)){
  const rows=cleanComposition(panel.compose)
  if(!rows?.some(line=>line.includes(' | ')&&line.includes('scatter')))
   return {rows:['scatter'],first:'composed'}
 }
 const paths=temporal&&profile!=='world-bank-gap'&&/(?:多|几|两|[二三四五六七八九十\d]+)条.{0,7}(?:轨迹|趋势|走势|曲线)/u.test(text)
 const exploringGap=requestsWindow(request)&&/差[距额值]|相差/u.test(request)&&
   /谁[高低]|哪.{1,5}更[高低]|谁[领落胜]|[两二]者/u.test(request)
 const interactivePair=temporal&&(exploringGap||/(?:反超|赶超|高低互换|名次互换|换位|切换参照|(?:参照|基准).{0,5}(?:改成|切换|换成)|交换对象)/u.test(text)&&
   /(?:同[一张幅]|[一单]张|[一单]个|[一单]幅).{0,4}(?:图|组件)|自己.{0,4}(?:把|切换|选择)|能反复切换/u.test(request??''))
 const explicit=table?/原始|逐[年月日行]|明细|表格|对账|原表|查表|原数|台账|底表|清单/u.test(text):
   /折线|趋势线|[曲柱条]形?图|散点|面积图|折线图|走势图|直方图|条形|柱状|瀑布|热[力度]图|K线|蜡烛图|原图/iu.test(title)||
   /(?:只要|只看|保留|给我|画|展示|显示|用|放|[一二两三四五六\d]条).{0,7}(?:折线|趋势线|K线|曲线|条形图|柱状图|面积图|走势图|原图)/iu.test(request??'')
 const authored=cleanComposition(panel.compose)
 // A ranking by turnover with the change and closing price alongside
 // is one sortable record per instrument, not three independent rankings.
 if(table&&!authored&&Array.isArray(panel.artifact?.columns)&&
    /成交(?:金额|额)/u.test(request)&&/涨跌幅/u.test(request)&&/收盘价|现价|最新价/u.test(request)&&
    !/(?:按|根据|依照)(?:收盘价|涨跌幅|现价|最新价)|散点|分布|折线|走势/u.test(request)){
  const metrics=compositionData(panel.artifact)
  const amount=metrics.findIndex(m=>m.name==='成交额'&&m.unit==='亿元')
  const change=metrics.find(m=>m.name==='涨跌幅'&&m.unit==='%')
  const price=metrics.find(m=>/^(?:收盘价|最新价)$/u.test(m.name)&&m.unit==='元')
  if(amount>=0&&change&&price&&metrics.length===3){
   const row='matrix: '+metrics[amount].column+'=bar '+change.column+'=value '+price.column+'=value'
   if(cleanComposition([row]))return {rows:[row],tabs:['matrix','rank','raw'],metric:amount,first:explicit?'original':'composed'}
  }
 }
 const own=neighbors?.findIndex(other=>other===panel||other.title===panel.title)??-1
 const same=authored&&own>0&&neighbors.slice(0,own).some(other=>other.type===type&&other.compose&&
    JSON.stringify(cleanComposition(other.compose))===JSON.stringify(authored))
 const tint=temporal&&/(?:按|用|以|逐[日月年]).{0,8}(?:色阶|热力图|颜色深浅|深浅颜色|深浅色块)|(?:颜色|色块).{0,3}深浅|(?:颜色|色块|深浅)(?:表示|代表|显示|区分|体现|对应)(?:变动|涨跌|变化|波动)(?:大小|幅度|幅)/u.test(request??'')&&
   !/(?:不想|不要|无需|不用|拒绝|不需要).{0,9}(?:色阶|颜色|热力图|色块)/u.test(request??'')
 let rows=interactivePair&&!explicit&&!paths?['pair']:authored
 if(tint&&!interactivePair&&profile!=='world-bank-gap'){
  const rank=/排行|排名|按值排序|按涨幅排序/u.test(request)
  if(!rows||!rows.some(line=>line.includes('heat'))||rank&&!rows.some(line=>line.includes('rank:')))
   rows=rank?['heat','rank: name value bar']:['heat']
 }
 if(table&&!authored?.some(line=>line.includes('matrix'))){
  const ticker=profile==='crypto-quotes'
  const activity=ticker&&neighbors?.some(p=>p.publicData?.profile==='crypto-activity')
  const dense=encodedColumns.test(text)
  const multiple=sideBySide.test(text)&&!/散点|直方图|频数分布/u.test(text)
  const generic=!authored||authored.every(line=>line.split(' | ').every(part=>/^(?:lead|low|gap|rank:|series:)/u.test(part)))
  if(dense||generic&&(multiple||ticker&&(activity||/现价|价格|报价/u.test(text)))){
   const recipe=activity&&!/估算|成交额.{0,10}(?:一行|表中|表里)/u.test(text)?'matrix: 1=value 2=bar 4=dot':'matrix'
   return {rows:[recipe],first:explicit&&!dense?'original':'composed'}
  }
 }
 if(!rows||same&&!interactivePair){
  if(table) {
   if(/散点|直方图|(?:分组|区间|频数)分布|(?:切换|选择)参照/u.test(text)){
    const key=/散点/u.test(text)?'scatter':/参照/u.test(text)?'offset':'bins'
    return {rows:[key],first:explicit?'original':'composed'}
   }
   if(!/比较|对比|排行|最大|最高|最低|谁|活跃|差异|涨跌|成交|动向|强弱/u.test(text))return
   rows=[/最低|最少/u.test(text)?'low':'lead','rank: name bar value']
  }else if(!temporal) {
   if(!/排行|成交|最[大小高低多少]|活跃|差距|排序|比较|对比/u.test(text))return
   rows=['lead | gap','rank: name value bar']
  }else if(/赶超|反超|谁超过|超越|换位|交叉(?!汇率)|追上|差距变化|领先多久|轮动|分水岭/u.test(text)&&profile!=='world-bank-gap'){
   rows=['pair']
  }else if(/差异|差[额度距值]|分化|价差|相差|差别|两两|[−减]/u.test(title)||profile==='world-bank-gap'){
   rows=['shift','heat']
  }else if(/转折|拐点|高点|低点|峰|极值|最大波动|回撤|触底|见顶|波动区间/u.test(text)){
   rows=['focus','turn']
  }else if(/谁|排名|居首|领涨|最高|最低|排行|强弱|落后|第一|领先|增长快/u.test(text)){
   rows=[/最低|最小|最少|落后/u.test(text)?'low | gap':'lead | gap','rank: name spark value']
  }else if(/增速|同比|环比|增长率|涨跌幅|收益率/u.test(title)){
   rows=['lead | low','heat']
  }else if(/利润率|占比|毛利率|净利率|费率/u.test(title)){
   rows=['gap','pair']
  }else if(/变化|增长|起[止点]|期末|增速|增幅|前后|对比|首末/u.test(title)){
   rows=['shift','slope']
  }else if(/同(?:一)?时刻|同(?:一)?时间点|对齐.{0,4}(?:读数|查看)|同步(?:看|读|比较)|联动光标/u.test(text)){
   rows=['trace']
  }else if(/走势|趋势|轨迹|历年|逐年|同比|近[一二三四五六\d]|变化|月度|年度/u.test(text)){
   rows=['series: name spark value change']
  }else return
 }
 // Multi-part compositions generated by a planner may share a scale.
 // Preserve the stack if the reader explicitly asked to see it together.
 const together=temporal&&(rows.length>1||profile==='ecb-cny-comparison'&&rows[0]?.includes(' | '))&&String(request??'').split(/[，,。！？;；\n]/u).some(s=>
  /同屏|不要(?:切换(?:查看|显示|图表|视图|标签|页面|看|$)|分开(?:看|展示|显示|放|$)|切页|分成标签)|并排|并列(?:放|展|显|摆)|上(?:下(?:两行|排列|排布)|[面方层排].{0,14}下[面方层排])|side.by.side/iu.test(s)&&
  !/(?:不要|不想|无需|不用|别|不必).{0,6}(?:同屏|并排|并列|上下)|(?:^|[^不别要])(?:分开看|切换看)/u.test(s))
 return {rows,first:together?'composed':explicit||paths?'original':'composed',...(together?{together:true}:{})}
}

const spanNoun='(?:时间段|时段|区间|(?:日期|时间|年份|年度|观察|比较|对照|分析)(?:范围|区间|窗口)|年份段|起[讫止](?:点|年份?|日期)|两个?(?:日期|年份?)|两期)'
const dragDates=new RegExp('(?:拖[动拽拉]?选|框选|刷选|划选|拉出).{0,6}(?:'+spanNoun+'|一段|年份|日期|时间|几[年天期])','u')
const changeDates=new RegExp('(?:自己|自由|手动|随时|自行|交互).{0,4}(?:调[整节]?|选[取择]?|切换|设定|定|指定|改[变动]?).{0,4}'+spanNoun+
 '|(?:可以?挑?选|能挑?选|任意|自选|自定义|可调[整节]?|可切换|可拖动).{0,3}'+spanNoun+
 '|'+spanNoun+'.{0,5}(?:可调[整节]?|可以?自选|拖[动拽拉]?选|可切换)','u')

export function requestsWindow(request){
 return typeof request==='string'&&request.split(/[。；，,;\n]/u).some(clause=>{
  if(/(?:不要|不用|无需|不需要|不想|(?<!分)别|取消|省[去掉]).{0,8}(?:区间|窗口|框选|划选|拖[动拽拉]?选|时间范围|自选)/u.test(clause))return false
  return dragDates.test(clause)||changeDates.test(clause)||/拖动(?:时间)?起(?:止|讫)[点端日年]|\b(?:brush(?:ing)?|drag[- ]to[- ]select|interactive range|range selector)\b/iu.test(clause)
 })
}

// Windowing is an operation on dated observations, independent of the
// arrangement the model chose. Do not turn an ordinary request for a
// fixed history, date picker or live refresh into a second overview.
export function panelComposition(panel,request,neighbors){
 // Paired releases and curves have date-specific navigation in the table reader.
 if(panel.type==='market'&&['github-releases','github-release-activity','treasury-curve'].includes(panel.publicData?.profile))return
 // Resolve the basis and the first filing metric in their own section.
 // “原始金额” belongs to the filing and cannot cancel a price movement.
 if(neighbors?.length===2&&neighbors.some(p=>p.publicData?.profile==='equity-prices')){
  const pair=financialPageScope(request)
  if(pair)request=panel.publicData?.profile==='equity-prices'?pair.prices:pair.statements
 }
 let plan=compositionPlan(panel,request,neighbors)
 const tabs=(!neighbors||neighbors.length===1)&&requestedViewTabs(request)
 if(tabs&&plan?.rows?.length&&!plan.together&&!plan.depthFilter&&!plan.eventHours&&!plan.noMap){
  const reserved=plan.rows.some(line=>line.split(' | ').some(v=>['ratio','threshold','where','depth','position','outlay','endpoints','baseline','growth','trends'].includes(v.split(':')[0])))
  // Never synthesize a threshold or a price baseline from tab names.
  // Preserve the actual recipe, and require the named sequence to include it.
  const movement=panel.publicData?.profile==='equity-prices'&&plan.rows.length===1&&
   /^ratio: 2\/[3456] change(?: abs)?(?: asc)?$/u.test(plan.rows[0])&&tabs.includes('movement')
  const windows=panel.publicData?.profile==='met-hourly'&&plan.rules&&plan.rows[0]==='where'&&tabs.includes('windows')
  if((!reserved&&!plan.rules||movement||windows)&&(!tabs.includes('movement')||movement)&&(!tabs.includes('windows')||windows))
   plan={...plan,tabs,first:tabs[0]==='raw'?'original':'composed'}
 }
 if(plan&&panel.publicData?.profile==='usgs-earthquakes'&&
   /(?:不要|无需|不想|不用|不必|别|去掉|省略|禁止|不显示).{0,6}(?:地图|地理分布|震中分布|位置图)/u.test(request)){
  const rows=plan.rows.map(line=>line.split(' | ').filter(word=>word!=='map').join(' | ')).filter(Boolean)
  return {...plan,rows:rows.length?rows:['inspect'],noMap:true}
 }
 const kind=panel.publicData?.profile,variant=panel.artifact?.variant
 const possible=kind==='met-hourly'||panel.type==='chart'&&
  !['horizontal','pie','donut','radar','scatter','bubble','treemap'].includes(variant)&&kind!=='crypto-activity'
 // A valuation date selects all funds and their separate announcement
 // dates. A generic ranking can only show one of them at a time.
 if(panel.type==='market'&&defaultNavRanking(panel.artifact,plan))return
 if(!possible||!requestsWindow(request))return plan
 const first=/(?:先看|首先|第一眼|优先|默认).{0,5}(?:原图|原表|原始数据|原始明细)/u.test(request)?'original':'composed'
 return {...plan,rows:plan?.rows??['trace'],first:plan?.tabs?plan.first:first,brush:true}
}

// Store the reading separately from the data and recipe. The same program
// can be replayed on a refresh, but no action can alter a source field.
export function composeOutput(output,reading){
 const rows=cleanComposition(reading?.rows)
 if(!rows||typeof output!=='string'||!output.includes('sherlock-template-data'))return output
 try{
  const spec=JSON.parse(output)
  if(spec.type!=='html'||typeof spec.html!=='string')return output
  const encoded=spec.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/u)?.[1]
  if(!encoded||encoded.length>512000)return output
  const model=JSON.parse(encoded)
  if(!model.data||!['table','market','chart'].includes(model.data.type)||
     model.data.type==='market'&&model.data.variant!=='table')return output
  const metric=Number.isInteger(reading.metric)&&reading.metric>0&&reading.metric<10?{metric:reading.metric}:{}
  const rules=cleanRules(reading.rules)
  const tabs=cleanViewTabs(reading.tabs)
  const updated=JSON.stringify({...model,reading:{rows,...metric,...expenseReading(reading.expenses),...pushDateReading(reading.pushClock),...(tabs?{tabs}:{}),...(reading.together===true?{together:true}:{}),...depthReading(reading),...(reading.eventHours===true&&rows.length===1&&rows[0]==='map'&&!reading.depthFilter?{eventHours:true}:{}),...priceRankSetting(reading),...(reading.noMap===true?{noMap:true}:{}),...(reading.brush===true?{brush:true}:{}),...(rules?{rules}:{}),first:reading.first==='original'?'original':'composed'}})
  if(new TextEncoder().encode(updated).length>256000)return output
  const safe=updated.replace(/</gu,'\\u003c').replace(/\u2028/gu,'\\u2028').replace(/\u2029/gu,'\\u2029')
  const html=spec.html.replace(encoded,()=>safe)
  if(new TextEncoder().encode(html).length>1_000_000)return output
  return JSON.stringify({...spec,html})
 }catch{return output}
}
