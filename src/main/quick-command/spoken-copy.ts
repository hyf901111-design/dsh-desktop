import { pinyin } from 'pinyin-pro'
import { describesRewrite, fieldEdits } from './workspace-fields'

// Both recognizers must finish a complete, single-destination utterance.
// Keep the page and the verb out of copy matching. parseScope separately
// verifies the two ordinals against each other and the actual page list.
const frame =
  /^((?:麻烦你?|请你?|你?帮我|给我|替我|先|再|把|将|在|[,，]){0,6}(?:(?:第[零一二三四五六七八九十两\d]{1,3}页|封面|首页|封底|当前页|本页|这页)的?)?)(?:(\p{Script=Han}{2})的?)?(主标题|大标题|副标题|标题|小标题|正文|内文|\p{Script=Han}{3})[，,]?(改成|改为|换成|写成|修改为|替换为)[：:，,]?([\p{Script=Han}\d，,]{2,56})[。.!！]?$/u
const protectedWord = /[\d零〇一二两三四五六七八九十百千万亿点半分不没别无非勿否未禁增减加除乘负左右南北东西上下前后]/u
const phone = (s: string, toneType: 'num' | 'none' = 'num') => pinyin(s, { toneType })
const columns = ['左栏', '右栏', '左边', '右边', '左侧', '右侧', '左列', '右列']
// A sentence particle may close an unquoted instruction. Preserve it
// when it's part of a word, a repeated syllable or a quoted replacement.
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })
function content(s: string) {
  if (!/[^哈啊呀吧呢啦][哈啊呀吧呢啦]$/u.test(s) || s.length < 5) return s
  const end = segmenter.segment(s).containing(s.length - 1)
  return end?.segment.length === 1 ? s.slice(0, -1).replace(/[,，]$/u, '') : s
}
function read(raw: string) {
  if (raw.length > 170) return
  const parts = frame.exec(raw.replace(/\s+/gu, ''))
  if (!parts) return
  const [, prefix, locator, heard, verb, phrase] = parts
  if (!heard || !phrase) return
  const label = ['主标题', '大标题', '副标题', '标题', '小标题', '正文', '内文'].find(
    (s) => s === heard || phone(s, 'none') === phone(heard, 'none'),
  )
  if (!label) return
  const value = content(phrase)
  const implicit = !/页|封面|封底/u.test(prefix!)
  if (implicit && !locator) return
  const body = label === '正文' || label === '内文'
  if (locator && !body && label !== '小标题') return
  const column = locator ? columns.find((c) => phone(c) === phone(locator)) : undefined
  if (locator && !column) return
  if (implicit && (!column?.endsWith('栏') || !locator?.startsWith(column[0]!))) return
  // A false start, condition or a second action is not a dictation.
  if (
    !value ||
    /一[句段]|这些|这句|照着|再(?:改|把|给|新|添|挪)|并且|还要|然后|顺便|用上|添加|替换|那个|这么|改成|如下|这[个段]|以下|上面|下面|格式|保持|原样|记得|删除|去掉|标题|字[数号体]|字(?:调|放|变)[大小]|居中|[左右]对齐|加粗|斜体|下划线|语气|撤|说错|怎么|吗$|呢$|算了|换成|写成|取消|停一|等一|扩展|编辑|只读|同样|其他|不动|保留|粗体|排版|翻译|归纳|挪到|压缩|字以内|改为|加上/u.test(
      value,
    )
  )
    return
  if (
    /[,，]/u.test(value) &&
    (body || value.length > 7 || !/^\p{Script=Han}{1,4}[，,]\p{Script=Han}{1,4}$/u.test(value))
  )
    return
  if (/\d\s+\d/u.test(raw)||/\d[,，]\d/u.test(value))return
  const words = value.replace(/[,，]/gu, '')
  // Reuse the field parser's literal vs rewrite safeguards. A body can
  // only be replaced after checking it is a single unnumbered paragraph.
  const address = prefix! + (column ?? '')
  const fields = fieldEdits(address + (body ? '小标题' : label) + verb + words)
  if (fields?.length !== 1 || fields[0]!.from || fields[0]!.to !== words) return
  const { role, area } = fields[0]!
  return {
    role: body ? 'body' : role,
    area,
    words,
    implicit,
    exactLabel: label === heard,
    address: address + label + verb + words,
    locator,
    column,
    verb,
  }
}

export type SpokenCopy = {
  implicitColumns?: boolean
  pairedColumns?: boolean
  role: string
  area?: 'left' | 'right'
  address: string
  words: string
  other: string
}

export function pairedCopy(primary: string, local: string): SpokenCopy | undefined {
  const a = read(primary),
    b = read(local)
  if (!a || !b || a.role !== b.role || a.area !== b.area || a.verb !== b.verb || a.words.length !== b.words.length)
    return
  if (a.implicit !== b.implicit || (!a.exactLabel && !b.exactLabel)) return
  // If neither transcript has a literal side, insist on the identical
  // two-syllable locator (including tone), an absolute page in both,
  // and both candidate fields being present in the live slide.
  const pairedColumns = !!a.column && a.locator?.[0] !== a.column[0] && b.locator?.[0] !== b.column?.[0]
  if (
    pairedColumns &&
    (!a.locator ||
      !b.locator ||
      a.locator[0] !== b.locator[0] ||
      phone(a.locator) !== phone(b.locator) ||
      !a.column?.endsWith('栏') ||
      ![a, b].every((part) => /第[一二三四五六七八九十两\d]+页/u.test(part.address)))
  )
    return
  let conflicts = 0
  for (let i = 0; i < a.words.length; i++) {
    const x = a.words[i]!,
      y = b.words[i]!
    if (x === y) continue
    const temporal =
      a.role === 'heading' &&
      i > 1 &&
      a.words[i + 1] === '的' &&
      b.words[i + 1] === '的' &&
      /[前后]/u.test(x) &&
      !protectedWord.test(y) &&
      phone(x) === phone(y)
    if ((protectedWord.test(x + y) && !temporal) || phone(x, 'none') !== phone(y, 'none') || ++conflicts > 2) return
  }
  if (conflicts * 3 > a.words.length) return
  return {
    role: a.role,
    area: a.area,
    address: a.address,
    words: a.words,
    other: b.words,
    pairedColumns: pairedColumns || a.implicit,
    implicitColumns: a.implicit,
  }
}

// Prefer an existing term in the addressed field. When the user supplies
// a new qualifier for a repeated title term, keep the exact service spelling
// only if the full title agrees phonetically, including tones.
// Never source new words, numerals, directions or a negation from context.
export function groundedWords(copy: SpokenCopy, previous: string) {
  if (/[\r\n]|^\s*(?:[•·●]|\d+[.、．])/u.test(previous)) throw Error('原字段包含分项，请说明要修改哪一项')
  const { words, other } = copy
  if (words === other) return words
  const chars = [...words]
  const stable = chars.map((ch, i) => (ch === other[i] ? ch : '#')).join('')
  const anchored = chars.some(
    (_, i) => i > 0 && !stable.slice(i - 1, i + 1).includes('#') && previous.includes(stable.slice(i - 1, i + 1)),
  )
  const newQualifier = anchored && copy.role === 'heading' && copy.area && phone(words) === phone(other)
  for (let i = 0; i < words.length; i++) {
    const x = words[i]!,
      y = other[i]!
    if (x === y) continue
    const found = new Set<string>()
    for (let j = 0; j < previous.length; j++) {
      const ch = previous[j]!
      if (!/^\p{Script=Han}$/u.test(ch) || protectedWord.test(ch)) continue
      const retained = anchored && previous.length === words.length && i === j && (ch === x || ch === y)
      if (
        !retained &&
        (i === 0 || j === 0 || words[i - 1] !== previous[j - 1] || words[i - 1] !== other[i - 1]) &&
        (i + 1 === words.length ||
          j + 1 === previous.length ||
          words[i + 1] !== previous[j + 1] ||
          words[i + 1] !== other[i + 1])
      )
        continue
      if (ch === x || ch === y || phone(ch) === phone(x) || phone(ch) === phone(y)) found.add(ch)
    }
    if (!found.size && newQualifier) continue
    if (found.size !== 1) throw Error('新文字里有不能核实的同音字，已保留原稿')
    chars[i] = [...found][0]!
  }
  return chars.join('')
}

// The model sometimes has to find a field by its meaning. Finding the
// field does not grant permission to paraphrase a dictated replacement.
export type ReplacementEvidence = { primary: string; witness: string }
const plainText = (s: string) => s.normalize('NFKC').replace(/[\s，,。!！、；;:“”「」"]/gu, '')
function replacement(text: string) {
  const parts = text.trim().split(/(?:改成|改为|换成|修改为|替换为|写成)/u)
  if (parts.length !== 2 || !/(?:标题|页|内容|文案|文字|正文|小标|栏|内文|条|要点|句子|说明)/u.test(parts[0]!)) return
  const next = parts[1]!.trim().replace(/[。.!！]$/u, '')
  if (
    !next ||
    describesRewrite(next) ||
    /^[这那]句|保持|保留|不动|润色|压缩|精简|改写|换个|翻译|用一句|个字|字左右|排版|字号|字体|加粗|颜色|居中|风格|格式|意思|语气|说法|更.{0,8}[些点]|然后|同时|顺便|再把|其他|其余|分别|只改|不用|别改|段落/u.test(
      next,
    )
  )
    return
  const value = content(plainText(next))
  if (/^[\p{Script=Han}\d]{3,60}$/u.test(value)) return value
}
export function modelReplacement(primary: string, local: string): ReplacementEvidence | undefined {
  const a = replacement(primary),
    b = replacement(local)
  if (a && b) return { primary: a, witness: b }
}
export function checkReplacement({ primary, witness }: ReplacementEvidence, result: unknown) {
  const text = typeof result === 'string' ? plainText(result) : ''
  if (
    !text ||
    text.length !== primary.length ||
    text.length !== witness.length ||
    [...text].some((ch, i) => {
      const a = primary[i]!,
        b = witness[i]!
      if (a === b) return ch !== a
      return protectedWord.test(a + b) || (ch !== a && ch !== b) || phone(a, 'none') !== phone(b, 'none')
    })
  )
    throw Error('生成的文字与口述不一致，已保留原文。请再说一遍要替换的内容')
}
