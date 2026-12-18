import { CaveGame, curtain, resultsAt, maxHealth, step, type Scene } from './game'
import { Movement } from './movement'
import { loadArt, render } from './draw'
import { CaveSound } from './sound'
import { CaveRun, chestMarkup, mountChest, type ChestRequest } from './chest'
import css from './cave.css?raw'
import chestCss from './chest.css?raw'
import { workspaceColorScheme } from '../workspace-surface-host'
import { invertInk } from './pixels'
import type { GameAction } from '../../shared/game-command'

type VoiceGame = {
  focus(play:(action:GameAction)=>boolean,active:boolean):void
}

const mountEvent = 'odyssey:cyclops-mount'
const disposeEvent = 'odyssey:cyclops-dispose'
const clock = (seconds: number) =>
  [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((n) => String(n).padStart(2, '0')).join(':')
type RecordBook = { fastest?: number; accuracy?: number; perfect?: boolean }
type ScoreStore = (hard: boolean, result?: Required<RecordBook>) => RecordBook | null
export function mountCyclopsTabs(doc: Document, records?: ScoreStore, request?: ChestRequest, voice?:VoiceGame) {
  const tabs = new Map<HTMLElement, () => void>()
  function attach(host: HTMLElement) {
    if (tabs.has(host)) return
    const dispose = createGame(host, records, request, voice)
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

function createGame(host: HTMLElement, records?: ScoreStore, request?: ChestRequest, voice?:VoiceGame) {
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
  const title = 'Cave of the Cyclops'
  const corners = ['nw', 'ne', 'sw', 'se']
    .map(
      (side) =>
        `<svg class="corner ${side}" aria-hidden="true" viewBox="0 0 24 24" shape-rendering="crispEdges">
      <path d="M0 0h4v2h2v2h2V1h2v5h3V4h3V2h4v2h-3v2h-2v2h7v2h-8v2h-2v2h-2v8H8v-7H6v2H4v3H2v-4h2v-3h2v-3H1V8h3V6H2V4H0ZM14 14h3v2h2v3h-3v-2h-2ZM2 22h2v2H2ZM22 2h2v2h-2Z"/>
      <path fill="var(--paper)" d="M6 6h4v4H6z"/>
    </svg>`
    )
    .join('')
  root.innerHTML = `<style>${chestCss}${css}</style>
    <main lang="en">
      <header>
        <div class="hearts"></div>
        <div class="stage" aria-hidden="true"></div>
        <div class="health" role="meter" aria-label="Cyclops HP" aria-valuemin="0" aria-valuemax="${maxHealth}"><i></i></div>
        <div class="timer"></div>
        <button class="sound"><svg viewBox="0 0 16 16"><path d="M1 6h3l4-4v12l-4-4H1Z"/><path class="waves" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
        <button class="pause"><svg viewBox="0 0 16 16"><path/></svg></button>
      </header>
      <article>
        ${corners}
        <h1>${title}</h1>
        <div class="eye" aria-hidden="true"><svg viewBox="0 0 40 18"><path d="M0 8h5V6h4V4h4V2h14v2h4v2h4v2h5v2h-5v2h-4v2h-4v2H13v-2H9v-2H5v-2H0Z"/><path fill="var(--paper)" d="M9 8h4V6h3V4h8v2h3v2h4v2h-4v2h-3v2h-8v-2h-3v-2H9Z"/><circle cx="20" cy="9" r="4"/></svg></div>
        <div class="field"><canvas tabindex="0" aria-label="${title}"></canvas></div>
        <aside hidden><h2></h2><p></p>${chestMarkup}</aside>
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
    stage = find('.stage'),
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
  const movement = new Movement()
  const keys = new Set<string>(),
    controller = new AbortController(),
    opts = { signal: controller.signal }
  const loot = find('.loot')
  const chest =
    request &&
    mountChest(
      loot,
      request,
      (cue) => {
        if (cue !== 'treasure') sound.start()
        sound.play(cue)
      },
      reduce
    )
  let run: CaveRun | undefined
  function restoreChest() {
    void chest?.restore().then(() => {
      if (game.scene === 'title' && !loot.hidden) overlay.hidden = false
    })
  }
  const make = (hard = false) => new CaveGame(hard, (key) => sound.play(key), run?.next)
  let game = make(),
    paused = false,
    ready = false,
    visible = false
  let pointer: number | undefined,
    raf = 0,
    last = 0,
    debt = 0,
    lastDisplay = ''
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
  function cancelDraw() {
    const captured = pointer
    pointer = undefined
    if (game.charging) run?.log.cancel()
    game.cancel()
    if (captured !== undefined && canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured)
  }
  // Voice and physical keys have independent lifetimes. Releasing a spoken
  // movement must not release a key that is still held by the player.
  const spokenKeys=new Set<string>()
  let voiceTimer:number|undefined, voicePull=false
  function releaseVoice() {
    spokenKeys.clear()
    win.clearTimeout(voiceTimer)
    if (voicePull && pointer===undefined) cancelDraw()
    voicePull=false
  }
  function voiceFocused() {
    return ready && visible && !controller.signal.aborted && doc.hasFocus() &&
      host.dataset.cyclopsPanel==='active' && doc.activeElement===shell && root.activeElement===canvas
  }
  function syncVoice() {
    const focused=voiceFocused()
    if (!focused) releaseVoice()
    voice?.focus(playVoice,focused)
  }
  function playVoice(action:GameAction) {
    releaseVoice()
    if (action.kind==='release') return true
    if (!voiceFocused()) return false
    if (action.kind==='pause') pause(true)
    else if (action.kind==='resume' && paused) pause(false)
    else if ((action.kind==='start' || action.kind==='keys' && action.keys[0]==='Space') && game.scene==='title') begin()
    else if (action.kind==='retry' && (game.scene==='won' || game.scene==='lost')) restart()
    else if (paused) return false
    else if (action.kind==='skip' && game.scene==='enter') game.enter(true)
    else if (action.kind==='attack' && game.active && pointer===undefined && !game.charging) {
      run?.log.pull()
      game.pull()
      voicePull=game.charging
      voiceTimer=win.setTimeout(()=>{
        if (!voiceFocused() || !voicePull || !game.charging || pointer!==undefined) return releaseVoice()
        voicePull=false
        run?.log.release(game.aim.x,game.aim.y)
        game.release()
      },480)
    } else if (action.kind==='keys' && game.scene==='fight') {
      const map:Record<string,string>={Up:'W',Down:'S',Left:'A',Right:'D',W:'W',S:'S',A:'A',D:'D'}
      if (!action.keys.every(key=>Object.hasOwn(map,key))) return false
      for (const key of action.keys) spokenKeys.add('Key'+map[key])
      voiceTimer=win.setTimeout(releaseVoice,Math.min(3000,action.ms))
    } else return false
    return true
  }
  function clearInput() {
    releaseVoice()
    keys.clear()
    movement.reset()
    cancelDraw()
  }
  function begin(hard = false, skip = false) {
    clearInput()
    paused = false
    sound.start()
    const ambient = game.ambient
    chest?.reset()
    run = request ? new CaveRun(request, hard) : undefined
    game = make(hard)
    game.ambient = ambient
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
    if (value) draw()
    if (!value) {
      canvas.focus({ preventScroll: true })
      schedule()
    }
  }
  function finish() {
    if (run) chest?.win(run)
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
    const summary = ended && g.age > resultsAt(s, reduce.matches)
    const state = [s, g.atGate, g.phase, g.attack, g.stage, hurt, paused, g.hard, sound.on, ready, summary].join()
    if (timer.textContent !== clock(g.time)) timer.textContent = clock(g.time)
    if (health.getAttribute('aria-valuenow') !== String(g.hp)) {
      bar.style.transform = 'scaleX(' + g.hp / maxHealth + ')'
      health.setAttribute('aria-valuenow', String(g.hp))
      health.setAttribute('aria-valuetext', `Phase ${g.stage} · ${g.hp} of ${maxHealth} HP`)
      stage.textContent = 'I'.repeat(g.stage)
    }
    const lives = '♥'.repeat(g.lives) + '♡'.repeat(3 - g.lives)
    if (hearts.textContent !== lives) hearts.textContent = lives
    if (state === lastDisplay) return
    lastDisplay = state
    syncSound()
    shell.dataset.scene = s
    shell.toggleAttribute('data-gate', g.atGate)
    nav.replaceChildren()
    label(soundBtn, sound.on ? 'Mute' : 'Enable sound')
    root.querySelector('.waves')!.setAttribute('d', sound.on ? 'M10 5q3 3 0 6M12 3q5 5 0 10' : 'M10 6l5 5m0-5-5 5')
    label(pauseBtn, paused ? 'Resume' : 'Pause')
    pauseBtn.hidden = s === 'title' || ended
    pauseBtn.querySelector('path')!.setAttribute('d', paused ? 'M4 2v12l10-6Z' : 'M3 2h4v12H3ZM10 2h4v12h-4Z')
    canvas.toggleAttribute('data-live', !paused && g.active)
    overlay.hidden = !summary && (s !== 'title' || loot.hidden)
    let head = '',
      sub = '',
      message = '',
      detail = ''
    const again = 'Retry',
      back = 'Title'
    const home = () => {
      run = undefined
      game = make()
      restoreChest()
      paused = false
      clearInput()
      size()
      display()
      schedule()
    }
    const hard = () => button('Nightmare', () => begin(true, true))
    if (!ready) {
      sub = 'Entering…'
    } else if (paused) {
      head = 'Paused'
      button('Resume', () => pause(false))
      button(back, home)
    } else if (g.atGate) {
      sub =
        'You are Odysseus, far from Ithaca. Your men fall silent. From the dark comes a breath so deep it bends the torch flames.'
      if (s === 'enter') button('Skip', () => game.enter(true))
      else {
        button('Enter Cave', () => begin())
        if (readBook(false).fastest) hard()
      }
    } else if (s === 'sleep') {
      head = 'The giant sleeps'
      sub = 'Aim at the giant. Hold to draw, release to shoot.'
    } else if (s === 'wake') {
      head = 'Who goes there?'
      sub = 'Use WASD to dodge the striped area.'
    } else if (ended) {
      const book = readBook(g.hard)
      message = s === 'won' ? 'Escaped' : 'Defeated'
      const accuracy = Math.round((g.hits / Math.max(1, g.shots)) * 100)
      detail = `Time ${clock(g.time)} · Accuracy ${accuracy}%\nEye hits ${g.eyes}`
      if (s === 'won' && g.lives === 3) detail += ' · Flawless'
      if (book.fastest)
        detail += `\nBest ${clock(book.fastest)} · Best aim ${book.accuracy}%${book.perfect ? ' ★' : ''}`
      sub = s === 'won' ? 'Daylight at last.' : 'Press Space to retry.'
      button(again, restart)
      if (!g.hard && readBook(false).fastest) hard()
      button(back, home)
    } else if (g.phase === 'roar') {
      head = g.rage ? 'Phase III' : 'Phase II'
      sub = g.rage ? 'He will chase you down.' : 'The giant roars.'
    } else if (g.phase === 'pound') {
      head = 'Brace yourself'
      sub = 'Watch the ceiling.'
    } else if (g.phase === 'pursue') {
      head = 'In pursuit'
      sub = 'Keep moving. He strikes twice.'
    } else if (g.phase === 'warn') {
      const warnings = {
        sweep: 'Sweep!',
        slam: 'Slam!',
        rush: 'Charge!',
        rockfall: 'Rockfall!',
        combo: 'Heavy blow!'
      }
      head = warnings[g.attack]
      sub =
        g.attack === 'combo'
          ? 'Sidestep the club.'
          : g.attack === 'rockfall'
            ? 'Move clear of the shadows.'
            : 'Dodge the striped area.'
    } else {
      head = hurt
        ? 'Hit! Move!'
        : g.phase === 'stunned'
          ? 'Stunned'
          : g.rage
            ? 'Enraged'
            : g.hard
              ? 'Nightmare'
              : 'Polyphemus'
      sub = 'WASD to move · Hold to draw · Eye ×3'
    }
    find('aside h2').textContent = message
    find('aside p').textContent = detail
    heading.hidden = !head
    heading.textContent = head
    subtitle.hidden = !sub
    subtitle.textContent = sub
    nav.hidden = !nav.childElementCount
  }

  function syncSound() {
    sound.sync(game.scene, game.rage, paused || !visible || !doc.hasFocus())
  }
  let lastShade = 0
  function draw() {
    if (!ready || !visible) return
    const shade = paused ? 0 : curtain(game.scene, game.age, reduce.matches)
    if (shade !== lastShade) {
      field.style.setProperty('--curtain', String(shade))
      lastShade = shade
    }
    render(ctx, game, assets, reduce.matches)
    if (shell.dataset.theme === 'dark') invertInk(ctx)
  }
  function schedule() {
    if (ready && visible && !paused && !raf) raf = win.requestAnimationFrame(frame)
  }
  function frame(now: number) {
    raf = 0
    if (!visible || paused) return
    // Pace against the display clock. A 40 ms gate on a 60 Hz display
    // showed only every third frame, even as the mouse was moving.
    if (last && now - last < 1000 / 60 - 1) {
      schedule()
      return
    }
    debt += last ? Math.min(0.08, (now - last) / 1000) : 0
    last = now
    const down = (key: string) => Number(keys.has('Key' + key) || spokenKeys.has('Key' + key))
    while (debt >= step) {
      const { x: dx, y: dy } = movement.next(game, down('D') - down('A'), down('S') - down('W'))
      if (game.scene === 'sleep' || game.scene === 'wake' || game.scene === 'fight') run?.log.tick(dx, dy)
      game.tick(step, dx, dy)
      debt -= step
    }
    display()
    draw()
    if ((game.scene === 'won' || game.scene === 'lost') && game.age > 2.3) return
    schedule()
  }
  function size() {
    const w = field.clientWidth,
      h = field.clientHeight
    const show = host.dataset.cyclopsPanel === 'active' && !doc.hidden && w > 0 && h > 0
    if (!show && visible) pause(true)
    if (visible !== show) {
      visible = show
      syncSound()
      syncVoice()
    }
    if (!visible) return
    if (game.scene !== 'won' && game.scene !== 'lost') run?.log.size(w, h)
    game.resize(w, h)
    const zoom = Math.min(w / game.width, h / game.height)
    const pixels = Math.min(2, Math.max(1.5, zoom * win.devicePixelRatio))
    const width = Math.round(game.viewWidth * pixels)
    const height = Math.round(game.viewHeight * pixels)
    if (width !== canvas.width) canvas.width = width
    if (height !== canvas.height) canvas.height = height
    last = 0
    draw()
    schedule()
  }
  function syncTheme() {
    const theme = workspaceColorScheme(doc)
    if (shell.dataset.theme === theme) return
    shell.dataset.theme = theme
    chest?.setDark(theme === 'dark')
    // Paused and completed runs no longer have a rendering loop.
    draw()
  }
  const themes = new MutationObserver(syncTheme)
  themes.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-theme', 'data-theme', 'class'] })
  themes.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  syncTheme()
  const resize = new ResizeObserver(size),
    visibility = new MutationObserver(size)
  resize.observe(field)
  visibility.observe(host, { attributes: true, attributeFilter: ['data-cyclops-panel'] })
  size()
  display()
  restoreChest()
  Promise.all(assets.map((img) => img.decode()))
    .then(() => {
      if (!controller.signal.aborted) {
        ready = true
        syncVoice()
        display()
        size()
      }
    })
    .catch(() => {
      subtitle.textContent = 'Reload this tab to try again'
    })

  function aim(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    game.aim = game.viewPoint((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  }
  canvas.onpointerdown = (e) => {
    if (!ready || paused || !visible || e.button !== 0 || pointer !== undefined) return
    releaseVoice()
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
    run?.log.pull()
    game.pull()
    if (game.charging) {
      pointer = e.pointerId
      canvas.setPointerCapture(pointer)
    }
  }
  canvas.onpointermove = (e) => {
    if (pointer === undefined || pointer === e.pointerId) aim(e)
  }
  canvas.onpointerup = (e) => {
    if (e.pointerId !== pointer) return
    const r = canvas.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      cancelDraw()
      return
    }
    pointer = undefined
    aim(e)
    run?.log.release(game.aim.x, game.aim.y)
    game.release()
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (e.pointerId === pointer) cancelDraw()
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
    if (!paused) {
      releaseVoice()
      keys.add(e.code)
    }
  }
  win.addEventListener('keydown', key, { ...opts, capture: true })
  win.addEventListener('keyup', key, { ...opts, capture: true })
  canvas.addEventListener('focus',syncVoice,opts)
  canvas.addEventListener('blur',syncVoice,opts)
  win.addEventListener('focus',syncVoice,opts)
  win.addEventListener('blur',syncVoice,opts)
  win.addEventListener(
    'blur',
    () => {
      pause(true)
      sound.sync(game.scene, game.rage, true)
    },
    opts
  )
  win.addEventListener('focus', syncSound, opts)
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
    syncVoice()
    chest?.reset()
    clearInput()
    win.cancelAnimationFrame(raf)
    resize.disconnect()
    visibility.disconnect()
    themes.disconnect()
    sound.close()
    shell.remove()
  }
}
