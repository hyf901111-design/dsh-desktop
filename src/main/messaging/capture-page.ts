import { createHash } from 'node:crypto'
import authClose from '../../preload/explore-assets/close.svg?raw'
import { pixelCrop, type RecordingMaskEdge } from './capture-geometry'

const baseStyles = `
  :root { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: white; }
  * { box-sizing: border-box; }
  body { margin: 0; overflow: hidden; }
  button { font: inherit; cursor: pointer; }
`

const recordingIcons = {
  close: '<path d="m8 8 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  record: '<circle cx="12" cy="12" r="7"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2.5"/>',
  copy: '<path d="M5 3h8.5v2H10a4 4 0 0 0-4 4v8H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm5 4h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/>',
  download: '<path d="M11 3a1 1 0 1 1 2 0v9l2.3-2.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L11 12V3ZM5 15a1 1 0 0 1 1 1v3h12v-3a1 1 0 1 1 2 0v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a1 1 0 0 1 1-1Z"/>',
  insert: '<path fill-rule="evenodd" d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-4.4 3a1 1 0 0 1-1.6-.8v-2.5A2 2 0 0 1 3 15V6a2 2 0 0 1 2-2Zm7 3a1 1 0 0 0-1 1v1h-1a1 1 0 1 0 0 2h1v1a1 1 0 1 0 2 0v-1h1a1 1 0 1 0 0-2h-1V8a1 1 0 0 0-1-1Z"/>'
}

function recordingIcon(name: keyof typeof recordingIcons) {
  return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${recordingIcons[name]}</svg>`
}

const recordingControls = `
  .recording-panel { color-scheme: dark; color: #e4e4e6; background: #282828; border: 1px solid #424244; }
  .recording-panel button { display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    height: 32px; padding: 0 10px; border: 0; border-radius: 7px; white-space: nowrap;
    background: transparent; color: #c2c2c6; font-size: 13px;
    transition: color 120ms ease, background-color 120ms ease, opacity 120ms ease; }
  .recording-panel button svg { width: 15px; height: 15px; flex: none; }
  .recording-panel button:hover:not(:disabled) { color: #f0f0f1; background: #393939; }
  .recording-panel button:focus-visible { outline: 2px solid #9bbcfb; outline-offset: -2px; }
  .recording-panel button:disabled { cursor: default; opacity: .48; }
  .recording-panel button.primary { background: #e4e4e6; color: #252525; font-weight: 600; }
  .recording-panel button.primary:hover:not(:disabled) { background: #f4f4f5; color: #222; }
  @media (prefers-reduced-motion: reduce) { .recording-panel button { transition: none; } }
`

function page(title: string, body: string, style: string, script: string, mediaSources = 'blob:') {
  const digest = createHash('sha256').update(script).digest('base64')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; img-src data:; media-src ${mediaSources}; base-uri 'none'; form-action 'none'; object-src 'none'">
    <title>${title}</title><style>${baseStyles}${style}</style>${body}<script>${script}</script></html>`
}

export function regionSelectionPage(kind: 'screenshot' | 'recording') {
  const recording = kind === 'recording'
  const name = recording ? '录屏' : '截图'
  const confirmLabel = recording ? '开始录屏' : '完成截图'
  return page(`${name}选择`, `
  <img id="screen" alt="" draggable="false">
  <div id="hint">拖动选取${name}区域 · ${recording ? '右键或 Esc' : 'Esc'} 取消</div>
  <div id="selection" hidden></div>
  <span id="size" hidden></span>
  <div id="actions" role="toolbar" aria-label="${name}操作"${recording ? ' class="recording-panel"' : ''} hidden>
    <button id="cancel" aria-label="取消${name}" title="取消${name}（Esc）">${recording ? recordingIcon('close') : '×'}</button>
    <button id="confirm" aria-label="${confirmLabel}" title="${confirmLabel}（Return）"${recording ? ' class="primary"' : ''}>${recording ? recordingIcon('record') + '开始录屏' : '✓'}</button>
  </div>
`, `
  body { background: #10131a; cursor: crosshair; user-select: none; touch-action: none; }
  #screen { position: fixed; inset: 0; width: 100%; height: 100%; object-fit: fill; pointer-events: none; }
  body::after { content: ''; position: fixed; inset: 0; background: #10142183; pointer-events: none; }
  body.selected::after { display: none; }
  #hint { position: fixed; z-index: 1; left: 50%; top: 25px; transform: translateX(-50%);
    padding: 8px 14px; border-radius: 7px; background: #171d2b; font-size: 13px; pointer-events: none; }
  #selection { position: fixed; z-index: 1; border: 1px solid #5b8aff;
    box-shadow: 0 0 0 max(100vw,100vh) #10142183; cursor: move; }
  #selection .handle { position: absolute; display: block; width: 10px; height: 10px;
    transform: translate(-50%,-50%); background: #3c6df6; border: 1.5px solid white; border-radius: 50%; }
  #actions { position: fixed; z-index: 2; padding: 4px; display: flex; align-items: center;
    gap: 4px; cursor: default; border-radius: 10px; box-shadow: 0 5px 18px #12162647; }
  #actions:not(.recording-panel) { padding: 3px; gap: 2px; background: #fff; border: 1px solid #e7e9ef; border-radius: 8px; }
  #actions:not(.recording-panel) button { width: 29px; height: 27px; padding: 0; border: 0; border-radius: 5px;
    line-height: 1; font-size: 18px; font-weight: 600; background: none; }
  #actions:not(.recording-panel) button:hover { background: #f0f2f6; }
  #actions:not(.recording-panel) button:focus-visible { outline: 2px solid #3c6df6; outline-offset: -2px; }
  #actions:not(.recording-panel) button:disabled { opacity: .5; cursor: default; }
  #actions:not(.recording-panel) #cancel { color: #d5454a; }
  #actions:not(.recording-panel) #confirm { color: #1a9562; }
  ${recording ? recordingControls : ''}
  #actions.recording-panel #cancel { width: 32px; padding: 0; }
  #actions.recording-panel #confirm svg { color: #b43241; }
  #size { position: fixed; z-index: 2; padding: 3px 6px; color: white; background: #171d2be8;
    border-radius: 4px; font-size: 11px; font-variant-numeric: tabular-nums; pointer-events: none; }
  [hidden] { display: none !important; }
`, `
  const selection = document.getElementById('selection')
  const actions = document.getElementById('actions')
  const hint = document.getElementById('hint')
  const size = document.getElementById('size')
  const confirm = document.getElementById('confirm')
  const image = document.getElementById('screen')
  const handles = {
    nw: [0,0,'nwse'], n: [50,0,'ns'], ne: [100,0,'nesw'], e: [100,50,'ew'],
    se: [100,100,'nwse'], s: [50,100,'ns'], sw: [0,100,'nesw'], w: [0,50,'ew']
  }
  for (const [direction, [left, top, cursor]] of Object.entries(handles)) {
    const marker = document.createElement('span')
    marker.className = 'handle'
    marker.dataset.direction = direction
    Object.assign(marker.style, { left: left + '%', top: top + '%', cursor: cursor + '-resize' })
    selection.append(marker)
  }
  let finish
  let rect
  let drag
  const clamp = (value, max, min = 0) => Math.min(Math.max(value, min), max)
  const dimensions = (a, b) => ({
    x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y)
  })
  const point = event => ({ x: clamp(event.clientX, innerWidth), y: clamp(event.clientY, innerHeight) })
  function draw() {
    selection.hidden = !rect
    actions.hidden = !rect || !!drag
    size.hidden = !rect
    document.body.classList.toggle('selected', !!rect)
    hint.hidden = !!rect
    if (!rect) return
    for (const key of ['x','y','width','height']) {
      selection.style[{ x:'left', y:'top' }[key] || key] = rect[key] + 'px'
    }
    const ratioX = image.naturalWidth / innerWidth
    const ratioY = image.naturalHeight / innerHeight
    size.textContent = Math.round(rect.width*ratioX) + ' × ' + Math.round(rect.height*ratioY)
    size.style.left = clamp(rect.x, innerWidth - size.offsetWidth - 4, 4) + 'px'
    size.style.top = clamp(rect.y < size.offsetHeight + 8 ? rect.y + 5 : rect.y - size.offsetHeight - 5,
      innerHeight - size.offsetHeight - 4, 4) + 'px'
    confirm.disabled = rect.width < 4 || rect.height < 4
    if (actions.hidden) return
    const left = clamp(rect.x + rect.width - actions.offsetWidth, innerWidth - actions.offsetWidth - 8, 8)
    let top = rect.y + rect.height + 8
    if (top + actions.offsetHeight > innerHeight - 8) top = rect.y - actions.offsetHeight - 8
    actions.style.left = left + 'px'
    actions.style.top = clamp(top, innerHeight - actions.offsetHeight - 8, 8) + 'px'
  }
  window.messagingResult = new Promise(resolve => { finish = resolve })
  window.setScreenshot = async source => {
    image.src = source
    await image.decode()
  }
  document.addEventListener('pointerdown', event => {
    if (event.button !== 0 || actions.contains(event.target)) return
    const start = point(event)
    const direction = event.target.dataset.direction
    const mode = rect && direction ? 'resize' : rect && selection.contains(event.target) ? 'move' : 'select'
    drag = { id: event.pointerId, start, original: rect, direction, mode }
    if (mode === 'select') rect = dimensions(start, start)
    document.body.setPointerCapture(event.pointerId)
    draw()
    event.preventDefault()
  })
  document.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return
    const next = point(event)
    if (drag.mode === 'select') rect = dimensions(drag.start, next)
    if (drag.mode === 'move') {
      const { x, y, width, height } = drag.original
      rect = { x: clamp(x + next.x - drag.start.x, innerWidth-width),
        y: clamp(y + next.y - drag.start.y, innerHeight-height), width, height }
    }
    if (drag.mode === 'resize') {
      const { x, y, width, height } = drag.original
      const direction = drag.direction
      const a = { x: direction.includes('w') ? Math.min(next.x,x+width-4) : x,
        y: direction.includes('n') ? Math.min(next.y,y+height-4) : y }
      const b = { x: direction.includes('e') ? Math.max(next.x,x+4) : x+width,
        y: direction.includes('s') ? Math.max(next.y,y+4) : y+height }
      rect = dimensions(a,b)
    }
    draw()
  })
  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) return
    if (event.type === 'pointercancel') rect = drag.original
    drag = undefined
    if (rect?.width < 4 || rect?.height < 4) rect = undefined
    draw()
  }
  const done = () => {
    if (!rect || rect.width < 4 || rect.height < 4 || drag) return
    finish({ ...rect, viewportWidth: innerWidth, viewportHeight: innerHeight })
  }
  document.addEventListener('pointerup', endDrag)
  document.addEventListener('pointercancel', endDrag)
  document.getElementById('cancel').onclick = () => finish(null)
  confirm.onclick = done
  selection.ondblclick = done
  ${recording ? `document.addEventListener('contextmenu', event => {
    event.preventDefault()
    finish(null)
  })` : ''}
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') finish(null)
    if (event.key === 'Enter') done()
  })
`)
}

export function recordingMaskPage(edge?: RecordingMaskEdge) {
  const horizontal = edge?.side === 'top' || edge?.side === 'bottom'
  const border = edge ? `
    body::before { content: ''; position: fixed; ${edge.side}: 0; background: #5b8aff;
      ${horizontal ? 'left' : 'top'}: ${edge.offset}px;
      ${horizontal ? 'width' : 'height'}: ${edge.length}px;
      ${horizontal ? 'height' : 'width'}: 1px; }
  ` : ''
  return page('录屏遮罩', '', `body { background: #10142183; }${border}`, '')
}

export const recordingPage = page('易沟通录屏', `
  <div class="recording-panel">
    <div class="recording-status">
      ${recordingIcon('record')}<span id="status" role="timer">准备录屏…</span>
    </div>
    <button id="cancel" title="取消录屏（右键或 Esc）">取消</button>
    <button id="done">${recordingIcon('stop')}结束录屏</button>
  </div>
`, `
  ${recordingControls}
  body { background: #282828; }
  .recording-panel { display: flex; align-items: center; justify-content: end; gap: 4px;
    height: 100vh; padding: 5px 7px 5px 11px; user-select: none; }
  .recording-status { display: flex; align-items: center; gap: 6px; min-width: 0;
    margin-right: auto; color: #d4d4d7; font-size: 13px; font-variant-numeric: tabular-nums; }
  .recording-status svg { width: 13px; height: 13px; flex: none; color: #a5a5aa; }
  .recording-status[data-recording] svg { color: #ff7886; }
  #status { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #done { background: #66343a; color: #ffe9ec; font-weight: 600; }
  #done:hover:enabled { background: #81414a; color: #fff7f8; }
`, `
  const status = document.getElementById('status')
  const done = document.getElementById('done')
  const cancel = document.getElementById('cancel')
  let finish
  let stream
  let output
  let video
  let frame
  let recorder
  let interval
  let allowStopClickAt = Infinity
  let cancelled = false
  const parts = []
  let bytes = 0
  const release = () => {
    if (frame !== undefined) video?.cancelVideoFrameCallback(frame)
    video?.pause()
    if (video) video.srcObject = null
    output?.getTracks().forEach(track => track.stop())
    stream?.getTracks().forEach(track => track.stop())
  }
  const stop = () => {
    clearInterval(interval)
    done.disabled = true
    if (recorder?.state === 'recording') recorder.stop()
    else release()
  }
  const cancelRecording = () => { cancelled = true; stop(); finish(null) }
  window.stopRecording = () => {
    if (!recorder) { cancelRecording(); return }
    if (done.disabled) return
    status.parentElement.removeAttribute('data-recording')
    status.textContent = '正在结束…'
    stop()
  }
  window.messagingResult = new Promise(resolve => { finish = resolve })
  done.onclick = event => {
    if (event.detail === 0 || performance.now() >= allowStopClickAt) window.stopRecording()
  }
  cancel.onclick = cancelRecording
  document.addEventListener('contextmenu', event => {
    event.preventDefault()
    cancelRecording()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel.click()
  })
  function startRecorder(source) {
    const formats = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm']
    for (const mimeType of formats) {
      if (!MediaRecorder.isTypeSupported(mimeType)) continue
      try {
        const candidate = new MediaRecorder(source, { mimeType, videoBitsPerSecond: 1500000 })
        candidate.start(750)
        return candidate
      } catch {
        // An advertised encoder can still fail to start. Try the next format.
      }
    }
    throw Error('No available recording encoder')
  }
  const cropPixels = ${pixelCrop.toString()}
  window.startRecording = async selection => {
    // Ignore a rapid second click where the selection button was just replaced by the recording controls.
    allowStopClickAt = performance.now() + 500
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: {
        frameRate: { ideal: 18, max: 24 }, width: { ideal: 1600, max: 1920 }, height: { ideal: 900, max: 1080 }
      }, audio: false })
      if (cancelled) { stop(); return }
      video = document.createElement('video')
      video.muted = true
      video.srcObject = stream
      await video.play()
      if (cancelled) { stop(); return }
      const canvas = document.createElement('canvas')
      const pixels = () => cropPixels(selection, { width: video.videoWidth, height: video.videoHeight })
      const initial = pixels()
      // Keep both edges of an odd-sized crop when encoding with H.264.
      canvas.width = Math.max(2, initial.width + initial.width % 2)
      canvas.height = Math.max(2, initial.height + initial.height % 2)
      const context = canvas.getContext('2d', { alpha: false })
      const draw = () => {
        const { x, y, width, height } = pixels()
        if (width > 0 && height > 0) context.drawImage(video, x, y, width, height, 0, 0, canvas.width, canvas.height)
        frame = video.requestVideoFrameCallback(draw)
      }
      draw()
      output = canvas.captureStream(24)
      recorder = startRecorder(output)
      recorder.ondataavailable = event => {
        if (event.data.size) { parts.push(event.data); bytes += event.data.size }
        if (bytes >= 17 * 1024 * 1024) window.stopRecording()
      }
      recorder.onerror = () => {
        cancelled = true
        stop()
        finish({ error: '录屏中断，请重新尝试。' })
      }
      recorder.onstop = async () => {
        clearInterval(interval)
        release()
        if (cancelled) return
        if (!bytes) { finish({ error: '录屏时间过短，请重新尝试。' }); return }
        try {
          const data = new Uint8Array(await new Blob(parts).arrayBuffer())
          finish({ data })
        } catch {
          finish({ error: '录屏文件保存失败。' })
        }
      }
      stream.getVideoTracks()[0].onended = window.stopRecording
      status.parentElement.setAttribute('data-recording', '')
      const start = Date.now()
      const update = () => {
        const seconds = Math.floor((Date.now() - start) / 1000)
        status.textContent = '录屏 ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0')
      }
      interval = setInterval(update, 250)
      update()
    } catch {
      stop()
      finish({ error: '无法开始录屏，请检查系统屏幕录制权限。' })
    }
  }
`)

export const recordingPreviewPage = (extension: 'mp4' | 'webm') => page('录屏预览', `
  <main class="recording-panel">
    <header>
      <h1>录屏预览</h1>
      <button id="close" aria-label="关闭录屏预览" title="关闭（Esc）"><span aria-hidden="true">${authClose}</span></button>
    </header>
    <div class="player">
      <video src="./recording.${extension}" controls playsinline preload="auto" aria-label="播放录屏"></video>
    </div>
    <footer>
      <span id="status" role="status"></span>
      <div class="actions">
        <button data-action="copy">${recordingIcon('copy')}复制视频</button>
        <button data-action="save">${recordingIcon('download')}下载视频</button>
        <button data-action="insert" class="primary">${recordingIcon('insert')}插入会话</button>
      </div>
    </footer>
  </main>
`, `
  ${recordingControls}
  main.recording-panel { height: 100vh; display: grid; grid-template-rows: 56px minmax(0,1fr) auto;
    border-radius: 16px; border-color: rgb(255 255 255 / .12); background: rgb(28 28 28 / .72); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 0 16px; }
  h1 { margin: 0; font-size: 14px; font-weight: 600; }
  .recording-panel #close { --close-tone: 175 195 225; width: 40px; height: 40px; padding: 0;
    border: 1px solid rgb(var(--close-tone) / .14); border-radius: 50%;
    background: rgb(var(--close-tone) / .09); color: #b4bdcc; }
  .recording-panel #close:hover:not(:disabled) { background: rgb(var(--close-tone) / .16);
    border-color: rgb(var(--close-tone) / .22); color: #dbe1eb; }
  .recording-panel #close svg { display: block; width: 24px; height: 24px; pointer-events: none; }
  .recording-panel #close svg path { stroke: currentColor; }
  .player { min-width: 0; margin: 0 16px; overflow: hidden; background: #151515;
    border: 1px solid #3a3a3d; border-radius: 10px; }
  video { display: block; width: 100%; height: 100%; object-fit: contain; }
  footer { min-height: 56px; padding: 10px 16px; display: flex; flex-wrap: wrap;
    align-items: center; justify-content: end; gap: 6px 12px; }
  .actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 6px; }
  .recording-panel .actions button:not(.primary) { background: #323232; }
  .recording-panel .actions button:not(.primary):hover:not(:disabled) { background: #3e3e3e; }
  #status { flex: 1 1 auto; color: #b3b3b7; font-size: 12px; }
  #status:empty { display: none; }
  #status[data-error] { color: #f1918b; }
`, `
  const video = document.querySelector('video')
  const status = document.getElementById('status')
  const actions = [...document.querySelectorAll('[data-action]')]
  let busy = false
  let resolve
  let next = new Promise(done => { resolve = done })
  window.nextRecordingAction = () => next
  video.onerror = () => {
    status.textContent = '暂时无法播放录屏。'
    status.toggleAttribute('data-error', true)
  }
  function choose(action) {
    if (busy) return
    busy = true
    actions.forEach(button => { button.disabled = true })
    resolve(action)
  }
  window.recordingActionResult = (message, failed = false) => {
    status.textContent = message
    status.toggleAttribute('data-error', failed)
    next = new Promise(done => { resolve = done })
    busy = false
    actions.forEach(button => { button.disabled = false })
  }
  for (const button of actions) button.onclick = () => choose(button.dataset.action)
  document.getElementById('close').onclick = () => choose(null)
  document.addEventListener('keydown', event => { if (event.key === 'Escape') choose(null) })
`, "'self' file:")
