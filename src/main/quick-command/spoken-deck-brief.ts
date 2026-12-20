import { spokenOrdinal } from '../../shared/command-navigation'
import { pinyin } from 'pinyin-pro'
import { adjacentLabel, sameLabel, syllables } from './interface-sounds'

// The editor and the toolbar both mention the same template and app.
// Parse a *creation* contract, never a bare app name or a navigation
// command. Only the closed product words have pronunciation variants.
// Names, titles and the topic itself are never fixed up with this map.
const begin =
  /^(?:请你?|劳驾|麻烦你?|帮我|替我|给我|我想|我要|你帮我|先|现在|,|从(?:头|零|0|头开始|零开始|0开始)){0,5}[,。]?(新建|生成|创建|写|制作|做|设计|建|起草)[,。]?(?:个|一份|一个|一套|出|一下)?([一二两三四五六七八九十\d]{1,3})(\p{Script=Han})的?(.+)$/u
// An introductory template phrase changes only the order, not the
// contract. Keep salutations out of the subject and validate the actual
// design and product again after reordering.
const lead =
  /^(?:请你?|劳驾|麻烦你?|帮我|替我|给我|我想|我要|你帮我|先|现在|,){0,5}(?:拿|用|套用|按|按照)((?:\p{Script=Han}{3}|efund)(?:基金)?的?(?:经典|旧版|新版|标准|V[56])?\p{Script=Han}{2})[,。]?(.+)$/iu
const products = ['演示文稿', '演示稿', '演示', '幻灯片', '汇报稿', 'PPT', 'PowerPoint']
const types = ['模板', '母版', '母板', '版式']
const subjectFirst = /^(?:关于|介绍|围绕|讲述|讲)(.{2,70}?)的(演示文稿|演示稿|演示|幻灯片|汇报稿|PPT|PowerPoint)$/iu
const brief =
  /^(.*?)(?:,)?(?:主题(?:就是|就叫|是|为|叫)?|介绍(?:一下)?|内容(?:是|为)|关于|围绕|讲讲|讲的是|说的是)(?:[:,])?(.{2,90})$/u
const mark =
  /^(?:用|按|套用)?([\p{Script=Han}]{3}|efund)(?:基金)?的?((?:经典|旧版|新版|标准|V[56])?)(\p{Script=Han}{2})的?(.*)$/iu
const unsafe =
  /[?？;；!\n\r]|[吗呢]|怎么|可以|假如|假设|同事|以后|稍后|接着|而已|顺便|暂时|开玩笑|先别|没让|是否|取消|撤|确认|修改|不用|不要|不想|别[做写建]|停[一下止]|算了|选[中区]|替换|已有|新开|添加|删除|然后|再[给改做]|打开|调整|切换|传到|另存|保存|导出|新建|发送|发布|密码|贴到|上传|共享|登录|点击|设为|文件名|网址|命令|第.{1,3}页|封面|标题(?:叫|是|写|用)|照抄|一字/u
// Within a quantity-first request the object may either be a product
// followed by a brief or a compound noun (design + subject + product).
// Only split on a recognized product suffix. The caller rechecks the
// template, requested editor and page count against BOTH transcripts.
function subjectBeforeProduct(tail: string) {
  const parts = mark.exec(tail)
  const template = parts && types.some((t) => sameLabel(t, parts[3]!)) ? parts : undefined
  const body = template?.[4] ?? tail
  const suffix = products.find(
    (p) => p.toLowerCase() === body.slice(-p.length).toLowerCase() || sameLabel(p, body.slice(-p.length)),
  )
  // A generic “稿” is not a product. It may only corroborate a full
  // product heard on the other channel, with a named template in view.
  const ending = suffix ?? (template && body.endsWith('稿') ? '稿' : undefined)
  if (!ending) return
  const topic = body
    .slice(0, -ending.length)
    .replace(/^(?:介绍|关于|围绕|讲述|讲)/u, '')
    .replace(/的$/u, '')
  if (
    !/^[\p{Script=Han}A-Za-z0-9·]{2,45}$/u.test(topic) ||
    /[版板]|模板|主题|标题|母片|字号|样式|空白|发给|发到|还是|或者|再|另外|其它|其他|演示|幻灯|PPT|PowerPoint|文稿|开头|目录|先|不[要做用]|(?:^|的)(?:请|帮我|把|用|按|给我)/iu.test(
      topic,
    )
  )
    return
  return [tail, tail.slice(0, tail.length - body.length) + body.slice(-ending.length), topic]
}

// An alternative spelling may inform drafting a new presentation. It
// must never grant permission to edit a field, choose a recipient or
// replace quoted text. Preserve both spellings for the content planner.
function matchingTopic(left: string, right: string, active: boolean) {
  const a = left.replace(/[,。]/gu, ''),
    b = right.replace(/[,。]/gu, '')
  if (a === b) return true
  if (
    !active ||
    a.length !== b.length ||
    a.length < 4 ||
    a.length > 40 ||
    !/^\p{Script=Han}+$/u.test(a + b) ||
    /名字|叫做|人名|名称|公司|客户|地名|品牌|姓名|地址|原话|原文|标题|副标|数字|电话|编号|日期|[一二三四五六七八九十零百千万亿两第]/u.test(
      a + b,
    )
  )
    return false
  const changed = [...a].filter((c, i) => c !== b[i]).length
  if (changed > 2 || changed > a.length / 2) return false
  const sound = (t: string) => pinyin(t, { toneType: 'none', type: 'array' }).join('.')
  return sound(a) === sound(b)
}

function validBrief(raw: string) {
  return raw && raw.length <= 156 && !/[\n\r]|[a-z]\s+[a-z]|\d\s+\d/iu.test(raw.replace(/p\s*p\s*t/iu, 'PPT'))
}

export function creationBrief(raw: string) {
  if (!validBrief(raw)) return
  const words = raw
    .normalize('NFKC')
    .replace(/[ \t]+/gu, '')
    .replace(/[。!]+$/u, '')
  const designFirst = lead.exec(words)
  const parts = begin.exec(designFirst?.[2] ?? words)
  if (!parts) return
  const count = spokenOrdinal(parts[2]!)
  if (!count || count > 24 || !(parts[3] === '张' || sameLabel('页', parts[3]!))) return
  // A trailing particle outside the document name belongs to the request.
  // Do not trim it from a quoted topic, or from a word ending with 吧.
  const tail = parts[4]!.replace(/(幻灯片|演示文稿|演示稿|演示|汇报稿|PPT|PowerPoint),?[哦啊呀吧呗哈啦嘛]$/iu, '$1')
  const topicFirst = subjectFirst.exec(tail)
  const clause = topicFirst ? [tail, topicFirst[2], topicFirst[1]] : (brief.exec(tail) ?? subjectBeforeProduct(tail))
  if (!clause || unsafe.test(parts[4]!) || !clause[1] || /^[,。!]/u.test(clause[2]!)) return
  const template = mark.exec((designFirst?.[1] ?? '') + clause[1]!)
  if (designFirst && !template) return
  if (template && !sameLabel('易方达', template[1]!) && !/^efund$/iu.test(template[1]!)) return
  // A named built-in design provides a finite vocabulary. A sound-alike
  // template noun needs a second, literal observation of that same design.
  if (template && !types.some((type) => sameLabel(type, template[3]!))) return
  const phrase = template?.[4] ?? clause[1]!
  const product = products.find((s) => s.toLowerCase() === phrase.toLowerCase() || sameLabel(s, phrase))
  // Within an active slide editor a named, registered template and an
  // explicit page count can stand for the omitted product. The paired
  // contract below still requires a literal template and page witness.
  const implicit = !!template && !phrase
  const shortForm = !!template && phrase === '稿'
  if (!product && !implicit && !shortForm) return
  const design = template ? '易方达' + (template[2]?.toUpperCase() ?? '') + '模板' : ''
  return {
    topic: clause[2]!.replace(/(?<=.{2})(?:,[呀哦吧啦哈啊]|哦)$/u, ''),
    count,
    design,
    named: !template || types.includes(template[3]!),
    unit: /[页张]/u.test(parts[3]!),
    implicit,
    shortForm,
    literal: !!product && phrase.toLowerCase() === product.toLowerCase(),
  }
}

// Restore only closed labels supported by a complete, independent
// reading. Do not repair the verb, number, page unit or authored topic.
function corroboratedBrief(raw: string, reference: string) {
  const clean = (s: string) => s.normalize('NFKC').replace(/[ \t]+/gu, '')
  if (!validBrief(raw)) return
  const other = clean(reference)
  let words = clean(raw)
  const start = /^(从零|从头)(?=(?:开始)?(?:创建|制作|生成|新建|写|做|设计|起草))/u.exec(other)
  if (start && syllables(words.slice(0, 2)).replace(/ng$/u, 'n') === syllables(start[1]!).replace(/ng$/u, 'n')) {
    words = start[1]! + words.slice(2)
  }
  const part = begin.exec(words)
  if (!part) return
  const tail = part[4]!
  const label = mark.exec(tail)
  if (label && !sameLabel('易方达', label[1]!) && adjacentLabel('易方达', label[1]!)) {
    if (!types.includes(label[3]!) || !types.some((t) => other.includes(t))) return
    const index = words.length - tail.length + label[0].indexOf(label[1]!)
    words = words.slice(0, index) + '易方达' + words.slice(index + label[1]!.length)
  }
  const recovered = creationBrief(words)
  // No short products or guessed fields may carry a repaired request.
  if (
    words !== clean(raw) &&
    recovered?.literal &&
    recovered.design &&
    recovered.named &&
    recovered.topic === creationBrief(reference)?.topic
  )
    return recovered
}

export function pairedCreation(text: string, witness: string, inDeck = false) {
  const first = creationBrief(text)
  const second = creationBrief(witness)
  const a = first ?? (inDeck && second?.design && second.named ? corroboratedBrief(text, witness) : undefined)
  const b = second ?? (inDeck && first?.design && first.named ? corroboratedBrief(witness, text) : undefined)
  if (
    !a ||
    !b ||
    a.design !== b.design ||
    (!a.named && !b.named) ||
    ((a.shortForm || b.shortForm) &&
      (!inDeck || !(a.literal || b.literal) || !a.unit || !b.unit || a.topic !== b.topic)) ||
    a.count !== b.count ||
    (a.implicit || b.implicit ? !inDeck || (!a.unit && !b.unit) : !a.literal && !b.literal) ||
    (!a.unit && !b.unit && !a.design) ||
    !matchingTopic(a.topic, b.topic, inDeck)
  )
    return
  return (a.design ? '用' + a.design : '') + '创建' + a.count + '页演示文稿，主题是' + a.topic
}
