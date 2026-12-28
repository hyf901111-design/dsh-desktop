import type { CanvasInspection, CanvasNodeSummary } from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
import {spokenOrdinal} from '../../shared/command-navigation'
import { adjacentLabel,sameLabel,syllables } from './interface-sounds'
import { pinyin } from 'pinyin-pro'
import { linkedSize, nextAxis } from './pixel-unit-review'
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
  // A geometry receipt can contain one or both axes. Never use this
  // instruction to undo a batch that also changed other cards.
  const scoped =
    /^(?:请你?|给我|帮我|麻烦你?|只|就|仅|只要|真){0,5}(?:撤[回消销掉]|还原)(?:一下)?(?:刚才|刚刚|上一步|上次|上一次)(?:的|给|把|对|将){0,3}([左右][上下])(?:角|方|边)?(?:的|那|这|一|张|块|个|卡片|组件){0,5}(?:(?:调|调整|改|修改|设置)(?:了|过|的)?)(?:尺寸|大小|宽高)(?:的|那|这|次|一下){0,4}(?:操作|调整|改动|修改|动作)?(?:(?:保留|留下)(?:其他|其余|别的)(?:修改|改动|内容)?|(?:其他|其余|别的)(?:的|修改|改动|内容)?(?:全都|都|全部)?(?:保留|留着?|不动|不变|照旧))?[呀哈吧啊]?$/u.exec(
      text,
    )
  if (scoped) return { address: scoped[1]!, field: 'size', uncertain: text.includes('真') }
  const match =
    /^(?:请你?|帮我|把|给我|先|再|麻烦你?){0,4}(?:撤[回消销掉]|还原)(?:一下)?(?:刚才|刚刚|上一步|上次|上一次)的?([左右][上下](?:角|方|边)?)(?:的|那|这|一|张|块|个|卡片|组件){0,6}(?:的)?(更名|改名|标题|名称|名字|宽度?|高度?)(?:操作|调整|改动|修改)?(?:(?:然后|再|顺便)?(?:看看|看下|读出|核对|确认)(?:一下|下)?(?:名字|标题|名称|尺寸|宽度?|高度?)(?:回去没|恢复了没|还原了没|是什么|是多少|对不对|正确吗)?)?[呀哈吧啊]?[?？]?$/u.exec(
      text,
    )
  if (!match) return
  const field = match[2]!.startsWith('宽') ? 'width' : match[2]!.startsWith('高') ? 'height' : 'title'
  return { address: match[1]!.slice(0, 2), field, uncertain: false }
}

// Prefix placement is common in speech ("调整 A 宽… 高… B 宽…").
// Parse *all* fields and targets. Any leftover syllable, unsupported
// measure, duplicate field or address fails the entire transaction.
export function geometry(view: CanvasInspection, raw: string, resolve: Resolve, dimension: (s: string) => number) {
  if (
    !spatialReference(raw) ||
    splitMeasure.test(raw) ||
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
    .replace(/^(?:[嗯哎哦诶嘿][，,]?)?(?:请你?|麻烦你?|帮我|给我|给(?=[左右][上下])|再|先|快点?|赶紧|马上|把|将|一下|在|这张|研究看板上|看板上|画布上|[，,。])+/u, '')
    .replace(/(?:就好|就行|哈|吧|谢谢|啊|啦|呀|哦|呗)+$/u, '')
  const initial = /^(?:调整?|设置?|改)(?:一下)?(?:[，,。])?(?=[左右][上下])/u.exec(text)
  const body = text.slice(initial?.[0].length ?? 0)
  if (!/^[左右][上下]/u.test(body)) return
  // Split only *after* a complete measurement. A live title is data:
  // compare it literally, never interpolate it into a regular expression.
  // A bare label must match in full. Only a corner can disambiguate an
  // abbreviated label, and resolve() validates it before an edit is made.
  const titles = view.nodes
    .map((n) => n.title?.replace(/\s+/gu, ''))
    .filter((s): s is string => !!s && /^[\p{L}][\p{L}\p{N}]{1,51}$/u.test(s) && !doubtful.test(s) && !unsafe.test(s))
  const regions: string[] = []
  let from = 0
  for (const m of body.matchAll(/(?:[0-9一二两三四五六七八九十百千零]+)(?:个)?(?:像素|px)?/giu)) {
    const end = m.index + m[0].length
    const suffix = body.slice(end)
    const rest = suffix.replace(/^[，,、。]?(?:然后|接着|并且|和|再|还有|另外)?(?:把|将)?/u, '')
    if (
      !/^[左右][上下]/u.test(rest) &&
      !titles.some(
        (name) => rest.startsWith(name) && /^(?:的|卡片|组件|这张|那张)*[宽高]/u.test(rest.slice(name.length)),
      )
    )
      continue
    regions.push(body.slice(from, end))
    from = body.length - rest.length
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
    const next = measure(card, group.slice(field.index), confirmed, dimension)
    if (!next) return
    const { fields } = next
    confirmed = next.confirmed
    updates.push({ id: card.id, fields })
  }
  return validateProposed(view, updates)
}

const axisBoundary=new RegExp('^[，,、]?'+nextAxis+'(?=[宽高])','u')

function measure(card: CanvasNodeSummary, rest: string, confirmed: boolean, dimension: (s: string) => number) {
  const fields: Dimensions = {}
  while (rest) {
    const m =
      /^(宽度?|高度?)(?:帮我|给我)?((?:也|再)?(?:调整?|改|设置?|变|换)(?:为|成|到|至)?)?([1-9]\d{0,4}|[一二两三四五六七八九十百千零]{1,10})([，,]?(?:个)?(?:像素|px))?/iu.exec(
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
    // Consume a connector only between a complete value and another
    // dimension. A different object or trailing action stays unparsed.
    rest = rest.slice(m[0].length).replace(axisBoundary,'')
  }
  return { fields, confirmed }
}

export function validateProposed(view: CanvasInspection, updates: GeometryChange[]) {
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
// A closing request to do both changes together refers to the two
// measured axes, never a second card. Keep this out of title parsing.
function twoDimensions(raw:string) {
  if(raw.length>100||splitMeasure.test(raw)||doubtful.test(raw)||unsafe.test(raw))return
  const text=raw.replace(/[ ，,]/gu,'').replace(/[。!！]$/u,'')
  const tail=/(?:这[俩两]|这?两[项个])一起(?:调|调整|改|设置)(?:一下)?[啊吧呀]?$/u.exec(text)
  if(!tail)return
  const body=text.slice(0,tail.index)
  const pair=linkedSize.exec(body)
  if(!pair||pair[1]===pair[2])return
  return body
}

const readings=new Set(pinyin('调',{toneType:'none',type:'array',multiple:true}))
export function pairedGeometry(a: string, b: string, same: (a: string, b: string) => boolean) {
  if (a.length > 128 || b.length > 128 || unsafe.test(a + b)) return
  if(a.includes('一起')&&b.includes('一起')){
    const pair=twoDimensions(a)
    if(pair&&pair===twoDimensions(b))return pair
  }
  // 掉到 alone can describe a measurement. Require the literal verb
  // on the other channel, an independent command for the other axis
  // and the exact same two values and address. Never repair data.
  if ((a.includes('掉到') || b.includes('掉到')) && !splitMeasure.test(a) && !splitMeasure.test(b)) {
    const clean = (raw:string) => raw.replace(/[ ，,]/gu,'').replace(/[。!！]+$/u,'')
    const other = clean(a.includes('掉到') ? a : b)
    const clear = clean(a.includes('掉到') ? b : a)
    const axes = linkedSize.exec(clear)
    if (axes && axes[1] !== axes[2] && other.replace(/([宽高]度?)掉到/u,'$1调到') === clear) return clear
  }
  // Require a literal particle on one path and an identical absolute
  // pixel measurement on both. Limit confusions to the final syllable.
  // Never reinterpret a multiplier, a title, or a split numeric token.
  if (/像素[呗吧]/u.test(a) || /像素[呗吧]/u.test(b)) {
    const strip = (raw:string) => raw.replace(/[\s，,]/gu,'').replace(/[。！!]+$/u,'')
    const first=strip(a), second=strip(b)
    const literal = /像素[呗吧]$/u.test(first)
    const [clear,other]=literal?[first,second]:[second,first]
    // A weak final 呗 can also be transcribed as 为. It cannot be a
    // dangling connector before another value, qualifier or second action.
    const suffix=clear.endsWith('呗')?/[倍为]$/u:/版$/u
    if (!doubtful.test(a+b) && !/[；;\r\n]|标题|名字|名称|更名|改名/u.test(a+b) && !clear.includes('倍') &&
        !splitMeasure.test(a) && !splitMeasure.test(b) && suffix.test(other) && other.slice(0,-1)===clear.slice(0,-1) &&
        /[宽高]度?(?:直接)?(?:设(?:置)?|改|调整?)(?:为|成|到)[1-9]\d{1,3}像素[呗吧]$/u.test(clear))
      return literal ? a : b
  }
  // A spoken unit can be homophonic. Bind it only to a complete
  // measured edit with the identical target, axes and digits, with
  // one literal unit. The regular geometry parser validates the rest.
  const unit = (raw: string) => {
    const body = raw.replace(/[\s，,]/gu, '').replace(/[。！!]+$/u, '')
    if (doubtful.test(body) || !spatialReference(body) || !/[宽高]度?(?:设|改|调)(?:为|成|到)?\d{2,4}/u.test(body))
      return
    const end = /(?<=\d)(\p{Script=Han}{2})(?:哈|吧|啊|就好|就行)?$/u.exec(body)
    if (!end || !same(end[1]!, '像素')) return
    return { base: body.slice(0, end.index), exact: end[1] === '像素' }
  }
  const left = unit(a),
    right = unit(b)
  if (left && right && left.exact !== right.exact && left.base === right.base && !/[0-9][，,。][0-9]/u.test(a + b))
    return left.base + '像素'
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
    if (
      !/^(?:请你?|先|再|麻烦你?|帮我|给我|把|将|调整?|设|设置)*[左右][上下]/u.test(body) &&
      !/^(?:请你?|先|再|麻烦你?|帮我|给我|把|将)+\p{Script=Han}[左右][上下]/u.test(body)
    )
      return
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
    if (
      /^(?:请你?|先|再|麻烦你?|帮我|给我|把|将)+$/u.test(text) &&
      [l, r].includes('调') &&
      readings.has(syllables(l === '调' ? r : l)) &&
      /^[左右][上下].{0,29}[宽高](?:度)?[1-9]\d{1,3}/u.test(x.slice(i + 1))
    ) {
      text += '调'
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

// Only confirm the closed tokens for a selected role and a pixel unit.
// Neither reading may lose or gain a number, a field or an action verb.
// In particular this cannot make a physical unit into a pixel measure.
const splitMeasure=/[0-9０-９][\s,，。]+[0-9０-９]/u
export function selectionEcho(primary:string,device:string){
  if(splitMeasure.test(primary)||splitMeasure.test(device))return
  const plain=(raw:string)=>raw.replace(/[\s,，。!！]/gu,'').replace(/(?:就行|就好|哈|啊|呀|哦|吧)$/u,'')
  const key=plain(primary)
  if(!/^(?:请你?|帮我|把|将|我|当前|现在|刚刚?|正){0,6}(?:选中|圈选).{0,16}[宽高].{1,36}像素$/u.test(key))return
  const corroborated=plain(device)
    .replace(/^(\p{Script=Han})(?=选中|圈选)/u,s=>sameLabel(s,'正')?'正':s)
    .replace(/(?<=[0-9一二两三四五六七八九十百零])(\p{Script=Han}{2})$/u,s=>sameLabel(s,'像素')||adjacentLabel('像素',s)?'像素':s)
  if(corroborated===key)return primary
}

// A deictic size request has no ambient gaze information. Only a
// singular live selection can supply the target. Require an explicit
// imperative in both readings, retain competing title interpretations
// and leave every digit and unit to the normal dimension validators.
export function pairedCurrentSize(view: CanvasInspection, a: string, b: string): [string,string] | undefined {
  const part = (raw:string) => {
    if (raw.length > 120 || splitMeasure.test(raw) || doubtful.test(raw) || unsafe.test(raw) || /[\r\n?？]/u.test(raw)) return
    const text = raw.normalize('NFKC').replace(/\s+/gu,'')
    const m = /^((?:(?:那个|哎呀|[哎嗯哦诶好嗨嘿喂唉]),?)?(?:麻烦(?:你|帮忙)?|请你?|给我|帮我|替我|快点?|立刻|马上|现在就|赶快|赶紧|直接){0,3}[把将])((?:我?(?:(?:现在|目前|当前)(?:正在|在)?|正(?:在)?)看着?的|(?:当前|目前|现在)(?:的)?|(?:我|当前|我现在|已)?选中的?)?(?:这(?:一|1)?(?:张|个|块))?)(卡片|卡块|组件)(的?)([宽高]度?(?:设置?|改|调整?)(?:为|成|到|至).+)$/u.exec(text)
    if (!m || !m[2] || (m[2] === '现在' || m[2] === '现在的') && !m[4]) return
    const role = m[2]!.replace('1','一') + m[3]
    const address = m[1]!.replace(',','') + role
    return {address, role, values:m[5]!}
  }
  const left = part(a), right = part(b)
  if (!left || !right || left.role !== right.role) return
  const candidates = [left.address, right.address].flatMap(s => [s,s.replace('这一','这'),s.replace('这一','这1')])
  // A title can start within the polite lead or end at the role.
  if (view.nodes.some(node => {
    const label = node.title?.normalize('NFKC').replace(/[\s,。]/gu,'')
    return label && label.length >= 2 && candidates.some(s => s.includes(label))
  })) throw Error('指代与卡片标题冲突，请说明卡片的完整名称')
  const selected = currentCard(view,'把当前卡片的')
  if (!selected) return
  return ['把当前卡片的' + left.values, '把当前卡片的' + right.values]
}

// “当前卡片” has no positional meaning. It can only refer to the
// single selected node, never the first result or the last edit.
export function currentCard(view: CanvasInspection, address: string) {
  const part = /^(?:[嗯哎哦诶嘿好][，,]?)?(?:请你?|麻烦你?|给我|帮我|替我|先|再|快点?|赶紧|马上|把|将|给(?=当前|现在)){0,6}((当前|现在)的?(这(?:[一1]?[张个块])?)?)(卡片|卡块|组件)的?$/u.exec(address)
  if (!part) return
  // A leading 现在 may just describe time. Require both the explicit
  // object marker and a possessive when no demonstrative was spoken.
  const present = part[2] === '现在' && !part[3]
  if (present && !/[把将]现在的?(?:卡片|卡块|组件)的$/u.test(address)) return
  const names = new Set([part[1]!, part[2]!, part[1]! + part[4], part[2]! + part[4]])
  if (/^[嗯哎哦诶嘿好]/u.test(address)) {
    const literal = address.replace(/[，,]/gu, '').replace(/的$/u,'')
    names.add(literal)
    names.add(literal.slice(0,-part[4]!.length))
  }
  if (present) {
    names.add(part[4]!)
    names.add(address.slice(0,-1))
    names.add(address.slice(address.search(/[把将]现在/u),-1))
  }
  if (part[3]) {
    names.add(part[3])
    names.add(part[3] + part[4])
    names.add(part[3].replace(/[一1]/u,'') + part[4])
  }
  const selection = [...view.selectedIds]
  const matches = view.nodes.filter(node => node.id === selection[0])
  if (selection.length !== 1 || matches.length !== 1 ||
      view.nodes.some(node => node.title && names.has(node.title.normalize('NFKC').replace(/\s+/gu,''))))
    throw Error('当前卡片指代不唯一，请选中一张卡片并说明名称')
  return {selection, matches}
}

// A recognizer can typeset the second axis as a multiplication sign.
// Never read the sign alone as an edit. Require the other transcript to
// explicitly assign height, with the same address and literal dimensions.
export function pairedSizeNotation(a: string, b: string): [string,string] | undefined {
  if (a.length > 128 || b.length > 128 || a.includes('×') === b.includes('×') ||
      splitMeasure.test(a) || splitMeasure.test(b) || doubtful.test(a + b) || unsafe.test(a + b) ||
      /[\r\n；;]|不是|别|保留|保持|或者|还是|标题|名称|名字|命名|改名|撤销|只改/u.test(a + b)) return
  const compact = a.includes('×') ? a : b
  const full = compact === a ? b : a
  const read = (text:string) => /^([^，,。×]{2,72}?(?:卡片|组件)的?宽度?(?:设置?|调整?|改)(?:为|成|到|至)[1-9]\d{1,3}(?:像素|px)?)(×|[，,]?高度?(?:设置?|调整?|改)(?:为|成|到|至))([1-9]\d{1,3}(?:像素|px)?)[。！!]?$/iu.exec(text.replace(/ /gu,''))
  const x = read(compact), y = read(full)
  if (!x || !y || x[2] !== '×' || y[2] === '×' || x[1] !== y[1] || x[3] !== y[3]) return
  const expanded = compact.replace('×',y[2]!)
  return compact === a ? [expanded,full] : [full,expanded]
}

// Expand only the terminal two-axis assignment. Require both units of
// meaning (width/height in either order) and two explicitly linked values.
// Keep the entire address for the regular name, corner or selection check.
const sizeValue = '([1-9]\\d{0,4}|[一二两三四五六七八九十百千零]{1,10})(?:(?:个)?(?:像素|px))?'
const orderedSize = new RegExp('^(.{1,72}?(?:卡片|组件)的?)([宽高])度?(?:和|与)?([宽高])度?' +
  '(?:分别|依次|都|一起)?(?:设置?|改|调整?)(?:为|成|到|至)' +
  sizeValue + '(?:和|与|、|乘以|×)' + sizeValue + '(?:就好|就行|吧|呗|哈|呀)?$', 'iu')
// The axis may follow its value, as in “三百宽、二百高”. The whole
// assignment, including both axes and the live object, stays mandatory.
// A pause at an axis is harmless. A pause inside a number is not.
const trailingAxes = new RegExp('^(.{1,72}?(?:卡片|组件)的?),?(?:直接)?(?:设置?|改|调整?)(?:为|成|到|至)' +
  sizeValue + ',?([宽高])(?:,|、|和|与)?' + sizeValue + ',?([宽高])(?:就好|就行|吧|呗|哈|呀)?$', 'iu')
const leadingAxes = new RegExp('^(.{1,72}?(?:卡片|组件)的?),?(?:直接)?(?:设置?|改|调整?)(?:为|成|到|至)' +
  '([宽高])度?' + sizeValue + '(?:,|、|和|与)?([宽高])度?' + sizeValue + '(?:就好|就行|吧|呗|哈|呀)?$', 'iu')
export function orderedDimensions(raw: string) {
  if (raw.length > 128 || splitMeasure.test(raw) || doubtful.test(raw) || unsafe.test(raw) ||
      /[\r\n]|不是|保留|或者|还是|保持|标题|名称|名字|命名|改名|撤销/u.test(raw)) return
  const compact=raw.normalize('NFKC').replace(/\s+/gu,'')
  const lead=leadingAxes.exec(compact)
  if(lead){
    if(lead[2]===lead[4]||/别|,|。/u.test(lead[1]!))return
    return lead[1]!+lead[2]+'改为'+lead[3]+lead[4]+'改为'+lead[5]
  }
  const post=trailingAxes.exec(compact)
  if(post){
    if(post[3]===post[5]||/别|,|。/u.test(post[1]!))return
    return post[1]!+post[3]+'改为'+post[2]+post[5]+'改为'+post[4]
  }
  const pair = orderedSize.exec(compact)
  if (!pair || pair[2] === pair[3] || pair[1]!.includes('别')) return
  return pair[1]! + pair[2] + '改为' + pair[4] + pair[3] + '改为' + pair[5]
}

// Both the provisional speech guard and the board resolver must
// recognize the same whole address. Only the live board can bind it.
export const namedAddress = /^(?:请你?|麻烦你?|帮我|替我|先|给我|把|将){0,5}(名叫|名称叫|名字叫|名为|题为|标题(?:叫|为|是)|叫做)(.{2,72}?)(的|[这那]一?[张块个])(卡片|组件)的?$/u

// Share the address grammar with the pause guard. This recognizes
// syntax only. Uniqueness and longer literal titles need a live board.
export const propertyLead = /^(?:(?:劳驾|有劳|烦请|麻烦一下)[，,。]?|(?:hey|[嗨嘿诶欸哎嗯啊哦喂](?:[，,。]?对[了啦]?)?|阿对[了啦]?|对[了啦])[，,。]?(?:(?:赶紧|快点?|赶快|直接)[，,。]?)?|(?:赶紧|快点?|赶快|直接)[，,。]?)(?=(?:帮我|请你?|给我|麻烦你?|替我)?[把将])/iu
export function literalSizeTarget(address:string){
  const subject = /^(?:请你?|麻烦你?|帮我|替我|给我|先|再){0,4}(把|将)([\p{L}\d]{2,40}?)((?:的|[这那](?:一?[张块个])?)?(?:卡片|组件))的?$/u.exec(address)
  if (!subject) return
  const name = subject[2]!
  if (/当前|现在|选中|圈选|这|那|第|[左右上下]角|左上|左下|右上|右下|之前|刚才|调整|尺寸|改|其他|所有|每个|两个|一起|另外|分别/u.test(name)) return
  return subject
}

// Apply both axes together. The board resolver owns the exact name,
// and each completed reading has to produce the same validated update.
export function namedDimensions(view: CanvasInspection, raw: string,
  resolve: (address: string) => CanvasNodeSummary | undefined, dimension: (s:string) => number) {
  if (raw.length > 128 || splitMeasure.test(raw) || unsafe.test(raw) || doubtful.test(raw) ||
      !raw.includes('宽') || !raw.includes('高') || /别|保留|保持|只改|不动|或者|还是|撤销/u.test(raw)) return
  const text = raw.normalize('NFKC').replace(/\s+/gu,'').replace(/[。!]+$/u,'').replace(/(?:就行|就好|吧|呗|哈|呀|啊)$/u,'')
  const pair = /^(.{2,72}?(?:卡片|组件)的?)([宽高]度?(?:设(?:置)?|改|调整?)(?:为|成|到).+)$/u.exec(text)
  if (!pair || !pair[2]!.includes('宽') || !pair[2]!.includes('高')) return
  const card = resolve(pair[1]!)
  if (!card) return
  const result = measure(card,pair[2]!,false,dimension)
  if (!result?.confirmed || result.fields.width === undefined || result.fields.height === undefined)
    throw Error('没有核实该卡片的两个尺寸，未更改看板')
  return validateProposed(view,[{id:card.id,fields:result.fields}])[0]
}

// Bind the subjects first. One measurement can then be distributed to
// every named corner, or to a verified selection, in a single transaction.
// A singular "the selected one" cannot fan out to the whole selection.
export function sharedGeometry(view:CanvasInspection,raw:string,resolve:Resolve,dimension:(s:string)=>number) {
  if(raw.length>128||splitMeasure.test(raw)||!/[宽高]/u.test(raw)||unsafe.test(raw)||doubtful.test(raw)||/标题|名字|名称|命名|改名|别|不动/u.test(raw))return
  const text=raw.normalize('NFKC').replace(/\s+/gu,'').replace(/[。!]+$/u,'')
    .replace(/^(?:[嗯哎哦诶],?)?(?:请你?|麻烦你?|帮我|给我|替我|再|先|把|将|看板上|画布上|一起|同时|,){0,7}/u,'')
    .replace(/(?:就好|就行|哈|吧|呗|谢谢|啊|啦|呀|哦){0,2}$/u,'')
  const split=text.search(/[宽高]度?(?=(?:都|一起|同时|分别|均|直接(?=[改设调变]))?(?:改|设|调|变|[0-9一二三四五六七八九十两]))/u)
  if(split<0)return
  const prefix=text.slice(0,split)
  const values=text.slice(split).replace(/^([宽高]度?)(?:都|一起|同时|均|直接(?=[改设调变]))/u,'$1')
  const address=prefix.replace(/^(?:改变|调整?|设置?|修改)(?:一下)?(?:把|将)?/u,'')
    .replace(/(?:的|,)?(?:都|均|一起|同时)?(?:调整?|改|设置?|变)?(?:为|成|到)?[,。]?$/u,'')
  const selected=/^(?:当前|现在|已经|已|正|我|被|手动|刚刚?){0,4}(选中|圈选)(?:的)?(?:那|这)?([一二两三四五六1-6]?)(?:张|块|个|项)?(?:卡片|卡块|组件|卡)?$/u.exec(address)
  const count=/(?:那|这)?([一二两三四五六1-6])(?:张|个|块)(?:卡片|卡块|组件|卡)?$/u.exec(address)
  const subjects=address.slice(0,count?.index??address.length).split(/(?:还有|以及|和|与|跟|、|,)(?:把|将)?/u)
  const current=currentCard(view,address)
  if(!selected&&!current&&(subjects.length<2||subjects.length>4||subjects.some(s=>!/^([左右][上下])(?:角|边|方)?(?:的)?(?:那|这)?(?:一?[张个块])?(?:卡片|卡块|组件|卡)?$/u.test(s))))return
  const confirmed=/调整?|改|设|变/u.test(prefix)
  if(!confirmed&&!/[改调设变]/u.test(values))return
  const wrong='指定的卡片数量或位置与当前画布不符，未更改看板'
  if(view.nodes.some(n=>n.title&&n.title.replace(/\s+/gu,'')===address))throw Error(wrong)
  const selection=selected?[...view.selectedIds]:current?.selection
  const cards=current?.matches??(selection?view.nodes.filter(n=>selection.includes(n.id)):subjects.map(s=>resolve(s.slice(0,2))))
  // A comma after an interjection can remain in the address. Once the
  // entire address is a singular reference, it never counts as a list.
  const expected=current?1:selected?(selected[2]?spokenOrdinal(selected[2]):1):count?spokenOrdinal(count[1]!):subjects.length
  if(!cards.length||cards.length!==expected||selection&&cards.length!==selection.length||new Set(cards.map(c=>c.id)).size!==expected)throw Error(wrong)
  const updates=cards.map(card=>{
    const m=measure(card,values,confirmed,dimension)
    if(!m||!Object.keys(m.fields).length)throw Error('请确认完整的宽度或高度，未调整画布')
    return {id:card.id,fields:m.fields}
  })
  return {changes:validateProposed(view,updates),selection}
}
