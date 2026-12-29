import { continuedSelection } from './online-selector'
import { withdrawnRequest } from '../../shared/spoken-navigation'
import { sameBinding, type WorkBinding } from './workspace-intent'
import type { InterfaceCommand } from './interface-native'

// A read-only answer after a missed filter is often technically correct
// but about the wrong population. Retain no utterances or row contents.
// A failed read alone does not invalidate an unrelated, confirmed filter.
// A location before a lookup is a constraint on the current page. It
// cannot authorize navigation. Never interpret a location *after* the
// verb (the search term), or a "go to … then …" sequence, this way.
const listPages={scheduled:'定时任务',integrations:'插件中心',knowledge:'知识库'} as const
const lists = new Set(Object.keys(listPages))
function requestedList(text:string) {
  const next=continuedSelection(text)
  if(next)return {mode:next.mode,search:false} as const
  const body=text.replace(/^(?:嗯|啊|那个|现在|能否|可以|麻烦[你您]?|请[你您]?|帮忙|给我|帮我|替我|先|直接|然后|再|接着|快点?){0,6}/u,'')
    .replace(/^(?:在|从)?(?:当前|这个)?(?:页面的?)?/u,'')
  const target=/^((?:定时|计划)任务(?:的?列表)?|任务列表|插件(?:中心(?:的?列表)?|列表)|知识库(?:文件)?(?:列表)?|文件资料(?:列表)?)(?:页面?)?(?:里面?|中|内|上|这边|的)?(?:再|帮我|给我|请)?(?:搜|检索|查找|查一下|找一下)/u.exec(body)?.[1]
  if(target){
    const mode=target.includes('任务')?'scheduled':target.startsWith('插件')?'integrations':'knowledge'
    return {mode,search:true} as const
  }
  const pick=/^(状态|类型|分类|页签)(?:筛选|选择)?(?:栏|框)?(?:里面?|中|内)?(?:选[择中]?|切换?到|点[击按]?|挑|只看)(已开启|已暂停|已完成|全局任务|组件任务|技能|应用|插件|MCP|文件资料|经验记忆)/iu.exec(body)
  if(pick){
    const mode=pick[1]==='分类'?'integrations':pick[1]==='页签'?'knowledge':'scheduled'
    return {mode,search:false} as const
  }
}
// A missed destination or category leaves an implicit follow-up on
// the previous list. Keep only the binding, never search text.
const listTarget = /(?:去|到|前往|打开|进(?:入)?)(?:一下|下)?(?:插件中心|定时任务|计划任务|知识库)|(?:点[击按]?|选[择中]?|切换?)(?:一下|下|到|成)?(?:技能|插件|应用|MCP|文件资料|经验记忆|已开启|已暂停|已完成)(?:分?类|页签|标签|这栏|那栏)?/iu
// Separate online recordings can contain one filter and one bare search.
// A closed field name plus a selection verb is a reason to stop after a
// miss, never evidence that the field was actually selected. Do not use
// a word inside the search term (e.g. “搜索插件”) as a selection.
function selectionAttempt(s:string,mode?:string) {
  const wanted=requestedList(s)
  if(wanted)return !wanted.search||wanted.mode!==mode
  const prefix=s.split(/搜|检索|查找/u,1)[0]!
  return listTarget.test(prefix) || /(?:分类|类别|状态|类型|页签|应用|插件|技能|MCP|已暂停|已完成|已开启|全部类型|组件任务|全局任务|文件资料|经验记忆)/iu.test(prefix) &&
    /(?:[选挑点筛切换设调改转]|只[留看要]|仅[显看留]|打开|恢复)/u.test(prefix)
}
const spokenContinuation=/^(?:(?:嗯|啊|那个|现在|麻烦[你您]?|请[你您]?|给我|帮我|替我|先|直接|就|快点?)){0,6}(?:(?:在|从)?(?:列表|这里|这边|这儿)(?:里面?|中|内)?)?(?:搜|查找|查一下|查下|找一下|找找|找下|检索|[把将]?(?:搜索[栏框词]|检索词|关键[词字])(?:里|中)?(?:改[成为]|换成|设为|输入|填入))/u
const change =
  /筛选?[出下到成]|过滤出|限定|限制[在到为成]|只[留看显筛要]|仅[显留看]|保留|沿用|重置|切[到回换]|[调改换转设][到回成为]|搜(?:索)?(?!索?[框栏词]|索?(?:到|出|完|后|结果))|检索|查找|清[掉空除]|恢复|排[到在]|按.{0,12}排|从[新旧大小]到[新旧大小]/u
const relative =
  /(?<!的)[这那]些|[这那]些(?:里面|当中|里|中)|[这那](?:一?[批组]|几[个份条项]|个(?:结果|列表|筛选|范围|分类)|边|里|儿)|本[页批组]|其中|^里面|剩下|余下|(?:刚刚?|刚才|上一步|上次)(?:的)?(?:结果|列表|范围|清单)|上述|(?:搜|筛|查|过滤|检索)(?:选|索)?(?:出来|出|到)(?=的|那|这|后|了|来[的那这])|(?:搜|筛|查|过滤|检索)(?:选|索)?(?:好|过|完|后)|当前(?:的)?(?:列表|结果|范围)|继续|再按/u
// A pause can turn “pick a category, then search” into two requests.
// A bare continuation would search the previous category if the first
// request was rejected. A fresh filter or a standalone lookup can retry.
const dependentSearch =
  /^(?:[嗯啊哎诶]|好的?|行|那)?(?:然后|接着|紧接着|接下来|再)(?:再|请你?|帮我|给我|替我|直接|顺便|就){0,3}(?:(?:在|从)?(?:(?:这个|当前|本)?(?:列表|结果|范围)(?:里面?|内|中)?|[这那](?:儿|里|边)?)(?:再|就|给我|帮我)?)?(?:搜|查找|检索|[把将]?(?:搜索[栏框词]|检索词|关键[词字])(?:里|中|里的字)?(?:改[成为]|换成|设为|输入|填入))/u
const standalone =
  /清[掉除空]|重置|回到全部|还原到全部|恢复(?:成|为|到)?(?:完整|所有|全部)|撤销|重新(?:搜索|筛选|检索)/u
const viewWords = (request: InterfaceCommand) =>
  [request.text, request.local ?? ''].map((s) => s.replace(/[\s，,。]/gu, ''))
export const uncertainScope = '上次筛选或排序未确认，下面是当前实际列表。'
export const noDependency = '上次筛选或排序未确认。请重新指定完整范围，已保留当前列表'

export class ResultContext {
  private missed?: { binding: WorkBinding; failedAt: number; selection: boolean }
  clear() {
    this.missed = undefined
  }
  lost(request: InterfaceCommand) {
    const { binding } = request
    const selection = viewWords(request).some(s=>selectionAttempt(s,binding?.mode))
    if (
      !request.unconfirmedList &&
      !viewWords(request).some(withdrawnRequest) &&
      binding &&
      lists.has(binding.mode) &&
      (selection || viewWords(request).some((s) => change.test(s) || listTarget.test(s) || /其[他它余].{0,10}(?:筛选|条件|顺序|排序).{0,6}(?:不动|照旧|保留|不变)/u.test(s)))
    ) {
      const previous=this.missed
      const keep=previous?.selection && sameBinding(previous.binding,binding) && Date.now()-previous.failedAt<30000
      this.missed = { binding:{...binding}, failedAt: Date.now(), selection:selection || !!keep }
    }
  }
  prepare(request: InterfaceCommand) {
    const words = viewWords(request)
    if(request.voiceFinal && request.binding && lists.has(request.binding.mode)){
      for(const text of words){
        const wanted=requestedList(text)
        if(wanted&&wanted.mode!==request.binding.mode)
          throw Error('请先打开'+listPages[wanted.mode]+'再操作，已保留当前列表')
      }
    }
    const issue = this.missed
    if (!issue) return request
    if (Date.now() - issue.failedAt >= 30000 || !sameBinding(issue.binding, request.binding)) {
      this.clear()
      return request
    }
    if (request.confirmed) return request
    // A pause can omit “然后” entirely. If the lookup began before
    // feedback it is not a fresh retry on the visible list.
    if (request.unscopedSearchAt !== undefined && request.unscopedSearchAt <= issue.failedAt)
      throw Error(noDependency)
    if (words.some(s => dependentSearch.test(s))) throw Error(noDependency)
    if (issue.selection && request.voiceFinal && !request.local && words.some(s=>spokenContinuation.test(s)||requestedList(s)?.search)) throw Error(noDependency)
    if (!words.some((s) => relative.test(s) && !standalone.test(s))) return request
    // A new explicit request can always recover. A reference to unconfirmed
    // results can inspect the actual list but never change it in passing.
    return { ...request, readOnly: true, unconfirmedList: true }
  }
}
