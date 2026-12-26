const glyphs = {
  reset: 'M12 3a9 9 0 1 1-8.6 12h2.7A6.5 6.5 0 1 0 7 7.8L10 11H2V3l3.2 3.1A9 9 0 0 1 12 3z',
  play: 'M5 4.5Q5 2 7.3 3.4L20 11q1.7 1 0 2L7.3 20.6Q5 22 5 19.5Z',
  pause: 'M5 4h5v16H5zm9 0h5v16h-5z',
  slower: 'M4 11h16v2H4z',
  faster: 'M4 11h7V4h2v7h7v2h-7v7h-2v-7H4z',
}
const glyph = (key: keyof typeof glyphs) =>
  '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="'+glyphs[key]+'"/></svg>'
type Draft = { value: string; top: number }
type CuePage = { id: string; index: number; cue?: string }

// No IPC, storage or canvas attachment. Edits belong to this local speaker
// and this book, never to the original material or the projected texture.
export function teleprompter(panel: HTMLElement) {
  panel.innerHTML = `
    <div class="prompt-copy">
      <textarea id="cue-text" aria-label="本页讲稿" maxlength="24000" placeholder="写讲稿…" spellcheck="false" autocomplete="off"></textarea>
    </div>
    <div class="hardware-strip" role="group" aria-label="提词控制">
      <button id="cue-reset" title="回到开头" aria-label="回到开头">${glyph("reset")}</button>
      <button id="cue-play"></button>
      <button id="cue-slower" title="减慢滚动" aria-label="减慢滚动">${glyph("slower")}</button>
      <output id="cue-speed" aria-label="提词速度"></output>
      <button id="cue-faster" title="加快滚动" aria-label="加快滚动">${glyph("faster")}</button>
    </div>`
  const find = <T extends HTMLElement = HTMLButtonElement>(id: string) => panel.querySelector<T>('#cue-' + id)!
  const editor = find<HTMLTextAreaElement>('text')
  const start = find('play')
  const faster = find('faster')
  const slower = find('slower')
  const speed = find<HTMLOutputElement>('speed')
  const drafts = new Map<number,Draft>()
  let source: string | File | undefined
  let page = 0, velocity = 1, top = 0, last = 0
  const updateSpeed = (n: number) => {
    velocity = Math.min(3, Math.max(0.5, n))
    slower.disabled = velocity === 0.5
    faster.disabled = velocity === 3
    speed.value = velocity + '×'
  }
  function running(on: boolean) {
    last = on ? performance.now() : 0
    start.title = on ? '暂停提词' : '滚动提词'
    start.setAttribute('aria-label', start.title)
    start.setAttribute('aria-pressed', String(on))
    start.innerHTML = glyph(on ? 'pause' : 'play')
  }
  function pause() {
    if (last) running(false)
  }
  function refresh() {
    start.disabled = !editor.value.trim() ||
      (!!editor.clientHeight && editor.scrollHeight <= editor.clientHeight + 1)
    if (start.disabled) pause()
  }
  function reset() {
    pause()
    drafts.clear()
    source = undefined
    page = top = 0
    editor.value = ''
    editor.scrollTop = 0
    refresh()
  }
  function follow(book: CuePage | undefined, media: File | undefined) {
    const id = book?.id ?? media, next = book?.index ?? 0
    if (id === source && next === page) return
    pause()
    // A note prepared at the empty lectern becomes the first page's note.
    const prepared = !source ? editor.value : ''
    if (id !== source) drafts.clear()
    else drafts.set(page, { value:editor.value, top:editor.scrollTop })
    page = next
    source = id
    const edited = drafts.get(page)
    editor.value = edited?.value ?? (prepared || book?.cue || '')
    editor.scrollTop = top = edited?.top ?? 0
    refresh()
  }
  function tick() {
    if (!last || document.hidden || !panel.offsetHeight) return
    const now = performance.now()
    top += Math.max(0, Math.min(now - last, 120)) * 0.024 * velocity
    last = now
    editor.scrollTop = top
    if (top >= editor.scrollHeight - editor.clientHeight) pause()
  }
  editor.oninput = () => { pause(); refresh() }
  editor.onwheel = editor.onpointerdown = editor.onkeydown = pause
  find('reset').onclick = () => {
    pause()
    editor.scrollTop = top = 0
  }
  start.onclick = () => {
    if (last) return pause()
    const end = editor.scrollHeight - editor.clientHeight
    if (editor.scrollTop >= end - 1) editor.scrollTop = 0
    top = editor.scrollTop
    running(true)
  }
  slower.onclick = () => updateSpeed(velocity - 0.25)
  faster.onclick = () => updateSpeed(velocity + 0.25)
  updateSpeed(1)
  running(false)
  refresh()
  return { follow, tick, reset, pause, refresh }
}
