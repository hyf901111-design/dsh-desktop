import { broadcastId, mentions } from '../tools/address.mjs'
import { Mentions } from './mentions'
import { active, inDebate, labels, type Task } from './collaboration'
import { desktop, focusControl } from './desktop'
import type { Identity } from './identity'
import { portrait } from './portraits'

export type Speech = {
  id: string
  name: string
  turn: string
  kind: 'hello' | 'waiting' | 'reply' | 'notice' | 'spoken'
  live?: boolean
  meeting?: boolean
  peer?: string
  words: string
}
const broadcast: Identity = {id:broadcastId,name:'',owner:'',mine:false,character:''}
type Office = { agents: Identity[]; jobs: Task[]; version: string; elsewhere?: string[] }

// One scene composer keeps separate, local drafts for each recipient.
export class QuickChat {
  private field = document.getElementById('message') as HTMLTextAreaElement
  private send = document.getElementById('send') as HTMLButtonElement
  private recipient = document.getElementById('recipient') as HTMLButtonElement
  private notice = document.getElementById('quick-notice')!
  private chosen?: string
  private mentions: Mentions
  private faceKey = ''
  private bound = ''
  private engaged = false
  private turn = 0
  private blocked = false
  private posting = new Map<string, symbol>()
  private problems = new Map<string, string>()
  private spoken?: Speech
  private lastStatus = ''
  constructor(
    private office: () => Office | undefined,
    private drafts: Map<string, string>,
    private name: (person: Identity) => string,
    private publish: () => void,
    private composerState: () => 'ready' | 'busy' | 'review',
    private post: (id: string, text: string, version: string, valid: () => boolean) => Promise<void>,
    private preview: (source:'broadcast'|'self') => Promise<void>,
    private history: (id: string) => void,
    signal: AbortSignal,
  ) {
    this.mentions = new Mentions(signal,true)
    this.field.addEventListener(
      'input',
      () => {
        const agent = this.peer
        if (!agent) return
        this.save(agent.id, this.field.value)
        this.problems.delete(agent.id)
        this.render()
      },
      { signal },
    )
    this.field.addEventListener(
      'focus',
      () => {
        if (!this.peer || this.engaged) return
        this.engaged = true
        this.turn++
        this.publish()
      },
      { signal },
    )
    this.field.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Enter' || e.repeat || e.isComposing || e.keyCode === 229 || e.shiftKey) return
        e.preventDefault()
        void this.submit()
      },
      { signal },
    )
    this.send.addEventListener('click', () => void this.submit(), { signal })
    document.getElementById('quick-reply')!.addEventListener(
      'click',
      () => {
        if (this.speech) this.history(this.speech.id)
      },
      { signal },
    )
  }

  get peer() {
    const agents = this.office()?.agents
    if (agents?.some(p=>p.mine) && (!this.chosen || this.chosen === broadcastId)) return broadcast
    return agents?.find(p=>p.id === this.chosen)
  }
  get selection() {
    return this.engaged && this.peer !== broadcast ? this.peer?.id : undefined
  }
  get speech() {
    return this.engaged ? this.spoken : undefined
  }
  reset() {
    this.lastStatus = ''
    this.chosen = undefined
    this.bound = ''
    this.engaged = false
    this.spoken = undefined
    this.field.value = ''
    this.posting.clear()
    this.problems.clear()
  }
  private save(id: string, text: string) {
    if (text) this.drafts.set(id, text)
    else this.drafts.delete(id)
    desktop?.remember?.(id, text)
  }
  choose(id: string, draft?: string) {
    const agent = this.office()?.agents.find((a) => a.id === id)
    if (id !== broadcastId && !agent) return
    this.mentions.hide()
    if (agent?.mine && draft !== undefined) draft = '@自己 ' + draft
    if (draft !== undefined) this.save(id, draft)
    this.chosen = agent?.mine && !this.drafts.get(id) ? broadcastId : id
    this.engaged = true
    this.turn++
    this.bound = ''
  }
  problem(message: string) {
    if (this.peer) this.problems.set(this.peer.id, message)
    else {
      this.notice.textContent = message
      this.notice.hidden = false
    }
  }
  submitted(id: string, original: string) {
    if (this.drafts.get(id) !== original) return
    this.save(id, '')
    if (this.bound === id) {
      this.field.value = this.peer?.mine ? '@自己 ' : ''
      this.mentions.hide()
    }
    this.problems.delete(id)
    this.render()
  }
  focus() {
    focusControl(this.field)
  }
  // The group editor shares only the public draft. Clicking a figure keeps
  // its own draft isolated, even while the group text changes on the right.
  editGroup(text: string, submit: boolean) {
    if (text.length > this.field.maxLength || this.composerState() === 'busy') return
    if (submit && (this.drafts.get(broadcastId) ?? '') !== text) return
    if (text) this.drafts.set(broadcastId, text)
    else this.drafts.delete(broadcastId)
    this.problems.delete(broadcastId)
    if (submit && this.peer !== broadcast) this.choose(broadcastId)
    if (this.peer === broadcast) {
      this.mentions.hide()
      this.field.value = text
    }
    this.render()
    if (submit) void this.submit(false)
  }
  dismiss() {
    this.engaged = false
    this.mentions.hide()
    this.field.blur()
  }

  render() {
    this.renderRecipient()
    const state = this.composerState()
    const version = this.office()?.version ?? ''
    const error = this.problems.get(broadcastId)
    const status = JSON.stringify([version, state, error])
    if (status !== this.lastStatus) {
      this.lastStatus = status
      desktop?.groupStatus?.({ version, phase: state, error })
    }
    this.send.toggleAttribute('data-review', state === 'review')
    if (state === 'ready' || !this.peer) return
    // There is only one plan per conversation. Keep the draft editable
    // and give the user a way back when the confirmation pane is hidden.
    this.send.disabled = state === 'busy'
    this.send.setAttribute('aria-busy', String(state === 'busy'))
    this.send.title = state === 'review' ? '核对后发送' : '正在处理，请稍候'
    this.send.setAttribute('aria-label', this.send.title)
  }

  private renderRecipient() {
    const office = this.office()
    const agent = this.peer
    const target = agent?.id ?? ''
    if (this.bound !== target) {
      this.bound = target
      const saved = this.drafts.get(target) ?? ''
      this.field.value = agent?.mine && !mentions(saved, office?.agents ?? []).ids.includes(target)
        ? '@自己 ' + saved : saved
      if (agent?.mine && saved && saved !== this.field.value) this.save(target,this.field.value)
      if (!agent) this.engaged = false
    }
    this.mentions.bind(office && (agent === broadcast || agent?.mine) ? office.agents : [])
    this.spoken = undefined
    this.field.readOnly = !agent
    this.notice.hidden = true
    if (!agent || !office) {
      this.recipient.removeAttribute('data-working')
      this.send.removeAttribute('aria-busy')
      this.send.title = '选择主智能体后可以发送'
      this.send.disabled = true
      document.getElementById('who')!.textContent = '选角色'
      document.getElementById('portraits')!.replaceChildren()
      this.faceKey = ''
      this.recipient.title = '选择主智能体'
      this.recipient.setAttribute('aria-label', this.recipient.title)
      this.field.removeAttribute('title')
      this.field.placeholder = !office ? '连接主智能体后可以聊天' : office.agents.length ? '点一个角色聊聊…' : '这里暂时没有可联系的分身'
      this.field.setAttribute('aria-label', this.field.placeholder)
      this.send.setAttribute('aria-label', '发送消息')
      return
    }
    const identity = agent === broadcast ? office.agents.find(p=>p.mine)! : agent
    const name = agent.mine ? '委派' : this.name(identity)
    const owner = agent.mine ? '我的主智能体' : agent.owner + '的主智能体'
    const scope = agent.mine ? '使用你的模型额度' : agent.owner + '也能查看消息，使用你的模型额度'
    const part = office.jobs.filter((j) => j.target === target).at(-1)?.parts[0]
    const waiting = this.posting.has(target) || !!(part && active(part))
    const elsewhere = office.elsewhere?.includes(target)
    this.blocked = !!elsewhere || office.jobs.some(
      (j) => !j.paused && j.target === '*' && j.parts.some((p) => p.agent.id === target && (inDebate(j) || active(p))),
    )
    this.recipient.title = owner + ' · 切换对话对象'
    this.recipient.setAttribute('aria-label',name + ' · 切换对话对象')
    this.recipient.toggleAttribute('data-working', waiting)
    document.getElementById('who')!.textContent = name
    const face = document.getElementById('portraits')!
    const faceKey = JSON.stringify(identity)
    if (this.faceKey !== faceKey) {
      this.faceKey = faceKey
      face.innerHTML = portrait(identity)
    }
    if (agent === broadcast || agent.mine) {
      const {ids, body, error} = mentions(this.field.value,office.agents)
      const mine = office.agents.find(p=>p.mine)
      const privateTask = !!mine && ids.includes(mine.id)
      this.recipient.title = agent.mine ? '委派给自己的分身 · 切换对话对象' : '以' + name + '的身份和大家说话 · 切换对话对象'
      this.field.placeholder = agent.mine ? '给自己的分身安排任务…' : '和大家说点什么…'
      this.field.setAttribute('aria-label',agent.mine ? '委派给自己的分身' : '以我的数字分身发言')
      // The client owns the mute switch. Keep this hint true after a toggle,
      // on a reopened muted session and when no local voice is available.
      this.field.title = privateTask || agent.mine
        ? '只交给你的分身，原指令不朗读'
        : '开启朗读后，分身会依次读出你的发言和收到的回复'
      const choosing = !!error && /[@＠]\s*$/.test(this.field.value)
      this.send.disabled = this.posting.has(target) || choosing || !body.trim() || !!(agent.mine && !privateTask)
      this.send.setAttribute('aria-busy',String(this.posting.has(target)))
      this.send.title = this.problems.get(target) || (choosing ? '请选择要提及的分身' : error) || (agent.mine && !privateTask ? '请 @自己 安排任务'
        : privateTask ? '核对私下委派' : ids.length ? '请指定成员回应' : '以' + name + '的身份发言')
      this.send.setAttribute('aria-label',this.send.title)
      const problem = this.problems.get(target) || (agent.mine && !privateTask && this.field.value.trim() ? '请 @自己 委派任务，或选择「和大家说」。' : '')
      if (problem) {
        this.notice.textContent = problem
        this.notice.hidden = false
      }
      return
    }
    // A focused textarea can retain an old placeholder in the desktop
    // accessibility tree. Keep the recipient and privacy hint stable and
    // expose the transient wait on the send action and the speech bubble.
    this.field.placeholder = this.blocked
      ? elsewhere ? '其他会话协作中，可以先写下消息…' : '协作中，可以先写下消息…'
      : agent.mine
        ? '和我的主智能体聊聊…'
        : '发消息，' + agent.owner + '也可见'
    this.field.setAttribute('aria-label', '给' + name + '发消息')
    this.field.title = owner + ' · ' + scope
    this.send.disabled = waiting || this.blocked || !this.field.value.trim()
    this.send.setAttribute('aria-busy', String(waiting))
    this.send.setAttribute('aria-label', '发送给' + name)
    this.send.title = waiting
      ? '等待回复，可以先写下一条'
      : this.blocked
        ? '正在协作，稍后可发'
        : '发送给' + name + ' · ' + scope
    const error = this.problems.get(target)
    if (error) {
      this.notice.textContent = error
      this.notice.hidden = false
    }
    const turn = this.turn + '/' + (part?.id ?? '')
    const kind = waiting ? 'waiting' : part?.answer ? 'reply' : part ? 'notice' : 'hello'
    const words = waiting
      ? '等待回复'
      : part?.answer ||
        (part ? part.error || labels[part.status] : agent.mine ? '我的主智能体' : agent.owner + '可见')
    this.spoken = { id: target, name, turn, kind, words }
  }

  private async submit(focus = true) {
    const state = this.composerState()
    if (state === 'review') {
      const button = document.querySelector<HTMLButtonElement>('#panel [data-act="confirm"]')
      if (button) focusControl(button)
      else desktop?.showPane()
      return
    }
    if (state === 'busy') return
    const office = this.office()
    const id = this.peer?.id
    const original = this.field.value
    if (!office || !id || this.send.disabled || this.posting.has(id) || !original.trim()) return
    const ticket = Symbol()
    this.posting.set(id, ticket)
    this.problems.delete(id)
    this.engaged = true
    this.turn++
    this.publish()
    if (focus) this.focus()
    try {
      if (id === broadcastId || this.peer?.mine) {
        this.mentions.hide()
        await this.preview(id === broadcastId ? 'broadcast' : 'self')
        return
      }
      await this.post(
        id,
        original.trim(),
        office.version,
        () =>
          this.posting.get(id) === ticket &&
          this.office()?.version === office.version &&
          this.drafts.get(id) === original,
      )
      if (this.posting.get(id) === ticket && this.drafts.get(id) === original) {
        this.save(id, '')
        if (this.bound === id) this.field.value = ''
      }
    } catch (err) {
      if (this.posting.get(id) === ticket)
        this.problems.set(id, err instanceof Error ? err.message : '发送失败，请重试。')
    } finally {
      if (this.posting.get(id) === ticket) {
        this.posting.delete(id)
        this.publish()
      }
    }
  }
}
