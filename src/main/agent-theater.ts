import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beijingInput, beijingSeconds, validTalk, type TheaterProgram, type TheaterTalk } from '../shared/theater-talks'
import type { ScheduledDeck } from '../shared/agent-theater'
import type { AccountService } from './account-service'
import { requestTalks, type TheaterScope } from './theater-talks'

export type AgentTheaterDeck = ScheduledDeck
type Options = {
  root: string
  account: Pick<AccountService, 'authenticated' | 'accountId' | 'generation' | 'messagingRequest' | 'subscribeSessionChanged'>
  enter(owner: string, org: string | undefined, signal: AbortSignal): Promise<TheaterScope>
  prepare(owner: string, title: string, createdSession?: string): Promise<AgentTheaterDeck>
  present(owner: string, org: string, deck: AgentTheaterDeck, signal: AbortSignal): Promise<{ pages: number }>
  notify(owner: string, message: string): void
}

const states = ['reserved', 'scheduled', 'running', 'completed', 'cancelled', 'stopped', 'failed'] as const
type Plan = {
  operationId: string
  org: string
  area: string
  talk: TheaterTalk
  deck?: AgentTheaterDeck
  status: (typeof states)[number]
  message?: string
}

const key = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value)
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const normalizedTitle = (value?: string) => value?.normalize('NFKC').trim().toLowerCase()
const validDeck = (deck?: AgentTheaterDeck) =>
  !!deck && nonempty(deck.sessionId) && nonempty(deck.title) && nonempty(deck.version) && positive(deck.pages)
const validPlan = (plan: Plan) =>
  key(plan?.operationId) && key(plan.org) && key(plan.area) && validTalk(plan.talk) && plan.talk.mine === true &&
  states.includes(plan.status) && (plan.deck === undefined ? !automatic(plan) : validDeck(plan.deck)) &&
  (plan.message === undefined || typeof plan.message === 'string')
const automatic = (plan: Plan) => plan.status === 'scheduled' || plan.status === 'running'
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
// The messaging service requires a UUID-shaped reservation key, even when a
// task runner retries a call with an opaque tool operation identifier.
function reservationKey(owner: string, operation: string) {
  if (!nonempty(operation)) throw Error('缺少预约操作标识。')
  const h = digest(JSON.stringify([owner, operation]))
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-')
}

function display(talk: TheaterTalk) {
  return { ...talk, startsAt: beijingInput(talk.startsAt), endsAt: beijingInput(talk.endsAt) }
}
function receipt(plan: Plan) {
  return {
    org: plan.org, area: plan.area, ...display(plan.talk), status: plan.status, message: plan.message,
    ...(plan.deck && { deckTitle: plan.deck.title, pages: plan.deck.pages }),
  }
}

export function createAgentTheater(options: Options) {
  const { account, root } = options
  let session = new AbortController()
  let plans: Plan[] = []
  let file = ''
  let unavailable = false
  let active: { plan: Plan; controller: AbortController; done: Promise<void> } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function current(owner: string) {
    return !disposed && account.authenticated && owner === account.accountId
  }
  function notify(owner: string, message: string) {
    if (!current(owner)) return
    try { options.notify(owner, message) } catch { /* The local receipt remains available. */ }
  }

  // Persist transitions before exposing them. In particular, a crash after
  // taking the podium must never start a second broadcast on the next launch.
  function save(plan: Plan) {
    if (unavailable) throw Error('本机剧院记录不可用。')
    const next = [plan, ...plans.filter(p => p.talk.id !== plan.talk.id)]
      .filter((p, i) => i < 100 || automatic(p) || p.talk.endsAt > Date.now() / 1000)
    const temp = file + '.' + randomUUID() + '.tmp'
    try {
      mkdirSync(root, { recursive: true, mode: 0o700 })
      writeFileSync(temp, JSON.stringify({ version: 1, plans: next }), { flag: 'wx', mode: 0o600, flush: true })
      renameSync(temp, file)
      plans = next
    } catch {
      unavailable = true
      throw Error('本机演讲计划保存失败，请核对剧院排期。')
    } finally {
      try { rmSync(temp, { force: true }) } catch { /* Preserve the write error. */ }
    }
  }

  function connect(owner: string, signal: AbortSignal) {
    const generation = account.generation
    const check = () => {
      signal.throwIfAborted()
      if (!current(owner) || generation !== account.generation) throw Error('登录账号已切换。')
    }
    async function enter(org?: string) {
      check()
      const scope = await options.enter(owner, org, signal)
      check()
      if (!key(scope.org) || !key(scope.area) || scope.generation !== generation || (org && scope.org !== org))
        throw Error('没有该剧院的权限，或剧院已切换。')
      return scope
    }
    async function request(scope: TheaterScope, data: Record<string, unknown>) {
      check()
      const reply = await requestTalks({
        messagingRequest: (route, init, timeout) => account.messagingRequest(route, init, AbortSignal.any([signal, timeout])),
      }, data, () => current(owner) && generation === account.generation && !signal.aborted ? scope : undefined)
      check()
      if (reply.status !== 200) throw Error(String(reply.body.error))
      return reply.body
    }
    const program = (scope: TheaterScope, after?: number) =>
      request(scope, { action: 'talks', after }) as Promise<TheaterProgram>
    return { enter, check, request, program }
  }

  async function run(owner: string, plan: Plan, controller: AbortController) {
    const { talk, deck } = plan
    const signal = AbortSignal.any([controller.signal, session.signal])
    const api = connect(owner, signal)
    let monitor: ReturnType<typeof setInterval> | undefined
    let deadline: ReturnType<typeof setTimeout> | undefined
    function finish(status: Plan['status'], message: string) {
      if (!plans.includes(plan) || !current(owner)) return
      save({ ...plan, status, message })
      notify(owner, '《' + talk.title + '》' + message)
    }
    try {
      if (!deck || plan.status === 'running') throw Error('上次演讲中断，已避免重复播放。')
      const remaining = talk.endsAt * 1000 - Date.now()
      if (remaining <= 0) throw Error('已错过演讲时段，未播放。')
      const expired = () => controller.abort(Error('演讲时段已结束，已停止播放。'))
      if (remaining <= 2147483647) deadline = setTimeout(expired, remaining)
      const scope = await api.enter(plan.org)
      if (scope.area !== plan.area) throw Error('剧院区域已更换。')
      async function verify() {
        const { items, now } = await api.program(scope, talk.startsAt - 60)
        if (!items.some(t => t.mine && t.id === talk.id && t.revision === talk.revision &&
          t.startsAt === talk.startsAt && t.endsAt === talk.endsAt && t.title === talk.title))
          throw Error('预约已取消或排期有变化。')
        if (now >= talk.endsAt || Date.now() >= talk.endsAt * 1000) throw Error('演讲时段已结束。')
        return now
      }
      let now = await verify()
      // The server reports whole seconds. Recheck around the boundary so
      // a slightly fast local clock neither starts early nor drops a show.
      while (now < talk.startsAt) {
        const wait = Math.min((talk.startsAt - now) * 1000, Math.max(1000, talk.startsAt * 1000 - Date.now()))
        api.check()
        await new Promise<void>((resolve, reject) => {
          const cancel = () => { clearTimeout(wake); reject(signal.reason) }
          const wake = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve() }, wait)
          signal.addEventListener('abort', cancel, { once: true })
        })
        now = await verify()
      }
      api.check()
      if (!plans.includes(plan)) return
      const playing: Plan = { ...plan, status: 'running' }
      save(playing)
      plan = playing
      let checking = false
      monitor = setInterval(async () => {
        if (checking) return
        checking = true
        try { await verify() } catch (error) { controller.abort(error) } finally { checking = false }
      }, 10_000)
      const began = Date.now()
      const result = await options.present(owner, plan.org, { ...deck }, signal)
      api.check()
      if (result.pages !== deck.pages) throw Error('未完成全部页面的演讲。')
      const elapsed = Math.round((Date.now() - began) / 1000)
      finish('completed', '已完成自动演讲，共 ' + result.pages + ' 页。' +
        (elapsed > 0 ? '从上台到结束用时 ' + elapsed + ' 秒。' : ''))
    } catch (error) {
      if (!current(owner) || !plans.includes(plan)) return
      const reason = signal.aborted ? signal.reason : error
      finish('failed', '自动演讲未完成。' + (reason instanceof Error ? reason.message.slice(0, 180) : '请检查剧院状态。'))
    } finally {
      clearInterval(monitor)
      clearTimeout(deadline)
      controller.abort()
    }
  }

  function schedule() {
    clearTimeout(timer)
    const owner = account.accountId
    if (!owner || !current(owner) || unavailable || active) return
    const plan = plans.filter(automatic).sort((a, b) => a.talk.startsAt - b.talk.startsAt)[0]
    if (!plan) return
    // Periodically recompute wall time after sleep, even for distant events.
    const wait = plan.status === 'running' ? 0 : plan.talk.startsAt * 1000 - Date.now() - 15_000
    if (wait > 0) {
      timer = setTimeout(schedule, Math.min(wait, 5000))
      timer.unref()
      return
    }
    const controller = new AbortController()
    const done = run(owner, plan, controller).catch(() => notify(owner, '剧院自动演讲记录保存失败。'))
    active = { plan, controller, done }
    void done.finally(() => {
      if (active?.controller === controller) { active = undefined; schedule() }
    })
  }

  function reload() {
    session.abort(Error('登录账号已切换。'))
    session = new AbortController()
    plans = []
    unavailable = false
    const owner = account.accountId
    if (owner && current(owner)) {
      file = join(root, 'agent-theater-' + digest(owner) + '.json')
      try {
        const data = JSON.parse(readFileSync(file, 'utf8'))
        if (data?.version !== 1 || !Array.isArray(data.plans) || !data.plans.every(validPlan)) throw Error()
        plans = data.plans
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          unavailable = true
          notify(owner, '本机剧院记录读取失败，已保留原文件并暂停自动演讲。')
        }
      }
    }
    schedule()
  }
  const unsubscribe = account.subscribeSessionChanged(reload)
  reload()

  async function execute(owner: string, operationId: string, args: Record<string, unknown>, signal: AbortSignal, createdSession?: string) {
    const api = connect(owner, signal)
    api.check()
    const { action, org, id, revision } = args
    if (org !== undefined && !key(org)) throw Error('请指定有效的剧院组织。')
    if (unavailable && (action === 'status' || action === 'reserve')) throw Error('无法读取本机剧院记录，原文件已保留。')
    if (action === 'status') {
      const items = plans.filter(p => (!org || p.org === org) && (id === undefined || p.talk.id === id)).map(receipt)
      return { action, items }
    }
    if (action === 'list') {
      const after = args.after === undefined ? undefined : beijingSeconds(String(args.after))
      if (after !== undefined && !positive(after)) throw Error('请用北京时间 YYYY-MM-DDTHH:mm 指定起点。')
      const scope = await api.enter(org)
      const page = await api.program(scope, after)
      return { action, org: scope.org, area: scope.area, now: beijingInput(page.now),
        items: page.items.map(display), after: page.after === null ? null : beijingInput(page.after) }
    }
    if (action === 'cancel') {
      if (!positive(id) || !positive(revision)) throw Error('请提供预约编号和当前修订号。')
      const plan = plans.find(p => p.talk.id === id && (!org || org === p.org))
      const same = plan && plan.talk.revision === revision
      if (same && (plan.status === 'cancelled' || (plan.status === 'stopped' && Date.now() >= plan.talk.startsAt * 1000)))
        return { action, org: plan.org, area: plan.area, id, revision, cancelled: plan.status === 'cancelled', message: plan.message }

      // Stop a pending or live local broadcast before awaiting the remote
      // withdrawal. A second enter command cannot run on top of a live show.
      const stopping = same && automatic(plan)
      if (stopping) {
        const task = active?.plan.talk.id === id ? active : undefined
        const started = Date.now() >= plan.talk.startsAt * 1000
        const message = started ? '已停止本机自动演讲，已开始的排期不能撤销。' : '已停止本机自动演讲，尚未确认撤销排期。'
        task?.controller.abort(Error(message))
        save({ ...plan, status: 'stopped', message })
        schedule()
        if (started) return { action, org: plan.org, area: plan.area, id, revision, cancelled: false, message }
        await task?.done
      }
      let scope: TheaterScope
      try {
        scope = await api.enter(org ?? plan?.org)
        if (plan && scope.area !== plan.area) throw Error('剧院区域已更换。')
        await api.request(scope, { action: 'cancel-talk', id, revision })
        api.check()
      } catch (error) {
        if (!stopping) throw error
        throw Error('已停止本机自动演讲，未确认撤销排期。' + (error instanceof Error ? error.message : '请查看最新排期。'))
      }
      const message = '已取消预约。'
      if (plan) {
        if (active?.plan.talk.id === id) active.controller.abort(Error(message))
        try { save({ ...plan, status: 'cancelled', message }) }
        catch { throw Error('剧院已确认取消预约，但本机记录更新失败。') }
        schedule()
      }
      return { action, org: scope.org, area: scope.area, id, revision, cancelled: true, message }
    }
    if (action !== 'reserve') throw Error('不支持该剧院操作。')
    const title = nonempty(args.title) ? args.title.trim() : ''
    const startsAt = beijingSeconds(String(args.startsAt))
    const endsAt = beijingSeconds(String(args.endsAt))
    if (!title || [...title].length > 60 || /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(title) ||
        !positive(startsAt) || !positive(endsAt) || endsAt <= startsAt)
      throw Error('请填写 60 字内的主题及北京时间 YYYY-MM-DDTHH:mm 格式的起止时间。')
    const booking = reservationKey(owner, operationId)
    const existing = plans.find(p => p.operationId === booking)
    const deckTitle = args.deckTitle
    if (deckTitle !== undefined && !nonempty(deckTitle)) throw Error('请指定已保存的演示文稿。')
    if (existing) {
      if (existing.talk.startsAt !== startsAt || existing.talk.endsAt !== endsAt || existing.talk.title !== title ||
          (org && org !== existing.org) || normalizedTitle(existing.deck?.title) !== normalizedTitle(deckTitle))
        throw Error('该操作标识已用于另一项预约，请核对排期。')
      return { action, ...receipt(existing) }
    }
    const deck = deckTitle ? await options.prepare(owner, deckTitle.trim(), createdSession) : undefined
    if (deckTitle && !validDeck(deck)) throw Error('请选择每页均有演讲备注的已保存文稿。')
    if (createdSession && deck?.sessionId !== createdSession) throw Error('未能核对本轮刚保存的演示文稿。')
    const scope = await api.enter(org)
    let acknowledged = false
    let plan: Plan
    try {
      await api.request(scope, { action: 'reserve-talk', title, operationId: booking, startsAt, endsAt, recipients: [] })
      acknowledged = true
      // The server acknowledges the write without returning its numeric id.
      // The cursor is exclusive and slots do not overlap, so this is one page.
      const page = await api.program(scope, startsAt - 60)
      api.check()
      const talk = page.items.find(t => t.mine && t.startsAt === startsAt && t.endsAt === endsAt && t.title === title)
      if (!talk) throw Error('未核实本人排期。')
      plan = { operationId: booking, org: scope.org, area: scope.area, talk,
        ...(deck && { deck }), status: deck ? 'scheduled' : 'reserved' }
      save(plan)
    } catch (error) {
      if (!acknowledged && !signal.aborted) throw error
      const message = (acknowledged ? '剧院已确认预约。' : '暂未确认预约结果。') +
        (deck ? '未安排本机自动演讲。' : '本机未保存排期。') +
        (error instanceof Error && !signal.aborted ? error.message : '请查看最新排期。')
      notify(owner, '《' + title + '》' + message)
      throw Error(message)
    }
    schedule()
    return { action, ...receipt(plan) }
  }

  let calls = Promise.resolve()
  return {
    execute(owner: string, operationId: string, args: Record<string, unknown>, signal: AbortSignal, createdSession?: string): Promise<unknown> {
      const bound = AbortSignal.any([signal, session.signal])
      const task = calls.then(() => execute(owner, operationId, args, bound, createdSession))
      calls = task.then(() => {}, () => {})
      return task
    },
    dispose() {
      disposed = true
      clearTimeout(timer)
      unsubscribe()
      session.abort()
    },
  }
}
