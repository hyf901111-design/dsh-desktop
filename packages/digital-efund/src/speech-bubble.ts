import { Vector3 } from 'three'
import { placeName } from './venue-switch'
import type { OfficeCamera } from './visit'
import type { makeStaff } from './actors'
import type { Speech } from './quick-chat'
import type { MarkBounds } from './owner-mark'

type Staff = ReturnType<typeof makeStaff>
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// A live spoken turn temporarily takes precedence over the selected peer.
// Its lifetime is controlled by the host, not by the chat history.
export class SpeechBubble {
  private element = document.getElementById('quick-reply')!
  private point = new Vector3()
  private index = -1
  private current?: Speech
  private timer = 0
  private shown = false
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')
  constructor(
    private staff: Staff,
    signal: AbortSignal,
  ) {
    signal.addEventListener('abort', () => this.clear(), { once: true })
    this.element.addEventListener('pointerenter', () => clearTimeout(this.timer), { signal })
    this.element.addEventListener('pointerleave', () => this.expire(4200), { signal })
    this.element.addEventListener('focus', () => clearTimeout(this.timer), { signal })
    this.element.addEventListener('blur', () => this.expire(4200), { signal })
  }
  private expire(ms: number) {
    clearTimeout(this.timer)
    if (!this.current?.live && this.current?.kind !== 'waiting')
      this.timer = window.setTimeout(() => {
        this.shown = false
        this.element.hidden = true
      }, ms)
  }
  private clear() {
    clearTimeout(this.timer)
    this.shown = false
    this.current = undefined
    this.element.hidden = true
    this.element.querySelector('b')!.textContent = ''
    this.element.querySelector('span')!.textContent = ''
    this.element.removeAttribute('aria-label')
    this.element.removeAttribute('title')
  }
  bind(speech: Speech | undefined, index: number) {
    if (!speech || index === -1) {
      if (this.current) this.clear()
      return
    }
    this.index = index
    const last = this.current
    if (
      last?.id === speech.id &&
      last.turn === speech.turn &&
      last.words === speech.words &&
      last.kind === speech.kind &&
      last.name === speech.name
    )
      return
    this.current = speech
    const el = this.element
    const words = speech.words.replace(/\s+/g, ' ').trim()
    const characters = Array.from(words)
    const excerpt = characters.length > 52 ? characters.slice(0, 51).join('') + '…' : words
    el.querySelector('b')!.textContent = speech.name
    el.querySelector('span')!.textContent = excerpt
    el.dataset.kind = speech.kind
    const pause = /[。！？…!?.,，；：]$/.test(excerpt) ? '' : '。'
    const conversation = '查看' + placeName() + '对话'
    const action = speech.live ? (speech.peer ? '查看单聊记录' : conversation) : '查看与' + speech.name + '的单聊'
    el.setAttribute('aria-label', speech.name + '，' + excerpt + pause + action)
    el.title = action
    if (!this.reduced.matches && (speech.kind === 'reply' || speech.kind === 'hello')) this.staff.greet(index)
    this.shown = true
    this.expire(speech.kind === 'hello' ? 4300 : 13500)
  }
  frame(camera: OfficeCamera, suppressed: boolean, marker?: MarkBounds) {
    const el = this.element
    if (!this.shown || suppressed || !this.staff.head(this.index, this.point, 0.55)) {
      if (!el.hidden) el.hidden = true
      return
    }
    const anchor = this.point.project(camera)
    const x = Math.round(((1 + anchor.x) * innerWidth) / 2)
    const y = Math.round(((1 - anchor.y) * innerHeight) / 2)
    const bottom = innerHeight - 70
    if (Math.abs(anchor.z) > 1 || x < 5 || x > innerWidth - 5 || y > bottom + 4 || y < -1) {
      if (!el.hidden) el.hidden = true
      return
    }
    if (el.hidden) el.hidden = false
    const width = el.offsetWidth
    const height = el.offsetHeight
    const left = Math.round(clamp(x - width / 2, 8, innerWidth - width - 8))
    const tip = marker?.index === this.index ? Math.floor(marker.top) - 2 : y
    const below = tip - height < 18
    const top = below ? clamp(y + 44, 8, bottom - height) : tip - height - 9
    const transform = 'translate3d(' + left + 'px,' + top + 'px,0)'
    if (el.style.transform !== transform) el.style.transform = transform
    if (el.hasAttribute('data-below') !== below) el.toggleAttribute('data-below', below)
    const pointer = clamp(x - left, 14, width - 14) + 'px'
    if (el.style.getPropertyValue('--pointer') !== pointer) el.style.setProperty('--pointer', pointer)
  }
}
