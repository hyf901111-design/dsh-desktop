import type { ProjectionLink, ReadingAction, ReadingState, ReadingUpdate } from './projection-link'

type Page = { id: string; index: number; count: number; cue?: string }
const icons = {
  read: 'M3 9h4l6-5v16l-6-5H3zm12-2.5a6.5 6.5 0 0 1 0 11v-3a4 4 0 0 0 0-5zm2-4a11 11 0 0 1 0 19v-2.8a8.5 8.5 0 0 0 0-13.4z',
  pause: 'M5 4h5v16H5zm9 0h5v16h-5z',
  resume: 'M5 4.5Q5 2 7.3 3.4L20 11q1.7 1 0 2L7.3 20.6Q5 22 5 19.5Z',
}

export function lecternReading(
  link: ProjectionLink, deck: HTMLElement, signal: AbortSignal, message: (text:string) => void,
  current: () => Page | undefined, nextPage: () => Promise<void>, busy: () => boolean,
) {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'cue-narrate'
  button.hidden = true
  let editor: HTMLTextAreaElement | undefined, header: HTMLElement | undefined
  let sequence = 0
  let run: Pick<ReadingAction, 'book' | 'index' | 'run'> | undefined
  let state: ReadingState = 'idle'
  let docked = false
  function refresh() {
    const book = current()
    const on = state === 'playing' || state === 'loading'
    const label = state === 'loading' ? '合成中' : on ? '暂停' : state === 'paused' ? '继续' : '朗读'
    const title = on ? '暂停朗读' : state === 'paused' ? '继续朗读' : '朗读备注'
    button.hidden = !book || (!docked && !run)
    button.disabled = busy() || !editor?.value.trim()
    button.title = !editor?.value.trim() ? '本页没有备注，可在提词器中填写讲稿' :
      on ? title : title + '，读完自动翻页。同场观众也能听到。'
    button.setAttribute('aria-label', title)
    button.setAttribute('aria-pressed', String(on))
    if (button.dataset.state === state) return
    button.dataset.state = state
    const path = on ? icons.pause : state === 'paused' ? icons.resume : icons.read
    button.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="'+path+'"/></svg><span>'+label+'</span>'
  }
  function stop() {
    sequence++
    const token = run
    run = undefined
    state = 'idle'
    if (token) void link.project({op:'narrate', ...token, action:'stop'}).catch(() => {})
    refresh()
  }
  async function command(action: 'start' | 'pause' | 'resume') {
    const book = current()
    if (!book || !editor?.value.trim() || busy() || signal.aborted) return
    if (action === 'start') run = {book:book.id, index:book.index, run:++sequence}
    const token = run
    if (!token) return
    state = action === 'pause' ? 'paused' : 'loading'
    refresh()
    try {
      await link.project({ op:'narrate', ...token, action,
        draft:action === 'start' && editor.value !== book.cue ? editor.value : undefined })
    } catch (error) {
      if (token !== run) return
      stop()
      message(error instanceof Error ? error.message : '朗读暂不可用，请稍后再试。')
    }
  }
  async function receive(event: Event) {
    const update = (event as CustomEvent<ReadingUpdate>).detail
    const page = current()
    if (!run || !page || run.run !== update.run || page.id !== update.book || page.index !== update.index) return
    state = update.state
    if (state !== 'finished') {
      if (state === 'idle') run = undefined
      refresh()
      if (update.error) message(update.error)
      return
    }
    const token = run
    if (page.index + 1 >= page.count) { stop(); return }
    state = 'loading'
    await nextPage()
    // A manual page turn, replacement, edited script or handoff wins over
    // the auto-turn, even while the next raster is still decoding.
    if (run !== token || signal.aborted) return
    if (current() !== page || page.index !== token.index + 1 || !editor?.value.trim() || document.hidden) {
      stop()
      return
    }
    await command('start')
  }
  button.onclick = () => void command(!run ? 'start' : state === 'paused' ? 'resume' : 'pause')
  window.addEventListener('odyssey:lectern-reading', receive, {signal})
  return {
    attach(place: HTMLElement, input: HTMLTextAreaElement) {
      header = place
      editor = input
      editor.addEventListener('input', stop, {signal})
      refresh()
    },
    dock(onPad: boolean) {
      if (!header || (docked === onPad && button.parentNode)) return
      docked = onPad
      if (onPad) header.append(button)
      else deck.insertBefore(button, deck.querySelector('#page-prev'))
      refresh()
    },
    refresh, stop,
  }
}
