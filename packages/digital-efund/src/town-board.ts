import { depth, place, plan, project } from './community'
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
const bell = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4a2 2 0 1 1 4 0c3.3 1 5 3.7 5 7v2.2l2 3.2a1 1 0 0 1-.9 1.6H3.9a1 1 0 0 1-.9-1.6l2-3.2V11c0-3.3 1.7-6 5-7m-1 16h6a3.1 3.1 0 0 1-6 0"/></svg>`
// The map prop and its close-up have the same silhouette. Only these fixed
// shapes are HTML. The server can supply plain text for the paper, nothing else.
const frame = `<div class="town-fixture">
  <i class="town-post" aria-hidden="true"></i><i class="town-post" aria-hidden="true"></i>
  <div class="town-frame">
    <div class="town-frieze">${bell}<b>公告栏</b></div>
    <div class="town-felt">
      <div class="town-papers" aria-hidden="true"><i></i><i></i><i></i></div>
    </div>
  </div>
  <div class="town-roof" aria-hidden="true"></div>
</div>`

function noticeReader(dialog: HTMLDialogElement, signal: AbortSignal) {
  const felt = dialog.querySelector<HTMLElement>('.town-felt')!
  felt.insertAdjacentHTML(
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
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => felt.querySelector<T>(selector)!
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
  zoom: (progress: number, point: { x: number; y: number }) => void,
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
  const tilt = (k: number) => `rotateX(${plan.pitch * k}rad) rotateY(${(plan.yaw - turn) * k}rad)`
  button.querySelector<HTMLElement>('.town-fixture')!.style.transform = tilt(1)
  let phase = 0,
    raf = 0,
    exiting = false
  function pose() {
    if (!dialog.open) return
    const t = phase * phase * (3 - 2 * phase),
      k = 1 - t
    zoom(t, point)
    const box = button.getBoundingClientRect()
    const dx = box.x + box.width / 2 - innerWidth / 2,
      dy = box.y + box.height / 2 - innerHeight / 2
    const sx = (box.width / fixture.offsetWidth) ** k,
      sy = (box.height / fixture.offsetHeight) ** k
    fixture.style.transform = `translate3d(${dx * k}px,${dy * k + fixture.offsetHeight * 0.054 * t}px,0) scale(${sx},${sy}) ${tilt(k)}`
    dialog.style.setProperty('--approach', String(t))
    dialog.style.setProperty('--reading', String(Math.max(0, (t - 0.67) / 0.33)))
    dialog.toggleAttribute('data-ready', phase === 1)
  }
  function reset() {
    cancelAnimationFrame(raf)
    if (!dialog.open) return
    phase = 0
    zoom(0, point)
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
      const dt = reduced.matches || document.hidden ? 1 : Math.max(0, now - last) / (reverse ? 620 : 830)
      last = now
      phase = Math.min(1, Math.max(0, phase + (reverse ? -dt : dt)))
      if (reverse && phase === 0) return reset()
      pose()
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
      dialog.showModal()
      dialog.focus({ preventScroll: true })
      button.style.visibility = 'hidden'
      travel(false)
      void reader.load()
    },
  }
}
