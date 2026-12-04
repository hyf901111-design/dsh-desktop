import { createHash } from 'node:crypto'

const baseStyles = `
  :root { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: white; }
  * { box-sizing: border-box; }
  body { margin: 0; overflow: hidden; }
  button { font: inherit; cursor: pointer; }
  .controls { display: flex; align-items: center; gap: 6px; padding: 6px; border-radius: 8px;
    background: #171d2b; color: white; box-shadow: 0 6px 24px #0006; user-select: none; }
  .controls button { padding: 6px 10px; border-radius: 5px; border: 0; background: #313949; color: white; }
  .controls .primary { background: #3268e7; }
  .controls button:disabled { opacity: .5; cursor: default; }
`

function page(title: string, body: string, style: string, script: string) {
  const digest = createHash('sha256').update(script).digest('base64')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; img-src data:; media-src blob:; base-uri 'none'; form-action 'none'; object-src 'none'">
    <title>${title}</title><style>${baseStyles}${style}</style>${body}<script>${script}</script></html>`
}

export const screenshotPage = page('截图选择', `
  <img id="screen" alt="" draggable="false">
  <div id="hint">拖动选取截图区域 · Esc 取消</div>
  <div id="selection" hidden></div>
  <span id="size" hidden></span>
  <div id="actions" role="toolbar" aria-label="截图操作" hidden>
    <button id="cancel" aria-label="取消截图" title="取消截图（Esc）">×</button>
    <button id="confirm" aria-label="完成截图" title="完成截图（Return）">✓</button>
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
  #actions { position: fixed; z-index: 2; padding: 3px; display: flex; align-items: center;
    gap: 2px; cursor: default; background: #fff; border: 1px solid #e7e9ef; border-radius: 8px;
    box-shadow: 0 5px 18px #12162647; }
  #actions button { width: 29px; height: 27px; padding: 0; border: 0; border-radius: 5px;
    line-height: 1; font-size: 18px; font-weight: 600; background: none; }
  #actions button:hover { background: #f0f2f6; }
  #actions button:focus-visible { outline: 2px solid #3c6df6; outline-offset: -2px; }
  #actions button:disabled { opacity: .5; cursor: default; }
  #cancel { color: #d5454a; }
  #confirm { color: #1a9562; }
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
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') finish(null)
    if (event.key === 'Enter') done()
  })
`)

export const recordingPage = page('易沟通录屏', `
  <div class="controls">
    <span id="status" aria-live="polite">准备录屏…</span>
    <button id="cancel">取消</button><button id="done" class="primary" disabled>结束录屏</button>
  </div>
`, `
  body { background: #171d2b; }
  .controls { height: 48px; justify-content: end; padding: 7px 10px; font-size: 13px; }
  #status { margin-right: auto; font-variant-numeric: tabular-nums; }
`, `
  const status = document.getElementById('status')
  const done = document.getElementById('done')
  const cancel = document.getElementById('cancel')
  let finish
  let stream
  let recorder
  let interval
  let cancelled = false
  const parts = []
  let bytes = 0
  const stop = () => {
    clearInterval(interval)
    if (recorder?.state === 'recording') recorder.stop()
    else stream?.getTracks().forEach(track => track.stop())
  }
  window.messagingResult = new Promise(resolve => { finish = resolve })
  done.onclick = stop
  cancel.onclick = () => { cancelled = true; stop(); finish(null) }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel.click()
  })
  window.startRecording = async () => {
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: {
        frameRate: { ideal: 18, max: 24 }, width: { ideal: 1600, max: 1920 }, height: { ideal: 900, max: 1080 }
      }, audio: false })
      if (cancelled) { stop(); return }
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1500000 })
      recorder.ondataavailable = event => {
        if (event.data.size) { parts.push(event.data); bytes += event.data.size }
        if (bytes >= 17 * 1024 * 1024) stop()
      }
      recorder.onerror = () => {
        cancelled = true
        stop()
        finish({ error: '录屏中断，请重新尝试。' })
      }
      recorder.onstop = async () => {
        clearInterval(interval)
        stream.getTracks().forEach(track => track.stop())
        if (cancelled) return
        if (!bytes) { finish({ error: '录屏时间过短，请重新尝试。' }); return }
        try {
          const data = new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer())
          finish({ data })
        } catch {
          finish({ error: '录屏文件保存失败。' })
        }
      }
      stream.getVideoTracks()[0].onended = stop
      recorder.start(750)
      const start = Date.now()
      const update = () => {
        const seconds = Math.floor((Date.now() - start) / 1000)
        status.textContent = '● 录屏 ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0')
        if (seconds >= 60) stop()
      }
      interval = setInterval(update, 250)
      update()
      done.disabled = false
    } catch {
      stop()
      finish({ error: '无法开始录屏，请检查系统屏幕录制权限。' })
    }
  }
`)
