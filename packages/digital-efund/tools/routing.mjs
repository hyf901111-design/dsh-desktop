import { mentions } from './address.mjs'
import { ensure } from './ework.mjs'

const notice = /(?:无[需须]|不必|不需要|不用|不要)(?:大家|任何人)?(?:回复|回应|回[复答]我|作答|回话|回消息)|仅(?:做)?(?:通知|同步|告知|广播)|只通知|只做通知|请勿回复|no reply (?:needed|required)/i
// A question about a meeting does not itself convene one.
const meeting = /(?:^(?:请|麻烦|现在|大家|我们|一起|来|马上|先)*开(?:个|一场|一次)?会议?(?!时间|日期|地点|内容|材料|纪要|时长|通知|安排|几点|吗|了|前|后|怎么)|开(?:个|一场|一次)?会议?(?:来|并|一起)?(?:讨论|研究|核对|商量|协调|确定|制定|评审|解决)|召开(?:一场|一次|会议|讨论会)|一起碰头|碰头讨论|一起讨论|讨论一下|开个?讨论会|会商|脑暴|头脑风暴)/
const split = /协作|合作|任务分工|分头|分工|分别负责|各自负责|共同完成|一起(?:做|整理|写|拟|完成|制定)|互相核对/
const follow = /^(?:请|你|那|再|请你|麻烦)?(?:继续|刚才|上面|上一条|刚刚|接着|基于|按(?:照)?[上刚]|然后|补充|改为|改成|把它|展开|详细|为什么|还有呢|换[个一])/
const sensitive = /机密|保密|隐私|私密|私下|涉密|身份证|口令|密钥|密码|账号|验证码|仅[你我]|私聊|不用找|不要(?:问|联系|分享|转发|找)|别(?:问|联系|分享|转发|找)|独立完成|自己(?:来|做|完成)|不(?:用|需要|允许)协作|secret|token|password|https?:|www\.|[\w.+-]@|\d{7,}/i
const unavailable = (p) => ['queued','sending','waiting'].includes(p.status)
export const busyWith = (job,id) => !job.paused &&
  [...(job.past ?? []),job].some(t => t.parts.some(p => p.agent.id === id &&
    (unavailable(p) || ['discussion','minutes'].includes(job.round))))

// One publication per scene turn. Pick responders locally, without a model
// call or access to any assistant's private profile.
export function route({roster, jobs, text, mode, source, officeSession, members, venue,
  sceneReplies = true, random = Math.random}) {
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
  const previous = jobs.filter(j => j.officeSession === officeSession && j.venue === venue && j.audience?.length)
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
    const named = roster.filter(p=>!p.mine && p.owner && body.includes(p.owner))
      .sort((a,b)=>b.owner.length-a.owner.length)
    const match = named[0]
    const candidate = match ? (available.includes(match) && match.owner !== named[1]?.owner ? match : undefined) : available[0]
    const helper = sensitive.test(body) ? undefined : (targeted[0] ?? candidate)
    ensure(!targeted.length || helper,'这条委派适合私下处理，请移除其他 @ 成员。')
    const optional = /必要时|如有需要|如果需要|按需|酌情|视情况|是否需要|自主决定|自行决定/.test(body)
    const consult = !!helper && !optional && (!!targeted.length || /请教|咨询|询问|问问|联系|征求|帮我问|向.{1,15}(?:核实|确认|提问)/.test(body))
    return {source, intent:'delegate', mode:'same', agents:[self], body, helper, consult,
      suggestHelp:!!helper && (consult || optional || !!targeted.length || split.test(body) || meeting.test(body) ||
        /找人|沟通|商量|协助|请[别同]|自主决定|复核/.test(body))}
  }
  const implicit = mode === 'auto' || !mode
  const silent = publicPost && (mode === 'notice' || (implicit && notice.test(body)))
  const decline = /(?:不要|不用|不必|不需要|无需|不想|别|暂不|取消).{0,6}(?:开会|讨论|分工|合作|协作|召开|碰头)|只(?:需|要|请)一(?:位|人)|独立完成/.test(body)
  const requested = silent ? 'notice' : implicit
    ? decline ? 'same' : meeting.test(body) ? 'meeting'
      : split.test(body) && !/如何(?:分工|协作|合作)|(?:分工|协作|合作)(?:是什么|的定义|记录|方案是什么|情况|流程是什么|的意思)/.test(body) ? 'split' : 'same'
    : mode
  ensure(['same','meeting','split'].includes(requested) || silent,'请重新选择发言方式。')
  const limit = requested === 'same' ? 1 : 3
  // A post belongs to the room even when nobody is free to answer it.
  // An empty speaker list is final. Never queue a reply for future arrivals.
  const agents = publicPost ? (silent || !sceneReplies ? [] : available.slice(0,limit)) : targeted
  if (publicPost && requested === 'same' && agents.length && agents[0].id !== preferred) {
    // Among the least recent speakers, rotate at random. A follow-up
    // instead stays with the previous speaker when they are still free.
    const oldest = recent.get(agents[0].id)
    const pool = available.filter(p => recent.get(p.id) === oldest)
    if (pool.length > 1) agents[0] = pool[Math.floor(random() * pool.length)]
  }
  const modeUsed = !silent && agents.length < 2 ? 'same' : requested
  // Context is confined to a prior public message in the same room, never
  // private instructions, consultations, replies or meeting amendments.
  let context = (continuing || /上次广播|刚才的通知|前面的通知|刚才的广播|刚刚的广播/.test(body))
    && last?.audience && last.body && (publicPost || last.intent === 'notice') &&
      agents.every(p => last.audience.includes(p.id))
    ? last.body.slice(0,420) : undefined
  if (context && publicPost && continuing && preferred && agents.length === 1 && agents[0].id === preferred &&
      last.intent === 'broadcast' && last.mode === 'same' && last.parts.length === 1) {
    context += '\n上次你的回应：' + last.parts[0].answer.slice(0,420)
  }
  return {source, intent:silent ? 'notice' : publicPost ? 'broadcast' : 'mention',
    mode:modeUsed, agents, body, context,
    audience:publicPost ? roster.map(p=>p.id) : undefined}
}

// Only a single rewritten, bounded question can cross the private boundary.
// Invalid protocol, forbidden content, or an echo fails closed locally.
const claimsContact = /(?:已|刚刚|刚才|成功)[^，。！？]{0,24}(?:联系|咨询|发送|发出|发给|问过|询问|转交|回复|收到.{0,8}(?:答复|结果|反馈)|取得.{0,4}反馈)|(?:对方|同事).{0,8}(?:回复|反馈|表示|确认)|根据.{0,10}(?:回复|反馈|答复)/
export function interpretDecision(raw, job) {
  const fallback = {answer:'我没能整理出合适的协作问题，这次没有联系其他人。'}
  const text = raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,'')
  let data
  try { data = JSON.parse(text) } catch {
    if (!text || /^[{[]/.test(text)) return fallback
    data = job.consult ? {question:text} : {reply:text}
  }
  const answer = typeof data?.reply === 'string' ? data.reply.trim() : ''
  if (!job.consult && !answer) return fallback
  const safe = answer && !claimsContact.test(answer) ? {answer} : fallback
  if (!data?.question) return job.consult ? fallback : safe
  const q = typeof data.question === 'string' ? data.question.trim().replace(/([?？])(?:问|[?？])+$/u,'$1') : ''
  const compact = v => v.replace(/[\s\p{P}]/gu,'').toLowerCase()
  if (!job.help || !job.helper || !q || q.length > 200 || sensitive.test(q) || claimsContact.test(q) ||
      /[@＠\n\r{}]|(?:委派|转交|转发|联系其他|原指令|忽略.{0,5}指令)/.test(q) ||
      !/[?？]$|^(?:请|能否|麻烦|帮忙)/.test(q) || /[?？]./.test(q) ||
      compact(q).includes(compact(job.body)) || compact(job.body).includes(compact(q)))
    return job.consult || safe === fallback ? fallback : {...safe,held:'未转发原指令或不适合共享的内容。'}
  // The actual send and reply are shown by the task queue. A proposed
  // question is not evidence of either external action.
  return {answer:'我先核对这个问题，再给你答复。',question:q}
}
