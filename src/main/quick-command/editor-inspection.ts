import { gridSound } from './office-speech'
import { headerRead } from './inspect-headers'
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
  | { type: 'count' }
  | { type: 'duplicates'; count?: number }
  | { type: 'titleStyle'; count?: number; attribute: '字号' | '字体' | '样式' | '颜色' | '字重' | '对齐方式' }
  | { type: 'titles'; review: boolean; count?: number; short?: true }
  | { type: 'lengths'; limit?: number; check: boolean }
  | { type: 'pageText' | 'notes'; page: Page }
  | { type: 'position'; page?: Page }
  | {
      type: 'fields'
      page: Page
      fields: Field[]
      direct?: true
      implicitColumns?: boolean
      area?: Area
      heading?: string
      otherHeading?: string
      compare?: string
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
      /^((?:帮我|请|再|麻烦|先|请你){0,3})(\p{Script=Han}{2})(?=下|一下|所有|全部|每页|各页)/u,
      (_, lead, v) => lead + label(v, ['核对', '核实', '确认', '检查', '查看']),
    )
    .replace(/([左右]栏的?)(\p{Script=Han}{2})(?=(?:文字|内容|文本)?$)/u, (_,area,noun)=>area + label(noun,['正文','标题']))
    .replace(/演示\p{Script=Han}/gu, (v) => label(v, ['演示稿']))
    // Closed-vocabulary side inside an explicit slide address. No
    // recovery in free text, names, quotations or instructions to edit.
    .replace(/((?:第[一二三四五六七八九十百两\d]{1,4}[页张]|这一页|本页|当前页|最后一页)的?)(\p{Script=Han}{2})(?=的?(?:小标题|文字|正文|内容|标题))/gu,
      (_, page, side) => page + (['左栏', '右栏', '两栏'].find(candidate => gridSound(candidate) === gridSound(side)) ?? side))
    .replace(/(?:[左右两]\p{Script=Han})(?=的|小标题|标题|正文|内容|字|$)/gu, (v) =>
      label(v, ['左栏', '右栏', '两栏', '左侧', '右侧', '两侧']),
    )
    .replace(/\p{Script=Han}{2}(?=标题)/gu, (v) => label(v, ['主副']))
    .replace(/封面\p{Script=Han}$/u, (v) => label(v, ['封面页']))
}
// Read the same saved page that the editor will show, including
// role/column labels. No generative planner is needed to look up a
// caption, enumerate text or compare a proposed title to the document.
function pageReading(raw: string, prefix: string): DeckCheck | undefined {
  const tail = raw.slice(prefix.length).replace(/^(?:当前|现在|目前)(?=封面|首页|第|最后|末页)/u,'')
  const rest = place.test(tail) ? tail : tail.replace(deck, '')
  const at = place.exec(rest),
    page = at && pageOf(at)
  if (!at || !page) return
  const subject = rest.slice(at[0].length)
  if (
    /^(?:演讲|讲者|演示者|演示)?备注(?:的?内容)?(?:是什么|对不对|写了什么|是啥|读一遍|念一遍)?$/u.test(subject) &&
    /[查读念看核]|确认/u.test(prefix)
  )
    return { type: 'notes', page }
  // Scope a read to the spoken page before interpreting the role.
  // The speech matcher validates the same field on both transcripts.
  if (/[读念]/u.test(prefix)) {
    const pair = /^(主副标题|主标题(?:和|与|及|还有)副标题|副标题(?:和|与|及|还有)主标题)(?:的?(?:内容|文字|文本))?$/u.exec(subject)
    if (pair) return {type:'fields', page, fields:pair[1]!.startsWith('副') ? ['subtitle','title'] : ['title','subtitle']}
    const column = /^(左|右)(?:栏|列|侧|边)的?(正文|内文|小标题|栏标题|标题)(?:的?(?:内容|文字|文本))?$/u.exec(subject)
    if (column)
      return {
        type: 'fields',
        page,
        direct: true,
        fields: [column[2]!.endsWith('标题') ? 'heading' : 'body'],
        area: column[1] === '左' ? 'left' : 'right',
      }
  }
  if (
    /^(?:(?:所有|全部|整页|完整|全页)(?:的)?(?:文案|文字|文本|文字信息|要点和标题|内容|文字内容|可见文字)|(?:页面|整页|页面上|上面)?(?:都写了些什么|都写了啥|都有哪些文字))(?:的?(?:具体|实际|完整)?内容)?(?:分别)?(?:是啥|是什么|有哪些|读一遍|读给我听|念一遍|念给我听)?$/u.test(
      subject,
    )
  )
    return { type: 'pageText', page }
  const both =
    /^(?:左右|两边|两侧|左右两边|左右两侧|两栏|左右两栏)(?:各自|分别)?的?(?:两|2)?个?(?:小标题|栏标题|栏目名|栏名)(?:各自|分别)?(?:是啥|叫什么|是什么|写的什么|念给我听|给我读一下)?$/u.test(
      subject,
    )
  if (both) return { type: 'fields', page, fields: ['heading'], area: 'both' }
  const addressed = subject.replace(
    /^(\p{Script=Han}{2})(?=的)/u,
    (v) => ['左栏', '右栏', '左侧', '右侧'].find((name) => sameLabel(name, v)) ?? v,
  )
  // A request for the writing in a column includes the caption unless
  // the speaker specifies the body. Colour descriptions require a separate
  // property lookup and cannot take the place of this address.
  const column =
    /^(\p{Script=Han}{2})(?:上面|里头|里|上)?(?:都|主要)?(?:写的是什么|写的是啥|写了什么|说的是什么|说了什么|讲了什么|写了啥|写着什么|写的啥)(?:字|文字|内容)?$/u.exec(
      subject,
    )
  if (column) {
    const name = ['左栏', '右栏', '左侧', '右侧', '左边', '右边', '左列', '右列'].find((s) => sameLabel(s, column[1]!))
    if (name)
      return { type: 'fields', page, fields: ['heading', 'body'], area: name.startsWith('左') ? 'left' : 'right' }
    return
  }
  const under =
    /^([左右])(?:边|侧|栏|列|手边)(?:那一?栏|那一?块|这块)?的?([\p{Script=Han}\d]{2,18}?)(?:这|那)?(?:一?[栏块项])?的?(?:正文|内文|正文文字)(?:的?内容)?(?:读给我听|念给我听|写的什么|写了些什么|是什么|是啥)?$/u.exec(
      addressed,
    )
  const unsafe =
    /备注|讲稿|口令|验证码|密钥|机密|账号|[这那]个|我|你|他|标题|正文|页|栏|幻灯|[删改写加选换填发开点撤]一?下|删除|改成|密码|支付|私密|用户|隐私|分享|发送|打开|点击|上传|调整|撤销|取消|粘贴|别动|同时|然后|顺便|另外|不必|不要|先别|新建|执行|收起|设为|插入|移动|改为|切换|保存|创建|关闭|分别|和|什么|所有|应该|咨询|正确|是否|写错|合适|对不对/u
  if (under && !unsafe.test(under[2]!))
    return { type: 'fields', page, fields: ['body'], area: under[1] === '左' ? 'left' : 'right', heading: under[2]! }
  const verify =
    /^(?:(左|右)(?:侧|边|栏|列)的?)?(主标题|标题|副标题|小标题|栏标题|正文)(?:写的|写着|现在|目前)?(?:是不是|是否是|是否为|是)([\p{Script=Han}\d·]{2,32})$/u.exec(
      subject,
    )
  if (
    verify &&
    !unsafe.test(verify[3]!) &&
    !/换|设[定置]|[不别没]|[问谁哪吗]|一致|协调|合理|对齐|问题|重复|[字颜]号|字[之以数]|个字|以内|超过|超了|太长|偏长|写对|写得|^(?:在|有|已|会|要|都|能|可以)|多少|几[个次]|[大小长短]了|妥当|怎么|原来|原先|^\d+$/u.test(
      verify[3]!,
    )
  ) {
    const area = verify[1] === '左' ? 'left' : verify[1] === '右' ? 'right' : undefined
    if (area && /副|主/.test(verify[2]!)) return
    const role: Field =
      verify[2] === '副标题'
        ? 'subtitle'
        : verify[2] === '正文'
          ? 'body'
          : area || /小|栏/.test(verify[2]!)
            ? 'heading'
            : 'title'
    if (!/核对|核实|查|看|确认|检查|问|知道/.test(prefix) && !/(?:是不是|是否)/.test(subject)) return
    return { type: 'fields', page, fields: [role], area, compare: verify[3]! }
  }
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
    .replace(/^(?:好的?|那就|那么|接下来|接着|然后|另外|最后|顺带|还有){1,4}(?=再|先|麻烦|帮我|请|核对|查看|检查|念|读|看)/u, '')
    .replace(/(?<=正文|内容|文字|标题|备注)我(?:自己)?(?:听听|听下|看一?下|看看|核对下?|确认下?|对照下?)$/u, '是什么')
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
  // A plural page scope must not fall back to the active slide. Keep
  // counts and proofreading as parts of the same read-only operation.
  const listing =
    /^(?:把|将)?(?:列出|念出|读出)?(?:这(?:一|1)?(?:份|个|套)?(?:演示文稿|幻灯片|文稿|PPT)的?)?((?:所有|全部)(?:的)?(?:页|页面|幻灯片)|每(?:一|1)?页|每(?:一|1)?张幻灯片|各页|这几页|这([一二三四五六七八九十两\d]{1,2})页|全稿|整份文稿)的?(?:页|主)?标题(?:都|各自|分别|逐页|依次|挨个)?(?:给我)?(读|念|列|说|报|是什么|有哪些|是什么内容)?(?:出来|一遍|一下|给我听|一下子)?(?:(?:再|顺便|然后|并)?(?:核对|检查|看看|看)(?:一下|下)?)?(有没有错(?:字|别字|误)?|是否有错(?:字|别字|误)?|有没有写错)?$/iu.exec(
      text.slice(prefix.length),
    )
  if (
    listing &&
    (/读|念|查|看|问|瞅|数|核对|确认|查看|告诉|想知道|说说/u.test(prefix) ||
      /^(?:列出|念出|读出)/u.test(text.slice(prefix.length)) ||
      listing[3] ||
      listing[4])
  ) {
    const count = listing[2] && spokenOrdinal(listing[2])
    if (listing[2] && (!count || count > 24)) return
    return {
      type: 'titles',
      review: !!listing[4],
      ...(count ? { count } : {}),
      ...(listing[1] === '这几页' ? { short: true } : {}),
    }
  }
  if (!asking) return
  const pageQuery=pageReading(text,prefix)
  if(pageQuery)return pageQuery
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
  // A spoken page count is a scope assertion, never an ordinal. Retain it
  // in the proof so that "all three pages" cannot degrade to page three.
  const group =
    /^(?:里|中)?(?:(?:总共|一共|全部|所有|这)?([一二三四五六七八九十两\d]{1,3})[页张]|(?:每|各)(?:一|1)?[页张]|(?:全部|所有)(?:页[面码]?|幻灯片)?)(?:上的?|的)?(?:主|页)?标题(.*)$/u.exec(
      part,
    )
  if (group) {
    const count = group[1] ? spokenOrdinal(group[1]) : undefined
    if (group[1] && (!count || count < 2 || count > 24)) return
    const property =
      /^的?(字号|字体|样式|格式|颜色|字重|对齐方式)(?:(?:是?不是|是否|都|全|完全)){0,3}(?:一样大?|相同|一致|统一)的?$/u.exec(
        group[2]!,
      )
    if (property) {
      const attribute = property[1] === '格式' ? '样式' : property[1]
      if (
        attribute === '字号' ||
        attribute === '字体' ||
        attribute === '样式' ||
        attribute === '颜色' ||
        attribute === '字重' ||
        attribute === '对齐方式'
      )
        return { type: 'titleStyle', attribute, ...(count && { count }) }
    }
    if (
      count &&
      /^(?:都)?(?:一样|重复|相同|有无重复|有没有重复的?|有没有一样的?|是否有重复的?|是不是各不相同|是不是都不一样)$/u.test(
        group[2]!,
      )
    )
      return { type: 'duplicates', count }
  }
  if (
    /^(?:总共|一共|总计|总)?(?:是|有|是有|加起来有)?(?:几|多少)(?:张(?:幻灯片)?|页)$/u.test(part) &&
    /页|幻灯片|演示|ppt/iu.test(raw)
  )
    return { type: 'count' }
  if (
    /^(?:(?:所有|全部)(?:页面|页|幻灯片)?|每[张页]|各页)?的?(?:页|主)?标题(?:(?:有无|有没有|是否有|会不会|是不是有|是否存在|有没有出现)(?:互相|相互|彼此)?(?:相同|一样|重[复叠])的?(?:地方)?|(?:是否|是不是)(?:各不相同|全都不同|都不一样|没有重复))$/u.test(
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
  tail=tail.replace(/(?:写对了没|写得对吗|写没写对|有没有写对|写对没有)$/u,'有没有错字')
  // A request to check the current setting can only read back the
  // addressed field. It does not establish a new value or its correctness.
  tail = tail.replace(
    /(?:有没有|是否|是不是)(.{2})$|(?:有没有|是否|是不是)(?:已经)?设置好(?:了)?$|设对(?:了)?没$/u,
    (suffix, v?: string) => !v || sameLabel(v, '设对') || v === '设好' ? '是什么' : suffix,
  )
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
  const subject = (numbered?.[2] ?? '').replace(/^(?:字|文字|文案|文本|条目|段落|内容|短句|句子)$/u, '')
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
  if (other?.type==='fields'&&primary.type==='fields'&&other.heading&&primary.heading&&
      primary.heading.length>=3&&gridSound(primary.heading,false)&&
      gridSound(primary.heading,false)===gridSound(other.heading,false))
    return isDeepStrictEqual(primary,{...other,heading:primary.heading})
  if (other) return isDeepStrictEqual(primary, other)
  if (primary.type !== 'fields' || !primary.area || primary.fields.length !== 1 || primary.bound || primary.review || primary.compare || primary.heading)
    return false
  const read = slideRequest(raw)
  return read?.kind === 'fieldText' && isDeepStrictEqual(read, corroboratingColumnRead(read, witness))
}

export function inspectionProof(raw: string) {
  const check = deckCheck(raw)
  if (check) return 'presentation:' + JSON.stringify(check)
  const change = valueCheck(raw)
  if (change) return 'spreadsheet:receipt:' + valueProof(change)
  const header = headerRead(raw)
  if (header) return 'spreadsheet:headers:' + JSON.stringify(header)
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
