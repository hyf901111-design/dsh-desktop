import { setTimeout as delay } from 'node:timers/promises'
import type { InterfaceProbe, InterfaceSnapshot } from '../../shared/command-interface'

export type UsageTarget = { kind: 'explore'; page: 'usage' }
const open =
  /^(?:嗯|请你?|先|替我|麻烦你?|帮我|给我|再|直接|奥德赛|客户端|把){0,6}(?:去|进入|打开|切到|切换到|点开|进到)(?:探索页?的?)?(?:管理用量|用量管理)(?:那?个?页面?)?/u

const shortWindow = /(?:5|五)个?(?:小时|h)|短期|短时/iu
const weekly = /周|星期|七天|7天/u
const meterName = /用量|额度|配额/u
const balance = /多少|剩[余下了]?|几成|百分比|占比/u
const reset = /重置|恢复|多久|几[点时]|啥时候|什么时[间候]|何时/u
const inspect = /念[出下]?|报[出下]?|读[出下]?|看一?下|看看|查一?下|查查|核对|告诉|查询|确认/u
const context =
  /管理用量|用量管理|奥德赛|客户端|探索页?|[账帐]号|本轮|这轮|当前|现在|眼下|目前|还[有能]?|可用|还能用|多长时间|时间|各自|分别|这两[项个]|[这本每]个?/u
const polite =
  /顺便|再帮|麻烦|然后|接着|一[下遍起]|出来|给我|替我|帮我|请问?|想知道|你|在|我|还|也|先|就|和|跟|及|各|都|的|呀|哦|啊|呢|啦|嘛|呗|吧|哈|有|了|要|是|用/u
// Consume a closed set of period, meter and read-only words. Any leftover
// subject or instruction belongs to a different handler. In particular a
// question about remaining usage never authorizes opening the account page.
const tokens = new RegExp(
  [shortWindow, weekly, meterName, balance, reset, inspect, context, polite].map((r) => r.source).join('|'),
  'giu',
)
export function usageQuestion(raw: string) {
  const text = raw.normalize('NFKC').replace(/[\s,，。！!？?、]/gu, '')
  if (!text || text.length > 75) return
  // An elliptical period question only makes sense *inside* Usage. Do
  // not interpret it as a request for a profile hint on a different page.
  const visibleOnly = !meterName.test(text)
  if (visibleOnly && !shortWindow.test(text) && !weekly.test(text)) return
  if (visibleOnly && !/还剩|剩余|重置|几成|百分比/u.test(text)) return
  const rest = text.replace(open, '')
  if ((!balance.test(rest) && !reset.test(rest) && !inspect.test(rest)) || rest.replace(tokens, '')) return
  const short = shortWindow.test(rest)
  const week = weekly.test(rest)
  return { visibleOnly, open: rest !== text, fiveHour: short || !week, week: week || !short, reset: reset.test(rest) }
}

export async function usageAnswer(
  ask: NonNullable<ReturnType<typeof usageQuestion>>,
  view: InterfaceSnapshot,
  probe: InterfaceProbe,
  navigate: (target: UsageTarget, signal: AbortSignal) => Promise<void>,
  signal: AbortSignal,
  check: () => void,
) {
  if (!view.usageVisible) {
    if (!ask.open) {
      if (!ask.visibleOnly && ask.fiveHour && !ask.week && !ask.reset) {
        const next = await probe({ token: view.token, readUsage: true }, signal)
        check()
        if (next.fiveHourHint) return next.fiveHourHint
      }
      throw Error('当前页面没有显示所需用量。可以先说“打开管理用量”')
    }
    if (['settings', 'dialog', 'session-search'].includes(view.surface)) throw Error('请先结束当前面板操作')
    // Never turn a late, stale observation into a page switch.
    await probe({ token: view.token }, signal)
    check()
    await navigate({ kind: 'explore', page: 'usage' }, signal)
    check()
    view = await probe({}, signal)
    check()
    if (view.surface !== 'explore' || !view.usageVisible) throw Error('没有确认管理用量页面，请检查登录状态')
  }
  // Only the active usage pane can supply a receipt. During the first
  // request its labels can be visible before the meters have loaded.
  for (let pass = 0; pass < 12; pass++) {
    const next = await probe({ token: view.token, readUsage: true }, signal)
    check()
    if (next.surface !== 'explore' || !next.usageVisible) throw Error('管理用量已切换，已停止读取')
    if (next.usage) return [ask.fiveHour && next.usage.fiveHour, ask.week && next.usage.week].filter(Boolean).join('。')
    view = next
    if (pass < 11) await delay(120, undefined, { signal })
    check()
  }
  throw Error('管理用量暂时没有显示可用数据，请稍后再查')
}
