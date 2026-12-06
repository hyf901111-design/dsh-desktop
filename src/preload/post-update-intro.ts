import { POST_UPDATE_INTRO_REPLAY_EVENT } from '../shared/post-update-intro'
import styles from './post-update-intro.css?inline'
import closeIcon from './explore-assets/close.svg?inline'
import light from './post-update-intro-assets/light.webp?inline'
import dark from './post-update-intro-assets/dark.webp?inline'

type WatchDemo = (origin: { x: number; y: number }) => void

function showPostUpdateIntro(doc: Document, watchDemo: WatchDemo): () => void {
  const win = doc.defaultView!
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  const copy = english
    ? { announce: 'New feature', title: 'Build your own app', body: 'Describe your idea or sketch it, then generate and publish an app.', dismiss: 'Got it', watch: 'Watch demo', close: 'Close', target: 'Create new app' }
    : { announce: '新功能上线', title: '打造专属应用', body: '想做应用只需说出想法或者画个草图，即刻生成并发布。', dismiss: '我知道了', watch: '观看演示', close: '关闭', target: '创建新应用' }

  const style = doc.createElement('style')
  style.textContent = styles
  const dialog = doc.createElement('dialog')
  dialog.className = 'ework-post-update-intro'
  dialog.dataset.uiPreserve = ''
  dialog.setAttribute('aria-labelledby', 'ework-post-update-title')
  dialog.setAttribute('aria-describedby', 'ework-post-update-copy')
  dialog.innerHTML = `
    <div class="ework-post-update-intro__media">
      <img class="ework-post-update-intro__scene" alt="" width="2760" height="1800" draggable="false">
      <div class="ework-post-update-intro__cue" aria-hidden="true">
        <span class="ework-post-update-intro__hover"></span>
        <svg class="ework-post-update-intro__cursor" viewBox="0 0 24 28" width="24" height="28">
          <path d="M2 2v20l5.4-5.3 4.4 8.1 3.6-1.9-4.4-8.2H19Z" fill="#131826" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>
        </svg>
        <span class="ework-post-update-intro__tooltip"></span>
      </div>
      <button type="button" class="ework-post-update-intro__close"></button>
    </div>
    <div class="ework-post-update-intro__body">
      <span class="ework-post-update-intro__announcement"></span>
      <h1 id="ework-post-update-title" tabindex="-1" autofocus></h1>
      <p id="ework-post-update-copy"></p>
      <div class="ework-post-update-intro__actions">
        <button type="button" class="ework-post-update-intro__dismiss"></button>
        <button type="button" class="ework-post-update-intro__watch"></button>
      </div>
    </div>`
  const image = dialog.querySelector('img')!
  image.alt = english
    ? 'On the chat home screen, Create new app is the plus button below the prompt on the right.'
    : '对话首页的「创建新应用」入口是输入框下方右侧的加号。'
  dialog.querySelector('.ework-post-update-intro__tooltip')!.textContent = copy.target
  const syncTheme = () => { image.src = doc.body.hasAttribute('data-ds-dark-theme') ? dark : light }
  const themeObserver = new win.MutationObserver(syncTheme)
  syncTheme()
  const close = dialog.querySelector<HTMLButtonElement>('.ework-post-update-intro__close')!
  const acknowledge = dialog.querySelector<HTMLButtonElement>('.ework-post-update-intro__dismiss')!
  const watch = dialog.querySelector<HTMLButtonElement>('.ework-post-update-intro__watch')!
  const dismiss = () => dialog.close()
  dialog.addEventListener('keydown', event => {
    // Keep the native cancel/close action within this modal when replayed from Settings.
    if (event.key === 'Escape') event.stopPropagation()
  })
  close.setAttribute('aria-label', copy.close)
  const glyph = doc.createElement('img')
  glyph.src = closeIcon
  glyph.alt = ''
  close.append(glyph)
  close.addEventListener('click', dismiss)
  acknowledge.textContent = copy.dismiss
  acknowledge.addEventListener('click', dismiss)
  watch.textContent = copy.watch
  watch.addEventListener('click', () => {
    const bounds = watch.getBoundingClientRect()
    dismiss()
    doc.querySelector<HTMLButtonElement>('.VOzbGW_overlay .sherlock-settings-back')?.click()
    watchDemo({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 })
  })
  dialog.querySelector('.ework-post-update-intro__announcement')!.textContent = copy.announce
  dialog.querySelector('#ework-post-update-title')!.textContent = copy.title
  dialog.querySelector('#ework-post-update-copy')!.textContent = copy.body

  const dispose = () => {
    themeObserver.disconnect()
    dialog.remove()
    style.remove()
  }
  dialog.addEventListener('close', dispose, { once: true })
  doc.head.append(style)
  doc.body.append(dialog)
  try {
    dialog.showModal()
    themeObserver.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  } catch (error) {
    dispose()
    throw error
  }
  return dispose
}

export function mountPostUpdateIntro(doc: Document, claim: () => Promise<boolean>, watchDemo: WatchDemo): () => void {
  const win = doc.defaultView
  if (!win) return () => {}
  let disposed = false
  let checking = false
  let claimRequest: Promise<boolean> | undefined
  const claimOnce = () => claimRequest ??= claim()
  let frame: number | undefined
  let disposeDialog: (() => void) | undefined
  const shellReady = () => doc.querySelector('[data-dsh-sidebar-root]') &&
    !Array.from(doc.querySelectorAll('dialog[open], .dshWelcomeDialog, [aria-modal="true"]'))
      .some(dialog => dialog.getClientRects().length > 0)

  async function check(): Promise<void> {
    if (disposed || checking || disposeDialog || !shellReady()) return
    checking = true
    try {
      const claimed = await claimOnce()
      if (disposed || disposeDialog) return
      if (!claimed) observer.disconnect()
      else if (shellReady()) {
        observer.disconnect()
        disposeDialog = showPostUpdateIntro(doc, watchDemo)
      }
    } catch (error) {
      observer.disconnect()
      console.warn('[desktop] could not show the update introduction', error)
    } finally {
      checking = false
    }
  }

  function schedule(): void {
    if (frame !== undefined) return
    frame = win!.requestAnimationFrame(() => {
      frame = undefined
      void check()
    })
  }
  function replay(): void {
    if (disposed || doc.querySelector('.ework-post-update-intro[open]')) return
    observer.disconnect()
    // Settings may already be open before the automatic welcome gets its turn.
    void claimOnce().catch(error => console.warn('[desktop] could not record the introduction', error))
    disposeDialog = showPostUpdateIntro(doc, watchDemo)
  }
  doc.addEventListener(POST_UPDATE_INTRO_REPLAY_EVENT, replay)
  const observer = new win.MutationObserver(schedule)
  observer.observe(doc.body, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['open', 'aria-modal', 'hidden', 'data-dsh-sidebar-root']
  })
  schedule()
  return () => {
    disposed = true
    doc.removeEventListener(POST_UPDATE_INTRO_REPLAY_EVENT, replay)
    observer.disconnect()
    if (frame !== undefined) win.cancelAnimationFrame(frame)
    disposeDialog?.()
  }
}
