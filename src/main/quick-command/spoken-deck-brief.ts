import { spokenOrdinal } from '../../shared/command-navigation'
import { sameLabel } from './interface-sounds'

// The editor and the toolbar both mention the same template and app.
// Parse a *creation* contract, never a bare app name or a navigation
// command. Only the closed product words have pronunciation variants.
// Names, titles and the topic itself are never fixed up with this map.
const begin =
  /^(?:请你?|劳驾|麻烦你?|帮我|替我|给我|我想|我要|你帮我|先|从(?:头|零|0|头开始|零开始|0开始)){0,5}(新建|生成|创建|写|制作|做|设计|建|起草)(?:个|一份|一个|一套|出|一下)?([一二两三四五六七八九十\d]{1,3})(\p{Script=Han})的?(.+)$/u
// An introductory template phrase changes only the order, not the
// contract. Keep salutations out of the subject and validate the actual
// design and product again after reordering.
const lead =
  /^(?:请你?|劳驾|麻烦你?|帮我|替我|给我|我想|我要|你帮我|先|,){0,5}(?:拿|用|套用|按|按照)((?:\p{Script=Han}{3}|efund)(?:基金)?的?(?:经典|旧版|新版|标准|V[56])?\p{Script=Han}{2})[,。]?(.+)$/iu
const subjectFirst = /^(?:关于|介绍|围绕|讲述|讲)(.{2,70}?)的(演示文稿|演示|幻灯片|汇报稿|PPT|PowerPoint)$/iu
const brief =
  /^(.*?)(?:,)?(?:主题(?:是|为|叫)?|介绍(?:一下)?|内容(?:是|为)|关于|围绕|讲讲|讲的是|说的是)(?:[:,])?(.{2,90})$/u
const mark =
  /^(?:用|按|套用)?([\p{Script=Han}]{3}|efund)(?:基金)?的?((?:经典|旧版|新版|标准|V[56])?)(\p{Script=Han}{2})的?(.*)$/iu
const unsafe =
  /[?？;；!\n\r]|[吗呢]|怎么|可以|假如|假设|同事|以后|稍后|接着|而已|顺便|暂时|开玩笑|先别|没让|是否|取消|撤|确认|修改|不用|不要|不想|别[做写建]|停[一下止]|算了|选[中区]|替换|已有|新开|添加|删除|然后|再[给改做]|打开|调整|切换|传到|另存|保存|导出|新建|发送|发布|密码|贴到|上传|共享|登录|点击|设为|文件名|网址|命令|第.{1,3}页|封面|标题(?:叫|是|写|用)|照抄|一字/u
export function creationBrief(raw: string) {
  if (!raw || raw.length > 156 || /[\n\r]|[a-z]\s+[a-z]|\d\s+\d/iu.test(raw.replace(/p\s*p\s*t/iu, 'PPT'))) return
  const words = raw
    .normalize('NFKC')
    .replace(/[ \t]+/gu, '')
    .replace(/[。!]+$/u, '')
  const designFirst = lead.exec(words)
  const parts = begin.exec(designFirst?.[2] ?? words)
  if (!parts) return
  const count = spokenOrdinal(parts[2]!)
  if (!count || count > 24 || !(parts[3] === '张' || sameLabel('页', parts[3]!))) return
  const tail = parts[4]!
  const topicFirst = subjectFirst.exec(tail)
  const clause = topicFirst ? [tail, topicFirst[2], topicFirst[1]] : brief.exec(tail)
  if (!clause || unsafe.test(parts[4]!) || !clause[1] || /^[,。!]/u.test(clause[2]!)) return
  const template = mark.exec((designFirst?.[1] ?? '') + clause[1]!)
  if (designFirst && !template) return
  if (template && !sameLabel('易方达', template[1]!) && !/^efund$/iu.test(template[1]!)) return
  // A named built-in design provides a finite vocabulary. A sound-alike
  // template noun needs a second, literal observation of that same design.
  const types = ['模板', '母版', '母板', '版式']
  if (template && !types.some((type) => sameLabel(type, template[3]!))) return
  const phrase = template?.[4] ?? clause[1]!
  const product = ['演示文稿', '演示', '幻灯片', '汇报稿', 'PPT', 'PowerPoint'].find(
    (s) => s.toLowerCase() === phrase.toLowerCase() || sameLabel(s, phrase),
  )
  // Within an active slide editor a named, registered template and an
  // explicit page count can stand for the omitted product. The paired
  // contract below still requires a literal template and page witness.
  const implicit = !!template && !phrase
  if (!product && !implicit) return
  const design = template ? '易方达' + (template[2]?.toUpperCase() ?? '') + '模板' : ''
  return {
    topic: clause[2]!,
    count,
    design,
    named: !template || types.includes(template[3]!),
    unit: /[页张]/u.test(parts[3]!),
    implicit,
    literal: !!product && phrase.toLowerCase() === product.toLowerCase(),
  }
}

export function pairedCreation(text: string, witness: string, inDeck = false) {
  const a = creationBrief(text),
    b = creationBrief(witness)
  if (
    !a ||
    !b ||
    a.design !== b.design ||
    (!a.named && !b.named) ||
    a.count !== b.count ||
    (a.implicit || b.implicit ? !inDeck || (!a.unit && !b.unit) : !a.literal && !b.literal) ||
    (!a.unit && !b.unit && !a.design) ||
    a.topic.replace(/[,。]/gu, '') !== b.topic.replace(/[,。]/gu, '')
  )
    return
  return (a.design ? '用' + a.design : '') + '创建' + a.count + '页演示文稿，主题是' + a.topic
}
