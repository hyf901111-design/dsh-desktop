import type { Projector } from './projector'
import type { Cinema } from './theater'
import { liveScreen } from './live-screen'
import { LiveSeats } from './live-seats'
import type { AudienceSeat } from './theater-plan'
import style from './live-theater.css?raw'

type Person = { id: string; name: string }
const disconnects = {
  login: { label: '登录已失效', help: '请重新登录，再进入剧院。' },
  access: { label: '联机已断开', help: '请返回小镇，确认当前组织后重新进入剧院。' },
  ended: { label: '已离开放映', help: '请返回小镇重新进入剧院。' },
}
type Stage = {
  type: 'stage'
  epoch: number
  host: Person | null
  viewers: number
  audience?: string[] | null
  mine: boolean
  waiting: boolean
  requests: Person[]
  seating?: AudienceSeat[]
}
type Hooks = {
  active: () => boolean
  viewer: () => string | undefined
  offer: () => boolean
  leave: (returnToSeat?: boolean) => void
  locate: (id?: string, walk?: boolean) => void
  refresh: () => void
  message: (text: string) => void
  icon: (key: 'volume' | 'muted') => string
}

// The server owns the lectern. Asking, looking at the screen or opening the
// list of seats never implies permission to publish.
export function liveTheater(
  root: HTMLElement,
  cinema: Cinema,
  player: Projector,
  signal: AbortSignal,
  send: (packet: object) => void,
  redraw: () => void,
  hooks: Hooks,
) {
  const ui = document.createElement('div')
  ui.id = 'theater-live'
  ui.innerHTML = `<style>${style}</style>
    <div id="on-air" hidden>
      <span id="on-air-name" tabindex="0" aria-live="polite" aria-describedby="on-air-help"></span>
      <span id="on-air-help" role="tooltip"></span>
      <button id="live-volume" hidden></button>
      <button id="withdraw-request" hidden>撤回申请</button>
    </div>
    <div id="live-popovers">
      <section id="lectern-offer" role="status" aria-live="polite" hidden>
        <strong></strong>
        <div><button id="decline-lectern">暂不</button><button id="grant-lectern">同意交接</button></div>
      </section>
      <section id="live-audience" aria-label="观众列表" tabindex="0" hidden>
        <ul></ul><p></p>
      </section>
    </div>
    <dialog id="request-lectern" aria-labelledby="request-host">
      <strong id="request-host"></strong>
      <p>对方同意后，你就可以上台放映。</p>
      <div><button id="cancel-lectern">取消</button><button id="ask-lectern">申请上台</button></div>
    </dialog>`
  root.append(ui)
  const find = <E extends HTMLElement = HTMLButtonElement>(id: string) => ui.querySelector<E>('#' + id)!
  const badge = find<HTMLElement>('on-air'),
    label = find<HTMLElement>('on-air-name')
  const volume = find('live-volume'),
    withdraw = find('withdraw-request')
  const panel = find<HTMLElement>('lectern-offer'),
    prompt = find<HTMLDialogElement>('request-lectern')
  const accept = find('grant-lectern'),
    decline = find('decline-lectern')
  let loaded = player.loaded
  let reconnecting = false
  const screen = liveScreen(cinema, player, send, redraw, renderAudio, () =>
    hooks.message('当前画面无法同步，请换一份材料。'),
  )
  let state: Stage | undefined
  const seats = new LiveSeats(send, hooks.message)
  let personal = false
  let giving: 'grant' | 'release' | 'return' | undefined
  let blocked: (typeof disconnects)[keyof typeof disconnects] | undefined
  let silentClaim = false
  let pending: ((result: boolean) => void) | undefined,
    timeout = 0
  const audience = find<HTMLElement>('live-audience')
  const names = audience.querySelector('ul')!
  const empty = audience.querySelector('p')!
  function showAudience(open: boolean) {
    const host = state?.mine && !giving
    audience.hidden = !host || !open
    if (!host) {
      label.removeAttribute('role')
      label.removeAttribute('aria-expanded')
      label.removeAttribute('aria-controls')
    } else {
      label.setAttribute('role', 'button')
      label.setAttribute('aria-expanded', String(open))
      label.setAttribute('aria-controls', audience.id)
    }
    if (audience.hidden) {
      names.replaceChildren()
      return
    }
    const people = state?.audience
    empty.hidden = !!people?.length
    empty.textContent = people || !state?.viewers ? '暂无观众' : '暂时无法获取名单'
    names.replaceChildren(...(people ?? []).map(name => {
      const entry = document.createElement('li')
      entry.textContent = name
      entry.title = name
      return entry
    }))
  }
  badge.addEventListener('click', () => {
    if (state?.mine) showAudience(audience.hidden)
  }, { signal })
  document.addEventListener('pointerdown', e => {
    if (!audience.hidden && !badge.contains(e.target as Node) && !audience.contains(e.target as Node))
      showAudience(false)
  }, { capture: true, signal })
  document.addEventListener('focusin', e => {
    if (!audience.hidden && !badge.contains(e.target as Node) && !audience.contains(e.target as Node))
      showAudience(false)
  }, { signal })
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !audience.hidden) {
      showAudience(false)
      label.focus({ preventScroll: true })
    } else if (e.target === label && state?.mine && (e.key === 'Enter' || e.key === ' ')) {
      if (!e.repeat) showAudience(audience.hidden)
    } else if (audience.contains(e.target as Node)) {
      e.stopPropagation()
      return
    } else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }, { capture: true, signal })
  const act = (op: string, id?: string) => {
    if (state && hooks.active()) send({ op, epoch: state.epoch, id })
  }
  function renderAudio() {
    volume.hidden = !screen.audible || !state?.host || state.mine
    if (volume.hidden) return
    const show = screen.silent ? '打开放映声音' : '静音'
    if (volume.title === show) return
    volume.title = show
    volume.setAttribute('aria-label', show)
    volume.innerHTML = hooks.icon(screen.silent ? 'muted' : 'volume')
  }
  function render() {
    const guest = state?.requests[0]
    const mode = personal ? 'personal' : blocked ? 'blocked' : state?.mine ? 'host'
      : state?.host ? 'audience' : state ? 'ready' : reconnecting ? 'offline' : 'connecting'
    const roleChanged = root.dataset.live !== mode || root.hasAttribute('data-waiting') !== !!state?.waiting ||
      root.hasAttribute('data-releasing') !== !!giving
    root.dataset.live = mode
    root.toggleAttribute('data-waiting', !!state?.waiting)
    badge.hidden = false
    root.toggleAttribute('data-releasing', !!giving)
    withdraw.hidden = !state?.waiting
    loaded = player.loaded
    const n = state?.audience?.length ?? state?.viewers ?? 0
    const description = find<HTMLElement>('on-air-help')
    let text: string, help: string
    if (personal) {
      text = '仅本机放映'
      help = '只有你能看到银幕。登录并加入组织后，可以与同组织的观众同步放映。'
    } else if (blocked) {
      text = blocked.label
      help = blocked.help
    } else if (!state) {
      text = reconnecting ? '正在重连' : '连接中'
      help = '正在连接剧院，尚未共享银幕。'
    } else if (state.mine) {
      text = '当前 ' + n + ' 位观众正在观看'
      help = '查看观众列表'
    } else if (state.host) {
      text = state.waiting ? '已申请上台' : state.host.name + ' 正在主持'
      help = state.waiting ? '正在等待' + state.host.name + '同意交接。' : '已同步银幕。点击演讲台可向主持人申请上台。'
    } else {
      text = '已联机' + (n > 1 ? ' · ' + n + ' 人在场' : '')
      help = '上台放映后，同组织进入这间剧院的成员会自动看到银幕，听到影片声音和你开启的朗读。'
    }
    if (label.textContent !== text) label.textContent = text
    if (description.textContent !== help) description.textContent = help
    showAudience(!audience.hidden)
    if (roleChanged) hooks.refresh()
    panel.hidden = !guest || !state?.mine
    if (guest) panel.querySelector('strong')!.textContent = guest.name + ' 申请上台主持'
    accept.disabled = decline.disabled = !!giving
    renderAudio()
  }
  function settle(ok: boolean) {
    clearTimeout(timeout)
    pending?.(ok)
    pending = undefined
  }
  function close() {
    if (prompt.open) prompt.close()
  }
  function release(returnToSeat = false) {
    if (!state?.mine || giving) return
    giving = returnToSeat ? 'return' : 'release'
    screen.publish(0)
    act('release')
    render()
  }
  function request() {
    if (!state?.host || state.mine || prompt.open) return
    if (state.waiting) return hooks.message('已申请上台，正在等对方回应。')
    hooks.message('')
    find<HTMLElement>('request-host').textContent = state.host.name + ' 正在主持'
    prompt.showModal()
  }
  function claim(drop = false, stop?: AbortSignal): Promise<boolean> {
    if (!hooks.active() || pending || giving) return Promise.resolve(false)
    if (stop && (stop.aborted || personal || !state || state.waiting || state.host || state.mine)) return Promise.resolve(false)
    if (personal || state?.mine) return Promise.resolve(true)
    if (state?.host) {
      if (drop) hooks.message(state.host.name + ' 正在主持，点击演讲台可申请上台。')
      else request()
      return Promise.resolve(false)
    }
    if (blocked) {
      hooks.message(blocked.help)
      return Promise.resolve(false)
    }
    return new Promise((resolve) => {
      const cancel = () => settle(false)
      silentClaim = !!stop
      pending = ok => {
        stop?.removeEventListener('abort', cancel)
        resolve(ok)
      }
      stop?.addEventListener('abort', cancel, { once: true })
      timeout = window.setTimeout(() => {
        settle(false)
        hooks.message('剧院暂时未连上，请稍后再试。')
      }, 5500)
      act('take')
    })
  }
  function change(next: Stage) {
    const last = state
    const changed = last?.epoch !== next.epoch
    state = next
    seats.join(next)
    blocked = undefined
    reconnecting = false
    if (changed) {
      close()
      // Only an acknowledged, explicit return moves the local camera into a
      // chair. A handoff, disconnect or scene change must never trigger it.
      const sit = giving === 'return'
      giving = undefined
      screen.publish(0)
      screen.reset()
      if (last?.mine) {
        hooks.leave(sit)
        if (next.host) hooks.message('已交给' + next.host.name + '主持。')
      }
      hooks.locate(!next.mine ? next.host?.id : undefined, !!last)
    }
    if (next.mine) {
      if (changed) {
        if (pending) settle(true)
        else if (!last?.waiting || !hooks.offer()) release()
      } else if (giving === 'grant' && state.requests[0]?.id !== last?.requests[0]?.id) giving = undefined
      if (!giving) screen.publish(next.viewers > 0 ? next.epoch : 0)
    } else if (pending) {
      if (next.host) {
        settle(false)
        if (!silentClaim) request()
      } else if (!last) act('take')
    }
    render()
  }
  function reset(disconnected = false, denied?: typeof blocked) {
    const occupied = state?.mine || personal
    state = undefined
    seats.reset(disconnected && !denied ? hooks.viewer() : undefined)
    personal = false
    giving = undefined
    reconnecting = disconnected
    blocked = denied
    settle(false)
    close()
    screen.dispose()
    if (occupied) hooks.leave()
    hooks.locate()
    render()
  }
  function receive(event: Event) {
    if (!hooks.active()) return
    const data = (event as CustomEvent).detail
    if (data instanceof ArrayBuffer) {
      if (state?.host && !state.mine && data.byteLength >= 7 && new DataView(data).getUint32(1) === state.epoch)
        void screen.receive(data)
    } else if (data.type === 'stage') change(data)
    else if (data.type === 'seating') {
      seats.update(data, data.denied)
      redraw()
    } else if (data.type === 'personal') {
      personal = true
      seats.reset()
      blocked = undefined
      settle(true)
      render()
    } else if (data.type === 'offline') {
      const interrupted = !!state?.host || !!pending
      const reason: keyof typeof disconnects = data.reason === 'login' || data.reason === 'access' ? data.reason : 'ended'
      reset(true, data.ended ? disconnects[reason] : undefined)
      if (interrupted) hooks.message(blocked?.help ?? '放映连接已中断，正在重连。')
    } else if (data.type === 'notice') {
      if (data.reason === 'occupied' && state?.host)
        return hooks.message(state.host.name + ' 正在主持，点击演讲台可申请上台。')
      const text = {
        declined: '对方暂时没有交接讲台。',
        expired: '申请已超时。',
        slow: '请稍后再申请。',
        changed: '主持人已变更，申请已取消。',
      }
      const notice = text[data.reason as keyof typeof text]
      if (notice) hooks.message(notice)
    } else if (state && data.epoch === state.epoch) {
      if (data.type === 'refresh' && state.mine && !giving) screen.sync(true)
      if (data.type === 'clear' && !state.mine) screen.reset()
    }
  }
  volume.onclick = () => void screen.toggle()
  withdraw.onclick = () => act('cancel')
  find('cancel-lectern').onclick = close
  find('ask-lectern').onclick = () => {
    close()
    act('ask')
  }
  decline.onclick = () => act('decline', state?.requests[0]?.id)
  accept.onclick = () => {
    if (giving || !state?.mine || !state.requests[0]) return
    giving = 'grant'
    act('grant', state.requests[0].id)
    render()
  }
  window.addEventListener('odyssey:theater-live', receive, { signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) screen.silence()
    },
    { signal },
  )
  signal.addEventListener('abort', () => reset(), { once: true })
  return {
    get status() {
      if (personal || blocked || reconnecting) return 'offline'
      if (!state) return 'connecting'
      return state.host || state.mine || pending || giving || state.waiting ? 'occupied' : 'ready'
    },
    get hostEpoch() { return state?.mine ? state.epoch : undefined },
    get allowed() {
      return personal || (!!state?.mine && !giving)
    },
    get watching() {
      return !!state?.host && !state.mine
    },
    get presenter() {
      return state?.mine ? undefined : state?.host?.id
    },
    get host() {
      return state?.host?.id
    },
    seats,
    claim,
    release,
    reset,
    sync() {
      if (state?.mine) screen.sync()
      if (loaded !== player.loaded || !root.dataset.live) render()
    },
  }
}
