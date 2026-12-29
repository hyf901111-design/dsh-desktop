import { choiceWithReadback } from './choice-sequence'
import { latestBoardField, latestEditOnly, protectedBoardUndo } from './recent-edit'
import { listCorrection } from './list-correction'
import { pairedUsageInspection } from './interface-usage'
import { positionQuestion,resultObservation } from './interface-rows'
import { opensListForCount } from './interface-list-action'
import { guideIntent } from './guide-intent'
import { canvasIntent, pendingCanvasGuard } from './canvas-intent'
import { isolatedOrder,layoutReview,shellFacts, pendingShellRead, shellChanges } from './interface-shell'
import { rowSlice, pendingRowSlice } from './interface-slice-language'
import { sizeRelation } from './interface-board-relation'
import { cornerUndo, namedAddress, literalSizeTarget, propertyLead } from './interface-spatial'
import { explicitSearch, reviewPhrase, splitReadback } from './interface-clauses'
import { taskFacets } from './interface-facets'
import { boardRename,boardFieldCheck,boardRanking,receiptQuestion,boundedTitle,groupUndo } from './interface-board-scope'
import { adjacentLabel, sameLabel, syllables } from './interface-sounds'
import {inventoryReading} from './interface-inventory'
import {listEnvelope, pendingListGuard,finishesListGuard} from './list-envelope'
import { layoutProgram,pendingLayoutGuard,appearanceRequest } from './scene-properties'
import { clearFilteredInput, constrainedFiles } from './interface-batch'
import { knowledgeFormPreview,previousFileCount,undoSortField,retainedSortUndo } from './interface-form'
export { sameLabel } from './interface-sounds'
import { interfaceFields, type InterfaceSnapshot } from '../../shared/command-interface'
import { withdrawnRequest } from '../../shared/spoken-navigation'

// The only exception to the general speech veto is a question with an
// explicit "keep the screen as it is" qualification. An admitted request
// remains read-only even if the second recognizer omits the qualification.
const surface = /已(?:暂停|开启|完成|启用)|看板|画板|画布|卡片|张卡|组件|页签|侧栏|侧屏|边栏|面板|标签页|页面|界面|应用|任务|插件|技能|知识库|文件|结果|筛选|条件|匹配项|排序|当前页|分类|列表|分组|条目|状态|类型|主题|会话|工作区|(?:按|依照).{1,6}(?:时间|最近|分组)/u
const question = /什么|哪[个一几里儿种类页些]|啥|多少|几[条项个类种份]|是否|是不是|有没有|还是|怎么排|怎么分|还[有剩]|[吗呢][呀啊]?[?？]?$|读[给出一下]|念[给一出下]|名字|名称|报(?:一下|一遍|给我|出来)|列出|数量|状态|排序方向/u
const protection = /(?:请|也|就|先)?(?:别|不用|不要|不想)(?:给我)?(?:改动?|动|修改|变动|更改|换|切换?|跳转)(?:(?:当前|现在|刚才|原来|已有|现有|我)的?)?(?:页(?:面|签)?|界面|见面|设置|筛选(?:条件)?|条件|状态|排序|分类|列表|选项|主题|内容|位置|标签页|什么|啥)(?:哈|啊|哦|了|呀|吧)?/u
const danger = /(?<![分差类级特区识个])别(?!的|为)|不要|不许|禁止|先不|没让|如果|要不要|假如|说过|[他她我你]说|转述|有人|同事|算了|等等|等一|稍等|打住|撤回|取消|不对|改主意|先停|密码|验证码|密钥|隐私|付款|支付|转账|发[送给到]|授权|安装|下载|上传(?!的|过的|来源|文件)|保存|提交|复制|粘贴|写入|填入|修改|改成|换到|切换|打开|关闭|点开|点击|展开一下|收起来|清空|删|新建|创建|切到|执行|启动|添加|移动|挪|操作|只看|只显示|只留|筛出(?!来?的)|筛一下|搜一下|输入/u
// Reporting the selected file facets is different from counting files
// *matching* each alternative. Return all live filter values, even when
// the ASR spelling of the alternatives is uncertain. No option is set.
export function fileFilterStatus(raw:string){
  // An alleged sort key in a verification question is a hypothesis.
  // Report the committed ordering, regardless of whether it matches.
  const order = raw.normalize('NFKC').replace(/[\s,。!?]/gu, '')
  if (
    /^(?:请|帮我|麻烦你?|确认一?下|核对一?下|看看?|这边|目前|现在|当前){0,6}(?:(?:文件|资料|列表)(?:列表)?)?(?:是不是|是否|还在|还是|现在还|还)(?:还|在|按|按照){0,3}(?:文件)?(?:时间|更新时间|更新日期|名称|名字|大小|体积)(?:升序|降序|从大到小|从小到大|从新到旧|从旧到新)?(?:排序|排|排列|显示)?(?:着|呢|吗|的|啊|呀|吧|哈){0,3}(?:(?:请|麻烦你?|帮我|给我){0,3}(?:确认|核对|看)一?下)?$/u.test(
      order,
    )
  )
    return true
  const text = raw.replace(/[\s，,。！!]+/gu, '')
  const facet =
    /^(?:请你?|麻烦你?|帮我|给我|看一?下|看看|查一?下|核对一?下|告诉我){0,4}(?:目前|当前|现在)?(?:知识库的?)?(?:文件|文件列表|资料)的?(来源|格式)(?:和|跟|、|以及|与)?(来源|格式)(?:都|现在|目前|当前)?(?:有什么|有哪些|有啥|什么)?(?:限制|条件|筛选|选项)(?:是什么|有啥|是啥|有哪些)?(?:还有|以及|顺便|和|再)?(?:目前|现在|当前)?(?:一共|总共|还剩|还有|有)?(?:多少|几)[份项个条](?:文件|资料)?(?:呢|呀|啊|哦|来着|[?？]){0,2}$/u.exec(
      text,
    )
  if (facet && facet[1] !== facet[2]) return true
  return (
    /^(?:请|帮我|看看|核对一下|查一下|告诉我){0,4}(?:现在|当前|目前)(?:知识库|文件列表|文件|资料)?(?:的)?(?:筛选?的|选[中择]?的|筛选条件|筛选范围|文件来源|格式筛选|来源筛选)(?:是|到底是|算是)?(?:什么|啥|哪种|哪些|哪一项|哪个|(?:手动|会话|文件|上传|生成|全部|所有|收藏|PDF|Excel|Word|PPT|演示|表格|图片)[\p{Script=Han}A-Za-z]{0,10}还是[\p{Script=Han}A-Za-z]{1,12})(?:的|呢|了|呀|啊|吧|吗|嘛|[？?]){0,4}$/iu.test(
      text,
    ) &&
    !/取消|发送|删|执行|说|打开|改|切换|不要|等等|算了|不用|如果|撤销|新建|别|再把|保存|下载|提交|密码|授权/u.test(text)
  )
}
// Resolve anaphora from the verified edit, independent of selection.
// Keep the identifying field ("renamed") separate from the property
// requested now ("size"). This grammar cannot authorize a mutation.
export function recentCardQuestion(text:string){
  if (text.length > 76) return
  // The name is always included with a size readout. Consume a
  // coordinated name question only on an explicit receipt.
  text = text
    .replace(
      /((?:更名|改名|重命名|改过名|改(?:了|过)?(?:标题|名称|名字))的[那这]一?[张个块](?:组件|卡片|卡块|卡)?)(?:它|他|的|现在|当前|目前)*(?:叫什么(?:名字)?|叫啥(?:名字)?|标题是啥|名字是什么)[?？]*(?:还有|和|以及|跟|它|它的|再问下|以及它的){0,3}(?=(?:宽度?|高度?|尺寸|宽高|大小))/u,
      '$1',
    )
    .replace(/([张个块])卡(?!片|块|号|余额|券)/u, '$1卡片')
  // A spoken action in a relative clause is a read-only reference to
  // a past receipt. A near sound must still pass the entire question.
  text = text.replace(
    /^((?:刚(?:刚|才)?|上次|上一步))(\p{Script=Han}{2})(?=的?[那这]一?[张个块])/u,
    (whole, time, action) => (adjacentLabel('更名', action) ? time + '更名' : whole),
  )
  const query =
    /^(?:我|帮我|替我|给我|麻烦你?|请你?|看[看下]|看一下|确认一?下|核对一?下){0,5}(?:刚(?:刚|才)?|上次|上一步)(?:我|你|帮我|给我|已经|才|被){0,3}(更名|改名|重命名|改过名|改(?:过|了)?(?:标题|名称|名字|宽度?|高度?)|调整?(?:过|了)?(?:宽度?|高度?)|编辑|调整|修改|改)(?:的|好|完|过|了){0,3}(?:那|这)一?[张个块](?:组件|卡片|卡块)?(?:你|请|帮我|给我|核对(?:一下|下)?|看[看下]|看一下|检查(?:一下|下)?|确认(?:一下|下)?|查一下|[它他]|的|现在|目前|当前){0,6}(宽度?|高度?|宽高|尺寸|大小|标题|名称|名字)(?:现在|是不是|是|有|改得|改的)?(?:对不对|正确吗|没错吧|是多少|多少|多大|多高|多宽|叫什么|是什么|怎么样|合适吗|核对一下|[？?])(?:呢|吧|呀|哦|呗|哈|啊|[？?]){0,3}$/u.exec(
      text,
    )
  if (!query) return
  const field = /名|标题/u.test(query[1]!)
    ? '标题'
    : /高/u.test(query[1]!)
      ? '高度'
      : /宽/u.test(query[1]!)
        ? '宽度'
        : ''
  return '刚才修改' + field + '的那张卡片的' + query[2] + '是多少'
}

// During streaming a control noun is often split across the pause.
// Remember the restriction as read-only, even if the decoder corrects
// a syllable earlier in the question. A partial is never an instruction.
export function guardedListInspection(raw:string, partial=false){
  const text=raw.replace(/[\s，,。？！!?]/gu,'')
  if (text.length>120) return
  const clause=/(?:只|就|仅)(?:看看?|核对|查查?|了解|数数?)(?:一?下|一眼)?(?:就行|就好)?(?:先|也)?(?:别|不用|不要)(?:(?:去|帮我)?(?:碰|点|动|调整|修改|改动)(?:这些?|那些?|任何|所有)?(.*))?$/u.exec(text)
  if(!clause)return
  const control=(clause[1]??'').replace(/[了啊哈哦呀吧]$/u,'')
  if(!['开关','按钮','控件','选项','设置','筛选条件','筛选器'].some(item=>partial?item.startsWith(control):item===control))return
  const head=text.slice(0,clause.index)
  if(surface.test(head)&&question.test(head)&&!danger.test(head)&&!withdrawnRequest(head))return head
}

export function protectedInterfaceRead(raw:string,partial=false):string|undefined {
  const correction=listCorrection(raw)
  if(correction?.kind==='count')return correction.text
  const records=inventoryReading(raw)
  if(records&&records.query.kind!=='task')return '核对插件分类的启用状态'
  if (opensListForCount(raw)) return // explicit navigation with a closed readback
  if (layoutReview(raw) || shellFacts(raw)) return '查询当前界面的显示状态'
  const observation = resultObservation(raw)
  if (observation) return observation
  if (positionQuestion(raw)) return raw.trim()
  // Seed can segment one spoken qualifier into several fragments. This
  // normalization is limited to a read-only question, never literal input.
  const text = raw.replace(/[\s，,。！!]+/gu, '')
  if (text.length > 240) return
  const recent = receiptQuestion(text) ?? boardFieldCheck(text) ?? recentCardQuestion(text)
  if (recent) return recent
  if (boardRanking(text)) return text
  if (/知识库|文件|资料|会话生成|手动|PDF|Excel|Word|PPT/iu.test(text) && fileFilterStatus(text))
    return '当前文件列表的筛选条件是什么'
  const prior = previousFileCount(text)
  if (prior) return prior
  // Scope “tell me” to a question. Never grant write authority because
  // speech-to-text interpreted an address as reported speech or vice versa.
  // A request to inspect counts / names with a no-touch constraint
  // cannot be sent to a field editor. Strip only the whole trailing
  // constraint; any actual mutation, withdrawal or quoted speech wins.
  const protectedList = guardedListInspection(text,partial)
  if(protectedList)return protectedList
  if (
    /(?:启用|禁用|停用|开着|关着)/u.test(text) &&
    /(?:相差|差几|差多少|哪[边种类个](?:最|更)?[多少])/u.test(text) &&
    /^(?:现在|当前|这里|这[页夜边]|这个|刚才的|已启用|启用|未启用|插件|技能|MCP|应用)/iu.test(text) &&
    !/设置|点击|开关切|停掉|禁掉|关掉|打开|停用它|启用它|把|切到|执行|然后|并且|改|安装|搜/u.test(text) &&
    !danger.test(text) &&
    !withdrawnRequest(text)
  )
    return text
  const inspection = text
    .replace(/((?:卡片|组件|看板|张卡).{0,38}?)会不会(?=有?(?:重叠|遮挡|叠在|盖住))/u, '$1是否')
    .replace(
      /((?:卡片|组件|看板|列表|面板|条目|任务|工具).{0,28}?(?:状态|结果|尺寸|位置|类型|数量|设置))对不对(?=有没有|是否|还有|[?？]?$)/u,
      '$1是否正确',
    )
    .replace(
      /^(?=.{0,66}(?:能编辑|可编辑|可写|锁住|锁定|只读|能改))((?:请|帮我|想|查查|看[看下]|看一下|问一下|核对|确认|现在|我){1,6})同事分享(?:给我|过来|来)?的(?=(?:那个|这个)?(?:研究)?看板)/u,
      '$1',
    )
    .replace(
      /((?:念|读|报)(?:一下|一遍|出来)?)我?(?:核对|和对|确认|检查)(?:一下|下)?(?:改名|标题|名称)(?:对不对|对了没|是否正确)[呀啊哈]?[?？]?$/u,
      '$1核对标题',
    )
    .replace(
      /^(?:请|先)?(?:不用|不要|别)(?:点开|打开|展开|进去)(?:这(?:个|条)|任何|那个)?(?:任务|文件|项目|页面|详情|条目|插件|技能)(?:详情)?(?=.{0,42}(?:名字|名称|状态|几条|多少|第[一二三四五六\d]))/u,
      '',
    )
    .replace(/(?:刚才|之前|刚刚)?(?:搜索|筛选)(?:完|之后|后)(?:的)?(?=排在|列表|结果|第|中|里)/gu, '当前结果')
    .replace(
      /^(?:先|请)?(?:别|不要|不用)(?:乱)?(?:改动?|动|换|操作)[呀啊哈哦]?(?=(?:只|就|告诉|帮我|跟我|给我|替我|我只|我想|我就))/u,
      '',
    )
    .replace(/(?:给我|跟我|帮我|替我)说(?:下|一下|说)/gu, '报一下')
    // Right-dislocated requests to read a figure, never “你说过…” or a
    // prefix for a subsequent action. The read-only checks below still run.
    .replace(
      /((?:多少(?:[个项份条张页]|字节)?|几[个项条份成张页]|什么|啥|哪些|名称|名字|比例|占比)(?:插件|文件|技能|任务|条目|结果|卡片|文档|资料)?)[呢呀啊]?你说(?:下|一下|说)(?:呗|吧|哈|呀|啊)?[?？]?$/u,
      '$1报一下',
    )
    .replace(/(?<=(?:个|条|项|份|张)(?:的)?)他(?=叫(?:什么|啥)|的?(?:名字|状态|名称))/gu, '它')
    .replace(
      /^((?:研究)?(?:画布|看板|画板|卡片|列表|页面|屏幕|界面|筛选|分类|排序|内容|条件))(?:先|请)?(?:别|不要|不用)(?:乱)?(?:改动?|动|变化?|碰)[啊呀哈哦]?/u,
      '$1',
    )
    .replace(/((?:念|读)(?:一下|一遍|给)?)(?:我听听?|给我听听?)/gu, '读出')
    .replace(/(?<!不)对不对(?=.{0,12}(?:或|还有|以及)|[呀啊哈]?[?？]?$)/gu, '是否正确')
    .replace(
      /(?:页面|界面|筛选|列表|条件|屏幕|窗口)?(?:请|也|就|先)?(?:别乱(?:动|改|碰)|别动(?:它们?|他们?|这些)|(?:就|只)(?:看看|查查|问问|看一下)(?:先)?(?:不|别|不要|不用)(?:操作|动它们?|动手))(?:啊|了|呀|哈)?[?？]?$/u,
      '',
    )
    .replace(/(没(?:有)?|未)打开的/gu, '$1启用的')
    .replace(/(?:有没[有]?|是否)打开/gu, '是否开着')
  // A phonetic page or tab label is useful only inside a trailing
  // keep-unchanged clause. Never pass the repair to the edit parser.
  const hold = inspection.replace(
    /((?:别|不用|不要)(?:切换?|换|跳转))(\p{Script=Han}{1,2}?)(?=(?:哈|啊|哦|了|呀|吧)?[?？]?$)/u,
    (all: string, verb: string, label: string) => {
      const role = ['页', '页签', '页面'].find((name) => sameLabel(verb + name, verb + label))
      return role ? verb + role : all
    },
  )
  const body = hold
    .replace(protection, '')
    .replace(/(?:可|请|先|你)?(?:别|不用|不要)(?:给我)?(?:切换|改动?|更改|移动)(?:了|咯|哦|哈|啊|呀|下)?[?？]?$/u, '')
  // Normalizing "对不对" by itself is not a keep-unchanged clause.
  // With an explicit edit, both complete directives still have to agree.
  if (body === inspection && body !== text && checkedAction(raw)) return
  if (body === inspection && body !== text && body === text.replace(/[念读]给我听$/u,'读出') &&
      choiceWithReadback(raw)) return
  if (body !== text && surface.test(body) && question.test(body) && !danger.test(body) && !withdrawnRequest(body))
    return body
  // An explicit comparison can end with a prohibition to switch the
  // current display. Keep this strictly read-only, even with a truncated
  // final particle. Do not reclassify any other negative instruction.
  const comparison =
    /^(.{1,64}(?:还是|或是|或者).{1,22}?)(?:可|请|你|就)?(?:别|不要|不用)(?:给我)?(?:切换|更改|改动)(?:[^\p{P}\s])?[?？]?$/u.exec(
      text,
    )
  if (comparison && !withdrawnRequest(text) && surface.test(comparison[1]!) && !danger.test(comparison[1]!))
    return comparison[1]!
  if (!partial) return
  // Buffer an unfinished protective suffix locally. A retraction or an
  // incomplete final never consumes the held audio.
  const prefix = text.replace(
    /(?:先)?(?:别|不要|不用)(?:给我?)?(?:改动?|动|修改|换|切换?)?[页界见设筛状排分列标]?[，。！？,?!]?$/u,
    '',
  )
  if (
    prefix !== text &&
    surface.test(prefix) &&
    question.test(prefix) &&
    !danger.test(prefix) &&
    !withdrawnRequest(prefix)
  )
    return prefix
}

// Recognise a fully scoped reset plus an independent preservation clause.
// Both clauses must be consumed, and the field being preserved cannot be
// the one being cleared. Other denials remain subject to the normal veto.
const fields='(?:任务)?(?:状态|类型|分类|类别|排序|格式(?:(?:和|及|跟)?来源)?|来源(?:(?:和|及|跟)?格式)?|其他条件|其它条件|其他筛选|其他选项|别的条件|其余条件|搜索(?:框|栏|词)?|关键[字词]|页面|页签)'
const current='(?:(?:现在|当前|原来|刚才|已有|之前|现有)(?:的|这[个种项]|这样)?)?'
const deny='(?:别|不要|不用)(?:给我)?(?:改动?|动|碰|换|切换?|修改|变化?)'
const guard='(?:请|也|先)?(?:'+deny+current+fields+'|'+current+fields+'(?:都|先|也|就)?(?:(?:保持|维持)'+current+'(?:原样|不变|照旧)?)?'+deny+')(?:哈|哦|呀|啊|了)?'
const preserveClause=new RegExp('^(?:'+guard+')|(?:'+guard+')$','u')
const target='(?:搜索(?:框|栏|条件|词)?(?:里|中)?(?:的)?(?:关键[词字]|内容|词|文字)?|关键[字词]|(?:任务)?(?:状态|类型)(?:的)?(?:选择|筛选|条件)?)'
const clearVerb='(?:清[空除掉理了]|重置|去掉|拿掉|抹掉|删掉|删除)'
const clearRequest=new RegExp('^(?:嗯|哎|唉|劳驾|麻烦你?|顺手|顺便|那个?|请|帮我|给我|替我|就|只|把|将|先|再|这个|当前|现在|之前|刚才|的)*(?:('+target+')(?:给我|帮我)?'+clearVerb+'|'+clearVerb+'(?:这个|现在的|当前的)?('+target+'))(?:哈|呀|吧|哦|呗|就行)?$','u')
function singleClear(body:string){
  if(withdrawnRequest(body))return
  const match=clearRequest.exec(body.replace(/[，,。!！.、]/gu,'').replace(/(?:搜(?:索)?|收)(?:过)?的(?:这|那)?个?(?=关键[字词])/u,''))
  if(!match)return
  const action=match[1]??match[2]!
  if(/删/u.test(body)&&!/(?:关键[字词]|搜索内容|搜索(?:词|框|栏)(?:里的?(?:内容|关键[字词]))?)$/u.test(action))return
  return action.includes('状态')?'状态':action.includes('类型')?'类型':'搜索词'
}
export function clearOnly(text:string){
  const raw=text.replace(/[\s，,。!！.、]/gu,'')
    .replace(/(搜索\p{Script=Han}{3}的)(?=(?:文字|关键[字词]|内容)(?:给我)?(?:清|删|去掉|拿掉|抹掉))/gu,
      words=>sameLabel(words,'搜索框里输的')||sameLabel(words,'搜索框里填的')?'搜索框里的':words)
    .replace(/搜索框里(?:输入|填入)的(?=内容|文字)/gu,'搜索框里的')
    .replace(/(\p{Script=Han}{2})(?=别动|别改|不要换|不用动)/gu,word=>sameLabel(word,'页签')?'页签':word)
  if(raw.length>120)return
  // Require a named search input and an unambiguous clearing action.
  // Never let its object ("里面那些字") become the next query literal.
  if(/^(?:(?:请你?|麻烦你?|劳驾|帮我|替我|给我|先|就|再|然后|接着|现在|当前|立刻|你|我|把|将){0,7})(?:搜索|检索|查找)(?:框|栏)(?:里面?|中|内)(?:的|(?:输入|填入|填|输)的|[这那]些)?(?:文字|关键[字词]|内容|字)(?:全都|都|给我|帮我)?(?:清干净|清掉|清了|清空|清除|抹掉)(?:一下|下)?(?:吧|呗|啊|就好|就行)?$/u.test(raw))
    return '清空搜索词'
  const protectedPart=preserveClause.exec(raw)?.[0]
  if(!protectedPart)return singleClear(raw)==='搜索词'?'清空搜索词':undefined
  const field=singleClear(raw.replace(protectedPart,''))
  if(!field||protectedPart.includes(field)||field==='搜索词'&&/搜索|关键[字词]/u.test(protectedPart))return
  return '清空'+field
}

// This is an exclusion of the complementary set in a positive filter, not
// permission to drop arbitrary negations or to undo a document operation.
// A bare "don't touch" after a filter edit may introduce a protected
// field or withdraw the request. Reverting to the affirmative alone
// must never revive it. Require the complete boundary in the final.
const compactBoundary=(s:string)=>s.replace(/[\s，,。!！]/gu,'')
// A bare second axis can introduce either "宽度保留" or "宽度调到…".
// Once any preservation word has arrived, an ASR rollback must not
// unlock the latter. Keep the first such syllable through the final.
export function extendViewGuard(prefix: string | undefined, raw: string) {
  if (!prefix) return unfinishedViewGuard(raw)
  if (!/[宽高]度也?$/u.test(prefix)) return prefix
  const text = compactBoundary(raw)
  if (!text.startsWith(prefix)) return prefix
  const protect = /^(?:也|都|可|就|给我){0,2}(?:别|不|保|留|无)/u.exec(text.slice(prefix.length))
  return protect ? prefix + protect[0] : prefix
}

function completeSecondAxis(prefix: string, raw: string) {
  if (raw.length > 100 || !/[宽高]度也?$/u.test(prefix) ||
      /[0-9零一二两三四五六七八九十百千][\s,，。]+[0-9零一二两三四五六七八九十百千]/u.test(raw)) return false
  const pair = /^(.{2,72}?(?:卡片|组件)的?)([宽高])度?(?:设(?:置)?|改|调整?)(?:成|为|到)[0-9一二两三四五六七八九十百千零]{1,8}(?:像素)?([宽高])度也?$/u.exec(prefix)
  if (!pair || pair[2] === pair[3]) return false
  const subject = pair[1]!.replace(propertyLead,'')
  if (!/^(?:请你?|麻烦你?|帮我|给我|把|将|先){0,5}(?:当前|现在选中|选中|[左右][上下]角?)的?(?:这|那)?一?[张个块]?(?:卡片|组件)的?$/u.test(subject)) {
    const title = namedAddress.exec(subject)?.[2] ?? literalSizeTarget(subject)?.[2]
    if (!title || !/^[\p{L}\d]{2,32}$/u.test(title) ||
        /不|别|改|停|撤|取消|保留|算了|如果|说|假设|其他|发送|删除|然后|密码|账号|支付|口令|查|输入|确认|之前|刚才|能否|怎么|不要|卡片|组件/u.test(title)) return false
  }
  return /^也?(?:设(?:置)?|改|调整?)(?:成|为|到)[0-9一二两三四五六七八九十百千零]{1,8}(?:像素)?(?:吧|哈|呗|呀|啊|就好|就行)?$/u.test(compactBoundary(raw).slice(prefix.length))
}

export function unfinishedViewGuard(raw:string) {
  if (raw.length > 128) return
  const text = compactBoundary(raw)
  if(pendingLayoutGuard(text)||pendingListGuard(text))return text
  if (/你说(?:一)?$/u.test(text) && protectedInterfaceRead(text + '下'))
    return text.slice(0, text.lastIndexOf('你说') + 2)
  // In a request to point, a provisional 说过 may end inside a word.
  // Keep the unapproved audio local. A quote, a withdrawal, or loss
  // of this prefix in the final cannot be reinterpreted as an action.
  if (/说过$/u.test(text) && guideIntent(text.slice(0, -2)) === 'locate') return text
  const edge=/^(.+?)(?:别(?:的(?:都)?别?)?|其他都别|其余都别|其它都别)$/u.exec(text)
  if(edge&&isolatedOrder(edge[1]!+'别的都别动'))return text
  const canvas = pendingCanvasGuard(text)
  if (canvas) return canvas
  // A rollback from “别…” to the bare undo may have dropped a veto.
  // Keep the boundary until the complementary set is fully specified.
  const exclude = /^(.{5,76}?)(别)(?:的(?:修改|改动|内容)?(?:全都?|都|全部)?(?:保|不)?)?$/u.exec(text)
  if (exclude && cornerUndo(exclude[1]!)) return exclude[1]! + exclude[2]!
  const match =
    /^(.{3,76}?)(别[改碰动]|不要动|不改|不用动)(?:原|原来|之|之前|现|当|现在|当前)?的?(?:格[式]?|来[源]?|分[类]?|排[序]?|状[态]?|类[型]?|搜[索]?词?){0,2}$/u.exec(
      text,
    )
  if (match && (clearOnly(match[1]!) || knowledgeFormPreview(match[1]!) || orderedFiles(match[1]!)))
    return match[1]! + match[2]!
}
export function completedViewGuard(prefix:string,raw:string){
  const text=compactBoundary(raw)
  if(finishesListGuard(prefix,raw))return true
  if (text.length <= prefix.length) return false
  if(pendingLayoutGuard(prefix))return text.startsWith(prefix)&&!!layoutProgram(text)?.keep.length
  if (prefix.endsWith('说过')) return text.startsWith(prefix) && guideIntent(raw) === 'locate'
  if (text.startsWith(prefix)) return !!(qualifiedInterface(raw) || canvasIntent(raw) || completeSecondAxis(prefix, raw))
  if (/[宽高]度也?$/u.test(prefix)) {
    const withCorner = prefix.replace(/([左右][上下])(?=卡片|组件)/u, '$1角')
    if (text.startsWith(withCorner) && completeSecondAxis(withCorner, raw)) return true
  }
  // A revision of the provisional *name* is not a change to a restriction.
  // Re-parse the two complete requests. Require identical context on both
  // sides of one homophonic literal, including every guard syllable. Neither
  // spelling here is a choice or permission to bypass the two final readings.
  const live = canvasIntent(text)
  if (live?.op !== 'rename' || !pendingCanvasGuard(prefix)) return false
  const candidate = prefix + text.slice(prefix.length)
  const old = canvasIntent(candidate)
  if (old?.op !== 'rename' || !sameLabel(old.value, live.value) || old.value === live.value) return false
  const pos = candidate.lastIndexOf(old.value)
  return (
    pos >= 0 &&
    pos + old.value.length <= prefix.length &&
    candidate.slice(0, pos) + live.value + candidate.slice(pos + old.value.length) === text
  )
}

// Local partials often retract a syllable (e.g. after “别的格式”).
// This predicate may hold a stream, never start one or release buffered PCM.
export function pendingViewQualifier(text:string){
  const words=text.replace(/[\s，,]/gu,'')
  if(words.length>120)return false
  // A qualifier can finish several partials after the requested action.
  // Keep the unconfirmed audio in memory, never accept a partial as a
  // command. Require a bounded, already identifiable action or read.
  const stem=words.replace(/[。！!]/gu,'')
  if (pendingRowSlice(stem) || unfinishedViewGuard(stem)) return true
  // A question mark can arrive while the speaker is still listing fields.
  // A completion here holds frames locally. Only the real final wording
  // is admitted, and can only read the verified edit receipt.
  if (/[?？]/u.test(stem) && /刚才|刚刚|上次|上一步/u.test(stem) &&
      ['宽度是多少','高度是多少','度是多少','是多少','多少','少','大'].some(end=>recentCardQuestion(stem+end)))
    return true
  if(/撤[销回消掉]|还原/u.test(stem)&&/(?:操|调|改|修|动|其他|其余|其|保|留下?)$/u.test(stem)&&
      ['作','整','动','改','留','他保留','保留','留其他','其他'].some(end=>cornerUndo(stem+end)))return true
  // Protect the recording across any syllable of a preservation clause.
  // Test the *head* against an existing, complete role, never substitute
  // the suggested completion into the command or send audio on its basis.
  const scope =
    /^(.{3,80}?)(?:(?:其[他余它]|别的)的?(?:卡片?|组[件]?|内[容]?|限[制]?|地[方]?|设[置]?|尺[寸]?|部[分]?|字[段]?|条[件]?)?(?:先|都|也|一律)?(?:别|不|不用|不要|保持|保持不)?)$/u.exec(
      stem,
    )
  if (scope) {
    const base = scope[1]!
    if (clearOnly(base) || knowledgeFormPreview(base) || orderedFiles(base) || boundedTitle(base + '，其余不变'))
      return true
  }
  // A second read-only predicate may end with the first half of "会不会".
  // Only defer it after a fully formed read of a verified edit.
  const condition =
    /^(.+?)(?:会不|会不会|有没有|是否会)(?:[跟和与有压到重叠遮盖挡住其他别的旁边相邻卡片组件了没吗啊呀]{0,15})$/u.exec(
      stem,
    )
  if (condition && receiptQuestion(condition[1]!)) return true
  if (pendingShellRead(words)) return true
  if (/[左右底]/u.test(stem) && stem.length < 86) {
    if (
      /(?:别的|其他|其余|其它)(?:都)?别?$/u.test(stem) &&
      (isolatedOrder(stem + '动') || isolatedOrder(stem + '别动'))
    )
      return true
    if (/别$/u.test(stem) && isolatedOrder(stem + '的都别动')) return true
    if (/(?:刚才|刚刚|上一步)/u.test(stem) && layoutReview(stem + '对不对')) return true
  }
  if(stem.endsWith('对不')&&protectedInterfaceRead(stem+'对'))return true
  // A second state question can start mid-syllable. Keep the audio
  // private until the read is complete. A cancelled command never resumes.
  if(/对不对有没?$/u.test(stem) && protectedInterfaceRead(stem.replace(/有没?$/u,'有没有')))return true
  if(/^(?:请你?|帮我|再|先){0,4}(?:确认|检查|核对|看[看下]).{0,20}(?:[左右][上下]|卡片|组件|看板|画布).{0,48}是不是选$/u.test(stem)){
    const head=stem.slice(0,-4)
    if(!withdrawnRequest(head)&&!danger.test(head))return true
  }
  // An action followed by an unfinished inspection is neither a
  // withdrawal nor permission to execute. Only defer the stream decision
  // for suffixes that can still complete a valid, grounded review.
  if(/(?:核对|确认|看看|检查|状态|设置)(?:下|一下)?(?:是|是不|对不|选中|有没有|有没有选|没问)?$/u.test(stem)&&
      !withdrawnRequest(stem)&&['结果','是不是正确','对'].some(end=>checkedAction(stem+end)))return true
  const tabTail=/^(.{3,40}?(?:页签|叶签|标签页?|选项卡)(?:就行|就好)?)(别|不要|不用)(.{0,15})$/u.exec(stem)
  if(tabTail){
    if(sideTabOnly(stem.replace('叶签','页签')))return true
    const name=/(知识库|工作|文件)(?:那个|这个)?(?:页签|叶签|标签页?|选项卡)(?:就行|就好)?$/u.exec(tabTail[1]!)?.[1]
    if(name&&sideTabOnly(tabTail[1]!.replace('叶签','页签')+'别打开'+name)){
      if(/^(?:跳|跳[到去]|打开?|切到?|换到?|进入?)(?:啥|什么)?(?:完|完整的?|整|整个)?(?:应|界|页|主|模)?$/u.test(tabTail[3]!))return true
      for(const verb of ['打开','切到','换到','跳到','跳去','进入']){
        for(const qualifier of ['','整个','完整','完整的','全部','全部的']){
          const tail=verb+qualifier+name
          if(tail.startsWith(tabTail[3]!)||tabTail[3]!.startsWith(tail)&&
             /^(?:模|应|界|页|主)$/u.test(tabTail[3]!.slice(tail.length)))return true
        }
      }
    }
  }
  // A trailing negative can qualify an explicit field edit. Keep it
  // private only while the remainder can still complete that constraint.
  if (/(?:别的|其[他它](?:的|条件|筛选|设置|内容|字段)?|剩下的)(?:都|先|保持)?不$/u.test(words) &&
      (knowledgeFormPreview(words+'变') || undoTarget(words+'动'))) return true
  // A field limit, named undo or initial "leave this screen alone" can
  // span several recognition frames. Only buffer audio here. The final
  // must independently resolve the exact operation and both transcripts.
  const limit=/^(.{2,75}?)(?:其[他它余]?|别的?)(?:的|部分|地方|内容)?(?:都)?(?:不|不用|不用改|别|不要|保持|保持原)?$/u.exec(words)
  if(limit && boardMeasurement(limit[1]!))return true
  if(/^(?:请你?|帮我|把|先|再|麻烦你?){0,4}撤[销消回掉](?:刚才|上一步|上次)(?:的)?[左右][上下]?(?:角)?(?:那张)?(?:卡片|组件)?的?(?:更名?|改名?|标题?|宽度?|高度?)?(?:看[看下]?|确认|核对|读出)?(?:标题?|名称?|尺寸?|宽度?|高度?)?(?:回去?|恢复了?|还原了?)?$/u.test(stem))return true
  if(/^(?:请你?|麻烦你?|帮我|替我|我想|先|把|给我|就){0,4}撤[回消销掉](?:一下)?(?:上|上一|上[次步轮]|上一[次步轮]|刚|刚才|刚刚)?[的那次步给对把看板上画布卡片组件修改更调整换名字名称标题宽度高度一操作变文件知识库排序]{0,24}$/u.test(words))return true
  const heading=/^((?:研究)?(?:画布|看板|画板|卡片|列表|页面|屏幕|界面|筛选|分类|排序|内容|条件))(?:先|请)?(?:别|不要|不用)(?:乱)?(?:改动?|动|变化?|碰)?[啊呀哈哦]?(.*)$/u.exec(words)
  if(heading&&!withdrawnRequest(heading[2]!)&&!danger.test(heading[2]!))return true
  // Hold an unfinished complement only after a complete, bounded
  // question or request. A retraction still invalidates the whole stream.
  const inspection=/^(.{2,88}?)(?:先)?(?:别乱|别动[它他这]|(?:就|只)(?:看看|查查|问问|看一下)先?不操?)$/u.exec(words)
  // Reuse the read-only gate for e.g. the state of an unopened item.
  // This can hold an incomplete stream but cannot start or commit one.
  if(inspection && stem.endsWith('别乱') && protectedInterfaceRead(stem+'动'))return true
  if(inspection&&surface.test(inspection[1]!)&&question.test(inspection[1]!)&&
      !withdrawnRequest(inspection[1]!)&&!danger.test(inspection[1]!))return true
  // The recognizer can split both 当前 and 筛选条件 in the middle.
  // These tests only *hold* the unsent tail. They cannot approve the
  // prefix or supply a final intent. Never hold through a retraction.
  if(/(?:别|不要|不用)(?:改|换|切换?|动)?(?:分|分类|页|类|状|排)?$/u.test(words)){
    const stem=words.replace(/(?:别|不要|不用)(?:改|换|切换?|动)?(?:分|分类|页|类|状|排)?$/u,'')
    if(scopedQuery(stem+'别换分类'))return true
  }
  const incomplete=/^(.{1,85}?)(?:请|先)?(?:别|不用|不要|不想)(?:给我)?(?:改动?|动|修改|变动|更改|换|切换?|跳转)(?:(?:当|当前|现|现在|刚|刚才|之前|原|原来|已|已有|现有)的?)?(?:页|界|设|筛|筛选条?|状|排|分|列|选|主|内|位|标|标签)?$/u.exec(words)
  if(incomplete&&!withdrawnRequest(incomplete[1]!)&&surface.test(incomplete[1]!)&&question.test(incomplete[1]!)&&!danger.test(incomplete[1]!))return true
  const check=/^(.{1,55}?)(?<!不)对不对(?:还|以|(?:还有|跟|以及|或)[左右边侧栏面板屏部底下是否也开着有没有打当前的那块]{0,14})$/u.exec(words)
  if(check&&!withdrawnRequest(check[1]!)&&surface.test(check[1]!)&&/核对|确认|查|检查/u.test(check[1]!)&&!danger.test(check[1]!))return true
  const protectedFormat=words.replace(/(?:其[他余它]?|别的?)(?:的)?(?:格|类|格式|类型)?(?:暂时|就|都|先)?(?:不|不用|不要)?$/u,'')
  if(protectedFormat!==words&&onlyFormats(protectedFormat+'别的不用管'))return true
  if(/就$/u.test(words)&&undoTarget(words.slice(0,-1)))return true
  if(withdrawnRequest(words))return false
  // A trailing return-to-previous clause has no authority until the
  // complete named undo is checked against the actual change receipt.
  // A partial can drop 回 for one frame at a comma, emitting 到 alone.
  const returning=/^(.{3,64}?)(?:回|到|恢|还|(?:回到|恢复到?|还原)[之前的排列顺序原来样子刚才]{0,12})$/u.exec(words)
  if(returning&&undoTarget(returning[1]!)==='sort')return true
  if(/^(?:就|在|先|再|请|把|帮我|给我|刚才|那些|这些|结果|列表|里边|里面){1,6}(?:只|仅)(?:留|保留|要|显示|看)\p{Script=Han}{0,8}$/u.test(words)&&
    !/不|别|如果|停|取消|发送|密码|支付|删除|授权|执行|提交|打开|说|输入|搜/u.test(words))return true
  const continuation=/^(.{3,78}?)(?:我|我要|帮我|给我|我要恢|恢|(?:我要|帮我|给我)?(?:恢复|还原)到?[之刚前原来先过搜索那的状筛列排布样]{0,9})$/u.exec(words)
  if(continuation&&(undoBoard(continuation[1]!)||undoFileFilter(continuation[1]!)))return true
  const remainder=/^(.{3,78}?)(?:其他?|其它?|其余|别的?)(?:的|条件)?(?:就|都)?(?:不|不用|不要|别)?(?:再)?$/u.exec(words)
  if(remainder&&scopedQuery(remainder[1]!+'别的不用加'))return true
  if(/删$/u.test(words)&&clearOnly(words+'掉')==='清空搜索词')return true
  // A past-tense reference to the search box often arrives a word at a
  // time. Only hold an unfinished label. No text following it is a query.
  const pendingSearch=/^(?:把|将|请你?|帮我|再|先|给我){0,5}(?:刚才|之前|刚刚)(?:的)?搜索(?:(\p{Script=Han})\p{Script=Han}{0,3}的?(?:内|内容|字|文字|关键词)?)?$/u.exec(words)
  if(pendingSearch&&(!pendingSearch[1]||sameLabel('框',pendingSearch[1])||sameLabel('栏',pendingSearch[1]))&&
     !/不|别|输入|密码|取消|删除|发给|提交|停|算了/u.test(words))return true
  if(/就$/u.test(words)&&singleClear(words+'行')==='搜索词')return true
  const clear=/^(.{3,50}?)(?:现|当|刚|之|(?:(?:现在|当前|之前|刚才)的?)?(?:任|任务)?(?:状|状态|类|类型|分|分类|排|排序|页|页签|格|格式)?(?:先|也|都)?(?:别|不|不用|不要)?)$/u.exec(words)
  if(clear&&clear[1]!.length<words.length&&clearOnly(clear[1]!)==='清空搜索词')return true
  const prefix=words.replace(/(?:先)?(?:别|不用|不要)(?:改动?|动|碰|修改|换|切换?)?(?:(?:现在|原来|当前|刚才)的?)?(?:其|其他|其他筛|其他条|状|类|分|排|页|格|格式[和及跟]?来?|来|来源[和及跟]?格?)?$/u,'')
  if(prefix!==words&&clearOnly(prefix))return true
  if(/(?:状态|类型)(?:就|先|都|暂时)?(?:不|不用|别|不要?)$/u.test(words)&&/(?:只|仅)(?:看|显示|留|保留)|筛选?出/u.test(words))return true
  return words.length<=90&&!withdrawnRequest(words)&&
    /(?:只|仅)(?:看|显示|保留|留|筛出)(?:PDF|PPTX?|Excel|Word|Markdown|表格|文档|幻灯片|图片|照片|视频|音频|和|跟|以及|、|与|的|文件)+(?:就行|即可)?[其别的它他格件类型式文暂时先都就一律不用要显示列出来源现]{1,16}$/iu.test(words)
}
export function onlyFormats(text:string){
  const body=text.replace(/[\s。]/gu,'')
  if(body.length>90)return
  // Parse enumerated captions as a list, never as the contents of a
  // search box. Check a spoken cardinal, if any, before dropping the guard.
  const scope=/^(?:请你?|麻烦|给我|帮我|在|这个|当前|知识库|列表|里|文件|中|先|的){0,8}(?:只|仅|就)(?:看|显示|保留|留|筛出)(.{2,48}?)(?:(?:这|那)?([两二三四五六2-6])种)?(?:文件|格式|类型|的文件)?(?:就行|即可|就好)?[，,]?(?:其他|其它|其余|别的)(?:格式|类型|文件)?(?:先|都|暂时)?(?:不用|不必|不要)(?:管|显示|看|列出)[。!！啊哈吧]*$/iu.exec(body)
  if(scope){
    const parts=scope[1]!.split(/和|跟|以及|与|[、，,]/u)
    if(parts.length<=6 && (!scope[2]||('一二三四五六'.indexOf(scope[2].replace('两','二'))+1||Number(scope[2]))===parts.length)
        && new Set(parts).size===parts.length
        && parts.every(p=>/^(?:PDF|PPTX?|Excel|Word|Markdown|表格|电子表格|图片|照片|音频|视频|演示文稿|幻灯片)$/iu.test(p)))
      return '只保留'+parts.join('和')+'文件'
    if(parts.length>1)return
  }
  const format=/^(?:请你?|帮我|把|给我|在|这些?|那些?|本地|当前|这个|文件|列表|知识库|里|的|中|先){0,9}(?:就|只|仅)(?:看|保留|留|显示)(\p{Script=Han}{2,4}|[a-z]{3,10})(?:格式|类型)?(?:的文件|的|文件)?(?:就行|就好|即可)?[，,]?(?:其[他余它]|别的)(?:的)?(?:格式|类型)?(?:先|都|就|暂时)?(?:不用|不|不要)(?:管|显示|看)(?:哈|啊|啦|吧|了)?[。！!]*$/iu.exec(body)
  if(format){
    const value=format[1]!.replace(/(?:格式|类型|的)$/u,'')
    const terms=['演示文稿','幻灯片','表格','图片','照片','视频','音频','PDF','Excel','PPT','Word','Markdown']
    const option=terms.find(k=>sameLabel(k,value)||k.toLowerCase()===value.toLowerCase())
    if(option)return '只保留'+option+'格式的文件'
  }
  const m=/^((?:请|给我|帮我|把|当前|的|知识库|文件|列表|里|这次|这页|中|在)*(?:只|仅)(?:看|显示|保留|留|筛出)(?:PDF|PPTX?|Excel|Word|Markdown|表格|文档|幻灯片|图片|照片|视频|音频|和|跟|以及|、|与|的|文件)+(?:就行|即可)?)[，,]?(?:其他|其它|别的)(?:的)?(?:格式|文件类型)(?:先|暂时|都|就|一律)*(?:别|不用|不要|不)(?:显[示出]|列出|出现|出来|显示出来)[。!！]*$/iu.exec(body)
  return m?.[1]
}
// Undo requires a named, past operation. An optional description of
// restoring the preceding view cannot introduce another edit.
function lastChange(text:string,scope:'board'|'library'|'query'){
  const body=text.replace(/[\s，,。！!]/gu,'').replace(/(刚才|刚刚)(那)(\p{Script=Han}{4})(?=的?筛选)/gu,
    (raw,when,that,object)=>scope==='library'&&sameLabel(object,'步知识库')?when+that+'步知识库':raw)
  if(body.length>90||/取消|不[对想要]|等等|别|同事|有人|曾经|说|听|如果|本来|应该|还是|假如|没让|算了|[?？]/u.test(body))return false
  const noun=scope==='board'?'(?:研究)?(?:看板|画布|画板)的?(?:修改|变更|操作|调整|整理|排版|布局)':
    scope==='query'?'(?:(?:知识库|文件)的?)?搜索(?:词|条件|操作)?':'(?:(?:知识库|文件)的?)?筛选(?:操作|条件)?'
  const when='(?:上一?(?:步|次|轮)|刚刚|刚才)(?:(?:那|这|的那)?(?:一?步|次|部))?的?'
  const action='(?:撤[销消]一下|撤[销消]|撤回|撤掉|撤了|撤去)'
  const actor='(?:请你?|帮我|给我|麻烦你?|再|就|快|先|把|将|还请|哎呀|哎|那)'
  const end=scope==='board'?'(?:整理|布局|排版|调整|修改)':scope==='query'?'搜索':'筛选'
  const regret='(?:刚(?:刚|才)?'+end+'完(?:感觉|有点)?后悔了?)?'
  const previous=scope==='board'?'(?:排法|布局|位置|排版|样子|状态)':'(?:筛选|筛选条件|条件|列表|样子|状态)'
  const target=when+noun
  const restore='(?:(?:我要|帮我|给我|把)?(?:恢复到?|还原到?)?(?:先前|之前|刚才|原来|原先|搜索之前|上一步|那一组)(?:的)?(?:那一?步|'+previous+')?(?:恢复)?(?:回来)?(?:就好|就行)?)?'
  return new RegExp('^'+actor+'*'+regret+actor+'*(?:'+action+'(?:把)?'+target+'|'+target+'(?:给我|帮我)?'+action+')'+restore+'[吧啊呀哈]?$','u').test(body)
}
export const undoSearchChange=(text:string)=>lastChange(text,'query')
export const undoFileFilter=(text:string)=>lastChange(text,'library')||undoTarget(text)==='sort'||undoSearchChange(text)
// "Undo that edit" has no object of its own. Admission here is only
// for the active board; the executor requires the live edit receipt.
// A classifier can follow the edit instead of preceding it. 做 alone
// supplies no target. Require a single step, never a task or document.
const oneEdit = '[那这]一?(?:步|下|项|次|笔)(?:操作)?'
const editWhen = '(?:刚才|刚刚|上一次|上一步)(?:' +
  '(?:的?[那这]一?(?:次|步|笔|项))?(?:的?(?:编辑|修改|更改|改动)(?:操作)?|(?:改|修改|更改|编辑)(?:过|完)?的)' +
  '|(?:做|改|修改|更改|编辑|调整)(?:过|完)?的' + oneEdit + ')'
const editUndo = '(?:撤销掉?|撤回来?|撤掉|撤了|退回|回退)(?:一下)?'
// A one-step request is meaningful only with a recent, specified edit.
// Keep the entire temporal qualifier and reject a bare OS-level undo.
const backOneEdit = /^(?:请你?|麻烦你?|帮我|给我|先|把|将){0,4}(?:刚才|刚刚|上一步|上一次)的?(?:[那这]一?[个次步项笔])?的?(?:编辑|改动|修改|更改)(?:操作)?(?:请你?|麻烦你?|帮我|给我|先|只){0,3}(?:往回撤|退回|回退|撤回|撤销)一[步次](?:就成|就好|就行|即可)?[吧啊呗]?$/u
// A redundant restoration cannot introduce a second object, a different
// document or another operation. Keep the short-lived receipt requirement.
const editRestore = '(?:(?:(?:恢复|还原)(?:成|到)?|回到)(?:原状|原样|(?:之前|原来|原先)(?:的(?:样子|状态)|的?(?:看板|画布|画板)(?:的)?状态)))?'
const recentEdit = new RegExp('^(?:[嗯哎诶嘿])?(?:请你?|麻烦你?|帮我|给我|先|把|将|赶紧|马上){0,4}(?:' +
  editUndo + editWhen + '|' + editWhen + '(?:请你?|麻烦你?)?(?:赶紧|马上|给我|帮我|先){0,3}' + editUndo + ')' + editRestore + '(?:就好|就行)?[吧哈啊呗]?$', 'u')
// A board qualifier can precede or follow the time. It does not name
// an operation by itself. Resolve it only via the fresh edit receipt,
// including when the user asks to leave every other change alone.
const onBoard = '在?(?:当前|这个)?(?:研究)?(?:看板|画布|画板)(?:上|里|中)的?'
const justNow = '(?:刚才|刚刚)'
const boardEdit = '(?:' + onBoard + justNow + '|' + justNow + onBoard + ')' +
  '(?:(?:做|改|修改|更改|编辑|调整)(?:过|完)?的' + oneEdit + '|的?' + oneEdit + '的?(?:调整|更改|改动|编辑|修改))'
const scopedBoardEdit = new RegExp('^(?:请你?|麻烦你?|帮我|给我|先|只){0,3}(?:' +
  editUndo + boardEdit + '|(?:把|将)?' + boardEdit + '(?:给我?|帮我)?' + editUndo +
  ')(?:(?:其他|其它|别的|其余)(?:都)?(?:不动|别动|保持原样|保留))?(?:就好|就行)?[吧哈啊呗]?$', 'u')
export function implicitBoardUndo(text: string) {
  if (latestEditOnly(text,'board') || protectedBoardUndo(text)) return true
  if (text.length > 48 || !/撤|退/u.test(text)) return false
  const words = text.replace(/[ ，,]/gu,'').replace(/[。！!]$/u,'')
  return backOneEdit.test(words) || recentEdit.test(words) || scopedBoardEdit.test(words) || !!latestBoardField(text)
}
export const undoBoard=(text:string)=>implicitBoardUndo(text)||lastChange(text,'board')||!!undoTarget(text)&&undoTarget(text)!=='sort'
// A positive one-facet selection may explicitly leave the other facet
// alone. Reject a conflicting qualifier, a second command and all generic
// dismissals. Both final recognizers still have to select the same field.
function preserveTaskFacet(text:string){
  const words=text.replace(/[\s，,。！!]/gu,'')
  if(words.length>90||withdrawnRequest(words))return
  const match=/^(.{3,62}?)(?:任务)?(状态|类型)(?:就|先|都|暂时)?(?:不用管|不用改|别改|照旧|不要动|不用动)[吧啊哈呀]?$/u.exec(words)
  if(!match||!/(?:只|仅)(?:看|显示|留|保留)|筛选?出/u.test(match[1]!))return
  if(/别|不|除了|想知道|没有|还是|假设|如果|清|去掉|重置|说|改|搜|哪|谁|什么|要是|换|切|吗|[?？]/u.test(match[1]!))return
  try{
    const {states,types}=taskFacets(match[1]!)
    if(match[2]==='状态'?types.length===1&&!states.length:states.length===1&&!types.length)return match[1]
  }catch{return}
}
// An explicit delimiter closes the query literal. Do not drop an
// objection to any other control or interpret a free-form negative.
function scopedQuery(text:string){
  const raw=text.replace(/\s+/gu,'')
  // The target of the preservation clause must be a *different*
  // field. Only the directed search survives, never a category change.
  const keep=/^((?:(?:就|请你?|麻烦|帮我|给我|在|从|只|当前|现在|这|这个|的|里|中|里面|分类|列表|页签|页面|结果|范围|下){0,12})搜(?:索|一下|一搜)?[^，,。？！?!]{1,40})[，,。]?(?:请|先|也)?(?:别|不要|不用)(?:改变?|换|切换?|动)(?:当前|这个|现在的)?(?:分类|页签|类别|类型|状态|排序)[哈啊呀吧]?[。！!]*$/u.exec(raw)
  if(keep&&!/别|不|没|[他她我你]说|算了|取消|切到|换到|删|等一|等等|如果|支付|密码|粘贴|发送|添加|输入|另外|然后|再把/u.test(keep[1]!))
    return keep[1]!.replace(/相关的(?:文件|条目|结果)?$/u,'')
  const m=/^(.{0,40}?搜(?:索|一搜|一下|搜)?[^，,。？！?！]{1,40}(?:关键[词字]|这个词|[俩两一二三四五六七八九1-9]个?字)(?:呗|吧|哈|啊|呀)?)[，,。]?(?:其它|其他|其余|别的)(?:的|条件)?(?:就|都)?(?:不用|不要|别)(?:再)?(?:加|添加|变动|改|动)(?:哈|啊|吧|哦)?[。！!]*$/u.exec(raw)
  return m?.[1]
}
// “先放一放” is a withdrawal. In a complete order directive the subject
// is a file and the following destination unambiguously means first.
function orderedFiles(text:string){
  const body=text.replace(/[\s，,。！!]/gu,'')
  const order=/^(?:请你?|帮我|把|给我|这里的|这些|文件|列表|在|知识库|的|里|按|按照){1,9}(?:大小|体积|日期|时间|更新时间)(?:排序|排一?下)(最[大小新旧])(?:的)?(?:文件)?先放(?:在|到)?(?:最)?前(?:面|头)?(?:哈|吧|呀|就好)?$/u.exec(body)
  if(!order||!/按/u.test(body)||/[大小]/u.test(order[1]!)!==/大小|体积/u.test(body))return
  const type=/大小|体积/u.test(body)?'大小':'更新时间'
  return '文件按'+type+(/[小旧]/u.test(order[1]!)?'升序':'降序')+'排序'
}

// A named right-hand tab and the full application have different
// capabilities. A "don't open the full app" clause belongs only to that
// exact tab. It must never authorize opening the app, or a different tab.
function sideTabOnly(raw:string) {
  const words=raw.replace(/[\s，,。！!]/gu,'')
  if(words.length>64)return
  // The operation, side and destination are literal. Only the redundant
  // tab role is phonetic; it can never name a different destination.
  const tab=/^(?:请你?|先|再|帮我|给我|替我|把|将){0,5}(?:右侧|右边|右手边)(?:栏|面板|屏)?的?(标签页|选项卡|\p{Script=Han}{2})(?:切回|切换到|换到|切到|转到)(文件|知识库|工作)(标签页|选项卡|\p{Script=Han}{2})?[哈啊吧]?$/u.exec(words)
  const role=(s:string)=>s==='标签页'||s==='标签'||s==='选项卡'||sameLabel(s,'页签')
  if(tab&&role(tab[1]!)&&(!tab[3]||role(tab[3])))return '把右侧页签切换到'+tab[2]
  const scoped =
    /^(.{3,38}?)(知识库|文件|工作)(?:这个|那个)?(?:[页叶]签|标签页?|选项卡)(?:就行|就好)?(?:不要|别|不用)(?:打开|跳到|跳去|换到|切到|进入)(?:(?:整个|完整的?|全部的?)?\2(?:模式|应用|界面|页面|主页)?|(?:啥|什么)?(?:整个|完整的?)(?:模式|应用|界面|页面|主页))(?:啊|呀|哈|就行)?$/u.exec(
      words,
    )
  if (scoped) {
    const target = shellChanges(interfaceLabels(scoped[1]! + scoped[2] + '页签'))
    if (target?.length === 1 && target[0]!.kind === 'tab') return '把右侧页签切换到' + scoped[2]
  }
  const m=/^(?:请你?|先|再|帮我|给我|替我|把|将){0,5}(?:换到?|切换?到|切回|选中|调出|显示|打开)(?:右侧|右边|右手边)(?:栏|面板|屏)?的?(知识库|文件|工作)(?:这个|那个)?(?:[页叶]签|标签页|标签|选项卡)(?:就行|就好)?(?:不要|别|不用)(?:打开|跳到|换到|切到|进入)(?:整个|完整的?|全部的?)?\1(?:模式|应用|界面|页面|主页)?(?:啊|呀|哈|就行)?$/u.exec(words)
  if(m)return '把右侧页签切换到'+m[1]
}

// Treat a request to check the result as part of the client turn.
// Do not admit an earlier positive prefix when the user withdrew it.
// A source labelled "手动上传" is a filter, not an upload operation.
// Accept only a complete, bounded selection of a known list field.
// In particular the spoken qualifiers and any following write are never
// passed through as option values or discarded after the first verb.
export function fileField(raw:string){
  if(raw.length>132)return
  const text=raw.normalize('NFKC').replace(/\s+/gu,'')
  const turn=splitReadback(text)
  const head=(turn?.head??text).replace(/[，,。!！]/gu,'')
  const action=/^(?:请你?|麻烦你?|把|将|再|先|然后|帮我|给我|在知识库里|当前|的){0,6}(?:把|将)?(切换?|改|调|调整|设置?)?(?:文件|文档)?(\p{Script=Han}{2})(切换?|改|调|调整|设置?)?(\p{Script=Han})([a-z]{2,12}|手动上传|会话生成|对话生成|图片|音频|视频|表格|文档|演示文稿)(?:格式|类型|的文件|的)?(?:就好|就行|吧|哈)?$/iu.exec(head)
  if(!action||Boolean(action[1])===Boolean(action[3]))return
  if(!/[到成]/u.test(action[4]!)&&!sameLabel(action[4]!,'为'))return
  const field=['来源','格式','类型'].find(label=>sameLabel(label,action[2]!))
  if(!field)return
  const value=action[5]!
  const source=/^(手动上传|会话生成|对话生成)$/u.test(value)
  if(source!==(field==='来源'))return
  const directive='切换文件'+field+'为'+value+(source?'的文件':'')
  const review=turn&&reviewPhrase(directive+'，'+turn.report)
  if(turn&&!review||withdrawnRequest(review?.checked??directive))return
  return {field,value,head:turn?.head??text,report:turn?.report,checked:review?.checked??directive}
}

function checkedAction(text:string){
  const turn=reviewPhrase(text)
  if(turn&&!withdrawnRequest(turn.checked))return turn.checked
}
export const qualifiedInterface=(text:string,partial=false)=>(listCorrection(text)?.kind==='term'?'核对当前列表搜索词':undefined)??(appearanceRequest(text)?.locked?'调整客户端界面主题':undefined)??(listEnvelope(text)||clearFilteredInput(text)?'调整当前列表条件':undefined)??(layoutProgram(text)?'调整当前面板布局':undefined)??boardRename(text)??sizeRelation(text)?.checked??protectedInterfaceRead(text,partial)??(rowSlice(text)?.scope.kind==='previous'?'核对上次读到的列表条目':undefined)??(isolatedOrder(text)?'切换左侧会话的排列方式':undefined)??sideTabOnly(text)??orderedFiles(text)??clearOnly(text)??scopedQuery(text)??preserveTaskFacet(text)??onlyFormats(text)??boundedTitle(text)??boardMeasurement(text)??knowledgeFormPreview(text)??constrainedFiles(text)??fileField(text)?.checked??checkedAction(text)??(undoBoard(text)?'恢复上一步的研究看板操作':undefined)??(undoFileFilter(text)?'恢复上一步的文件筛选':undefined)

// A single view edit followed by an inspection. Only detach a trailing
// report from a positive directive. Nothing resembling a second operation,
// a reversal, or an additional target can become part of the report.
export function viewDirective(text:string) {
  const turn=reviewPhrase(text)
  if(turn&&!withdrawnRequest(turn.checked))return turn.head
  const directive=/回到|去[看查]|去.{1,14}(?:分类|页签|那栏|列表)|(?:只|仅|光|就)(?:想|要|帮我|给我|留|显示|看|保留)|调出|进[入到]|转到|切[到成换]|[换改调]成|[清去抹拿撤][掉除理空了]|重置|恢复|筛出|筛选出|过滤出|搜(?:索|一搜|一下|搜)|查找|显示全部|打开|展开|收起|按.{1,9}排|从[大小新旧]到/u
  const tail=/[，,。]?(?:顺便|然后|接着|并且|同时|并|再|也|之后)?(?:再|也)?(?:帮我|给我)?(?:告诉我|看看|看下|看一下|看一眼|瞅瞅|瞧瞧|(?:报|数|说)一?下|数数|念[一给下出]?|读[一给下出]?|列[出一]|就想看|我想看|想知道|剩(?:下|余)?|筛完(?:还|剩下)?|还剩|现在还剩|还有|共|一共|总共)(?=.{0,24}(?:几[个条项份]|多少|数量|名字|名称|叫啥|叫什么|哪些|第一|前[一两二三四五\d]))/gu
  // ASR may omit a comma, invert verb and object, or split the
  // sentence. A conjunction followed by a report is still one request.
  const projection=/[，,。]?(?:(?:把|将)(?:它们?|他们?|这些|那些|结果|任务)(?:的)?(?:名字|名称|状态|类型)|(?:现在|目前|这时)?(?:总数|总共|一共|合计)(?:是|有)?(?:多少|几))/gu
  const conjunction=/(?:[，,。]?(?:顺便|然后|接着|并且|同时|之后))(?=.{0,35}(?:告诉|报[下给一]|说[下给一]|念|读|剩几|多少|几[个条项]|名称|名字|列出|数一))/gu
  for(const m of [...text.matchAll(tail),...text.matchAll(conjunction),...text.matchAll(projection)].sort((a,b)=>a.index!-b.index!)){
    const head=text.slice(0,m.index)
    const report=text.slice(m.index)
    if(!directive.test(head)||/[?？]|假如|如果|问一下|是不是|可不可以只查|怎么|想知道|看看当前|什么|啥|是否/u.test(head))continue
    const check=report.replace(/^(?:[，,。])?(?:还(?:有|剩)|一共|总共)?(?:能)?筛(?:选)?出(?:来)?(?=了?几[个项条份]|多少)/u,'')
    if(report.length>46||/切到|打开|换成|设为|执行|删除|保存|发[到给送]|搜(?:一下|索)|改|清|关闭|关掉|写|填|筛出|只看|换到|切换|重置|恢复到/u.test(check))continue
    return head
  }
  return text
}

const terms=[
  ...Object.values(interfaceFields).flatMap(field=>Object.values(field)),
  '研究看板','任务列表','会话栏','会话面板','会话显示','左边栏','右边栏','左侧栏','右侧栏','底部面板','右侧页签','左侧面板','状态筛选','筛选条件','搜索词','搜索框','关键词','关键字','会话列表','筛出来','筛一下','筛选出','全局的','组件的'
].filter(word=>word.length>=3 && /^\p{Script=Han}+$/u.test(word))
const sounds=new Map<string,string>()
// Final transcripts only, never repair action verbs on their own or any
// characters in the dictated search term. Limit to one different character
// in a known, multi-syllable control label.
export function interfaceLabels(text:string){
  if(text.length>240)return text
  const marker=/搜(?:索|搜|一搜)?|查找|填入|输入/u.exec(text)
  const end=marker?marker.index+(/^(?:搜索.|搜.词|搜.框)/u.test(text.slice(marker.index))?3:marker[0].length):text.length
  let head=text.slice(0,end)
  // Speech models can insert a full stop inside a sidebar control name.
  // Join segments only for a closed command with no free-form fields.
  const joined=head.replace(/[,，。]/gu,'')
  if(!marker&&/^(?:请你?|先|帮我|给我|把|将){0,4}右[侧边].{0,5}(?:切[到回]|切换到|换到|转到|打开)(?:工作|文件|知识库|对话)/u.test(joined)) {
    const target=/(工作|文件|知识库|对话)(\p{Script=Han}{2})(?=核对|和对|确认|看|[!！?？]|$)/u.exec(joined)
    if(target&&sameLabel(target[2]!,'页签'))head=joined.replace(target[0],target[1]+'页签')
      .replace(/右侧\p{Script=Han}(?=切|换|转|打开)/u,w=>sameLabel(w,'右侧屏')?'右侧屏':w)
  }
  if(!marker&&/工作区|最近使用|目录视图/u.test(joined)){
    const action=reviewPhrase(joined)?.head??joined
    const setting=/^(?:请你?|帮我|先|再|把|将){0,4}(?:左侧|左边)?(?:的)?(\p{Script=Han}{2})(?:列表)?(?:改为|改成|换到|切换到|切到|切回|换回|按)(?:按)?(?:工作区|目录|最近使用|时间)(?:分组|视图|排序|显示)?[!！]?$/u.exec(action)
    if(setting&&sameLabel(setting[1]!,'会话'))head=joined
  }
  for(const label of terms){
    if(!head.includes(label[0]!)&&!head.includes(label.at(-1)!))continue
    for(let i=0;i<=head.length-label.length;i++){
      const fragment=head.slice(i,i+label.length)
      if(fragment===label||Array.from(fragment).filter((v,j)=>v!==label[j]).length!==1||!/^\p{Script=Han}+$/u.test(fragment))continue
      if(!sounds.has(label))sounds.set(label,syllables(label))
      if(syllables(fragment)===sounds.get(label))head=head.slice(0,i)+label+head.slice(i+label.length)
    }
  }
  // Homophones are usable as control labels only in a UI collocation.
  // Keep all raw search terms intact.
  head=head.replace(/([左右](?:[侧边面]|手边).{0,10}?)(\p{Script=Han}{2})(?=都|上|换|转|切|显示|选中|的?(?:名[称字]|数量)|[，,。？?]|$)/gu,
    (raw,prefix,word)=>sameLabel(word,'页签')?prefix+'页签':raw)
    .replace(/\p{Script=Han}{2}(?=(?:的)?(?:那|这)?(?:个|一块)?(?:面板|窗口|栏|抽屉))/gu,
      word=>sameLabel(word,'底部')?'底部':word)
    .replace(/\p{Script=Han}(?=(?:有)?启用的)/gu,word=>sameLabel(word,'没')?'没':word)
  // Side, role and context must agree. Never repair a command verb, a
  // general occurrence of “绘画”, or any user supplied search keyword.
  head=head.replace(/下[方面](?:的)?(?=面板)/gu,'底部')
    .replace(/(左[侧边](?:的)?)(\p{Script=Han}{2})(?=.{0,9}(?:分组|最近使用|工作区|目录视图|排序|显示方式))/gu,
      (raw,side,word)=>sameLabel(word,'会话')?side+'会话':raw)
    .replace(/右侧\p{Script=Han}{3}(?=.{0,12}(?:选中|开了|开着|显示|页签))/gu,
      word=>sameLabel(word,'右侧屏现在')?'右侧屏现在':word)
    .replace(/右侧\p{Script=Han}(?=页签|标签页|现在|当前|选中|哪|都开)/gu,
      word=>sameLabel(word,'右侧屏')?'右侧屏':word)
  if(!marker&&/(?:看[看下]|看看|核对|确认|说说|现状|状态|现在|目前|当前|哪些|哪几个)/u.test(head)&&
    !/把|打开(?!的)|点击|改成|设为|调整|关掉|切换|输入|写入|搜索|换成/u.test(head)){
    head=head.replace(/右边\p{Script=Han}(?=的?(?:开合|状态|现状|是否|现在|目前|选中|显示|激活|页签))/gu,word=>sameLabel(word,'右边屏')?'右侧屏':word)
      .replace(/(右[边侧].{0,5}?)已经?打开的(?=(?:那|这|所有|全部|几|哪些|些|个){0,4}(?:页签|标签页|选项卡))/gu,'$1开着的')
  }
  // Only combine two independent phonetic anchors in a tab question.
  // Neither a switch target nor any dictation is inferred from sound.
  if(!marker&&!/(?:切|换|改|选到|打开|关闭|跳转)/u.test(head)){
    head=head.replace(/(\p{Script=Han}{3})((?:目前|现在|当前)?(?:激活|选中|停在|显示)(?:的|在|是|着){0,3}哪(?:一)?个)(\p{Script=Han}{2})/gu,
      (raw,side,question,role)=>sameLabel(side,'右侧屏')&&sameLabel(role,'页签')?'右侧屏'+question+'页签':raw)
  }
  if(/右[边侧].{0,18}(?:哪[些个]|几个|开了)/u.test(head))head=head.replace(/([哪几][些个])[。?？]?(\p{Script=Han}{2})(?=[？?。！!]*$)/u,
    (raw,which,word)=>sameLabel(word,'页签')?which+'页签':raw)
  // Two-syllable labels need an explicit local control frame. The
  // initiating verb and any literal search payload are not repaired.
  const categories=Object.values(interfaceFields.category)
  head=head.replace(/(进到|切到|切换到|切回|转到|换到|进入|显示)(\p{Script=Han}{2})(?=.{0,4}(?:栏|分类|类里|页签|页面|标签|选项))/gu,
    (raw,verb,label)=>{
      const matches=categories.filter(option=>sameLabel(option,label))
      return matches.length===1?verb+matches[0]:raw
    })
  return head+text.slice(end)
}

// Disambiguate two actual readings against *visible* rows on this device.
// Never extract a new spelling from a title, send a list to a model, or
// guess between two different matches.
export function similarSearchTerms(a:string,b:string){
  if(!/^\p{Script=Han}{2,12}$/u.test(a)||!/^\p{Script=Han}+$/u.test(b)||a.length!==b.length)return
  // Also tolerate a single common front/back nasal substitution. This
  // is a choice between the two recordings of a reversible search only.
  const sounds=(word:string)=>syllables(word).replace(/([aei]n)g(?=\.|$)/gu,'$1')
  // A two-syllable name can be spelled entirely differently. Never
  // combine multiple substitutions with an approximate pronunciation.
  const different=Array.from(a).filter((c,i)=>c!==b[i]).length
  return different<=2&&(sameLabel(a,b)||(different===1&&sounds(a)===sounds(b)))
}

export function corroborateQuery(a:string,b:string,view:InterfaceSnapshot,...sources:(string|undefined)[]){
  if(a===b)return a
  if (sources.some(s => s && explicitSearch.test(s))) return
  // Two readings may share the same written polyphone with different
  // pronunciations in context. Compare the *changed* character only,
  // with no nasal approximation and only on the current results.
  const contextual = !similarSearchTerms(a,b)
  if (contextual) {
    if (!/^\p{Script=Han}{2,12}$/u.test(a) || !/^\p{Script=Han}+$/u.test(b) ||
        !view.groups?.results || view.busy) return
    const first = Array.from(a), second = Array.from(b)
    if (first.length !== second.length) return
    const differences = first.flatMap((c,i) => c === second[i] ? [] : [i])
    if (differences.length !== 1) return
    const at = differences[0]!
    const x = syllables(a).split('.'), y = syllables(b).split('.')
    if (x.length !== first.length || y.length !== first.length || !x[at] || x[at] !== y[at]) return
  }
  const rows=Object.values(view.groups??{}).flatMap(group=>group.names)
  const matches=[a,b].filter(value=>rows.some(name=>name.includes(value)))
  if(matches.length===1 && (!contextual || view.groups?.results?.names.some(name=>name.includes(matches[0]!))))return matches[0]
}

// A qualified undo names one field of the last edit, never a blanket
// rollback. The recipient must also check the receipt and the revision.
// An explicit dimension + value identifies a particular receipt, not
// the last undo button. Only this complete grammar opens that path.
export function recalledDimension(raw:string){
  const text=raw.normalize('NFKC').replace(/[\s，,。！!]/gu,'')
  if(text.length>70)return
  const match=/^(?:请你?|麻烦你?|帮我|给我|先){0,4}(?:撤销|撤回|还原|回退|撤掉)(?:一下)?(?:刚刚|刚才|之前|前面|上次)(?:把|的|那次)?(?:卡片|组件)?(?:的)?(?:把)?(?:(宽度|高度)(?:调整?|改|设置?)(?:到|为|成)([一二两三四五六七八九十百千零\d]{1,8})(?:个?像素|px)?|(?:改|调整?|设置?)(?:过)?(?:到|成|为)?的?([一二两三四五六七八九十百千零\d]{1,8})(?:个?像素|px)?的?(宽度|高度))(?:的)?(?:那(?:一)?次)?(?:操作|设置|调整|修改|变动)?(?:吧|就好|一下|就行)?$/iu.exec(text)
  if(!match)return
  const field=(match[1]??match[4])==='宽度'?'width':'height'
  return {field,value:(match[2]??match[3])!} as const
}

export function undoTarget(raw:string) {
  const property = latestBoardField(raw)
  if (property) return property==='高度'?'height':property==='宽度'?'width':'title'
  const batch=groupUndo(raw)
  if(batch)return batch.field
  if(undoSortField(raw)||retainedSortUndo(raw))return 'sort'
  const restored=recalledDimension(raw)
  if(restored)return restored.field
  const address=cornerUndo(raw)
  if(address)return address.field
  const text=raw.replace(/[\s，,。！!]/gu,'')
  if(text.length>90)return
  // Preserving other fields constrains undo to a single dimension on one card.
  const constrained=/^(?:请你?|麻烦你?|帮我|替我|我|把|将|给我|只|先){0,5}(?:刚才|刚刚|上次|上一步)(?:改|修改|调|调整|设(?:置)?)(?:过|好|完)?的(?:那|这)?(?:一?[个项])?(宽度?|高度?)(?:给我|给)?(?:撤回|撤销|还原|恢复原样)(?:掉|一下)?(?:别的|其[他它]的?)(?:内容|字段|编辑|修改|改动)?(?:都)?(?:不动|不变|保留|保持不变|留着)(?:哈|吧|呀|哦)?$/u.exec(text)
  if(constrained)return constrained[1]!.startsWith('宽')?'width':'height'
  const trailing=/^(?:请你?|帮我|把|将|给我|先){0,4}(?:刚才|刚刚|上一次|上回)(?:改|调整|调|修改)(?:过|好|完)?的(?:那|这)?(?:一)?[张个块]?(?:卡片|组件)的?(标题|名称|名字|宽度|高度)(?:给我|给|先)?(?:撤[掉销回]|还原|恢复原样)(?:一下|吧|哈)?$/u.exec(text)
  if(trailing)return trailing[1]==='宽度'?'width':trailing[1]==='高度'?'height':'title'
  const action=/^(?:请你?|麻烦你?|帮我|替我|我想|先|把|给我|就){0,4}(?:撤[回消销掉]|还原|回退)(?:一下)?(?:上(?:一)?[次步轮回]|刚才|刚刚)(?:的|那次|那步|给|对|把){0,3}/u
  const target=text.replace(action,'')
  if(target===text)return
  // A layout correction refers only to a geometry receipt. In the
  // research view it can be resolved without repeating the app name.
  if(/^(?:(?:看板|画布)上?的?)?(?:(?:不太?合适|不对劲|多余|错误)的)?(?:布局|尺寸|大小)(?:调整|修改|改动|变动|设置)(?:就好|就行|吧|哈)?$/u.test(target))return /布局/u.test(target)?'layout':'size'
  if(/^(?:知识库|文件)(?:里面?|中)?的?(?:排序|排列顺序)(?:的)?(?:变动|调整|操作)?(?:哈|啊|吧)?(?:(?:之前|原来|刚才)(?:选好的?|的)?(?:筛选|条件|范围)(?:都|全部)?保留|恢复到?之前的排序|回到之前的排列|还原原来的顺序)?(?:就好|就行|吧|哈)?$/u.test(target))return 'sort'
  const card=/^(?:看板上?的?|画布上?的?)?(?:卡片|组件)(?:的)?(?:修改|改|更改|调整|调|换)?(名字?|名称|标题|宽度?|高度?)(?:的)?(?:那一?步|那次)?(?:操作|修改|调整|变更)?(?:就好|就行|吧|哈)?$/u.exec(target)
  if(!card)return
  return card[1]!.startsWith('宽')?'width':card[1]!.startsWith('高')?'height':'title'
}

// Resolve a demonstrative only inside the research board. Keep the entire
// address, directive, axis, absolute number and unit in one bounded request;
// the normal board controller still verifies both readings and the target.
export function spokenBoardMeasurement(raw:string) {
  raw=raw.normalize('NFKC')
  if (raw.length>96 || !/(?:像素|px)/iu.test(raw) ||
      /[\r\n？?]|\d[\s，,。]+\d/u.test(raw)) return
  const text=raw.replace(/[ \t]/gu,'').replace(/[。!]+$/u,'')
  const subject=/^(?:请你?|麻烦你?|帮我|给我|替我|先|直接|把|将){0,4}(?:现在|当前)?我?已?(?:(?:选择|选着|选中|选|圈选)的[这那][一1]?[张个块]|([左右][上下])(?:角|方|边)?的?[这那][一1]?[个张块])(?:卡片|组件)?[,。]?(?:请你?|麻烦你?|替我|帮我|给我|直接|先){0,3}(?:[把将]它的?)?/u.exec(text)
    // “这右上角啊，那张卡片…” can contain an ASR stop before
    // the location suffix. Keep the two directions together and require
    // both a card noun and an explicit instruction after the pause.
    ?? /^(?:[这那])?([左右][上下])。?(?:角|方|边)(?:啊|呀|呢)?[,。]?的?[这那][一1]?[个张块](?:卡片|组件)[,。]?(?:请你?|麻烦你?|替我|帮我|给我)(?:[把将]它的?)?/u.exec(text)
  if (!subject) return
  const tail=text.slice(subject[0].length).replace(/(?:就行|就好|可以了|吧|呗|哈|呀)$/u,'')
  const axisFirst=/^(?:调整?|改|设置?)(?:一?下)?[,]?(宽|高)度?[,]?(?:(?:调整?|改|设置?)?[成到为])?([1-9]\d{1,3}|[一二两三四五六七八九十百千零]{2,8})(?:个)?(?:像素|px)$/iu.exec(tail)
  const axisLast=/^(?:调整?|改|设置?|变)[到成为]([1-9]\d{1,3}|[一二两三四五六七八九十百千零]{2,8})(?:个)?(?:像素|px)([宽高])度?$/iu.exec(tail)
  if (!axisFirst&&!axisLast) return
  const axis=axisFirst?.[1]??axisLast![2], value=axisFirst?.[2]??axisLast![1]
  return (subject[1]?subject[1]+'角':'选中')+'卡片的'+axis+'度改为'+value+'像素'
}

// Only a full, single-field, absolute measurement on the board can be
// followed by a request to preserve everything else. No quoted text,
// relative deltas or other commands are accepted as part of this slot.
export function boardMeasurement(raw:string) {
  const spoken=spokenBoardMeasurement(raw)
  if(spoken)return spoken
  const text=raw.replace(/[\s，,。！!]/gu,'')
  if(text.length>96)return
  const match=/^((?:请你?|先|麻烦你?|帮我|把|给我|将|当前|现在|我|刚才){0,6}(?:选中的?|选的|圈选的?|[左右][上下]角?|第[一二两三四五六七八九十0-9]{1,3})(?:那|这)?(?:个|张|块)?(?:组件|卡片)的?(?:宽度?|高度?)(?:帮我|给我)?(?:调|调整|改|变|设|设置|掉(?=到))(?:成|到|为)(?:[1-9]\d{0,4}|[一二两三四五六七八九十百千零]{1,9})(?:个)?)(\p{Script=Han}{2}|px)(?:就好|就行|即可)?(?:(?:其它|其他|其余|别的)(?:的|部分|地方|内容)?(?:都)?(?:不变|照旧|不用改动?|别动|不要动|保持原样))?[哈啊吧呀]?$/iu.exec(text)
  if(match&&(/^(?:px|像素)$/iu.test(match[2]!)||sameLabel(match[2]!,'像素')))return match[1]!.replace('掉到','调到')+'像素'
}

// A leading protection can sound different between the on-device and
// cloud finals. Both must still contain the exact same scope and question.
// The UI controller always demotes this route to an inspection.
export function pairedInspection(cloud:string,local:string,mode?:string) {
  if (cloud === local || cloud.length > 120 || local.length > 120) return
  // Only the syllable of an explicitly negated enum can be uncertain.
  // The negation, field, scope, metrics and any restrictions must be
  // identical. Never rewrite a search string or a command verb.
  if (mode === 'integrations' && protectedInterfaceRead(local) && protectedInterfaceRead(cloud)) {
    const compact = (s: string) => s.replace(/[\s，,。？！!?、]/gu, '')
    const a = compact(cloud),
      b = compact(local)
    for (const [literal, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const word = /(?:没(?:有)?|未)启用的(?=.{0,9}(?:几[条项个]|有多[少大]|哪些|多少))/u.exec(literal)
      if (
        !word ||
        a.length !== b.length ||
        !/(?:插件|技能|应用|MCP|分类|列表|结果)/iu.test(literal) ||
        /搜|名[称字]里|包含|关键[词字]|叫做|匹配|带有|输入|换成|调整|删除|切[到回]|设为/u.test(literal)
      )
        continue
      const index = word.index + word[0].length - 3
      if (
        literal.slice(0, index) === other.slice(0, index) &&
        literal.slice(index + 1) === other.slice(index + 1) &&
        /^(?:qi|ji)$/u.test(syllables(other[index]!))
      )
        return literal === a ? cloud : local
    }
  }
  // A classifier can be homophonous with a document unit (e.g. 张/章).
  // Repair only the classifier in a board receipt question, only when
  // the other reading names an actual card unit and both questions
  // independently resolve to the same edit field and requested field.
  if (mode === 'research') {
    const compact = (s: string) => s.replace(/[\s，,。！!]/gu, '')
    const verified = recentCardQuestion(compact(local))
    if (verified) {
      const aligned = compact(cloud).replace(/([那这]一?)(\p{Script=Han})/u, (whole, prefix, unit) => {
        const label = ['张', '块', '个'].find((value) => sameLabel(value, unit))
        return label ? prefix + label : whole
      })
      if (recentCardQuestion(aligned) === verified) return local
    }
  }
  // A metric has a short, closed vocabulary. Repair only a homophonic
  // suffix of an otherwise identical inspection. The exact reading must
  // independently be read-only. Never repair a name, an action or a veto.
  if ((mode === 'scheduled' || mode === 'integrations') && protectedInterfaceRead(local)) {
    const fold = (s: string) => s.replace(/[\s，,。？！!?]/gu, '')
    const a = fold(local),
      b = fold(cloud)
    const metric =
      /(占几成|占多少|百分比|有几个|有几条|有几项|各多少|各几个|差多少|差几个|差几条|差几项)(?=(?:你说(?:下|一下|说))?[呗哈啊哦吧]?$)/u.exec(
        a,
      )
    if (metric && a.length === b.length && /任务|插件|技能|条目|列表|结果/u.test(a) && !withdrawnRequest(b)) {
      const i = metric.index,
        j = i + metric[0].length
      const fragment = b.slice(i, j)
      if (
        a.slice(0, i) === b.slice(0, i) &&
        a.slice(j) === b.slice(j) &&
        !danger.test(fragment) &&
        sameLabel(metric[0], fragment)
      )
        return local
    }
  }
  if (/额度|配额|用量/u.test(local)) {
    const read = pairedUsageInspection(cloud, local)
    if (read) return read
  }
  if (!local.includes('别')) return
  const words = (s: string) => s.replace(/[\s，,。！!？?]/gu, '')
  const a = words(local),
    b = words(cloud)
  const stem =
    /^((?:研究)?(?:画布|看板|画板|卡片|列表|页面|屏幕|界面|筛选|分类|排序|内容|条件)(?:请|先)?别)(动|碰|改)[啊呀哦哈]?(.{6,90})$/u.exec(
      a,
    )
  if (!stem || !b.startsWith(stem[1]!) || !b.endsWith(stem[3]!)) return
  const sound = b.slice(stem[1]!.length, -stem[3]!.length)
  if (
    !/^\p{Script=Han}[啊呀哦哈吗嘛]?$/u.test(sound) ||
    /等|停|走|干|删|发|点|做|写|说|算|撤|不|关|开|转|换/u.test(sound)
  )
    return
  if (syllables(stem[2]!).slice(0, 2) !== syllables(sound[0]!).slice(0, 2)) return
  if (!protectedInterfaceRead(local) || !question.test(stem[3]!) || danger.test(stem[3]!) || withdrawnRequest(stem[3]!))
    return
  return local
}

// "Clear the query and keep showing this subset" is a single mutation.
// The named facet must already be active. A discrepancy cannot add or
// change a second filter, even when its label happens to sound similar.
export function clearInCurrentGroup(primary:string,other:string,view:InterfaceSnapshot){
  if(view.surface!=='scheduled'||!view.facts.filters||!view.fields.search)return false
  const split=(text:string)=>/^(.{2,36}?)(还是|继续|照旧|依然)(.{4,13}?)$/u.exec(text.replace(/[\s，,。！!]/gu,'').replace(/[?？]$/u,''))
  const x=split(primary),y=split(other)
  if(!x||!y||/[?？]$/u.test(primary)&&/[?？]$/u.test(other)||
      clearOnly(x[1]!)!=='清空搜索词'||clearOnly(y[1]!)!=='清空搜索词')return false
  const active=view.facts.filters.replace(/^当前选择/u,'').split('、')
  for(const name of [...Object.values(interfaceFields.type),...Object.values(interfaceFields.status)]){
    if(!active.includes(name)||name.startsWith('全部'))continue
    const label=name.endsWith('任务')?name:name+'任务'
    for(const verb of ['只看','只留','仅显示','只显示','只保留']){
      if(x[3]!.startsWith(verb)&&sameLabel(x[3]!,verb+label)&&sameLabel(y[3]!,verb+label))return true
    }
  }
  return false
}

// Some streamed recognizers revise the *first two complete segments*
// in reverse order. Keep only a direction or client address, never the raw partials.
// The last transcript must still agree with the full device command,
// including every digit and unit. Never reorder a user-provided value.
export class DirectionEvidence {
  private first?: string
  private reordered?: string
  private corner?: string

  // A partial may lose 上/下 between the card address and its second
  // dimension. Strengthen the guard to require the previously observed
  // corner. Never fill in a missing direction in either actual reading.
  localGuard(previous: string | undefined, raw: string) {
    if (raw.length > 120 || !/[左右]/u.test(raw)) return extendViewGuard(previous, raw)
    const text = compactBoundary(raw)
    const match = /^((?:请你?|麻烦你?|帮我|给我|把|将|先){0,5}[左右])([上下])?角?((?:卡片|组件)的?[宽高])/u.exec(text)
    if (!match) return extendViewGuard(previous, raw)
    const [,side,vertical,axis] = match
    const address = side! + (vertical ?? '') + axis!
    if (vertical && !previous) {
      if (this.corner === undefined) this.corner = address
      else if (this.corner !== address) this.corner = ''
    }
    if (!this.corner || !this.corner.startsWith(side!) || this.corner.slice(side!.length + 1) !== axis ||
        (vertical && address !== this.corner)) return extendViewGuard(previous, raw)
    const required = this.corner + text.slice(match[0].length)
    if (previous && previous.startsWith(this.corner)) return extendViewGuard(previous, required)
    const guard = extendViewGuard(previous, raw)
    if (!previous && !vertical && guard === text && /[宽高]度也?$/u.test(text)) return required
    return guard
  }

  observe(raw:string){
    const text=raw.replace(/\s+/gu,'')
    if (this.first === undefined) {
      this.first = /^[左右奥]。?$/u.test(text) ? text[0] : ''
      return
    }
    if (this.first === '奥') {
      if (text.startsWith('德赛。奥。')) this.reordered = '德赛。奥。'
      return
    }
    const match=/^([上下]角)。([左右])。/u.exec(text)
    if(this.first&&match?.[2]===this.first)this.reordered=match[0]
  }

  reconcile(final:string|undefined,local:string){
    if(!this.reordered||!this.first||!final||final.length>120)return final
    const compact=final.replace(/\s+/gu,'')
    if(!compact.startsWith(this.reordered))return final
    if (this.first === '奥') {
      // Only a verified leading invocation and the punctuation *before*
      // a structural board address can move. Require identical originals
      // after that point, including all internal whitespace and punctuation.
      const body = final.match(/^\s*德赛。奥。\s*(把|将)。?([左右])。?([上下])(?=角|位置|那张|这张|卡片|组件)/u)
      if (!body) return final
      const request = body.slice(1).join('') + final.slice(body[0].length)
      const device = /^\s*奥德赛[\s，,。]*(.+)$/u.exec(local)
      const sentence = (value: string) => value.replace(/[。！!]\s*$/u, '')
      if (!device || sentence(device[1]!) !== sentence(request) || withdrawnRequest(request)) return final
      return '奥德赛，' + request
    }
    const candidate=this.first+this.reordered.slice(0,2)+compact.slice(this.reordered.length)
    const edit=boardMeasurement(candidate)
    return edit&&edit===boardMeasurement(local)?candidate:final
  }
}
