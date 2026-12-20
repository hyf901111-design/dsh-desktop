import { valueProof, valueCheck } from './table-receipt'
import { finishGridProof, gridProof, pendingGridInspection } from './grid-inspection'
import { isDeepStrictEqual } from 'node:util'
import { corroboratingColumnRead, slideRequest } from './slide-request'
import { sameLabel } from './interface-sounds'
import { spokenOrdinal } from '../../shared/command-navigation'
import { withdrawnRequest } from '../../shared/spoken-navigation'

// These frames have no action or free-text slots. The voice gate, transport
// and workspace share them. Never round-trip generated commands into a UI.
type Page = number | 'cover' | 'current'
type Area = 'left' | 'right' | 'both'
type Field = 'title' | 'subtitle' | 'body' | 'heading'
export type DeckCheck =
  | { type: 'count' | 'duplicates' }
  | { type: 'lengths'; limit?: number; check: boolean }
  | { type: 'position'; page?: Page }
  | {
      type: 'fields'
      page: Page
      fields: Field[]
      implicitColumns?: boolean
      area?: Area
      bound?: number
      review?: boolean
      lens?: 'spelling' | 'suitability'
      items?: { count?: number; subject: string }
      alignment?: boolean
    }

const preface =
  /^(?:(?:请你?|能不能帮我|帮我|替我|麻烦帮我|只需|只用|只要|只|麻烦你?|现在|那|先|再|也|顺便|给我|你|我想知道|我想问下|请问|劳驾)){0,5}(?:(?:看|查|读|念|瞅|核对|确认|检查|查看|核实|告诉我|说说|数)(?:看|一下子?|一眼|查|下|一遍|一数)?|读给我听)?(?:我)?(?:现在|目前|此刻)?/u
const deck = /^(?:这|那|整|整个|这整|当前)?(?:一|1)?(?:份|个|套|本)?(?:幻灯片|演示(?:文稿|稿)?|稿子|文稿|ppt)?的?/iu
const place =
  /^(?:第([一二三四五六七八九十百两\d]+)(?:页|张(?:幻灯片|演示页)?)|(?:最后|最末)(?:一|1)?[页张]|末页|封面(?:页)?|首页|(?:这|当[前下]|本)(?:一|1)?(?:页|张(?:幻灯片)?))(?:上|里|中的?)?的?/u
const checkEnd =
  /(?:都)?(?:对不对|对吗|怎么样|是啥|是什么|写的什么|写了什么|写了啥|写的啥|写的是啥|都有啥|分别是啥|分别是什么|各是什么|有没有问题|是什么内容|有哪些|念一遍|读给我听|读一遍|给我念一下|给我读一下|叫啥|叫什么|叫做什么|是多少|说了什么|是什么字)$/u
function clean(raw: string) {
  return raw
    .normalize('NFKC')
    .replace(/[\s,，、。]/gu, '')
    .replace(/[?！!呀吗啦吧呗啊呢哈哦]+$/u, '')
    .replace(/(?:来着|一下子?)$/u, '')
}
function pageOf(match: RegExpExecArray): Page | undefined {
  if (match[1]) return spokenOrdinal(match[1]) || undefined
  if (/^封面/u.test(match[0])) return 'cover'
  if (/^首页/u.test(match[0])) return 1
  if (/^最|^末页/u.test(match[0])) return -1
  return 'current'
}
// Resolve just the editor's finite vocabulary. No free-form content,
// business name or new document text can reach this normalizer.
function aliases(s: string) {
  const label = (word: string, choices: string[]) =>
    choices.find((c) => c === word) ?? choices.find((c) => sameLabel(c, word)) ?? word
  return s
    .replace(
      /^((?:帮我|请|再|麻烦|先|请你){0,3})(\p{Script=Han}{2})(?=下|一下)/u,
      (_, lead, v) => lead + label(v, ['核对', '核实', '确认', '检查', '查看']),
    )
    .replace(/演示\p{Script=Han}/gu, (v) => label(v, ['演示稿']))
    .replace(/(?:[左右两]\p{Script=Han})(?=的|小标题|标题|正文|内容|字|$)/gu, (v) =>
      label(v, ['左栏', '右栏', '两栏', '左侧', '右侧', '两侧']),
    )
    .replace(/\p{Script=Han}{2}(?=标题)/gu, (v) => label(v, ['主副']))
    .replace(/封面\p{Script=Han}$/u, (v) => label(v, ['封面页']))
}
export function deckCheck(raw: string): DeckCheck | undefined {
  if (
    !raw ||
    raw.length > 92 ||
    !/页|封面|幻灯片|演示|正文|标题|[Pp][Pp][Tt]|第.{1,4}张/u.test(raw) ||
    /[\r\n“”「」"]/u.test(raw) ||
    withdrawnRequest(raw.replace(/对不对/gu, '正确吗'))
  )
    return
  const text = aliases(clean(raw))
    .replace(/^在(?=核对|核实|检查|确认|查看|查查|看看)/u, '再')
    .replace(/(?:就[好行]|即可|就可以)$/u, '')
  const position =
    /^(?:我|页面|画面|屏幕)?(?:当前|现在|目前)(?:显示的?是|停留?在|是在|在|是)(.{1,12}?)(?:帮我|请你?|麻烦你?)?(?:看|查|确认|核对|核实)(?:一?下)?(?:当前|现在)?(?:页码|页面|这一页|页数|位置|页码位置|页面位置)(?:对不对|对|有没有错|是否正确|对了没)$/u.exec(
      text,
    )
  if (position) {
    const where = place.exec(position[1]!)
    const page = where && where[0] === position[1] && pageOf(where)
    if (page && page !== 'current') return { type: 'position', page }
    return
  }
  const prefix = preface.exec(text)![0]
  const asking =
    /(?:[?？吗呢]|什么|怎样|多少|几[页张]|对不对|是否|是不是|有没有|哪[页张]|啥)/u.test(raw) ||
    /查|看|问|想知道|告诉|说说|核|读|念|数|瞅|确认/u.test(prefix)
  if (!asking) return
  // Literal dictation read-back has its own exact source-text contract.
  if (
    /[读念]/u.test(prefix) &&
    !checkEnd.test(text) &&
    !/^(?:左|右|两|左右)栏的?(?:小标题|标题|正文|文字|内容)$/u.test(text.slice(prefix.length)) &&
    !/(?:条目|要点|列表|[各条项]内容|清单|分点)(?:内容)?$/u.test(text)
  )
    return
  const rest = text.slice(prefix.length)
  const part = rest.replace(deck, '')
  if (
    /^(?:总共|一共|总计|总)?(?:是|有|是有|加起来有)?(?:几|多少)(?:张(?:幻灯片)?|页)$/u.test(part) &&
    /页|幻灯片|演示|ppt/iu.test(raw)
  )
    return { type: 'count' }
  if (
    /^(?:(?:所有|全部)(?:页面|页|幻灯片)?|每[张页]|各页)?的?(?:页|主)?标题(?:有无|有没有|是否有|会不会|是不是有|是否存在|有没有出现)(?:互相|相互|彼此)?(?:相同|一样|重[复叠])的?(?:地方)?$/u.test(
      part,
    ) &&
    /各页|整|文稿|幻灯片|所有|演示|全部|ppt/iu.test(raw)
  )
    return { type: 'duplicates' }
  const lengths =
    /^(?:(?:所有|全部)(?:页面|页|幻灯片)?|每[张页]|各页)(?:上)?的?(?:页|主)?标题的?(?:字数|长度|多少字|有几个字|有多少字)(?:(?:各自|分别|都)?(?:有多少|是多少|多少|几个字|分别是多少)|((?:有没有|是否|有无|会不会)?(?:都|各自)?(?:超过?|达标|合规|在|控制在|符合)(?:要求|限制|上限|规定|标准|标|(?:[一二三四五六七八九十两百\d]+)个?字(?:以内|之内|内)?)?))?$/u.exec(
      part,
    )
  if (lengths) {
    const digits = /([一二三四五六七八九十两百\d]+)个?字/u.exec(lengths[1] ?? '')
    const limit = digits ? spokenOrdinal(digits[1]!) : undefined
    if (digits && (!limit || limit > 9999)) return
    return { type: 'lengths', check: !!lengths[1], ...(limit ? { limit } : {}) }
  }
  const at = part
    .replace(
      /^(?:我|页面|画面|屏幕)?(?:现在|当前|这会儿)?(?:是不是|是否|还是|还|已经)?(?:停留?|停着|显示的|显示|处|落)?(?:是在|在|到|是)/u,
      '',
    )
    .replace(deck, '')
  if (/^(?:第)?(?:哪|几)(?:一|1)?[页张](?:幻灯片)?$/u.test(at) && /在|停|到|当前|现在|显示|位置/u.test(text))
    return { type: 'position' }
  const where = place.exec(at.replace(/(?:对不对|对吗)$/u, ''))
  if (where && where[0] === at.replace(/(?:对不对|对吗)$/u, '') && /在|停|显示|当前|现在|是不是|是否/u.test(rest)) {
    const page = pageOf(where)
    if (page !== undefined && page !== 'current') return { type: 'position', page }
  }
  let tail = part.replace(/^(?:当前|现在|目前)(?=封面|首页|第|最后|末页)/u,'')
  const target = place.exec(tail)
  const page = target ? pageOf(target) : 'current'
  if (!page) return
  if (target) tail = tail.slice(target[0].length)
  const implicitColumns = !target && /^(?:[左右]|左右|两|2)栏/u.test(tail)
  if (!target && !implicitColumns && !/本页|这一页|这页|幻灯片|演示/u.test(rest)) return
  const alignment =
    /(?:有没(?:有)?|是不是|是否|有无)(?:已经|全部|全|都|互相)?(?:对齐|对好了|对齐了|对齐一致|对齐方式一致|统一对齐)$/u.exec(
      tail,
    )
  if (alignment) tail = tail.slice(0, alignment.index)
  const bound =
    /(?:是否|是不是|有没有)?(?:各自|分别|都)?(?:控制)?(?:在|小于等于|不超过)?([一二两三四五六七八九十百\d]+)(?:个)?(?:字|字符)(?:以内|之内|内|以下)$/u.exec(
      tail,
    )
  const size = bound && spokenOrdinal(bound[1]!)
  if (bound && (!size || size > 9999)) return
  const review =
    /(?:搭不搭|匹配不匹配|是否匹配|是否一致|是否协调|合不合拍|搭配得怎么样|合适不合适|合不合适|说得通吗|有没有冲突|吻合不吻合)$/u
  const critique =
    /(?:是不是|是否|有无|有没有|会不会|有没)(?:都|各自)?(错|错字|错别字|写错|出错|错误|笔误|合适|妥当|恰当|合理|得体)(?:的地方)?$/u.exec(
      tail,
    )
  const lens = critique ? (/错|误/u.test(critique[1]!) ? 'spelling' : 'suitability') : undefined
  const assess = Boolean(critique || review.test(tail))
  const label = bound
    ? tail.slice(0, bound.index)
    : critique
      ? tail.slice(0, critique.index)
      : tail.replace(checkEnd, '').replace(review, '')
  // A counted set is constrained by the live paragraph count. If it
  // includes a topic, confirm it against a visible title before review.
  const numbered =
    /^(?:这|那|共|一共)?([一二三四五六七八九十两\d]+|几)[条项点]([\p{Script=Han}]{0,10}?)(?:要点|内容|提示|说明|事项|建议|注意事项|安排|提醒|要求|步骤|问题|结论)?$/u.exec(
      label,
    )
  const count = numbered && numbered[1]!=='几' ? spokenOrdinal(numbered[1]!) : undefined
  const subject = numbered?.[2] ?? ''
  if (
    numbered &&
    ((!count && numbered[1]!=='几') ||
      (count && count > 24) ||
      /备注|讲稿|标题|图表|密码|操作|发送|发布|点击|删|改|写|撤|打开|关闭|分享|另外|然后|顺便|新建|提交|转账|授权|支付|再|不|别|先|代替|有没有|是否|对齐|统一|一致|居中|对照|间距|字号|颜色|错字/u.test(
        subject,
      ))
  )
    return
  const items = numbered ? { ...(count&&{count}), subject } : undefined
  if(alignment&&(!items||bound||assess))return
  const words = (items ? '条目' : label)
    .replace(/((?:副|小|主)?标题)的?(?:文字|内容|文本)$/u, '$1')
    .replace(/的/gu, '')
    .replace(/(?:所有|每个|全部|几个|这几个|每一条|每一项|各个)/gu, '')
  const fields: Field[] = []
  let area: Area | undefined
  for (const p of words.split(/以及|还有|和|与|跟|及/u)) {
    const side = /^(左右|两|2|左|右)(?:两|这两|2)?(?:个)?(?:边|侧|半边|栏|列|块|手边)/u.exec(p)
    const name = side ? p.slice(side[0].length) : p
    if (side) {
      const which = side[1] === '左' ? 'left' : side[1] === '右' ? 'right' : 'both'
      if (area && area !== which) return
      area = which
    }
    if (/^(?:主副|主副两个)标题$/u.test(name) && !side) fields.push('title', 'subtitle')
    else if (/^(?:主|大|页)?标题$/u.test(name)) fields.push(side ? 'heading' : 'title')
    else if (name === '副标题' && !side) fields.push('subtitle')
    else if (/^(?:栏目名|栏标题|小标题|栏名)$/u.test(name)) fields.push('heading')
    else if (side && /^(?:文字|文字内容|文本|全部内容)$/u.test(name)) fields.push('heading', 'body')
    else if (
      /^(?:正文|文字|正文内容|要点|条目|列表|内容|条目内容|列表内容|要点内容|条内容|清单|分点|清单内容|分点内容)$/u.test(
        name,
      )
    )
      fields.push('body')
    else return
  }
  if (!fields.length || new Set(fields).size !== fields.length) return
  return {
    type: 'fields',
    page,
    fields,
    area,
    bound: size || undefined,
    review: assess || undefined,
    ...(alignment?{alignment:true}:{}),
    ...(implicitColumns ? { implicitColumns: true } : {}),
    ...(items ? { items } : {}),
    ...(lens ? { lens } : {}),
  }
}

export function sameDeckCheck(raw: string, witness: string) {
  const primary = deckCheck(raw)
  if (!primary) return false
  const other = deckCheck(witness)
  if (other) return isDeepStrictEqual(primary, other)
  if (primary.type !== 'fields' || !primary.area || primary.fields.length !== 1 || primary.bound || primary.review)
    return false
  const read = slideRequest(raw)
  return read?.kind === 'fieldText' && isDeepStrictEqual(read, corroboratingColumnRead(read, witness))
}

export function inspectionProof(raw: string) {
  const check = deckCheck(raw)
  if (check) return 'presentation:' + JSON.stringify(check)
  const change = valueCheck(raw)
  if (change) return 'spreadsheet:receipt:' + valueProof(change)
  return gridProof(raw)
}

// The native recognizer may flag punctuation, a verification tag, or a
// question word while its first result is still incomplete. Only the
// *complete* matching local and cloud question can be executed, as a read.
export function finishesInspection(short: string, full: string) {
  if (!short || !full || short.length > 92 || full.length > 92) return
  if (
    /取消|撤回|等等|算了|别|先停|不要|密码|隐私|撤销|转账|上传|提交|发送|删除|改|如果|假设|有人|同事|领导|朋友|[他你她我]说/u.test(
      short,
    )
  )
    return
  const grid = finishGridProof(short, full)
  if (grid) return grid
  const a = aliases(clean(short)),
    b = aliases(clean(full))
  const proof = inspectionProof(full)
  if (!proof || a.length < 4 || b.length - a.length > 12) return
  if (!b.startsWith(a)) {
    // Only a question particle can be revised after a fully recognized
    // read. Never lose even one character of a subject, action or objection.
    const base = b.replace(/(?:对不对|对吗|是吗|是不是|是什么|是多少)$/u, '')
    if (
      base === b ||
      a.slice(0, -1) !== base ||
      !/[的呀啊呢嘛么吗是对最就]$/u.test(a) ||
      inspectionProof(base) !== proof
    )
      return
  }
  if (deckCheck(full)?.type === 'count' && /(?:一共|总共|总计|总)(?:有|是)?(?:多少|几)$/u.test(a)) return proof
  if (!/(?:页|标题|幻灯|演示|封面|正文|检查|核对|[看查].*[是几])/.test(a)) return
  return proof
}

// This is a buffering rule only. A partial cannot authorize streaming,
// document access or an answer. If a retraction arrives, discard the turn.
export function pendingInspection(raw: string) {
  if (pendingGridInspection(raw)) return true
  if (!raw || raw.length > 82) return false
  const s = clean(raw)
  if (
    !/^(?:请你?|麻烦你?|帮我|给我|再|那|先|也|现在|接着|替我|顺便){0,5}(?:[看查瞅]|核对|检查|确认|核实|查看)/u.test(s)
  )
    return false
  if (
    !/(?:是不|对不|不超)/u.test(s) &&
    !/(?:确认|核实)(?:一下|下)?(?:我)?(?:现在|目前|当前)?(?:停|在|演示|幻灯|本页|这页|第)/u.test(s)
  )
    return false
  if (
    !/第.{1,4}[页张]|正文|标题|封面|幻灯|演示|这页|当[前下]页|末页|本页|[看查](?:看|一下|下)?我(?:现在)?是不|(?:确认|核实)(?:一下|下)?(?:我)?(?:现在|目前|当前)?停/u.test(
      s,
    )
  )
    return false
  if (/面板|会话|按钮|侧边|侧栏|标签|页签|聊天|窗口|列表|浏览器|网页/u.test(s)) return false
  const rest = s.replace(/是不是?|对不对?|不超(?:过)?/gu, '')
  return (
    !withdrawnRequest(rest) &&
    !/不|没[有让]|等|先停|停一|停下|算了|取消|撤|别|打住|改|写|替|调|删|加|减|挪|发送|提交|支付|点击|关闭|授权|转账|打开|输入|如果|隐私|密码|验证|有人|说/u.test(
      rest,
    )
  )
}
