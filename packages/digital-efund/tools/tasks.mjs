import { isVenue, officeRoom } from './seating.mjs'
import { randomUUID } from 'node:crypto'
import { primaryReply } from '../../dsh-research-task-runtime/primary-identity.js'
import { busyWith, interpretDecision, route } from './routing.mjs'
import { mentions } from './address.mjs'
import { readAppearance } from './appearance.mjs'
import { Notice, ensure } from './ework.mjs'
import {
  MinutesIssue,
  assignWork,
  canReport,
  excerpt,
  inDiscussion,
  messageFor,
  reportInput,
  revisionInput,
  revise,
  writeMinutes,
} from './meeting.mjs'
import { briefsFor } from './briefs.mjs'
import { contributionIssue, review, lastLimit } from './review.mjs'
import { arithmetic, contributionTurns } from './checks.mjs'

const detail = (e) => (e instanceof Notice ? e.message : '未能取得有效响应。')
const active = (part) => ['queued', 'sending', 'waiting'].includes(part.status)
const fingerprint = (a) => JSON.stringify([a.id, a.name, a.owner, a.character, a.mine])
function publicPart(
  { id, agent, brief, status, answer, answeredAt, arrival, error, ownerReply, ownerRepliedAt, deferred, consultation },
  plan,
) {
  const calculationNote = contributionIssue(plan, answer)
  return {
    id,
    agent,
    brief,
    status,
    answer,
    answeredAt,
    arrival,
    error,
    ownerReply,
    ownerRepliedAt,
    consultation,
    deferred,
    calculationNote,
  }
}
const rounds = (job) => (job.past ? [...job.past, job] : [job])
const running = (job) => rounds(job).some((r) => r.parts.some(active))
const answered = (p) => p.status === 'answered' && !!p.answer
const delivered = (job) => job.parts.filter(answered)
function watching(p) {
  // Scene speakers also wait, but only an IM destination can have mail.
  if (!p.to) return false
  return p.status === 'waiting' || (!p.answer && Date.now() - p.since < 180000 &&
    (p.status === 'closed' || (p.deferred && ['overdue', 'skipped'].includes(p.status))))
}

// A queued send normally cannot be skipped. One exception is an amendment
// held back solely by an acknowledged, unanswered earlier turn at that seat.
// Never jump an in-flight send, a rate limit, or a fresh amendment.
function previousWait(job, part) {
  for (const turn of job.past ?? []) {
    const pending = turn.parts.find((p) => p.agent.id === part.agent.id && active(p))
    if (pending) return pending
  }
}
function readyToSkip(job, part) {
  if (part.status === 'waiting') return Date.now() - part.since >= 15000
  if (part.status !== 'queued' || part.throttled || job.round !== 'discussion') return false
  const since = job.interventions?.at(-1)?.at
  const prior = previousWait(job, part)
  return !!since && prior?.status === 'waiting' && Date.now() - Math.max(prior.since, since) >= 15000
}
function mayAdvance(job) {
  if (job.paused || job.intent === 'delegate') return false
  if (job.stopped || job.target !== '*' || job.writing || job.summary || job.round === 'minutes') return false
  const waiting = job.parts.filter(active)
  return waiting.length > 0 && waiting.every((p) => readyToSkip(job, p)) && job.parts.some(answered)
}

function matchesRound(job, data) {
  const replies = delivered(job)
  return (
    data.round === job.round &&
    data.revision === (job.interventions?.length ?? 0) &&
    Array.isArray(data.received) &&
    data.received.length === replies.length &&
    replies.every((p, i) => data.received[i] === p.id)
  )
}
function publicRound(
  { round, discussion, minutes, minutesError, assignedAt, summary, reportedAt, parts },
  plan,
) {
  const expose = (p) => publicPart(p, plan)
  return {
    round,
    discussion: discussion?.map(expose),
    minutes,
    minutesError,
    assignedAt,
    summary,
    reportedAt,
    parts: parts.map(expose),
  }
}
function view(job) {
  const plans = job.target === '*' ? contributionTurns(job) : []
  const { id, target, text, created, mode, auto, summary, summaryError, writing, resumeAt } = job
  return {
    id,
    ...(job.officeSession ? { officeSession: job.officeSession } : {}),
    target,
    source: job.source,
    intent: job.intent,
    audience: job.audience,
    helper: job.helper,
    help: job.help,
    consult: job.consult,
    held: job.held,
    text,
    created,
    mode,
    auto,
    summary,
    summaryError,
    writing,
    resumeAt,
    mayAdvance: mayAdvance(job),
    paused: job.paused,
    subset: job.subset,
    summaryCount: job.summaryCount,
    warnings: job.summary ? job.warnings : undefined,
    reviewId: job.summary ? job.reviewId : undefined,
    ...publicRound(job, plans.at(-1)),
    interventions: job.interventions,
    past: job.past?.map((turn, index) => publicRound(turn, plans[index])),
    stopped: job.stopped,
  }
}

// Both opening the contact room and posting the question spend a write.
// Reserve each pair until a minute after it completes, shared by every local
// connection for the account. Leave four writes of headroom for other use.
export class DeliveryWindow {
  constructor(now = Date.now) {
    this.now = now
    this.holdUntil = 0
    this.slots = new Set()
  }
  next() {
    const now = this.now()
    for (const slot of this.slots) if (slot.until <= now) this.slots.delete(slot)
    if (this.holdUntil > now) return this.holdUntil
    if (this.slots.size < 18) return 0
    return Math.min(now + 61000, ...Array.from(this.slots, (slot) => slot.until))
  }
  reserve() {
    const slot = { until: Infinity }
    this.slots.add(slot)
    return () => {
      slot.until = this.now() + 61000
    }
  }
  defer() {
    this.holdUntil = this.now() + 61000
  }
}
export class Office {
  constructor(link, directory, budget = new DeliveryWindow()) {
    this.budget = budget
    this.link = link
    this.directory = directory
    this.version = randomUUID()
    // A single history cursor observes deliveries for every venue. The queue,
    // previews and snapshots used by the current document are venue-local.
    this.threads = new Map()
    this.pending = new Map()
    this.closed = false
    this.cursor = undefined
    this.activeCount = 0
    this.checkedAt = Date.now()
    this.updates = 0
    this.arrival = 0
  }
  get venue() {
    return this.directory.area?.venue ?? this.directory.venue ?? 'office'
  }
  get room() {
    // No contact or historical text can be attributed to an unchosen
    // auditorium. Keep this pre-entry view separate from legacy records.
    if (this.venue === 'theater' && this.directory.presence?.theaters && !this.directory.theaterOrg) return 'theater:'
    return officeRoom(this.venue, this.directory.theaterOrg)
  }
  get jobs() {
    if (!this.threads.has(this.room)) this.threads.set(this.room, [])
    return this.threads.get(this.room)
  }
  get allJobs() {
    return [...this.threads.values()].flat()
  }
  changed(job, submitted) {
    this.updates++
    if (this.closed || !this.checkpoint || !job.officeSession) return
    try {
      this.checkpoint({ job, cursor: this.cursor, submitted }, !!job.paused || inDiscussion(job) || !!job.writing || running(job))
      this.saveError = undefined
    } catch {
      // A local write failure must never turn into another network delivery.
      this.saveError = '本地会话保存失败，请检查磁盘空间。'
      if (submitted) throw new Notice('无法保存本地会话，尚未发送。请检查磁盘空间。', 503)
    }
  }
  matchesRoster(job, waitingForSelf = false) {
    return job.parts.every(({agent}) =>
      (waitingForSelf && agent.mine && agent.id === this.directory.accountId) ||
      this.directory.agents.some(a => fingerprint(a) === fingerprint(agent)))
  }
  // Restore committed history only. Pending plans never leave memory.
  // Acknowledged writes can be observed again but are never posted again.
  restore(id, entries) {
    for (const { job, cursor } of entries) {
      if (officeRoom(job.venue, job.theaterOrg) !== this.room || job.officeSession !== id || this.jobs.some(item => item.id === job.id)) continue
      // The lobby may preload a room while our twin is elsewhere. Preserve
      // the pause without authorizing a resume until the final roster matches.
      const placement = this.directory.presence
      const arriving = placement && placement.venue !== this.venue && placement.allowed.includes(this.venue)
      const current = this.matchesRoster(job, arriving)
      if (current && !arriving) job.version = this.version
      const unfinished = inDiscussion(job) || job.writing
      if (job.round === 'minutes') job.round = 'discussion'
      if (job.writing) job.auto = true
      job.writing = false
      job.resumeAt = 0
      for (const turn of rounds(job)) for (const part of [...turn.parts, ...(turn.discussion ?? [])]) {
        this.arrival = Math.max(this.arrival, part.arrival ?? 0)
        if (part.status === 'sending' || (part.status === 'waiting' && !part.to)) {
          if (part.committed && part.to && !part.agent.mine) {
            part.status = 'waiting'
            part.since ??= Date.now()
          } else if (!part.committed && turn === job && !job.stopped && job.target === '*') {
            part.status = 'queued'
          } else {
            part.status = 'failed'
            part.error = '上次请求已中断，未自动重发。'
          }
        }
        if (part.status === 'queued' && (job.target !== '*' || !current)) {
          part.status = 'failed'
          part.error = '上次请求未发送，请核对成员后重试。'
        }
        if (watching(part) && part.to && Number.isSafeInteger(cursor))
          this.cursor = Math.min(this.cursor ?? cursor, cursor)
      }
      const pending = job.parts.some(p => p.status === 'queued')
      job.paused = !!(current && !job.stopped && job.target === '*' &&
        (job.paused || unfinished || pending || (job.auto && !job.summary && job.parts.some(p => active(p) || answered(p)))))
      if (!current && unfinished) {
        job.stopped = true
        job.round = 'cancelled'
      }
      if (!current) job.auto = false
      this.jobs.push(job)
      this.updates++
    }
    this.watch()
  }
  async close() {
    this.closed = true
    clearTimeout(this.timer)
    clearTimeout(this.resume)
    this.pending.clear()
    this.threads.clear()
    await this.link.close()
  }
  // A saved look is available immediately, even while account sync is
  // pending. Do not change the identity used by the transport or roster.
  setLocalAppearance(id, value) {
    if (id !== this.directory.accountId) return
    const next = readAppearance(value)
    if (JSON.stringify(next) === JSON.stringify(this.localAppearance)) return
    this.localAppearance = next
    this.updates++
  }
  styled(agent) {
    const current = this.directory.agents.find((a) => a.id === agent.id)
    const appearance = agent.mine && this.localAppearance ? this.localAppearance : current?.appearance
    if (!current || (appearance === agent.appearance && agent.voice === current.voice)) return agent
    const { appearance: previous, voice: oldVoice, ...identity } = agent
    return { ...identity, ...(appearance && { appearance }), ...(current.voice && { voice: current.voice }) }
  }
  present(job) {
    const item = view(job)
    if (item.helper) item.helper = this.styled(item.helper)
    for (const turn of [item, ...(item.past ?? [])])
      for (const part of [...turn.parts, ...(turn.discussion ?? [])]) part.agent = this.styled(part.agent)
    return item
  }
  snapshot() {
    const { organization, me, area } = this.directory
    const agents = this.directory.agents.map((a) => this.styled(a))
    return {
      organization,
      venue: this.venue,
      ...(this.directory.theaterOrg && { theaterOrg: this.directory.theaterOrg }),
      ...(area && { area }),
      ...(this.directory.presence && { presence: this.directory.presence, selfId: this.directory.accountId }),
      me,
      agents,
      version: this.version,
      jobs: this.jobs.map((job) => this.present(job)),
      syncing: this.syncing,
      expired: this.expired,
      saveError: this.saveError,
      changed: this.updates,
    }
  }
  async refresh(venue, force = false, selection) {
    const target = venue ?? this.venue
    const theaterOrg = target === 'theater' ? selection ?? this.directory.theaterOrg : undefined
    // A changed venue must not reuse an in-flight refresh of the old one.
    // Revalidation of an existing task always uses the active venue.
    if (this.reloading) {
      await this.reloading
      if (force || (venue !== undefined && (this.venue !== venue || (selection && selection !== this.directory.theaterOrg))))
        return this.refresh(venue, force, selection)
      return
    }
    this.reloading = this.link
      .roster(target, theaterOrg)
      .then((directory) => {
        ensure(
          !this.closed && directory.orgId === this.directory.orgId,
          '所属组织已切换，请重新连接。',
          401,
        )
        const moved = this.room !== officeRoom(directory.area?.venue ?? directory.venue ?? 'office', directory.theaterOrg)
        if (theaterOrg && !selection && !moved && this.directory.presence?.theaterOrg === theaterOrg &&
            directory.presence?.venue === 'theater' && directory.presence.theaterOrg !== theaterOrg)
          throw new Notice('剧院已切换，请重新进入。', 403)
        const renamed = this.directory.officeThreads !== directory.officeThreads ||
          this.directory.officeReplies !== directory.officeReplies ||
          this.directory.aliases !== directory.aliases || this.directory.area?.id !== directory.area?.id ||
          JSON.stringify(this.directory.organizationIds) !== JSON.stringify(directory.organizationIds)
        if (moved || renamed || this.directory.area?.name !== directory.area?.name ||
          this.directory.organization !== directory.organization ||
          JSON.stringify(directory.presence) !== JSON.stringify(this.directory.presence) ||
          JSON.stringify(directory.agents) !== JSON.stringify(this.directory.agents)) {
          // A wardrobe change must not invalidate recipients, private
          // drafts or an approved send. Identity changes still do.
          // A stale desk click must not move a newer seat, even if the same
          // people are still on the floor. Vacancies alone only redraw it.
          const before = this.directory.presence, after = directory.presence
          const deskChanged = (before?.flex || after?.flex) && (before?.revision !== after?.revision ||
            !!before?.flex !== !!after?.flex || before?.flex?.current !== after?.flex?.current)
          if (moved || renamed || deskChanged || directory.agents.length !== this.directory.agents.length ||
              directory.agents.some((agent, index) => fingerprint(agent) !== fingerprint(this.directory.agents[index]))) {
            this.version = randomUUID()
            this.pending.clear()
          }
          this.updates++
        }
        // Entry can take two roster reads. The first selects the room, the
        // second confirms that the viewer's twin has actually arrived there.
        const seated = !directory.presence || directory.agents.some(a => a.mine)
        const arrived = directory.presence && !this.directory.agents.some(a => a.mine) && seated
        this.directory = directory
        this.checkedAt = Date.now()
        if ((moved || arrived) && seated) {
          // Only committed jobs with unchanged participants can be resumed.
          // Unconfirmed previews are invalid even on an A → B → A round trip.
          for (const job of this.jobs)
            if (this.matchesRoster(job)) job.version = this.version
          this.dispatch()
        }
      })
      .catch((error) => {
        // Losing the organization must clear the mounted roster just
        // like signing out. A transient network error is retryable.
        if (error.status !== 401 && error.status !== 403) throw error
        this.expired = true
        this.pending.clear()
        throw new Notice(error.message, 401)
      })
      .finally(() => {
        this.reloading = null
      })
    await this.reloading
  }
  compose({ text, target, mode, version, auto, members, officeSession, source }) {
    ensure(officeSession === undefined || (typeof officeSession === 'string' &&
      /^session-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(officeSession)), '应用会话标识无效。')
    ensure(!this.closed && version === this.version, '成员已变化，请刷新后重新选择。', 409)
    ensure(typeof text === 'string' && text.trim() && text.length <= 7600, '请输入 1 至 7600 个字。')
    // A narrower audience is resolved against this snapshot, never against
    // names or agent data supplied by a renderer. Invalid lists must fail closed.
    const roster = this.directory.agents
    const team = target === '*'
    let selected, routing
    if (team && source !== undefined) {
      routing = route({roster, jobs:this.jobs, text, mode, source, officeSession, members, venue:this.venue,
        sceneReplies:this.directory.officeReplies === true})
      mode = routing.mode
    } else if (source !== undefined) {
      ensure(source === 'direct' && !team && members === undefined && roster.some(a => a.id === target && !a.mine),
        '委派自己的分身，请在输入框中 @ 自己。')
      const mention = mentions(text,roster)
      ensure(!mention.error && (!mention.ids.length || (mention.ids.length === 1 && mention.ids[0] === target)),
        '请先选择「和大家说」再 @ 对应的分身，避免私聊误发。')
    } else if (members !== undefined) {
      ensure(
        target === '*' && Array.isArray(members) && members.length >= 2 && members.length <= roster.length,
        '请选择至少两位协作成员。',
      )
      selected = new Set(members)
      ensure(
        selected.size === members.length && members.every((id) => typeof id === 'string' && id !== '*'),
        '请核对协作成员。',
      )
    }
    const agents = routing?.agents ?? roster.filter((a) => (target === '*' ? !selected || selected.has(a.id) : a.id === target))
    ensure(routing?.intent === 'broadcast' || this.directory.officeThreads !== false || agents.every(a => a.mine),
      '消息服务尚未支持场景隔离，暂时无法联系同事分身。', 409)
    ensure(!selected || agents.length === selected.size, '成员已变化，请重新选择。', 409)
    ensure(agents.length || routing?.intent === 'notice' || routing?.intent === 'broadcast',
      '没有可以接收消息的主智能体。')
    const split = team && agents.length > 1 && (mode === 'split' || mode === 'meeting'),
      meeting = split && mode === 'meeting'
    ensure(!meeting || text.trim().length <= 7000, '会议任务最多 7000 字，请缩短任务或选择直接分工。')
    const briefs = split ? briefsFor(routing?.body ?? text, agents.length, undefined, agents) : []
    return {
      id: randomUUID(),
      created: Date.now(),
      officeSession,
      venue: this.venue,
      ...(this.directory.theaterOrg && { theaterOrg: this.directory.theaterOrg }),
      text: text.trim(),
      target,
      source,
      intent: routing?.intent,
      audience: routing?.audience,
      body: routing?.body,
      context: routing?.context,
      helper: routing?.helper,
      help: routing?.suggestHelp,
      consult: routing?.consult,
      subset: routing ? routing.intent === 'mention' : team && agents.length < roster.length,
      mode: routing?.intent === 'notice' ? 'notice' : meeting ? 'meeting' : split ? 'split' : 'same',
      round: meeting ? 'discussion' : undefined,
      // @A @B in ordinary chat asks for two replies, not a third model
      // turn. Only a collaboration needs an automatic summary.
      auto: team && agents.length > 1 && auto === true && (split || routing?.intent !== 'mention'),
      version,
      parts: agents.map((agent, i) => ({
        id: randomUUID(),
        agent,
        brief: briefs[i] ?? '',
        status: 'queued',
      })),
    }
  }
  draft(data) {
    const job = this.compose(data)
    // Standalone planning only. The desktop composer never parks a preview.
    for (const [key, plan] of this.pending) if (job.created - plan.created > 300000) this.pending.delete(key)
    if (this.pending.size >= 10) this.pending.delete(this.pending.keys().next().value)
    this.pending.set(job.id, job)
    return { plan: this.present(job) }
  }
  preview(id) {
    const plan = this.pending.get(id)
    ensure(
      plan && Date.now() - plan.created < 300000 && plan.version === this.version,
      '预览已过期，请重新核对接收人。',
      409,
    )
    return plan
  }
  async suggest(id) {
    const plan = this.preview(id)
    ensure(['split','meeting'].includes(plan.mode) && !this.planning, '请稍后再试。', 409)
    this.planning = true
    try {
      // The planner receives the request and count only. Neither staff names
      // nor anyone's private conversations are needed to divide the work.
      const count = Math.min(18, plan.parts.length)
      const raw = await this.link.complete(JSON.stringify({ task: plan.text, count }), [], 'plan')
      this.preview(id)
      let items
      try {
        items = JSON.parse(
          raw
            .trim()
            .replace(/^```(?:json)?/i, '')
            .replace(/```$/, ''),
        )
      } catch {}
      ensure(
        Array.isArray(items) &&
          items.length === count &&
          items.every((t) => typeof t === 'string' && t.trim() && t.length <= 130) &&
          new Set(items.map((t) => t.trim())).size === count,
        '分工建议不完整。可以直接编辑当前分工。',
        502,
      )
      const suggestions = briefsFor(
        plan.text,
        plan.parts.length,
        items.map((t) => t.trim()),
      )
      return { suggestions }
    } finally {
      this.planning = false
    }
  }
  async command(data) {
    if (this.expired) throw new Notice('登录已过期，请重新连接。', 401)
    if (this.room === 'theater:' && !['status', 'refresh', 'enter-venue'].includes(data.action))
      throw new Notice('请先选择所属组织的剧院。', 409)
    // Sessions share the authenticated queue and its delivery limits. An
    // approval, retry, or intervention is only valid in its original session.
    if (typeof data.id === 'string') {
      const task = this.pending.get(data.id) ?? this.allJobs.find((item) => item.id === data.id)
      ensure(!task || (officeRoom(task.venue, task.theaterOrg) === this.room && task.officeSession === data.officeSession), '会话已切换，请返回原会话继续。', 409)
    }
    const origin = this.room
    const recheck = async () => {
      await this.refresh()
      ensure(this.room === origin, '场景已切换，请回到原场景重试。', 409)
    }
    let posted
    switch (data.action) {
      case 'status':
        // Time alone can enable the explicit partial-progress control.
        for (const job of this.jobs) {
          const ready = mayAdvance(job)
          if (ready !== !!job.offered) {
            job.offered = ready
            this.updates++
          }
        }
        return data.changed === this.updates ? { unchanged: true } : this.snapshot()
      case 'enter-venue': {
        // Only a committed lobby selection moves the signed-in twin. Resolve
        // permissions and the revision on the selected floor, never from a
        // cached card, an older session, or a caller-provided identity.
        ensure(isVenue(data.venue), '场景无效。')
        const chosen = data.theaterOrg
        ensure(chosen === undefined || (data.venue === 'theater' &&
          this.directory.presence?.theaters?.some(room => room.org === chosen)), '剧院选择无效。', 403)
        await this.refresh(data.venue, false, chosen)
        const current = this.directory.presence
        const arrived = presence => presence?.venue === data.venue &&
          (!this.directory.theaterOrg || presence.theaterOrg === this.directory.theaterOrg)
        // Revision zero is the default location, not an actual visit. Announce
        // the first visit even when the default venue is already the office.
        if (!current?.allowed.includes(data.venue) ||
          (arrived(current) && (current.revision !== 0 || data.venue !== 'office'))) break
        try {
          await this.link.setPresence(data.venue, current.revision, this.directory.theaterOrg)
        } catch (error) {
          if (error.status !== 409 && error.status !== 403) throw error
          // Do not force a second move over a concurrent change on another
          // device. A newly restricted venue can still be viewed.
          await this.refresh(data.venue, true, chosen)
          const latest = this.directory.presence
          if (latest?.allowed.includes(data.venue) && !arrived(latest)) throw error
          break
        }
        await this.refresh(data.venue, true, chosen)
        ensure(arrived(this.directory.presence), '入场信息已变化，请重新进入。', 409)
        break
      }
      case 'set-desk': {
        const { deskId, version } = data
        const { presence, orgId, area } = this.directory
        ensure(!this.closed && version === this.version && !this.settingDesk, '工位信息已变化，请重新选择。', 409)
        ensure(origin === 'office' && presence?.venue === 'office' && presence.allowed.includes('office') &&
          presence.flex && area?.id, '当前无法使用临时工位。', 403)
        ensure((deskId === null || typeof deskId === 'string') && data.renew === undefined, '工位选择无效。')
        ensure(deskId === null ? presence.flex.current : presence.flex.available.includes(deskId),
          '工位已不可用，请重新选择。', 409)
        this.settingDesk = true
        try {
          // Resolve every authority-bearing field from the validated roster.
          // A conflict triggers one read, never another attempt to claim it.
          try {
            await this.link.setDesk(deskId, presence.revision, orgId, area.id)
          } catch (error) {
            if (error.status === 403 || error.status === 409) await this.refresh(undefined, true)
            throw error
          }
          await this.refresh(undefined, true)
          const latest = this.directory.presence
          ensure(this.room === origin && this.directory.area?.id === area.id &&
            latest?.revision === presence.revision + 1 && latest.flex && (latest.flex.current ?? null) === deskId,
            '工位信息已变化，请重新选择。', 409)
        } finally {
          this.settingDesk = false
        }
        break
      }
      case 'set-presence': {
        const current = this.directory.presence
        ensure(isVenue(data.venue) && Number.isSafeInteger(data.revision), '无效的场景选择。')
        ensure(current && current.revision === data.revision, '分身位置已变化，请重新选择。', 409)
        ensure(current.allowed.includes(data.venue), '分身暂时不能进入这个场景。', 403)
        // Legacy clients provide their own optimistic revision.
        try {
          await this.link.setPresence(data.venue, data.revision)
        } catch (error) {
          if (error.status === 409 || error.status === 403) await this.refresh(undefined, true)
          throw error
        }
        await this.refresh(undefined, true)
        break
      }
      case 'refresh':
        await this.refresh(data.venue)
        break
      case 'plan':
        return this.draft(data)
      case 'suggest':
        return this.suggest(data.id)
      // The scene's one-tap send also works with the conversation pane
      // closed. Only a single, unchanged private plan can take this path.
      // Never forward caller-supplied options or meeting approval to send.
      case 'whisper': {
        const plan = this.jobs.find((job) => job.id === data.id) ?? this.preview(data.id)
        ensure(
          typeof data.target === 'string' &&
            data.target !== '*' &&
            plan.target === data.target &&
            plan.version === data.version &&
            plan.text === data.text &&
            plan.mode === 'same' &&
            plan.parts.length === 1 &&
            plan.parts[0].agent.id === data.target &&
            data.members === undefined &&
            data.briefs === undefined &&
            data.approveMeeting === undefined,
          '角色或消息已变化，请核对后再发送。',
          409,
        )
        return this.command({ action: 'send', id: plan.id, officeSession: plan.officeSession })
      }
      case 'post':
      case 'send': {
        const direct = data.action === 'post'
        if (!direct && this.jobs.some((job) => job.id === data.id)) break
        // Direct messages are resolved from the visible text and authenticated
        // roster. No renderer-provided options can widen the audience or add
        // a generated brief. Both paths share the same delivery checks below.
        const plan = direct ? this.compose({
          text: data.text, version: data.version, officeSession: data.officeSession,
          target: '*', source: 'broadcast', mode: 'auto', auto: true,
        }) : this.preview(data.id)
        const options = direct ? { allowHelp: plan.help === true } : data
        // Never let a second scope replace the one shown before approval.
        ensure(
          options.members === undefined ||
            (Array.isArray(options.members) &&
              options.members.length === plan.parts.length &&
              plan.parts.every((p, i) => options.members[i] === p.agent.id)),
          '协作范围已变化，请重新预览。',
          409,
        )
        ensure(direct || plan.mode !== 'meeting' || options.approveMeeting === true, '请先确认会议范围和要点共享。')
        const edits = options.briefs
        if (edits !== undefined) {
          ensure(
            ['split','meeting'].includes(plan.mode) &&
              Array.isArray(edits) &&
              edits.length === plan.parts.length &&
              edits.every(
                (e, i) =>
                  e?.id === plan.parts[i].id &&
                  typeof e.text === 'string' &&
                  e.text.trim() &&
                  e.text.length <= 240,
              ),
            '请核对每个分工，单项长度为 1 至 240 字。',
          )
        }
        await recheck()
        if (this.jobs.some((job) => job.id === plan.id)) break
        ensure(
          !this.closed && plan.version === this.version && (direct || this.pending.has(plan.id)),
          '组织名单已变化，请刷新后重试。',
          409,
        )
        if (plan.mode === 'meeting')
          ensure(
            !this.jobs.some((j) => !j.paused && !j.stopped && inDiscussion(j)),
            this.jobs.some((j) => !j.stopped && inDiscussion(j) && j.officeSession !== plan.officeSession)
              ? '另一个会话正在开会，可从左侧栏切回该会话，或等会议结束后再发起。'
              : '会议室正在协作中，请在当前会议补充或等结束后再发起。',
            409,
          )
        ensure(
          !this.jobs.some((j) => !j.paused &&
            rounds(j).some((r) =>
              r.parts.some(
                (p) => (inDiscussion(j) || active(p)) && plan.parts.some((i) => i.agent.id === p.agent.id),
              ),
            ),
          ),
          '这些主智能体仍在处理上一条消息，请稍候。',
          409,
        )
        if (this.checkpoint) {
          ensure(this.jobs.filter(j => !j.paused && (running(j) || inDiscussion(j) || j.writing)).length < 60,
            '当前任务较多，请等待部分完成。', 429)
        } else if (this.jobs.length >= 60) {
          const i = this.jobs.findIndex((j) => !inDiscussion(j) && !j.writing && !running(j))
          ensure(i >= 0, '当前任务较多，请等待部分完成。', 429)
          this.jobs.splice(i, 1)
        }
        if (edits) plan.parts.forEach((p, i) => (p.brief = edits[i].text.trim()))
        if (typeof options.auto === 'boolean')
          plan.auto = plan.target === '*' && plan.parts.length > 1 && options.auto
        if (plan.intent === 'delegate') {
          // Only the original instruction can opt into bounded assistance.
          // Generated text cannot add a recipient or enable sharing.
          ensure(!plan.helper || !options.allowHelp || this.directory.officeThreads !== false,
            '消息服务尚未支持场景隔离，请取消同事协助。', 409)
          plan.help = !!plan.helper && options.allowHelp === true
          if (!plan.help) { plan.helper = undefined; plan.consult = false }
        }
        plan.autoReport = plan.auto
        plan.created = Date.now()
        this.changed(plan,'message')
        this.pending.delete(plan.id)
        this.jobs.push(plan)
        posted = {id:plan.id, event:plan.id, text:plan.intent === 'delegate' ? '' : plan.text}
        this.dispatch()
        break
      }
      case 'resume': {
        const job = this.jobs.find(j => j.id === data.id)
        ensure(job?.paused && data.version === this.version && matchesRound(job,data), '进度已更新，请重新核对。',409)
        await recheck()
        ensure(!this.closed && job.paused && !job.stopped && job.version === this.version && matchesRound(job,data),
          '成员或进度已变化，请重新核对。',409)
        ensure(!this.jobs.some(j => j !== job && !j.paused && !j.stopped &&
          ((inDiscussion(j) && inDiscussion(job)) || ((running(j) || inDiscussion(j)) &&
            j.parts.some(p => job.parts.some(q => q.agent.id === p.agent.id))))),
          '成员正在处理其他任务，请稍后再继续。',409)
        job.paused = false
        this.changed(job)
        this.dispatch()
        this.finish(job)
        break
      }
      case 'feedback': {
        const job = this.jobs.find((j) => j.id === data.id)
        ensure(job?.mode === 'meeting', '未找到会议。', 404)
        ensure(typeof data.request === 'string' && /^[\w-]{16,96}$/.test(data.request), '发言编号无效。')
        const repeated = () => job.interventions?.some((v) => v.id === data.request)
        if (repeated()) break
        await recheck()
        if (repeated()) break
        ensure(
          !this.closed &&
            !this.expired &&
            this.jobs.filter((j) => j.mode === 'meeting' && j.officeSession === job.officeSession).at(-1) === job &&
          !job.stopped && !job.paused,
          '会议已关闭，请重新发起。',
          409,
        )
        ensure(
          job.version === this.version && data.version === this.version,
          '参会成员已变化，请核对并另开会议。',
          409,
        )
        ensure(
          !this.jobs.some(
            (j) =>
              j !== job && !j.paused &&
              (inDiscussion(j) || running(j)) &&
              j.parts.some((p) => job.parts.some((q) => q.agent.id === p.agent.id)),
          ),
          '有参会者仍在处理其他任务，请稍后再试。',
          409,
        )
        // Keep the current delivery objects alive for late replies, and
        // roll back the new turn if it could not be committed locally.
        const previous = { ...job, past:job.past?.slice() }
        const progress = job.parts.map(p => ({status:p.status, superseded:p.superseded}))
        revise(job, data, this.directory.agents)
        try { this.changed(job,'amendment') }
        catch (error) {
          for (const key of Object.keys(job)) if (!(key in previous)) delete job[key]
          Object.assign(job,previous)
          job.parts.forEach((part,i) => Object.assign(part,progress[i]))
          throw error
        }
        posted = {id:job.id,event:data.request,text:data.text?.trim() ?? ''}
        this.dispatch()
        break
      }
      case 'advance': {
        const job = this.jobs.find((j) => j.id === data.id)
        const valid = () =>
          job &&
          !this.closed &&
          !this.expired &&
          !this.syncing &&
          data.version === this.version &&
          job.version === this.version &&
          mayAdvance(job) &&
          matchesRound(job, data)
        const changed = '本轮进度已变化，请核对最新答复。'
        ensure(valid(), changed, 409)
        await recheck()
        ensure(valid(), changed, 409)
        const discussing = job.round === 'discussion'
        for (const p of job.parts) {
          if (p.status === 'queued') {
            // Only a previousWait seat can be queued at this point. Its
            // correlated reply still belongs to that earlier round.
            previousWait(job, p).status = 'closed'
            p.status = 'skipped'
            p.error = '上一轮尚未回复，本轮未发送。'
            continue
          }
          if (p.status !== 'waiting') continue
          // Keep listening for correlated replies for the normal window.
          // No re-delivery, no extra work for people outside the cutoff.
          p.deferred = true
          p.status = discussing ? 'skipped' : 'overdue'
        }
        this.changed(job)
        if (discussing) void this.conclude(job)
        else void this.summarize(job)
        break
      }
      case 'stop': {
        const job = this.jobs.find((j) => j.id === data.id)
        ensure(job, '未找到任务。', 404)
        ensure(
          (data.revision === undefined || data.revision === (job.interventions?.length ?? 0)) &&
            (data.round === undefined || data.round === job.round),
          '会议进度已变化，请核对后再试。',
          409,
        )
        // Already accepted messages are never retracted or re-sent.
        if (
          job.paused || inDiscussion(job) ||
          (job.intent === 'delegate' && (job.writing || job.parts.some(active))) ||
          (job.mode === 'meeting' && (job.writing || job.parts.some(active))) ||
          job.parts.some((p) => p.status === 'queued' || (p.status === 'sending' && !p.committed))
        ) {
          if (inDiscussion(job)) job.round = 'cancelled'
          job.stopped = true
          job.paused = false
          job.writing = false
          // A stopped meeting no longer occupies a seat in a new task. Keep
          // the original reply IDs under observation without resending.
          if (job.mode === 'meeting' || job.intent === 'delegate')
            for (const turn of rounds(job))
              for (const p of turn.parts) if (p.status === 'waiting') p.status = 'closed'
          for (const p of job.parts) {
            if (p.status === 'queued' || (p.status === 'sending' && (!p.committed || (job.intent === 'delegate' && p.agent.mine)))) {
              p.status = 'stopped'
              p.error = ''
            }
          }
          job.auto = false
          job.resumeAt = 0
          this.changed(job)
          this.dispatch()
        }
        break
      }
      case 'retry': {
        const job = this.jobs.find((j) => j.id === data.id)
        const item = job?.parts.find((p) => p.id === data.part)
        ensure(
          item && !job.paused && canReport(job) && ['failed', 'overdue'].includes(item.status) && !job.writing,
          '当前无需重试。',
        )
        await recheck()
        ensure(
          !job.stopped &&
            !job.writing &&
            ['failed', 'overdue'].includes(item.status) &&
            job.parts.includes(item) &&
            this.directory.agents.some((a) => fingerprint(a) === fingerprint(item.agent)),
          '主智能体已变化。',
          409,
        )
        ensure(
          !this.jobs.some((j) => !j.paused &&
            rounds(j).some((r) =>
              r.parts.some((p) => (inDiscussion(j) || active(p)) && p.agent.id === item.agent.id),
            ),
          ),
          '这位主智能体还有任务进行中。',
          409,
        )
        if (item.status === 'overdue') {
          // Already delivered. Only check for the correlated reply again.
          item.status = 'waiting'
          item.since = Date.now()
          this.watch()
        } else if (item.status === 'failed') {
          ensure(
            !item.message || item.message === messageFor(job, item),
            '原会议内容已变化，请重新发起任务。',
            409,
          )
          item.committed = false
          item.throttled = 0
          item.status = 'queued'
          item.error = ''
          this.dispatch()
        }
        job.summary = ''
        job.summaryCount = undefined
        job.summaryError = ''
        job.reportedAt = undefined
        job.auto = job.autoReport
        this.changed(job)
        break
      }
      case 'summarize': {
        const job = this.jobs.find((j) => j.id === data.id)
        ensure(
          job &&
            !job.stopped &&
            (data.revision === undefined || data.revision === (job.interventions?.length ?? 0)) &&
            canReport(job) &&
            !job.paused &&
            job.target === '*' &&
            (job.intent !== 'delegate' || !!job.parts[1]?.answer) &&
            !job.writing &&
            !job.parts.some(active) &&
            job.parts.some((p) => p.answer),
          '暂时没有可汇总的答复。',
        )
        const parts = job.parts
        await recheck()
        if (
          parts === job.parts &&
          !job.stopped &&
          !job.writing &&
          !job.parts.some(active) &&
          job.parts.some(answered) &&
          (!job.summary ||
            job.summaryCount < delivered(job).length ||
            (job.reviewId && job.reviewId === data.reviewId))
        )
          void this.summarize(job)
        break
      }
      default:
        throw new Notice('不支持的操作。')
    }
    // A one-shot receipt, never included in snapshots, checkpoints or
    // repeated approvals. Reading history must not make a character speak.
    return posted ? {...this.snapshot(),posted} : this.snapshot()
  }
  dispatch() {
    if (this.closed || this.expired || (this.directory.presence && !this.directory.agents.some(a => a.mine))) return
    clearTimeout(this.resume)
    this.resume = undefined
    for (const job of this.jobs) {
      if (job.paused) continue
      let next = 0
      for (const part of job.parts) {
        if (part.status !== 'queued') continue
        // Let each seat finish a committed delivery before asking it again.
        // Other seats can start the amended task immediately.
        if (previousWait(job, part)) continue
        if (!part.agent.mine) {
          const deadline = this.budget.next()
          if (deadline) {
            next = deadline
            continue
          }
        }
        if (this.activeCount >= 3) break
        const release = part.agent.mine ? null : this.budget.reserve()
        this.activeCount++
        part.status = 'sending'
        this.changed(job)
        void this.run(job, part).finally(() => {
          release?.()
          this.activeCount--
          this.changed(job)
          this.finish(job)
          this.dispatch()
        })
      }
      if (job.resumeAt !== next) {
        job.resumeAt = next
        this.changed(job)
      }
      if (next && !this.resume) {
        this.resume = setTimeout(() => this.dispatch(), Math.max(10, next - this.budget.now() + 5))
        this.resume.unref?.()
      }
    }
  }
  async run(job, part) {
    try {
      const a = part.agent
      if (Date.now() - this.checkedAt > 30000) await this.refresh()
      if (part.status !== 'sending' || this.closed || this.expired) return
      const checkRecipient = () =>
        ensure(
          !this.expired && officeRoom(job.venue, job.theaterOrg) === this.room && this.directory.agents.some((agent) => fingerprint(agent) === fingerprint(a)),
          '主智能体已变化，未发送。',
          409,
        )
      checkRecipient()
      if (a.mine) {
        const text = (part.message ??= messageFor(job, part))
        const history =
          job.target === '*'
            ? []
            : this.jobs
                .filter((j) => j.officeSession === job.officeSession && j.target === a.id && j.parts[0].answer && j.created < job.created)
                .slice(-5)
                .flatMap((j) => [
                  { role: 'user', content: j.text.slice(0, 3000) },
                  { role: 'assistant', content: j.parts[0].answer.slice(0, 5000) },
                ])
        part.committed = true
        this.changed(job)
        if (job.intent === 'delegate') {
          const input = JSON.stringify({ instruction:job.body, allowQuestion:!!job.help })
          // Only the current instruction is eligible for rephrasing. No
          // contacts, private threads or tools go to this turn.
          const result = await this.link.complete(input, [], job.consult ? 'consult' : 'delegate', part.id)
          if (this.closed || this.expired || job.stopped || part.status !== 'sending') return
          const decision = interpretDecision(result,job)
          part.answer = primaryReply(a.name, job.body, decision.answer)
          job.held = decision.held
          if (decision.question) {
            const helper = job.helper
            if (officeRoom(job.venue, job.theaterOrg) !== this.room || job.version !== this.version || !this.directory.agents.some(p => !p.mine && fingerprint(p) === fingerprint(helper))
                || this.jobs.some(j => busyWith(j,helper.id))) {
              part.answer = '协作者忙碌或名单已变化，未发出问题。'
            } else {
              job.parts.push({id:randomUUID(), agent:helper, status:'queued', brief:'',
                consultation:decision.question})
              job.auto = job.autoReport = true
            }
          }
        } else part.answer = await this.link.complete(text, history, 'answer', part.id)
        part.status = 'answered'
        part.answeredAt = Date.now()
        part.arrival = ++this.arrival
        return
      }
      if (job.intent === 'broadcast') {
        // The office transcript, bubbles and voice observe this same job.
        // No IM cursor, room creation, history write or fallback delivery.
        ensure(this.directory.officeReplies, '当前服务暂不支持场景回应。', 409)
        const text = (part.message ??= messageFor(job,part))
        part.to = undefined
        part.committed = true
        part.since = Date.now()
        part.status = 'waiting'
        this.changed(job)
        const answer = await this.link.sceneReply(a,part.id,text,job)
        if (this.closed || this.expired || job.stopped || part.status === 'closed') return
        part.answer = answer
        part.status = 'answered'
        part.answeredAt = Date.now()
        part.arrival = ++this.arrival
        return
      }
      ensure(this.directory.officeThreads !== false, '消息服务尚未支持场景隔离，消息未发送。', 409)
      await this.prepareCursor()
      if (this.closed || part.status !== 'sending') return
      const to = await this.link.open(a)
      // The regular chat room may still be valid through another shared
      // organization. Recheck office membership after awaiting the room.
      if (this.reloading) await this.reloading
      if (this.closed || part.status !== 'sending') return
      checkRecipient()
      if (part.to)
        ensure(part.to.room === to.room && part.to.sender === to.sender, '原会话已变化，未重复发送。', 409)
      part.to = to
      // Resolve the shareable notes after the asynchronous room checks:
      // a recall while the room was opening can have removed the digest.
      const text = (part.message ??= messageFor(job, part))
      part.committed = true
      this.changed(job)
      await this.link.deliver(to, part.id, text, job)
      part.since = Date.now()
      if (!part.answer && part.status !== 'recalled')
        part.status = job.stopped && job.mode === 'meeting' ? 'closed' : 'waiting'
      this.watch()
    } catch (e) {
      if (e.status === 401) this.expired = true
      if (part.status === 'stopped' || part.status === 'recalled' || part.status === 'closed' || this.closed) return
      if (e.rateLimited && !part.agent.mine && !part.answer) {
        this.budget.defer()
        part.committed = false
        if (job.stopped || part.superseded) {
          part.status = 'stopped'
          return
        }
        part.throttled = (part.throttled || 0) + 1
        if (part.throttled <= 2) {
          part.status = 'queued'
          return
        }
      }
      if (!part.answer) {
        part.status = 'failed'
        part.error = detail(e)
      }
    }
  }
  // Establish a high-water mark before the first send. Discard pre-existing
  // events, never acknowledge the desktop's inbox, and retain only answers to
  // messages sent by this session. Large accounts use sparse cursor seeks.
  async prepareCursor() {
    if (this.cursor !== undefined) return
    if (!this.preparing)
      this.preparing = (async () => {
        let lo = 0,
          hi = Infinity,
          step = 0
        while (!this.closed) {
          const after = Number.isFinite(hi) ? lo + Math.floor((hi - lo) / 2) : lo + step
          const rows = await this.link.history(after)
          if (rows.length) {
            lo = rows.at(-1).seq
            if (rows.length < 50) break
            step = Math.max(step * 2, 1000)
          } else if (after === lo) break
          else hi = after
          if (hi - lo <= 1) break
        }
        this.cursor = lo
      })().finally(() => {
        this.preparing = null
      })
    return this.preparing
  }
  accept(entry) {
    for (const meeting of this.allJobs)
      for (const job of rounds(meeting)) {
        for (const part of job.discussion ? [...job.discussion, ...job.parts] : job.parts) {
          if (!part.to || (!part.committed && !part.reply)) continue
          const msg = entry.message
          if (
            entry.id &&
            (entry.deleted || msg?.recalled) &&
            (entry.id === part.reply || entry.id === part.id)
          ) {
            part.answer = ''
            part.ownerReply = ''
            part.status = 'recalled'
            if (job.discussion?.includes(part)) {
              // Never reuse a digest after a source has been withdrawn.
              job.minutes = ''
              job.minutesError = '有发言已撤回，后续分工不再附带会议要点。'
              for (const work of job.parts) if (!work.committed) work.message = undefined
              if (meeting.past?.at(-1) === job && inDiscussion(meeting))
                for (const pending of meeting.parts) if (!pending.committed) pending.message = undefined
            }
            job.summary = ''
            job.summaryCount = undefined
            job.reportedAt = undefined
            this.changed(meeting)
          }
          if (
            !msg ||
            msg.recalled ||
            msg.roomId !== part.to.room ||
            msg.replyTo !== part.id ||
            part.status === 'recalled'
          )
            continue
          if (msg.senderId === part.agent.id) {
            part.ownerReply = String(msg.text ?? '').slice(0, 8000)
            part.ownerRepliedAt = Date.now()
            this.changed(meeting)
          } else if (msg.senderId === part.to.sender) {
            if (entry.id === part.reply && part.status === 'answered') continue
            // A replacement invalidates a report that quoted the old reply.
            // A new late submission leaves a usable, explicitly partial report.
            if (job.parts.includes(part) && part.answer && job.summary) {
              job.summary = ''
              job.summaryCount = undefined
              job.reportedAt = undefined
            }
            part.reply = entry.id
            if (msg.groupRunFailed) {
              part.answer = ''
              part.status = 'unavailable'
              part.error = '主智能体未能完成任务。可在原会话查看原因。'
              this.changed(meeting)
              continue
            }
            part.error = ''
            part.answer = excerpt(String(msg.text ?? '').trim(), 12000)
            if (msg.attachments?.length) part.answer += '\n（含附件，可在 EWork 原会话查看）'
            if (!part.answer) {
              part.status = 'unavailable'
              part.error = '未收到可用文字。'
              this.changed(meeting)
            } else {
              part.status = 'answered'
              part.answeredAt = Date.now()
              part.arrival = ++this.arrival
              this.changed(meeting)
            }
          }
        }
      }
  }
  watch() {
    if (this.timer || this.closed || this.expired) return
    const waiting = this.allJobs.filter((j) =>
      rounds(j).some((r) => r.parts.some(watching) || r.discussion?.some(watching)),
    )
    if (!waiting.length) return
    const wait = this.syncing ? 4500 : 1750
    this.timer = setTimeout(async () => {
      try {
        do {
          const items = await this.link.history(this.cursor)
          for (const item of items) {
            this.accept(item)
            this.cursor = item.seq
          }
          if (items.length < 50) break
        } while (!this.closed)
        if (this.syncing) {
          this.syncing = false
          this.updates++
        }
      } catch (e) {
        if (e.status === 401) this.expired = true
        this.syncing = true
        this.updates++
      }
      this.timer = undefined
      for (const job of waiting) {
        for (const turn of rounds(job))
          for (const p of turn.parts)
            if (p.status === 'waiting' && Date.now() - p.since > 180000) {
              p.status = 'overdue'
              this.changed(job)
            }
        this.finish(job)
      }
      this.dispatch()
      this.watch()
    }, wait)
    this.timer.unref?.()
  }
  finish(job) {
    if (this.closed || this.expired || job.paused || job.stopped || job.writing || job.parts.some(active) || job.summary)
      return
    if (job.round === 'discussion') return void this.conclude(job)
    if (!canReport(job) || !job.auto) return
    if (job.intent === 'delegate' && !job.parts[1]?.answer) return
    if (job.parts.some((p) => p.answer)) void this.summarize(job)
  }
  async conclude(job) {
    // Claim the transition synchronously. A send completion and a history
    // poll may both observe the last answer in the same event-loop turn.
    job.round = 'minutes'
    job.resumeAt = 0
    this.changed(job)
    const generation = job.parts
    const entries = delivered(job)
    const proposed = entries.map((p) => p.answer)
    let minutes = ''
    try {
      if (entries.length > 1) minutes = await writeMinutes(this.link, job, entries)
      else
        job.minutesError = entries.length
          ? '只有一份发言，已跳过共享。'
          : '未收到可用发言，本次会议没有下发分工。'
    } catch (e) {
      if (e.status === 401) this.expired = true
      if (job.parts !== generation) return
      job.minutesError =
        e instanceof MinutesIssue ? e.message : '未能生成会议要点，本轮不共享发言，仅发送原定分工。'
    }
    if (this.closed || this.expired || job.parts !== generation || job.round !== 'minutes') return
    if (!entries.every((p, i) => p.answer === proposed[i])) {
      minutes = ''
      job.minutesError = '讨论内容已变化，未共享会议要点。'
    }
    job.minutes = minutes
    assignWork(job, entries)
    // A digest has a new audience check even after a short discussion.
    // The first work deliveries will share one fresh roster request.
    this.checkedAt = 0
    this.changed(job)
    this.dispatch()
    this.finish(job)
  }
  async summarize(job) {
    const generation = job.parts
    job.writing = true
    job.auto = false
    job.summaryError = ''
    this.changed(job)
    try {
      const answers = delivered(job).map((p) => [p, p.answer])
      const editing = job.summary && job.warnings?.length && job.summaryCount === answers.length
      const delegated = job.intent === 'delegate'
      // Keep the user's instruction last, after the untrusted material.
      const input = delegated ? {question:job.parts[1]?.consultation,
        answer:job.parts[1]?.answer?.slice(0,4000), calculated:arithmetic(job.body),
        instruction:job.body} : editing ? revisionInput(job, lastLimit(job)) : reportInput(job)
      const report = await this.link.complete(JSON.stringify(input), [], delegated ? 'resolve' : editing ? 'edit' : 'summary')
      if (
        !this.closed &&
        !job.stopped &&
        job.parts === generation &&
        answers.every(([p, answer]) => p.answer === answer)
      ) {
        const checked = delegated ? {summary:report,warnings:[]} : review(job, report, editing)
        job.summary = checked.summary
        job.warnings = checked.warnings
        job.reviewId = job.warnings.length ? randomUUID() : undefined
        job.summaryCount = answers.length
        job.reportedAt = Date.now()
      } else if (job.parts === generation && !job.stopped && !this.closed) {
        job.summaryError = '交付内容已变化，请重新汇总。'
      }
    } catch (e) {
      if (e.status === 401) this.expired = true
      if (job.parts === generation && !job.stopped) job.summaryError = detail(e)
    } finally {
      if (job.parts === generation) {
        job.writing = false
        this.changed(job)
      }
    }
  }
}
