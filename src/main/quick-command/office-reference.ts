import { sameLabel } from './interface-sounds'
import type { OfficeProbe } from '../../shared/command-office'
import { spokenOrdinal } from '../../shared/command-navigation'
import { deniedWork, type WorkRequest } from './workspace-intent'

export type OfficeReference = {
  source: OfficeProbe['source']
  mode: 'presentation' | 'spreadsheet'
  role?: 'title' | 'subtitle' | 'heading' | 'body'
  value?: number | string
}

const pointer =
  /(?:(?:我|我的)?(?:鼠标|光标|指针)(?:现在|目前|正|正好|正在|刚好)?(?:底下|下方|下面|正下方|停在|悬停在|所?在|放在|放到|指[着向到的]?|指向了|所在)|我(?:现在|正|正在)?指[着向的])的?/u
const marked =
  /(?:(?:刚刚|刚才|方才|上次)(?:你|给我)?|你(?:刚才|刚刚))(?:给我|帮我)?(?:圈|框|标|指)(?:出来|起来|过|出|上|到|明)?的/u
const cell = /(?:单元格|格子|[这那一]格|[这那]一个格|这数|这个数|这个值|什么数(?:字|值)?(?!据|量)|公式)/u
const textBox = /(?:文本框|文字框|标题|题目|正文|[这那]段|这行字|那行字|文字|文案)/u
const blocked =
  /(?:转发|发出|发群|发到|同意|不要|先不|暂不|等会|先等|我说|例子|要是|或是|还是|和这|以及|同时|对方|他说|她说|有人|同事|转述|如果|假如|举例|算了|不是|取消|不要|别|停止|撤销|可能|没让|不想|等等|打住|发给|发送|授权|密码|支付|转账|点一下|点击|双击|切换|复制|删除|锁定|输入框|搜索框|按钮|选区|选中|反选|另外|然后|顺便|再把|同时|全部|所有|整[列行页]|第.{1,8}[行列页]|[上下左右]边|[A-Za-z]{1,3}\d)/u
const flat = (s: string) => s.normalize('NFKC').replace(/[\s，,。！!、：:]/gu, '')
const replace = /(?:修改为|换成|替换成|替换为|改[为成]|填[成为]|写[成为])/u
const ask =
  /(?:[读念看查圈框标]一?下|读[读给]|念[念给]|看看|读出来|念出来|核对|检查|告诉我|确认一下|有没|是不是|啥|什么|多少|哪[个一]|怎样|怎么|[吗呢?？])/u

// A deictic document phrase must never fall back to navigation, generic
// dictation, or the editor selection when the live reference is unavailable.
export function officeAttempt(raw: string) {
  const s = flat(raw)
  return s.length <= 512 && (pointer.test(s) || marked.test(s)) && (cell.test(s) || textBox.test(s))
}

function literal(input: string, mode: OfficeReference['mode']) {
  // An unquoted request for formatting, calculation, a comparison, or a
  // secondary command is not literal replacement text.
  const raw = input
    .trim()
    .replace(/^[\s:：，,]+/u, '')
    .replace(/[。.]$/u, '')
    .trim()
  if (
    !raw ||
    raw.length > 80 ||
    /[，,、。；;？?!！\r\n“”"'=+*/\\<>@]/u.test(raw) ||
    blocked.test(raw) ||
    ask.test(raw) ||
    replace.test(raw) ||
    /(?:[吧啊呀哦哈啦嘛呢吗了]$|一下|就行|其[余他]|简短|正式|保留|保持|样式|字体|格式|颜色|加粗|大一点|小一点|换个|改写|润色|计算|清空|覆盖|百分之|公式|合计|数字|输入|填入|生成|再加|再改|打开|关闭|再帮|一并|并把|并将|接着|算一下|前面|后面|那里|这个|那个)/u.test(
      raw,
    )
  )
    return
  if (
    /不[要用是对行好可以能该忙改动换急]|先停|行不行|好不好|行吗|能否|需不需要|说错|等[等一下]|放弃|取消|改口|或者|撤回|再来|顺便|可不|再[给帮删填算看做]|并且|不要|再说|并[把帮给]|禁止|字号|字重|对齐|居中|斜体|粗体|加粗|变大|变小|[高矮宽窄长短大小粗细]一?点|放大|缩小|色号|颜色|底色|[红黄绿青蓝紫黑白灰金银粉橙棕]色|黑体|宋体|楷体|仿宋|雅黑|日期格式|货币|小数|百分[比数号]|求和|平均|[0-9一二三四五六七八九十两百]\s*(?:磅|号字?|行|列|个点)$|^(?:空白|空的?|原样|原来[的那]|昨天|今天|明天|刚才的|上次的|大写|小写|同上|上一格|照抄|其他|第一[行列]|默认)$/u.test(
      raw,
    )
  )
    return
  if (mode === 'spreadsheet') {
    const digits = raw.normalize('NFKC')
    if (/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/u.test(digits)) return Number(digits)
    if (digits === '零') return 0
    const n = spokenOrdinal(digits)
    if (n) return n
    if (/^[一二三四五六七八九百千万十亿点负零两\d.%-]+$/u.test(digits)) return
  }
  if (!/^[\p{Script=Han}\p{Letter}\d][\p{Script=Han}\p{Letter}\d ·-]{0,79}$/u.test(raw)) return
  return raw
}

// The language supplies an address kind plus an optional field contract.
// No page, range, field ID, operation or literal can be invented by a model.
export function officeReference(raw: string): OfficeReference | undefined {
  if (!raw || raw.length > 142 || !officeAttempt(raw)) return
  // Only an event name in a closed literal field can contain this noun.
  // A bare verb or any outward action still goes through the full veto.
  const instruction = raw.replace(/((?:改为|改成|换成|替换为|填为|写成)[\p{L}\d -]{1,25})分享会[。.]?$/u, '$1')
  if (deniedWork(instruction)) return
  const s = flat(raw)
  if (blocked.test(s) || pointer.test(s) === marked.test(s)) return
  const source = pointer.test(s) ? 'point' : 'mark'
  // “Under the pointer” means a hit test, never a relative offset from
  // the selected object. Refuse adjacent rows and any implied placement.
  const under = /(?:鼠标|光标|指针)(?:现在|目前|正|正好|正在|刚好)?(?:底下|下方|下面|正下方)/u.exec(s)
  if (
    under &&
    (replace.test(s) ||
      /[上下左右前后旁邻](?:[一两二三四五六七八九十0-9]+|边|侧|隔|面第[一二三四五六七八九十0-9]+)?(?:行|格|列|页|个|段)/u.test(s.slice(under.index + under[0].length)) ||
      !/^(?:的)?(?:这|那)(?:一?个|一)?(?:单元格|格子?|行字|段(?:文字)?|文字|文本框|文字框|副?标题|小标题|正文)/u.test(
        s.slice(under.index + under[0].length),
      ))
  )
    return
  const parts = s.split(replace)
  const base = parts[0]!
  const sheet = cell.test(base)
  if (sheet === textBox.test(base) || parts.length > 2) return
  const mode = sheet ? 'spreadsheet' : 'presentation'
  const role = /副标题/u.test(base)
    ? 'subtitle'
    : /(?:小标题|栏标题)/u.test(base)
      ? 'heading'
      : /标题|题目/u.test(base)
        ? 'title'
        : /正文/u.test(base)
          ? 'body'
          : undefined
  const anchor = base.replace(source === 'point' ? pointer : marked, '')
  if (
    pointer.test(anchor) ||
    marked.test(anchor) ||
    (anchor.match(/(?:标题|题目|正文|单元格|格子|[这那]一?格)/gu)?.length ?? 0) > 1 ||
    (anchor.match(/(?:文本框|文字框)/gu)?.length ?? 0) > 1
  )
    return
  if (parts.length === 1) {
    if (
      !ask.test(base) ||
      /改|换|填|写(?:入|成|上)|加粗|增加|调整|变成|移动|设置|替换|放大|缩小|清掉|去掉|算出|排序|求和|统计|比较|翻译|总结|解释|原因|为什么|哪一年|对不对/u.test(
        base,
      )
    )
      return
    return { source, mode, role }
  }
  // The whole clause must be a literal imperative with one object. The
  // address binding is independent of any currently selected cell or text.
  if (
    ask.test(s) ||
    /公式/u.test(base) ||
    !!anchor.replace(
      /(?:现在|再|请你?|你|麻烦你?|帮我|给我|替我|直接|就|只|把|将|给|在|的|这|那|个|一|块|段|行|里|面|中|单元格|格子?|文本框|文字框|文字|文案|内容|数字?|值|主标题|页标题|副标题|小标题|栏标题|标题|题目|正文)/gu,
      '',
    )
  )
    return
  const clause = replace.exec(raw)
  if (!clause) return
  const value = literal(raw.slice(clause.index + clause[0].length), mode)
  if (value !== undefined) return { source, mode, role, value }
}

// A read can survive an on-device homophone only when Seed independently
// parsed the full question and every syllable agrees. Never infer an edit,
// address, user-supplied identifier, or content from phonetic similarity.
function sameRead(a: string, b: string) {
  const words = (s: string) =>
    flat(s)
      .replace(/[?？]/gu, '')
      .replace(/([看查读念])一下/gu, '$1下')
  return (
    !!b &&
    b.length <= 100 &&
    !deniedWork(b) &&
    !blocked.test(flat(b)) &&
    !replace.test(flat(b)) &&
    !/改|换|填|输入|操作|点击|移动|打开|关闭|删除|那边|新建/u.test(flat(b)) &&
    /鼠标|光标|指针/u.test(b) &&
    sameLabel(words(a), words(b))
  )
}

export function officeAgreement(request: WorkRequest) {
  const a = officeReference(request.text)
  const b =
    (request.local && officeReference(request.local)) ||
    (a && a.source === 'point' && a.value === undefined && request.local && sameRead(request.text, request.local)
      ? a
      : undefined)
  if (
    !a ||
    !b ||
    a.mode !== request.binding?.mode ||
    a.mode !== b.mode ||
    a.source !== b.source ||
    a.role !== b.role ||
    a.value !== b.value ||
    (request.readOnly && a.value !== undefined)
  )
    return
  return a
}
