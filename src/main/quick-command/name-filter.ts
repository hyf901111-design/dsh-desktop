import { namePredicate } from './name-predicate'
import { isDeepStrictEqual } from 'node:util'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import type { InterfaceCommand } from './interface-native'
import { safeInterfaceQuery } from '../../shared/command-interface'
import { sameLabel, syllables } from './interface-sounds'
import { LiteralQuestion } from './literal-question'

const unclear = '没有确认文件名和搜索范围，筛选保持不变'
const changed = '文件列表已变化，请重新指定关键词'
const safe = (s: string) =>
  safeInterfaceQuery(s) &&
  /^[\p{Script=Han}A-Za-z0-9]{2,12}$/u.test(s) &&
  !/(?:删除|清空|停下|算了|取消|授权|转账|打开|关闭|发送|输入|点击|执行|访问|切换|不要|不对|别动|退出|密码|隐私|身份证|令牌|改名|重置|上传|恢复|然后|或者|以及|同时)/u.test(
    s,
  )

// A numbered or delimited literal inside a field predicate. Consume the
// whole request, including constraints that must survive the edit. Ordinary
// search and questions about names remain on their existing paths.
export function fileNameAssignment(raw: string) {
  if (raw.length > 120) return
  const text = raw.normalize('NFKC').replace(/[\s，,。！!]/gu, '')
  const hit =
    /^(?:请你?|嗯|给我|麻烦你?|帮我|把|先|那|再|继续|现在){0,6}(?:(?:刚才|之前|原来|现有|当前)的?(?:限制|条件|筛选|排序)(?:继续|都)?(?:保持|保留|不变|别动)(?:不变)?[呀哦哈]?)?(?:再?加(?:上)?一?个条件)?((?![搜查筛保])\p{Script=Han})?(?:搜(?:索|一下|搜)?|查找|筛出|筛选出?|保留)(?:一下)?(?:文件的?)?(?:名字|名称|文件名|标题)(?:里(?:面|头)?|中|上)?(?:有|带有?|包含|含有?)(?:[“「"]([^”」"]+)[”」"]|(.{1,20}?)这?([一二两俩三四五六七八九1-9])个?字)的?(?:那些)?(?:文件|资料|文档|项目|结果)?(?:就好|就行)?[呀啊吧哈哦呗]*$/u.exec(
      text,
    )
  if (!hit) {
    const predicate = namePredicate(raw, 'knowledge')
    if (predicate?.kind === 'show' && safe(predicate.term)) return { term: predicate.term, literalVerb: true }
    return
  }
  const literalVerb = !hit[1] || hit[1] === '只' || hit[1] === '仅'
  if (!literalVerb && !sameLabel(hit[1]!, '只')) throw Error(unclear)
  const term = hit[2] ?? hit[3]!
  if (!safe(term)) throw Error(unclear)
  if (hit[4]) {
    const n = Number(hit[4]) || '〇一二三四五六七八九'.indexOf(hit[4].replace(/[两俩]/u, '二'))
    if (Array.from(term).length !== n) throw Error(unclear)
  }
  return { term, literalVerb }
}

// This short-lived lexicon is computed in process, from visible names.
// A near match is a clarification candidate, NEVER an automatic rewrite.
// Only one n/ng distinction may vary, never an initial or syllable count.
function suggest(term: string, rows: KnowledgeViewResult['documents']) {
  if (!/^\p{Script=Han}{2,8}$/u.test(term)) return
  const key = syllables(term).split('.')
  const found = new Set<string>()
  const base = (v: string) => v.replace(/([aei]n)g$/u, '$1')
  for (const row of rows.slice(0, 40)) {
    for (const run of row.name
      .normalize('NFKC')
      .slice(0, 80)
      .match(/\p{Script=Han}{2,}/gu) ?? []) {
      const sounds = syllables(run).split('.')
      if (sounds.length !== run.length) continue
      for (let i = 0; i + key.length <= sounds.length; i++) {
        let near = 0
        if (!key.every((s, j) => s === sounds[i + j] || (++near <= 1 && base(s) === base(sounds[i + j]!)))) continue
        const candidate = run.slice(i, i + key.length)
        if (candidate !== term && safe(candidate)) found.add(candidate)
        if (found.size > 1) return
      }
    }
  }
  return [...found][0]
}

export async function fileNameFilter(
  request: InterfaceCommand,
  before: KnowledgeViewResult,
  read: (term: string) => Promise<KnowledgeViewResult>,
) {
  const left = fileNameAssignment(request.text)
  const right = request.local ? fileNameAssignment(request.local) : left
  const choice = request.confirmed
  if (!left && !right && !choice) return
  if (
    !left ||
    !right ||
    left.term !== right.term ||
    request.readOnly ||
    before.section !== 'files' ||
    before.filter.query ||
    !request.binding ||
    request.binding.mode !== 'knowledge'
  )
    throw Error(unclear)
  if (choice && (choice.field !== 'library.query' || choice.revision !== before.revision)) throw Error(changed)
  const term = left.term
  const verify = async (word: string) => {
    const result = await read(word)
    if (
      result.section !== 'files' ||
      result.revision !== before.revision ||
      !isDeepStrictEqual(result.filter, before.filter) ||
      result.nameContains !== word ||
      !Number.isSafeInteger(result.count) ||
      result.count < result.documents.length ||
      result.count > before.count ||
      (result.count > 0 && !result.documents.length) ||
      result.documents.some((d) => !d.name.normalize('NFKC').toLowerCase().includes(word.toLowerCase()))
    )
      throw Error(changed)
    return result
  }
  const original = await verify(term)
  let selected = term
  let result = original
  if (!original.count) {
    const proposal = suggest(term, before.documents)
    if (!proposal || !request.local || choice?.term === term) throw Error('当前列表没有匹配的文件名，已保留原来的筛选')
    const match = await verify(proposal)
    if (!match.count || !match.nameQueryExact) throw Error(unclear)
    if (!choice)
      throw new LiteralQuestion(
        request.binding,
        { field: 'library.query', revision: before.revision },
        [request.text, request.local],
        [term, proposal],
      )
    if (choice.term !== proposal) throw Error(changed)
    selected = proposal
    result = match
  } else if (choice || (!left.literalVerb && !right.literalVerb)) throw Error(unclear)
  if (!result.nameQueryExact) throw Error('普通搜索还会命中其他字段，已保留原筛选。文件名匹配 ' + result.count + ' 份')
  return { filter: { ...before.filter, query: selected }, count: result.count }
}
