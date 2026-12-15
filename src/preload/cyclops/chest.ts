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

export const chestMarkup = `<div class="loot" hidden>
  <button type="button" aria-label="Open the Cyclops' chest">
    <svg viewBox="0 0 48 36" shape-rendering="crispEdges" aria-hidden="true">
      <g class="lid">
        <path d="M5 16V9h2V6h4V4h26v2h4v3h2v7H5Z"/>
        <path fill="var(--paper)" d="M7 14v-4h2V8h2V6h26v2h2v2h2v4H7Z"/>
        <path d="M10 9h28v1H10zM11 12h10v1H11zM30 12h6v1h-6zM12 5h3v10h-3zM33 5h3v10h-3z"/>
      </g>
      <path d="M4 17h40v3h-1v11h-2v2h-6v-1H13v1H7v-2H5V20H4z"/>
      <path fill="var(--paper)" d="M7 20h34v10H7z"/>
      <path d="M12 19h3v12h-3zM33 19h3v12h-3zM7 23h34v1H7zM8 27h14v1H8zM27 27h14v1H27z"/>
      <path d="M19 16h2v-2h6v2h2v5h-2v2h-6v-2h-2z"/>
      <path fill="var(--paper)" d="M20 18h2v-2h4v2h2v1h-2v2h-4v-2h-2z"/>
      <path d="M23 17h2v3h-2z"/>
      <path class="shine" d="M22 1h2v4h-2zM13 4h2v2h2v2h-2V6h-2zM31 8V6h2V4h2v2h-2v2zM18 11h3v2h-3zM26 10h3v2h-3z"/>
    </svg>
  </button>
  <div aria-live="polite"></div>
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

export function mountChest(node: HTMLElement, request: ChestRequest, knock: () => void, reduced: MediaQueryList) {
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
      message.textContent = !reply.percent
        ? 'The chest is empty.'
        : !reply.restored
          ? '5h quota already full.'
          : `5h quota · +${reply.restored} AFP (${reply.percent}% prize)`
    } else if (reply.state === 'cooldown') {
      button.hidden = true
      const next = new Date(reply.nextAt * 1000)
      message.textContent =
        'Next chest after ' +
        next.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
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
    knock()
    animation?.cancel()
    const shift = reduced.matches ? 1 : 2 + number
    animation = icon.animate(
      [0, -shift, shift, -shift, shift, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 210, easing: 'steps(5,end)' }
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
