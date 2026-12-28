import { depth, place, plan, project } from './community'
import { boardFlight, type BoardFrame, type MapView } from './town-camera'
import { desktop, focusControl } from './desktop'
import { townDisplay, type Programme } from './town-display'
import css from './town-board.css?raw'

type Notice = { id: number; organization: string; title: string; body: string; publishedAt: number; updatedAt: number; media?: Programme['media'] }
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
// The map and close-up use the same fixture. Only the reader loads notice text.
const frame = `<div class="town-fixture">
  <div class="town-frame">
    <div class="town-sheet"></div>
    <div class="town-frieze"></div>
  </div>
</div>`

function noticeReader(dialog: HTMLDialogElement, display: ReturnType<typeof townDisplay>, signal: AbortSignal) {
  const heading = document.createElement('h2')
  const controls = dialog.querySelector('.town-frieze')!
  controls.prepend(heading)
  const sheet = dialog.querySelector<HTMLElement>('.town-sheet')!
  sheet.insertAdjacentHTML(
    'beforeend',
    `
    <div class="town-paper">
      <div class="town-state" role="status"><span></span><button type="button" hidden>重试</button></div>
      <article tabindex="0" aria-labelledby="town-title" hidden>
        <h3 id="town-title"></h3>
        <div class="town-byline"><span></span><time></time></div>
        <div class="town-body"></div>
      </article>
      <section aria-label="往期公告" hidden>
        <div class="town-list"></div>
      </section>
    </div>`,
  )
  heading.insertAdjacentHTML('afterend', `<footer hidden>
        <button type="button" data-text></button>
        <button type="button" data-history></button>
        <span class="town-pages"><button aria-label="上一页" type="button">‹</button>
          <output></output><button aria-label="下一页" type="button">›</button></span>
      </footer>`)
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!
  const paper = find('.town-paper'),
    state = find('.town-state'),
    retry = find<HTMLButtonElement>('.town-state button')
  const article = find('article'),
    list = find('.town-list'),
    index = find('section'),
    footer = find('footer')
  const toggle = find<HTMLButtonElement>('[data-history]'),
    text = find<HTMLButtonElement>('[data-text]'),
    pages = find('.town-pages')
  const [prev, next] = Array.from(pages.querySelectorAll('button'))
  let request = 0,
    current: Page | undefined,
    selected: Notice | undefined,
    history = false, showText = false
  let cursors: number[] = [],
    readingPage: number[] = []
  let loadedAt = 0,
    reading = false
  function status(text: string, failed = false) {
    heading.textContent = '公告栏'
    paper.hidden = !failed
    heading.hidden = !failed
    index.hidden = article.hidden = footer.hidden = true
    state.hidden = false
    find('.town-state span').textContent = text
    retry.hidden = !failed
  }
  function present(moveFocus = false) {
    const items = current?.items
    if (!items?.length && !cursors.length) {
      display.read(undefined, false, true)
      return status('暂无公告')
    }
    const watch = !!selected?.media && !showText
    const latest = !history && !cursors.length && items?.[0]?.id === selected?.id
    heading.hidden = false
    heading.textContent = history ? '往期公告' : watch && selected ? selected.title : '公告栏'
    state.hidden = true
    index.hidden = !history
    paper.hidden = watch && !history
    article.hidden = history || watch
    display.read(selected, !paper.hidden, latest)
    toggle.hidden = !history && (items?.length ?? 0) < 2 && !current?.before && !cursors.length
    text.hidden = history || !selected?.media || selected.body === selected.title
    footer.hidden = toggle.hidden && text.hidden
    text.textContent = watch ? '查看正文' : '看轮播'
    pages.hidden = !history || (!cursors.length && !current?.before)
    toggle.textContent = history ? (watch ? '返回轮播' : '返回正文') : '往期公告'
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
          showText = false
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
      if (moveFocus) focusControl(watch ? (text.hidden ? toggle : text) : article)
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
      if (old?.id !== selected?.id) {
        showText = false
        article.scrollTop = 0
      }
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
  // A removed or undecodable file must never make a historical notice
  // appear to contain the default campaign. Keep its readable copy instead.
  dialog.addEventListener('town-media-error', () => {
    if (!selected?.media || history) return
    selected = { ...selected, media: undefined }
    present()
  }, {signal})
  text.onclick = () => {
    showText = !showText
    present(true)
  }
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
      reading = history = showText = false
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

export function townCloseButton() {
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.className = 'town-close'
  closeButton.title = '返回小镇'
  closeButton.setAttribute('aria-label', '返回小镇')
  closeButton.innerHTML =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>'
  return closeButton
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
  const closeButton = townCloseButton()
  dialog.append(closeButton)
  document.body.append(dialog)
  const display = townDisplay(button, dialog, reduced, signal)
  const reader = noticeReader(dialog, display, signal)
  const tilt = (pitch: number, yaw: number) => `rotateX(${pitch}rad) rotateY(${yaw - turn}rad)`
  button.style.setProperty('--board-tilt', tilt(plan.pitch, plan.yaw))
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
      ? ''
      : `translate3d(${left}px,${top}px,0) perspective(${focal}px) ${tilt(pitch, yaw)} scale(${scaleX},${scaleY})`
    dialog.style.setProperty('--approach', String(frame.approach))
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
    display.close()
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
    show: display.show,
    hide() {
      display.hide()
      reset()
    },
    pose,
    get active() {
      return dialog.open
    },
    open() {
      if (dialog.open || signal.aborted) return
      fw = fh = 0
      dialog.showModal()
      display.open()
      dialog.focus({ preventScroll: true })
      button.style.visibility = 'hidden'
      travel(false)
      void reader.load()
    },
  }
}
