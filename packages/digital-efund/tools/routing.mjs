import { mentions } from './address.mjs'
import { ensure } from './ework.mjs'

const notice = /(?:无[需须]|不必|不需要|不用|不要)(?:大家|任何人)?(?:回复|回应|回[复答]我|作答|回话|回消息)|仅(?:做)?(?:通知|同步|告知|广播)|只通知|只做通知|请勿回复|no reply (?:needed|required)/i
const meeting = /(?:开个?会|开一?场会议|召开|碰头|一起讨论|讨论一下|开个?讨论会|会商|脑暴|头脑风暴)/
const split = /协作|合作|任务分工|分头|分工|分别负责|各自负责|共同完成|一起(?:做|整理|写|拟|完成|制定)|互相核对/
const follow = /^(?:请|你|那|再|请你|麻烦)?(?:继续|刚才|上面|上一条|刚刚|接着|基于|按(?:照)?[上刚]|然后|补充|改为|改成|把它|展开|详细|为什么|还有呢|换[个一])/
const sensitive = /机密|保密|隐私|私密|私下|涉密|身份证|口令|密钥|密码|账号|验证码|仅[你我]|私聊|不用找|不要(?:问|联系|分享|转发|找)|别(?:问|联系|分享|转发|找)|独立完成|自己(?:来|做|完成)|不(?:用|需要|允许)协作|secret|token|password|https?:|www\.|[\w.+-]@|\d{7,}/i
const unavailable = (p) => ['queued','sending','waiting'].includes(p.status)
export const busyWith = (job,id) => !job.paused &&
  [...(job.past ?? []),job].some(t => t.parts.some(p => p.agent.id === id &&
    (unavailable(p) || ['discussion','minutes'].includes(job.round))))

// Publication is one local event per office session. Delivering to an IM
// assistant always triggers a model turn, so only selected speakers get a
// request. Never use a model (or private profile data) to pick a speaker.
export function route({roster, jobs, text, mode, source, officeSession, members}) {
  ensure(source === 'team' || source === 'broadcast' || source === 'self','发言入口无效。')
  const self = roster.find(p => p.mine)
  ensure(self, '没有找到你的数字分身，请刷新成员后再试。')
  const {ids, body, error} = mentions(text, roster)
  ensure(!error,error)
  ensure(body, '请在 @ 成员后写下消息。')
  ensure(members === undefined || (Array.isArray(members) && members.length === ids.length &&
    ids.every((id,i) => id === members[i])), '提及的成员已变化，请重新核对。',409)
  ensure(source !== 'self' || ids.includes(self.id),'请 @ 自己委派任务，或选择「和大家说」。')
  const targeted = roster.filter(p => !p.mine && ids.includes(p.id))
  const publicPost = !ids.length
  const previous = jobs.filter(j => j.officeSession === officeSession && j.audience?.length)
  const last = previous.at(-1)
  const recent = new Map()
  for (const j of previous) for (const p of j.parts) recent.set(p.agent.id,j.created)
  const available = roster.filter(p => !p.mine && !jobs.some(j => busyWith(j,p.id)))
  const continuing = follow.test(body) && last
  const preferred = continuing ? last.parts.find(p => p.answer)?.agent.id : undefined
  available.sort((a,b) => Number(b.id === preferred)-Number(a.id === preferred) ||
    (recent.get(a.id) ?? 0) - (recent.get(b.id) ?? 0))
  if (ids.includes(self.id)) {
    ensure(targeted.length <= 1,'委派给自己的分身时，最多指定一位协作者。多人分工请直接 @ 同事。')
    const helper = sensitive.test(body) ? undefined : (targeted[0] ?? available[0])
    ensure(!targeted.length || helper,'这条委派适合私下处理，请移除其他 @ 成员。')
    return {source, intent:'delegate', mode:'same', agents:[self], body, helper,
      suggestHelp:!!helper && (!!targeted.length || split.test(body) || meeting.test(body) ||
        /找人|请教|沟通|商量|协助|询问|请[别同]|问问|联系|帮我问|自主决定|复核/.test(body))}
  }
  const implicit = mode === 'auto' || !mode
  const silent = publicPost && (mode === 'notice' || (implicit && notice.test(body)))
  const requested = silent ? 'notice' : implicit
    ? meeting.test(body) && !/不(?:要|用|必|需要)开会/.test(body) ? 'meeting'
      : split.test(body) ? 'split' : 'same'
    : mode
  ensure(['same','meeting','split'].includes(requested) || silent,'请重新选择发言方式。')
  const limit = requested === 'same' ? 1 : 3
  const agents = publicPost ? (silent ? [] : available.slice(0,limit)) : targeted
  ensure(silent || agents.length, '暂时没有空闲的同事可回应。请稍后再发，或写「无需回复」只发通知。',409)
  const modeUsed = !silent && agents.length < 2 ? 'same' : requested
  // Context is confined to a prior public message in the same room, never
  // private instructions, consultations, replies or meeting amendments.
  const context = (continuing || /上次广播|刚才的通知|前面的通知|刚才的广播|刚刚的广播/.test(body))
    && last?.audience && last.body && agents.every(p => last.audience.includes(p.id))
    ? last.body.slice(0,420) : undefined
  return {source, intent:silent ? 'notice' : publicPost ? 'broadcast' : 'mention',
    mode:modeUsed, agents, body, context,
    audience:publicPost ? roster.map(p=>p.id) : undefined}
}

// Only a single rewritten, bounded question can cross the private boundary.
// Invalid protocol, forbidden content, or an echo fails closed locally.
export function interpretDecision(raw, job) {
  const fallback = {answer:'我没能整理出合适的协作问题，这次没有联系其他人。'}
  const text = raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,'')
  let data
  try { data = JSON.parse(text) } catch {
    return /^[{[]/.test(text) || !text ? fallback : {answer:raw}
  }
  if (!data || typeof data.reply !== 'string' || !data.reply.trim()) return fallback
  const answer = data.reply.trim()
  if (!data.question) return {answer}
  const q = typeof data.question === 'string' ? data.question.trim() : ''
  const compact = v => v.replace(/[\s\p{P}]/gu,'').toLowerCase()
  if (!job.help || !job.helper || !q || q.length > 200 || sensitive.test(q) || /[@＠\n\r]|(?:委派|转交|转发|联系其他)/.test(q) ||
      compact(q).includes(compact(job.body)) || compact(job.body).includes(compact(q)))
    return {answer,held:'未转发原指令或不适合共享的内容。'}
  return {answer,question:q}
}
