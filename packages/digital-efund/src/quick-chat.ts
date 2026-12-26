import { broadcastId, memberName, mentions } from '../tools/address.mjs'
import { Mentions } from './mentions'
import { desktop, focusControl } from './desktop'
import type { Identity } from './identity'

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
type Office = { agents: Identity[]; version: string }

// Both composers share one draft. Only addresses visible in that draft can
// direct a reply or delegate a task. The speaker always remains the owner.
export class QuickChat {
  private field = document.getElementById('message') as HTMLTextAreaElement
  private send = document.getElementById('send') as HTMLButtonElement
  private notice = document.getElementById('quick-notice')!
  private mentions: Mentions
  private bound = ''
  private posting?: symbol
  private failure = ''
  private lastStatus = ''
  private engaged = false
  private selected?: string
  constructor(
    private office: () => Office | undefined,
    private drafts: Map<string, string>,
    private publish: () => void,
    private composerState: () => 'ready' | 'busy' | 'review',
    private preview: () => Promise<void>,
    signal: AbortSignal,
  ) {
    this.mentions = new Mentions(signal,true)
    this.field.addEventListener('input', () => {
      if (!this.key) return
      this.save(broadcastId, this.field.value)
      this.failure = ''
      const previous = this.selection
      this.render()
      if (previous !== this.selection) this.publish()
    }, {signal})
    this.field.addEventListener('focus', () => {
      if (!this.key || this.engaged) return
      this.engaged = true
      this.publish()
    }, {signal})
    this.field.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.repeat || e.isComposing || e.keyCode === 229 || e.shiftKey) return
      e.preventDefault()
      void this.submit()
    }, {signal})
    this.send.addEventListener('click', () => void this.submit(), {signal})
  }

  get key() {
    return this.office()?.agents.some(p => p.mine) ? broadcastId : undefined
  }
  get selection() {
    return this.engaged ? this.selected : undefined
  }
  reset() {
    this.lastStatus = ''
    this.bound = ''
    this.engaged = false
    this.selected = undefined
    this.field.value = ''
    this.mentions.hide()
    this.notice.replaceChildren()
    this.notice.hidden = true
    this.posting = undefined
    this.failure = ''
  }
  private save(id: string, text: string) {
    if (text) this.drafts.set(id, text)
    else this.drafts.delete(id)
    desktop?.remember?.(id, text)
  }
  // A character click is a shortcut for an explicit @. Keep existing prose,
  // names and the selection intact. Repeated clicks must not add duplicates.
  address(id: string, draft?: string) {
    if (!this.key || this.composerState() === 'busy') return
    this.mentions.hide()
    if (id === broadcastId) return
    const people = this.office()!.agents
    const person = people.find(a => a.id === id)
    if (!person) return
    const current = this.field.value
    if (draft !== undefined && current.trim()) return this.problem('请先处理输入框中的草稿。')
    if (mentions(current, people).ids.includes(id)) return
    const token = '@' + memberName(person, people) + ' '
    const text = /[@＠]$/u.test(current) ? current.slice(0,-1) + token : token + (draft ?? current)
    if (text.length > this.field.maxLength) return this.problem('消息过长，请缩短后再提及分身。')
    this.field.value = text
    this.field.dispatchEvent(new Event('input', {bubbles:true}))
  }
  problem(message: string) {
    this.failure = message
    this.render()
  }
  submitted(id: string, original: string) {
    if (id !== broadcastId || this.drafts.get(id) !== original) return
    this.save(id, '')
    this.field.value = ''
    this.mentions.hide()
    this.failure = ''
    this.render()
  }
  focus() {
    if (this.key) focusControl(this.field)
  }
  editGroup(text: string, submit: boolean) {
    if (!this.key || text.length > this.field.maxLength || this.composerState() === 'busy') return
    if (submit && (this.drafts.get(broadcastId) ?? '') !== text) return
    if (text) this.drafts.set(broadcastId, text)
    else this.drafts.delete(broadcastId)
    this.failure = ''
    this.mentions.hide()
    if (this.field.value !== text) this.field.value = text
    this.render()
    if (submit) void this.submit(false)
  }
  dismiss() {
    this.engaged = false
    this.mentions.hide()
    this.field.blur()
  }

  render() {
    const office = this.office()
    const author = office?.agents.find(p => p.mine)
    const state = this.composerState()
    const version = office?.version ?? ''
    const status = JSON.stringify([version, state, this.failure])
    if (status !== this.lastStatus) {
      this.lastStatus = status
      desktop?.groupStatus?.({version, phase:state, error:this.failure || undefined})
    }
    if (this.bound !== (author?.id ?? '')) {
      this.bound = author?.id ?? ''
      this.field.value = author ? this.drafts.get(broadcastId) ?? '' : ''
      this.engaged = false
    }
    this.mentions.bind(office && author ? office.agents : [])
    this.field.readOnly = !author
    this.selected = undefined
    this.notice.hidden = true
    this.send.toggleAttribute('data-review', state === 'review')
    if (!author || !office) {
      this.send.removeAttribute('aria-busy')
      this.send.title = ''
      this.send.disabled = true
      this.field.removeAttribute('title')
      this.field.placeholder = !office ? '连接主智能体后可以聊天' : '你的分身不在当前场景'
      this.field.setAttribute('aria-label',this.field.placeholder)
      this.send.setAttribute('aria-label','发送消息')
      if (this.failure) this.showProblem(this.failure)
      return
    }
    const {ids,body,error} = mentions(this.field.value,office.agents)
    this.selected = ids.length === 1 ? ids[0] : undefined
    const privateTask = ids.includes(author.id)
    this.field.placeholder = '和大家说点什么…'
    this.field.setAttribute('aria-label','以我的数字分身发言')
    this.field.title = privateTask ? '只交给你的分身，原指令不朗读' : '输入 @ 指定回应的分身'
    const busy = state === 'busy' || !!this.posting
    this.send.disabled = state === 'review' ? false : busy || !!error || !body.trim()
    this.send.setAttribute('aria-busy',String(state === 'busy'))
    this.send.title = state === 'review' ? '核对后发送' : busy ? '正在处理，请稍候' :
      this.failure || error || (privateTask ? '核对私下委派' : ids.length ? '请指定成员回应' : '发送消息')
    this.send.setAttribute('aria-label',this.send.title)
    if (this.failure) this.showProblem(this.failure)
    else if (error && !/[@＠]\s*$/u.test(this.field.value) && !this.mentions.visible) this.showProblem(error)
    else if (this.selected && !body && state === 'ready') this.offerDraft(this.selected)
  }
  private showProblem(message: string) {
    this.notice.textContent = message
    this.notice.hidden = false
  }
  // Existing private drafts stay private until the owner explicitly imports
  // one into an otherwise empty addressed message. Never send on import.
  private offerDraft(id: string) {
    const old = this.drafts.get(id)
    if (!old?.trim()) return
    const before = this.field.value
    if (before.length + old.length + 1 > this.field.maxLength) return
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = '带入草稿'
    button.onclick = () => {
      if (this.field.value !== before || this.drafts.get(id) !== old || this.composerState() !== 'ready') return
      this.field.value = before.trimEnd() + ' ' + old
      this.field.dispatchEvent(new Event('input', {bubbles:true}))
      this.save(id, '')
      this.focus()
    }
    this.notice.replaceChildren('有一条私聊草稿，可带入当前对话后再确认发送。', button)
    this.notice.hidden = false
  }

  private async submit(focus = true) {
    const state = this.composerState()
    if (state === 'review') {
      const button = document.querySelector<HTMLButtonElement>('#panel [data-act="confirm"]')
      if (button) focusControl(button)
      else desktop?.showPane()
      return
    }
    if (state === 'busy' || !this.key || this.send.disabled || this.posting || !this.field.value.trim()) return
    const ticket = Symbol()
    this.posting = ticket
    this.failure = ''
    this.engaged = true
    this.publish()
    if (focus) this.focus()
    this.mentions.hide()
    try {
      await this.preview()
    } catch (err) {
      if (this.posting === ticket) this.failure = err instanceof Error ? err.message : '发送失败，请重试。'
    } finally {
      if (this.posting === ticket) {
        this.posting = undefined
        this.publish()
      }
    }
  }
}
