import { validTalk, type TheaterTalk } from '../shared/theater-talks'
import type { OfficeReply } from '../shared/digital-office'
import type { AccountService } from './account-service'

export type TheaterScope = { org: string; area: string; generation: number }
const id = (key: unknown): key is string => typeof key === 'string' && /^[\w-]{1,128}$/.test(key)
const number = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const failure = (status: number, error: string): OfficeReply => ({ status, body: { error } })
const changed = () => failure(409, '剧院已切换，请重新查看排期。')

// Project the four permitted actions onto fixed routes. Only the signed-in
// session determines the theater, the speaker, and the booking owner.
export async function requestTalks(
  account: Pick<AccountService, 'messagingRequest'>,
  data: Record<string, unknown>,
  scope: () => TheaterScope | undefined,
): Promise<OfficeReply> {
  const current = scope()
  if (!current || current.org.startsWith('private:') || !id(current.org) || !id(current.area))
    return failure(403, '当前没有这个剧院的排期权限。')
  const same = () => {
    const next = scope()
    return next?.generation === current.generation && next.org === current.org && next.area === current.area
  }
  const headers: Record<string, string> = { 'x-ework-organization': current.org, 'x-ework-area': current.area }
  const { action, after, operationId, title, startsAt, endsAt, recipients } = data
  const invalid = () => failure(400, '请检查演讲主题、起止时间和提醒成员。')
  let body: string | undefined
  if (action === 'talks') {
    if (after != null) {
      if (!number(after) || after % 60 || after >= 253402300800) return invalid()
      headers['x-ework-after'] = String(after)
    }
  } else if (action === 'reserve-talk') {
    if (
      !id(operationId) ||
      typeof title !== 'string' ||
      !title.trim() ||
      [...title].length > 60 ||
      !number(startsAt) ||
      !number(endsAt) ||
      startsAt % 60 ||
      endsAt % 60 ||
      startsAt >= endsAt ||
      !Array.isArray(recipients) ||
      !recipients.every(id) ||
      new Set(recipients).size !== recipients.length
    )
      return invalid()
    body = JSON.stringify({ action: 'reserve', operationId, title: title.trim(), startsAt, endsAt, recipients })
    if (Buffer.byteLength(body) > 65536) return invalid()
  } else if (action === 'cancel-talk') {
    if (!number(data.id) || !number(data.revision)) return invalid()
    body = JSON.stringify({ action: 'withdraw', id: data.id, revision: data.revision })
  } else if (action !== 'talk-members') return invalid()
  if (body) headers['content-type'] = 'application/json'
  try {
    const response = await account.messagingRequest(
      action === 'talk-members' ? '/digital-office/talks/members' : '/digital-office/talks',
      { method: body ? 'POST' : 'GET', headers, cache: 'no-store', ...(body && { body }) },
      AbortSignal.timeout(15000),
    )
    const page = await response.json()
    if (!same()) return changed()
    if (!response.ok) {
      if (response.status === 401) return failure(401, '请重新登录后查看排期。')
      if (response.status === 403) return failure(403, '当前没有这个剧院的排期权限。')
      if (response.status === 429) return failure(429, '操作频繁，请稍后再试。')
      if (response.status === 400) return invalid()
      if (response.status === 409) {
        switch (page?.error?.code) {
          case 'THEATER_RECIPIENT_CHANGED':
            return failure(409, '成员名单有变化，请重新选择提醒成员。')
          case 'THEATER_BOOKING_PAST':
            return failure(409, '开始时间已过，请重新选择。')
          case 'THEATER_BOOKING_CONFLICT':
            return failure(409, '这个时间段已被预约，请换个时间。')
          default:
            return failure(409, '排期已有变化，请刷新后重试。')
        }
      }
      throw Error()
    }
    if (body && page?.ok === true) return { status: 200, body: { ok: true } }
    if (action === 'talk-members' && Array.isArray(page?.members)) {
      const members = page.members.map((item: Record<string, unknown>) => {
        if (!id(item?.id) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 180) throw Error()
        return { id: item.id, name: item.name }
      })
      return { status: 200, body: { members } }
    }
    if (action !== 'talks' || !Array.isArray(page?.items) || page.items.length > 4 || !number(page.now)) throw Error()
    let end = 0
    const items = page.items.map((item: TheaterTalk) => {
      if (
        !validTalk(item) ||
        typeof item.mine !== 'boolean' ||
        item.endsAt <= page.now ||
        item.startsAt < end ||
        (number(after) && item.startsAt <= after)
      )
        throw Error()
      end = item.endsAt
      const { id, title, speaker, startsAt, endsAt, mine, revision } = item
      return { id, title, speaker, startsAt, endsAt, mine, revision }
    })
    if (page.after !== null && (items.length !== 4 || page.after !== items.at(-1).startsAt)) throw Error()
    return { status: 200, body: { items, now: page.now, after: page.after } }
  } catch {
    if (!same()) return changed()
    return failure(503, body ? '暂未收到回执，请查看最新排期。' : '暂时无法读取剧院排期。')
  }
}
