import type { ProjectionLink, ReadingAction, ReadingState, ReadingUpdate } from './projection-link'

type Page = { id: string; index: number; count: number; cue?: string }
// The page and its sound waves stay visible through pause and resume.
// Reserve the transport triangle for films.
const scriptVoice = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
  <path fill-rule="evenodd" d="M3 2h6.8L15 7.2V20a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm6 2v3a1 1 0 0 0 1 1h3zM4 10v2h8v-2zm0 4v2h6v-2z"/>
  <path d="M16.6 8a1.05 1.05 0 0 1 1.5.1 6 6 0 0 1 0 7.8 1.06 1.06 0 1 1-1.6-1.4 3.9 3.9 0 0 0 0-5 1.06 1.06 0 0 1 .1-1.5Z"/>
  <path d="M19.45 5.2a1.06 1.06 0 0 1 1.5.12 10.3 10.3 0 0 1 0 13.36 1.07 1.07 0 0 1-1.62-1.4 8.16 8.16 0 0 0 0-10.56 1.07 1.07 0 0 1 .12-1.52Z"/>
</svg>`

export function lecternReading(
  link: ProjectionLink, deck: HTMLElement, signal: AbortSignal, message: (text:string) => void,
  current: () => Page | undefined, nextPage: () => Promise<void>, busy: () => boolean,
) {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'cue-narrate'
  button.innerHTML = scriptVoice + '<span></span>'
  const caption = button.querySelector('span')!
  button.hidden = true
  let editor: HTMLTextAreaElement | undefined, header: HTMLElement | undefined
  let sequence = 0
  let run: Pick<ReadingAction, 'book' | 'index' | 'run'> | undefined
  let state: ReadingState = 'idle'
  let docked = false
  let automatic: { resolve(): void; reject(error: Error): void } | undefined
  function refresh() {
    const book = current()
    const on = state === 'playing' || state === 'loading'
    const title = automatic ? '结束自动演讲' : on ? '暂停朗读' : state === 'paused' ? '继续朗读' : '自动朗读'
    button.hidden = !book || (!docked && !run)
    button.disabled = busy() || !editor?.value.trim()
    button.title = !editor?.value.trim() ? '本页没有备注，可在提词器中填写讲稿' :
      on ? title : '用我的分身音色朗读备注，读完自动翻页。同场观众也能听到。'
    button.setAttribute('aria-label', title)
    button.setAttribute('aria-pressed', String(on))
    if (button.dataset.state === state) return
    button.dataset.state = state
    caption.textContent = state === 'loading' ? '合成中…' : title
  }
  function stop(reason = '朗读已被手动中断。') {
    automatic?.reject(Error(reason))
    automatic = undefined
    sequence++
    const token = run
    run = undefined
    state = 'idle'
    if (token) void link.project({op:'narrate', ...token, action:'stop'}).catch(() => {})
    refresh()
  }
  async function command(action: 'start' | 'pause' | 'resume') {
    const book = current()
    if (automatic && (!book?.cue?.trim() || editor?.value !== book.cue))
      return stop('第 ' + ((book?.index ?? 0) + 1) + ' 页缺少备注或讲稿已修改。')
    if (!book || !editor?.value.trim() || busy() || signal.aborted) {
      if (automatic) stop('暂时无法朗读当前页。')
      return
    }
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
      const reason = error instanceof Error ? error.message : '朗读暂不可用，请稍后再试。'
      stop(reason)
      message(reason)
    }
  }
  async function receive(event: Event) {
    const update = (event as CustomEvent<ReadingUpdate>).detail
    const page = current()
    if (!run || !page || run.run !== update.run || page.id !== update.book || page.index !== update.index) return
    state = update.state
    if (state !== 'finished') {
      if (automatic && (state === 'idle' || state === 'paused' || update.error))
        return stop(update.error || '朗读已中断。')
      if (state === 'idle') run = undefined
      refresh()
      if (update.error) message(update.error)
      return
    }
    const token = run
    if (page.index + 1 >= page.count) {
      automatic?.resolve()
      automatic = undefined
      stop()
      return
    }
    state = 'loading'
    try { await nextPage() }
    catch { if (run === token) stop('下一页加载失败。'); return }
    // A manual page turn, replacement, edited script or handoff wins over
    // the auto-turn, even while the next raster is still decoding.
    if (run !== token || signal.aborted) return
    if (current() !== page || page.index !== token.index + 1 || !editor?.value.trim() || document.hidden) {
      stop(!editor?.value.trim() ? '第 ' + (page.index + 1) + ' 页缺少备注。' : '自动翻页已中断。')
      return
    }
    await command('start')
  }
  button.onclick = () => automatic ? stop() : void command(!run ? 'start' : state === 'paused' ? 'resume' : 'pause')
  window.addEventListener('odyssey:lectern-reading', receive, {signal})
  return {
    readAll() {
      if (run || automatic) throw Error('已经在朗读。')
      return new Promise<void>((resolve, reject) => {
        automatic = { resolve, reject }
        void command('start')
      })
    },
    attach(place: HTMLElement, input: HTMLTextAreaElement) {
      header = place
      editor = input
      editor.addEventListener('input', () => stop(), {signal})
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
