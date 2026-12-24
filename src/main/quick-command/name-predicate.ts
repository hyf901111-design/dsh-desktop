import {sameLabel} from './interface-sounds'
import { safeInterfaceQuery } from '../../shared/command-interface'
import { withdrawnRequest } from '../../shared/spoken-navigation'
import { listNameQuestion } from '../../shared/spoken-list-name'

type Page = 'knowledge' | 'scheduled' | 'integrations'
// The noun is part of the relation. A file name is not its contents, a
// task name is not its status, and a plug-in category is not a search term.
const scopes: Record<Page, RegExp> = {
  knowledge: /^(?:知识库(?:里面?|中|的)?)?(?:文件资料|文件(?!名)|文档|资料)(?:里面的|中的|里面?|中|的)?/u,
  scheduled: /^(?:定时|计划)?任务(?:列表)?(?:里面?|中|的)?/u,
  integrations: /^(?:插件(?:项)?|扩展|条目|项目)(?:列表)?(?:里面?|中|的)?/u,
}
const fields = /^(?:文件名(?:称)?|名称|名字|标题)(?:里面?|中|里头|上)?/u
const comparison = /^(?:含有?|包含|带有?|带着|有)/u
const prefix =
  /^(?:请你?|能否|你?帮我|替我|给我|麻烦你?|先|再|现在|目前|当前|就|只|仅|也|那|我想|在|把|将|这[批些]|列表[里中]?|结果[里中]?|现有的?){0,8}/u
const projection = /^(?:统计|数数|数|[查看]一?[查看]|看|查|列出|告诉我|读|报|核对|确认)(?:一?下)?/u
const narrow = /^(?:搜(?:索|一?搜)?|查找|找出|筛选?出?|显示|保留|留下?)(?:一?下)?/u
const count = /^(?:总共|一共|合计|目前|现在|还|剩下?|有)*(多少|几)(?:份|个|条|项)?$/u
const listing = /^(?:都|有|还有)?(?:哪些|哪几[份项个条]|分别叫(?:什么|啥)(?:名字)?)$/u
const term = /^(?:[“"「《'‘]([^"”」》'’]{1,32})[”"」》'’]|([\p{Script=Han}A-Za-z0-9_.+-]{1,32}?))的(.{0,36})$/u
const ambiguous =
  /其他|没有|不含|不带|排除|或者|和|以及|同时|再把|然后|并且|要是|假如|如果|的话|操作|命令|发[给送]|清[空除]|打开|删除|点[击开]|撤销|重置|修改|设置|按.{1,10}排|[一二两俩三四五六七八九十1-9]个?字|文件夹/u

// Consume the complete relation, never just the substring after “带”.
// A query about a population has no authority to change a search field.
// The editor and projection paths both verify the literal against the
// entire client result, before any truncation to a display page.
export function namePredicate(raw: string, page: Page) {
  if (!raw || raw.length > 132 || withdrawnRequest(raw)) return
  const presence = page !== 'knowledge' && listNameQuestion(raw)
  if (presence) return presence
  const clean = raw.normalize('NFKC').replace(/\s+/gu, '')
  const question = /[?吗呢]/u.test(clean)
  const content = clean.replace(/[。.!?呀啊哦吧哈呗嘛呢吗]+$/u, '').replace(prefix, '')
  const action = narrow.exec(content) ?? projection.exec(content)
  const show = !!action && narrow.test(action[0])
  let body = content
    .slice(action?.[0].length ?? 0)
    .replace(prefix, '')
    .replace(/^(?:全部|所有)(?:的)?/u, '')
  if (ambiguous.test(body)) return
  const scoped = scopes[page].exec(body)
  if (scoped) body = body.slice(scoped[0].length)
  else if (page === 'knowledge') body = body.replace(/^知识库(?:里|中|的)?/u, '')
  const field = fields.exec(body)
  if (!field && !scoped) return
  if (page !== 'knowledge' && field?.[0].startsWith('文件')) return
  body = body.slice(field?.[0].length ?? 0)
  const op = comparison.exec(body)
  if (!op || (!field && op[0] === '有')) return
  const parts = term.exec(body.slice(op[0].length))
  if (!parts) return
  const value = parts[1] ?? parts[2]!
  if (
    !safeInterfaceQuery(value) ||
    (!parts[1] &&
      /(?:[、,，]?或|[,，]|的文件|分类|格式|已启用|暂停|已完成|来源|生成|上传|文件名|关键词|有几|多少|前[一二两三四五]|第[一二三四五]|别动|不动)/u.test(
        value,
      ))
  )
    return
  const tail = parts[3]!.replace(/^(?:所有|全部)(?:的)?/u, '')
  // Only the generic unit after a full, literal noun may be a homophone.
  // Never repair the keyword or infer a category change.
  const unit = page === 'integrations' && /^插件\p{Script=Han}(?=就|即|$)/u.test(tail) && sameLabel(tail[2]!, '项')
  const noun = scopes[page].exec(unit ? '插件项' + tail.slice(3) : tail)
  const rest = tail.slice(noun?.[0].length ?? 0).replace(/^,/u, '')
  if (count.test(rest) || listing.test(rest))
    return { kind: 'inspect' as const, term: value, limit: count.test(rest) ? 0 : 5 }
  if (!show || question || !field || !noun || !/^((?:就|即)(?:好|行|可|可以))?$/u.test(rest)) return
  return { kind: 'show' as const, term: value, limit: 0 }
}

// Detect an unconsumed predicate independently of the successful parser.
// A full-list count cannot substitute for an uncertain name predicate.
export function mentionsNameTest(raw: string) {
  return /(?:文件(?:名(?:称)?)?|文档|资料|名[称字]|标题|任务|条目|项目|插件)(?:里(?:面|头)?|中|上)?(?:含|包含|带(?!来)|叫(?!什么|啥|哪|怎么|名字))|(?:[名明](?:字|称)?)(?:里|中)?有.{1,50}的/u.test(
    raw.normalize('NFKC').replace(/\s+/gu, ''),
  )
}
