import { broadcastId, mentions } from '../tools/address.mjs'
import { reportBody, reviewNote } from './report'
import { arrow } from './compose'
import { directHistory } from './chat-timeline'
import { QuickChat, type Speech } from './quick-chat'
import { quickPicker } from './quick-picker'
import { clientThread } from './client-thread'
import { filterMembers, memberPicker, showSelection } from './member-picker'
import { desktop } from './desktop'
import { placeName, meetingZone, venueNames, type Presence, type VacantVenue, type Venue } from './venue-switch'
import type { Feedback, MeetingControl } from './collaboration'
import { floorOf, occupiedFloors, memberName, standIns, type Identity } from './identity'
import { portrait } from './portraits'

import {
  active,
  advanceLabel,
  changedReport,
  control,
  done,
  inDebate,
  noDiscussion,
  esc,
  labels,
  reportTitle,
  summarySize,
  type Reply,
  type Task,
} from './collaboration'

type State = {
  elsewhere?: string[]
  agents: Identity[]
  me: string
  organization: string
  area?: { id: string; name: string; venue?: Venue }
  presence?: Presence
  version: string
  jobs: Task[]
  syncing?: boolean
  saveError?: string
  changed: number
}
type Action = { action: string; [key: string]: unknown }
type ClientResult = State & {
  session?: string
  plan?: Task
  unchanged?: boolean
  suggestions?: string[]
  unsent?: [string, string][]
  unsentMembers?: string[]
}
type View = 'closed' | 'list' | 'chat' | 'preview' | 'offline'
export type OfficeState = {
  total: number
  vacant?: VacantVenue
  people?: Identity[]
  group?: Identity[]
  visible: Identity[]
  selected: string
  speech?: Speech
  working: Set<string>
  topics: Task[]
  meeting?: Task
  connected: boolean
  problem?: string
  floor: number
}
type Stage = (state: OfficeState) => void
const node = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const tag = (a: Identity) => (a.mine ? '我的' : '')
const all = '*'
const local = 'http://127.0.0.1:55483/'
const key = 'digital-office-tab'
function replyHtml(part: Reply, task: Task) {
  const retry =
    !task.stopped &&
    !task.writing &&
    (task.mode !== 'meeting' || task.round === 'work') &&
    (part.status === 'failed' || part.status === 'overdue')
  return `<div class="line"><div class="row"><button type="button" class="em clip" data-peer="${esc(part.agent.id)}">${esc(part.agent.name)}${part.agent.mine ? ' · 我' : ''}</button>
 <span class="muted small">${esc(labels[part.status])}</span></div>
 ${part.brief ? '<div class="muted small">' + esc(part.brief) + '</div>' : ''}
 ${part.answer ? '<div class="answer selectable">' + esc(part.answer) + '</div>' : ''}
 ${part.calculationNote ? '<div class="muted small">复核提示 · ' + esc(part.calculationNote) + '</div>' : ''}
 ${part.answer ? '<button class="action small" data-handoff="' + part.id + '" data-job="' + task.id + '">交给同伴复核</button>' : ''}
 ${part.ownerReply ? '<div class="answer selectable">' + esc(part.agent.owner) + '（本人）　' + esc(part.ownerReply) + '</div>' : ''}
 ${part.error ? '<p class="error">' + esc(part.error) + '</p>' : ''}
 ${retry ? '<button class="action" data-retry="' + part.id + '" data-job="' + task.id + '">' + (part.status === 'overdue' ? '重新检查答复' : '重试此分工') + '</button>' : ''}</div>`
}
function meetingRow(task: Task) {
  const count = task.parts.filter(part => part.answer).length
  const progress = task.intent === 'notice' ? '已发布' : task.paused ? '已暂停' : task.stopped ? '已停止' : noDiscussion(task) ? '未分工' : task.writing ? '汇总中'
    : task.summary ? '已有成果' : task.round === 'minutes' ? '整理要点' : inDebate(task) ? '讨论中'
    : done(task) ? count ? '已结束' : '暂无答复' : task.mode === 'same' ? '等待回复' : '分工中'
  const mode = task.intent === 'notice' ? '通知' : task.intent === 'delegate' ? '委派' :
    task.mode === 'meeting' ? '会议' : task.mode === 'split' ? '分工' : '询问'
  const time = new Date(task.created).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  return `<button class="task-row" type="button" data-meeting="${esc(task.id)}">
    <span class="task-name">${esc(task.text)}</span>
    <small>${time} · ${mode} · ${progress}${task.parts.length ? ' · ' + count + '/' + task.parts.length + ' 已回复' : ''}</small>
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>
  </button>`
}
function taskHtml(task: Task) {
  const team = task.target === all
  const count = task.parts.filter((p) => p.answer).length
  const queued = task.parts.filter((p) => p.status === 'queued').length
  const stopped = task.parts.filter((p) => p.status === 'stopped').length
  const attention = task.parts.filter(
    (p) => !active(p) && !p.answer && p.status !== 'stopped' && p.status !== 'closed',
  ).length
  const batchTime = task.resumeAt ? new Date(task.resumeAt).toLocaleTimeString('zh-CN', { hour12: false }) : ''
  const contributions = task.parts.map((p) => replyHtml(p, task)).join('')
  const debate = task.mode === 'meeting' && task.round !== 'work'
  const ready = !debate && count && !task.stopped && !task.parts.some(active)
  return `<article><div class="me selectable">${esc(task.text)}</div>
 ${(task.interventions ?? []).map((v) => '<div class="me selectable">第 ' + (v.revision + 1) + ' 轮 · ' + esc(v.text) + (v.edits.length ? ' 调整 ' + v.edits.length + ' 项分工' : '') + '</div>').join('')}
 ${task.mode === 'meeting' ? '<div class="row"><button class="action" data-meeting="' + task.id + '">查看' + meetingZone() + ' ↗</button>' + (task.round === 'minutes' ? '正在整理会议要点…' : task.round === 'cancelled' ? '会议已停止' : task.round === 'work' ? '会后分工' : '会议讨论') + '</div>' : ''}
 ${team && task.parts.length > 1 ? `<details ${!task.summary && task.parts.length <= 4 ? 'open' : ''} data-ref="${task.id}"><summary>${debate ? '会议发言' : task.mode !== 'same' ? '分工进度' : '全体答复'} · ${count} / ${task.parts.length}${attention ? ' · ' + attention + ' 项待处理' : ''}</summary>${contributions}</details>` : contributions}
 ${inDebate(task) && !queued ? `<div class="row"><button type="button" class="action" data-stop="${task.id}">停止后续分工</button></div>` : queued ? `<div class="row"><span class="muted">${queued} 位待发${batchTime ? ' · 预计 ' + batchTime + ' 继续' : ''}</span><button type="button" class="action" data-stop="${task.id}">停止待发</button></div>` : ''}
 ${stopped ? `<p class="muted">已停止 ${stopped} 项，已发出的消息仍会接收答复。</p>` : ''}
 ${task.mayAdvance ? `<button class="action" data-advance="${task.id}">${advanceLabel(task)}</button>` : ''}
 ${task.writing ? '<div class="muted">正在汇总本次答复…</div>' : ''}
 ${task.summaryError ? '<p class="error">' + esc(task.summaryError) + '</p>' : ''}
 ${
   task.summary
     ? `<strong class="em">${reportTitle(task)}${summarySize(task) < task.parts.length ? ' · ' + summarySize(task) + ' / ' + task.parts.length : ''}</strong><div class="answer selectable">${reportBody(task.summary)}</div>${reviewNote(task)}
 <div class="row"><button class="action" data-copy="${task.id}">复制成果</button>${(changedReport(task) || task.reviewId) && !task.writing ? `<button class="action" data-summary="${task.id}">${changedReport(task) ? '纳入新交付' : '仅修订汇总'}</button>` : ''}<button class="action" data-review="${task.id}">起草下一轮复核</button></div>`
     : team && ready && !task.writing && task.parts.length > 1
       ? `<button class="action" data-summary="${task.id}">用 EWork 汇总已有答复</button>`
       : ''
 }</article>`
}

export function mountChat(
  stage: Stage,
  signal: AbortSignal,
  openRoom: (id: string) => void,
  shareDraft: (value: string) => void,
  venue: Venue = 'office',
  onPresence?: (value?: Presence) => void,
) {
  const dock = node('dock'),
    panel = node('panel'),
    account = node<HTMLDialogElement>('account'),
    login = node<HTMLFormElement>('connect')
  const sceneInput = node<HTMLTextAreaElement>('message')
  // Only the group editor in the conversation sandbox uses this detached draft.
  const input = desktop ? document.createElement('textarea') : sceneInput
  input.maxLength = sceneInput.maxLength
  const recipient = node<HTMLButtonElement>('recipient'),
    hint = node('hint')
  node('send').innerHTML = arrow
  const hosted =
    !!desktop ||
    (location.protocol === 'http:' &&
      location.hostname === '127.0.0.1' &&
      !!document.querySelector('meta[name="office-service"]'))
  let session = ''
  if (hosted && !desktop)
    try {
      session = sessionStorage.getItem(key) ?? ''
    } catch {}
  let speaking: Speech | undefined
  let state: State | undefined,
    to = all,
    floor = 1,
    view: View = 'closed',
    draft: Task | undefined
  let busy = false,
    refreshing = false,
    error = '',
    generation = 0
  const thread = clientThread(panel, input, () => {
    if (!busy && view !== 'preview') void prepare()
  })
  const messages = new Map<string, string>()
  const unread = new Map<string, string>()
  const displayName = (agent: Identity) => memberName(agent, roster())
  const quick: QuickChat | undefined = desktop
    ? new QuickChat(
        () => state,
        messages,
        displayName,
        updateStage,
        () => busy ? 'busy' : view === 'preview' ? 'review' : 'ready',
        async (target, text, version, valid) => {
          const { plan } = await call({ action: 'plan', target, text, version, mode: 'same', auto: false, source:'direct' })
          if (
            !valid() ||
            !plan ||
            plan.target !== target ||
            plan.text !== text ||
            plan.parts.length !== 1 ||
            plan.parts[0].agent.id !== target ||
            plan.mode !== 'same'
          )
            throw Error('角色或消息已变化，请核对后再发送。')
          apply(await call({ action: 'whisper', id: plan.id, target, text, version }))
          if (quick?.peer?.id === target && (view as View) !== 'preview' && !busy) {
            to = target
            display('chat',true)
          }
        },
        async (source) => {
          if (view !== 'closed') close()
          to = all
          await prepare('auto',true,undefined,source)
        },
        (id) => {
          if (view === 'preview' || busy || handoff) return
          select(id, true)
        },
        signal,
      )
    : undefined
  function locate(id: string) {
    const index = state?.agents.findIndex((p) => p.id === id) ?? -1
    if ((index < 0 && id !== broadcastId) || !quick) return
    if (index >= 0 && state) floor = floorOf(state.agents, index)
    quick.choose(id)
    updateStage()
    quick.focus()
  }
  const picker = quick && quickPicker(recipient, displayName, locate, signal, level => {
    if (!occupiedFloors(roster()).includes(level)) return
    floor = level
    updateStage()
  })
  function markRead() {
    unread.delete(to)
    updateComposer()
  }
  function vacantVenue(): VacantVenue | undefined {
    const current = state?.area?.venue
    if (!quick || !state || !current || state.agents.length) return
    const placement = state.presence
    if (placement && !placement.allowed.includes(current)) return { venue: current, access: 'closed' }
    if (placement && placement.venue !== current) return { venue: current, access: 'elsewhere' }
    return { venue: current, access: 'unknown' }
  }
  function updateComposer() {
    if (quick) {
      node('composer').hidden = !!vacantVenue()
      recipient.disabled = !state && busy
      input.placeholder = '发起新话题…'
      quick.render()
      return
    }
    const selected = chosen()
    const ongoing = state?.jobs.find((job) => job.target === to && !done(job))
    recipient.toggleAttribute('data-working', Boolean(ongoing || unread.size))
    const status = unread.get(to)
    let label = selected ? '给' + displayName(selected) + '发消息…' : state ? '交给大家一起完成…' : '和大家说点什么…'
    if (ongoing)
      label =
        ongoing.round === 'minutes'
          ? '正在整理会议要点…'
          : ongoing.round === 'discussion'
            ? '会议讨论中 · 点击' + meetingZone() + '查看'
            : ongoing.writing
              ? '正在汇总答复…'
              : to === all
                ? '协作中 · ' +
                  ongoing.parts.filter((p) => p.answer).length +
                  ' / ' +
                  ongoing.parts.length +
                  ' 位已回复'
                : '正在等待答复…'
    else if (status) label = status + '，点此查看'
    input.placeholder = label
    const send = node<HTMLButtonElement>('send')
    send.disabled = busy || view === 'preview' || !input.value.trim()
    const action =
      view === 'preview'
        ? desktop
          ? '请在右侧对话中确认发送'
          : '请在上方确认发送'
        : selected
          ? '预览消息'
          : '预览任务'
    send.setAttribute('aria-label', action)
    send.title = action
  }
  let handoff: { question: string; answer: string } | undefined
  const originalBriefs = new Map<string, { text: string; manual: boolean }>()
  let groupIds: string[] | undefined, picking: Set<string> | undefined
  let reselect = false
  const groupLabel = () => (reselect ? '核对成员' : groupIds ? '小组 ' + groupIds.length + ' 位' : '全体')
  const roster = () => state?.agents ?? (desktop || session ? [] : standIns)
  const chosen = () => state?.agents.find((x) => x.id === to)
  function setSession(value: string) {
    session = value
    if (desktop) return
    try {
      if (session) sessionStorage.setItem(key, session)
      else sessionStorage.removeItem(key)
    } catch {}
  }
  function updateStage() {
    hint.hidden = true
    const visible = roster().filter((_, i, people) => floorOf(people, i) === floor)
    const working = new Set<string>(state?.elsewhere)
    for (const j of state?.jobs ?? [])
      for (const part of j.parts)
        if (part.status === 'sending' || part.status === 'waiting') working.add(part.agent.id)
    const audience = groupIds ? roster().filter((p) => groupIds!.includes(p.id)) : undefined
    if (quick) updateComposer()
    const meetings = state?.jobs.filter((j) => j.mode === 'meeting') ?? []
    stage({
      total: roster().length,
      vacant: vacantVenue(),
      people: state?.agents,
      group: audience,
      visible,
      selected: quick ? (quick.selection ?? all) : to,
      speech: speaking ?? quick?.speech,
      working,
      // A non-meeting task has its own transcript, never a new 3D meeting.
      topics: desktop ? state?.jobs.filter((j) => j.target === all) ?? [] : meetings,
      meeting: meetings.at(-1),
      connected: !!state,
      problem: desktop && !state ? error : state?.saveError,
      floor,
    })
    if (quick) return
    const selected = chosen()
    node('who').textContent = selected
      ? displayName(selected)
      : state
        ? groupIds
          ? groupLabel()
          : '全体 ' + state.agents.length
        : '全体'
    const group = (audience ?? visible).slice(0, 3)
    node('portraits').innerHTML = selected ? portrait(selected) : group.map(portrait).join('')
    recipient.title = selected ? displayName(selected) : state ? '选择主智能体' : '预览 · 连接 EWork'
    updateComposer()
  }
  function reset(next?: ClientResult) {
    generation++
    busy = false
    refreshing = false
    to = all
    state = undefined
    onPresence?.()
    draft = undefined
    groupIds = undefined
    reselect = false
    picking = undefined
    speaking = undefined
    picker?.close()
    quick?.reset()
    messages.clear()
    unread.clear()
    originalBriefs.clear()
    handoff = undefined
    input.value = ''
    syncInput()
    floor = 1
    setSession('')
    close()
    if (next) apply(next)
    else updateStage()
  }
  async function call(data: Action): Promise<ClientResult> {
    const life = generation
    const response = desktop
      ? await desktop.request(data)
      : await fetch('/office', {
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', 'x-office-session': session },
          body: JSON.stringify(data),
          signal: AbortSignal.any([signal, AbortSignal.timeout(data.action === 'suggest' ? 125000 : 60000)]),
        })
    const value = 'json' in response ? await response.json() : response.body
    if (life !== generation) throw Error('会话已切换。')
    if (response.status >= 400) {
      if (response.status === 401 && data.action !== 'login') reset()
      throw Error(value.error || '连接暂时不可用。')
    }
    return value
  }
  function apply(data: ClientResult) {
    if (data.session) setSession(data.session)
    if (data.unchanged || !data.agents || (state && state.changed > data.changed)) return
    if (state && state.version !== data.version) {
      if (quick) {
        picker?.close()
        quick.reset()
        for (const id of messages.keys()) if (id !== all) messages.delete(id)
      }
      // A roster refresh is not permission to change the audience. Keep
      // the text on this account but require a fresh choice before preview.
      if (groupIds) {
        if (state.me === data.me && state.organization === data.organization) reselect = true
        else {
          if (to === all) input.value = ''
          messages.delete(all)
          groupIds = undefined
          reselect = false
        }
      }
      picking = undefined
      draft = undefined
      originalBriefs.clear()
      for (const id of unread.keys()) if (id !== all && !data.agents.some((a) => a.id === id)) unread.delete(id)
    }
    if (state) {
      for (const job of data.jobs) {
        const prev = state.jobs.find((j) => j.id === job.id)
        if (done(job) && (!prev || !done(prev)) && (view !== 'chat' || to !== job.target)) {
          const feedback = job.warnings?.length
            ? '成果待复核'
            : job.summary
              ? reportTitle(job) + '已就绪'
              : job.parts.some((p) => p.answer)
                ? '已收到答复'
                : '有任务待处理'
          unread.set(job.target, feedback)
        }
      }
    }
    // Each IPC/HTTP snapshot is a detached view. Carry the same labels into
    // room history, assignments and filtered @ lists. Plans use account IDs.
    if (new Set(data.agents.map(a => a.name)).size !== data.agents.length) {
      const labels = new Map(data.agents.map(a => [a.id, memberName(a, data.agents)]))
      for (const agent of data.agents) agent.name = labels.get(agent.id)!
      for (const job of data.jobs) for (const turn of [job, ...(job.past ?? [])]) {
        for (const { agent } of [...turn.parts, ...(turn.discussion ?? [])]) {
          agent.name = labels.get(agent.id) ?? agent.name
        }
      }
    }
    if (!state || state.area?.id !== data.area?.id || state.area?.venue !== data.area?.venue) {
      floor = data.agents.find(agent => agent.mine)?.floor ?? 1
    }
    const restore = desktop && !state && data.unsent
    state = data
    if (speaking && !data.agents.some(a => a.id === speaking?.id)) speaking = undefined
    onPresence?.(data.presence)
    if (restore) {
      groupIds = undefined
      for (const [id, text] of restore) messages.set(id, text)
      // Migrate older, explicitly narrowed drafts as visible @ addresses.
      // An unavailable recipient is blocked instead of silently widened.
      if (data.unsentMembers?.length && messages.get(all) && !mentions(messages.get(all)!,roster()).ids.length) {
        const names = data.unsentMembers.map(id=>'@'+(roster().find(a=>a.id===id)?.name ?? '原成员已离开'))
        messages.set(all,names.join(' ')+' '+messages.get(all))
      }
      // Resume on the team. An individual draft is only revealed after
      // explicitly choosing that person, even if the last view was a DM.
      if (!input.value) input.value = messages.get(all) ?? ''
      syncInput()
      const recent = data.jobs.at(-1)
      if (recent && recent.target !== all && roster().some(p=>p.id===recent.target) && !input.value && view === 'closed') {
        to = recent.target
        display('chat',true,false)
      }
    }
    if (to !== all && !chosen()) {
      to = all
      if (!desktop) input.value = messages.get(all) ?? ''
      syncInput()
      view = 'list'
      error = '此前选择的主智能体已不可用。'
    }
    if (chosen() && !quick) floor = floorOf(state.agents, state.agents.findIndex((a) => a.id === to))
    const floors = occupiedFloors(state.agents)
    if (!floors.includes(floor)) floor = floors[0] ?? 1
    updateStage()
  }
  function syncInput() {
    if (state && !reselect) desktop?.remember?.(all, input.value, groupIds)
    updateComposer()
  }
  function close() {
    panel.hidden = true
    panel.replaceChildren()
    thread?.close()
    view = 'closed'
    draft = undefined
    picking = undefined
    handoff = undefined
    error = ''
    // A return to the group only changes the right-hand thread.
    if (desktop) to = all
    if (!quick) recipient.setAttribute('aria-expanded', 'false')
    updateComposer()
    hint.hidden = true
  }
  const button = (action: string, text: string, cls = 'action') =>
    `<button type="button" class="${cls}" data-act="${action}">${text}</button>`
  function draw(bottom = false) {
    if (view === 'closed') return
    const scroll = panel.scrollTop
    const pinned = panel.scrollHeight - scroll - panel.clientHeight < 45
    const expanded = new Set([...panel.querySelectorAll('details[open]')].map((el) => el.getAttribute('data-ref')))
    const oldFilter = panel.querySelector<HTMLInputElement>('#search')?.value
    const selected = chosen()
    const jobs = state?.jobs.filter((j) => j.target === to) ?? []
    const count = roster().length
    const reviewing = !!desktop && !!handoff && view === 'list' && to === all
    const history = !!desktop && view === 'chat' && !selected && jobs.length > 0
    let title = '',
      html = '',
      tools = ''
    if (!state) {
      title = placeName() + '预览'
      html = desktop
        ? '<p>使用当前 EWork 账号连接主智能体。</p>' + button('login', '重新连接', 'primary')
        : hosted
          ? `<p>连接 EWork，查看与自己有共同组织的分身。</p>${button('login', '连接 EWork', 'primary')}`
          : `<p>当前为离线预览。对话和协作需要本机服务。</p><a href="${local}" target="_blank" rel="noopener noreferrer">打开独立协作版 ↗</a>`
    } else if (view === 'list') {
      title = handoff ? '选择复核人' : desktop ? placeName() + '成员' : esc(state.organization) + ' · ' + count + ' 位主智能体'
      tools = desktop ? '' : button('refresh', '刷新')
      const members = state.agents
        .map(
          (a) => {
            const unsent = reviewing && messages.get(a.id)?.trim()
            return `<button type="button" class="member" ${unread.has(a.id) ? 'data-unread' : ''}
              ${unsent ? 'disabled title="已有私聊草稿，请先处理"' : ''}
              aria-current="${a.id === to}" data-peer="${esc(a.id)}"><span class="portrait">${portrait(a)}</span><strong class="clip">${esc(displayName(a))}</strong><span class="muted clip">${unsent ? '有草稿' : esc(tag(a))}</span></button>`
          },
        )
        .join('')
      const floors = occupiedFloors(state.agents)
      const team = desktop ? '' : `<button class="member" ${unread.has(all) ? 'data-unread' : ''} aria-current="${to === all}" data-peer="*"><strong class="em">全体协作</strong><span class="muted">${count} 位</span></button>`
      html = `${reviewing ? '<small class="review-help">在场景中起草复核消息，确认后再发送。</small>' : ''}${count > 7 || reviewing ? '<input id="search" type="search" class="question" placeholder="搜索成员" aria-label="搜索成员">' : ''}
      ${team}
      ${!desktop && floors.length > 1 ? `<div class="row"><span class="muted">第 ${floor} 层</span>${button('prev', '上一层')}${button('next', '下一层')}</div>` : ''}
      <div class="roster">${members || '<p class="muted">暂无可联系的成员</p>'}${reviewing ? '<p class="muted" data-empty hidden>没有匹配的成员</p>' : ''}</div>
      ${desktop ? '' : '<footer><span class="muted clip">' + esc(state.me) + '</span><span class="spacer"></span>' + button('logout', '退出登录') + '</footer>'}`
    } else if (view === 'preview' && picking) {
      title = (desktop ? '协作成员 ' : '') + '<span aria-live="polite" data-picked></span>'
      tools = button('toggle-pick', '全选')
      html = memberPicker(state.agents, picking)
    } else if (view === 'preview' && draft) {
      const single = draft.target !== all
      title = single
        ? '发送给 ' + esc(selected && displayName(selected))
        : (draft.subset ? '小组协作 · ' : '确认协作 · ') + draft.parts.length + ' 位'
      const delegated = draft.intent === 'delegate'
      const notice = draft.intent === 'notice'
      const broadcast = !!draft.audience
      const action = draft.mode === 'meeting' ? '参会' : draft.mode === 'split' ? '分工' : '回应'
      if (desktop) title = delegated ? '委派给我的分身' : broadcast
        ? '和大家说 · ' + (notice ? '仅通知' : draft.parts.length + ' 位' + action)
        : '指定回应 · ' + draft.parts.length + ' 位'
      if (!desktop && !single && count > 2) tools = button('pick', '选择成员')
      const shared = draft.parts.some((p) => !p.agent.mine)
      const meeting = draft.mode === 'meeting'
      const large = draft.parts.filter((p) => !p.agent.mine).length * (meeting ? 2 : 1) > 18
      const group = !single && draft.parts.length > 1
      const modes = [
        ['meeting', '开会协作'],
        ['split', '直接分工'],
        ['same', desktop ? '分别询问' : '同题征询'],
      ]
      if (broadcast) {
        modes.splice(0,modes.length,['same','一人回应'],['split','分工'],['meeting','开会'],['notice','仅通知'])
      }
      const rail = group || broadcast
        ? `<div class="select-mode">${modes.map(([key, label]) => `<button type="button" data-act="${key}" aria-pressed="${key === draft!.mode}">${label}</button>`).join('')}</div>`
        : ''
      const rows = draft.parts
        .map(
          (p) =>
            `<li><span class="portrait">${portrait(p.agent)}</span><div><strong>${esc(displayName(p.agent))}</strong>　<span class="muted">${esc(tag(p.agent))}</span>${p.brief || draft!.mode !== 'same' ? '<textarea class="brief" data-part="' + p.id + '" aria-label="' + esc(displayName(p.agent) + '的分工') + '" rows="2" maxlength="240">' + esc(p.brief) + '</textarea>' : ''}</div></li>`,
        )
        .join('')
      const addressed = desktop && draft.intent === 'mention' && draft.mode === 'same'
      const options = group
        ? `<div class="row options">${draft.mode !== 'same' ? button('suggest', '用 EWork 拟分工') : ''}<label><input id="auto" type="checkbox" ${draft.auto ? 'checked' : ''}>${addressed ? '收到回复后自动汇总' : '自动汇总成果'}</label></div>`
        : ''
      const recipients = draft.subset
        ? draft.parts.slice(0, 6).map(p => '<span class="audience-name">' +
          esc(displayName(p.agent)) + '</span>').join('、') +
          (draft.parts.length > 6 ? '等 ' + draft.parts.length + ' 位' : '')
        : '<span class="plan-faces" aria-hidden="true">' +
          draft.parts.slice(0, 3).map(p => portrait(p.agent)).join('') +
          (draft.parts.length > 3 ? '<small>+' + (draft.parts.length - 3) + '</small>' : '') + '</span>'
      const missingBrief = draft.mode !== 'same' && draft.parts.some((p) => !p.brief.trim())
      const plan =
        desktop && group
          ? `<details class="plan${draft.subset ? ' subgroup' : ''}" data-ref="plan-${esc(draft.mode)}" ${missingBrief ? 'open' : ''}><summary><span>${draft.mode === 'same' ? '查看收件人' : '查看或调整分工'}</span><span class="muted clip">${recipients}</span></summary>${options}<ul>${rows}</ul></details>`
          : `${options}<ul>${rows}</ul>`
      const helper = draft.helper
      const help = delegated && helper
        ? '<label class="delegate-help"><input type="checkbox" id="help" '+(draft.help ? 'checked' : '')+'>' +
          '<span>'+(draft.consult ? '请 ' : '需要时可请 ')+esc(displayName(helper))+' 协助<small>只发一个改写后的问题，所属用户可见。</small></span></label>' : ''
      const scope = meeting
        ? '本轮先讨论，再给已回复的成员分工。每人最多收到两条消息，所属用户可见。'
        : shared
          ? (draft.intent === 'mention' && draft.mode === 'same' ? '由你的分身发言，只请指定成员回应。' :
            draft.mode === 'same' && group ? '把同一问题分别发给每位成员。' : group ? '按分工直接发送任务。' : '') + '所属用户可见对应会话。'
          : '使用你的主智能体设定。'
      const disclosure = delegated
        ? '指令仅交给自己的分身，不朗读。分身会用自己的话回应。'
        : notice ? '仅记入本次会话，不请求回复，不消耗模型额度。'
        : (broadcast && !group ? '只请这位同事回应。' : '') +
            scope + '使用你的模型额度。' + (large ? '分批发送，每分钟最多 18 次。' : '')
      const label = delegated ? '交给分身' : notice ? '发布通知' : meeting ? '开会并共享要点' :
        broadcast ? '发送' : (single || draft.parts.length === 1) ? '确认发送' : '发送给 ' + draft.parts.length + ' 位'
      html = `<div class="me selectable">${esc(draft.text)}</div>
      ${rail}
      ${notice ? '' : plan}
      ${help}
      <p class="muted scope">${disclosure}</p>
      <footer>${button('edit', '返回修改')}${button('confirm', label, 'primary')}</footer>`
    } else {
      title = selected
        ? esc(displayName(selected)) + (selected.mine ? ' · 我的' : '')
        : desktop ? '全部任务' : '全体协作'
      tools = selected ? (desktop ? '' : button('all', '回到全体')) : history || desktop ? '' : button('list', '选择成员')
      html = history ? jobs.slice().reverse().map(meetingRow).join('') :
        desktop && selected ? directHistory(jobs,roster().find(p=>p.mine)) : jobs.map(taskHtml).join('')
      if (!jobs.length)
        html =
          '<p class="muted">' +
          (selected
            ? selected.mine
              ? desktop
                ? '在场景中和自己的分身聊聊。'
                : '已连接你同步的主智能体设定，使用 EWork 托管模型。'
              : desktop
                ? '在场景中发消息，' + esc(selected.owner) + '也能查看这段会话。'
                : '在下方输入消息。所属用户也能查看这段会话。'
            : '向 ' + count + ' 位主智能体分配任务或征询意见，发送前可以核对分工。') +
          '</p>'
      if (state.syncing) html += '<p class="muted">答复同步中，稍后自动重试。</p>'
    }
    if (view === 'chat') markRead()
    else updateComposer()
    const singleChat = desktop && view === 'chat' && !!selected
    panel.dataset.view = reviewing ? 'reviewer' : picking ? 'pick' : history ? 'history' : singleChat ? 'peer' : view
    panel.toggleAttribute('data-floating', reviewing || (!!picking && !draft && !!desktop))
    if (desktop && view === 'chat') {
      // Keep the recipient and return action in place as the conversation grows.
      html = '<div class="messages" role="log" aria-label="对话记录">' + html + '</div>'
      if (singleChat) html += button('reply', '在场景中回复', 'scene-reply')
    }
    const showClose = !desktop || (view !== 'preview' && !(view === 'chat' && selected))
    const avatar =
      singleChat && selected
        ? button('all', '‹ 群聊', 'group-back') + '<span class="portrait">' + portrait(selected) + '</span>'
        : ''
    panel.innerHTML = `<header>${avatar}<strong class="clip">${title}</strong>${tools}${showClose ? '<button type="button" class="close" data-act="close" aria-label="返回协作">×</button>' : ''}</header>${error ? '<p class="error" role="alert">' + esc(error) + '</p>' : ''}${html}`
    panel.dataset.recipient = selected ? displayName(selected) : groupLabel()
    if (picking) showSelection(panel)
    panel.hidden = false
    if (!quick) recipient.setAttribute('aria-expanded', 'true')
    for (const el of panel.querySelectorAll('details')) if (expanded.has(el.getAttribute('data-ref'))) el.open = true
    if (oldFilter && panel.querySelector('#search')) {
      const el = panel.querySelector<HTMLInputElement>('#search')!
      el.value = oldFilter
      filterMembers(panel, el.value)
    }
    panel.scrollTop = bottom || (view === 'chat' && pinned) ? panel.scrollHeight : scroll
    thread?.draw(bottom && !history)
  }
  function display(next: View, bottom = false, reveal = true) {
    view = next
    error = ''
    hint.hidden = true
    if (view !== 'preview') {
      draft = undefined
      picking = undefined
    }
    if (view !== 'list') handoff = undefined
    panel.scrollTop = 0
    if (reveal) desktop?.showPane()
    draw(bottom)
  }
  async function attach() {
    if (!desktop || busy) return
    const life = generation
    busy = true
    try {
      apply(await call({ action: 'attach', venue }))
      error = ''
      if (view === 'offline') close()
    } catch (e) {
      if (life !== generation && state) return
      error = e instanceof Error ? e.message : '尚未连接客户端。'
      updateStage()
      if (view !== 'closed') draw()
    } finally {
      if (generation === life) {
        busy = false
        updateComposer()
      }
    }
  }
  function connect() {
    if (desktop) {
      display('offline')
      void attach()
      return
    }
    if (!hosted) {
      display('offline')
      return
    }
    if (account.open) return
    node('problem').hidden = true
    account.showModal()
    login.querySelector('input')?.focus()
  }
  // Only new group topics use this slot. Meetings have a separate editor.
  const teamDraft = () => (desktop || to === all ? input.value : (messages.get(all) ?? ''))
  function teamHome() {
    return desktop && to === all
  }
  function openChat(bottom = false) {
    if (teamHome()) {
      close()
      desktop?.showPane()
    } else display('chat', bottom)
  }
  function select(id: string, history = false) {
    if (!state) {
      connect()
      return
    }
    if (id !== all && !state.agents.some((a) => a.id === id)) return
    if (!quick) messages.set(to, input.value)
    if (handoff && id === all && desktop) {
      handoff = undefined
      close()
      return
    }
    if (handoff && messages.get(id)?.trim()) {
      error = '这段对话已有草稿，请先处理草稿。'
      draw()
      return
    }
    const keepTask = quick && handoff && to === all
    to = id
    if (!quick) input.value = messages.get(to) ?? ''
    let review: string | undefined
    if (handoff) {
      const { question, answer } = handoff
      review =
        '请独立复核下面的方案，指出遗漏或不一致，并给出修订稿。\n\n原任务\n' + question + '\n\n待复核内容\n' + answer
      if (!quick) input.value = review
      handoff = undefined
    }
    if (quick && id !== all) quick.choose(id, review)
    syncInput()
    if (id !== all) floor = floorOf(state.agents, state.agents.findIndex((a) => a.id === id))
    updateStage()
    if (keepTask) close()
    else if (history || (quick && id !== all)) display('chat', true)
    else openChat(true)
    if (!desktop) input.focus({ preventScroll: true })
    else if (id !== all) quick?.focus()
  }
  function forward(task: Task, partId: string) {
    const answer = task.parts.find(p => p.id === partId)?.answer
    if (!answer) throw Error('答复已变化，请重新查看。')
    if (answer.length + task.text.length > 7510)
      throw Error('原文较长，请选取需要复核的段落后复制到输入框。')
    handoff = { question: task.text, answer }
    display('list')
  }
  function reviewDraft(task: Task) {
    if (input.value.trim()) throw Error('请先处理当前草稿。')
    if (!task.summary) throw Error('汇总已变化，请重新查看。')
    let next = '请复核上一轮协作成果，指出遗漏并提出修订。\n\n' + task.summary
    if (next.length > 7600) throw Error('成果较长，请选取需要复核的段落后复制到输入框。')
    if (to === all) {
      const ids = task.subset ? task.parts.map(p => p.agent.id) : undefined
      if (ids?.some(id => !roster().some(a => a.id === id)))
        throw Error('原协作成员已变化，请重新核对。')
      if (desktop && groupIds && JSON.stringify(groupIds) !== JSON.stringify(ids))
        throw Error('已选择其他协作成员，请先处理当前草稿。')
      if (desktop && ids?.length)
        next = task.parts.map(p=>'@'+displayName(p.agent)).join(' ')+' '+next
      if (next.length > 7600) throw Error('成果过长，请手动选择复核内容。')
      groupIds = desktop ? undefined : ids
      originalBriefs.clear()
      updateStage()
    }
    input.value = next
    syncInput()
    if (to === all) shareDraft(input.value)
    thread?.draft()
    input.focus()
  }
  function draftKey(source: unknown) {
    return source === 'broadcast' ? broadcastId : source === 'self' ? roster().find(p=>p.mine)?.id : undefined
  }
  function draftText(source:unknown) {
    const key = draftKey(source)
    return key ? messages.get(key) ?? '' : input.value
  }
  async function act(data: Action, next: View, bottom = false) {
    if (busy) return
    busy = true
    const life = generation
    const target = to
    const source = data.action === 'plan' ? data.source : draft?.source
    const key = draftKey(source)
    const original = draftText(source)
    if (quick) quick.render()
    else node<HTMLButtonElement>('send').disabled = true
    for (const b of panel.querySelectorAll<HTMLButtonElement>('button:not(.close),textarea,input')) b.disabled = true
    if (data.action === 'suggest') {
      const button = panel.querySelector('[data-act=suggest]')
      if (button) button.textContent = '正在拟分工…'
    }
    thread?.draw()
    try {
      const result = await call(data)
      if (result.plan && (original !== draftText(source) || target !== to || (key && quick?.peer?.id !== key))) return
      if (result.plan) {
        draft = result.plan
        for (const { agent } of draft.parts) agent.name = state?.agents.find(a => a.id === agent.id)?.name ?? agent.name
        if (draft.target === all && !desktop) {
          const nextIds = draft.subset ? draft.parts.map((p) => p.agent.id) : undefined
          if (reselect || JSON.stringify(groupIds) !== JSON.stringify(nextIds)) {
            for (const [key, saved] of originalBriefs) if (!saved.manual) originalBriefs.delete(key)
            reselect = false
            groupIds = nextIds
            syncInput()
            updateStage()
          }
          picking = undefined
        }
        if (draft.mode !== 'same')
          for (const p of draft.parts) {
            const key = draft.text + '\n' + p.agent.id
            const saved = originalBriefs.get(key)
            if (saved) {
              const prefix = p.brief.match(/^分工 \d+\/\d+ · /)?.[0]
              p.brief = prefix ? saved.text.replace(/^分工 \d+\/\d+ · /, prefix) : saved.text
            }
          }
      } else if (result.suggestions) {
        if (!draft || draft.id !== data.id || view !== 'preview') return
        const plan = draft
        plan.parts.forEach((p, i) => {
          p.brief = result.suggestions![i]
          originalBriefs.set(plan.text + '\n' + p.agent.id, { text: p.brief, manual: false })
        })
      } else apply(result)
      if (data.action === 'send') {
        originalBriefs.clear()
        if (key) quick?.submitted(key,original)
        if (!key && target === to && input.value === original) {
          input.value = ''
          if (target === all && groupIds) {
            groupIds = undefined
            reselect = false
            updateStage()
          }
          syncInput()
        }
        if (!key && messages.get(target) === original) messages.delete(target)
        if (!key && target === all) shareDraft(teamDraft())
      }
      if (data.action === 'send' && (data.approveMeeting === true || (desktop && target === all)) && target === to) {
        close()
        input.blur()
        return
      }
      if (target === to && (view !== 'closed' || data.action === 'plan')) display(next, bottom)
    } catch (e) {
      if (life !== generation && state) return
      error = e instanceof Error ? e.message : '暂时无法连接 EWork。'
      if (view === 'closed') {
        view = 'chat'
        desktop?.showPane()
      }
      if (!picking && !draft && view === 'preview') view = 'chat'
      draw()
      if (!session && hosted) connect()
    } finally {
      if (life === generation) {
        for (const b of panel.querySelectorAll<HTMLButtonElement>('button:disabled,textarea:disabled,input:disabled'))
          b.disabled = false
        if (picking) showSelection(panel)
        busy = false
        updateComposer()
        thread?.draw()
      }
    }
  }
  async function prepare(
    mode = desktop ? 'auto' : input.value.trim().length > 7000 ? 'split' : 'meeting',
    auto = true,
    members = groupIds,
    source: Task['source'] = desktop ? (draft?.source ?? 'team') : undefined,
  ) {
    if (!state) {
      connect()
      return
    }
    const content = draftText(source)
    if (!content.trim()) {
      display('chat', true)
      input.focus()
      return
    }
    if (!desktop && to === all && reselect && members === groupIds) {
      picking = new Set(
        roster()
          .filter((a) => groupIds?.includes(a.id))
          .map((a) => a.id),
      )
      draft = undefined
      view = 'preview'
      error = '组织名单已更新，请核对协作成员。'
      draw()
      return
    }
    await act(
      {
        action: 'plan',
        target: to,
        source,
        members: desktop ? mentions(content,roster()).ids : to === all ? members : undefined,
        mode,
        text: content,
        auto,
        version: state.version,
      },
      'preview',
    )
  }
  panel.addEventListener(
    'input',
    (e) => {
      if (e.target instanceof HTMLInputElement && e.target.id === 'search') filterMembers(panel, e.target.value)
      if (e.target instanceof HTMLInputElement && e.target.dataset.candidate && picking) {
        if (e.target.checked) picking.add(e.target.dataset.candidate)
        else picking.delete(e.target.dataset.candidate)
        showSelection(panel)
      }
      if (e.target instanceof HTMLInputElement && e.target.id === 'help' && draft) draft.help = e.target.checked
      if (e.target instanceof HTMLInputElement && e.target.id === 'auto' && draft) draft.auto = e.target.checked
      if (e.target instanceof HTMLTextAreaElement && draft) {
        const el = e.target
        const part = draft.parts.find((p) => p.id === el.dataset.part)
        if (part) {
          part.brief = el.value
          originalBriefs.set(draft.text + '\n' + part.agent.id, { text: el.value, manual: true })
        }
      }
    },
    { signal },
  )
  panel.addEventListener(
    'click',
    async (e) => {
      const button = (e.target as HTMLElement).closest('button')
      if (!button) return
      const { peer, act: action, summary, review, copy, retry, job } = button.dataset
      if (button.dataset.meeting) {
        close()
        openRoom(button.dataset.meeting)
        return
      }
      if (button.dataset.handoff) {
        const task = state?.jobs.find((j) => j.id === job)
        if (!task) return
        try { forward(task, button.dataset.handoff) }
        catch (e) {
          error = e instanceof Error ? e.message : '无法起草复核。'
          draw()
        }
        return
      }
      if (button.dataset.advance) {
        const task = state?.jobs.find((j) => j.id === button.dataset.advance)
        if (task?.mayAdvance && state) return act({ ...control(task, 'advance'), version: state.version }, 'chat')
        return
      }
      if (peer) return select(peer)
      if (button.dataset.stop) {
        const task = state?.jobs.find((j) => j.id === button.dataset.stop)
        if (task && !task.stopped) return act(control(task, 'stop'), 'chat')
        return
      }
      if (retry) return act({ action: 'retry', id: job, part: retry }, 'chat')
      if (summary) {
        const task = state?.jobs.find((j) => j.id === summary)
        if (task) return act(control(task, 'summarize'), 'chat')
        return
      }
      if (review || copy) {
        const task = state?.jobs.find((j) => j.id === (review || copy))
        if (!task?.summary) return
        if (copy) {
          try {
            await navigator.clipboard.writeText(task.summary)
            button.textContent = '已复制'
          } catch {
            button.textContent = '请选中成果复制'
          }
        } else {
          try { reviewDraft(task) }
          catch (e) {
            error = e instanceof Error ? e.message : '无法起草复核。'
            draw()
          }
        }
        return
      }
      switch (action) {
        case 'close':
          close()
          break
        case 'login':
          connect()
          break
        case 'reply':
          if (quick && chosen()) {
            quick.choose(to)
            updateStage()
            quick.focus()
          }
          break
        case 'all':
          select(all)
          break
        case 'list':
          if (!desktop) display('list')
          break
        case 'refresh':
          await act({ action: 'refresh' }, 'list')
          break
        case 'prev':
        case 'next': {
          const floors = occupiedFloors(roster())
          const n = floors.length
          floor = floors[(floors.indexOf(floor) + (action === 'next' ? 1 : -1) + n) % n] ?? 1
          if (to !== all) {
            if (!quick) {
              messages.set(to, input.value)
              input.value = messages.get(all) ?? ''
            }
            to = all
            syncInput()
          }
          updateStage()
          display('list')
          break
        }
        case 'logout':
          try {
            await call({ action: 'logout' })
          } finally {
            reset()
          }
          break
        case 'pick':
          if (!desktop && draft?.target === all) {
            picking = new Set(draft.parts.map((p) => p.agent.id))
            display('preview')
          }
          break
        case 'toggle-pick':
          if (picking) {
            const visible = panel.querySelectorAll<HTMLInputElement>('.member:not([hidden]) [data-candidate]')
            const pick = Array.from(visible).some(el => !el.checked)
            for (const field of visible) {
              field.checked = pick
              if (pick) picking.add(field.dataset.candidate!)
              else picking.delete(field.dataset.candidate!)
            }
            showSelection(panel)
            thread?.draw()
          }
          break
        case 'cancel-pick':
          picking = undefined
          if (draft) display('preview')
          else close()
          break
        case 'use-pick':
          if (!desktop && picking && picking.size >= 2) {
            const ids = roster()
              .filter((a) => picking!.has(a.id))
              .map((a) => a.id)
            if (desktop && !draft && !reselect) {
              groupIds = ids.length < roster().length ? ids : undefined
              originalBriefs.clear()
              syncInput()
              close()
              updateStage()
              thread?.focus()
            } else if (
              draft &&
              draft.parts.length === ids.length &&
              draft.parts.every((p, i) => p.agent.id === ids[i])
            ) {
              picking = undefined
              display('preview')
            } else await prepare(draft?.mode, draft?.auto, ids)
          }
          break
        case 'notice':
        case 'meeting':
        case 'split':
        case 'same':
          if (draft?.mode !== action) {
            const fromChat = desktop && draft?.mode === 'same' && draft.intent === 'mention'
            await prepare(action, fromChat || draft?.parts.length === 1 ? true : draft?.auto)
          }
          break
        case 'edit':
          if (quick && draftKey(draft?.source)) {
            const key = draftKey(draft?.source)!
            close()
            locate(key)
          } else if (desktop) {
            openChat(true)
            thread?.focus()
          } else {
            close()
            input.focus()
          }
          break
        case 'suggest':
          if (draft) await act({ action: 'suggest', id: draft.id }, 'preview')
          break
        case 'confirm':
          if (draft && !picking) {
            if (draft.text !== draftText(draft.source).trim() || (draftKey(draft.source) && draftKey(draft.source) !== quick?.peer?.id)) {
              error = '草稿或对话对象已变化，请返回修改后再发送。'
              draw()
              return
            }
            const briefs = ['split','meeting'].includes(draft.mode) ? draft.parts.map((p) => ({ id: p.id, text: p.brief })) : undefined
            if (briefs?.some((item) => !item.text.trim())) {
              error = '分工不能为空，或改为同题征询。'
              draw()
              return
            }
            await act(
              {
                action: 'send',
                id: draft.id,
                allowHelp: draft.intent === 'delegate' && draft.help === true,
                members: (draft.source || draft.subset) ? draft.parts.map((p) => p.agent.id) : undefined,
                briefs,
                auto: draft.auto,
                approveMeeting: draft.mode === 'meeting',
              },
              'chat',
              true,
            )
          }
          break
      }
    },
    { signal },
  )
  node('dismiss').addEventListener('click', () => account.close(), { signal })
  account.addEventListener('close', () => login.reset(), { signal })
  login.addEventListener(
    'submit',
    async (e) => {
      e.preventDefault()
      const data = new FormData(login)
      const btn = node<HTMLButtonElement>('login')
      if (btn.disabled) return
      btn.disabled = true
      btn.textContent = '正在连接…'
      node('problem').hidden = true
      const pending = call({
        action: 'login', venue,
        username: data.get('username'),
        password: data.get('password'),
      })
      login.querySelector<HTMLInputElement>('[type=password]')!.value = ''
      data.delete('password')
      try {
        apply(await pending)
        account.close()
        close()
        if (!state?.agents.length) display('list')
        else if (input.value.trim()) display('chat')
      } catch (error) {
        node('problem').textContent = error instanceof Error ? error.message : '连接失败。'
        node('problem').hidden = false
      } finally {
        btn.disabled = false
        btn.textContent = '登录'
      }
    },
    { signal },
  )
  if (!quick)
    node('send').addEventListener(
      'click',
      (e) => {
        e.preventDefault()
        if (!busy && view !== 'preview') void prepare()
      },
      { signal },
    )
  recipient.addEventListener(
    'click',
    () => {
      if (quick && state) return picker?.toggle(state.agents, quick.peer?.id, messages, floor, state.area?.name)
      if (!state) return connect()
      if (!panel.hidden && view === 'list') close()
      else display('list')
    },
    { signal },
  )
  input.addEventListener(
    'input',
    () => {
      originalBriefs.clear()
      syncInput()
      thread?.draft()
      if (view === 'preview') {
        if (desktop) openChat()
        else close()
      }
      if (to === all) shareDraft(input.value)
    },
    { signal },
  )
  input.addEventListener(
    'focus',
    () => {
      if (view === 'closed' && !teamHome() && state?.jobs.some((j) => j.target === to)) display('chat', true)
    },
    { signal },
  )
  input.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault()
        if (view !== 'preview') void prepare()
      }
    },
    { signal },
  )
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!desktop && !account.open && !dock.contains(e.target as Node) && !busy) close()
    },
    { signal },
  )
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || account.open || e.isComposing) return
      if (!panel.hidden || dock.contains(document.activeElement)) {
        e.preventDefault()
        quick?.dismiss()
        close()
        input.blur()
        if (quick) updateStage()
      }
    },
    { signal },
  )
  async function setPresence(next: Venue, revision: number) {
    try {
      const result = await call({ action: 'set-presence', venue: next, revision })
      apply(result)
      if (view !== 'closed') draw()
      if (result.presence?.venue !== next) throw Error('分身位置已在其他设备上更新。')
    } catch (err) {
      await sync(true)
      throw err
    }
  }
  let entering = false
  async function sync(refresh = false) {
    if (!session || !hosted || refreshing || entering || busy || document.hidden) return
    const life = generation
    refreshing = true
    try {
      const result = await call(refresh ? { action: 'refresh', venue } : { action: 'status', changed: state?.changed })
      if (!result.unchanged) {
        const version = state?.version
        apply(result)
        if (view === 'chat' || (view === 'list' && version !== state?.version)) draw()
        if (view === 'preview' && !draft && !picking) {
          error = '组织已更新，请核对接收人。'
          view = 'chat'
          draw()
        }
      }
    } catch (e) {
      if (!signal.aborted && life === generation) {
        error = e instanceof Error ? e.message : '连接失败。'
        if (view !== 'closed') draw()
      }
    } finally {
      if (life === generation) refreshing = false
    }
  }
  let connecting: Promise<void> | undefined
  async function enterVenue(next: Venue) {
    if (connecting) await connecting
    if (state?.area && session) {
      // The old scene remains on screen until its replacement has a valid
      // roster. A failed load must never reveal the previous venue's cast.
      entering = true
      try {
        const result = await call({ action:'refresh', venue:next })
        if (!result.agents || result.area?.venue !== next) throw Error('场景名单未更新。')
        apply(result)
        if (view === 'preview' && !draft && !picking) view = 'chat'
        if (view !== 'closed') draw()
      } finally {
        entering = false
      }
    }
    venue = next
  }
  updateStage()
  if (desktop) {
    // An edit from the native dialog only needs a local status read. Keep
    // the active task, unsent notes and current camera in this document.
    window.addEventListener('odyssey:office-voice', (event) => {
      const line = (event as CustomEvent<Speech | null>).detail
      if (line && !state?.agents.some(p=>p.id===line.id)) return
      speaking = line ?? undefined
      updateStage()
    }, { signal })
    node('quick-reply').addEventListener('click',event=>{
      if (!speaking) return
      event.stopImmediatePropagation()
      if (view === 'preview' || busy) return
      if (speaking.peer) {
        to = speaking.peer
        display('chat',true)
      } else {
        close()
        desktop?.showPane()
      }
    },{capture:true,signal})
    window.addEventListener('odyssey:office-profile', () => void sync(), { signal })
    window.addEventListener('odyssey:office-session', () => {
      // Keep the WebGL canvas and camera. Invalidate old async continuations
      // before the new conversation and its local drafts become interactive.
      reset()
      connecting = attach()
    }, { signal })
    connecting = attach()
  } else if (session) connecting = sync(true)
  else if (location.hash === '#connect') connect()
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state?.presence) void sync(true)
  }, { signal })
  let rounds = 0
  const timer = window.setInterval(() => {
    rounds++
    const working = state?.elsewhere?.length || state?.jobs.some((j) => !done(j))
    const refresh = rounds % (state?.presence ? 10 : 60) === 0
    if (working || refresh || rounds % 6 === 0) void sync(refresh)
  }, 1500)
  signal.addEventListener('abort', () => clearInterval(timer), { once: true })
  return {
    thread,
    close,
    attach,
    enterVenue,
    setPresence,
    revise(id: string, part?: string) {
      const task = state?.jobs.find(j => j.id === id && j.target === all)
      if (!task || busy || view !== 'closed') throw Error('任务已切换，请核对后再试。')
      if (part) forward(task, part)
      else reviewDraft(task)
    },
    async manage(change: MeetingControl) {
      const task = state?.jobs.find((j) => j.id === change.id && j.target === all)
      if (
        !state ||
        !task ||
        task.stopped ||
        !['advance', 'summarize', 'retry', 'stop', 'resume'].includes(change.action) ||
        change.revision !== (task.interventions?.length ?? 0) ||
        task.round !== change.round
      )
        throw Error('会议进度已变化，请核对后再试。')
      const { action, id, revision, part, round, received, reviewId } = change
      const result = await call({
        action,
        id,
        version: state.version,
        revision,
        part,
        round,
        received,
        reviewId,
      })
      apply(result)
      if (view === 'chat') draw()
    },
    async feedback(change: Feedback) {
      if (!state) throw Error('请先连接 EWork。')
      const result = await call({
        action: 'feedback',
        version: state.version,
        id: change.id,
        request: change.request,
        revision: change.revision,
        text: change.text,
        edits: change.edits,
        approveMeeting: true,
      })
      apply(result)
      if (view === 'chat') draw()
    },
    async propose(text: string) {
      if (!state || busy) throw Error('请稍后重试。')
      if (teamDraft().trim() !== text.trim()) throw Error('任务草稿已更新，请核对后再预览。')
      if (to !== all) select(all)
      await prepare()
    },
    teamDraft,
    setTeamDraft(value: string) {
      if (
        !state ||
        view !== 'closed' ||
        typeof value !== 'string' ||
        value.length > input.maxLength ||
        teamDraft() === value
      )
        return
      if (to === all) {
        originalBriefs.clear()
        input.value = value
        syncInput()
      } else messages.set(all, value)
    },
    locate,
    showOwner(): string | undefined {
      if (!state) return
      const index = state.agents.findIndex((p) => p.mine)
      if (index < 0) {
        const placement = state.presence
        if (!placement) return
        if (!placement.allowed.includes(venue))
          return `「${venueNames[venue]}」暂未开放给你的分身，请核对主智能体设置或联系管理员。`
        if (placement.venue !== venue) return `请点顶部「分身」定位图标，选择「${venueNames[venue]}」后再入座。`
        return '当前未找到你的分身，请重新进入场景。'
      }
      floor = floorOf(state.agents, index)
      updateStage()
    },
    showTeam() {
      select(all, true)
    },
    readMeeting(id: string) {
      if (state?.jobs.filter((j) => j.target === all).at(-1)?.id === id) {
        unread.delete(all)
        updateComposer()
      }
    },
    hover(person: Identity | undefined, x: number, y: number, room = false) {
      if (
        (!room && (!person?.name || (quick?.selection === person.id && !node('quick-reply').hidden))) ||
        account.open ||
        (!desktop && view !== 'closed')
      ) {
        hint.hidden = true
        return
      }
      hint.textContent =
        room || !person ? meetingZone() + ' · 点击查看' : displayName(person)
      hint.hidden = false
      hint.style.left = Math.max(6, Math.min(innerWidth - hint.offsetWidth - 6, x + 13)) + 'px'
      hint.style.top = Math.max(6, y - 42) + 'px'
    },
    choose(person: Identity) {
      hint.hidden = true
      if (quick && state) locate(person.id)
      else select(person.id)
    },
  }
}
