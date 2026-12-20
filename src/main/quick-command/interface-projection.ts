import { isDeepStrictEqual } from 'node:util'
import { safeInterfaceQuery } from '../../shared/command-interface'
import { spokenOrdinal } from '../../shared/command-navigation'
import {
  knowledgeFormats,
  knowledgeSources,
  validKnowledgeSubset,
  matchesKnowledgeSubset,
  type KnowledgeFormat,
  type KnowledgeSubset,
} from '../../shared/knowledge-library'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import { fileSize } from './interface-files'

// Compose predicates independently of their order. Consume every qualifier,
// including the requested output, or decline. Unparsed bytes or an ambiguous
// name must never fall through to a less restricted count or a filter change.
const dimension = /(?:[0-9零一二两三四五六七八九十百千万半]|几)(?:个)?(?:[kmgt]i?b?|b\b|字节|千字节|兆|吉字节)/iu
const named = /(?:文件名(?:称)?|名[字称]|标题)(?:里面?|里头|中)?(?:包含|含|有|带)/u
const metadata = /PDF|PPT|PowerPoint|Excel|表格|Word|文稿|演示|幻灯|音频|视频|图[像片]|上传|生成|收藏|Markdown|格式/iu
const unsupported = '请确认文件名、格式、来源和大小条件，当前列表未更改'
type Projection = { nameContains?: string; subset: KnowledgeSubset; output: 'count' | 'names' | 'bytes'; limit: number }

const labels: [RegExp, KnowledgeFormat][] = [
  [/^(?:pdf|便携文档)/iu, 'pdf'],
  [/^(?:pptx?|powerpoint|演示(?:文稿)?|幻灯片)/iu, 'ppt'],
  [/^(?:word|docx?)/iu, 'word'],
  [/^(?:excel|xlsx?|表格)/iu, 'excel'],
  [/^(?:markdown|md)/iu, 'markdown'],
  [/^(?:图片|图像|照片)/u, 'image'],
  [/^(?:音频|录音)/u, 'audio'],
  [/^(?:视频|影片)/u, 'video'],
]
const units: Record<string, number> = { b: 0, 字节: 0, k: 1, 千字节: 1, m: 2, 兆: 2, 兆字节: 2, g: 3, 吉字节: 3, t: 4 }
const quantity =
  /^(?:(大于等于|小于等于|不低于|不小于|不少于|至少|不超过|至多|最多|不高于|不大于|超过|大于|小于|低于|高于|>=|<=|>|<|≥|≤|比))?(\d{1,12}(?:\.\d{1,6})?|[一二两三四五六七八九十]{1,3})(?:个)?([kmgt](?:i?b)?|b|(?:千|兆|吉)?字节|兆)(以上|以下|以内|大|小)?/iu

function readSize(text: string, subset: KnowledgeSubset) {
  const match = quantity.exec(text)
  if (!match) return
  const [, operator, num, unit, postfix] = match
  const relational = operator === '比'
  if (
    (relational && postfix !== '大' && postfix !== '小') ||
    (operator && !relational && postfix) ||
    (!operator && !/^(?:以上|以下|以内)$/u.test(postfix ?? ''))
  )
    throw Error(unsupported)
  const op = relational || !operator ? postfix! : operator
  const power = units[unit!.toLowerCase().replace(/^([kmgt])i?b$/u, '$1')]!
  // Compare exact byte lengths, even when a spoken decimal falls between bytes.
  const n = /^[0-9]/u.test(num!) ? num! : String(spokenOrdinal(num!))
  if (n === '0' && num !== '0') throw Error(unsupported)
  const precision = n.split('.')[1]?.length ?? 0
  const scaled = BigInt(n.replace('.', '')) * 1024n ** BigInt(power)
  const scale = 10n ** BigInt(precision)
  const floor = Number(scaled / scale),
    ceil = Number((scaled + scale - 1n) / scale)
  const field = /^(?:大于等于|不低于|不小于|不少于|至少|超过|大于|高于|>=?|≥|以上|大)$/u.test(op)
    ? 'minBytes'
    : 'maxBytes'
  if (subset[field] !== undefined || !Number.isSafeInteger(floor)) throw Error(unsupported)
  subset[field] =
    field === 'minBytes'
      ? /^(?:大于|超过|高于|>|大)$/u.test(op)
        ? floor + 1
        : ceil
      : /^(?:小于|低于|<|小)$/u.test(op)
        ? ceil - 1
        : floor
  return match[0]
}

export function projectionCandidate(raw: string) {
  return dimension.test(raw) || (named.test(raw) && metadata.test(raw))
}

// A reported count is actionable only with an independent request from
// the speaker and a closed set of file metadata. No quoted text or action
// from the report is passed to the command dispatcher.
function delegatedCount(text: string) {
  const q =
    /^(?:刚才?|刚刚)?(?:听到?)?(?:同事|他们?|她们?|[\p{Script=Han}]{1,3}(?:总|经理|老师|队|主管))说,?(?:想|要)?(?:统计|查查?|看看?|核对)(?:一?下)?(?:知识库[里中]?)?((?:手动上传|会话生成|对话生成)的?(?:[a-zA-Z]{2,12}|表格|幻灯片|演示文稿|文档|视频|音频|图片)(?:文件)?)(?:的)?(?:数量|数目|总数|有多少份),?(?:请你?|麻烦你?|给我|帮我)(?:统计|查查?|看看?|核对|弄|算)(?:一?下|一下吧)$/u.exec(
      text,
    )
  if (q && !/想不|不要|禁止|别|算了|不想|取消|等等|暂缓|再说|先不/u.test(text)) return q[1]
}
const findFiles = /^(?:帮我|请你?|麻烦你?|给我|我想|我要|想要){0,4}(?:找出?|查找)(?:一?下)?/u
export function fileInquiry(raw: string) {
  if (raw.length > 170) return false
  const s = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[?。!吗啊呀吧哈哦呢嘛呗]+$/u, '')
  return !!delegatedCount(s) || (named.test(s) && metadata.test(s) && findFiles.test(s))
}

export function fileProjection(raw: string): Projection | undefined {
  let text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[?。!吗啊呀吧哈哦呢嘛呗]+$/u, '')
  const delegate = text.length <= 140 ? delegatedCount(text) : undefined
  if (delegate) {
    const result = readConditions(delegate)
    if (!result.subset.source || !result.subset.format || !validKnowledgeSubset(result.subset)) throw Error(unsupported)
    return { ...result, output: 'count', limit: 0 }
  }
  if (!projectionCandidate(text)) return
  const requestedNames = fileInquiry(text)
  if (requestedNames) text = text.replace(findFiles, '')
  const bytes = dimension.test(text)
  if (text.length > 170) throw Error(unsupported)
  text = text.replace(
    /^(?:(?:请你?|帮我|麻烦你?|能否|我?想问|我想知道|告诉我|再|先|那|现在|这边|目前|请问|统计|数数|看看?|查查?|核对|算算|确认|一?下|在|从|当前|这个|知识库|列表|结果|里[面头]?|中|所有|全部|,)){0,16}/u,
    '',
  )
  const list =
    /(?:(?:读出|列出)?前([一二两三四五1-5])[个份项条])|(?:有)?(?:哪些|哪几[份个条项]|分别叫(?:什么|啥)(?:名字)?|(?:读出|列出)(?:文件名|名字|名称)?)/u
  const amount =
    /(?:一共|合计|共|总共)?(?:占(?:用|了)?(?:多少(?:空间)?|多大)|加起来多大|总(?:大小|体积)(?:是|有)?(?:多少|多大))/u
  const count = /(?:有没有|(?:总共|合计|一共|还|总)?(?:有|剩下?)?(?:多少|几)(?:份|个|项|条)?)/u
  // Quantifiers in a literal filename are data. Match the question on
  // a mask with the same UTF-16 offsets, then slice the original.
  const outside = text.replace(/[“"「《‘'][^"”」》'’]{1,48}[”"」》'’]/gu, (word) => '_'.repeat(word.length))
  const result = amount.exec(outside) ?? list.exec(outside) ?? count.exec(outside)
  if (!result && !requestedNames) {
    if (bytes) throw Error(unsupported)
    return
  }
  const output = !result ? 'names' : amount.test(result[0]) ? 'bytes' : list.test(result[0]) ? 'names' : 'count'
  const limit = output === 'names' ? (result?.[1] ? spokenOrdinal(result[1]) : 5) : 0
  if (result) text = text.slice(0, result.index) + ',' + text.slice(result.index + result[0].length)
  const conditions = readConditions(text)
  if (conditions.nameContains && !raw.normalize('NFKC').toLowerCase().includes(conditions.nameContains))
    throw Error(unsupported)
  if (!bytes && !Object.keys(conditions.subset).length) return
  if (
    !validKnowledgeSubset(conditions.subset) ||
    (named.test(raw) && !conditions.nameContains) ||
    (bytes && conditions.subset.minBytes === undefined && conditions.subset.maxBytes === undefined)
  )
    throw Error(unsupported)
  return { ...conditions, output, limit }
}

// An ordinary keyword ("带…的") can be applied together with categorical
// filters in one revision. An explicit *file name* still needs the separate
// whole-result equality proof and is never mapped to a general keyword.
export function keywordConditions(raw: string) {
  if (
    raw.length > 90 ||
    !/(?:含|带)/u.test(raw) ||
    !/(?:筛|显示|保留|只看)/u.test(raw) ||
    /[a-z0-9]\s+[a-z0-9]/iu.test(raw)
  )
    return
  const text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[。!,呀啊吧哈哦]+$/u, '')
  if (named.test(text) || dimension.test(text)) return
  const request =
    /^(?:请你?|帮我|替我|麻烦你?|先|再|那|现在|这边){0,5}(?:筛选?出?|只显示|只看|只留|保留)(.{2,70}?)(?:,?(?:就好|就行|别弄错|别错))?$/u.exec(
      text,
    )
  if (!request) return
  const keyword = /(?:带有?|包含|含有?)(?:[“「"]([^"”」]{1,24})[”」"]|([\p{L}\d_.+-]{1,24}?))的/u.exec(request[1]!)
  if (!keyword) return
  const query = keyword[1] ?? keyword[2]!
  if (
    !safeInterfaceQuery(query) ||
    /和|或|不|别|改|算了|取消|说|之前|再|查|搜|上传|生成|文件|标题|删除|打开|清空|播放|执行|发送|登录|输入|激活|点击|助手|密码|原来|同事|先停|等等|打住|暂停|然后|接着|小于|大于/u.test(
      query,
    )
  )
    return
  try {
    const { nameContains, subset } = readConditions(request[1]!.replace(keyword[0], ''))
    if (
      nameContains ||
      !validKnowledgeSubset(subset) ||
      subset.saved !== undefined ||
      (!subset.format && !subset.source)
    )
      return
    return { query, format: subset.format, source: subset.source }
  } catch {
    return
  }
}

function validPair(capture: string, value: string) {
  const quoted = capture.slice(-value.length - 2)
  return ['""', '“”', '「」', '《》', '‘’', "''"].includes(quoted[0]! + quoted.at(-1)!)
}

function readConditions(text: string) {
  const subset: KnowledgeSubset = {}
  let nameContains: string | undefined
  const fail = () => {
    throw Error(unsupported)
  }
  const put = (key: keyof KnowledgeSubset, v: string | boolean) => {
    if (subset[key] !== undefined) fail()
    Object.assign(subset, { [key]: v })
  }
  while (text) {
    const separator =
      /^(?:文件(?!名|夹)|资料|文档|列表|结果|其中|里面?|中|来源(?:为|是)?|格式(?:为|是)?|类型(?:为|是)?|(?:并且|且|同时)(?:是|为)?|大小|体积|的|,|、)/u.exec(
        text,
      )
    if (separator) {
      text = text.slice(separator[0].length)
      continue
    }
    const size = readSize(text, subset)
    if (size) {
      text = text.slice(size.length)
      continue
    }
    const term =
      /^(?:文件名(?:称)?|名[称字]|标题)(?:里面?|里头|中)?(?:包含|含有?|带有?|有)(?:[“"「《‘']([^"”」》'’]{1,48})[”"」》'’]|([\p{L}\d._+-]{1,48}?)(?=的|(?:并且|且|同时)(?:是|为)|,|、|$))/u.exec(
        text,
      )
    if (term) {
      const value = term[1] ?? term[2]!
      if (
        nameContains ||
        (term[1] && !validPair(term[0],value)) ||
        !safeInterfaceQuery(value) ||
        (!term[1] && /或者|以及|和|或|且|也有|不含|不带|不包括|以外|除外/u.test(value))
      )
        fail()
      nameContains = value.toLowerCase()
      text = text.slice(term[0].length)
      continue
    }
    const source = /^(?:手动上传|上传|自己传|我传|(?:会话|对话)生成)/u.exec(text)
    if (source) {
      put('source', source[0].endsWith('生成') ? 'generated' : 'upload')
      text = text.slice(source[0].length)
      continue
    }
    const saved = /^(?:已收藏|收藏过|收藏|未收藏)/u.exec(text)
    if (saved) {
      put('saved', !saved[0].startsWith('未'))
      text = text.slice(saved[0].length)
      continue
    }
    const format = labels.find(([re]) => re.test(text))
    if (!format) throw Error(unsupported)
    put('format', format[1])
    text = text.replace(format[0], '')
  }
  return { ...(nameContains ? { nameContains } : {}), subset }
}

// Display a round exclusive boundary as such. Rounding 10 MB + 1 byte
// to “at least 10 MB” would incorrectly include the boundary.
function byteLabel(n: number, lower: boolean) {
  const round = (b: number) => [1024 ** 4, 1024 ** 3, 1024 ** 2, 1024].find((unit) => b >= unit && (b * 4) % unit === 0)
  const exclusive = n + (lower ? -1 : 1)
  const display = (b: number, unit: number) => b / unit + ' ' + ['KB', 'MB', 'GB', 'TB'][Math.log2(unit) / 10 - 1]
  const primary = round(n),
    neighbor = round(exclusive)
  if (primary) return (lower ? '至少 ' : '至多 ') + display(n, primary)
  if (neighbor) return (lower ? '大于 ' : '小于 ') + display(exclusive, neighbor)
  return (lower ? '至少 ' : '至多 ') + n + ' 字节'
}

export function projectionReply(plan: Projection, state: KnowledgeViewResult) {
  const { subset, nameContains, output, limit } = plan
  const { count, documents, totals } = state
  if (
    !isDeepStrictEqual(subset, state.subset) ||
    nameContains !== state.nameContains ||
    !Number.isSafeInteger(count) ||
    !totals ||
    !totals.every(
      (row) =>
        Number.isSafeInteger(row.count) &&
        row.count >= 0 &&
        Number.isSafeInteger(row.bytes) &&
        row.bytes >= 0 &&
        (subset.minBytes === undefined || row.bytes >= row.count * subset.minBytes) &&
        (subset.maxBytes === undefined || row.bytes <= row.count * subset.maxBytes) &&
        (!subset.format || row.format === subset.format) &&
        (!subset.source || row.source === subset.source) &&
        (subset.saved === undefined || row.saved === subset.saved),
    ) ||
    totals.reduce((sum, b) => sum + b.count, 0) !== count ||
    documents.length !== Math.min(40, count) ||
    documents.some(
      (row) =>
        !matchesKnowledgeSubset(row, subset) ||
        (nameContains && !row.name.normalize('NFKC').toLowerCase().includes(nameContains)),
    )
  )
    throw Error('未核实全部文件条件')
  const desc = [
    nameContains && '文件名含“' + nameContains + '”',
    subset.source && knowledgeSources[subset.source],
    subset.format && knowledgeFormats[subset.format],
    subset.saved === undefined ? '' : subset.saved ? '已收藏' : '未收藏',
    subset.minBytes === undefined ? '' : byteLabel(subset.minBytes, true),
    subset.maxBytes === undefined ? '' : byteLabel(subset.maxBytes, false),
  ]
    .filter(Boolean)
    .join('、')
  const names = documents.slice(0, limit).map((d) => d.name.replace(/\p{C}/gu, ' ').slice(0, 62))
  return (
    '当前列表中符合条件的有 ' +
    count +
    ' 份' +
    (output === 'bytes' ? '，合计 ' + fileSize(totals.reduce((n, b) => n + b.bytes, 0)) : '') +
    (names.length ? '，' + (names.length < count ? '前 ' + names.length + ' 份为' : '分别为') + names.join('、') : '') +
    '（' +
    desc +
    '）'
  )
}
