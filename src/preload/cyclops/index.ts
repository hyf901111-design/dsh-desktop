import { CaveGame, clamp, maxHealth, step, type Scene } from './game'
import { loadArt, render } from './draw'
import { CaveSound } from './sound'
import css from './cave.css?raw'

const mountEvent = 'odyssey:cyclops-mount'
const disposeEvent = 'odyssey:cyclops-dispose'
const clock = (seconds: number) =>
  [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((n) => String(n).padStart(2, '0')).join(':')
type RecordBook = { fastest?: number; accuracy?: number; perfect?: boolean }
type ScoreStore = (hard: boolean, result?: Required<RecordBook>) => RecordBook | null
export function mountCyclopsTabs(doc: Document, records?: ScoreStore) {
  const tabs = new Map<HTMLElement, () => void>()
  function attach(host: HTMLElement) {
    if (tabs.has(host)) return
    const dispose = createGame(host, records)
    function remove() {
      host.removeEventListener(disposeEvent, remove)
      tabs.delete(host)
      dispose()
    }
    tabs.set(host, remove)
    host.addEventListener(disposeEvent, remove)
  }
  const onMount = (e: Event) => {
    if (e.target instanceof HTMLElement && e.target.hasAttribute('data-cyclops-panel')) attach(e.target)
  }
  doc.addEventListener(mountEvent, onMount)
  doc.querySelectorAll<HTMLElement>('[data-cyclops-panel]').forEach(attach)
  return () => {
    doc.removeEventListener(mountEvent, onMount)
    for (const remove of tabs.values()) remove()
  }
}

function createGame(host: HTMLElement, records?: ScoreStore) {
  const books = new Map<boolean, RecordBook>()
  function readBook(hard: boolean): RecordBook {
    if (!books.has(hard)) {
      let best: RecordBook = {}
      try {
        best = records?.(hard) ?? {}
      } catch {
        /* allow offline play */
      }
      books.set(hard, best)
    }
    return books.get(hard)!
  }
  const doc = host.ownerDocument,
    win = doc.defaultView!
  const shell = doc.createElement('section')
  const root = shell.attachShadow({ mode: 'open' })
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  const tr = (cn: string, en: string) => (english ? en : cn)
  const title = tr('独眼巨人之窟', 'Cave of the Cyclops')
  root.innerHTML = `<style>${css}</style>
    <main>
      <header>
        <div class="hearts"></div>
        <div class="health" role="meter" aria-label="${tr('巨人生命', 'Cyclops HP')}" aria-valuemin="0" aria-valuemax="300"><i></i></div>
        <div class="timer"></div>
        <button class="sound"><svg viewBox="0 0 16 16"><path d="M1 6h3l4-4v12l-4-4H1Z"/><path class="waves" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
        <button class="pause"><svg viewBox="0 0 16 16"><path/></svg></button>
      </header>
      <article>
        <div class="eye"><svg viewBox="0 0 40 18"><path d="M0 8h5V6h4V4h4V2h14v2h4v2h4v2h5v2h-5v2h-4v2h-4v2H13v-2H9v-2H5v-2H0Z"/><path fill="var(--paper)" d="M9 8h4V6h3V4h8v2h3v2h4v2h-4v2h-3v2h-8v-2h-3v-2H9Z"/><circle cx="20" cy="9" r="4"/></svg></div>
        <div class="field"><canvas tabindex="0" aria-label="${title}"></canvas></div>
        <aside hidden><h2></h2><p></p></aside>
      </article>
      <footer><strong></strong><span aria-live="polite"></span><nav></nav></footer>
    </main>`
  host.append(shell)
  const find = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!
  const canvas = find<HTMLCanvasElement>('canvas'),
    ctx = canvas.getContext('2d')!,
    field = find('.field')
  const pauseBtn = find<HTMLButtonElement>('.pause'),
    soundBtn = find<HTMLButtonElement>('.sound')
  const hearts = find('.hearts'),
    health = find('.health'),
    bar = find('.health i'),
    timer = find('.timer')
  const heading = find('strong'),
    subtitle = find('footer span'),
    nav = find('nav'),
    overlay = find('aside')
  const reduce = win.matchMedia('(prefers-reduced-motion: reduce)')
  const sound = new CaveSound(),
    assets = loadArt()
  const keys = new Set<string>(),
    controller = new AbortController(),
    opts = { signal: controller.signal }
  const make = (hard = false) => new CaveGame(hard, (key) => sound.play(key))
  let game = make(),
    paused = false,
    ready = false,
    visible = false,
    hovering = false
  let pointer: number | undefined,
    raf = 0,
    last = 0,
    debt = 0,
    lastDisplay = '',
    lastStep = 0
  let lastScene: Scene = 'title'
  function button(label: string, action: () => void) {
    const b = doc.createElement('button')
    b.textContent = label
    b.type = 'button'
    b.onclick = () => {
      action()
      canvas.focus({ preventScroll: true })
    }
    nav.append(b)
  }
  function label(b: HTMLElement, text: string) {
    b.title = text
    b.setAttribute('aria-label', text)
  }
  function clearInput() {
    keys.clear()
    game.cancel()
    hovering = false
    if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer)
    pointer = undefined
  }
  function begin(hard = false, skip = false) {
    clearInput()
    paused = false
    lastStep = 0
    game = make(hard)
    size()
    game.enter(skip)
    last = 0
    debt = 0
    display()
    schedule()
  }
  function restart() {
    begin(game.hard, true)
  }
  function pause(value: boolean) {
    if (paused === value || ['title', 'won', 'lost'].includes(game.scene)) return
    clearInput()
    paused = value
    last = 0
    debt = 0
    display()
    if (!value) {
      canvas.focus({ preventScroll: true })
      schedule()
    }
  }
  function finish() {
    const book = readBook(game.hard)
    const best = {
      fastest: Math.min(game.time, book.fastest || Infinity),
      accuracy: Math.max(Math.round((100 * game.hits) / Math.max(1, game.shots)), book.accuracy || 0),
      perfect: !!book.perfect || game.lives === 3
    }
    books.set(game.hard, best)
    try {
      books.set(game.hard, records?.(game.hard, best) ?? best)
    } catch {
      /* keep unlocked modes available in this tab even on a read-only disk */
    }
  }
  function display() {
    const g = game,
      s = g.scene,
      ended = s === 'won' || s === 'lost'
    if (lastScene !== s && ended) {
      clearInput()
      if (s === 'won') finish()
    }
    lastScene = s
    const hurt = g.immune > 1.1
    const summary = ended && g.age > (s === 'won' && !reduce.matches ? 1.9 : 0.9)
    const state = [s, g.phase, g.attack, g.rage, hurt, paused, g.hard, sound.on, ready, summary].join()
    if (timer.textContent !== clock(g.time)) timer.textContent = clock(g.time)
    if (health.getAttribute('aria-valuenow') !== String(g.hp)) {
      bar.style.transform = 'scaleX(' + g.hp / maxHealth + ')'
      health.setAttribute('aria-valuenow', String(g.hp))
    }
    const lives = '♥'.repeat(g.lives) + '♡'.repeat(3 - g.lives)
    if (hearts.textContent !== lives) hearts.textContent = lives
    if (state === lastDisplay) return
    lastDisplay = state
    shell.dataset.scene = s
    nav.replaceChildren()
    label(soundBtn, sound.on ? tr('静音', 'Mute') : tr('开启音效', 'Enable sound'))
    root.querySelector('.waves')!.setAttribute('d', sound.on ? 'M10 5q3 3 0 6M12 3q5 5 0 10' : 'M10 6l5 5m0-5-5 5')
    label(pauseBtn, paused ? tr('继续', 'Resume') : tr('暂停', 'Pause'))
    pauseBtn.hidden = s === 'title' || ended
    pauseBtn.querySelector('path')!.setAttribute('d', paused ? 'M4 2v12l10-6Z' : 'M3 2h4v12H3ZM10 2h4v12h-4Z')
    canvas.toggleAttribute('data-live', !paused && g.active)
    overlay.hidden = !paused && !summary
    let head = '',
      sub = '',
      message = '',
      detail = ''
    const again = tr('再来一局', 'Retry'),
      back = tr('返回洞口', 'Title')
    const home = () => {
      game = make()
      paused = false
      lastStep = 0
      clearInput()
      size()
      display()
      schedule()
    }
    const hard = () => button(tr('噩梦模式', 'Nightmare'), () => begin(true, true))
    if (!ready) {
      sub = tr('进入山洞…', 'Entering…')
    } else if (paused) {
      message = tr('已暂停', 'Paused')
      detail = tr(
        'WASD 移动 · 按住左键蓄力\n松开发射，命中独眼造成三倍伤害',
        'WASD to move · Hold to charge\nRelease to shoot · Eye hits deal 3×'
      )
      button(tr('继续战斗', 'Resume'), () => pause(false))
      button(back, home)
    } else if (s === 'title') {
      head = title
      button(tr('进入山洞', 'Enter cave'), () => begin())
      if (readBook(false).fastest) hard()
    } else if (s === 'enter') {
      sub = tr('奥德修斯循着鼾声，走向洞穴深处。', 'Odysseus follows the sound of snoring.')
      button(tr('跳过', 'Skip'), () => game.enter(true))
    } else if (s === 'sleep') {
      head = tr('巨人睡着了。', 'The giant sleeps.')
      sub = tr('瞄准巨人 · 按住左键蓄力，松开发射', 'Aim at the giant · Hold and release')
    } else if (s === 'wake') {
      head = tr('“谁在那儿？”', '“Who goes there?”')
      sub = tr('W A S D 移动 · 躲开斜线区域', 'WASD to dodge the hatched area')
    } else if (ended) {
      const book = readBook(g.hard)
      message = s === 'won' ? tr('逃出生天', 'Escaped') : tr('倒在洞中', 'Defeated')
      const accuracy = Math.round((g.hits / Math.max(1, g.shots)) * 100)
      detail =
        tr('用时 ', 'Time ') +
        clock(g.time) +
        '  ·  ' +
        tr('命中率 ', 'Accuracy ') +
        accuracy +
        '%\n' +
        tr('命中独眼 ', 'Eye hits ') +
        g.eyes +
        (s === 'won' && g.lives === 3 ? tr('  ·  无伤通关', '  ·  Flawless') : '')
      if (book.fastest)
        detail +=
          '\n' +
          tr('最快 ', 'Best ') +
          clock(book.fastest) +
          '  ·  ' +
          tr('最准 ', 'Best aim ') +
          book.accuracy +
          '%' +
          (book.perfect ? '  ★' : '')
      sub = s === 'won' ? tr('洞口重见天光。', 'Daylight at last.') : tr('空格键快速重试', 'Space to retry')
      button(again, restart)
      if (!g.hard && readBook(false).fastest) hard()
      button(back, home)
    } else {
      const warnings = { sweep: tr('横扫', 'Sweep'), slam: tr('重砸', 'Slam'), rush: tr('冲撞', 'Charge') }
      head = hurt
        ? tr('受伤了，快走！', 'Hit! Move!')
        : g.phase === 'warn'
          ? warnings[g.attack] + '！'
          : g.phase === 'stunned'
            ? tr('巨人眩晕', 'Stunned')
            : g.rage
              ? tr('巨人狂暴', 'Enraged')
              : g.hard
                ? tr('噩梦模式', 'Nightmare')
                : tr('波吕斐摩斯', 'Polyphemus')
      sub =
        g.phase === 'warn'
          ? tr('躲开斜线区域', 'Dodge the hatching')
          : tr('WASD 移动 · 蓄力射击 · 独眼 ×3', 'WASD · Hold to shoot · Eye ×3')
    }
    find('aside h2').textContent = message
    find('aside p').textContent = detail
    heading.hidden = !head
    heading.textContent = head
    subtitle.hidden = !sub
    subtitle.textContent = sub
    nav.hidden = !nav.childElementCount
  }

  function draw() {
    if (ready && visible) render(ctx, game, assets, reduce.matches, hovering)
  }
  function schedule() {
    if (ready && visible && !paused && !raf) raf = win.requestAnimationFrame(frame)
  }
  function frame(now: number) {
    raf = 0
    if (!visible || paused) return
    const passive = game.scene === 'title' || (game.scene === 'sleep' && !game.shot && !game.charging)
    if (passive && now - last < 40) {
      schedule()
      return
    }
    debt += last ? Math.min(0.08, (now - last) / 1000) : 0
    last = now
    const down = (key: string) => Number(keys.has('Key' + key))
    while (debt >= step) {
      game.tick(step, down('D') - down('A'), down('S') - down('W'))
      debt -= step
    }
    if (game.scene === 'enter' && game.age > lastStep + 0.43) {
      lastStep = game.age
      sound.play('step')
    }
    display()
    draw()
    if ((game.scene === 'won' || game.scene === 'lost') && game.age > 2) return
    schedule()
  }
  function size() {
    const w = field.clientWidth,
      h = field.clientHeight
    const show = host.dataset.cyclopsPanel === 'active' && !doc.hidden && w > 0 && h > 0
    if (!show && visible) pause(true)
    visible = show
    if (!visible) return
    game.resize(w, h)
    const zoom = Math.min(w / game.width, h / game.height)
    canvas.width = Math.round(game.width * 1.5)
    canvas.height = Math.round(game.height * 1.5)
    canvas.style.width = Math.floor(game.width * zoom) + 'px'
    canvas.style.height = Math.floor(game.height * zoom) + 'px'
    last = 0
    draw()
    schedule()
  }
  function theme() {
    shell.toggleAttribute('data-night', !!host.closest('[data-odyssey-theme=dark],[data-ds-dark-theme]'))
  }
  const resize = new ResizeObserver(size),
    visibility = new MutationObserver(size),
    appearance = new MutationObserver(theme)
  resize.observe(field)
  visibility.observe(host, { attributes: true, attributeFilter: ['data-cyclops-panel'] })
  for (const el of [doc.body, doc.documentElement])
    appearance.observe(el, { attributes: true, attributeFilter: ['data-odyssey-theme', 'data-ds-dark-theme'] })
  theme()
  size()
  display()
  Promise.all(assets.map((img) => img.decode()))
    .then(() => {
      if (!controller.signal.aborted) {
        ready = true
        display()
        size()
      }
    })
    .catch(() => {
      subtitle.textContent = tr('加载失败，请重新打开页签', 'Reload this tab to try again')
    })

  function aim(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    game.aim = {
      x: clamp((e.clientX - r.left) / r.width, 0, 1) * game.width,
      y: clamp((e.clientY - r.top) / r.height, 0, 1) * game.height
    }
    hovering = true
  }
  canvas.onpointerdown = (e) => {
    if (!ready || paused || !visible || e.button !== 0 || pointer !== undefined) return
    canvas.focus({ preventScroll: true })
    if (game.scene === 'title') {
      begin()
      return
    }
    if (game.scene === 'enter') {
      game.enter(true)
      return
    }
    if (!game.active) return
    aim(e)
    game.pull()
    if (game.charging) {
      pointer = e.pointerId
      canvas.setPointerCapture(pointer)
    }
  }
  canvas.onpointermove = (e) => {
    if (pointer === undefined || pointer === e.pointerId) aim(e)
  }
  canvas.onpointerleave = () => {
    hovering = false
  }
  canvas.onpointerup = (e) => {
    if (e.pointerId !== pointer) return
    pointer = undefined
    const r = canvas.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      clearInput()
      return
    }
    aim(e)
    game.release()
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (e.pointerId === pointer) clearInput()
  }
  function key(e: KeyboardEvent) {
    if (e.type === 'keyup') keys.delete(e.code)
    if (
      !visible ||
      !ready ||
      doc.activeElement !== shell ||
      root.activeElement !== canvas ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey
    )
      return
    if (!['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'Escape', 'KeyP', 'Enter'].includes(e.code)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'keyup') return
    if (e.repeat) return
    if (e.code === 'KeyP' || e.code === 'Escape') {
      pause(!paused)
      return
    }
    if (e.code === 'Space' || e.code === 'Enter') {
      if (paused) pause(false)
      else if (game.scene === 'title') begin()
      else if (game.scene === 'enter') game.enter(true)
      else if (game.scene === 'won' || game.scene === 'lost') restart()
      return
    }
    if (!paused) keys.add(e.code)
  }
  win.addEventListener('keydown', key, { ...opts, capture: true })
  win.addEventListener('keyup', key, { ...opts, capture: true })
  win.addEventListener('blur', () => pause(true), opts)
  doc.addEventListener('visibilitychange', size, opts)
  doc.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.composedPath().includes(shell)) pause(true)
    },
    { ...opts, capture: true }
  )
  shell.addEventListener(
    'focusout',
    () =>
      queueMicrotask(() => {
        if (doc.activeElement !== shell) pause(true)
      }),
    opts
  )
  soundBtn.onclick = () => {
    sound.toggle()
    display()
    canvas.focus({ preventScroll: true })
  }
  pauseBtn.onclick = () => {
    pause(!paused)
    canvas.focus({ preventScroll: true })
  }
  return () => {
    controller.abort()
    clearInput()
    win.cancelAnimationFrame(raf)
    resize.disconnect()
    visibility.disconnect()
    appearance.disconnect()
    sound.close()
    shell.remove()
  }
}
