import type { Projector } from './projector'
import type { Cinema } from './theater'
import { liveScreen } from './live-screen'
import style from './live-theater.css?raw'

type Person = { id: string; name: string }
type Stage = {
  type: 'stage'
  epoch: number
  host: Person | null
  viewers: number
  mine: boolean
  waiting: boolean
  requests: Person[]
}
type Hooks = {
  active: () => boolean
  offer: () => boolean
  leave: () => void
  locate: (id?: string) => void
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
      <span id="on-air-name"></span>
      <button id="live-volume" hidden></button>
      <button id="leave-lectern" hidden>结束主持</button>
      <button id="withdraw-request" hidden>撤回申请</button>
    </div>
    <section id="lectern-offer" role="status" aria-live="polite" hidden>
      <strong></strong>
      <div><button id="decline-lectern">暂不</button><button id="grant-lectern">同意交接</button></div>
    </section>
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
    leave = find('leave-lectern'),
    withdraw = find('withdraw-request')
  const panel = find<HTMLElement>('lectern-offer'),
    prompt = find<HTMLDialogElement>('request-lectern')
  const accept = find('grant-lectern'),
    decline = find('decline-lectern')
  const media = root.querySelector<HTMLButtonElement>('#present-media')!
  const pick = media.innerHTML
  const hand =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 12V5.5a1.5 1.5 0 1 1 3 0V11h1V3a1.5 1.5 0 1 1 3 0v8h1V4a1.5 1.5 0 1 1 3 0v7h1V7a1.5 1.5 0 1 1 3 0v7.5a8 8 0 0 1-8 8h-1a8 8 0 0 1-6.4-3.2l-4-5.4a1.75 1.75 0 0 1 2.7-2.2L6 13.3z"/></svg>'
  const screen = liveScreen(cinema, player, send, redraw, renderAudio, () =>
    hooks.message('当前画面无法同步，请换一份材料。'),
  )
  let state: Stage | undefined
  let personal = false,
    giving = false,
    blocked = false
  let pending: ((result: boolean) => void) | undefined,
    timeout = 0
  const act = (op: string, id?: string) => {
    if (state && hooks.active()) send({ op, epoch: state.epoch, id })
  }
  function renderAudio() {
    volume.hidden = !screen.audible || !state?.host || state.mine
    if (volume.hidden) return
    const show = screen.silent ? '打开影片声音' : '静音'
    if (volume.title === show) return
    volume.title = show
    volume.setAttribute('aria-label', show)
    volume.innerHTML = hooks.icon(screen.silent ? 'muted' : 'volume')
  }
  function render() {
    const guest = state?.requests[0]
    root.dataset.live = personal
      ? 'personal'
      : state?.mine
        ? 'host'
        : state?.host
          ? 'audience'
          : state
            ? 'ready'
            : 'offline'
    badge.hidden = !state?.host && !(personal && (player.loaded || root.hasAttribute('data-presenting')))
    leave.hidden = !state?.mine
    leave.disabled = giving
    withdraw.hidden = !state?.waiting
    label.textContent = personal
      ? '仅本机放映'
      : state?.mine
        ? '正在主持' + (state.viewers ? ' · ' + state.viewers + ' 人观看' : '')
        : state?.host
          ? state.host.name + (state.waiting ? ' · 已申请上台' : ' 正在主持')
          : ''
    label.title = label.textContent
    const watching = !!state?.host && !state.mine
    if (media.hasAttribute('data-request') !== watching) {
      media.toggleAttribute('data-request', watching)
      media.title = watching ? '申请上台 (P)' : '上台放映 (P)'
      media.setAttribute('aria-label', watching ? '申请上台' : '选择放映内容')
      media.innerHTML = watching ? hand : pick
    }
    panel.hidden = !guest || !state?.mine
    if (guest) panel.querySelector('strong')!.textContent = guest.name + ' 申请上台主持'
    accept.disabled = decline.disabled = giving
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
  function release() {
    if (!state?.mine || giving) return
    giving = true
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
  function claim(drop = false): Promise<boolean> {
    if (!hooks.active() || pending || giving) return Promise.resolve(false)
    if (personal || state?.mine) return Promise.resolve(true)
    if (state?.host) {
      if (drop) hooks.message(state.host.name + ' 正在主持，点击演讲台可申请上台。')
      else request()
      return Promise.resolve(false)
    }
    if (blocked) {
      hooks.message('当前账号无法加入这场放映。')
      return Promise.resolve(false)
    }
    return new Promise((resolve) => {
      pending = resolve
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
    blocked = false
    if (changed) {
      close()
      giving = false
      screen.publish(0)
      screen.reset()
      if (last?.mine) {
        hooks.leave()
        if (next.host) hooks.message('已交给' + next.host.name + '主持。')
      }
      hooks.locate(!next.mine ? next.host?.id : undefined)
    }
    if (next.mine) {
      if (changed) {
        if (pending) settle(true)
        else if (!last?.waiting || !hooks.offer()) release()
      } else if (giving && state.requests[0]?.id !== last?.requests[0]?.id) giving = false
      if (!giving) screen.publish(next.viewers > 0 ? next.epoch : 0)
    } else if (pending) {
      if (next.host) {
        settle(false)
        request()
      } else if (!last) act('take')
    }
    render()
  }
  function reset() {
    const occupied = state?.mine || personal
    state = undefined
    personal = giving = blocked = false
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
    else if (data.type === 'personal') {
      personal = true
      blocked = false
      settle(true)
      render()
    } else if (data.type === 'offline') {
      const presenting = !!state?.host
      reset()
      blocked = !!data.ended
      if (presenting) hooks.message(blocked ? '已离开放映。' : '放映连接已中断，正在重连。')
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
  leave.onclick = release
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
    giving = true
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
  signal.addEventListener('abort', reset, { once: true })
  return {
    get allowed() {
      return personal || (!!state?.mine && !giving)
    },
    get watching() {
      return !!state?.host && !state.mine
    },
    get presenter() {
      return state?.mine ? undefined : state?.host?.id
    },
    claim,
    release,
    reset,
    sync() {
      if (state?.mine) screen.sync()
      else if (personal) render()
    },
  }
}
