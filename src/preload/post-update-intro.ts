import { POST_UPDATE_INTRO_REPLAY_EVENT, type PostUpdateIntro } from '../shared/post-update-intro'
import { previewCave } from './cyclops/preview'
import styles from './post-update-intro.css?inline'
import closeIcon from './explore-assets/close.svg?inline'
import light from './post-update-intro-assets/light.webp?inline'
import dark from './post-update-intro-assets/dark.webp?inline'
import townLight from './post-update-intro-assets/town-light.webp?inline'
import townDark from './post-update-intro-assets/town-dark.webp?inline'

type WatchDemo = (origin: { x: number; y: number }) => void
type Launch = (intro: 'cyclops' | 'town') => void
type Theme = 'light' | 'dark'
type LoadTour = (theme: Theme) => Promise<Uint8Array<ArrayBuffer>>

function previewTown(video: HTMLVideoElement, load: LoadTour) {
  const doc = video.ownerDocument
  const reduced = doc.defaultView!.matchMedia('(prefers-reduced-motion: reduce)')
  video.muted = true
  let url = '', generation = 0
  let active: Theme | undefined
  const reset = () => {
    ++generation
    if (!url) return
    video.pause()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
    url = ''
  }
  const play = () => {
    if (!url) return
    if (doc.hidden) video.pause()
    else void video.play().catch(() => { /* A blocked autoplay still has the map poster. */ })
  }
  const refresh = () => {
    const theme = doc.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
    video.poster = theme === 'dark' ? townDark : townLight
    const next = reduced.matches ? undefined : theme
    if (active === next) return
    reset()
    active = next
    if (!next) return
    const request = generation
    void load(next).then(bytes => {
      if (request !== generation) return
      url = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))
      video.src = url
      play()
    }).catch(() => { /* The local poster is also the offline fallback. */ })
  }
  video.onerror = reset
  reduced.addEventListener('change', refresh)
  doc.addEventListener('visibilitychange', play)
  return { refresh, dispose() {
    reduced.removeEventListener('change', refresh)
    doc.removeEventListener('visibilitychange', play)
    video.onerror = null
    reset()
  } }
}

function showPostUpdateIntro(doc: Document, intro: PostUpdateIntro, watchDemo: WatchDemo, launch: Launch, loadTour: LoadTour, signal: AbortSignal) {
  const win = doc.defaultView!
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  const game = intro === 'cyclops'
  const town = intro === 'town'
  const common = english
    ? { announce: 'New feature', dismiss: 'Got it', close: 'Close' }
    : { announce: '新功能上线', dismiss: '我知道了', close: '关闭' }
  const copy = (english ? {
    town: {
      title: 'Welcome to E Fund Town',
      body: 'Build a home, pick out furniture at the market and share files with colleagues in your study.',
      watch: 'Enter town', target: 'A tour of the town map and Fukai office.'
    },
    cyclops: {
      title: 'Cave of the Cyclops',
      body: 'Dodge with WASD. Hold the left mouse button to draw, then release to shoot. Win to open a chest and restore your 5-hour quota. One chest every 5 hours.',
      watch: 'Play now',
      target: 'Odysseus enters the cave, battles the Cyclops and opens the treasure chest.'
    },
    'app-factory': {
      title: 'Build your own app',
      body: 'Watch how to turn an idea into an app, compare two PDFs, and publish with Document Compare.',
      watch: 'Watch demo', target: 'Create new app'
    }
  } : {
    town: {
      title: '欢迎来到易方达小镇',
      body: '选块空地建个家，去市场挑家具，还可以在书房和同事分享资料。',
      watch: '进入小镇', target: '从小镇地图走进富凯办公区。'
    },
    cyclops: {
      title: '独眼巨人之窟',
      body: '用 WASD 躲避重击，按住鼠标左键蓄力，松开发射。\n击败巨人可开宝箱，补充 5 小时额度。每 5 小时限开一次。',
      watch: '立即试玩',
      target: '奥德修斯走进洞穴，与独眼巨人交战，打开宝箱。'
    },
    'app-factory': {
      title: '打造专属应用',
      body: '观看「文档比对」演示，了解如何从想法生成应用、比对两份 PDF，再发布自己的应用。',
      watch: '观看演示', target: '创建新应用'
    }
  })[intro]

  const style = doc.createElement('style')
  style.textContent = styles
  const dialog = doc.createElement('dialog')
  dialog.className = 'ework-post-update-intro'
  dialog.dataset.uiPreserve = ''
  dialog.setAttribute('aria-labelledby', 'ework-post-update-title')
  dialog.setAttribute('aria-describedby', 'ework-post-update-copy')
  dialog.innerHTML = `
    <div class="ework-post-update-intro__media">
      ${town ? '<video class="ework-post-update-intro__town" muted loop playsinline disablepictureinpicture disableremoteplayback></video>' :
        game ? '<canvas class="ework-post-update-intro__game" role="img" width="1168" height="756"></canvas>' : `
      <img class="ework-post-update-intro__scene" alt="" width="2760" height="1800" draggable="false">
      <div class="ework-post-update-intro__cue" aria-hidden="true">
        <span class="ework-post-update-intro__hover"></span>
        <svg class="ework-post-update-intro__cursor" viewBox="0 0 24 28" width="24" height="28">
          <path d="M2 2v20l5.4-5.3 4.4 8.1 3.6-1.9-4.4-8.2H19Z" fill="#131826" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>
        </svg>
        <span class="ework-post-update-intro__tooltip"></span>
      </div>`}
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
  const canvas = dialog.querySelector('canvas')
  const video = dialog.querySelector('video')
  const preview = video ? previewTown(video, loadTour) : canvas ? previewCave(canvas) : undefined
  const media = video ?? canvas
  media?.setAttribute('aria-label', copy.target)
  const image = dialog.querySelector('img')
  if (image) {
    image.alt = english
      ? 'On the chat home screen, Create new app is the plus button below the prompt on the right.'
      : '工作首页的「创建新应用」入口是输入框下方右侧的加号。'
    dialog.querySelector('.ework-post-update-intro__tooltip')!.textContent = copy.target
  }
  const syncTheme = () => {
    if (image) image.src = doc.body.hasAttribute('data-ds-dark-theme') ? dark : light
    preview?.refresh()
  }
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
  close.setAttribute('aria-label', common.close)
  const glyph = doc.createElement('img')
  glyph.src = closeIcon
  glyph.alt = ''
  close.append(glyph)
  close.addEventListener('click', dismiss)
  acknowledge.textContent = common.dismiss
  acknowledge.addEventListener('click', dismiss)
  watch.textContent = copy.watch
  watch.addEventListener('click', () => {
    const bounds = watch.getBoundingClientRect()
    dismiss()
    if (intro !== 'app-factory') launch(intro)
    else watchDemo({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 })
  })
  dialog.querySelector('.ework-post-update-intro__announcement')!.textContent = common.announce
  dialog.querySelector('#ework-post-update-title')!.textContent = copy.title
  dialog.querySelector('#ework-post-update-copy')!.textContent = copy.body

  const dispose = () => {
    signal.removeEventListener('abort', dispose)
    preview?.dispose()
    themeObserver.disconnect()
    dialog.remove()
    style.remove()
  }
  dialog.addEventListener('close', dispose, { once: true })
  signal.addEventListener('abort', dispose, { once: true })
  doc.head.append(style)
  doc.body.append(dialog)
  try {
    dialog.showModal()
    themeObserver.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  } catch (error) {
    dispose()
    throw error
  }
}

export function mountPostUpdateIntro(doc: Document, claim: () => Promise<PostUpdateIntro | false>, watchDemo: WatchDemo, launch: Launch, loadTour: LoadTour): () => void {
  const win = doc.defaultView
  if (!win) return () => {}
  const lifetime = new win.AbortController()
  let presented = false
  let checking = false
  let claimRequest: ReturnType<typeof claim> | undefined
  const claimOnce = () => claimRequest ??= claim()
  let frame: number | undefined
  const present = (intro: PostUpdateIntro) => {
    observer.disconnect()
    presented = true
    showPostUpdateIntro(doc, intro, watchDemo, launch, loadTour, lifetime.signal)
  }
  const shellReady = () => doc.querySelector('[data-dsh-sidebar-root]') &&
    !Array.from(doc.querySelectorAll('dialog[open], .dshWelcomeDialog, [aria-modal="true"]'))
      .some(dialog => dialog.getClientRects().length > 0)

  async function check(): Promise<void> {
    if (lifetime.signal.aborted || checking || presented || !shellReady()) return
    checking = true
    try {
      const claimed = await claimOnce()
      if (lifetime.signal.aborted || presented) return
      if (!claimed) observer.disconnect()
      else if (shellReady()) present(claimed)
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
  function replay(event: Event): void {
    if (lifetime.signal.aborted || doc.querySelector('.ework-post-update-intro[open]')) return
    // Settings may already be open before the automatic welcome gets its turn.
    void claimOnce().catch(error => console.warn('[desktop] could not record the introduction', error))
    const intro = (event as CustomEvent).detail
    present(intro === 'town' || intro === 'cyclops' ? intro : 'app-factory')
  }
  doc.addEventListener(POST_UPDATE_INTRO_REPLAY_EVENT, replay)
  const observer = new win.MutationObserver(schedule)
  observer.observe(doc.body, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['open', 'aria-modal', 'hidden', 'data-dsh-sidebar-root']
  })
  schedule()
  return () => {
    lifetime.abort()
    doc.removeEventListener(POST_UPDATE_INTRO_REPLAY_EVENT, replay)
    observer.disconnect()
    if (frame !== undefined) win.cancelAnimationFrame(frame)
  }
}
