// The office and admin console share a single wall clock, even for a speaker
// travelling with a laptop set to another time zone. Wire times are Unix seconds.
export type Talk = {
  id: number
  title: string
  speaker: string
  startsAt: number
  endsAt: number
  revision: number
}
export type TheaterTalk = Talk & { mine: boolean }
export type TheaterProgram = { items: TheaterTalk[]; now: number; after: number | null }
export const talkLabels = {
  reserve: '演讲预约',
  publish: '演讲预告',
  edit: '排期更新',
  withdraw: '演讲取消',
  restore: '排期恢复',
}
export type TalkAnnouncement = Talk & {
  kind: keyof typeof talkLabels
  organization: string
  updatedAt: number
  unread: boolean
}
export type TalkReceipt = Pick<Talk, 'id' | 'revision'>
export const announcementsKey = 'system:announcements'
export const talkKey = (talk: TalkReceipt) => `theater:${talk.id}:${talk.revision}`
export const unreadTalks = (talks?: TalkAnnouncement[]) => talks?.filter((talk) => talk.unread).length ?? 0

export function beijingInput(time: number) {
  return new Date((time + 8 * 3600) * 1000).toISOString().slice(0, 16)
}
export function beijingSeconds(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return NaN
  const time = Date.parse(input + ':00+08:00') / 1000
  return Number.isFinite(time) && beijingInput(time) === input ? time : NaN
}
export function talkTime(talk: Pick<Talk, 'startsAt' | 'endsAt'>) {
  const start = beijingInput(talk.startsAt),
    end = beijingInput(talk.endsAt)
  const date = start.slice(0, 10)
  const finish = date === end.slice(0, 10) ? end.slice(11) : end.replace('T', ' ')
  return date + ' ' + start.slice(11) + '–' + finish
}
export function suggestedTalk(now: number) {
  const start = Math.ceil((now + 300) / 1800) * 1800
  return { start: beijingInput(start), end: beijingInput(start + 3600) }
}
const positive = (n: number) => Number.isSafeInteger(n) && n > 0
const time = (n: number) => positive(n) && n < 253402300800
const line = (s: string, max: number) =>
  typeof s === 'string' && !!s.trim() && [...s].length <= max && !/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(s)
export function validTalk(value: Talk) {
  return (
    positive(value?.id) &&
    positive(value.revision) &&
    line(value.title, 60) &&
    line(value.speaker, 48) &&
    time(value.startsAt) &&
    time(value.endsAt) &&
    value.endsAt > value.startsAt &&
    value.startsAt % 60 === 0 &&
    value.endsAt % 60 === 0
  )
}
export function validAnnouncements(value: unknown): value is TalkAnnouncement[] {
  return (
    Array.isArray(value) &&
    value.length <= 100 &&
    new Set(value.map((item) => item?.id)).size === value.length &&
    value.every(
      (item: TalkAnnouncement) =>
        validTalk(item) &&
        time(item.updatedAt) &&
        typeof item.kind === 'string' &&
        Object.hasOwn(talkLabels, item.kind) &&
        typeof item.unread === 'boolean' &&
        line(item.organization, 180),
    )
  )
}
