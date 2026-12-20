import { isDeepStrictEqual } from 'node:util'
import { knowledgeFormat, knowledgeFormats, knowledgeSources, knowledgeRank, type KnowledgeRank } from '../../shared/knowledge-library'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import { fileFacets, fileSize } from './interface-files'
import { positionsFor } from './interface-rows'
import { sameBinding, type WorkBinding } from './workspace-intent'

// Keep only a short address, not the file's title or its metadata. An
// ordinal is relative to this particular ordering of the active result.
export interface FileReference {
  binding: WorkBinding
  revision: string
  rank?: KnowledgeRank
  index: number
  id: string
  at: number
}

const fieldNames = {
  name: /全名|名字|名称|文件名|叫|标题/u,
  bytes: /体积|大小|多大|字节|占(?:用|了)|容量/u,
  source: /来源|哪来的|哪儿来的/u,
  format: /格式|类型|后缀|扩展名/u,
  updated: /更新(?:的)?(?:时间|日期)|(?:什么时候|何时|哪天|几号)更新/u,
}
type Field = keyof typeof fieldNames
const normalize = (s: string) => s.normalize('NFKC').replace(/[\s,。?!、]/gu, '')
const ordinal =
  /(?:倒数第?|排(?:在)?第|第|最后|最前面)(?:[一二两三四五六七八九十0-9]{1,3})(?:的)?(?:这|那)?(?:个|份|项|条|名)/u
const mixed =
  /先别|取消|撤销|打开|搜索|查找|分享|移到|发[给送出]|筛选|上传|下载|复制|导出|切换|列出所有|改|替换|重命名|删除|选中|只看|只保留|一共|合计|共计|总计|总体|总大小|比起|对比|相差|分别有几/u
const follow =
  /^(?:那|再|还有|还有呢|说说|能不能|告诉我|帮我|查下|看一?下|顺便|刚才|刚刚|你说的){0,5}(?:(?:它|他|这|那)(?:一?[个份项条])?(?:文件|资料|文档)?的?)?(?:体积|大小|占用|来源|格式|类型|文件名|名字|名称|后缀|更新(?:时间|日期))?(?:有|是|叫|占|现在)?(?:多大|多少|什么|啥|哪种|哪来的|什么时候更新|何时更新|呢)(?:字节|格式|类型|名称|名字|来着|的)?(?:呀|啊|吧|哈|呢)?$/u

const extrema: Record<KnowledgeRank, RegExp> = {
  first: /(?:最前(?:面|头)?|开头|排在最上面|头一个)(?:的|那|这|一|文件|文档|资料)/u,
  last: /(?:最后(?:面|边|头)?|最末(?:尾)?|排在最下面)(?:的|那|这|一|文件|文档|资料)/u,
  largest: /最大|最占(?:空间|地方|内存)|占(?:用)?(?:空间|容量)最多/u,
  smallest: /最小|最省空间|占(?:用)?(?:空间|容量)最少/u,
  newest: /最近更新|最新(?:的|更新|修改)|更新(?:时间)?最晚/u,
  oldest: /最早更新|最旧的|更新(?:时间)?最早/u,
}

const rankedLabels: Record<KnowledgeRank, string> = {
  first: '最前',
  last: '最后',
  largest: '最大',
  smallest: '最小',
  newest: '最近更新',
  oldest: '最早更新',
}
function rankPair(s: string, ranks: KnowledgeRank[]) {
  if (
    ranks.length !== 2 ||
    /或者|[或比]|还是|之一|只要|任选|除[去外了]|不含|不算|不[要看]|以及其[他它]|另外|相同|一样/u.test(s)
  )
    return
  const [a, b] = ranks as [KnowledgeRank, KnowledgeRank]
  if (!((a === 'largest' && b === 'smallest') || (a === 'newest' && b === 'oldest') || (a === 'first' && b === 'last')))
    return
  const i = s.search(extrema[a]),
    j = s.search(extrema[b])
  if (!/(?:和|与|跟|还有|以及|再加上)/u.test(s.slice(Math.min(i, j), Math.max(i, j))) && !/(?:分别|各自)/u.test(s))
    return
  return i < j ? [a, b] : [b, a]
}

export function fileQuestion(raw: string) {
  if (raw.length > 100) return
  const s = normalize(raw)
  const fields = (Object.keys(fieldNames) as Field[]).filter((k) => fieldNames[k].test(s))
  const ranks = (Object.keys(extrema) as KnowledgeRank[]).filter((key) => extrema[key].test(s))
  const pair=rankPair(s,ranks)
  if (mixed.test(pair?s.replace(/一共(?=(?:还)?有?(?:几份|多少[个份条项]?)(?:文件|资料|文档)?)/u,''):s)) return
  const rank = pair?.[0]??ranks[0]
  if (rank) {
    if (
      /按.+排|排(?:到|在|序)|从.+到|放(?:到|在)|只留|移除|清除|清空|添加|筛|隐藏|去掉|置顶|降序|升序|挪/u.test(
        s.replace(/排在最[上下]面/gu, ''),
      )
    )
      return
    if (rank === 'largest' || rank === 'smallest') fields.push('bytes')
    if (rank === 'newest' || rank === 'oldest') fields.push('updated')
    if (!fields.length && /哪|什么|啥/u.test(s)) fields.push('name')
  }
  if (!fields.length) return
  const previous = follow.test(s)
  if (!previous && !rank && !ordinal.test(s)) return
  if (
    !previous &&
    !/什么|啥|多少|叫|多大|哪|谁|几|名字|名称|全名|念|读|讲|说|告诉|来源|何时|[吗呢]|看一?下|报(?:给我|我|一)?下/u.test(s)
  )
    return
  const ambiguous = !!rank && ((ranks.length > 1&&!pair) || /第|倒数|[二两三四五六七八九十0-9](?:个|份|项|条)|文件名最|名字最|字号|页面|字体/u.test(s))
  return { s, previous, fields, rank, other:pair?.[1], ambiguous }
}

const rangeError = '无法确认这份文件，请用当前列表中的序号重新指定'
export function fileRead(
  state: KnowledgeViewResult & { paired?: KnowledgeViewResult },
  binding: WorkBinding | undefined,
  raw: string,
  local: string | undefined,
  reference: FileReference | undefined,
  now = Date.now(),
) {
  const target = fileQuestion(raw)
  if (!target) return
  const device = local ? fileQuestion(local) : undefined
  if (
    target.ambiguous ||
    device?.ambiguous ||
    (local &&
      (!device || device.previous !== target.previous || device.rank !== target.rank || device.other !== target.other))
  )
    throw Error(rangeError)
  if (target.rank && target.other) {
    const peer = state.paired
    // Both positions must be calculated by the renderer against exactly
    // the same committed result, even if one lies beyond the first page.
    if (
      !peer ||
      !state.revision ||
      peer.revision !== state.revision ||
      state.section !== 'files' ||
      peer.section !== 'files' ||
      state.nameContains !== peer.nameContains ||
      peer.count !== state.count ||
      !isDeepStrictEqual(state.filter, peer.filter) ||
      !isDeepStrictEqual(state.documents, peer.documents)
    )
      throw Error('文件列表刚刚发生了变化，请重新核对')
    if (!state.count) return { reply: '当前列表共 0 份文件', next: undefined }
    const first = fileFields(state, binding, target, device, reference, now)
    const second = fileFields(peer, binding, { ...target, rank: target.other }, device, reference, now)
    return {
      reply:
        '当前列表共 ' +
        state.count +
        ' 份文件。' +
        rankedLabels[target.rank] +
        '，' +
        first.reply +
        '。' +
        rankedLabels[target.other] +
        '，' +
        second.reply,
      next: undefined,
    }
  }
  const result=fileFields(state, binding, target, device, reference, now)
  return target.rank && state.count?{...result,reply:rankedLabels[target.rank]+'，'+result.reply}:result
}

type FileQuestion = NonNullable<ReturnType<typeof fileQuestion>>
function fileFields(
  state: KnowledgeViewResult,
  binding: WorkBinding | undefined,
  target: FileQuestion,
  device: FileQuestion | undefined,
  reference: FileReference | undefined,
  now: number,
) {
  const rank = target.previous ? reference?.rank : target.rank
  const ranked = rank
    ? (state.ranked ?? (state.documents.length === state.count ? knowledgeRank(state.documents, rank) : undefined))
    : undefined
  if (rank) {
    if (!state.count) throw Error('当前筛选结果中没有文件')
    if (
      !ranked ||
      ranked.rank !== rank ||
      !Number.isSafeInteger(ranked.index) ||
      ranked.index < 0 ||
      ranked.index >= state.count ||
      !Number.isSafeInteger(ranked.ties) ||
      ranked.ties < 1 ||
      ranked.ties > state.count ||
      !ranked.document?.id ||
      (ranked.index < state.documents.length && state.documents[ranked.index]?.id !== ranked.document.id)
    )
      throw Error('无法从完整结果中确定这份文件，请核对筛选范围或文件信息')
  }
  const rowAt = (index: number) =>
    ranked ? (ranked.index === index ? ranked.document : undefined) : state.documents[index]
  const fields = new Set([...target.fields, ...(device?.fields ?? [])])
  const locate = (query: typeof target) => {
    if (query.previous) {
      if (
        !reference ||
        !sameBinding(reference.binding, binding) ||
        now - reference.at < 0 ||
        now - reference.at > 60000 ||
        state.revision !== reference.revision ||
        rowAt(reference.index)?.id !== reference.id
      )
        throw Error(rangeError)
      return [reference.index]
    }
    const { selected, sources, saved } = fileFacets(query.s)
    if (selected.length || sources.length || saved) throw Error('请先确认文件筛选范围，或直接按当前列表序号查询')
    if (ranked) return [ranked.index]
    const positions = positionsFor(query.s, state)
    if (!positions?.length) throw Error(rangeError)
    return positions
  }
  const indices = locate(target)
  if (device && indices.join(',') !== locate(device).join(',')) throw Error(rangeError)
  const reply = indices
    .map((index) => {
      const d = rowAt(index)
      if (!d || !d.id || !d.name || index >= state.count) throw Error('请求的序号不在当前可读范围内，请先缩小筛选范围')
      const parts = ['第 ' + (index + 1) + ' 项为' + d.name.replace(/\p{C}/gu, ' ').slice(0, 90)]
      if (ranked && ranked.ties > 1) parts.unshift('有 ' + ranked.ties + ' 份并列，按当前顺序列出首份')
      if (fields.has('bytes')) {
        if (!Number.isSafeInteger(d.size) || d.size < 0) throw Error('这项文件未提供可核对的大小')
        parts.push('大小 ' + fileSize(d.size))
      }
      if (fields.has('format')) parts.push(knowledgeFormats[knowledgeFormat(d.name)])
      if (fields.has('source')) parts.push(knowledgeSources[d.source])
      if (fields.has('updated')) {
        const date = new Date(d.updatedAt)
        if (!d.updatedAt || !Number.isFinite(date.getTime())) throw Error('未读到这份文件的更新时间')
        parts.push('更新于 ' + date.toLocaleString('zh-CN', { hour12: false }))
      }
      return parts.join('，')
    })
    .join('。')
  const index = indices[0]!
  const next =
    binding && indices.length === 1
      ? { binding, revision: state.revision, index, id: rowAt(index)!.id, at: now, ...(rank ? { rank } : {}) }
      : undefined
  return { reply, next }
}
