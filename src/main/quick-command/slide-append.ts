// A dictated page has a closed set of slots. Interpret only the envelope,
// never identify a field or choose a target page from the dictated copy.
type AppendedPage = { title: string; text: string }
const command =
  /^(?:麻烦你?|请你?|给我|帮我|替我|那|然后|接着|再|就|[,，]){0,5}(?:在|到)?(?:最?后面|最后|末尾|结尾|尾部|末端|(?:文档|文稿|稿子|演示稿|幻灯片)(?:末尾|最后|结尾))?(?:再|给我|帮我|[,，]){0,3}(?:追加|再加|添加|新增|加上?|补充?|添上?)(?:上)?(?:一|1)(?:张(?:幻灯片|演示页)|页(?:幻灯片|演示页)?)[,，]?/u
const fields =
  /^(?:主?标题|题目)(?:就)?(?:(?:叫做?|写成|写上|定为|取名为|写|是|为)[:：，,]?|[:：，,])([^,，。;；!?]{1,34}?)[,，;；]?(?:下面的?|然后)?(?:正文|内容)(?:部分)?(?:就)?(?:(?:写上|写成?|是|为|放|填上?)[:：，,]?|[:：，,])(.{1,100})$/u

function copy(raw: string) {
  const quoted = /^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")$/u.exec(raw)
  if (quoted) return quoted.slice(1).find(Boolean)
  // Free phrasing, references, style instructions and a second action
  // cannot be safely consumed as literal text.
  if (
    !/^[\p{Script=Han}\d·、，,]+$/u.test(raw) ||
    /[,、，]$|^[:，,]|正文|标题|备注|页面|排版|字体|字号|加粗|样式|改成|换成|顺便|然后|再把|并把|另[外加]|[加补插]一页|写一|写几|大概|随便|左右栏|两栏|改写|总结|概括|润色|扩写|精简|上面|这[个张页]|第.{1,4}页|按[照原]|用原|写点|写个|讲讲|关于|提醒一下|能不能|如[何果]|[吗呢吧呀啊]$|就行|就好|稍后|晚点|再做|以后再|暂[停时]|先不|取消|停下|算了|撤回|不对|别[动改写]|删|之前提过/u.test(
      raw,
    )
  )
    return
  return raw
}

export function dictatedPage(raw: string): AppendedPage | undefined {
  if (!raw || raw.length > 180 || /[\r\n<>?？]|怎么办|能否|怎么加|是否/u.test(raw)) return
  const text = raw
    .trim()
    .replace(/\s*([,，:：；;])\s*/gu, '$1')
    .replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, '')
    .replace(/[。!！]$/u, '')
    .trim()
  const head = command.exec(text)
  if (!head) return
  const content = text.slice(head[0].length)
  const slots = fields.exec(content)
  if (!slots) {
    // The template needs a heading. A neutral label is enough when the
    // author supplied just a sentence. A topic or rewrite request still
    // needs a content plan, never a literal rendering of the instruction.
    const value = /^(?:正文|内容)?(?:就)?(?:写上|写成|写|放上|填上|内容是)[，,：:]?(.{2,96})$/u.exec(content)?.[1]
    if (
      !value ||
      /^(?:个|点|几|一[条些句段页份个]|下|明|作|出|得|一下|清楚|简单|几句|点儿|怎么)|[吗呢]|大意是|理由|围绕|总结|说明一下|不用|调整|顺带|还要|修改/u.test(
        value,
      )
    )
      return
    const body = copy(value.replace(/(?<=[\p{Script=Han}\d])\s+(?=[\p{Script=Han}\d])/gu, ''))
    if (body) return { title: '补充说明', text: body }
    return
  }
  const title = copy(slots[1]!),
    body = copy(slots[2]!)
  if (title && body) return { title, text: body }
}

// Appending a bullet, footnote, picture or table never grants permission
// to insert an entire slide. A planner cannot provide the missing noun.
export function addsPage(raw: string) {
  const t = raw.normalize('NFKC').replace(/\s+/gu, '')
  return (
    command.test(t) ||
    /(?:插入|加上?|补充?|添上?|新增|追加|增设|加做|增补|新建)(?:一下)?(?:一|两|[二三四五六七八九十\d]{1,2})?(?:页(?!码|脚|眉|图|表)|张(?:新的?)?(?:幻灯片|演示页)|(?:新的?)?幻灯片)/u.test(
      t,
    ) ||
    /\b(?:insert|append|add)\s+(?:(?:a|one|\d+|another|new)\s+){0,2}slides?\b/iu.test(raw)
  )
}
