import { active, inDebate, labels, type Task } from './collaboration'
import { desktop, focusControl } from './desktop'
import type { Identity } from './identity'
import { portrait } from './portraits'

export type Speech = {
  id: string
  name: string
  turn: string
  kind: 'hello' | 'waiting' | 'reply' | 'notice'
  words: string
}
type Office = { agents: Identity[]; jobs: Task[]; version: string; elsewhere?: string[] }

// Keep an actual input for the person in front of us, independent of any
// task, preview, or unfinished meeting reply in the other document.
export class QuickChat {
  private field = document.getElementById('message') as HTMLTextAreaElement
  private send = document.getElementById('send') as HTMLButtonElement
  private recipient = document.getElementById('recipient') as HTMLButtonElement
  private notice = document.getElementById('quick-notice')!
  private chosen?: string
  private faceKey = ''
  private bound = ''
  private engaged = false
  private turn = 0
  private blocked = false
  private posting = new Map<string, symbol>()
  private problems = new Map<string, string>()
  private spoken?: Speech
  constructor(
    private office: () => Office | undefined,
    private drafts: Map<string, string>,
    private name: (person: Identity) => string,
    private publish: () => void,
    private post: (id: string, text: string, version: string, valid: () => boolean) => Promise<void>,
    private history: (id: string) => void,
    signal: AbortSignal,
  ) {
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
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.shiftKey) return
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
    return this.office()?.agents.find((a) => (this.chosen === undefined ? a.mine : a.id === this.chosen))
  }
  get selection() {
    return this.engaged ? this.peer?.id : undefined
  }
  get speech() {
    return this.engaged ? this.spoken : undefined
  }
  reset() {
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
    if (!this.office()?.agents.some((a) => a.id === id)) return
    if (draft !== undefined) this.save(id, draft)
    this.chosen = id
    this.engaged = true
    this.turn++
    this.bound = ''
  }
  focus() {
    focusControl(this.field)
  }
  dismiss() {
    this.engaged = false
    this.field.blur()
  }

  render() {
    const office = this.office()
    const agent = this.peer
    const target = agent?.id ?? ''
    if (this.bound !== target) {
      this.bound = target
      this.field.value = this.drafts.get(target) ?? ''
      if (!agent) this.engaged = false
    }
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
      this.field.placeholder = office ? '点一个角色聊聊…' : '连接主智能体后可以聊天'
      this.field.setAttribute('aria-label', this.field.placeholder)
      this.send.setAttribute('aria-label', '发送消息')
      return
    }
    const name = this.name(agent)
    const owner = agent.mine ? '我的主智能体' : agent.owner + '的主智能体'
    const scope = agent.mine ? '使用你的模型额度' : agent.owner + '也能查看消息，使用你的模型额度'
    const part = office.jobs.filter((j) => j.target === target).at(-1)?.parts[0]
    const waiting = this.posting.has(target) || !!(part && active(part))
    const elsewhere = office.elsewhere?.includes(target)
    this.blocked = !!elsewhere || office.jobs.some(
      (j) => !j.paused && j.target === '*' && j.parts.some((p) => p.agent.id === target && (inDebate(j) || active(p))),
    )
    this.recipient.title = owner + ' · 切换角色'
    this.recipient.toggleAttribute('data-working', waiting)
    document.getElementById('who')!.textContent = name
    const face = document.getElementById('portraits')!
    const faceKey = JSON.stringify(agent)
    if (this.faceKey !== faceKey) {
      this.faceKey = faceKey
      face.innerHTML = portrait(agent)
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

  private async submit() {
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
    this.focus()
    try {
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
