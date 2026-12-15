import type { ChestCue } from './chip'
import { RunLog, caveRandom } from './replay'
type Reply =
  | { state: 'available' }
  | { state: 'playing'; id: string; seed: number }
  | { state: 'cooldown'; nextAt: number }
  | { state: 'chest'; id: string; taps: number; nextAt: number }
  | { state: 'opened'; percent: number; restored: number; nextAt: number }
  | { error: { code: string } }
export type ChestRequest = (input: {
  op: string
  id?: string
  hard?: boolean
  tap?: number
  events?: RunLog['events']
  ticks?: number
}) => Promise<Reply>

const nextTime = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// A fan of pixel stars, each with a different trajectory and launch delay.
const sparks = Array.from({ length: 21 }, (_, i) => {
  const angle = (i / 20 - 0.5) * Math.PI * 0.94
  const length = 55 + ((i * 23) % 42)
  const x = (Math.sin(angle) * length).toFixed(1)
  const y = (-Math.cos(angle) * length * 0.72).toFixed(1)
  return `<i style="--x:${x}%;--y:${y}%;--lag:${(i * 91) % 340}ms"></i>`
}).join('')

export const chestMarkup = `<div class="loot" hidden>
  <button type="button" aria-label="Open the Cyclops' chest">
    <span class="burst" aria-hidden="true">${sparks}</span>
    <svg viewBox="0 -5 48 41" shape-rendering="crispEdges" aria-hidden="true">
      <g class="lid">
        <path d="M5 16V9h2V6h4V4h26v2h4v3h2v7H5Z"/>
        <path fill="var(--paper)" d="M7 14v-4h2V8h2V6h26v2h2v2h2v4H7Z"/>
        <path d="M10 9h28v1H10zM11 12h10v1H11zM30 12h6v1h-6zM12 5h3v10h-3zM33 5h3v10h-3z"/>
      </g>
      <g class="treasure">
        <path class="rays" d="M9 17L-8 4l19 9L4-4l15 15L17-8l7 18 7-18-2 19L44-4l-7 17 19-9-17 13Z"/>
        <path d="M6 15h36v2H6zM9 13h4v2H9zm6-2h3v2h4v2h-9v-2h2zm8 2h6v2h-6zm7-1h5v3h-5zm6 2h3v1h-3z"/>
        <g class="relic">
          <path d="M9 1h9v-2h3v-2h6v2h3v2h9v2h-2v2h-4v2h-3v2h-4v2h-4V9h-4V7h-3V5h-4V3H9Z"/>
          <path fill="var(--paper)" d="M12 2h5v1h-5zm19 0h5v1h-5zM18 3h2V1h2V0h4v1h2v2h2v1h-2v2h-2v1h-4V6h-2V4h-2z"/>
          <path d="M22 2h4v3h-4z"/>
        </g>
      </g>
      <path d="M4 17h40v3h-1v11h-2v2h-6v-1H13v1H7v-2H5V20H4z"/>
      <path fill="var(--paper)" d="M7 20h34v10H7z"/>
      <path d="M12 19h3v12h-3zM33 19h3v12h-3zM7 23h34v1H7zM8 27h14v1H8zM27 27h14v1H27z"/>
      <path d="M19 16h2v-2h6v2h2v5h-2v2h-6v-2h-2z"/>
      <path fill="var(--paper)" d="M20 18h2v-2h4v2h2v1h-2v2h-4v-2h-2z"/>
      <path d="M23 17h2v3h-2z"/>
      <path class="shine" d="M37 3h1v3h3v1h-3v3h-1V7h-3V6h3Z"/>
    </svg>
  </button>
  <span class="seals" aria-hidden="true"><i></i><i></i><i></i></span>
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
  const icon = button.querySelector('svg')!
  const message = node.querySelector('div')!
  let epoch = 0
  let animation: Animation | undefined
  let pending = Promise.resolve()
  let retry: (() => Promise<Reply>) | undefined
  let id = '',
    taps = 0
  const ready = () => {
    node.dataset.taps = String(taps)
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
      node.classList.add('opened')
      const amount = message.ownerDocument.createElement('strong')
      amount.textContent = reply.restored
        ? '+' + reply.restored.toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' AFP'
        : reply.percent
          ? 'Quota full'
          : 'Empty chest'
      const details = message.ownerDocument.createElement('span')
      const prize = reply.percent === 100 ? 'Full refill' : reply.percent + '% prize'
      details.textContent = reply.restored ? `${prize} · 5h quota` : 'No additional AFP'
      const next = message.ownerDocument.createElement('span')
      next.textContent = 'Next chest after ' + nextTime(reply.nextAt)
      message.replaceChildren(amount, details, next)
      play('treasure')
    } else if (reply.state === 'cooldown') {
      button.hidden = true
      message.textContent = 'Next chest after ' + nextTime(reply.nextAt)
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
      await animation?.finished.catch(() => {})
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
    animation?.cancel()
    const shift = reduced.matches ? 1 : 2 + number * 2
    animation = icon.animate(
      [0, -shift, shift, -shift, shift, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: reduced.matches ? 100 : 170 + number * 35, easing: 'steps(5,end)' }
    )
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
    animation?.cancel()
    button.hidden = true
    node.hidden = true
    delete node.dataset.taps
    node.classList.remove('opened')
    message.textContent = ''
  }
  return {
    reset,
    async restore() {
      reset()
      const version = epoch
      const result = await request({ op: 'status' }).catch(() => undefined)
      if (version === epoch && result && 'state' in result && result.state === 'chest') {
        node.hidden = false
        display(result)
      }
    },
    win(run: CaveRun) {
      reset()
      node.hidden = false
      message.textContent = 'Checking victory…'
      void send(() => run.win(request), epoch)
    }
  }
}
