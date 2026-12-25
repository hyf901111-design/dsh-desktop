import { withdrawnRequest } from '../../shared/spoken-navigation'
import { guardedSize, splitConstraint, type Property } from './scene-constraints'
import { sameLabel, syllables } from './interface-sounds'
import { spokenOrdinal } from '../../shared/command-navigation'
import { latestBoardField, singleBoardUndo } from './recent-edit'

// Descriptions contain no document IDs. The same description must resolve
// against a complete inspection of the current, still-bound canvas at commit.
type Axis = 'width' | 'height'
type Side = '左' | '右' | '上' | '下'
export type Address =
  | { kind: 'edge'; side: Side; count?: number }
  | { kind: 'corner'; x: '左' | '右'; y: '上' | '下' }
  | { kind: 'selection'; count?: number }
  | { kind: 'all'; count?: number }
  | { kind: 'receipt'; field: Axis | 'title'; count: number }
  | { kind: 'name'; name: string; side?: Side; selected?: boolean; labelWithRole?:string }
type Dimension = { field: Axis; direction: 1 | -1 }
type Action =
  | { op: 'excerpt'; subject: Address }
  | { op: 'inspect'; subject: Address; field?: Axis; titleOnly?: true }
  | { op: 'compare'; subject: Address; other: Address; field: Axis }
  | { op: 'match'; subject: Address; other: Address; field: Axis }
  | { op: 'rename'; subject: Address; value: string; keep?:Property[] }
  | { op: 'within'; subject: Address; field: Axis }
  | ({ op:'nudge';subject:Address; keep:Property[];bound?:'minimum'|'maximum' } & Dimension)
  | { op: 'set'; preview?: true; field: Axis; subject:Address; amount:string; direction?: number; keep?: Property[] }
  | { op: 'history'; field: Axis; subject: Extract<Address,{kind:'receipt'}> }
  | ({ op: 'delta'; subject: Address; amount: string } & Dimension)
  | { op: 'revertNamed'; qualifier: string }
  | ({ op: 'revert' } & Dimension)

export type CanvasIntent = Action & { witnessOnly?:true }

const sideWords = /^([左右上下])(?:边|侧|手边|头|面|方|端)?(?:的)?(?:(?:这|那)?[一1]?(列|行|排))?$/u
const counted = /(?:这|那)?(?:(俩|[1-9一二两三四五六])(?:[个张块]|张卡片?|块卡片?|个组件)?|[张个块])$/u
const corner = /^([左右])([上下])(?:角|方|边|侧)?$/u
function target(s: string, read = false): Address | undefined {
  const address = s.replace(/的$/u, '').replace(/(?:卡片|组件|卡块|张卡)$/u, (m) => (m === '张卡' ? '张' : ''))
  const number = counted.exec(address)
  const count = number?.[1] === '俩' ? 2 : number?.[1] ? spokenOrdinal(number[1]) : number ? 1 : undefined
  const key = (number ? address.slice(0, number.index) : address).replace(/的$/u, '')
  // The field in "the one I just renamed" is an address, not an
  // instruction to rename anything or a synonym for current selection.
  const prior =
    /^(?:刚刚?|刚才|上一步|上次)(?:刚|才|把)?(?:改|调整?|修改|换|设置?|加|减)(?:了|过)?(主?标题|名字|名称|宽度?|高度?)$/u.exec(
      key,
    )
  if (prior && count) return { kind: 'receipt', field: /标题|名/u.test(prior[1]!) ? 'title' : axis(prior[1]!), count }
  if (/^(?:当前|我|已|刚刚|刚才|现在|目前|手动){0,4}(?:选中|圈选|选定|我选|手选)(?:项|的)?$/u.test(key))
    return { kind: 'selection', count }
  if (read && /^(?:[它他她]|这张|这一个)$/u.test(s)) return { kind: 'selection', count: 1 }
  if (read && /^(?:所有|全部|每一?|各|一共|总共|这|那)?$/u.test(key) && (count || key)) return { kind: 'all', count }
  const c = corner.exec(key)
  if (c && (!count || count === 1)) return { kind: 'corner', x: c[1] as '左' | '右', y: c[2] as '上' | '下' }
  const edge = sideWords.exec(key)
  if (edge && (count || edge[2]) && (!edge[2] || /[左右]/u.test(edge[1]!) === (edge[2] === '列')))
    return { kind: 'edge', side: edge[1] as Side, count }
  if (read) {
    const named = /^(?:([左右上下])(?:边|面|侧|方)(?:的)?(?:那|这)?)?[“《「"]?([\p{L}\p{N}]{2,42})[”》」"]?$/u.exec(
      s.replace(/的$/u, ''),
    )
    if (named) return { kind: 'name', name: named[2]!, side: named[1] as Side | undefined }
  }
}
const axis = (word: string): Axis => (/[宽横]/u.test(word) ? 'width' : 'height')
function diff(verb: string): Dimension {
  return { field: /高|矮|低/u.test(verb) ? 'height' : 'width', direction: /窄|矮|低|减|缩/u.test(verb) ? -1 : 1 }
}
const tail = /(?:就好|就行了?|就可以了?|就够了?|即可|谢谢)?[了哦哈啊呀嘛呗吧]{0,3}$/u
const lead = /^(?:哎|哦|嗯|好|对了|请你?|你?帮我|麻烦你?|替我|给我|先|接着|再|就|只|直接|在当前(?:画布|看板)上){0,7}/u
const protectedScope =
  /(其他|其它|别的|其余|剩下|别处|宽高|宽度和高度|尺寸|宽度?|高度?|纵向|横向|标题|位置|名称|名字)(?:的)?(?:内容|卡片|东西|字段)?(?:啥|什么|全|都|也|可|就){0,3}(?:(?:别|不用|不要|不必|不许|无需|不)(?:再|去)?(?:动|改动?|变动?|调整)|(?:保持|维持)(?:不变|原样|原来的?|不动)|照旧|保留)(?:了)?$/u

// A qualitative resize is one bounded step, never a guessed absolute
// size. Bind one complete target and one axis before reading a direction.
// "Move up" without an explicit height is not a resize.
function nudge(raw:string):CanvasIntent|undefined{
  if (!/[宽高]/u.test(raw) || !/调|拉|放|缩|增|减|变/u.test(raw))return
  const parsed=splitConstraint(raw)
  const words=(parsed?.body??raw).normalize('NFKC').replace(/\s+/gu,'').replace(lead,'').replace(tail,'')
  const limit=/[,。]?(?:(?:但|不过)?(?:别超过|不要超过|不超过|不能超过|不能低于|别低于|不得低于|不要低于|不要超出|别超出|得符合|符合))(?:系统|容许|给定|规定|卡片|允许|该卡片)?的?(宽度?|高度?)?的?(上限|下限|最低限制|最高限制|最大值|最小值)$/u.exec(words)
  const body=limit?words.slice(0,limit.index):words
  const change=/^(?:把|将)?(.{1,46}?)的?(宽度?|高度?)(?:再|稍微|略微|给我){0,2}(?:(?:往|朝|向)([上下大小高低宽窄])(?:调|调节|调整|拉)|(?:调|变|拉|放|缩)([大小高低宽窄])|([增减])(?:加|少)?)(?:一?点(?:儿)?|一些|一档|一小点)?$/u.exec(body)
  if(!change || /(?:缩[大宽高]|放[小低窄])/u.test(body.slice(change[1]!.length)) || /[。?,!]|不|改名|切换|别|没|然后|撤|要不|还是|也许|听|想|试|保持|看看|查|核对|之前|刚才|有人|告诉|说|应该|如果|上次/u.test(change[1]!))return
  const word=change[3]??change[4]??change[5]!
  const field=axis(change[2]!)
  if ((field==='width'?/[高低]/u:/[宽窄]/u).test(word) || (limit?.[1]&&field!==axis(limit[1])))return
  const direction=/[上大高宽增]/u.test(word)?1:-1
  const bound=limit?(/下限|最[低小]/u.test(limit[2]!)?'minimum':'maximum'):undefined
  if(limit && (bound==='minimum' ? direction>0||/超过|超出/u.test(limit[0]) : direction<0||/低于/u.test(limit[0])))return
  const keep=parsed?.keep??[]
  if(!keep.every(k=>k==='other'||k===(field==='width'?'height':'width')))return
  const original=change[1]!
  const subject=target(original,true)
  if(!subject || !['name','selection','corner'].includes(subject.kind))return
  if(subject.kind==='name'&&(subject.side||/^(?:这|那|当前|选中|所有|全部|每|上面|下面|它|他|她)/u.test(subject.name)))return
  if(subject.kind==='selection'&&(subject.count??1)!==1)return
  return {op:'nudge',subject,field,direction,keep,bound}
}

// A preservation clause can narrow a fully specified request. It cannot
// supply the missing action or turn a withdrawal into permission to edit.
function literalIntent(raw: string): CanvasIntent | undefined {
  if (
    !raw ||
    raw.length > 172 ||
    /隐私|机密|私钥|银行卡|身份证|口令|密钥|付款|指令|粘贴|复制|打印|社交|草稿|文件|表格|文档|文本框|网页|演示|幻灯|图片|图像|笔记|窗口|屏幕|浏览器|页签|侧栏|侧[边面]栏|菜单|知识库|PPT|密码|支付|验证码|授权|转账|提交|发送|发给|删除|如果|要是|的话|算了|(?<!对)不对|算啦|我说|[他她]说|听说|听到|建议|告诉[他她]|有人|同事|朋友|刚才说|等一下|先停|取消|说错|开玩笑|假如|先别|停一下|别听/iu.test(
      raw,
    )
  )
    return
  const words = raw
    .replace(/[\s，、,。！？!?]/gu, '')
    .replace(lead, '')
    .replace(tail, '')
  // Independent questions about a selection can establish a short-lived
  // reference. A subsequent pronoun must use that reference, not whatever
  // happens to have been clicked in the meantime.
  const measure =
    /^(?:看看?|查查?|读|核对|告诉我|量|确认)?(?:一下|下|一遍)?((?:当前|我|已|刚刚|刚才|现在|目前|手动){0,4}(?:选中|圈选|选定|我选|手选)(?:项|的)?(?:这|那)?(?:[一二两三四五六1-6]?[张个块])?(?:卡片|组件|卡块)?)(?:的|现在|当前|目前|实际){0,3}(宽度?|高度?|尺寸|宽高)(?:的)?(?:具体)?(?:数值|值)?(?:现在|目前|当前)?(?:各自|分别|都)?(?:是|有)?(?:多少|几|多大)(?:个?像素)?(?:来着|呢)?$/u.exec(
      words,
    )
  if (measure) {
    const subject = target(measure[1]!, true)
    if (subject?.kind === 'selection')
      return { op: 'inspect', subject, ...(!/尺寸|宽高/u.test(measure[2]!) && { field: axis(measure[2]!) }) }
  }
  // A request to evaluate a proposed size is read-only. Retain that
  // distinction in both witnesses throughout resolution and validation.
  const proposal =
    /^(?:(?:我想|我要|我打算|想要|想|要)(?:把|将)?|把|将)?(?:调整?|设置?|改)?(.{2,32}?)(?:的)?(宽度?|高度?)(?:调整?|设置?|改)?(?:成|为|到)([零一二两三四五六七八九十百千0-9]{1,8})(?:个?像素|px)?(?:没问题吧|有问题吗|会不会重叠|可以吗|行不行|行吗|合适吗|允许吗)$/iu.exec(
      raw.replace(/[\s，、,。！？!?]/gu, '').replace(lead, ''),
    )
  if (proposal && !/[\d零一二两三四五六七八九十百千][，、,。！？!?]+[\d零一二两三四五六七八九十百千]/u.test(raw)) {
    const subject = cardReference(proposal[1]!)
    if (subject && ['selection', 'corner', 'name', 'edge'].includes(subject.kind))
      return { op: 'set', preview: true, subject, field: axis(proposal[2]!), amount: proposal[3]! }
    return
  }
  const qualifiedUndo =
    /^(?:把|将)?(?:刚才|刚刚|上一步|上次)(?:改动?|调整?|修改)(?:了|过)?([\p{L}\d]{2,40}?)的?(?:那|这)(?:一)?(?:步|次)(?:操作|改动|修改|调整)?(?:给我?|帮我)?(?:撤回|撤销|还原|回退)(?:掉)?$/u.exec(
      words,
    )
  if (
    qualifiedUndo &&
    !/[?？]|要不|能否|还[是否]|没|别|不|[他她我]说|之前|可能|等会|然后|之后|再改|还是|怎么|吗|说过|也许|假如|可以|[和跟与]|保留|重新|撤错|不用|不要|哪/u.test(
      raw,
    )
  )
    return { op: 'revertNamed', qualifier: qualifiedUndo[1]! }
  const namedRead =
    /^(?:问一?问|查一?查|请问|看看|告诉我|核实|看一下|读一下)?([\p{L}\d]{2,40}?)(?:的|那张|这个|这张)?(?:卡片|卡块|组件)(?:的|现在|当前|目前|实际){0,3}(宽度?|高度?)(?:是|有)?(?:多少|几)(?:个?像素)?(?:吗|呢|来着)?$/u.exec(
      words,
    )
  if (
    namedRead &&
    !/要改|调到|改成|选[中定]|第|左|右|上面|下面|顶[上端]|改动|撤[回销]|删除|换成|别|不|名字|标题|那[张个]|或者|[,，]|[和与跟]|我们|[说让]|刚才|几张/u.test(
      namedRead[1]!,
    )
  ) {
    const named = target(namedRead[1]!, true)
    if (named?.kind === 'name') return { op: 'inspect', subject: named, field: axis(namedRead[2]!) }
  }
  const limits =
    /^(?:查|看|看看|确认|核对|检查)?(?:一?下)?(?:现在|当前|目前)?(?:这|那)?(所有|全部|[一二两三四五六七八1-8])(?:[张个块])?(?:卡片|组件|卡块)的?(宽度?|高度?)(?:是否|是不是)?(?:都|全部)?(?:还)?在(?:各自)?(?:允许|规定|要求|许可|支持)的?(?:区间|范围)(?:之?内|里|中)?(?:吗|不|没|对吗|呢)?$/u.exec(
      words,
    )
  if (limits)
    return {
      op: 'within',
      field: axis(limits[2]!),
      subject: { kind: 'all', count: spokenOrdinal(limits[1]!) || undefined },
    }
  const measurement =
    /^(?:读|看|量|查|核实|告诉我)(?:一下|下|一眼)?(?:当前|现在)?选中的?(.{2,28}?)(?:的|现在|当前){0,3}(高度?|宽度?)(?:数值|值)?(?:是|有)?(?:多少|几)(?:个?像素)?(?:呀|呢|啊|来着)?$/u.exec(
      words,
    )
  if (measurement) {
    const named = target(measurement[1]!, true)
    if (named?.kind === 'name' && !named.side)
      return { op: 'inspect', subject: { ...named, selected: true }, field: axis(measurement[2]!) }
  }
  // A spoken selection can precede or follow its reporting verb. Accept
  // only an anchored set of fields and keep this path strictly read-only.
  const changeReport =
    /^(?:请|帮我|看一?下|看看|核对一?下|查一?下|读一?下|说一?下|告诉我){0,4}(.{4,23}?)(?:的)?(?:目前|现在|当前|之前|原来)(?:跟|和|与|以及)(?:之前|原来|现在|目前|当前)的?(宽度|高度)(?:分别|各自|都)?(?:是|有)?(?:多少|几|多大|多高|多宽)(?:个?像素)?$/u.exec(
      words,
    )
  if (changeReport) {
    const subject = target(changeReport[1]!),
      field = axis(changeReport[2]!)
    if (subject?.kind === 'receipt' && subject.field === field) return { op: 'history', field, subject }
    return
  }
  const selected = words.match(
    /^(?:(?:请|帮我)?(?:看一?下|看看|念|读|查|核对|说|报|告诉我)(?:一下|下|一遍|出来)?(?:把|将)?|把|将)?(.{2,27}?)(?:的|叫(?:什么|啥)?)?((?:名称|标题|名字|宽高|高度|宽度|尺寸)(?:(?:和|跟|以及|还有|与)?(?:名称|标题|名字|宽高|高度|宽度|尺寸)){0,3})(?:各自|分别|都)?(?:念|读|报|核对|说|告诉我|是(?:啥|什么)|有多[宽高大])?(?:出来|一下|一遍|给我|下)?$/u,
  )
  if (selected && /看|查|核对|报|念|读|说|告诉我|叫什么|叫啥|是啥|是什么|有多/u.test(words)) {
    const subject = target(selected[1]!, true)
    if (subject?.kind === 'selection')
      return { op: 'inspect', subject, ...(!/宽|高|尺寸/u.test(selected[2]!) && { titleOnly: true as const }) }
  }
  // A request may name a band first, with the request to report at
  // either end. Consume all property words; a title never supplies a verb.
  const summary =
    /^(?:(?:请|帮我|给我|看一?下|看看|核对(?:一?下)?|检查|确认|说一?下|查一?下|瞅瞅|报一?下){1,4})?(?:最后|现在|目前|当前)?(?:这|那)?(.{2,19}?)(?:的|各自|分别|都|现在|实际){0,5}((?:(?:的|和|与|以及|还有|跟)?(?:实际)?(?:名字|名称|标题|尺寸|大小|宽高|高度|宽度)){1,5})(?:各自|分别|都)?(?:是多少|都是多少|是啥|是什么|对不对|是不是一致)?(?:帮我|给我)?(?:瞅瞅|看一?下|看看|核对一?下|说一?下|报一?下)?$/u.exec(
      words,
    )
  if (summary && /瞅瞅|看|查|核对|检查|确认|说|报|多少|是啥|是什么|对不对/u.test(words)) {
    const subject = target(summary[1]!.replace(/(?<=[张块个])这(?=卡片|组件)/u, ''), true)
    if (
      subject &&
      (subject.kind === 'edge' || subject.kind === 'corner') &&
      /名|标题/u.test(summary[2]!) &&
      /宽|高|尺寸|大小/u.test(summary[2]!)
    )
      return { op: 'inspect', subject }
  }
  const reading = /^(?:看[一]?看|看|查查|查|核[对实]|确认|检查|报|念|说|读)(?:一下|下|一遍)?/u.exec(words)
  if (reading) {
    const body = words
      .slice(reading[0].length)
      // A streaming segment can put a coordinating word after the
      // question mark. Only restore it in a read between two anchored
      // subjects. The witness and the measured relative side still have
      // to match. Never rearrange a mutation or a free-form value.
      .replace(/^([他她它])([上下左右](?:面|方|边|侧).{2,45}的?[宽高]度?比哪.{1,24})(跟|与|和)$/u, '$1$3$2')
      .replace(/(?<=[这那][一二两三四五六1-6])\p{Script=Han}(?=的?(?:名称|标题|宽度|高度|尺寸))/gu, (word) =>
        sameLabel(word, '张') ? '张' : word,
      )
      .replace(/(?:就|先)?不(?:再|要|用)?(?:改动?|修改|动|调整)$/u, '')
    if (/改|设为|替换|撤[销消回]|还原|增加|减小|缩小|扩大|拉高|删|不想|别|不用|不需要/u.test(body)) return
    const pair =
      /^(.{1,42}?)(?:跟|与|和|比)(.{2,56}?)的?(宽度?|高度?)(?:比[较起来]*)?.*(?:更[宽高窄低]|差多少|相差|差距|相同|一样|一致|哪个大|哪个小|差几)/u.exec(
        body,
      )
    if (pair) {
      const subject = target(pair[1]!, true),
        other = target(pair[2]!, true)
      if (subject && other) return { op: 'compare', subject, other, field: axis(pair[3]!) }
      return
    }
    const list =
      /^(.{1,32}?)(?:的)?(?:现在|当前|各自|各自现在)?(?:的)?(名称|名字|标题|宽高|宽度|高度|大小|尺寸)(.*)$/u.exec(body)
    if (list && !/坐标|顺序|位置|遮挡|重叠|锁定|排列|第|选中|格式|间距|能否|可不可以|对齐/u.test(list[3]!)) {
      const subject = target(list[1]!, true)
      if (
        subject &&
        subject.kind !== 'name' &&
        (subject.kind === 'edge' || subject.kind === 'all') &&
        /一样|相同|相等|一致|差多少|各自|分别|都|大小|尺寸/u.test(body)
      )
        return { op: 'inspect', subject, field: /^(?:宽度|高度)$/u.test(list[2]!) ? axis(list[2]!) : undefined }
    }
    return
  }
  if (
    /不对|[?？吗呢]|咋|怎么|能不能|可不可以|是不是|有没|能否|可能|大概|好像|似乎|或[者是]|要不|不知|商量|本来|希望|打算|我想|要不要|考虑|不用了|不必了|别动了哈$/u.test(
      raw,
    )
  )
    return
  // In "撤回刚才的加宽，名字和上边的高度保留" only the previous
  // dimension may change. The protected axis is checked here, every
  // unchanged card and field is verified on the post-edit inspection.
  const undoStep =
    /^(?:撤[销消回]|退回|还原|回退)(?:上一步|刚才|刚刚|上次)的?(?:那次)?(加宽|增宽|缩窄|加高|增高|降低|增加宽|增加高|减小宽|减小高)度?的?(?:那|这)?一?(?:步|次|下|操作)(?:(?:新|原来|刚改的)?(?:名字|标题|名称)(?:跟|和|与|还有))?(?:[上下左右](?:方|边|面|侧)?的?(?:那|这)?一?[行列排牌])?的?(宽度|高度)(?:都|也|得|要|给我){0,3}(?:保留|留着|不动|保持原样)$/u.exec(
      words,
    )
  if (undoStep) {
    const dim = diff(undoStep[1]!)
    if (dim.field !== axis(undoStep[2]!))
      return { op: 'revert', ...dim, ...(words.includes('牌') ? { witnessOnly: true as const } : {}) }
    return
  }
  const inverse =
    /^(?:退回|撤回|撤[销消]|还原|回退)(?:上|最后|刚才|刚刚)(?:一|那|这)?(?:次|下|步)(?:的)?(加高|拉高|增高|加宽|增宽|变窄|缩窄|降低|变矮)(?:操作)?(?:就行|就好)?(?:(?:之前|先前|原来)(?:的)?(?:改名|等宽|等高|标题|宽度|高度|调整|位置|尺寸|名称|改动|修改|和|何|跟|与|还有){1,8}的?(?:都|也)?(?:要|得|给我)?(?:保留|留着|不动))?$/u.exec(
      words,
    )
  if (inverse) return { op: 'revert', ...diff(inverse[1]!) }
  const previous =
    /^(?:上次|上一步|刚刚|刚才|刚才那次)(?:的|把卡片)?(加高|拉高|增高|加宽|增宽|变窄|缩窄|降低|变矮)(?:的)?(?:操作|这一步|那一步)?(?:还是|帮我|给我|请)?(?:撤回|退回|还原|撤销|撤消)(?:掉)?$/u.exec(
      words,
    )
  if (previous) return { op: 'revert', ...diff(previous[1]!) }
  const relative = nudge(raw)
  if (relative) return relative
  // A definite unit or an explicit confirmation can qualify a single
  // numeric assignment. Resolve the *full* title before treating it as a
  // write. Never drop extra clauses, other units, or a relative direction.
  const explicit =
    /^(?:把|将)([\p{L}\d]{2,36}?)的(宽度|高度)(?:调(?:整)?|设(?:置)?|改)(?:为|到|成)([1-9]\d{1,3}|[一二两三四五六七八九十百千零]{2,8})(?:个?(?:像素|px)(?:就这么定)?|(?:个?(?:像素|px))?就(?:定|按|用|是)?(?:这个|这一个)(?:数值|大小|尺寸|数字|值|数)(?:定)?)$/iu.exec(
      words,
    )
  if (
    explicit &&
    !/[?？]/u.test(raw) &&
    !withdrawnRequest(raw) &&
    // Keep the whole demonstrative for currentCard, including 块
    // and 个. Its selection and literal-title guards must run together.
    !/^现在的?这(?:[一1]?[张个块])?(?:卡片|组件|卡块)$/u.test(explicit[1]!) &&
    !/别|没|不|想|应该|可以|然后|顺便|问|说|报[一出]|查看|检查|假设|第|选中|选定|当前|所有|全部|张|[和与跟]|那[个张]|[最左右]|这张|这个卡片|标题|位置/u.test(
      explicit[1]!,
    )
  ) {
    const named = target(explicit[1]!, true)
    if (named?.kind === 'name' && !named.side)
      return { op: 'set', subject: named, field: axis(explicit[2]!), amount: explicit[3]! }
  }
  const size = guardedSize(raw)
  if (size) {
    const named = target(size.label, true)
    if (named?.kind === 'name' && !named.side)
      return {
        op: 'set',
        field: size.axis,
        amount: size.amount,
        direction: size.direction,
        keep: size.keep,
        subject: { ...named, selected: size.selected, labelWithRole: size.label },
      }
  }
  const guard = protectedScope.exec(words)
  const targetPhrase = guard ? words.slice(0, guard.index) : words
  const head = targetPhrase
    .replace(tail, '')
    .replace(/^(?:把|将)/u, '')
    .replace(/(?<=像素)\p{Script=Han}$/u, (sound) => (guard && /^h(?:a|an|ang)$/u.test(syllables(sound)) ? '' : sound))
  if (/不|没|别|取消|重新|再把|然后|接着|如果|顺便|同时|错误|等会|算了|撤回|停一停/u.test(head)) return
  const protectedField =
    guard && (/宽|高|向/u.test(guard[1]!) ? axis(guard[1]!) : /名|标题/u.test(guard[1]!) ? 'title' : undefined)
  const protectedBoth = !!guard && /^(?:宽高|宽度和高度|尺寸)$/u.test(guard[1]!)
  if (!protectedBoth) {
    // A numeric size without a unit can be absolute only if the
    // opposite axis is explicitly fixed and an entire row is specified.
    const value =
      /^(.{2,30}?)的?(宽度?|高度?)(?:统一|全部|都|分别|各自|一起|再|先|也|给我){0,3}(调到|调整到|设为|设置成|改成|改为|设成|统一到|统一为|增加|加上|加|减少|减去|减)([一二两三四五六七八九十百千零0-9]{1,8})(?:个?(?:像素|px))?$/iu.exec(
        head,
      )
    if (value) {
      const subject = target(value[1]!),
        field = axis(value[2]!),
        amount = value[4]!
      if (
        subject &&
        field !== protectedField &&
        (/(?:像素|px)$/iu.test(head) ||
          (subject.kind === 'edge' &&
            !!subject.count &&
            protectedField === (field === 'height' ? 'width' : 'height') &&
            !/加|减/u.test(value[3]!) &&
            !/[?？%％]|[0-9][，,。][0-9]/u.test(raw))) &&
        (subject.kind === 'receipt' || subject.kind === 'edge' || (guard && subject.kind === 'corner'))
      ) {
        if (/加|减/u.test(value[3]!))
          return { op: 'delta', subject, field, amount, direction: /加/u.test(value[3]!) ? 1 : -1 }
        return { op: 'set', subject, field, amount }
      }
    }
  }
  const align =
    /^(.{1,32}?)(?:的)?(宽度?|高度?)(?:都|统一|全部|一起|给我|也){0,3}(?:调[整改]?|改|弄|设[置]?|变)(?:到|为|成)(?:跟|与|和)(.{2,28}?)(?:的)?(宽度?|高度?)?(?:相同|一样|一致|相等)$/u.exec(
      head,
    )
  if (align) {
    const subject = target(align[1]!),
      other = target(align[3]!),
      field = axis(align[2]!)
    if (
      subject &&
      other &&
      !protectedBoth &&
      field !== protectedField &&
      (!align[4] || field === axis(align[4])) &&
      (subject.kind === 'edge' || (subject.kind === 'selection' && (subject.count ?? 0) > 1) || guard)
    )
      return { op: 'match', subject, other, field }
    return
  }
  const delta =
    /^(.{1,32}?)(?:的)?(上下|左右|横向|纵向)?(?:再|都|分别|各自|各|统一|一起|给我){0,3}(拉高|加高|增高|加宽|增宽|拉宽|变窄|缩窄|降低|变矮)([一二两三四五六七八九十百千零0-9]{1,8})(?:个)?(?:像素|px)$/iu.exec(
      head,
    )
  if (delta) {
    const subject = target(delta[1]!),
      change = diff(delta[3]!)
    if (
      subject &&
      !protectedBoth &&
      protectedField !== change.field &&
      (!delta[2] || (/左右|横/u.test(delta[2]) ? 'width' : 'height') === change.field)
    )
      return { op: 'delta', subject, amount: delta[4]!, ...change }
    return
  }
  // Literal names use the original string. Only a delimited, complete
  // preservation suffix permits stripping a spoken trailing filler.
  if (guard && protectedField !== 'title') {
    const plainName = (s: string) =>
      s.replace(
        /(?:“([\p{L}\p{N}]{2,46})”|「([\p{L}\p{N}]{2,46})」|"([\p{L}\p{N}]{2,46})"|《([\p{L}\p{N}]{2,46})》)$/u,
        (_match, a, b, c, d) => a || b || c || d,
      )
    const phrase = plainName(targetPhrase)
    const name =
      /^(.{1,26}?)(?:的)?(?:主?标题|名称|名字|名)(?:更改|修改|改|换|设[置]?)(?:为|成)([\p{L}\p{N}]{2,46})$/u.exec(
        plainName(head),
      )
    if (
      !name ||
      !raw.includes(name[2]!) ||
      (!phrase.endsWith(name[2]!) &&
        !/^(?:就行了?|就好|即可|就可以了?)[哦哈啊呀吧]*$/u.test(
          phrase.slice(phrase.lastIndexOf(name[2]!) + name[2]!.length),
        )) ||
      /需要|确认|继续|试试|看看|动|保留|打开|换成|改成|留着|叫做|完成|就好|就行|改为|[啊吧呀哈哦呗]$/u.test(name[2]!)
    )
      return
    const subject = target(name[1]!)
    if (!subject && protectedBoth && /的(?:主?标题|名字?|名称)(?:更改|修改|改|换|设置?)(?:为|成)/u.test(head)) {
      const exact = target(name[1]!, true)
      if (
        exact?.kind === 'name' &&
        !exact.side &&
        !/^(?:选中|当前|所选|第|这|那|所有|全部|刚才|之前|刚刚|上次|上面|下面|它|他|她)/u.test(exact.name) &&
        !/不|改|别|然后|删除|复制|停|取消|同时|换|不对|撤|再|原样|维持|保持/u.test(name[2]!)
      )
        return { op: 'rename', subject: exact, value: name[2]!, keep: ['height', 'width'] }
    }
    if (subject?.kind === 'corner' || (subject?.kind === 'selection' && (subject.count ?? 1) === 1))
      return { op: 'rename', subject, value: name[2]! }
  }
}

// In a fixed geometry command a recognition may spell an operation with
// a homophone. Keep it eligible for review only. Require a literal verb
// in the other stream, and resolve both complete frames against the same
// board before allowing a mutation. Never change names, addresses or data.
function cardReference(label: string): Address | undefined {
  const address = target(label, true)
  if (address?.kind !== 'name') return address
  if (!/(?:卡片|组件|卡块)$/u.test(label)) return address
  const name = label.replace(/(?:的)?(?:这|那)?(?:一?[个张块])?(?:卡片|组件|卡块)$/u, '')
  if (!name || /^(?:它|他|这|那|第[一二两三四五六1-6])$/u.test(name)) return
  return { kind: 'name', name, labelWithRole: label }
}

// Body access is scoped to one uniquely named card or an explicit
// selection. A report is inert without a separate request to inspect it.
function bodyInquiry(raw: string): CanvasIntent | undefined {
  if (raw.length > 120 || !/(?:正文|内容|写|情况|摘要|详情)/u.test(raw)) return
  const words = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[?。!啊呀呗吧呢]+$/u, '')
  if (
    /假如|如果|别|没让|不想|先不|不要|算了|取消|撤销|重命名|改[下为成]|删除|发送|密码|验证码|私钥|粘贴|复制|发给|支付|转账|教我|稍等|等会|口误|暂缓|改动/u.test(
      words,
    )
  )
    return
  const note =
    /^(?:同事|有人|他们?|她们?)说([\p{L}\d_+-]{2,36}?)(?:这[张个])?(?:卡片|组件)?(?:的)?(?:内容|数据|数字|文字)(?:有问题|不对|有误|有点问题),?(?:麻烦你?|请你?|帮我|给我)(?:核对|确认|查查?|看看?|读读?)(?:一?下)?它的(?:具体)?(?:内容|情况|摘要|详情|正文)$/u.exec(
      words,
    )
  const q =
    /^(?:请你?|麻烦你?|帮我|给我|先|现在|那|把){0,5}(?:(?:查查?|看看?|读读?|念|念出|读出|报出|说说|告诉我)(?:一?下|一遍|出来)?(?:这张|那张)?)?(.{2,38}?)(?:的)?(?:正文|内容|摘要|详情|具体情况|写了什么|写的什么)(?:是(?:什么|啥)|写了什么|写的什么|说了什么|念出来|读一下|读出来|给我看看)?$/u.exec(
      words,
    )
  if (
    !note &&
    (!q ||
      !/(?:读|念|报出|看看|查|说说|告诉我|什么|是啥)/u.test(words) ||
      /刚才|说过|[他她我你]说|同事|有人|转述/u.test(words))
  )
    return
  const label = note?.[1] ?? q![1]!
  if (!note && !/(?:卡片|组件|选中|圈选|卡块)/u.test(label)) return
  const subject = note ? { kind: 'name' as const, name: label } : cardReference(label)
  if (!subject || !['corner', 'selection', 'name'].includes(subject.kind)) return
  return { op: 'excerpt', subject }
}

export function canvasIntent(raw:string):CanvasIntent|undefined{
  if (latestBoardField(raw) || singleBoardUndo(raw)) return // Board history owns a one-field undo.
  const detail=bodyInquiry(raw)
  if(detail)return detail
  // A read-only comparison can be clarified after a pause. Bind the
  // two original nouns and the original axis; no editing verb may survive.
  if (raw.length <= 120 && /(?:谁|哪张|哪个)(?:更|比较)?[大小]/u.test(raw)) {
    const pair =
      /^(?:请你?|帮我|查一下|核实|比较一下|看看|看一下|对比一下|问一下){0,4}([\p{L}\d]{2,34}?)(?:跟|与|和)([\p{L}\d]{2,34}?)的(宽度|高度)(?:哦?不对|我是问|我想问)?(?:谁|哪张|哪个)(?:更|比较)?[大小][呀啊呢]?$/u.exec(
        raw.replace(/[\s，,。？！!?]/gu, ''),
      )
    if (
      pair &&
      !/说|告诉|调|改|换|回退|还原|撤|设[置定为成]|停止|取消|有[人谁]|[他她]们?|算了|不|先别|想|要|然后|之后|任务|点击|如果|等一下|建议|表格|笔记|演示|导航|窗口|面板|布局|文件|草稿|第|选中|[左右]|删除|打开|跳转|复制|发送|支付|截屏|导入|发给|先停|刚才|讨论/u.test(
        pair[1]! + pair[2]!,
      )
    ) {
      const subject = target(pair[1]!, true),
        other = target(pair[2]!, true)
      if (subject?.kind === 'name' && other?.kind === 'name')
        return { op: 'compare', subject, other, field: axis(pair[3]!) }
    }
  }
  const literal = literalIntent(raw)
  if (literal) return literal
  if (
    !raw ||
    raw.length > 150 ||
    !/(?:宽|高|尺寸|像素)/u.test(raw) ||
    /别想|等等|不对|没|不是|标题|名称|名字|如果|刚才|有人|他说|她说|我说|别把|别将|不要把|算了|删|发给|怎么|[?？]/u.test(
      raw,
    )
  )
    return
  const frame = raw.replace(/[\s，,。！!]/gu, '')
  // Filler following the complete protected axis is outside the
  // assignment. Never accept a repaired ending as the only evidence.
  const suffix = /(?:保持|维持)(?:原来的?|原样|不变)(\p{Script=Han}{2})$/u.exec(frame)
  if (suffix && sameLabel(suffix[1]!, '就行')) {
    const step = literalIntent(frame.slice(0, -2))
    if (step?.op === 'set' && step.subject.kind === 'edge') return { ...step, witnessOnly: true }
  }
  const match = /(?:宽度?|高度?)(?:都|统一|全部|一起|也)?(\p{Script=Han}{2})(?=[跟与和])/u.exec(frame)
  const lead = /^(\p{Script=Han}{2})(?=[上下左右])/u.exec(frame)
  const candidates: [RegExpExecArray | null, string[]][] = [
    [match, ['改成', '改为', '设为', '设成', '调成', '调到', '变为']],
    [lead, ['只把', '只将', '先把', '请把', '帮我', '给我']],
  ]
  for (const [hit, words] of candidates) {
    if (!hit) continue
    const sound = hit[1]!
    const canonical = words.filter((token) => sameLabel(token, sound))
    if (canonical.length !== 1 || canonical[0] === sound) continue
    const end = hit.index + hit[0].length
    const step = literalIntent(frame.slice(0, end - sound.length) + canonical[0] + frame.slice(end))
    if (step && (step.op === 'match' || step.op === 'delta')) return { ...step, witnessOnly: true }
  }
}

// Keep uncertain samples on-device until the qualifier is finished.
// Reuse the object resolver's grammar to prove a completion is possible.
// No partial prefixes can be dispatched and a lost objection stays lost.
// A streaming recognizer can briefly drop one syllable in “分别是多少”.
// A complete timestamp pair + property already fixes a read-only target.
// Carry its identity while waiting; only a full question may be answered.
export function canvasHistoryRead(raw:string,partial=false){
 if(raw.length>100||!/(?:之前|原来)/u.test(raw)||!/(?:现在|目前|当前)/u.test(raw))return
 const tail=/(?:宽度|高度)(?:各自?|分别?|别|都)?(?:是|有)?(?:多[少大高宽]?|几)?[?？]*$/u
 const compact=raw.replace(/[\s，,。！!]/gu,'')
 const question=partial?compact.replace(tail,match=>match.slice(0,2)+'是多少'):raw
 const ask=literalIntent(question)
 if(ask?.op==='history')return 'measured-'+ask.field+'-'+ask.subject.count
}

export function pendingCanvasGuard(raw:string){
 if(raw.length>160)return
 const plain=raw.replace(/[\s，,。!！]/gu,'')
 const unfinished=/(?:[宽高]度(?:都|也|得|要|给我){0,3}(?:保(?:持原?)?|留)?|是不(?:是(?:一|相|等)?)?|(?:纵向|横向|宽高|宽度?|高度?|尺寸|位置|标题|名字|名称|其它|其它的|其他|其他的|其余)(?:内容|字段|卡片)?(?:可|也|全|都|就|啥|什么){0,3}(?:别|不[用必许要]?|无需)|(?:就|先)不再?)$/u.exec(plain)
 if(!unfinished)return
 for(const tail of ['是一样','相同','样','同','高','宽','用动','动','改','保留','留着','保持原样','留','着','变']){
   const possible=canvasIntent(plain+tail)
   if(possible&&!canvasIntent(plain))return plain
 }
}
