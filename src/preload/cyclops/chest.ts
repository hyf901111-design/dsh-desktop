import { quotaGainLabel } from '../../shared/cyclops-reward'
import { drawCoffer } from './coffer'
import { invertInk } from './pixels'
import type { ChestCue } from './chip'
import { RunLog, caveRandom } from './replay'
type Reply =
  | { state: 'available' }
  | { state: 'playing'; id: string; seed: number }
  | { state: 'cooldown'; nextAt: number; pendingGame?: string }
  | { state: 'chest'; id: string; taps: number; nextAt: number }
  | { state: 'opened'; percent: number; restored: number; restoredPercent?: number; nextAt: number }
  | { error: { code: string } }
export type ChestRequest = (input: {
  op: string
  id?: string
  hard?: boolean
  tap?: number
  events?: RunLog['events']
  ticks?: number
}) => Promise<Reply>

const chestHint = (seconds: number) =>
  'Play anytime. Win after ' +
  new Date(seconds * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
  ' for another chest.'

export const chestMarkup = `<div class="loot" hidden>
  <button type="button" aria-label="Open the Cyclops' chest"></button>
  <div aria-live="polite" aria-atomic="true"></div>
</div>`

// A slow connection must never stall a level. Use the server's seed if
// available at the first combat tick and never switch it mid-fight.
export class CaveRun {
  log = new RunLog()
  private random?: () => number
  private local = false
  private start: Promise<Reply>
  constructor(request: ChestRequest, hard: boolean) {
    this.start = request({ op: 'start', hard })
      .then((reply) => {
        if ('state' in reply && reply.state === 'playing' && !this.local) this.random = caveRandom(reply.seed)
        return reply
      })
      .catch(() => ({ error: { code: 'OFFLINE' } }))
  }
  next = () => {
    if (this.random) return this.random()
    this.local = true
    return Math.random()
  }
  async win(request: ChestRequest): Promise<Reply> {
    const reply = await this.start
    if ('error' in reply) return { error: { code: 'NO_RUN' } }
    if (reply.state !== 'playing') return reply
    if (this.local) return { error: { code: 'NO_RUN' } }
    return request({ op: 'win', id: reply.id, events: this.log.events, ticks: this.log.ticks })
  }
}

export function mountChest(
  node: HTMLElement,
  request: ChestRequest,
  play: (cue: ChestCue) => void,
  reduced: MediaQueryList
) {
  const button = node.querySelector('button')!
  const icon = node.ownerDocument.createElement('canvas')
  icon.width = 168
  icon.height = 88
  icon.setAttribute('aria-hidden', 'true')
  const paint = icon.getContext('2d')!
  const win = node.ownerDocument.defaultView!
  const message = node.querySelector('div')!
  let dark = false
  function draw(age: number, shake = 0) {
    drawCoffer(paint, taps, age, shake)
    if (dark) invertInk(paint)
  }
  // A resting chest has no frame loop to repaint a recovered canvas.
  icon.addEventListener('contextrestored', () => {
    if (button.contains(icon)) draw(node.classList.contains('opened') ? 2 : -1)
  })
  let epoch = 0
  let raf = 0
  let finish: (() => void) | undefined
  let impact = Promise.resolve()
  function stopMotion() {
    win.cancelAnimationFrame(raf)
    raf = 0
    finish?.()
    finish = undefined
  }
  // Only redraw the illustration while a knock or the opening is in motion.
  // The camera stays locked to the cavern, so the rocks don't move with the lid.
  function animate(open: boolean) {
    stopMotion()
    const duration = open ? 1900 : 165 + 35 * taps
    if (reduced.matches) {
      draw(open ? 2 : -1)
      return Promise.resolve()
    }
    return new Promise<void>((resolve) => {
      finish = resolve
      let last: number | undefined
      let elapsed = 0
      function frame(now: number) {
        // A delayed first frame (e.g. while starting audio) must not skip a whole knock.
        if (last !== undefined) elapsed += Math.min(1000 / 30, now - last)
        last = now
        const progress = Math.min(1, elapsed / duration)
        const offset = open ? 0 : Math.round((1 + taps) * Math.sin(progress * 5 * Math.PI) * (1 - progress))
        draw(open ? elapsed / 1000 : -1, offset)
        if (progress < 1) raf = win.requestAnimationFrame(frame)
        else stopMotion()
      }
      raf = win.requestAnimationFrame(frame)
    })
  }
  let pending = Promise.resolve()
  let retry: (() => Promise<Reply>) | undefined
  let id = '',
    taps = 0
  const ready = () => {
    if (!button.contains(icon)) button.append(icon)
    if (!raf) draw(-1)
    message.textContent = `Tap the chest · ${taps} / 3`
    button.disabled = false
    button.hidden = false
  }
  function display(reply: Reply) {
    retry = undefined
    if ('error' in reply) {
      button.hidden = true
      message.textContent =
        reply.error.code === 'CYCLOPS_EXPIRED' ? 'Chest expired.' : 'Chest unavailable for this run.'
      return
    }
    if (reply.state === 'chest') {
      id = reply.id
      taps = reply.taps
      ready()
    } else if (reply.state === 'opened') {
      button.hidden = false
      button.disabled = true
      if (!button.contains(icon)) button.append(icon)
      node.classList.add('opened')
      void animate(true)
      const amount = message.ownerDocument.createElement('strong')
      const details = message.ownerDocument.createElement('span')
      if (!reply.restored) {
        amount.textContent = reply.percent ? 'Quota full' : 'Empty chest'
        details.textContent = '5-hour quota unchanged'
      } else if (reply.restoredPercent !== undefined) {
        const gain = quotaGainLabel(reply.restoredPercent)
        amount.textContent = /^[<>]/.test(gain) ? gain : '+' + gain
        details.textContent = '5-hour quota restored'
      } else {
        amount.textContent = reply.percent === 100 ? 'Full refill' : quotaGainLabel(reply.percent)
        details.textContent = '5-hour quota reward'
      }
      const next = message.ownerDocument.createElement('span')
      next.textContent = chestHint(reply.nextAt)
      message.replaceChildren(amount, details, next)
      play('treasure')
    } else if (reply.state === 'cooldown') {
      button.hidden = true
      message.textContent = reply.pendingGame === 'sirens'
        ? 'Your chest awaits in Song of the Sirens.'
        : reply.pendingGame === 'cyclops'
          ? 'Your chest awaits in Cave of the Cyclops.'
          : chestHint(reply.nextAt)
    } else node.hidden = true
  }
  async function send(action: () => Promise<Reply>, version: number, expected = 0) {
    if (version !== epoch) return
    const reply = await action().catch(() => ({ error: { code: 'OFFLINE' } }))
    if (version !== epoch) return
    if ('error' in reply && ['OFFLINE', 'HOSTED_AI_BUSY', 'HOSTED_AI_UNAVAILABLE'].includes(reply.error.code)) {
      // Keep the same tap number on retry, even after a lost response.
      epoch++
      retry = action
      button.hidden = false
      button.disabled = false
      message.textContent = 'Connection lost · Tap to retry'
      return
    }
    if ('state' in reply && reply.state === 'chest' && expected && expected < taps && reply.taps < taps) return
    if ('state' in reply && reply.state === 'opened') {
      // Finish the last impact before lifting the lid, even on a fast connection.
      await impact
      if (version !== epoch || node.classList.contains('opened')) return
    }
    display(reply)
  }
  button.onclick = () => {
    if (button.disabled) return
    if (retry) {
      const action = retry
      retry = undefined
      button.disabled = true
      void send(action, epoch)
      return
    }
    if (!id || taps >= 3) return
    const number = ++taps,
      version = epoch,
      chest = id
    play(number === 1 ? 'sealOne' : number === 2 ? 'sealTwo' : 'sealThree')
    impact = animate(false)
    ready()
    if (number === 3) {
      button.disabled = true
      message.textContent = 'Opening…'
    }
    pending = pending.then(() => send(() => request({ op: 'tap', id: chest, tap: number }), version, number))
  }
  function reset() {
    epoch++
    taps = 0
    id = ''
    retry = undefined
    stopMotion()
    icon.remove()
    button.hidden = true
    node.hidden = true
    node.classList.remove('opened')
    message.textContent = ''
  }
  return {
    reset,
    setDark(value: boolean) {
      if (dark === value) return
      dark = value
      // A resting chest has no animation frame pending. Keep its exact pose.
      if (button.contains(icon)) invertInk(paint)
    },
    async restore() {
      reset()
      const version = epoch
      const result = await request({ op: 'status' }).catch(() => undefined)
      if (version === epoch && result && 'state' in result && result.state === 'chest') {
        node.hidden = false
        display(result)
      }
    },
    win(run: Pick<CaveRun, 'win'>) {
      reset()
      node.hidden = false
      message.textContent = 'Checking victory…'
      void send(() => run.win(request), epoch)
    }
  }
}
