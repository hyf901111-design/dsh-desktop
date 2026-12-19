import type { CanvasInspection, CanvasNodeSummary } from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
import { syllables } from './interface-sounds'
import { pinyin } from 'pinyin-pro'
import { splitReadback } from './interface-clauses'

type Dimensions = Partial<Record<'width' | 'height', number>>
export type GeometryChange = { id: string; fields: Dimensions }
type Resolve = (address: string) => CanvasNodeSummary

const corner = /[左右][上下](?:角|方|边)?/u
const role = /(?:[宽高]度?|尺寸|选中|重叠|像素|标题|更名|改[成为]|改名|命名|遮挡|名字|名称)/u
const doubtful =
  /不(?!是)|也许|大概|昨天|如何|怎么|想问|我想知道|是不是|开玩笑|要是|假如|如果|能否|据说|听说|[他她我你]说|该不该|是不是|会不会|例子|之前|没错|建议|现在是|当时|刚才|刚刚|已经|不要|[？?吗呢]/u
const unsafe =
  /删|打开|关闭|复制|粘贴|确认付款|写入|撤回|暂停|执行|粘贴|移动|转发|新建|创建|另存|发给|密码|验证码|私钥|付款|发送|支付|发到|提交|取消|算了|等等|停一下|先停/u

// Only the owner of a visible research canvas can opt into an elliptical
// address. A corner is not evidence of an action or of a matching card.
export function spatialReference(text: string) {
  return (
    text.length <= 160 &&
    corner.test(text) &&
    role.test(text) &&
    !/屏幕|桌面|游戏|鼠标|照片|菜单|幻灯|演示|文档|文本框|图片|表格|笔记|窗口|工具栏|按钮|系统设置|弹窗|任务栏/u.test(
      text,
    )
  )
}

// A question about the *effect* of a fully scoped geometry/title command
// is a postcondition. It does not confer permission to edit another card.
export function boardRequest(text: string) {
  if (!spatialReference(text) && !/看板|画布|卡片|组件/u.test(text)) return
  const turn = splitReadback(text)
  if (!turn || doubtful.test(turn.head) || unsafe.test(turn.head + turn.report)) return
  if (
    !/(?:宽|高|标题|命名|名字|名称|改成|改为|更名)/u.test(turn.head) ||
    !/(?:调整?|改|设置?|换|命名|更名)/u.test(turn.head)
  )
    return
  if (!/标题|名称|名字|选中|重叠|遮挡|尺寸|状态|效果|范围|[宽高]|没问题|对了没|对不对|正确/u.test(turn.report)) return
  if (
    /撤销|再调|改[成为]|更名|命名|如果|怎么|口误|[他她你我]说|会不会|别|没有改|不改|不对/u.test(
      turn.report.replace(/(?<!不)对不对(?=[呀啊呢吧。?？!！]*$)/u, ''),
    )
  )
    return
  return turn
}

export function cornerUndo(raw: string) {
  const text = raw.replace(/[\s，,。！!]/gu, '')
  if (text.length > 96) return
  const match =
    /^(?:请你?|帮我|把|给我|先|再|麻烦你?){0,4}(?:撤[回消销掉]|还原)(?:一下)?(?:刚才|刚刚|上一步|上次|上一次)的?([左右][上下](?:角|方|边)?)(?:的|那|这|一|张|块|个|卡片|组件){0,6}(?:的)?(更名|改名|标题|名称|名字|宽度?|高度?)(?:操作|调整|改动|修改)?(?:(?:然后|再|顺便)?(?:看看|看下|读出|核对|确认)(?:一下|下)?(?:名字|标题|名称|尺寸|宽度?|高度?)(?:回去没|恢复了没|还原了没|是什么|是多少|对不对|正确吗)?)?[呀哈吧啊]?[?？]?$/u.exec(
      text,
    )
  if (!match) return
  const field = match[2]!.startsWith('宽') ? 'width' : match[2]!.startsWith('高') ? 'height' : 'title'
  return { address: match[1]!.slice(0, 2), field }
}

// Prefix placement is common in speech ("调整 A 宽… 高… B 宽…").
// Parse *all* fields and targets. Any leftover syllable, unsupported
// measure, duplicate field or address fails the entire transaction.
export function geometry(view: CanvasInspection, raw: string, resolve: Resolve, dimension: (s: string) => number) {
  if (
    !spatialReference(raw) ||
    !/[宽高]/u.test(raw) ||
    !/(?:调|改|设|变)/u.test(raw) ||
    doubtful.test(raw) ||
    unsafe.test(raw)
  )
    return
  if (/标题|名字|名称|命名|改名/u.test(raw)) return
  const text = raw
    .replace(/\s+/gu, '')
    .replace(/[。！!]+$/u, '')
    .replace(/^(?:请你?|麻烦你?|帮我|给我|再|先|把|将|一下|在|这张|研究看板上|看板上|画布上|[，,。])+/u, '')
    .replace(/(?:就好|就行|哈|吧|谢谢|啊|啦)+$/u, '')
  const initial = /^(?:调整?|设置?|改)(?:一下)?(?:[，,。])?(?=[左右][上下])/u.exec(text)
  const body = text.slice(initial?.[0].length ?? 0)
  if (!/^[左右][上下]/u.test(body)) return
  // Split only *after* a complete measurement. A live title is data:
  // compare it literally, never interpolate it into a regular expression.
  // A bare label must match in full. Only a corner can disambiguate an
  // abbreviated label, and resolve() validates it before an edit is made.
  const titles=view.nodes.map(n=>n.title?.replace(/\s+/gu,'')).filter((s):s is string=>
    !!s&&/^[\p{L}][\p{L}\p{N}]{1,51}$/u.test(s)&&!doubtful.test(s)&&!unsafe.test(s))
  const regions:string[]=[]
  let from=0
  for(const m of body.matchAll(/(?:[0-9一二两三四五六七八九十百千零]+)(?:个)?(?:像素|px)?/giu)){
    const end=m.index+m[0].length
    const suffix=body.slice(end)
    const rest=suffix.replace(/^[，,、。]?(?:然后|接着|并且|和|再|还有|另外)?(?:把|将)?/u,'')
    if(!/^[左右][上下]/u.test(rest)&&!titles.some(name=>rest.startsWith(name)&&/^(?:的|卡片|组件|这张|那张)*[宽高]/u.test(rest.slice(name.length))))continue
    regions.push(body.slice(from,end))
    from=body.length-rest.length
  }
  regions.push(body.slice(from))
  if (regions.length > 6) throw Error('一次最多调整六张卡片')
  const updates: GeometryChange[] = []
  let confirmed = !!initial
  for (const group of regions) {
    const field = /(?:宽度?|高度?)(?=(?:给我|帮我)?(?:调|改|设|变|换|[0-9一二三四五六七八九十两]))/u.exec(group)
    if (!field) return
    const card = resolve(
      group.slice(0, field.index).replace(/^[左右][上下](?:角|方|边)?[，,。]/u, (s) => s.slice(0, -1)),
    )
    if (updates.some((row) => row.id === card.id)) throw Error('请把同一张卡片的尺寸放在一起说')
    let fields: Dimensions = {}
    let rest = group.slice(field.index)
    while (rest) {
      const m =
        /^(宽度?|高度?)(?:帮我|给我)?((?:调|调整|改|设|设置|变|换)(?:为|成|到)?)?([1-9]\d{0,4}|[一二两三四五六七八九十百千零]{1,10})((?:个)?(?:像素|px))?/iu.exec(
          rest,
        )
      if (!m) return
      if (m[2]) confirmed = true
      const key = m[1]!.startsWith('宽') ? 'width' : 'height'
      const schema = card.capabilities?.fields?.[key]
      const value = dimension(m[3]!)
      if (
        fields[key] !== undefined ||
        !confirmed ||
        schema?.type !== 'number' ||
        !Number.isInteger(value) ||
        value < (schema.minimum ?? 80) ||
        value > (schema.maximum ?? 4096)
      )
        throw Error('请为每张卡片各指定一次完整的宽度或高度')
      fields[key] = value
      rest = rest.slice(m[0].length).replace(/^(?:[，,、]?(?:和|再|还有|同时|以及)?)(?=[宽高])/u, '')
    }
    updates.push({ id: card.id, fields })
  }
  // Validate the final layout as a whole, so simultaneous shrinking
  // and enlarging aren't checked against the wrong intermediate layout.
  const proposed = view.nodes.map((node) => {
    const fields = updates.find((update) => update.id === node.id)?.fields
    return { ...node.bounds, ...fields }
  })
  for (let i = 0; i < proposed.length; i++) {
    const a = proposed[i]!,
      old = view.nodes[i]!.bounds
    if (a.width <= old.width && a.height <= old.height) continue
    if (
      proposed.some(
        (b, j) => i !== j && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height,
      )
    )
      throw Error('调整后会与其他组件重叠，请先整理看板或减小尺寸')
  }
  return updates
}

// Reconcile ASR splits only in a measured, explicitly addressed request.
// A title, number, unit, direction or sign is never rewritten. At least
// one transcript must supply each exact field name, and a homophonic
// size verb additionally requires an independent imperative in both.
// Polyphonic verbs only at a confirmed imperative boundary. Both
// transcripts must independently agree on every label, axis and number.
const readings=new Set(pinyin('调',{toneType:'none',type:'array',multiple:true}))
export function pairedGeometry(a: string, b: string, same: (a: string, b: string) => boolean) {
  if (a.length > 128 || b.length > 128 || unsafe.test(a + b)) return
  const parse = (raw: string) => {
    const turn = splitReadback(raw)
    if (!turn || !/(?:尺寸|宽|高|重叠|遮挡|状态|效果|没问题|对不对)/u.test(turn.report)) return
    const body = turn.head.replace(/[\s，,。]/gu, '')
    if (
      !corner.test(body) ||
      doubtful.test(body) ||
      /标题|名称|更名|命名|选中|[“”「」‘’《》"']|[0-9][，,。][0-9]/u.test(turn.head)
    )
      return
    if (!/^(?:请你?|先|再|麻烦你?|帮我|给我|把|将|调整?|设|设置)*[左右][上下]/u.test(body)&&
        !/^(?:请你?|先|再|麻烦你?|帮我|给我|把|将)+\p{Script=Han}[左右][上下]/u.test(body))return
    return { body, turn }
  }
  const first = parse(a),
    second = parse(b)
  if (!first || !second) return
  const x = first.body,
    y = second.body
  if (x === y || x.length !== y.length || x.replace(/\D/gu, '') !== y.replace(/\D/gu, '')) return
  let text = ''
  for (let i = 0; i < x.length; i++) {
    const l = x[i]!,
      r = y[i]!
    if (l === r) {
      text += l
      continue
    }
    if (/^(?:请你?|先|再|麻烦你?|帮我|给我|把|将)+$/u.test(text)&&
        [l,r].includes('调')&&readings.has(syllables(l==='调'?r:l))&&
        /^[左右][上下].{0,29}[宽高](?:度)?[1-9]\d{1,3}/u.test(x.slice(i+1))){
      text+='调'
      continue
    }
    const field = [l, r].find((c) => /[宽高]/u.test(c))
    if (
      field &&
      same(l, r) &&
      /^(?:度)?(?:调整?|设|改|换)?[成为到]?[1-9]\d{1,4}/u.test(x.slice(i + 1)) &&
      /[上下角边方片件的0-9]$/u.test(text)
    ) {
      text += field
      continue
    }
    if (
      /[宽高]度?$/u.test(text) &&
      [l, r].includes('调') &&
      same(l, r) &&
      /^(?:[到成为])?[1-9]\d{1,4}/u.test(x.slice(i + 1)) &&
      /^(?:请|帮我|把|将|麻烦)/u.test(text)
    ) {
      text += '调'
      continue
    }
    return
  }
  return boardRequest(text + '，' + first.turn.report) && boardRequest(text + '，' + second.turn.report)
    ? text
    : undefined
}
