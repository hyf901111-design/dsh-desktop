import { withdrawnRequest } from '../../shared/spoken-navigation'
import { sameBinding, type WorkBinding } from './workspace-intent'
import type { InterfaceCommand } from './interface-native'

// A read-only answer after a missed filter is often technically correct
// but about the wrong population. Retain no utterances or row contents.
// A failed read alone does not invalidate an unrelated, confirmed filter.
const lists = new Set(['integrations', 'scheduled', 'knowledge'])
const change =
  /筛选?[出下到成]|过滤出|限定|限制[在到为成]|只[留看显筛要]|仅[显留看]|保留|沿用|重置|切[到回换]|[调改换转设][到回成为]|搜(?:索)?(?!索?[框栏词]|索?(?:到|出|完|后|结果))|检索|查找|清[掉空除]|恢复|排[到在]|按.{0,12}排|从[新旧大小]到[新旧大小]/u
const relative =
  /(?<!的)[这那]些|[这那]些(?:里面|当中|里|中)|[这那](?:一?[批组]|几[个份条项]|个(?:结果|列表|筛选|范围|分类)|边|里|儿)|本[页批组]|其中|^里面|剩下|余下|(?:刚刚?|刚才|上一步|上次)(?:的)?(?:结果|列表|范围|清单)|上述|(?:搜|筛|查|过滤|检索)(?:选|索)?(?:出来|出|到)(?=的|那|这|后|了|来[的那这])|(?:搜|筛|查|过滤|检索)(?:选|索)?(?:好|过|完|后)|当前(?:的)?(?:列表|结果|范围)|继续|再按/u
const standalone =
  /清[掉除空]|重置|回到全部|还原到全部|恢复(?:成|为|到)?(?:完整|所有|全部)|撤销|重新(?:搜索|筛选|检索)/u
const viewWords = (request: InterfaceCommand) =>
  [request.text, request.local ?? ''].map((s) => s.replace(/[\s，,。]/gu, ''))
export const uncertainScope = '上次筛选或排序未确认，下面是当前实际列表。'
export const noDependency = '上次筛选或排序未确认。请重新指定完整范围，已保留当前列表'

export class ResultContext {
  private missed?: { binding: WorkBinding; expires: number }
  clear() {
    this.missed = undefined
  }
  lost(request: InterfaceCommand) {
    const { binding } = request
    if (
      !request.unconfirmedList &&
      !viewWords(request).some(withdrawnRequest) &&
      binding &&
      lists.has(binding.mode) &&
      viewWords(request).some((s) => change.test(s) || /其[他它余].{0,10}(?:筛选|条件|顺序|排序).{0,6}(?:不动|照旧|保留|不变)/u.test(s))
    )
      this.missed = { binding, expires: Date.now() + 30000 }
  }
  prepare(request: InterfaceCommand) {
    const issue = this.missed
    if (!issue) return request
    if (Date.now() >= issue.expires || !sameBinding(issue.binding, request.binding)) {
      this.clear()
      return request
    }
    const words = viewWords(request)
    if (request.confirmed || !words.some((s) => relative.test(s) && !standalone.test(s))) return request
    // A new explicit request can always recover. A reference to unconfirmed
    // results can inspect the actual list but never change it in passing.
    return { ...request, readOnly: true, unconfirmedList: true }
  }
}
