import { address, outerLot, outerLots } from '../tools/home-lots.mjs'
import { plotFor } from './hills-plan'
import { entrance, streetYaw } from './hills-overview'

type Neighbor = { owner: string; name?: string; mine: boolean; lot: number }
export type Reply<T extends Neighbor> = { line: string; residents: T[]; unknown?: boolean }
const normalize = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{Z}]/gu, '')
const numbers = '零一二三四五六七八九'
function houseNumber(raw: string) {
  const s = raw.replace(/〇/g, '零').replace(/两/g, '二')
  if (/^\d+$/.test(s)) return Number(s)
  let sum = 0,
    part = 0
  for (const c of s) {
    if (numbers.includes(c)) part = part * 10 + numbers.indexOf(c)
    else {
      const scale = c === '千' ? 1000 : c === '百' ? 100 : 10
      sum += (part || 1) * scale
      part = 0
    }
  }
  return sum + part
}

// Give directions as seen on the map. Numbers are actual assigned lots,
// so changing a person's address updates the answer without retraining.
export function directions(lot: number) {
  const outside = outerLot(lot)
  if (outside) return outside.landmark
  const p = plotFor(lot)
  const dx = p.x - entrance.x,
    dz = p.z - entrance.z
  const u = dx * Math.cos(streetYaw) - dz * Math.sin(streetYaw)
  const v = dx * Math.sin(streetYaw) + dz * Math.cos(streetYaw)
  if (Math.hypot(u, v) < 20) return '就在大门' + (u < 0 ? '左边' : '右边')
  const side = Math.abs(u) > Math.abs(v) * 0.31 ? (u < 0 ? '左' : '右') : ''
  const vertical = Math.abs(v) > Math.abs(u) * 0.39 ? (v < 0 ? '上' : '下') : ''
  return '在大门的' + side + vertical + '方'
}

// Only match against the calling account's visible homes in the selected
// organization. A model must never resolve or generate an address.
export function askGuard<T extends Neighbor>(question: string, neighbors: T[], last?: T): Reply<T> {
  const q = normalize(question)
  const respond = (line: string, residents: T[] = []): Reply<T> => ({ line, residents })
  const found = (r: T) =>
    respond((r.mine ? '您家' : r.owner + '的家') + '在 ' + address(r.lot) + ' 号，' + directions(r.lot) + '。', [r])
  const select = (matches: T[]) =>
    matches.length === 1 ? found(matches[0]!) : respond('有几户符合，您想找哪一家？', matches)
  if (!q || /^(你好呀?|您好|早上好|嗨|hi|hello|你是谁|保安|门卫|在吗)$/.test(q))
    return respond('您好，您想找哪位住户？')
  if (/^(谢谢(你|您)?|多谢|辛苦了|再见|好的)$/.test(q)) return respond('不客气，祝您在小镇玩得开心！')
  if (
    /^(带我过去|带路|带我去|他家|她家|怎么走|去那里|去[他她]家|[他她]住哪[里儿]?|[他她]住几号|[他她]家怎么走)$/.test(
      q,
    ) &&
    last &&
    neighbors.includes(last)
  )
    return found(last)
  if (/(我家|我的家|我的房子|我住哪|我住几号|我的住[所宅址]|我的门牌|我的分身|我自己的家)/.test(q)) {
    const me = neighbors.find((r) => r.mine)
    return me ? found(me) : respond('这里还没有您的住宅。')
  }
  if (!neighbors.length) return respond('这里还没有可查询的住户。')
  if (
    /^(这里|社区|小镇|附近)?(有谁|住(着|了)?谁|都有谁|住户名册|住户列表|有哪些(住户|人|邻居)|谁住(在)?这里|所有住户)$/.test(
      q,
    )
  )
    return respond('这些是您可以拜访的邻居。', neighbors)
  const names = (r: T) => [normalize(r.owner), normalize(r.name ?? '')].filter(Boolean)
  const direct = neighbors.filter((r) => names(r).includes(q))
  if (direct.length) return select(direct)
  const refersTo = (n: string) => {
    const offset = q.indexOf(n)
    if (n.length < 2 || offset < 0) return false
    // Do not match a shorter username inside a different account's label.
    const previous = q[offset - 1] ?? ''
    const next = q[offset + n.length] ?? ''
    return !(/[a-z0-9]$/.test(n) && /[a-z0-9]/.test(next)) && !(/^[a-z0-9]/.test(n) && /[a-z0-9]/.test(previous))
  }
  const mentioned = neighbors.filter((r) => names(r).some(refersTo))
  if (mentioned.length) {
    const longest = Math.max(
      ...mentioned.flatMap((r) =>
        names(r)
          .filter(refersTo)
          .map((n) => n.length),
      ),
    )
    return select(mentioned.filter((r) => names(r).some((n) => n.length === longest && refersTo(n))))
  }
  const outer = q.match(/外圈(?:第)?(\d{1,7}|[零〇一二两三四五六七八九十百千]{1,7})/u)
  if (outer) {
    const target = outerLots[houseNumber(outer[1]!) - 1]
    const r = target && neighbors.find(r => r.lot === target.lot)
    return r ? found(r) : respond('没有查到这个门牌的住户。')
  }
  const no =
    q.match(/(\d{1,7}|[零〇一二两三四五六七八九十百千]{1,7})(?:号|栋|幢|宅|室)/u) ??
    q.match(/^(?:门牌|门牌号)?(\d{1,7}|[零〇一二两三四五六七八九十百千]{1,7})$/u)
  if (no) {
    const r = neighbors.find((r) => r.lot === houseNumber(no[1]!))
    if (r) return found(r)
  } else {
    const key = q
      .replace(
        /^(?:你好|您好|门卫|保安|大哥|师傅|麻烦|能不能|能否|帮我|带我|我想|我要|去|请问|一下|问|拜访|找|查询|请|查|见|看看|告诉我)+/u,
        '',
      )
      .replace(
        /(?:的数字分身|家|的|住宅|住址|房子|住所|师傅|老师|先生|女士|同学|住|去|怎么走|在哪|哪|里|儿|几号|在|吗|呢|呀|啊)+$/u,
        '',
      )
    if (key) {
      const matches = neighbors.filter((r) => names(r).some((n) => n.includes(key)))
      if (matches.length) return select(matches)
    }
  }
  return { line: '没找到这户人家，换个姓名或门牌号试试吧。', residents: [], unknown: true }
}
