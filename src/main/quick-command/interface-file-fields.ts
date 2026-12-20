import { knowledgeFormat, knowledgeFormats, knowledgeSources } from '../../shared/knowledge-library'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import { fileFacets, fileSize } from './interface-files'
import { positionsFor } from './interface-rows'
import { sameBinding, type WorkBinding } from './workspace-intent'

// Keep only a short address, not the file's title or its metadata. An
// ordinal is relative to this particular ordering of the active result.
export interface FileReference {
  binding: WorkBinding
  revision: string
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

export function fileQuestion(raw: string) {
  if (raw.length > 100) return
  const s = normalize(raw)
  if (mixed.test(s)) return
  const fields = (Object.keys(fieldNames) as Field[]).filter((k) => fieldNames[k].test(s))
  if (!fields.length) return
  const previous = follow.test(s)
  if (!previous && !ordinal.test(s)) return
  if (
    !previous &&
    !/什么|啥|多少|叫|多大|哪|谁|几|名字|名称|全名|念|读|讲|说|告诉|来源|何时|[吗呢]|看一?下|报(?:给我|我|一)?下/u.test(s)
  )
    return
  return { s, previous, fields }
}

const rangeError = '无法确认这份文件，请用当前列表中的序号重新指定'
export function fileRead(
  state: KnowledgeViewResult,
  binding: WorkBinding | undefined,
  raw: string,
  local: string | undefined,
  reference: FileReference | undefined,
  now = Date.now(),
) {
  const target = fileQuestion(raw)
  if (!target) return
  const device = local ? fileQuestion(local) : undefined
  if (local && (!device || device.previous !== target.previous)) throw Error(rangeError)
  const fields = new Set([...target.fields, ...(device?.fields ?? [])])
  const locate = (query: typeof target) => {
    if (query.previous) {
      if (
        !reference ||
        !sameBinding(reference.binding, binding) ||
        now - reference.at < 0 ||
        now - reference.at > 60000 ||
        state.revision !== reference.revision ||
        state.documents[reference.index]?.id !== reference.id
      )
        throw Error(rangeError)
      return [reference.index]
    }
    const { selected, sources, saved } = fileFacets(query.s)
    if (selected.length || sources.length || saved) throw Error('请先确认文件筛选范围，或直接按当前列表序号查询')
    const positions = positionsFor(query.s, state)
    if (!positions?.length) throw Error(rangeError)
    return positions
  }
  const indices = locate(target)
  if (device && indices.join(',') !== locate(device).join(',')) throw Error(rangeError)
  const reply = indices
    .map((index) => {
      const d = state.documents[index]
      if (!d || !d.id || !d.name || index >= state.count) throw Error('请求的序号不在当前可读范围内，请先缩小筛选范围')
      const parts = ['第 ' + (index + 1) + ' 项为' + d.name.replace(/\p{C}/gu, ' ').slice(0, 90)]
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
      ? { binding, revision: state.revision, index, id: state.documents[index]!.id, at: now }
      : undefined
  return { reply, next }
}
