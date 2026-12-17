import type { Observation, WindowTarget } from './target'

type Action = {name:string; arguments?:Record<string,unknown>}
type Snapshot = WindowTarget & {
  id:string; send?:string; close?:string; draft?:string; messages:string[]
}

// The macOS driver may return an unverified action alongside a new AX tree.
// Only use the tree, never treat a tool acknowledgement as proof of delivery.
function read(shot: Observation): Snapshot | undefined {
  const meta = shot?.data?.metadata?.post_observation ?? shot?.data?.metadata
  const target = meta?.target_receipt
  if (!target || !shot.screenshots?.length || meta.used_cache) return
  const text = shot.data?.content?.map(item=>item.text).join('\n') ?? ''
  const id = /^Snapshot ID: (ps1_\w+)$/m.exec(text)?.[1]
  if (!id) return
  const result: Snapshot = {id,pid:target.pid,windowId:target.window_id,messages:[]}
  const drafts: string[] = []
  const sends: string[] = []
  let role = ''
  for (const row of text.split('\n')) {
    const group = /^(AX\w+) \(/.exec(row)
    if (group) role = group[1]!
    const el = /^  (elem_\d+) - "([^"]*)" - at /.exec(row)
    if (!el) continue
    const label = el[2]!
    if (role==='AXButton' && !row.includes('[not actionable]')) {
      if (/^(发送|发送消息|send|send message)$/iu.test(label)) sends.push(el[1]!)
      if (/^(close button|关闭按钮|关闭窗口)$/iu.test(label)) result.close = el[1]
    }
    if (role==='AXStaticText') result.messages.push(label)
    if (role==='AXTextArea' || role==='AXTextField') {
      const value = / - value: "([^"]+)"/u.exec(row)?.[1]?.trim()
      if (value) drafts.push(value)
    }
  }
  if (drafts.length===1) result.draft = drafts[0]
  if (sends.length===1) result.send = sends[0]
  return result
}

export function sendThenClose(text:string) {
  const compact = text.replace(/[\s\p{P}]/gu,'')
  if (/^(?:请|帮我|请帮我)?(?:输入|键入|搜索|翻译|查找)/u.test(compact)) return false
  return /(?:点击|单击|点)(?:一下)?发送(?:按钮)?(?:后|之后|然后|并且|并)?再?(?:关掉|关闭)/u.test(compact)
}

const uncertain = '未确认发送成功，已保留窗口，请核对后再操作'

// One user request, one send attempt, then at most one close of that window.
// Consume each snapshot before calling the driver, including on timeouts.
export class SendThenClose {
  private latest?: Snapshot
  private sent?: Snapshot
  private closed = false

  observe(shot: Observation) {
    this.latest = read(shot)
  }

  private confirmed(now: Snapshot) {
    const before = this.sent!
    if (before.pid!==now.pid || before.windowId!==now.windowId || before.id===now.id) return false
    const added = now.messages.filter(text=>!before.messages.includes(text))
    if (added.some(text=>/失败|异常|未发送|未能发送|未知|发送中|重试|failed|pending/i.test(text))) return false
    return added.some(text=>/^(?:消息)?(?:发送成功|已发送|message sent)(?:$|[，,。！! ])/iu.test(text)) ||
      !!before.draft && !now.draft && added.includes(before.draft)
  }

  prepare(call:Action): Action {
    const {name,arguments:args={}} = call
    if (['see','permissions'].includes(name) || ['app','window','dock'].includes(name) && args.action==='list') return call
    if (this.closed) throw Error('已经请求关闭窗口，请核对结果')
    const now = this.latest
    const press = name==='click' || name==='action' && args.action==='AXPress'
    if (!now || args.snapshot!==now.id || !press || !args.on ||
        (this.sent ? args.on!==now.close || !this.confirmed(now) : args.on!==now.send))
      throw Error(this.sent ? uncertain : '未能核实发送按钮，已停止操作')
    this.latest = undefined
    if (this.sent) this.closed = true
    else this.sent = now
    return {...call,name:'action',arguments:{on:args.on,snapshot:now.id,action:'AXPress'}}
  }

  get warning() {
    if (this.sent && !this.closed && (!this.latest || !this.confirmed(this.latest))) return uncertain
  }
}
