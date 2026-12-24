import type { InterfaceFact } from '../../shared/command-interface'
import type { ClientControl } from '../../shared/command-navigation'
import { sameLabel } from './interface-sounds'

type ShellChange = Extract<ClientControl, { kind: 'panel' | 'tab' }>
const clean = (raw: string) => raw.normalize('NFKC').replace(/[\s，,。！!]/gu, '')
const opening = /^(?:嗯|哦|行|好[的啊]?|对了|唉|哎|来|请你?|帮我|替我|给我|麻烦你?|先|现在|这会儿|再){0,6}/u
const end = /(?:就好|就行|一下|下|吧|呗|哈|哦|啊|呀|呢|啦|咯|来着){0,3}$/u
const tabNames = { 工作: 'work', 对话: 'work', 知识库: 'knowledge', 文件: 'files' } as const
const rightSide = /^右(?:侧|边|面|手边|手侧)(?:的)?(?:(?:这|那)(?:一)?(?:个|块)?)?(?:侧边栏|面板|侧屏|侧栏|栏|屏|块)?/u
const tabRole = /(?:页签|标签页?|选项卡)/u

// Only the two literal roles of the *shell* can use pronunciation.
// Never normalize a document title, conversation, file, search, or draft.
function withTabRole(text: string) {
  return text.replace(/([\p{Script=Han}]{2})(?=(?:都|有|选中|开着|分别|还|现在|是|叫|给我|$))/gu, (word) =>
    sameLabel(word, '页签') ? '页签' : word,
  )
}

// Keep incomplete follow-up questions private until every addressed
// control has a complete property. No verb for a write can pass here.
export function pendingShellRead(raw: string) {
  if (raw.length > 100) return false
  // ASR sometimes echoes the boundary syllable while revising a partial.
  // Collapse duplicate layout nouns for *holding* an existing stream
  // only. Never normalize a final, a negation or an action this way.
  const tabs = clean(raw)
    .replace(/[?？]$/u, '')
    .replace(/([栏屏面板侧边部核对签页])\1(?=[左右侧边部面屏栏是有开下对选中]|$)/gu, '$1')
  if (
    rightSide.test(tabs) &&
    /(?:其他|别)的?(?:标|标签|页|选项?)?$/u.test(tabs) &&
    /哪|什么|几个|还有/u.test(tabs) &&
    shellFacts(tabs.replace(/(?:其他|别)的?(?:标|标签|页|选项?)?$/u, '别的标签'))
  )
    return true
  // Keep incomplete readbacks local while the predicate is still being
  // pronounced. These fragments cannot grant permission to act or speak.
  if (
    /^(?:帮我|替我|请)?(?:看看|确认|核对|检查)一?下?(?:[左右底][部边侧]?|和|是|不|否|都|还|展开?|开|关|收起?|面板?|屏|栏|状态?|目前?|现在?){1,26}$/u.test(
      tabs,
    )
  )
    return true
  if (
    /^(?:看看|核对一?下|确认一?下)?(?:刚才|刚刚|上一步)(?:改|调|切换?|换|修改|调整)的?(?:有没?有?|生效?)?(?:生效)?(?:核对?|确认?|检查?|看)?一?下?(?:[左右底][部侧边]?|和|的|选中?|[页叶]签?|对不?){0,16}$/u.test(
      tabs,
    )
  )
    return true
  if (!/[?？吗呢]/u.test(raw)) return false
  const text = clean(raw).replace(/\?/gu, '')
  const next =
    /^(.+?(?:吗|呢|没有|了没|了么|着没|对吧))(?:(?:还有|以及|顺便|再|和)?[左右底][边侧面部下栏屏板手的还现目在前会话列表记录排序分组是按咋怎么啥哪种方式来着]{0,20})?$/u.exec(
      text,
    )
  return !!next && !!shellFacts(next[1]!)
}

// A check after a prior layout operation is a new observation. It
// cannot repeat the old operation. Admit only shell nouns and questions.
export function layoutReview(raw:string){
  const text=clean(raw).replace(/[?？]/gu,'').replace(opening,'').replace(end,'')
  return /^(?:看看|核对一?下|确认一?下|检查一?下)?(?:刚才|刚刚|上一步)(?:的|改的|改完|调的|修改的|换的|切换的|调整的|操作的?)(?:有没有生效|生效了?没|有没有变化|怎么样了?|对不对)(?:(?:核对|确认|检查|看)一?下(?:[左右底][侧部边下]|[左右底][侧部边下][栏屏]|会话|分组|[叶页]签|排序|显示|状态|面板|选的|选中|打开的|的|和|跟|与|还有|、){1,14}(?:对不对|对了没|是不是对的|有没有变))?$/u.test(text)
}

// A trailing protection is part of the command, never permission to
// ignore an unmatched clause. Accept only one complete list preference.
export function isolatedOrder(raw:string) {
  const text=clean(raw).replace(opening,'').replace(end,'')
  const m=/^(?:把|将)?左[侧边](?:边?栏)?的?(.{2})(?:列表)?(?:的)?(?:顺序|排列|分组|显示方式)?(?:改|切换?|调整?|换|设置?)(?:成|回|为|到)?(?:按(?:照)?)?(工作区|目录|时间|最近(?:使用)?)(?:来)?(?:分组|显示|排列|排序|排)?((?:别的|其他|其余|其它)(?:的|地方|部分|设置|条件)?(?:全部|都)?(?:别动|不变|保留|照旧|不动|保持原样))$/u.exec(text)
  if(!m||!sameLabel(m[1]!,'会话')||/时间分组|最近(?:使用)?分组/u.test(text))return
  return {kind:'order' as const,recent:/时间|最近/u.test(m[2]!)}
}

// The whole question must be consumed as a property of a shell control.
// A status question may contain imperative-looking words ("展开收起").
// It can project observations, never authorize even one action.
export function shellFacts(raw: string): InterfaceFact[] | undefined {
  if (raw.length > 105) return
  const where = clean(raw)
    .replace(opening, '')
    .replace(/[?？]$/u, '')
    .replace(end, '')
  if (
    /^(?:确认|看看?|核对|查查?|告诉我|瞧瞧|想知道)?(?:一?下)?(?:咱们|我(?:们)?|这里|这边)?(?:现在|目前|当前|此刻)?(?:是否|是不是|还|已经|正)?(?:在|处在|处于|打开的是|显示的是|用的是|停在)(?:哪(?:一?[个张])?(?:页面|页|应用|模式|位置|里)|哪儿|(?:工作|应用|客户端)?(?:主|首)页|(?:研究看板|研究|演示|表格|笔记|图像|聊天|浏览器|定时任务|插件|知识库)(?:页面|模式|首页|里|页)?)(?:吗|没|对不对|对吧)?$/u.test(
      where,
    )
  )
    return ['page']
  if (!/[左右底下侧]|界面|外观|主题/u.test(raw)) return
  const inventory=clean(raw).replace(opening,'').replace(/[？?。]/gu,'')
  if(/^(?:核对|看看|查查|确认|看)(?:一下|下)?右(?:边|侧|屏)(?:栏|屏|面板)?(?:当前|现在)?(?:已|已经)?(?:开着|打开)(?:的)?(?:页签|标签页|选项卡)(?:是不是|是否是|有哪些|都有|有哪几个)(?:(?:工作|对话|知识库|文件)(?:、|,|，|和|以及)?){0,4}(?:呀|呢|啊|吗)?$/u.test(inventory))return ['tabs']
  const text = clean(raw)
    .replace(/[？?]/gu, '')
    .replace(opening, '')
    .replace(end, '')
    .replace(
      /^(?:我)?(?:看一?下|看看|问一?下|问问|瞧瞧|瞅瞅|查一?下|读一?下|核对一?下|告诉我|想知道|请问|确认一?下)?(?:这会儿|此刻|目前|当前|现在|刚才)?/u,
      '',
    )
  // Parse each independently addressed property before dropping a
  // question boundary. A list of subjects with one shared property is
  // still handled by the original parser below. No unmatched tail may
  // be dropped, and no second instruction can become a read.
  const clauses = text.split(
    /(?:然后|顺便|另外|还有|以及|再|和|也)?(?=[左右](?:边|侧|面|手边)|底(?:部|下)(?:面板|栏))/u,
  )
  if (clauses.length > 1 && clauses.length <= 3 && !clauses.includes('')) {
    const parts = clauses.map((clause) => singleProperty(clause))
    if (parts.every((p): p is InterfaceFact[] => !!p)) {
      // Preserve the shell's existing reporting order (list mode, then panes).
      const fields = new Set(parts.flat())
      return fields.delete('order') ? ['order', ...fields] : [...fields]
    }
  }
  // Keep adjacent coordinated nouns together if only their last
  // member carries the question. A separate edge must have a predicate.
  const parts = text.split(
    /(?<=展开|收起|开|关|打开|关闭|折叠|合上|开着|关着|了)(?:再|另外|还有|以及|和)?(?=[左右底][边侧部下])/u,
  )
  if (parts.length <= 3) {
    const keys = new Set<InterfaceFact>()
    for (const part of parts) {
      const m =
        /^(.+?)(?:现在|目前|这会儿)?(?:是|是不是|有没有|是否|都|还|分别|已经){0,4}(展开|收起|开|关|打开|关闭|折叠|合上|开着|关着)(?:还是(展开|收起|开|关|打开|关闭|折叠|合上|开着|关着))?(?:了|着|呢|吗|没|没有)?$/u.exec(
          part,
        )
      if (!m || (!m[3] && !/是不是|是否|有没有|吗|没/u.test(part))) return singleProperty(text)
      for (const side of m[1]!.split(/以及|还有|跟|和|与|、/u)) {
        const match = /^(左[边侧]|右[边侧]|底[下部])的?(?:侧边栏|侧栏|栏|面板|屏)?$/u.exec(side)
        if (!match) return singleProperty(text)
        keys.add(side.startsWith('左') ? 'left' : side.startsWith('右') ? 'right' : 'bottom')
      }
    }
    if (keys.size) return [...keys]
  }
  return singleProperty(text)
}

function singleProperty(text: string): InterfaceFact[] | undefined {
  const body = text.replace(end, '').replace(/的布$/u, '的不')
  // Questions may suggest a state. Return the actual value even when
  // that suggestion is false, including an active resident tab.
  if (
    /^(?:界面|客户端|外观|主题)(?:的)?(?:主题|模式|外观)?(?:是|用的|用的是)?(?:亮|暗|浅|深)(?:的|色|色模式)?(?:还是|或)(?:亮|暗|浅|深)(?:的|色|色模式)?$/u.test(
      body,
    )
  )
    return ['theme']
  if (
    rightSide.test(body) &&
    /^(?:现在|目前|当前)?(?:还|仍然|已经)?(?:在|是|停在|显示的?)(?:知识库|工作|对话|文件)(?:页面|页签|页|标签页)?(?:吗|吧|对吧?|对不对|是不是|没错吧?)$/u.test(
      text.replace(rightSide, ''),
    )
  )
    return ['tab']
  if(/^左[侧边](?:栏|侧栏|边栏)?的?(?:(?:最近使用|工作区)的?)?会话(?:列表)?(?:现在|目前|当前)?(?:是|用|用的|排|排的|按){0,2}(?:什么|啥|哪种)(?:方式|顺序|排序|次序)(?:排的|排列|显示)?$/u.test(body))return ['order']
  const ordering = /^左[侧边](?:栏|侧栏|边栏)?的?(.{2})(?:列表)?是?(.)(.{1,2}?)(.{1,2}?)的?$/u.exec(body)
  if (
    ordering &&
    sameLabel(ordering[1]!, '会话') &&
    ['按', '用'].some((w) => sameLabel(w, ordering[2]!)) &&
    ['啥', '什么', '怎样', '哪种'].some((w) => sameLabel(w, ordering[3]!)) &&
    ['排', '排序', '排列', '分组', '显示'].some((w) => sameLabel(w, ordering[4]!))
  )
    return ['order']
  // A singular active page and a list of open tabs are different facts.
  // In particular a conjunction introducing another pane is not "all tabs".
  if(rightSide.test(body)&&/^(?:这会儿|现在|当前|目前)?(?:显示|看|选中|停在|打开|激活|切到)(?:着|的)?(?:是|在)?哪(?:一|个|一个|一张)?(?:页|个页签|页签|标签页|选项卡)$/u.test(body.replace(rightSide,'')))return ['tab']
  const visible =
    /^([左右](?:侧|边|手边|面)|底(?:部|下))(?:的)?(?:面板|栏|侧屏|侧栏|侧边栏|屏|抽屉)?(?:现在|目前|这会儿)?(?:还|已经|是|仍然|还在|依然|是不是){0,2}(?:开着|关着|收着|展开着?|打开着?|关了|收起了?|合上了?|折叠了?)(?:了)?(?:吗|么|没|没有|吧|对吧|对不对|的不|不)$/u.exec(
      body,
    )
  if (visible) return [visible[1]!.startsWith('左') ? 'left' : visible[1]!.startsWith('右') ? 'right' : 'bottom']
  if (
    /^左[边侧](?:边?栏|侧栏|侧边栏)?(?:的)?(?:列表|会话|记录)?(?:现在|目前|这会儿)?(?:是|用的|用的是)?(?:按|用)?(?:啥|怎么|咋|哪种|什么|如何)(?:方式|顺序)?(?:在|来)?(?:分组|排列|排序|排)(?:的)?$/u.test(
      body,
    )
  )
    return ['order']
  const order =
    /^(?:左[边侧](?:栏|侧栏|边栏)?|侧边栏)的?(.{2})(?:列表)?(?:现在|目前|当前)?的?(?:是|用的|用的是|正在)?(?:按|用|怎么|怎样|如何)?(?:哪种|什么|啥|怎么|怎样|如何)(?:方式|模式|顺序)?(?:来|在|进行)?(?:展示|显示|排[列序]?|分组|组织)(?:的|着)?$/u.exec(
      text,
    )
  if (order && sameLabel(order[1]!, '会话')) return ['order']

  // A single question can coordinate positions, e.g. both sidebars
  // followed by another edge. Never infer a lower edge from "说一下".
  const visibility =
    /^(.+?)(?:现在|目前|这会儿|当前)?(?:分别|各自|都|各){0,2}(?:是|处于|处在)?(?:什么|啥|哪种|怎样的?|怎么|沙)?(?:展开|收起|开合|开关|折叠)(?:还是|或|跟|和|以及)?(?:展开|收起|关闭|折叠)?(?:的)?(?:状态|情况|现状|了没|着没|了么|了吗)$/u.exec(
      text,
    )
  if (visibility) {
    const keys = new Set<InterfaceFact>()
    for (const side of visibility[1]!.split(/还有|以及|跟|和|与|、/u)) {
      if (/^(?:左右两?|两)[边侧](?:的)?(?:面板|侧栏|侧边栏|栏)?$/u.test(side)) {
        keys.add('left')
        keys.add('right')
      } else if (/^(?:底[下部边]|下[面方边])(?:的)?(?:面板|栏|窗口)?$/u.test(side)) keys.add('bottom')
      else if (/^[左右](?:侧|边|手边|面)(?:的)?(?:面板|栏|侧栏|侧边栏|屏)?$/u.test(side))
        keys.add(side.startsWith('左') ? 'left' : 'right')
      else return
    }
    if (keys.size) return [...keys]
  }
  if (!rightSide.test(text)) return
  const phrase = withTabRole(text.replace(rightSide, '').replace(/(标签页?|页签|选项卡)(?:没|不|没有|没了)$/u,'$1'))
  if (!tabRole.test(phrase)) return
  const current =
    /(?:选中|当前|停在|显示|正在看|选的|激活)(?:的|了)?(?:是|啥|什么|哪个|哪一|哪页|哪张|哪项|什么名字|.{0,2}页签)/u.test(
      phrase,
    )
  const all = /(?:开[着的]|打开|还有|全部|所有|别的|哪些|哪几|一共|多少|几个|分别)/u.test(phrase)
  if (!current && !all) return
  const rest = phrase.replace(
    /给我说|给我念|告诉我|我想知道|帮我|报一?下|念一?下|说一?下|列出|还有|以及|跟|和|也|那|这|右边|右侧|已经|现在|目前|当前|各自|选中|激活|显示|停在|开的|打开(?:了|的|着)|开着|哪些|哪几|哪个|别的|其他|哪一|全部|所有|几个|一共|多少|什么|啥|名字|名称|标签页?|页签|选项卡|分别|给我|有|的|了|叫|都|还|是|个|在|着|啊|呢|呀|说|吗|下/gu,
    '',
  )
  if (rest) return
  return current && all ? ['tab', 'tabs'] : current ? ['tab'] : ['tabs']
}

// Parse one complete assignment per subject. A conjunction or pause is
// optional; the next edge, action and panel noun give the boundary. No
// fallback to an inferred action for a second, unfinished subject.
const subject =
  '([左右](?:边|侧|面|手边)?|底(?:部|下|边)?|下(?:方|边|面))(?:的|那|这|一|块|个){0,4}(?:侧边栏|侧栏|侧屏|栏|屏|面板|边栏|抽屉)'
const verb = '(展开来?|打开|显示|露出来|恢复显示|恢复回来|恢复|收起来|收起|藏起来|折叠|关掉|关闭|隐藏|合上|收回去|收好)'
const objectFirst = new RegExp('^' + subject + '(?:也|再|先|帮我|给我|给|替我|一起|顺便){0,3}' + verb, 'u')
const verbFirst = new RegExp('^' + verb + '(?:一下)?' + subject, 'u')
const locationAfterPanel = new RegExp(subject + verb + '(?:一下)?在', 'u')
export const panelLocation = (raw: string) => raw.length <= 162 && raw.includes('在') && locationAfterPanel.test(clean(raw))

// A complete assignment can end immediately before the next control.
 // Only the structural noun after a fixed tab label may be homophonic.
function tabPrefix(words:string){
  if(!rightSide.test(words))return
  const rest=words.replace(rightSide,'')
  const explicit=/^右(?:侧|边)(?:面板|屏|侧栏|侧边栏)/u.test(words)
  const assignment=/^(?:边)?(?:换|调|改|切换?|选择?)(?:成|回|到|为)?(?:看|显示|打开)?(?:一下)?(知识库|文件|工作|对话)的?(?:这|那)?(?:一)?(?:个|张)?(标签页?|选项卡|页签|[\p{Script=Han}]{1,2}?)??(?=$|然后|再|接着|顺便|还要|同时|并|还有|也|把|将|帮我|替我|给我|先|、|[左右底下](?:部|边|侧|下|方|面))/u.exec(rest)
  if(!assignment || !(assignment[2] ? ['标签','标签页','选项卡','页签','页'].some(label=>sameLabel(assignment[2]!,label)) : explicit))return
  return {tab:tabNames[assignment[1] as keyof typeof tabNames],rest:rest.slice(assignment[0].length)}
}
// A resident name on the left of a transition names the *origin*.
// Complete transitions are handled by layoutProgram. If one is still
// unresolved, never select a known word from inside its target label.
export function incompleteTabChange(raw:string) {
  const words=clean(raw).replace(opening,'').replace(end,'').replace(/^(?:把|将)/u,'')
  if(!/^右(?:栏|屏|侧|边|手边)|^(?:从)?(?:工作|对话|知识库|文件)(?:页签|选项卡|标签页)/u.test(words))return false
  const action=/(?:切换?|调|改|换|转|跳)(?:成|到|去|回|为)/u.exec(words)
  if(!action)return false
  const from=words.slice(0,action.index),to=words.slice(action.index+action[0].length)
  if(/工作|对话|知识库|文件/u.test(from))return true
  if (/^按?(?:最近使用|工作区|目录|时间)/u.test(to)&&!/标签|页签|选项卡/u.test(words))return false
  return /页签|标签|选项卡|页$|文件|知识库|工作|对话/u.test(words)&&
    !/^(?:打开|显示|看)?(?:一下)?(?:工作|对话|知识库|文件)(?:这|那)?(?:一个)?(?:标签页?|选项卡|页签|页)?(?:,?(?:确认|核对)(?:一下)?(?:选中|切换|切过去|切好)(?:了|好)?(?:没|没有|吗|不)[?？]?)?$/u.test(to)
}

export function shellChanges(raw: string): ShellChange[] | undefined {
  if (raw.length > 96 || !/[左右底下]/u.test(raw) || /[?？吗呢]/u.test(raw)) return
  const request = clean(raw)
  // 来着 is a readback or recollection, even without a question mark.
  if (request.includes('来着')) return
  const literal = request.replace(opening, '').replace(end, '')
  let text = literal
    .replace(/(底部|底下|下方|下面)的?(?:这|那)?一?排(?:控制|工具|操作)栏/u, '$1面板')
    .replace(/(左(?:边|侧))的?(?:最近使用的?|最近的?)?会话(?:列表|栏)/u, '$1栏')
  const described = text !== literal
  if (!text || /还是|算了|想问|能否|请问|能不能|可以|别|过|假如|不要|之前|先不|是否|[吗呢]/u.test(text)) return
  // The right-hand target is a closed tab label. Accept a homophone of
  // the structural noun only with an explicit edge, assignment and label.
  const side = text
    .replace(/^(?:把|将)/u, '')
    .replace(/^右(边|侧)(..)(?=改|切|换|调|选)/u, (s, a, role) => (sameLabel(role, '那栏') ? '右' + a + '那栏' : s))
  if (rightSide.test(side)) {
    const to = withTabRole(side.replace(rightSide, ''))
    const tab =
      /^(?:换|调|改|切换?|选择?)(?:成|回|到|为)?(?:看|显示|打开)?(?:一下)?(知识库|文件|工作|对话)的?(?:这|那)?(?:一)?(?:个|张)?(?:标签页?|页签|选项卡)$/u.exec(
        to,
      )
    if (tab) return [{ kind: 'tab', tab: tabNames[tab[1] as keyof typeof tabNames] }]
  }
  const commands: ShellChange[] = []
  let spokenJoin = false
  while (text && commands.length < 3) {
    const prefix = text.match(/^(?:然后|再|接着|还要|同时|并且|并|还有|也|把|将|帮我|替我|给我|先|顺便|、){0,5}/u)![0]
    text = text.slice(prefix.length)
    const tab = tabPrefix(text)
    if (tab) {
      commands.push({ kind: 'tab', tab: tab.tab })
      text = tab.rest
      continue
    }
    const match = objectFirst.exec(text)
    const head = match ?? verbFirst.exec(text)
    if (!head) return
    const location = head[match ? 1 : 2]!,
      action = head[match ? 2 : 1]!
    const panel = location.startsWith('左') ? 'left' : location.startsWith('右') ? 'right' : 'bottom'
    const open = /^(打开|展开来?|显示|露出来|恢复显示|恢复回来|恢复)$/u.test(action)
    commands.push({ kind: 'panel', panel, open })
    text = text.slice(head[0].length)
    if (commands.length === 1 && match) {
      text = text.replace(/^一下(?=然后|再|接着|并且|在)/u,'')
      // 在 and 再 sound the same. A location may never become an
      // action. Require a new, personal imperative and both sidebars.
      if (/^在[帮给替]我[把将][左右]/u.test(text)) {
        spokenJoin = true
        text = text.slice(1)
      }
    }
  }
  if (spokenJoin && (commands.length !== 2 ||
    !commands.some(c => c.kind === 'panel' && c.panel === 'left') ||
    !commands.some(c => c.kind === 'panel' && c.panel === 'right'))) return
  return !text && (commands.length >= 2||commands[0]?.kind==='tab'||described&&commands.length===1) ? commands : undefined
}
