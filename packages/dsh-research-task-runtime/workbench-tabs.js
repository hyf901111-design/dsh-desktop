export const WORKBENCH_TABS_GUIDANCE = '页面组织也是交付内容：组件内部页签切换同一组数据的视图，复用支持这些操作的组件或提交可交互内容，保留已选值和时间范围，省略顶层 tabs。只有工作台整页分组才提交 tabs:[{name:"页签名称",panelIndexes:[0,1,2]}]，panelIndexes 是 panels 的零起始下标，每卡恰好归属一个页签；宿主创建可切换的原生页签组件，不能仅在标题或 prompt 写“页签”。页签数量不等于组件数量。综合企业投研监控应按各企业分别覆盖行情/趋势、财务经营与估值、公告/资讯等互补维度；根据用户范围选择实际有用的维度和数据，不因行情资讯有快捷路径就省略其他维度。同卡可组织相关指标与历史趋势，避免堆重复报价；模板只指导样式，数据取得后再选合适呈现。不要凭规划宣称页面已创建或全部完成，以工具实际结构与完成状态为准。'

// Only the outer navigation owns panelIndexes. A single data component can
// switch views without moving to a different canvas page.
function tabScope(request) {
 const digits={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10}
 const mentions=/(?:([1-9]\d?|[一二三四五六七八九十两])\s*个\s*)?(?:(内部|内层|内置|全局|外层)\s*)?(?:页签|标签页|选项卡|\btabs?\b|分页|分栏)/giu
 let board=false,internal=false,count=null
 for(const text of String(request).normalize('NFKC').split(/[。;!?\n]/u)){
  let end=0,lastInternal=false
  for(const tab of text.matchAll(mentions)){
   const before=text.slice(Math.max(end,tab.index-48),tab.index).trimEnd()
   end=tab.index+tab[0].length
   const after=text.slice(end,end+32).split(',')[0].trimStart()
   if(/(?:不要|不用|无需|不需要|不设|不加|不做|不分|取消)[^,]{0,9}$/u.test(before))continue
   // “第二个页签” points to an existing page, never specifies a count.
   if(tab[1]&&before.endsWith('第'))continue
   const local=tab[2]?/^(?:内部|内层|内置)$/u.test(tab[2]):
    componentTabs(before,after)||lastInternal&&/(?:每|各)个?$/u.test(before)
   lastInternal=local
   if(local){internal=true;continue}
   board=true
   if(tab[1]&&!count)count=digits[tab[1]]??Number(tab[1])
  }
 }
 return {board,internal,count}
}

function componentTabs(before,after) {
 if(/^(?:切换|划分|组织).{0,4}(?:看板|工作台|画布)/u.test(after))return false
 if(/^(?:都|均|分别)?(?:放|设|留|展示)?在.{0,6}(?:卡片?|组件|面板)(?:里|中|内)/u.test(after)||
    /^(?:within|inside|in)\s+(?:the |a |one |same |single )*(?:widget|card|panel)\b/iu.test(after))return true
 // Naming several panels before "分成两个页签" still describes board grouping.
 const scope=before.split(/工作台|看板|画布|全局|外层|\bdashboard\b/iu).at(-1)
 return /(?:组件|面板|卡片?|图表)(?:的?(?:里面?|中|内|上方|顶部|自带|本身)|的?$)/u.test(scope)||
   /(?:单|一|同一|每|该|这|各)[个张]?(?:组件|卡片?|面板|图表)/u.test(scope)||
   /\b(?:widget|card|panel)\s+(?:with|has|uses|contains)\b/iu.test(scope)
}

// Labels from prose are never evaluated or copied into the renderer.
// Keep only a complete, ordered list of distinct supported operations.
// Ambiguous lists retain normal composition and all inspection options.
const selection=[
 ['outlay',/^(?:逐笔折合|逐笔预算|逐笔换算)$/u],
 ['fixings',/^(?:逐日|每日|按日)(?:汇率|折算|换算)(?:详情|明细|记录)?$/u],
 ['annual',/^(?:年度|同年|当年|分年|逐年|各年|每年|按年)(?:比较|对比|对照|横评)$/u],
 ['movement',/^(?:盘中|价格)?(?:涨跌(?:幅)?(?:排行|排名|排序|变化|榜|对比)?|相对变动)$/u],
 ['windows',/^(?:出发|适宜|可出发|符合|匹配|符合条件的?|满足条件的?|连续)时段$/u],
 ['rank',/^(?:按)?(?:下载量|下载次数|数量|数值|当期|各项|项目|年度)?(?:排[行名序]榜?|从高到低|高低排序)$/u],
 ['share',/^(?:累计|累加|合计)?(?:占比|份额|贡献率|占比分析|集中度)$/u],
 ['trace',/^(?:(?:各项|年度|逐年|历史|变化|逐时|逐小时|逐日|时间|整体|多国)?(?:走势|趋势|曲线|折线图?)(?:对比|图)?|逐小?时(?:预报|对照))$/u],
 ['peaks',/^(?:历年|各项|年度)?(?:极值|峰谷|高低点|极值对照)$/u],
 ['pair',/^(?:逐年|逐日|两两|两项|两国|同期)?(?:差值|差距|差额|差异)$/u],
 ['heat',/^(?:年度|逐年|逐日|逐时)?(?:热力图?|色阶图?)$/u],
 ['slope',/^(?:首尾|首末|期初期末)(?:对比|变化|差异)$/u],
 ['scatter',/^(?:同期|指标)?散点图?$/u],
 ['ledger',/^(?:同期|财务|科目)(?:对照|对比|比较)$/u],
 ['age',/^(?:最近|最后|上次)?(?:推送|更新)(?:日期|时刻|时间|距今)$/u],
 ['map',/^(?:世界|地震|震中|震源)?(?:地图|分布图)$/u],
 ['inspect',/^(?:项目|事件|逐项|单项)?详情$/u],
 ['matrix',/^(?:多项|多列|多指标|指标|价格|行情|报价)(?:对照|比较|对比)$/u],
 ['offset',/^(?:参照差值|参照差额|与参照相比|相对差额)$/u],
 ['raw',/^(?:逐年|逐日|原始|数据)?(?:数据表|原表|原数|原始值|原值|明细表?|原始记录|原始数字|原始数据|原始数值|原始表格|原始报价|原始预报)$/u]
]
export function cleanViewTabs(value){
 if(!Array.isArray(value)||value.length<2||value.length>5||new Set(value).size!==value.length||
    !value.every(k=>selection.some(([id])=>k===id)))return
 return [...value]
}

export function requestedViewTabs(request){
 return internalViewList(request)?.tabs
}

export function priceRequestContent(raw){
 return withoutViewList(raw,'movement',['raw','movement','matrix'])
}

export function annualRequestContent(raw){
 return withoutViewList(raw,'annual',['raw','pair','annual'])
}

// Shared by the renderer and the receipt verifier. Importing the verifier
// from a view would pull privileged Node dependencies into the preload.
// “变化” for a named amount is a sequence of reported levels. Do not
// turn a delta, rate, growth or a request for multiple plots into it.
export function annualMovement(raw){
 if(typeof raw!=='string'||/同比|环比|增速|增幅|复合|增长|变化(?:率|量|值|额|幅度|百分比)|变动(?:率|量|值|额|幅度)|分别画|先看原|先看明细|只要原表|不要|不看|无需|不需要(?:看|展示)?(?:变化|走势|营业|营收|归母)/u.test(raw))return
 const found=[...raw.matchAll(/(营业收入|营收|归母净利润|归母净利率|合并净利润|净利率)(?:的)?(?:逐年|历年|年度)?(?:变化|变动)(?=$|[，。！？,;；!?、\s]|情况|和|与|并|再)/gu)]
 if(found.length!==1)return
 const name=found[0][1]
 return name==='营收'?'营业收入':name
}

export function forecastRequestContent(raw){
 return withoutViewList(raw,'windows',['raw','trace','windows'])
}

// Keep list separators in a complete in-card view switcher out of
// instrument and location detection. All other clauses, including
// unrecognized terms, source restrictions and exclusions, stay.
function withoutViewList(raw,required,choices){
 if(typeof raw!=='string'||!/(?:页签|标签页|选项卡|\btabs?\b)/iu.test(raw))return raw
 const parsed=internalViewList(raw)
 if(!parsed?.complete||!parsed.tabs.includes(required)||
    parsed.tabs.some(key=>!choices.includes(key)))return raw
 const {text,match}=parsed
 const prefix=text.slice(0,match.index),suffix=text.slice(match.index+match[0].length)
 if(suffix&&!/^[。;!?]/u.test(suffix))return raw
 const scope=/(?:^|[,。;!?])(?:(?:同)?一[张个])?(?:卡片?|面板|组件)(?:里面?|内|中)的?(?:用|有|做|设|分成?)?$/u.exec(prefix)
 if(!scope)return raw
 return prefix.slice(0,scope.index)+suffix
}

function internalViewList(request){
 if(typeof request!=='string'||request.length>2500)return
 const {internal,board}=tabScope(request)
 if(!internal||board)return
 const text=request.normalize('NFKC').replace(/\s/gu,'')
 const match=/(?:([两二三四五2-5])个?)?(?:内部|内置)?(?:页签|标签页|选项卡|tabs?)[,:]?(?:依次|分别|按顺序)?(?:用来|可以)?(?:先看|看|查看|显示|展示|为|是|切换)?[:]?([^。;!?\n]{2,100})/iu.exec(text)
 if(!match)return
 const count=match[1]?Number(match[1])||'〇一二三四五'.indexOf(match[1].replace('两','二')):undefined
 const words=match[2].replace(/[“”「」"'《》]/gu,'').split(/[,、]?(?:再看|然后看|最后看)|、|,|\/|→|以及|和|与(?!参照)|及/u)
 const list=[]
 for(const [i,word] of words.entries()){
  const name=word.replace(/^(?:先看|再看|然后看|最后看|看|读|核对|查看|显示)/u,'')
  const id=selection.find(([,re])=>re.test(name))?.[0]
  if(!id){
   if(i===words.length-1&&/^(?:时间|日期|年份|时段|控件|页签|按钮|放在|靠[左右]|选中|默认|切换时)/u.test(word))break
   return
  }
  list.push(id)
 }
 if(count&&count!==list.length)return
 const tabs=cleanViewTabs(list)
 if(tabs)return {tabs,text,match,complete:list.length===words.length}
}

export function validateWorkbenchTabs(value, panelCount, originalRequest='') {
 const {board,internal,count}=tabScope(originalRequest)
 if(Array.isArray(value)&&!value.length&&!board)return undefined
 if(internal&&!board&&Array.isArray(value)&&value.length)
  throw Error('用户在组件内部切换视图。省略顶层 tabs，复用同一组数据，在组件内保留所需视图和控件。')
 if(value===undefined){
  if(count)throw Error(`用户要求 ${count} 个页签。请提交 tabs:[{name:"名称",panelIndexes:[0,1]}]，不能用平铺面板或文字说明代替实际页签。`)
  return undefined
 }
 if(!Array.isArray(value)||!value.length||value.length>10||count&&value.length!==count)throw Error('页签数量需与用户要求一致，最多 10 个。')
 const names=new Set(),members=new Set()
 const tabs=value.map(tab=>{
  const name=typeof tab?.name==='string'?tab.name.trim():''
  const key=name.normalize('NFKC').toLocaleLowerCase()
  if(!name||[...name].length>32||/[\x00-\x1f\x7f\u2028\u2029]/u.test(name)||names.has(key))throw Error('页签名称需唯一、简短且不能换行。')
  names.add(key)
  if(!Array.isArray(tab.panelIndexes)||!tab.panelIndexes.length)throw Error('每个页签需指定其 panelIndexes。')
  for(const index of tab.panelIndexes){
   if(!Number.isInteger(index)||index<0||index>=panelCount||members.has(index))throw Error('panelIndexes 必须引用存在的零起始面板下标，且不可重复归属。')
   members.add(index)
  }
  return {name,panelIndexes:[...tab.panelIndexes]}
 })
 if(members.size!==panelCount)throw Error('请为每个面板指定一个页签归属。')
 return tabs
}
