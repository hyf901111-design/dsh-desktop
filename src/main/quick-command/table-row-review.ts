import { officeQuantity } from './office-numbers'
import type { TableRequest } from './table-request'

// 镇一行 or 镇银行 can be part of a real name. Treat a disagreement
// about this boundary as unresolved until the complete audio, both
// transcripts and the current, oriented sheet have all been checked.
const address = /^((?:请(?:你|帮忙|帮我)?|帮我|给我|替我|帮忙|麻烦(?:你|帮忙|帮我)?|我想要|赶紧|快点?)?[把将])(\p{Script=Han}{2,18}?)(这[一1]行|镇[一1]行|镇银行)的(\p{Script=Han}{2,18}?)(改[为成到]|设[为成]|调到)([零一二三四五六七八九十两百千\d]{1,10})[吧呀啊]?[。.!]?$/u

function assignment(text: string) {
  if (!text || text.length > 96) return
  const hit = address.exec(text.normalize('NFKC').replace(/[ \t]/gu,''))
  if (!hit) return
  const [,lead,record,marker,measure,verb,digits] = hit
  if (!record || !measure || !marker || !verb || !digits || !lead ||
      /[把将别看的请改加减设写说先不只应按再或需会想]|(?<!访)问|那[一1]?[行列]|这[一1]?[行列]|检查|确认|建议|原来|刚才|如果|之前|假如|怎么|取消|撤回|停下|选中|所有|全部|同时|然后|公式|条件|列宽|行高|字号|日期|时间|百分|总计|合计/u.test(record+measure)) return
  const amount = officeQuantity(digits)
  if (amount === undefined || !Number.isSafeInteger(amount) || amount < 0) return
  return {lead,record,marker,measure,verb,amount}
}

export const needsRowReview = (text:string) =>
  text.includes('镇') && assignment(text)?.marker.startsWith('镇') === true

// Both final readings must independently contain the entire same
// assignment. The device reading contributes no new number or target.
export function reviewedRow(device: string, exact: string) {
  const a=assignment(device), b=assignment(exact)
  if (!a || !b || !a.marker.startsWith('镇') || !b.marker.startsWith('这') ||
      a.record!==b.record || a.measure!==b.measure || a.lead!==b.lead ||
      a.verb!==b.verb || a.amount!==b.amount) return
  const form = (side: NonNullable<ReturnType<typeof assignment>>): TableRequest => ({
    kind: 'numbers', locator: '这一行',
    locationCue: { lead: side.lead, link: '的', ending: '', verb: side.verb, alternate: a.marker },
    changes: [{ target: side.record + '的' + side.measure, op: 'set', amount: side.amount }]
  })
  return { hosted: form(b), device: form(a) }
}

// Listen for a withdrawn edit or a competing target even if the general
// short-command matcher has already stopped considering this utterance.
// Number prefixes may grow by place value (400, 430, 436).
export class RowReviewTrace {
  private veto = false
  private writes?: Set<string>

  observe(text: string) {
    if (this.veto) return
    if (text.length > 96 ||
        /[不别吗呢？?]|(?<!访)问|等[等一]|检查|确认|建议|听说|如果|刚才|假如|怎么|只看|看[看下]|取消|撤回|撤销|停下|无需|暂停|算了|先停|然后|改错|原来|改回|说错|念[给出]|稍后/u.test(text)) {
      this.veto = true
      return
    }
    if (!/[改设调换写增减删]/u.test(text)) return
    const value = text.normalize('NFKC').replace(/[ \t]/gu, '')
    if (!/改[为成到]|设[为成]|调到|换成|写入|增加|减少|删除/u.test(value)) return
    this.writes ??= new Set()
    if (this.writes.size >= 12) this.veto = true
    else this.writes.add(value)
  }

  compatible(device: string, hosted: string) {
    if (this.veto) return false
    const final = assignment(hosted)
    if (!final) return false
    for (const text of this.writes ?? []) {
      if ([device, hosted].some(end => end.normalize('NFKC').replace(/[ \t]/gu, '').startsWith(text))) continue
      const part = assignment(text)
      if (!part || part.record !== final.record || part.measure !== final.measure ||
          part.verb !== final.verb || part.lead !== final.lead) return false
      if (part.amount === final.amount) continue
      const place = /0+$/u.exec(String(part.amount))?.[0].length
      if (!part.amount || !place || Math.floor(final.amount / 10 ** place) * 10 ** place !== part.amount) return false
    }
    return true
  }
}
