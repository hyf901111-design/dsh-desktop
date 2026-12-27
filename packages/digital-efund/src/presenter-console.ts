import type * as T from 'three'
import type { Projector } from './projector'
import type { mountProjectionDesk } from './projection-desk'
import { projectConsole } from './presenter-view'
import { teleprompter } from './teleprompter'
import css from './presenter.css?raw'

type Attachments = {
  player: Projector
  desk?: ReturnType<typeof mountProjectionDesk>
  icon: (name:'film'|'close') => string
  standby: HTMLCanvasElement
}
export function mountConsole(root: HTMLElement, {player, desk, icon, standby}: Attachments) {
  const get = <V extends HTMLElement = HTMLButtonElement>(id: string) => root.querySelector<V>('#' + id)!
  const style = document.createElement('style')
  style.textContent = css
  root.append(style)
  const pad = document.createElement('section')
  pad.id = 'lectern-panel'
  pad.setAttribute('aria-label','演讲台')
  pad.hidden = true
  pad.innerHTML = `
    <header id="glass-keys">
      <div id="source-keys">
        <button id="monitor-key" aria-label="播放器" title="播放器">${icon('film')}</button>
        <span id="playing-title"></span>
      </div>
      <div id="speaker-keys">
        <button id="prompt-key" aria-label="提词器" title="提词器">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">
            <path d="M2 4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7v2h4v2H7v-2h4v-2H4a2 2 0 0 1-2-2zm4 2v2h12V6zm0 5v2h8v-2z"/>
          </svg>
          <span>提词器</span>
        </button>
      </div>
    </header>
    <div id="player-bay" role="group" aria-label="播放器">
      <button id="monitor-preview" aria-label="监看放映画面"><canvas id="confidence"></canvas></button>
      <div id="monitor-controls" class="hardware-strip">
        <button id="end-still" aria-label="结束放映" title="结束放映" hidden>${icon('close')}</button>
      </div>
    </div>
    <div id="prompt-bay" role="group" aria-label="提词器"></div>`
  root.append(pad)
  const sources = get('present-media')
  const pane = get<HTMLElement>('film-list')
  const monitor = get('monitor-preview')
  const caption = get('playing-title')
  const notes = teleprompter(get('prompt-bay'))
  const strip = get('monitor-controls')
  const end = get('end-still')
  const mirror = get<HTMLCanvasElement>('confidence')
  const brush = mirror.getContext('2d', {alpha:false})!
  const deck = root.querySelector<HTMLElement>('#page-deck')
  const transport = get('transport')
  const bay = get('player-bay')
  const filmKey = get('monitor-key')
  const cueKey = get('prompt-key')
  desk?.narrator.attach(get('speaker-keys'), get<HTMLTextAreaElement>('cue-text'))
  bay.append(pane)

  let bounds: ReturnType<typeof projectConsole> | undefined
  let width = 0, height = 0
  let previous: CanvasImageSource | undefined, frameTime = -1
  function switchTo(prompt: boolean) {
    pad.toggleAttribute('data-prompt', prompt)
    filmKey.setAttribute('aria-pressed',String(!prompt))
    cueKey.setAttribute('aria-pressed',String(prompt))
    if (bounds?.compact && !prompt) notes.pause()
    if (prompt) notes.refresh()
  }
  switchTo(false)
  filmKey.onclick = () => switchTo(false)
  cueKey.onclick = () => {
    switchTo(true)
    if (!bounds?.compact) get('cue-text').focus({ preventScroll:true })
  }
  end.onclick = () => { desk?.end(); player.end() }
  monitor.onpointermove = event => desk?.board?.monitor(event)
  monitor.onpointerleave = () => desk?.board?.leave()
  monitor.onclick = event => {
    if (player.video) player.toggle()
    else if (desk?.board && event.detail) desk.board.monitor(event)
    else if (!desk?.read()) sources.click()
  }
  function controls(onPad: boolean) {
    desk?.narrator.dock(onPad)
    const parent = onPad ? strip : root
    if (deck && deck.parentNode !== parent) parent.append(deck)
    if (transport.parentNode !== parent) parent.append(transport)
  }
  function show(visible: boolean) {
    pad.hidden = !visible
    root.toggleAttribute('data-presenting', visible)
    controls(visible)
    const keys = visible ? get('source-keys') : get('cinema-bar')
    keys.append(sources)
    if (visible) {
      width = height = 0
      switchTo(false)
    } else {
      bounds = undefined
      notes.pause()
    }
  }
  function paint() {
    const source = player.source ?? standby
    const movie = source instanceof HTMLVideoElement
    const time = movie ? source.currentTime : -1
    if (source === previous && time === frameTime) return
    const w = movie ? source.videoWidth : source.width
    const h = movie ? source.videoHeight : source.height
    if (!w || !h || (movie && source.readyState < 2)) return
    if (source !== previous) {
      const scale = Math.min(1, 1200 / w, 700 / h)
      mirror.width = Math.max(1, Math.round(w * scale))
      mirror.height = Math.max(1, Math.round(h * scale))
    }
    brush.drawImage(source,0,0,mirror.width,mirror.height)
    frameTime = time
    previous = source
  }
  function sync() {
    const book = desk?.current
    notes.follow(book, player.material)
    desk?.narrator.refresh()
    if (!player.source && previous && previous !== standby) {
      previous = undefined
      frameTime = -1
      mirror.width = mirror.height = 1
    }
    const text = book?.title ?? player.material?.name ?? ''
    if (caption.textContent !== text) caption.title = caption.textContent = text
    const label = player.video ? (player.video.paused ? '播放' : '暂停') : book?.board
      ? '点击操作组件，滚动浏览看板' : book ? '放大阅读' : '选择放映内容'
    if (label !== monitor.title) {
      monitor.title = label
      monitor.setAttribute('aria-label', '监看画面')
    }
    end.hidden = !!book || !player.loaded || !!player.video
    strip.hidden = !player.loaded && !player.video
  }
  function update(camera: T.Camera) {
    if (pad.hidden) return
    const full = root.hasAttribute('data-reading')
    controls(!full)
    if (full) { notes.pause(); return }
    if (!bounds || width !== innerWidth || height !== innerHeight) {
      width = innerWidth
      height = innerHeight
      bounds = projectConsole(camera,width,height)
      pad.style.width = bounds.width+'px'
      pad.style.height = bounds.height+'px'
      pad.style.transform = bounds.transform
      pad.toggleAttribute('data-compact',bounds.compact)
      notes.refresh()
    }
    if (pane.hidden) paint()
    notes.tick()
    return bounds.compact && pad.hasAttribute('data-prompt') ? [] : bounds.drop
  }
  function clear() {
    previous = undefined
    frameTime = -1
    mirror.width = 1
    mirror.height = 1
    caption.textContent = caption.title = ''
    notes.reset()
  }
  return {
    show, update, clear, sync,
    get onlyNotes() { return !!bounds?.compact && pad.hasAttribute('data-prompt') },
    pick() { switchTo(false) },
    pause: notes.pause,
    get active() { return !pad.hidden },
  }
}
