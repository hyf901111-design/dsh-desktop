import { cancelsChoice,directedReselection } from './choice-revision'
import { beforeReadback, listNoun, sequenceCandidate } from './choice-sequence'
import {inventoryReading,verifyComparison,toolPredicate} from './interface-inventory'
import {namePredicate} from './name-predicate'
import {listEnvelope} from './list-envelope'
import { batchCandidate, categoryKeyword, plainListTerm } from './interface-batch'
import { eraseCurrentInput, mismatchedTaskReset, spokenMenuEdits, taggedTaskCandidate, categorySwitch, leadingCategorySelection, literalFilter, literalListSwitch, searchResetTarget, visibleListSwitch } from './interface-form'
import { usageQuestion, type UsageTarget } from './interface-usage'
import { listCorrection, correctionApplies } from './list-correction'
import { panelPhrase } from './interface-panel'
import { panelScope, shellSequence } from './interface-series'
import { analysisCandidate } from './interface-analysis'
import { controlCandidate } from './interface-controls'
import { routedChoice } from './interface-activation'
import { listAction,opensListForCount } from './interface-list-action'
import { explicitListQuery, extractQuery, spokenQuery } from './interface-query'
import { asksCapabilities } from './interface-catalog'
import { asksPosition, rowQuestion } from './interface-rows'
import { mentionsTaskOption, taskFacets } from './interface-facets'
import { optionPhrase } from './interface-choice'
import { nativeCandidate } from './interface-native'
import { protectedInterfaceRead, qualifiedInterface, interfaceLabels, sameLabel, viewDirective } from './interface-speech'
import { clientCommands, type ClientControl } from '../../shared/command-navigation'
import { visitForPurpose, withdrawnRequest } from '../../shared/spoken-navigation'
import { rowSlice } from './interface-slice-language'
import { type InterfaceChange, type InterfaceFact, type InterfaceSnapshot } from '../../shared/command-interface'

import { listLookup, scopedSearch, politeBoxReading } from './interface-search'
import { appearanceRequest,layoutProgram } from './scene-properties'
import { incompleteTabChange, shellFacts } from './interface-shell'
export type ViewNavigation = 'scheduled'|'plugin'|'knowledge'|Extract<ClientControl,{kind:'panel'|'tab'|'order'}>
export type InterfaceNavigation = ViewNavigation | UsageTarget | Extract<ClientControl,{kind:'visible'}>
export type InterfaceStep = { go:ViewNavigation } | InterfaceChange
export type InterfacePlan = { steps:InterfaceStep[]; facts:InterfaceFact[]; needsOption?:true }

const scope = /奥德[赛塞]|客户端|E\s*Work|Odyssey/iu
const other = /微信|飞书|钉钉|企业微|邮件|网页|网站|网址|浏览器里|浏览器中|Safari|Chrome|https?:|(?:外部|系统)(?:工具|应用|窗口|设置)|桌面上|Finder|访达/iu
const bothSides=/左右(?:两|俩)?[边侧]|两[边侧](?:的)?(?:栏|面板|窗口|侧栏|侧边栏)/u
const anatomy = /[左右](?:边|侧|手边|面)(?:当前|现在|正|开着|打开的|显示|选[中的]|停在|哪[一几]|有没)|[左右](?:边|侧|手边)?(?:的)?(?:那|这)(?:个|一)?(?:栏|屏|块|个面板|面板)|左右两?[边侧]|两[边侧](?:的)?(?:栏|面板|窗口|侧栏|侧边栏)|侧[边栏屏面]|边栏|边面板|[左右底](?:边|侧|部|下|面|手边?)?(?:的)?(?:一?栏|屏|窗|面板|那块|这块|抽屉)|底下(?:那|这)?(?:一?栏|面板)|页签|标签页|选项卡|(?:开|选|当前|右|左).{0,10}标签|界面|主题[色是]|[深浅暗亮]色(?:主题)?|明暗模式|显示模式|[深浅]色模式|底(?:部|下)(?:的)?(?:那|这)?(?:一?个|一)?(?:块儿?|面板|窗口|栏|抽屉)|会话.{0,9}(?:怎么排|排序|按|分组|排列|显示|最近使用|工作区|目录视图)|工作区.{0,4}分组/u
const lists = /(?:任务|应用|列表|结果|项目|条目)(?:里|上|中|的|里面|内){0,3}(?:名称|名字|标题|数量|各有|分别|读|念)|(?:当前|列表|结果|任务).{0,13}(?:条件|匹配项|只保留|念给|念一遍)|(?:按|依照)(?:最近|时间|工作区|目录)|任务(?:列表|状态|中心|类型)|(?:哪些|多少|几条|哪几|几项|几个|当前|所有|这批|查查|查一下|看看|显示|筛|只看).{0,12}任务|(?:定时|计划|组件|全局|暂停|完成|开启|筛选)的?任务|插件|技能(?:页|栏|列表|分类|中心|里)|MCP|知识库|筛选|搜索框|搜索[词磁]|关键词|搜索结果|分类|最近项目|(?:页面|应用|列表|结果|条目).{0,30}(?:什么|哪个|哪些|几|多少|叫啥)|(?:哪|什么|啥).{0,5}(?:页|界面|应用|列表|分类|模式)|当前页[面签]|在哪一?页|当前(?:的)?(?:结果|选中|选择|应用)/iu
const related = /(?:关着|开着|各自|叫什么|叫什么名字|叫啥|只看|结果|条目|清掉|拿掉|抹掉|搜|查找|筛|过滤|只看|只显示|只留|仅显示|只要|切到|清除|清空|取消筛选|去掉).{0,44}|剩(?:下|余)?(?:了|有)?几[个项条]|(?:列出|念|读|报).{0,12}(?:名称|名字|结果)|(?:已经?|没|未|正在)(?:开[着启]|启用|停用|暂停|运行|完成)|(?:当前|现在|这会儿?|刚才).{0,8}(?:左[边侧]|右[边侧]|底下|底部|下面|有多少[条项]|选的|在哪|看的是)/u
const doc = /标题|正文|单元格|公式|图表|备注|第[一二两三四五六七八九十0-9]+[行列页]|封面|排版成|这页的字|幻灯片|文稿里|文档里|(?:笔记|演示|表格).{0,8}(?:加|换|改|删|写|建|做|查|画|插|筛选)/u
const read = /确认|核实|想问|还是|[?？]|几[个条项种页]|多[少大]|哪些|哪[个一几种里儿页边]|什么|啥|怎么|是不是|是否|没有|吗|呢|没[呀啊]?$|看(?:一下|下|看)|查(?:一下|下|查)|核对|读[一给下]|告诉|说说|数数|数一下|念|列出|能看到|汇报|检查|瞧|瞅|想知道|问一下|确认一下/u
const direct = /请|帮我|麻烦|替我|给我|我想|只要|我要|把|将|让我|先|再|开|调|改|换|切|看|收|合|展|搜|找|查|筛|选|恢复|重置|显示|留|去掉|清|点|列|进|回到|转到|藏|隐藏|关|取消|过滤|报一下/u
const risky = /密码|验证码|私钥|密钥|token|password|api[ _-]?key|支付|转账|购买|删[掉除]?|卸载|(?<!已)安装(?!的|了几)|发送|发给|发群|授权|提交|发布|上传(?!的|过的|来源|文件)|同步到|复制|写入|粘贴|改名|重命名|新建|创建|把.{0,14}发到|启动任务|运行任务|执行任务|恢复运行|全部启用|一键|点击确认|关闭账号/iu
const withheld = /如果|假如|假设|要是|比如|举例|为什么|怎么做|怎么办|应该怎么|怎么才能|教我|算了|算啦|撤[销回]|不想|不要|先不|(?<![分特识区级差])别(?!的)|(?<!是)不是|没让|不许|不用|不需要|不必|缓一缓|等会|先等等|暂时不|打住|口误|听说|有人|同事|[他她你我]说|说让我|让你帮|等我|再说|先放|没同意|没答应|取消刚才|取消上|的时候|[你您]们/u
const compact=(text:string)=>text.normalize('NFKC').replace(/\s+/gu,'').trim()

// A broad review gate for the authenticated speech stream. Neither a
// substring match nor the model can grant write permission.
export function interfaceCandidate(raw:string,mode?:string,allowSimple=false){
  if(visitForPurpose(raw))return false
  if(eraseCurrentInput(raw))return mode==='scheduled'||mode==='integrations'
  const correction=listCorrection(raw)
  if(correction)return correctionApplies(correction,mode)
  const text=interfaceLabels(compact(raw))
  if(!text||text.length>240||(other.test(text)&&!listNoun(raw)))return false
  if (mode==='scheduled'&&(taggedTaskCandidate(raw)||spokenMenuEdits(raw))) return true
  if (visibleListSwitch(raw,mode)) return true
  if(sequenceCandidate(raw))return true
  if(mode==='scheduled'||mode==='integrations'){
    if(mode==='integrations'&&(categorySwitch(raw)||toolPredicate(raw)||verifyComparison(raw)||inventoryReading(raw)))return true
    if (politeBoxReading(raw)||explicitListQuery(raw)) return true
    if(namePredicate(raw,mode)||listEnvelope(raw)||batchCandidate(raw,mode)||rowSlice(raw))return true
    // Classification is not permission. An incomplete compound edit
    // still belongs to the client and must not reach desktop automation.
    try{ if(listLookup(raw)||scopedSearch(raw)||listAction(raw,mode))return true }catch{return true}
  }
  if(layoutProgram(raw)||appearanceRequest(raw)||shellFacts(raw)||usageQuestion(raw)||asksCapabilities(raw)||nativeCandidate(text,mode)||controlCandidate(raw,mode)||analysisCandidate(text,mode))return true
  if(/^(?:先|请你?|给我|再|帮我|把|将){1,5}[左右底](?:边|侧|下|部|手边)?(?:的|那|这|一|整|大|小|块|个){0,5}(?:面板|侧栏|栏|侧屏|抽屉)\p{Script=Han}{2,5}[。！!]?$/u.test(text))return true
  const listQuestion = (mode === 'scheduled' || mode === 'integrations') && rowQuestion(text)
  // A row's title is also a list attribute. Scope that interpretation
  // to a read in the mounted list, never to an editable document.
  if (doc.test(listQuestion ? text.replace(/标题/gu, '') : text) && !/最近项目|项目列表|会话搜索|搜索结果/u.test(text))
    return false
  if (listQuestion) return true
  if(asksPosition(text)&&/项目|结果|列表|任务|插件|技能|会话/u.test(text))return true
  if(/左[边侧].{0,4}会话.{0,8}显示方式|右[边侧].{0,15}页签.{0,4}(?:名[称字]|数量)|(?:底[部下]|[左右][边侧]).{0,12}(?:开合|展开|折叠).{0,4}(?:现状|状态|情况)/u.test(text)&&read.test(text))return true
  if(previousShellFields(text)||shellTheme(text)||shellSequence(text)||panelPhrase(text))return true
  if(/左[边侧]|侧边栏|会话列表/u.test(text)&&/分组|最近使用|目录视图/u.test(text)&&
     /怎么|是不是|是否|现在|哪[种个]|目前|看|核对|确认|切换|改成|换成|调成|模式/u.test(text))return true
  // Optional speech punctuation must not route one reading through the
  // navigation parser and the other through a separate UI planner.
  const route = routedChoice(raw)
  if (route) return true
  const simple=clientCommands(raw,true,{list:'projects'})
  if(simple)return allowSimple&&simple.length===1&&typeof simple[0]!.target!=='string'&&['panel','tab','order'].includes(simple[0]!.target.kind)
  if (route === null) return true
  const strong=/(?:曾经|刚才|之前|刚刚|刚).{0,7}(?:左[边侧]|右[边侧]|底[部下]).{0,8}(?:恢复|复原|展开|收起)/u.test(text)||anatomy.test(text)||lists.test(text)||scope.test(text)||!!protectedInterfaceRead(text)
  // In a bound list, ordinary requests to read titles or compare results
  // should not need to repeat the app's name on every turn.
  if (
    mode &&
    ['scheduled', 'integrations', 'knowledge'].includes(mode) &&
    (/任务|分类|每类|各类|类别|列表|结果|匹配(?:项|的)|条件|插件|技能|总数|名称|名字|文件|条目/u.test(text) ||
      // "These few" binds to the visible collection only. Ask for a
      // projection and let the live bucket classifier confirm the meaning.
      ((mode === 'scheduled' || mode === 'integrations') &&
        /(?:这几[条项]|眼前这些|这批|面前这些|屏幕上这些|这里面|眼下这些)/u.test(text) &&
        /(?:多少|几[个条项]|哪[些几]|叫[什啥]|念给|读出)/u.test(text) &&
        !/(?:只看|只留|仅|搜|筛|改|换|切|设[为成]|把|将|点|清|打开|关掉|删|更新|安装|新建|操作)/u.test(text)) ||
      (mode === 'integrations' && /(?:这[里边]|当前|总共|一共).{0,16}(?:启用|停用|禁用|开着|关着|开关)/u.test(text))) &&
    /念|读|报|数一|看看|说说|几个|几[条项份]|多少[个条项份]?|哪些|什么|哪种|啥|分别|有没有/u.test(text)
  )
    return true
  if(!strong && (mode && !['integrations','scheduled','knowledge'].includes(mode) || !related.test(text)))return false
  return read.test(text)||direct.test(text)
}

// A past report has no command to search again. Check only the first
// verb, so a time inside a query, a title or dictation stays literal.
function describedLookup(text: string) {
  // An ASR final can spell 里 as 已. A status report and a request
  // are then indistinguishable. Do not start a search on that reading.
  if (/^(?:嗯|哦|[，,]){0,3}(?:我(?:们)?|(?:当前|这个|那个)?列表)[，,]?已(?:经)?(?:搜(?:索)?|查找|检索)/u.test(text)) return true
  const verb = /搜(?:索)?|查找/u.exec(text)
  if (!verb || !/^(?:出来了|到了|了|过)/u.test(text.slice(verb.index+verb[0].length))) return false
  const before = text.slice(0,verb.index)
  if (/输入(?!框)|填写|键入|填入|粘贴|[“「《『"‘']|标题|名称|名字|检索词|关键词/u.test(before)) return false
  return /刚才|刚刚|方才|之前|以前|昨天|上回|上次|上周|前几天|早就|我今天|已经|原来|曾经|好像|听说|据说|当时|是不是/u.test(before) ||
    /^(?:嗯|对了|啊|[，,]){0,3}[我他她]们?(?:在|去|把|将|给|先|$)/u.test(before)
}

export function interfaceVeto(raw:string){
  if (/(?:这样|这么|那样)(?:说|讲|表达|描述|下指令)(?:对吗|对不对|行吗|可以吗|准确吗|合适吗)[啊呀呢]?[。.!！?？]*$/u.test(compact(raw))
      && /[左右](?:侧边?|边).{0,14}(?:栏|面板)/u.test(raw)
      && !/输入(?!框)|填写|搜索|检索|键入|粘贴/u.test(raw)) return true
  if (describedLookup(compact(raw))) return true
  // A scoped reset must not absorb a second request to remove records.
  if (/(?:把|将)(?:这些|所有|当前的?|那些|全部)?(?:任务|插件|文件|条目|记录)(?:也|都|全|一并|顺便|给我){0,3}(?:清[空除掉理了]|删[除掉了])/u.test(compact(raw))) return true
  if (verifyComparison(raw)) return false
  if(/^(?:刚才|刚刚|方才|昨天|之前|我听)[\p{Script=Han}]{1,7}(?:说|提到|讲)[，,]?要?(?:把|将|切换|打开|展开|关闭|收起)/u.test(compact(raw)))return true
  const plain = compact(qualifiedInterface(raw) ?? raw)
  const text = plain.includes('类别') && (literalFilter(plain)?.field==='category'||leadingCategorySelection(plain)||
    categoryKeyword(raw)||/^(?:我[在从把将]?)类别(?:里|之中|中|内|这儿|这里)/u.test(plain)) ? plain.replace('类别','分类') : plain.replace(
    /^(?:[你您](?=把|将)|我(?=[把将]?类别))?(?:(?:现在|请你?|麻烦你?|帮我|给我|先|再|把|将|[，,。]){0,8})类别(?=切|[调改换选设]|筛选?[成为](?:技能|插件|应用|MCP))/iu,
    (phrase) => phrase.slice(0, -2) + '分类',
  )
  // Two readers can agree on the visible selector while one also
  // contains a withdrawal or an unsupported change to the rows. Do
  // not truncate that clause to the supported selector.
  if (
    /(?:[，,。！？!?]|算了|还是|又|先|暂时|现在)?不(?:去|切|换|跳|进|选|筛|点|动)(?:了|啦|吧|哦|哈|啊)?[，,。！？!?]*$/u.test(
      text,
    ) ||
    /(?:顺便|接着|再帮我|还要|然后|同时|另外|并且|再|也|，|,)(?:(?:把|将|帮我|给我|替我|它|这个|这俩|这些|全部|所有|一并|都|那几个|他们|它们|相关|的|项目|插件|技能|应用|条目|选项|开关|任务)){0,8}(?:关掉|打开开关|停掉|关上|禁掉|开启开关|停用|禁用|启用|编辑|安装|发布|(?:运行|执行)(?:一下|一次)?(?=[。!！,，]|$))(?!的|了没|没有|状态|情况|数量|占比|比例|(?:和|与|跟|以及)(?:未启用|没启用|停用|启用|禁用)(?:的)?(?:数量|总数|相?差|各[有几]))/u.test(
      text,
    )
  )
    return true
  // Only this verb slot can denote input inside a search field. Keep
  // checking the literal itself. checkedSearch still needs both readings.
  const box = text.includes('写入') && politeBoxReading(raw)
  const riskText = box && box.prefix.endsWith('写入') ? box.term : text
  return (
    !text || text.length > 240 || (other.test(text) && !listNoun(raw)) || withdrawnRequest(text) || (risky.test(riskText)&&!eraseCurrentInput(raw)) || withheld.test(beforeReadback(text))
  )
}

const whichPage = /(?:哪[个一几]?|什么|啥|当前|现在|哪个应用的)(?:应用|页面|界面|模式|功能|页)|(?:看|打开|显示|用(?!的(?:任务|技能|插件))|选中|停|待|切|位于|处在|正在|现在).{0,6}(?:哪儿|哪里|什么|啥|哪[个一页])|在哪|什么位置/u
const left = /左[边侧手]|左栏|左屏|左面|(?<!右)侧边栏/u
const right = /右[边侧手]|右栏|右屏|右面|右窗/u
const bottom = /底[部下边栏]|下方|下面.{0,8}(?:面板|栏|窗口|展开|收起|开着)/u
const order = /会话.{0,9}(?:顺序|排|分|按|最近|时间|工作区|目录|模式|显示)|最近使用|(?:怎么|咋|怎样|如何|什么|哪种).{0,6}(?:排|分组|顺序|方式)|按.{0,4}(?:时间|工作区|目录|最近)|工作区(?:分组|模式|视图)|排序|排列|分组|目录视图/u
const tab = /页签|标签|选项卡|右.{0,10}(?:显示|看的|哪|什么|啥|停|文件|知识库|工作)|(?:显示|打开|选中|看|切换).{0,7}右.{0,7}(?:文件|知识库|工作)/u
const names = /任务名|条目名|项目名|读给|读出|报出|叫|名字|名称|哪些|哪几|各是|念|列出|列一|读一|都有谁|具体是|都有什么|都有啥|分别是|有什么|有啥|是啥|搜出.{0,6}什么/u
const count = /几[个条项份]|总共|剩[下余了]|数量|多少|(?:任务|插件|技能|项目|结果)数|总数|一共|有没|还能看到|还[有剩]|统计|数一/u
const distribution = /状态|暂停|完成|开[着启]|启用|停用|禁用|没开|[开关]的|关[着闭]|运行|生效中|做完|干完|结束|跑完/u
const group = /分类|类别|哪些类|几类|几种|哪几类|每类|各类|分.{0,2}类|栏目|分成|类型|选项|分了|有哪.{0,8}(?:页签|标签|栏)/u
const searchField = /搜索|关键词|关键字|搜的|搜了|搜过|搜出来|查找框|查询词|搜一下|搜下|搜搜|搜一搜/u
const pick = /(?:停在|选的|选择|选中|现在|当前|刚才|正在|还是|筛选|条件|过滤|哪[一几种类]|什么|啥)/u
export function factsFor(text:string,view:InterfaceSnapshot){
  const result=new Set<InterfaceFact>()
  if(/主题|深色|浅色|暗色|明暗/u.test(text))result.add('theme')
  if(order.test(text))result.add('order')
  if(tab.test(text)||/开.{0,4}哪些标签/u.test(text)){
    const multiple=/哪些|几个|所有|哪几个|都有|那几|这几|那些|这些|总共|都叫|其他|还(?:有|开着)|别的/u.test(text)
    if(!multiple||/选中|当前是|哪一个|停在|选的是/u.test(text))result.add('tab')
    if(multiple)result.add('tabs')
  }
  if(bothSides.test(text)){result.add('left');result.add('right')}
  if(left.test(text)&&(!result.has('order')||/展开|收|折叠|开着|隐藏/u.test(text)))result.add('left')
  if(right.test(text)&&(!result.has('tab')||/展开|收|折叠|开着|隐藏/u.test(text)))result.add('right')
  if(bottom.test(text))result.add('bottom')
  if(/(?:当前|现在|这个|哪[个一]?(?:个)?)(?:的)?(?:页面|界面|应用)/u.test(text))result.add('page')
  if(result.size&&!result.has('page'))return [...result]
  if((whichPage.test(text)&&!/名字|名称|叫啥|叫什/u.test(text))||/所在位置/u.test(text))result.add('page')
  const namedGroup=view.surface==='integrations'&&/(?:应用|技能|插件|MCP)(?:那个|这个|的)?(?:分类|类别|分区|栏目)/iu.test(text)
  const facet=namedGroup||/(?:这|那)(?:一?个)?(?:分类|类别|类型|栏目)(?:中|里|下|内)|(?:分类|栏目|类别)(?:里|中|下|内)|(?:任务|条目|结果).{0,5}(?:都有啥|都有什么|哪些|哪几项)|(?:状态|类型)(?:是|为|属于)/u.test(text)
  if(!facet&&group.test(text)&&(/哪些|几[种类个]|多少类|哪几|各|分别|都[有分]|每类|各类|所有分类|全部分类|可以选|能选/u.test(text)))result.add('choices')
  if(/(?:搜索|查找|查询|检索)(?:框|栏|条件|关键词|词)(?:里|还有|和|以及|、|[，,]|结果|是否|有没有|现在|是|$)/u.test(text)&&/状态|类型|分类|筛选/u.test(text))result.add('search')
  if(/搜索框|搜索[词磁]|关键词|搜的|搜了/u.test(text)&&!count.test(text)&&!names.test(text))result.add('search')
  const list=view.facts.count || view.facts.filters
  if(list && !result.has('choices')){
    if(pick.test(text)&&(/任务|状态|开[着启]|筛选|条件|类型|过滤|分类|类别|选中|选择|选的|哪[一几种类]|在哪个/u.test(text)))result.add('filters')
    if(count.test(text))result.add('count')
    if(distribution.test(text)&&(count.test(text)||/各|分别|多少|对比|统计|哪些|分布|情况/u.test(text)))result.add('breakdown')
    const namedStatus=(view.surface==='integrations'||view.surface==='scheduled')&&
       /(?:哪些|哪几个|哪几条|哪几项).{0,24}(?:启用|开着|停用|禁用|关闭|关着|开启|暂停|完成)|(?:启用|停用|禁用|开启|暂停|完成|开着|关着)的.{0,10}(?:哪些|哪几)/u.test(text)
    if(namedStatus||asksPosition(text)||facet&&names.test(text)||/名字|名称|都叫|念.{0,5}(给|一)/u.test(text)||names.test(text)&&!group.test(text)&&!whichPage.test(text))result.add('names')
  }
  return [...result]
}

const reset = /重置|清[空除理掉了]|清一下|抹掉|去掉|撤[掉下了]|恢复|还原|取消|拿掉|关掉|移除|全部显示|显示全部|看全部|不限|不过滤|不筛选/u
const restrictive = /(?:定时任务|任务中心|插件中心)(?:那边|那里|里|页面|中)?(?:去)?[，,]?看(?=.{0,6}(?:全局|组件|开启|暂停|完成|技能|分类|应用|MCP))|(?:范围)?(?:限定|限制)(?:为|在|到)|调整(?:为|成)|(?:仅|光|只|就)(?:想|要|给我|让我|帮我|留|显示|留下|看|保留|要看)|筛(?!选条件|选项|选器|选框)[选一出下到]|过滤[出到]|状态(?:选|用|改|切|调|设|换)|类型(?:选|用|改|切|调|设|换)|显示.{0,7}的任务|调出|挑[出一]|选(?:成|一下|中)|切(?:换)?(?:成|到)|换(?:成|到)|改(?:成|为)|调(?:成|到)|设(?:为|成)/u
const reveal = /调整(?:为|成)|打开|调出|进到?|切[回到换]|换到|转到|(?<!回|收|藏|缩|退)去到?|回到|带我去|点开|切成|选中|展开|跳到|切一下|显示/u
const close = /收[到起一掉]|收回|收收|合[上拢]|折叠|隐藏|藏[起一掉]|关[闭掉上]|缩[小回]|藏起来|叠起来/u
const mutating = /清除(?:这些|那些|全部|所有|选中的)(?:任务|插件|文件|数据|内容)(?!筛选|条件|的筛选)|(?:启动|运行|执行|禁用|停用|启用|暂停)(?:这些|那些|这个|那个|它们?|他们|全部|所有|第[一二三四五六七八九\d])|(?:这些|那些|这个|那个|它们|他们|插件|任务|技能)(?:全|都|统统|全部|全都|通通|先|给我|帮我)*(?:开|关|停|运行|执行|启动|启用|停用|删除|禁用|暂停)(?:一下|了|掉|起来)(?!的|吗|没|有)|(?:把|给|先|请|帮我|替我|所有|全部|都|直接|立刻|现在|重新|开始|赶紧|马上|^)(?:再|都|给我|帮我|先|一下|那个)?(?:停用|启用|禁用|运行|执行|暂停|终止|启动|继续|恢复运行)(?!的|了|中|着|状态|有|和|或|多少|几|跟|以及)|(?:任务|插件|技能).{0,8}(?:停掉|关掉|打开开关|禁用掉|启动一下|跑一下|开起来|暂停一下|继续跑|全关|全开|停了吧)|(?:暂停|执行|停用|启用|继续)(?:这|那|第|全部|所有|一下|一个|任务|插件|技能)/u
const askOnly = /只[读查问]|不用[动改换]|只想知道|想问|请问|怎么|咋排|如何|是否|是不是|有没有|为什么|建议|应该|需要吗|能[做否]到|可不可以只查|有没|会不会|要不要|可以.{0,6}吗|在[哪几]|哪[个几一]|还有|什么|啥|哪些|多[少大]|几[条个项]|吗[呀啊]?[?？]?$/u
const fieldWord = /搜(?:索)?(?:框|条件|词|的|过|了)|查询(?:框|条件)|关键[词字]/u
// A list can reset controls, never erase the records they describe. Check
// both original readings before a compound or single-field plan can drop
// an object. Keep "文件来源筛选" and readbacks after a reset distinct.
const erase = /清(?:空|掉|了|干净|一下|理掉?|除)|抹掉|去掉|删(?:掉|除|了)|移除|重置/gu
const quantity = '(?:(?:全部|所有|选中|当前|这[些批]|那[些批])的?)?'
const subset = '(?:(?:列表|任务列表)(?:里|中)的?)?(?:(?:刚[才刚]?|方才)?(?:已?筛选?|搜(?:索)?)(?:出来?|到)?的)?'
const history = '(?:(?:搜索|检索|查询|任务)(?:历史记录|记录|历史)|历史(?:搜索|查询|记录))'
const results = '(?:(?:搜索|筛选|查询|检索)?结果(?:列表)?|(?:已(?:暂停|开启|完成)的?)?(?:定时|组件|全局)?任务|插件|文件|记录|条目)'
const records = '(?:' + history + '|' + results + ')'
const afterErase = new RegExp('^(?:(?:搜索|检索)[框栏][里中]的?)?' + quantity + subset + quantity + records +
  '(?=$|[。!?、,吧呀呗啊了下]|然后|再|后|的?(?:内容|数据)|以及|[跟和与])','u')
const beforeErase = new RegExp(records + '(?:的?(?:内容|数据))?(?:都|全都?|统统|全部|一并)?(?:给我?|帮我)?$','u')
const historyAndFilter = new RegExp('(?:搜索|检索|筛选|查询).{0,12}(?:和|以及|跟|还有)(?:任务|搜索|历史|查询|检索)?记录|' +
  history + '(?:和|以及|跟|还有)(?:筛选|条件|关键词|搜索框)','u')
export function checkListReset(raw:string) {
  if (raw.length>240 || !/清|抹|删|去掉|移除|重置/u.test(raw)) return
  const body=raw.normalize('NFKC').replace(/\s/gu,'')
  const mixedHistory=historyAndFilter.test(body)
  for (const match of body.matchAll(erase)) {
    const before=body.slice(0,match.index)
    const after=body.slice(match.index+match[0].length)
    // In a tab switch followed by a new lookup, 插件 is the tab.
    // The batch parser still has to verify the switch and both terms.
    const tabLookup=/插件$/u.test(before)&&/^,?(?:再)?搜(?!索?(?:历史|记录|结果))/u.test(after)&&
      (/(?:切换?|换|转)(?:回|到)插件$/u.test(before)||sameLabel(before.slice(-4),'切回插件'))
    if (afterErase.test(after) || mixedHistory ||
        /(?:永久|彻底)$/u.test(before) && /筛选|搜索|任务|插件|文件|记录|结果/u.test(after) ||
        beforeErase.test(before) && !tabLookup && !/^(?:当前|全部|所有)?(?:筛选|过滤|条件|搜索|检索|类型|状态|关键[词字]|排序|来源)/u.test(after))
      throw Error('未删除记录或结果，列表保持原样。如需清空输入，请说「清空搜索框」')
  }
}

// Exclude preserved fields before expanding a collective reset. Voice
// punctuation is optional, so both prefix and suffix qualifications work.
function clearScope(body:string){
  const keys=['status','type','search'] as const
  const fields=(text:string)=>keys.filter(field=>field==='search'?fieldWord.test(text)||/查找|搜索/u.test(text):field==='type'?/类型/u.test(text):/状态/u.test(text))
  const preserve=new Set<typeof keys[number]>()
  const field='(?:任务)?(?:状态|类型|搜索(?:框|词|条件)?|关键词|关键字)'
  const list=field+'(?:(?:和|跟|及|与|还有|、)?'+field+')*(?:的)?(?:筛选(?:条件)?|条件|限制|限定|选择)?'
  const guard='(?:我|给我|帮我|都|也|还|继续|仍然|照样|还是|先)*(?:留[着下]|保留(?:着)?|照旧|不变|不动|保持(?:原样|不变)?)'
  const protectedFields=new RegExp('(?:'+list+guard+'|'+guard+'(?:原来的?|当前的?|现有的?)?'+list+')','gu')
  const target=body.replace(protectedFields,segment=>{
    for(const f of fields(segment))preserve.add(f)
    return ''
  })
  // The batch planner handles complete assignments plus a reset. If it
  // could not bind every clause, never reinterpret a requested selection
  // as another field to clear.
  if (/(?:切换?[到成回]|换[成为到]|改[成为]|筛选?[成为]|限定[为到在]|限制[为到在]|设(?:置)?[为成]|调整?[到成为]|选[到中择]|(?:状态|类型)(?:先|也)?选(?!项)|只[看留]|仅显示|只显示)/u.test(target))
    throw Error('没有确认要设置和要清除的条件，已保留原来的列表')
  // A look-back refers to the retained facet, never a second field
  // requested for deletion ("清掉…，仍然看原来的类型").
  const action=target.split(/[，,]?(?:再|继续|接着|仍然|照常|还是|依旧)(?:用|看|显示|照|按)(?:之前|原来|先前|刚才|原先|当前)(?:的)?/u,1)[0]!
  const named=fields(action)
  // An unresolved selector and a separate erase must never become a
  // blanket reset. In particular a missing 选 can leave just the field
  // and the spoken value before “然后只清掉搜索框”.
  if (named.includes('search') && named.length>1 &&
      /只(?:把|将)?(?:清[空除掉理]|擦掉|抹掉|搜索|查找|检索|关键[词字])|(?:状态|类型).{0,10}(?:暂停|开启|完成|组件任务|全局任务)|(?:状态|类型)(?:里面?|中|[这那]一?栏).{1,16}(?:再|接着|然后|顺便)/u.test(action))
    throw Error('没有确认要设置和要清除的条件，已保留原来的列表')
  const all=/(?:全部|所有|整个|一切)(?:的)?(?:筛选|过滤|条件|限制)|(?:筛选|过滤)(?:条件)?(?:都|全部|全都|统统)|清空全部|恢复默认|(?:恢复|还原|重置)(?:到|为|成)?(?:全部|所有)(?:的)?(?:定时)?任务/u.test(action)
  if(!named.length&&!all&&!/筛选|条件|过滤|全部|恢复|重置|不限/u.test(target))throw Error('请说明想清除哪项条件')
  const result=new Set((all||!named.length?keys:named).filter(f=>!preserve.has(f)))
  if(!result.size||!all&&named.some(f=>preserve.has(f)))throw Error('要清除和要保留的条件有冲突')
  // A local “看全部类型” is not permission to clear status too.
  // A recognizer may lose 选 or split 已暂停 across sentence breaks.
  // The form and batch readers resolve complete assignments earlier.
  if(result.has('status')&&result.has('type')){
    const compact=action.replace(/[\s，,。.、；;！!]/gu,'')
    const qualified=/(?:看|显示)(?:所有|全部)的?(?:任务)?(?:类型|状态)/u.test(compact)
    if(qualified||mentionsTaskOption(compact))
      throw Error('没有分别确认任务状态和类型，已保留当前筛选')
  }
  return result
}
function unique<T extends string>(options:[RegExp,T][],text:string):T|undefined{
  const values=options.filter(([pattern])=>pattern.test(text)).map(([,value])=>value)
  if(values.length>1)throw Error('听到了多个不同选项，请指定一个')
  return values[0]
}
function localPlan(text:string,view:InterfaceSnapshot):InterfacePlan {
  const facts=factsFor(text,view)
  const steps:InterfaceStep[]=[]
  const readOnly={facts,steps}
  if(mutating.test(text))throw Error('可以查看或筛选列表，未改变任何任务和插件的运行状态')
  // Questions about a current state, possibilities or instructions have no
  // write rights. A compound request may ask for the count after filtering.
  const body=spokenQuery(viewDirective(text))
  const polite=/^(?:请问)?(?:你|您)?(?:能不能|可不可以|能否|能|可以|方便)(?:帮我|替我|给我|把)/u.test(body)
  // A polite request for a named category still has an explicit target.
  const tabRequest=/^(?:请你?|麻烦你?|帮我|能不能帮我)(?:切到|切换到|换到|转到)(?:技能|应用|插件|MCP)(?:那个|这个|那一|这一)?(?:分类|页签|栏目|栏)[，,。]?(?:行不|行不行|可以吗|好不好|行吗)[啊呀]?[?？]?$/iu.test(body)
  const namedPanelTab=/^(?:请你?|帮我|给我|先|再|麻烦你?){0,4}(?:切到|切换到|切回|换到|切去|转到)(?:右边|右侧|右手边)(?:的|那|这|一|个|栏|侧屏|屏|面板){0,6}(?:知识库|文件|工作|对话)(?:的)?(?:页签|标签页|选项卡)[，,。]?(?:行不行|行不|可以不|可以吗|好不好|好吗|行吗)[呀啊]?[。?？]?$/u.test(body)
  const imperative=(polite||tabRequest||namedPanelTab?body.replace(/(?:可以|好|行)?吗[呀啊]?[?？]?$/u,'').replace(/[?？]$/u,''):body).replace(/^(?:你|您)?(?:能不能|可不可以|能否)(?:帮我|替我)?/u,'').replace(/(?:吧|呗|可以吗|行吗|好不好|好吗)[?？]?$/u,'')
  const objective=imperative.replace(/(类型|状态|搜索框?|关键词|条件)还有(?=状态|类型|搜索|关键词)/gu,'$1和')
  if(asksPosition(imperative)||askOnly.test(objective)||/[?？]|(?:想知道|看看现在|看看当前|核对|确认一下|告诉我|读出|列出|念一下|是开|开着|开没|有没有|了没|了没有|哪种)/u.test(imperative))return readOnly
  // "搜索结果" names the displayed rows. It is not a request to type,
  // even when speech recognition drops the final question mark.
  const isSearch=/搜(?!索?结果|(?:索)?(?:出来|到|的|过)(?:的|过)?(?:列表|结果|内容|项目|东西))|查找(?!结果)|输入|填入/u.test(body)
  const clearing=reset.test(body)&&/筛选|过滤|搜索|查找|条件|状态|关键词|关键字|类型|不限|默认|全[部显]|列表|结果/u.test(body)
  const changing=restrictive.test(body)||order.test(body)&&/(?:切换?|换|改|调)回(?:按)?(?:最近|时间|工作区|目录)/u.test(body)
  // Past state in a relative clause identifies the panel. Demand an
  // independent action after the subject ("刚才关上的右侧屏再打开").
  const actions=body.replace(/^(?:请你?|帮我|给我|你|把|将|嗯|先|再|[，,])*(?:之前|刚才|原先|刚刚|刚)(?:收起[来了]?|折叠了?|关[上掉]了?|隐藏了?|打开了?|展开了?)的(?=.{0,8}(?:左[边侧]|右[边侧]|底[部下]).{0,16}(?:展开|收起|打开|关闭|折叠|隐藏))/u,'')
  const opening=reveal.test(actions)
  const hiding=close.test(actions)
  if(!isSearch&&!opening&&!clearing&&!changing&&!hiding)return readOnly
  if(clearing&&/恢复|关掉/u.test(body)&&/任务|插件/u.test(body)&&!/筛选|过滤|条件|列表|显示|搜索|默认/u.test(body))throw Error('没有确认筛选条件，保持原状')
  // Resolve named targets before the values in a search term. Never parse
  // query data as a second operation or interpolate it into a selector.
  const query=isSearch&&!clearing?extractQuery(body):undefined
  const controls=query?body.slice(0,body.search(/搜|查找|输入|填入/u)):body
  const preserve=/[，,。]?(左[侧边]|右[侧边]|底[部下])(?:屏|面板|侧栏|栏)?(?:就|先|都)?(?:留着|照旧|保持原样|保持不变|不动)(?:就好|就行|即可|吧|啊|哈)?[。!！]*$/u.exec(controls)
  const targetBody=preserve?controls.slice(0,preserve.index):controls
  const panel=unique([ [left,'left'], [right,'right'], [bottom,'bottom'] ],targetBody)
  // A shared predicate is handled by shellSequence only after it has
  // accounted for every subject. Don't let a panel in a mixed utterance
  // eclipse an unmatched file, external window or second action.
  if(panel && (opening || hiding) &&
     (/还有|以及|一并|一起|同时|顺便|并且|另[外一]|或者|文档|幻灯片|表格|[、和跟与]|接着|然后|全都/u.test(targetBody) ||
      /(?:展开|打开|显示|关闭|收起|折叠|隐藏|关掉|收好|合上)(?:来|一?下|吧|呗|哦|哈)?[，,。]?(?:再|也|还)/u.test(targetBody) ||
      (targetBody.match(/(?:打开|展开|显示|关闭|收起|折叠|隐藏|关掉|收好|合上)(?!的|了的|状态|着|过)/gu)?.length??0)>1 ||
      (targetBody.match(/[左右](?:侧边?|边)栏/gu)?.length??0)>1))
    throw Error('没确认所有操作对象，请逐个说明要调整的面板')
  if(preserve&&(!panel||({left:left,right:right,bottom:bottom}[panel]).test(preserve[1]!)))
    throw Error('没确认需要保留的面板，已保持界面不变')
  const navigate=(go:ViewNavigation)=>steps.push({go})
  const panels=panel&&(anatomy.test(controls)||/[左右][边侧].{0,8}(?:文件|知识库|会话|工作|收|合|关|展)|收.{0,5}[左右][边侧]|右[边侧]/u.test(controls))
  if(panels&&panel==='right'&&!hiding){
    const tabId=unique([[/文件/u,'files'],[/知识库/u,'knowledge'],[/工作(?!区)|对话/u,'work']],controls)
    if(tabId&&(opening||changing))navigate({kind:'tab',tab:tabId})
  }
  if(order.test(controls)&&(changing||/(?:改|换|按|照).{0,7}(?:最近|工作区|目录|时间)/u.test(controls))){
    const target=controls.split(/(?:调整|改|切换?|换|调)(?:成|为|到|回)/u)
    if(target.length>2)throw Error('请一次指定一种会话显示方式')
    const value=unique([[/最近|时间/u,'recent'],[/工作区|目录/u,'workspace']],target.at(-1)!)
    if(value)navigate({kind:'order',recent:value==='recent'})
  }
  if(panels&&order.test(controls)&&!steps.length&&/(?:切|换|改|调整|设[为成]|分组显示)/u.test(controls)&&!hiding)
    throw Error('请明确会话是按最近使用显示，还是按工作区分组')
  if(!steps.length&&panels&&hiding!==opening&&!isSearch&&!clearing)navigate({kind:'panel',panel,open:opening})
  if(steps.length)return {steps,facts:[]}
  if(panels&&opening&&hiding)throw Error('听到了两种不同的面板操作，请明确要展开还是收起')
  const destination=unique([[/定时任务|计划任务|任务中心/u,'scheduled'],[/插件(?:中心|页|管理|列表|界面)?/u,'plugin'],[/知识库/u,'knowledge']],controls)
  const current=destination==='plugin'?'integrations':destination
  if(destination&&current!==view.surface){
    if(!reveal.test(controls)&&!/(?:去|到|在).{0,8}(?:定时任务|插件中心|知识库)(?:里|中|内)/u.test(controls)&&
        !((changing||isSearch)&&/(?:定时任务|插件中心|知识库)(?:里|中|内)/u.test(controls)))throw Error('目标不在当前页面，请先打开对应应用')
    navigate(destination)
  }
  const surface=current??view.surface
  if(surface==='scheduled'){
    // ASR can retain a status while losing the selection verb. Never
    // degrade the whole request into a page-only launch or naked search.
    // Look only before the literal, so searching for 已完成 remains valid.
    if(!changing&&!clearing&&(destination||isSearch)&&/(?:已开启|已暂停|已完成|组件任务|全局任务)/u.test(controls))
      throw Error('听到了任务条件，请明确说「只看」或「点击」哪个标签，未改动列表')
    if(changing&&!clearing){
      const {states,types}=taskFacets(controls)
      if(states.length>1||types.length>1||/或者/u.test(controls))
        throw Error('当前列表只支持单选，请明确要显示的状态或类型')
      const [status]=states
      const [type]=types
      if(status)steps.push({field:'status',value:status})
      if(type)steps.push({field:'type',value:type})
      if(!status&&!type&&(steps.length||isSearch||!optionPhrase(text,view)))throw Error('请说明要看的任务状态或类型')
    }
    if(clearing){
      const scope=clearScope(body)
      if(scope.has('status'))steps.push({field:'status',value:'all'})
      if(scope.has('type'))steps.push({field:'type',value:'all'})
      if(scope.has('search'))steps.push({field:'search',value:''})
    }
  }
  if(surface==='integrations'&&(opening||changing||isSearch)){
    if (clearing && /(?:分类|类别)(?:先|也)?(?:改[成为]|换[成为到]|选(?!项)|切换?[到成回]|筛选?[成为]|调[到成为]|设(?:置)?[成为])/u.test(body))
      throw Error('没有确认要设置和要清除的条件，已保留原来的列表')
    const category=unique([[/技能/u,'skills'],[/应用(?!程序|内|里)/u,'apps'],[/MCP/iu,'mcp'],[/插件(?:页签|标签|分类|这一栏|列表|栏|选项卡)/u,'plugins']],controls)
    if(category)steps.push({field:'category',value:category})
  }
  if(surface==='knowledge'&&(opening||changing||isSearch)){
    const section=unique([[/文件|资料/u,'files'],[/经验|记忆/u,'memory']],controls)
    if(section)steps.push({field:'library',value:section})
  }
  if(surface!=='scheduled'&&clearing&&(fieldWord.test(body)||isSearch)&&!steps.some(s=>'field'in s&&s.field==='search'))steps.push({field:'search',value:''})
  if(isSearch&&!clearing){
    if(!query)throw Error('请说清要查找的关键词')
    steps.push({field:'search',value:query})
  }
  if(destination&&steps.length===1&&'go'in steps[0]!&&changing&&/(?:类别|页签|分类|那栏|那一栏|选项卡|类型|状态|筛选|只看|只留|过滤)/u.test(body))
    throw Error('没确认目标页面里的选项，保持当前页面')
  const summary:InterfaceFact[]=['filters','search','count']
  if(body!==text&&distribution.test(text.slice(body.length)))summary.push('breakdown')
  // Page navigation can start at Home, where no list facts exist yet.
  // Ask the destination to supply the requested names after the switch.
  if(facts.includes('names')||body!==text&&names.test(text.slice(body.length)))summary.push('names')
  if(steps.some(s=>'field'in s))return {steps,facts:summary}
  if(!steps.length&&changing&&!clearing&&!isSearch&&optionPhrase(text,view))
    return {steps,facts:summary,needsOption:true}
  return {steps,facts}
}

// Resolve speech act before looking up action words. Expected states
// occur in questions even when they disagree with the current UI.
// A question about the result of an earlier gesture has no write.
// "显示" can mean either visibility or the selected view. Read both live
// properties of that region instead of relying on a remembered command.
function shellTheme(text:string) {
  return /(?:工作(?:首页|主页|页面)|客户端|奥德[赛塞]|当前界面|这个界面|工作区)(?:上|里|中|当前|现在|用的|使用的|的|页面){0,4}(?:界面)?主题(?:色|名[字称]?)?(?:是|叫|用|什么|啥|哪|怎么|深色|浅色)/u.test(text)
}
export function previousShellFields(raw:string): InterfaceFact[]|undefined {
  const text=interfaceLabels(compact(raw))
  if(text.length>86 || !/(?:刚才|刚刚|上次|之前|前面|方才|刚).{0,26}(?:切|改|调|选|展开|收起|打开|合上|隐藏|显示|关上|折叠|排序|换|设置|操作|分组)/u.test(text))return
  const ending=/(?:完|后|了|过|现在|目前|当前|的).{0,12}(?:怎么样|如何|怎样|咋样|什么|啥|哪[个种样一]|对不对|有没有变化|生效了?吗|变了?吗|对吧|吗|呢)(?:样子?|了|的|呢|呀|啊|来着|模式|状态|方式|排序|显示|[？?。!！]){0,5}$/u
  if(!ending.test(text)||/然后|顺便|再[切换选把展开关收调设]|回到|恢复|不要|先别|搜索|清空|文件名|发送|撤销|删除|内容|消息|幻灯片|引用|[他我你她]说|假设|如果|算了/u.test(text))return
  const fields:InterfaceFact[]=[]
  if(left.test(text)||(/会话/u.test(text)&&order.test(text)))fields.push('left','order')
  if(right.test(text))fields.push('right','tab')
  if(bottom.test(text))fields.push('bottom')
  return fields.length?fields:undefined
}

function observesShell(text:string){
  if(!anatomy.test(text)&&!left.test(text)&&!right.test(text)&&!bottom.test(text))return false
  const first=text.search(/展开|打开|收起|折叠|关闭|显示|隐藏|切换|切到|切回|选中|改成|换到/u)
  const check=text.search(/确认|核实|核对|查看|查查|查一下|查下|看一?下|看看|检查|读出|告诉我|说一下|报一下|想知道|请问|问下/u)
  if(check>=0&&(first<0||check<first))return true
  const head=viewDirective(text)
  return /(?:是|是否|已经|正|还)(?:在|被)?(?:展开|收起|折叠|关闭|显示|打开|隐藏|选中)|还是(?:已经|在)?(?:展开|收起|折叠|关闭|显示|打开|隐藏)|(?:展开|打开|关闭|收起|折叠|隐藏)(?:了|着|起来)?(?:没[有]?|的状态|吗|了吧|对吧)/u.test(head)
}

// A literal in the scope of “不选/不点” cannot be offered to generic
// option matching, even when a later phrase mentions another category.
// The separate replacement path checks two complete readings first.
export function rejectedSelection(text:string){
  const compact=text.replace(/[\s，,。]/gu,'')
  if(cancelsChoice(compact)||directedReselection(compact.toLowerCase()))return true
  if(/^(?:技能|应用|插件|mcp|已暂停|已开启|已完成|全部|文件资料|经验记忆)(?:的?(?:[这那]个)?(?:页签|标签页?|分类|选项卡?|按钮)|[这那]一栏)?(?:哎|诶|爱|啊|嗯)?我?(?:说[错反岔差]了|口误)/iu.test(compact))return true
  return /(?:不|没)(?:想|再|会|有)?(?:去|再)?(?:选[中择回]?|点[击开按]?|切换?[到去回]|换[到回])(?:一下|下)?(?:这[个项]|那[个项])?(?:技能|应用|插件|mcp|已暂停|已开启|已完成|全部|文件资料|经验记忆)/iu.test(text.replace(/[\s，,]/gu,''))
}

export function interfacePlan(text:string,view:InterfaceSnapshot):InterfacePlan{
  checkListReset(text)
  if(rejectedSelection(text)||interfaceVeto(text))throw Error('未确认客户端操作，已跳过')
  const lookup=explicitListQuery(text)
  if(lookup && (view.surface==='scheduled'||view.surface==='integrations')){
    const term=extractQuery(spokenQuery(lookup))
    if(!view.fields.search||!term||!plainListTerm(term)||/点开|清空|删除|重新|改[成为]|查找|检索|取消|打开|密码|算了|暂停一下/u.test(term))
      throw Error('未确认完整的搜索词，已保留当前列表')
    return {steps:[{field:'search',value:term}],facts:['filters','count']}
  }
  // A generic list envelope can hide the only field of a literal reset.
  const resetTarget = searchResetTarget(text)
  if (eraseCurrentInput(text)&&view.surface!=='scheduled'&&view.surface!=='integrations')throw Error('当前不是可清空搜索框的列表')
  if (resetTarget && resetTarget !== 'current' && resetTarget !== view.surface) throw Error('指定的搜索框不在当前页面')
  if (resetTarget && (view.surface === 'scheduled' || view.surface === 'integrations')) {
    if (!view.fields.search) throw Error('当前列表没有可用的搜索框')
    return {steps:[{field:'search',value:''}], facts:['filters','count']}
  }
  if (view.surface==='scheduled' && mismatchedTaskReset(text)) throw Error('指定的筛选条件与选项不匹配，未改动列表')
  const literal=literalListSwitch(text,view.surface)
  if(literal){
    if(!view.fields[literal.field]?.includes(literal.value))throw Error('当前列表没有显示指定的选项，未切换')
    return {steps:[literal],facts:['filters','count']}
  }
  const category = view.surface === 'integrations' && categorySwitch(text)
  if (category) return { steps:[{field:'category',value:category}],facts:['filters','count'] }
  const route=routedChoice(text)
  if(route===null)throw Error('没有确认目标页面中的选项，未切换页面')
  if(route){
    const surface=route.go==='plugin'?'integrations':route.go
    return {steps:view.surface===surface?[route.change]:[{go:route.go},route.change],facts:[]}
  }
  const layout=layoutProgram(text)
  const scoped=panelScope(text)
  if(scoped){
    if(scoped.ambiguous || scoped.scope!==view.surface)throw Error('当前页面与提到的页面不同，未调整面板')
    // Do not let a past-tense statement or unsupported clause reach
    // the permissive one-panel fallback below.
    if(layout?.scope!==scoped.scope)return {steps:[],facts:factsFor(text,view)}
  }
  if(layout)return {steps:layout.actions.map(go=>({go})),facts:[]}
  const observation=shellFacts(text)
  if(observation)return {steps:[],facts:observation}
  const qualified=protectedInterfaceRead(text)
  const body=interfaceLabels(compact(qualifiedInterface(text)??text))
  const past=previousShellFields(text)
  if(past)return {steps:[],facts:past}
  const series=!qualified&&shellSequence(interfaceLabels(compact(text)))
  if(series){
    if(series.conflicts)throw Error('这组操作的目标冲突，请一次指定每个面板的最终状态')
    return {steps:series.targets.map(go=>({go})),facts:series.report?factsFor(interfaceLabels(series.report),view):[]}
  }
  if(incompleteTabChange(interfaceLabels(compact(text))))throw Error('未找到指定的目标页签，请核对右侧页签名称')
  if(observesShell(interfaceLabels(compact(text))))return {steps:[],facts:factsFor(body,view)} as InterfacePlan
  const direct=clientCommands(body,true,{list:'projects'})
  const target=direct?.length===1&&direct[0]!.target
  if(!qualified&&target&&typeof target!=='string'&&(target.kind==='panel'||target.kind==='tab'||target.kind==='order'))return {steps:[{go:target}],facts:[]} as InterfacePlan
  if(qualified)return {steps:[],facts:factsFor(body,view)} as InterfacePlan
  return opensListForCount(text)??listAction(text,view.surface)??localPlan(body,view)
}
