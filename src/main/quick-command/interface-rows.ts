import { listProjection } from './list-selection'
import { sameLabel } from './interface-sounds'
import { groupLabels, taskGroups } from './interface-facets'
import type { InterfaceList, InterfaceSnapshot } from '../../shared/command-interface'
import { spokenOrdinal } from '../../shared/command-navigation'

const ordinal=/(倒数第?|最后|第|头|前)([1-9]\d?|[一二两三四五六七八九十]{1,3})(?:个|项|条|份|名|张|篇)/gu
function ordinalText(text:string) {
  return text.replace(/[。\s]/gu,'')
    .replace(/(?:最上(?:面|边|方|头)?|顶部|最顶(?:上|端)?)(?:的)?(?:那|这)?(?=[一二两三四五六七八九十1-9][个条项份名张篇])/gu,'前')
    .replace(/(?:最下(?:面|边|方|头)?|底部|最底(?:下|端)?)(?:的)?(?:那|这)?(?=[一二两三四五六七八九十1-9][个条项份名张篇])/gu,'最后')
    .replace(/(?:首尾|头尾)(?=的?(?:任务|工具|项目|文件|组件|技能|插件|应用|记录))/gu,'第一个和最后一个')
    .replace(/(?:首尾|头尾|第一(?:项|条|个)?和末尾)(?:的)?(?:那|这)?(?:两|二|2)?(?:个|项|条|份|名|张|篇)/gu,'第一个和最后一个')
    .replace(/(倒数第?|第)([一二两三四五六七八九十1-9]\d?)(?:的)?(?:那|这)(?:一)?(?=[个条项份张篇])/gu, '$1$2')
    .replace(/(?:开头|首[个项条]|头一[个项条]|最前[面边]?|第一[项条个])(?:和|跟|以及|还有|与)(?:最后|[末莫]尾|末[个项条]|结尾|最末)(?:(?:的)?(?:那|这)?(?:[两2]?[项条个]|俩))?/gu,'第一个和最后一个')
    .replace(/(?:最前[面边]?|开头)(?:的)?(?:那|这)?(?=[一二两三四五六七八九十1-9])/gu,'前')
    .replace(/(?:最末|最后[面边]?)(?:的)?(?:那|这)?(?=[个项条份张篇])/gu,'最后一')
}
export function asksPosition(text:string){
  return !!ordinalText(text).match(ordinal)&&/(?:查|看|哪|名字|名称|标题|叫|啥|什么|说说|告诉|报|念|读|列出|分别|是[谁啥哪]|有没有|还是|状态|类型|属于|开没开|吗|是不是|是不|[?？])/u.test(text)
}

// Recognize a complete spoken row reference even if the user omitted
// the word "list". Only the enclosing page can actually resolve it.
export function positionQuestion(raw:string){
  if(raw.length>72||!asksPosition(raw))return false
  const row=ordinalText(raw).replace(/[，,？?！!]/gu,'')
    .replace(/^(?:请你?|麻烦你?|现在|这里|目前|当前|列表里?|结果里?|排在?|看一?下|帮我|给我|告诉我|念一?下|读一?下){0,6}/u,'')
    .replace(/(?:吧|哦|呀|来着|啊|呢|哈){0,2}$/u,'')
  const reference=row.replace(ordinal,'#')
  return /^#(?:和#)?(?:任务|结果|工具|技能|插件|文件)?(?:的)?(?:分别|各自)?(?:叫什么名?字?|叫啥名?字?|名字|名称|标题|名字是啥|名称是什么|叫什么|是什么|是哪一?个|叫什么来着|啥名|是哪条|叫啥|是什么状态|什么类型|启用了没|有没有启用|开着吗|是不是暂停了)$/u.test(reference)
}

// Ordinals in a question are reads, never a request to open or activate.
// Do not infer the last result from a truncated page.
export function positionsFor(text:string,group:Pick<InterfaceList,'count'>){
  const positions=new Set<number>()
  for(const match of ordinalText(text).matchAll(ordinal)){
    const count=spokenOrdinal(match[2]!)
    if(!count||count>group.count)throw Error('当前结果只有 '+group.count+' 项，请确认序号')
    if(match[1]==='前'||match[1]==='头'||match[1]==='最后'){
      if(count>6)throw Error('一次最多读取六项，请缩小范围')
      const start=match[1]==='最后'?group.count-count:0
      for(let i=0;i<count;i++)positions.add(start+i)
    }else positions.add(match[1]==='第'?count-1:group.count-count)
  }
  if(positions.size>6)throw Error('一次最多读取六项，请缩小范围')
  if(!positions.size)return
  return [...positions]
}

export function positionedNames(text:string,group:InterfaceList){
  if (!asksPosition(text)) {
    // A demonstrative can refer to a single visible result, but never
    // widens to "all names" when a preceding filter did not land.
    const direct =
      /^(?:请你?|帮我|告诉我|现在|当前|这里|目前|看一?下|报一?下|只剩|就剩|剩下){0,5}(?:在?(?:屏幕|列表|结果|画面|页面)上?里?(?:看到|显示|出现)?的?)?(?:这|那)一?[项个条](?:结果|任务|插件|工具|技能|应用)?的?(?:名字?|名称|标题)?(?:叫啥|叫什么|是啥|是什么|是哪条|是哪一个)(?:名|名字)?(?:来着|啊|呀|呢|哈)?$/u
    if (!direct.test(text.replace(/[\s?？!！。,，]/gu, ''))) return
    if (group.count !== 1 || group.names.length !== 1 || !group.names[0])
      throw Error('当前结果没有唯一对应项，请指定序号或名称')
    return '当前唯一一项为' + group.names[0]
  }
  return positionsFor(text,group)?.map(index=>{
    const name=group.names[index]
    if(!name)throw Error('请求的序号不在当前可读范围内，请先缩小筛选范围')
    return '第 '+(index+1)+' 项为'+name
  }).join('，')
}

// Bind predicates before the ordinal to the list, and predicates in
// a question about that row to its attributes. "全局任务的第二个是否暂停"
// asks for the second global task, not the second paused global task.
const attribute = /(?:开|关)(?:着|的)?还是(?:关|开)|启用|起用|开启|打开|[开关](?:着|的)|运行|暂停|完成|全局|组件|状态|类型|种类|开关|开没开|停着/u
const detail = /逐[一项个条]|(?:名字|名称)(?:还有|以及|和|跟|与|[，,、])?(?:开关|启用|状态|类型)|属于|分别|各自|还是|有没|是否|是不是|开没开|是[开关]的|开关|开着没|(?:启用|开启|完成|暂停|执行|运行)了?没|是不$|对吧|没错吧|现在是|哪[类种个]|什么|啥|[吗么呢?？]|状态|类型/u
const inquiry = /读|查|看|确认|告诉|核对|念|报|说说|问|什么|啥|分别|哪|是|没|叫|各自|咋样|[吗么呢?？]/u
const instruction = /(?:请|把|给|帮我|先|再|去|马上|直接|现在)(?:给我|帮我|把|去|就)?(?:开[启关]|暂停|启用|停用|关闭|运行|执行|清除|重置|搜(?!索?(?:出来|到|完|出)的)|切换)|改成|设为|改为|关掉|换到|只看|只留|仅显示|筛出(?!来?的)/u

function prefixGroup(prefix: string, surface: string) {
  if (surface === 'scheduled') {
    const keys = taskGroups(prefix)
    if (keys.length > 1) throw Error('请说清楚是哪个范围里的序号')
    return keys[0]
  }
  prefix=prefix.replace(/(?:启用|开启|打开|开关)(?:的)?(?:状态|情况)/gu,'')
  const off = /(?:未|没(?:有)?|不)启用|关着|停用|禁用/u
  if (off.test(prefix)) return 'off'
  if (/启用|开启|开着/u.test(prefix)) return 'on'
}

const canon = (text: string) => text.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()

// Completed searches identify a set in the current snapshot. The
// classifier and the projector must interpret that set the same way.
// A leading imperative ("筛出已暂停的...") is still an instruction.
const currentResult = /(?:搜(?:索)?|查找?|检索|筛选?|过滤)(?:出来的?|到了?的?|出的|过?的)[,，]?(?:这|那)(?:[一二两三四五六1-6])?[条项个]/u
const statusQuestion = /(?:开关|启用|开启|暂停|完成|执行|运行)(?:状态|了?没(?:有)?|了?吗|了?么|着没)/gu

// Completed-action modifiers ("我刚刚查的那条") bind to
// existing rows. They may never create a new search or change a state.
export function resultObservation(raw:string) {
  const text=canon(raw).replace(/[。,!?、]/gu,'')
  if(text.length>100||!currentResult.test(text)||!rowQuestion(text))return
  const rest=text.replace(currentResult,'结果').replace(statusQuestion,'状态')
  if(/刚才说|假如|如果|别人|同事|取消|不要|不对|算了|别(?!的|为)|提交|密码|验证|私钥|删除|授权|支付|转账|上传|下载|发送|粘贴|点击|重置|改|再搜|再查|输入|运行|执行|清空|设置|切换|关掉|打开|开[启关]|暂停|启用|停用|关闭|把|动手|只看|只留/u.test(rest))return
  return text.replace(/^(?:我|刚才|刚刚|刚|上次|这次|之前|现在|当前|给我|帮我|替我|你){0,5}(?=(?:搜|查|检索|筛|过滤))/u,'')
}

export function rowQuestion(text: string) {
  if(!attribute.test(text)||!detail.test(text)||!inquiry.test(text))return false
  const intent=canon(text).replace(currentResult,'结果').replace(statusQuestion,'状态')
  return !instruction.test(intent)
}

function projectionText(raw:string,local?:string){
  const text=ordinalText(canon(raw).replace(/。/gu,''))
  if(rowQuestion(text)||!local)return text
  // A malformed final state question may still have a complete, identical
  // positional question in both readings. Use the device's question only
  // for that same read; never transfer this normalisation to an action.
  const peer=ordinalText(canon(local).replace(/。/gu,''))
  const stem=(s:string)=>s.replace(/[?,!？]/gu,'').replace(/组建/gu,'组件')
  const head=stem(text).match(/^(.{1,50}还是.{1,18}?(?:现在|目前)(?:开启|启用|暂停|完成|运行))[^,，。]{0,2}$/u)
  if(head&&asksPosition(peer)&&rowQuestion(peer)&&stem(peer).replace(/了?没(?:有)?$/u,'')===head[1])return peer
  return text
}

// In "these three ... — what type is each one?" the number and
// descriptor identify a set of actual rows. The statuses or types after
// the question are alternative column values, not further filters.
function remaining(raw: string) {
  const text = canon(raw).replace(/[,，。!?？]/gu, '')
  const count =
    /^(?:现在|当前|目前|结果里|列表里|这里|这边|一共|最后|只|仅|还|就|请|帮我|给我|看看|看下|看一下|告诉我){0,6}剩(?:下|余)?(?:的)?(?:这|那)?(?:唯一的?)?([一二两三四五六1-6])(?:条|项|个)(?:任务|条目|插件|技能|应用|工具|结果|记录)?(?:的)?(?=名|叫|是|开关|属|类|状|各|分|有没|启|什|啥)/u.exec(
      text,
    )
  return count && spokenOrdinal(count[1]!)
}
function identifiedRows(text: string, group: InterfaceList, local?: string) {
  const count = remaining(text)
  const other = local ? remaining(local) : count
  if (count || other) {
    if (!count || count !== other || count !== group.count || group.count !== group.names.length)
      throw Error('剩余条数与当前结果没有核对上，请确认筛选条件')
    return Array.from({ length: count }, (_, i) => i)
  }
  const span =
    /(?:这|那)(?:里|边)?(?:的)?([一二三四五六两1-6])(?:个|条|项)(.{0,48}?)(?:分别|各(?:自|是)|逐[一条项个]|都是|的(?:开关|状态|类型))/u.exec(
      text,
    )
  if (!span) return
  const size = spokenOrdinal(span[1]!)
  // Separate projected column names from a literal name predicate.
  // "these two tasks, type and status respectively" has no name clause.
  const before = span[2]!.replace(/[,，]/gu, '')
  const prefix = before.replace(
    /^((?:定时任务|任务|插件|技能|应用|条目|记录|工具|结果)?)(?:的)?(?:类型|种类|开关|状态|启用状态|名字|名称)(?:(?:和|与|以及|跟|、)?(?:类型|种类|开关|状态|启用状态|名字|名称)){0,2}$/u,
    '$1',
  )
  const descriptor = prefix
    .replace(/^(?:名(?:字|称)|标题)?(?:里|中)?(?:包含|含有|带有|带|有)/u, '')
    .replace(/(?:的)?(?:定时任务|任务|插件|技能|应用|条目|记录|工具|结果)?(?:的)?$/u, '')
    .replace(/["“”'‘’「」]/gu, '')
  if (group.count !== group.names.length) throw Error('请先缩小范围，才能核对这些条目')
  const indexes = group.names.flatMap((label, i) => (!descriptor || canon(label).includes(descriptor) ? [i] : []))
  if (indexes.length !== size || !size) throw Error('这些条目的名称或数量与当前结果不符，请重新指定')
  return indexes
}

// A second reading may disambiguate an existing *visible* row in a
// question. Require a literal match, an otherwise identical question and
// identical syllables at that position. Never infer a new title or value.
function namedRows(group: InterfaceList, text: string, local?: string) {
  const names = group.names.map(canon)
  const indices = (s: string) => names.flatMap((label, i) => label.length >= 2 && s.includes(label) ? [i] : [])
  const found = indices(text)
  if (!local || local.length > 96) return found
  const clean = (s: string) => canon(s).replace(/[，,。!！?？]/gu, '')
  const x = clean(text), y = clean(local)
  if (x === y || !rowQuestion(canon(local))) return found
  const witness = indices(y)
  if (found.length && witness.length && found.join(',') !== witness.join(',')) {
    throw Error('两次识别指向不同条目，请指定列表中的序号')
  }
  if (found.length || witness.length !== 1 || x.length !== y.length) return found
  const label = names[witness[0]!]!
  const start = y.indexOf(label), end = start + label.length
  if (/^\p{Script=Han}{2,16}$/u.test(label) && x.slice(0,start) === y.slice(0,start) &&
      x.slice(end) === y.slice(end) && sameLabel(x.slice(start,end),label)) return witness
  return found
}

// Report only titles containing the requested word. Do not infer a
// tool's function from the word or change a filter to answer a question.
export function relatedLabel(raw: string) {
  const text = raw.normalize('NFKC').replace(/[\s,。?!]/gu,'')
  const lead = /^(?:请你?|帮我|给我|顺便|再|然后|先|就|看看|确认|核对|看一?下|查一?下|检查){0,6}/u
  const end = /的?(?:那[个些])?(?:工具|插件|技能|应用|项)(?:现在|是|的|各自|是否|都|有没|有没有|已经){0,4}(?:开了没|开着|开没开|启用|开启|开关状态|启用状态|状态)(?:了没|了|吗|有|如何|怎样|是啥|怎么样|啊|呢|吧|呀|哈){0,3}$/u
  if (text.length > 75 || /别|先不|不对|取消|算了|打开|关闭|切换|删除|执行|运行|搜索|安装|卸载|输入|改动|改成|启用它|停用它/u.test(text) || !end.test(text)) return
  const subject = text.replace(lead,'').replace(end,'')
  const label = /^(?:和|与|跟)([\p{Script=Han}a-zA-Z0-9]{2,16})(?:相关|有关)$/u.exec(subject)?.[1] ??
    /^(?:名字|名称|标题)(?:里|中)?(?:有|包含|带)([\p{Script=Han}a-zA-Z0-9]{2,16})$/u.exec(subject)?.[1]
  if(label && /以及|还有|或者|同时|然后|并且|相关|有关|和|与|跟|或|再把/u.test(label))throw Error('请指定一个要核对的关键词')
  return label
}

export function matchingLabels(view: InterfaceSnapshot, raw: string, local?: string) {
  if (view.surface !== 'integrations') return
  const name = relatedLabel(raw)
  if (!name) return
  if (local && name !== relatedLabel(local)) throw Error('请确认想核对的名称')
  const list = view.groups?.results
  if (!list?.attributes || view.busy) throw Error('当前分类还在加载')
  const found = list.names.flatMap((title,i) => {
    if (!title.includes(name)) return []
    const tag = list.attributes?.[i]?.[0]
    if (tag !== 'on' && tag !== 'off') throw Error('无法核对开关状态')
    return [title+'（'+groupLabels[tag]+'）']
  })
  const limit = list.count > list.names.length ? '当前可读的前 '+list.names.length+' 项中，' : '当前列表中，'
  return limit+(found.length ? '名称含“'+name+'”的有'+found.join('、') : '没有找到名称含“'+name+'”的条目')
}

// Treat "A and B are both on, right?" as an assertion about named
// rows. A count or a state filter cannot answer it. No missing row
// may be silently dropped, even when a sibling is a perfect match.
function namedSet(text:string) {
  if (text.length>120 || !/[和跟与、]|以及/u.test(text) || !/都|这俩|这两|这三个/u.test(text)) return
  const head = text.replace(/^(?:帮我|请你?|确认|核对|看一?下|看看|查下|一下|下|问一?下){0,5}/u,'')
  const suffix = /[,，]?(?:(?:这|那)(?:俩|[两二三四五六2-6](?:条|个|项)(?:任务|工具|插件)?))?(?:现在|目前)?(?:是不是|不是|是否|是)?都(?:是|在|已经|还)?(?:开着|关着|开启|启用|运行|暂停|完成|停用|已暂停|已完成|已开启|没开|开的|关的)(?:了|的|着|在|吗|呢|吧|么|没|呀|啊|哈|,|对吧|没错吧|对不对|是不|[?!]){0,8}$/u.exec(head)
  if (!suffix) return
  const names = head.slice(0,suffix.index).split(/以及|[和跟与、]/u)
  if (names.length<2 || names.some(s=>s.length<2 || s.length>52 ||
      /^(?:全局|组件|开启|暂停|完成|已开启|已暂停|已完成)(?:任务)?$|第[一二三四五六0-9]|分类|筛选|关键词/u.test(s)))return
  return names
}

export function readRowAttributes(view: InterfaceSnapshot, raw: string, local?: string) {
  const projection=listProjection(view,raw,local)
  if(projection)return projection
  const picked = matchingLabels(view, raw, local)
  if (picked) return picked
  const groups = view.groups
  // Some recognizers insert a full stop after each word. Collapse it
  // only for a read projection, never inside an input value or an edit.
  const text = projectionText(raw,local)
  if (!groups?.results?.attributes || !rowQuestion(text)) return
  const requested = namedSet(text)
  if (requested) {
    const names = groups.results.names.map(canon)
    if (
      requested.length > 6 ||
      new Set(requested).size !== requested.length ||
      requested.some((label) => names.filter((n) => n === label).length !== 1)
    )
      throw Error('当前列表里没有逐一核对上这些名称，请检查筛选或用序号指定')
    if (local) {
      const peer = namedSet(canon(local).replace(/。/gu, ''))
      if (!peer || peer.join('\n') !== requested.join('\n')) throw Error('两次识别的条目不一致，请核对名称')
    }
  }
  const position = text.search(ordinal)
  let scope = 'results'
  let indexes=identifiedRows(text,groups.results,local)
  const referenced=currentResult.exec(text)?.[0]
  if(referenced&&/搜|查找|检索/u.test(referenced)&&view.facts.search!=='已输入搜索词')
    throw Error('没有正在使用的搜索词，请先核对当前结果')
  if(referenced&&position<0&&!indexes&&/(?:这|那)一?[条项个]$/u.test(referenced)){
    if(groups.results.count!==1||groups.results.names.length!==1)
      throw Error('当前结果没有唯一对应项，请指定序号或名称')
    indexes=[0]
  }
  if (position >= 0) {
    if(indexes)throw Error('请只指定一组条目')
    const prefix = text.slice(0, position)
    const after = text.slice(position)
    if (!attribute.test(after) && !/(?:状态|类型|开关|种类)/u.test(prefix)) return
    // "第一个已完成的任务叫什么" is a filtered name, no attribute projection.
    if (/^(?:第|倒数第?)[一二三四五六七八九十两0-9]{1,3}[个条项](?:已|未|没|全局|组件|开着|暂停|完成)/u.test(after)
        && !/(?:状态|类型|是否|是不是|属于|还是)/u.test(after)) return
    scope = prefixGroup(prefix, view.surface) ?? scope
    const group = groups[scope]
    if (!group) throw Error('无法确认这个范围里的条目')
    indexes = positionsFor(text, group)
    if (indexes?.length === 1) {
      const i = indexes[0]!
      // The asserted label and the position form one reference. A
      // positional lookup alone can leak the state of an unrelated
      // entry after a failed filter or category change.
      const title = canon(group.names[i] ?? '')
      for (const reading of [text, local && canon(local).replace(/。/gu, '')]) {
        if (!reading) continue
        const rest = reading.match(
          /(?:倒数第?|第|最后)[一二三四五六七八九十两0-9]{1,3}[个条项](?:工具|任务|插件)?(?:的?名(?:字|称))?(?:是|叫做?|为)(.{1,70})$/u,
        )?.[1]
        if (!rest) continue
        const claimed = rest.match(
          /^([^,，!?？]{2,52}?)(?:[,，]?(?:它|他|这个工具|这条任务)(?:的|现在|目前|开|启|关|是|在))/u,
        )?.[1]
        const other = group.names
          .map(canon)
          .some((n) => n !== title && n.length >= 2 && rest.startsWith(n) && !rest.startsWith(title))
        if (other || (claimed && claimed.replace(/[“”「」"]/gu, '') !== title))
          throw Error('序号和名称没有指向同一项，请先核对当前列表')
      }
    }
  } else if(!indexes){
    // Match a name only against the labels already read in this snapshot.
    // Identical titles must not be resolved by taking the first occurrence.
    const matches = namedRows(groups.results, text, local)
    if (!matches.length) {
      // Project columns onto the same result rows. Separate aggregate
      // questions ("how many are paused?") must retain their group counts.
      // Quantifying “which entries” before a request for each row is a
      // projection. In “which are running?” the qualifier is a predicate.
      const perRow = text.replace(/(?:有|是|包括|显示|列出)?哪些(?=(?:定时)?(?:任务|条目|结果|记录|插件|应用|技能|工具|项目|选项|文件)(?:[啊呀呢，,？?]|分别|各自|每[个条项]|逐[一条项个]|的(?:类型|种类|开关|状态)))/gu,'')
      if(!/(?:状态|类型|种类|开关|是否启用)/u.test(text) ||
         !/(?:各自|各个|每[个项条]|分别|都(?:念|读|告诉|说)|逐[一项个条]|一条条|(?:名字|名称)(?:还有|以及|和|跟|与|[，,、])?(?:开关|启用|状态|类型))/u.test(text) ||
         /多少|几[个项条]|总数|数量|一共|哪[些个]|共计|能不能/u.test(perRow))return
      scope=prefixGroup(text,view.surface)??scope
      const group=groups[scope]
      if(!group?.count)return
      if(group.count>6||group.names.length<group.count)throw Error('请先缩小范围，一次可以逐项读取六条记录')
      indexes=Array.from({length:group.count},(_,i)=>i)
    } else {
      const names=groups.results.names.map(canon)
      if (matches.length>1&&matches.some(i=>matches.some(j=>i!==j&&names[j]!.includes(names[i]!))))
        throw Error('匹配到多个条目，请指定列表中的序号')
      indexes=matches
      // "What's the status of X, and which other items are active?"
      // Only expand the answer when we have every row. Do not infer the
      // state of an offscreen item from an incomplete preview.
      if(view.surface==='integrations'&&/还(?:有|包括)?哪[几个些]|其他.{0,8}(?:开|启用|关)|除此以外/u.test(text)){
        if(groups.results.count!==names.length||names.length>6)throw Error('请缩小范围，才能核对其他条目的状态')
        indexes=names.map((_,i)=>i)
      }
      if(indexes.length>6)throw Error('一次最多读取六项，请缩小范围')
    }
  }
  if (!indexes) return
  const group = groups[scope]!
  const heading = scope === 'results' ? '' : scope.split('.').map(k => groupLabels[k]).join('') + '中，'
  return heading + indexes.map(i => {
    const name = group.names[i]
    const values = group.attributes?.[i]
    if (!name || !values?.length) throw Error('当前没有显示这一项的完整信息，请先缩小范围')
    return '第 ' + (i + 1) + ' 项' + name + '，' + values.map(k => groupLabels[k]).join('、')
  }).join('。')
}
