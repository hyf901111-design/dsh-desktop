import { depth, place, plan, project } from './community'
import { boardFlight, type BoardFrame, type MapView } from './town-camera'
import { desktop, focusControl } from './desktop'
import css from './town-board.css?raw'

type Notice = { id: number; organization: string; title: string; body: string; publishedAt: number; updatedAt: number }
type Page = { items: Notice[]; before: number | null }
const localTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const date = (stamp: number) => localTime.format(stamp * 1000).replaceAll('/', '.')
// Shared by the map and the reader. All copy from the service goes through
// textContent in noticeReader, never into the SVG or HTML templates.
const frame = `<div class="town-fixture">
  <i class="town-post" aria-hidden="true"></i><i class="town-post" aria-hidden="true"></i>
  <div class="town-frame">
    <div class="town-print" aria-hidden="true">
      <svg viewBox="0 0 100 400" preserveAspectRatio="none">
        <path fill="#f6f1e4" d="M0 0h100v100H0z"/>
        <circle cx="50" cy="50" r="44" fill="#e8442b"/>
        <path fill="#1c4799" d="M0 100h100v100H0z"/>
        <path fill="#f6f1e4" d="M0 100a100 100 0 0 1 100 100H0z"/>
        <path fill="#1c4799" d="M0 128a72 72 0 0 1 72 72H0z"/>
        <path fill="#f3bc24" d="M0 200h100v100H0z"/>
        <path fill="#202428" d="m0 300 100-100v100Z"/>
        <path fill="#202428" d="M0 300h100v100H0z"/>
        <path stroke="#f6f1e4" stroke-width="6" d="M0 315h100M0 330h100M0 345h100M0 360h100M0 375h100M0 390h100"/>
      </svg>
    </div>
    <div class="town-frieze"><b>公告栏</b></div>
    <div class="town-sheet"><div class="town-lines" aria-hidden="true"></div></div>
  </div>
  <div class="town-roof" aria-hidden="true"></div>
</div>`

function noticeReader(dialog: HTMLDialogElement, signal: AbortSignal) {
  const sheet = dialog.querySelector<HTMLElement>('.town-sheet')!
  sheet.insertAdjacentHTML(
    'beforeend',
    `
    <div class="town-paper">
      <div class="town-state" role="status"><span></span><button type="button" hidden>重试</button></div>
      <article tabindex="0" aria-labelledby="town-title" hidden>
        <div class="town-byline"><span></span><time></time></div>
        <h2 id="town-title"></h2><div class="town-body"></div>
      </article>
      <section aria-label="往期公告" hidden>
        <h2>往期公告</h2><div class="town-list"></div>
      </section>
      <footer hidden>
        <button type="button" data-history></button>
        <span class="town-pages"><button aria-label="上一页" type="button">‹</button>
          <output></output><button aria-label="下一页" type="button">›</button></span>
      </footer>
    </div>`,
  )
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => sheet.querySelector<T>(selector)!
  const paper = find('.town-paper'),
    state = find('.town-state'),
    retry = find<HTMLButtonElement>('.town-state button')
  const article = find('article'),
    list = find('.town-list'),
    index = find('section'),
    footer = find('footer')
  const toggle = find<HTMLButtonElement>('[data-history]'),
    pages = find('.town-pages')
  const [prev, next] = Array.from(pages.querySelectorAll('button'))
  let request = 0,
    current: Page | undefined,
    selected: Notice | undefined,
    history = false
  let cursors: number[] = [],
    readingPage: number[] = []
  let loadedAt = 0,
    reading = false
  function status(text: string, failed = false) {
    index.hidden = article.hidden = footer.hidden = true
    state.hidden = false
    find('.town-state span').textContent = text
    retry.hidden = !failed
  }
  function present(moveFocus = false) {
    const items = current?.items
    if (!items?.length && !cursors.length) return status('暂无公告')
    state.hidden = true
    index.hidden = !history
    article.hidden = history
    footer.hidden = !history && (items?.length ?? 0) < 2 && !current?.before && !cursors.length
    pages.hidden = !history || (!cursors.length && !current?.before)
    toggle.textContent = history ? '返回正文' : '往期公告'
    if (history) {
      prev.disabled = !cursors.length
      next.disabled = !current?.before
      find('output').textContent = String(cursors.length + 1)
      list.replaceChildren()
      for (const item of items ?? []) {
        const row = document.createElement('button')
        row.type = 'button'
        const title = document.createElement('strong'),
          info = document.createElement('small')
        title.textContent = item.title
        info.textContent = item.organization + '  ·  ' + date(item.publishedAt)
        row.append(title, info)
        row.setAttribute('aria-current', String(selected?.id === item.id))
        row.onclick = () => {
          if (selected?.id !== item.id) article.scrollTop = 0
          selected = item
          readingPage = cursors.slice()
          history = false
          present(true)
        }
        list.append(row)
      }
      if (!items?.length) list.textContent = '没有更早的公告'
      if (moveFocus) {
        const active = list.querySelector<HTMLButtonElement>('[aria-current=true]') ?? list.querySelector('button')
        focusControl(active ?? prev)
        active?.scrollIntoView({ block: 'nearest' })
      }
    } else if (selected) {
      const { organization, title, body, publishedAt, updatedAt } = selected
      find('.town-byline span').textContent = organization
      find('time').textContent = date(publishedAt) + (updatedAt > publishedAt ? ' · 已更新' : '')
      find('#town-title').textContent = title
      find('.town-body').textContent = body
      if (moveFocus) focusControl(article)
    }
  }
  async function read() {
    const turn = ++request
    const before = cursors.at(-1)
    reading = true
    if (!current) status('正在读取公告…')
    paper.setAttribute('aria-busy', 'true')
    try {
      const result = desktop
        ? await desktop.request({ action: 'notices', before })
        : { status: 200, body: { items: [], before: null } }
      if (turn !== request) return
      if (result.status !== 200 || !Array.isArray(result.body?.items)) throw Error()
      const page: Page = result.body
      loadedAt = Date.now()
      const old = selected
      current = page
      if (!page.items.length && before) {
        cursors.pop()
        current = undefined
        return void read()
      }
      if (!history || !old) {
        selected = page.items.find((item) => item.id === old?.id) ?? page.items[0]
        readingPage = cursors.slice()
      }
      if (old?.id !== selected?.id) article.scrollTop = 0
      present()
    } catch {
      if (turn !== request) return
      current = undefined
      selected = undefined
      status('暂时无法读取公告', true)
    } finally {
      if (turn === request) {
        reading = false
        paper.removeAttribute('aria-busy')
      }
    }
  }
  retry.onclick = () => void read()
  toggle.onclick = () => {
    history = !history
    if (!history && cursors.at(-1) !== readingPage.at(-1)) {
      cursors = readingPage.slice()
      current = undefined
      void read()
      return
    }
    present(true)
  }
  prev.onclick = () => {
    cursors.pop()
    current = undefined
    void read()
  }
  next.onclick = () => {
    if (current?.before) {
      cursors.push(current.before)
      current = undefined
      void read()
    }
  }
  const refresh = () => {
    if (dialog.open && !document.hidden && !reading && Date.now() - loadedAt > 15000) void read()
  }
  window.addEventListener('focus', refresh, { signal })
  document.addEventListener('visibilitychange', refresh, { signal })
  return {
    load: read,
    clear() {
      ++request
      reading = history = false
      cursors = []
      readingPage = []
      current = selected = undefined
      loadedAt = 0
      list.replaceChildren()
      for (const part of ['.town-byline span', 'time', '#town-title', '.town-body']) find(part).textContent = ''
      status('')
    },
  }
}

// The approach uses the map's current transform, including a partially panned
// or zoomed view. Keep its normal scale untouched to reverse the move exactly.
export function createTownBoard(
  map: HTMLElement,
  near: HTMLElement,
  reduced: MediaQueryList,
  signal: AbortSignal,
  mapView: () => MapView,
  zoom: (frame?: BoardFrame) => void,
) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const { x, z, width, height, turn } = plan.bulletin
  const point = project(x, z, 0.19 + height / 2)
  const button = document.createElement('button')
  button.id = 'town-board'
  button.type = 'button'
  button.setAttribute('aria-label', '公告栏')
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.width = (width * 100) / plan.width + '%'
  button.style.aspectRatio = String(width / height)
  button.style.zIndex = String(depth(project(x, z, 0.19).y))
  place(button, point.x, point.y)
  button.innerHTML = frame
  map.insertBefore(button, near)
  const dialog = document.createElement('dialog')
  dialog.id = 'town-reader'
  dialog.setAttribute('aria-label', '小镇公告栏')
  dialog.innerHTML = frame
  const fixture = dialog.querySelector<HTMLElement>('.town-fixture')!
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.className = 'town-close'
  closeButton.setAttribute('aria-label', '返回小镇')
  closeButton.innerHTML =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  fixture.querySelector('.town-frieze')!.append(closeButton)
  document.body.append(dialog)
  const reader = noticeReader(dialog, signal)
  const tilt = (pitch: number, yaw: number) => `rotateX(${pitch}rad) rotateY(${yaw - turn}rad)`
  button.querySelector<HTMLElement>('.town-fixture')!.style.transform = tilt(plan.pitch, plan.yaw)
  let phase = 0, raf = 0, exiting = false
  let fw = 0, fh = 0
  function pose(resize = true) {
    if (!dialog.open) return
    if (resize || !fw || !fh) {
      fw = fixture.offsetWidth
      fh = fixture.offsetHeight
    }
    const view = mapView()
    if (!view.unit || !fw || !fh) return
    const frame = boardFlight(phase, view, fw, fh)
    const { left, top, scaleX, scaleY, pitch, yaw, focal } = frame
    zoom(frame)
    fixture.style.transform = phase === 1
      ? `translateY(${Math.round(top)}px)`
      : `translate3d(${left}px,${top}px,0) perspective(${focal}px) ${tilt(pitch, yaw)} scale(${scaleX},${scaleY})`
    dialog.style.setProperty('--approach', String(frame.approach))
    dialog.style.setProperty('--symbol', String(frame.symbol))
    dialog.style.setProperty('--reading', String(frame.reading))
    dialog.toggleAttribute('data-ready', phase === 1)
  }
  function reset() {
    cancelAnimationFrame(raf)
    if (!dialog.open) return
    phase = 0
    zoom()
    button.style.removeProperty('visibility')
    dialog.close()
    reader.clear()
  }
  function travel(reverse: boolean) {
    cancelAnimationFrame(raf)
    exiting = reverse
    let last = performance.now()
    function step(now: number) {
      if (!dialog.open) return
      const dt = reduced.matches || document.hidden ? 1 : Math.max(0, Math.min(60, now - last)) / (reverse ? 920 : 1210)
      last = now
      phase = Math.min(1, Math.max(0, phase + (reverse ? -dt : dt)))
      if (reverse && phase === 0) return reset()
      pose(false)
      if (phase !== 1 || reverse) raf = requestAnimationFrame(step)
    }
    step(last)
  }
  function retreat() {
    if (!exiting && dialog.open) travel(true)
  }
  closeButton.onclick = retreat
  dialog.oncancel = (e) => {
    e.preventDefault()
    retreat()
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) retreat()
  }
  window.addEventListener('odyssey:office-session', reset, { signal })
  signal.addEventListener(
    'abort',
    () => {
      reset()
      dialog.remove()
      style.remove()
    },
    { once: true },
  )
  return {
    button,
    reset,
    pose,
    get active() {
      return dialog.open
    },
    open() {
      if (dialog.open || signal.aborted) return
      fw = fh = 0
      dialog.showModal()
      dialog.focus({ preventScroll: true })
      button.style.visibility = 'hidden'
      travel(false)
      void reader.load()
    },
  }
}
