import {themeBandNotice, themeBandVertex, themeBandFragment} from './vendor/liquid-glass/theme-band.mjs'

// The website's header toggle, pinned alongside the unmodified band shader.
const themeTurn = {
  gather: 620, release: 220, run: 2700, peek: 0.08,
  tight: 28, curve: 0.12, alpha: 1.1, brightness: 1.15, swell: 0.15, soft: 1.2, dusk: 0.09,
  dark: [[0.6845, 0.4668, 0.5485], [0.3523, 0.3275, 0.4449], [0.5, 0.5, 0.5], [0.8777, 0.2144, 0.525]],
  light: [[0.2145, 0.5587, 0.8347], [0.258, 0.2285, 0.173], [0.5, 0.5, 0.5], [0.3511, 0.9302, 0.6401]]
}

export function startWorkbenchThemeSweep(board, mode, control, apply) {
  const doc = board.ownerDocument, view = doc.defaultView
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)')
  if (motion.matches || doc.hidden) return

  // The conversation slot uses display: contents. Anchor the band in the
  // nearest ancestor with a layout box, outside the board's scroll gutters.
  let scope = board.parentElement
  while (scope && view.getComputedStyle(scope).display === 'contents') scope = scope.parentElement
  if (!scope?.offsetWidth || !scope.offsetHeight ||
    typeof scope.startViewTransition !== 'function' || scope.hasAttribute('data-workbench-sweep-scope')) return

  // Scoped view transitions apply layout containment. Establish it before
  // measuring so collapsed margins cannot offset the shader on capture.
  const contain = view.getComputedStyle(scope).contain
  const sweepContain = /\b(?:layout|content|strict)\b/.test(contain) ? contain : contain === 'none' ? 'layout' : contain + ' layout'
  scope.style.setProperty('--ew-theme-sweep-contain', sweepContain)
  scope.dataset.workbenchSweepScope = ''
  const resetScope = () => {
    delete scope.dataset.workbenchSweepScope
    for (const property of ['--ew-theme-sweep-contain', '--ew-theme-lean', '--ew-theme-veil', '--ew-theme-veil-size', '--ew-theme-veil-top']) {
      scope.style.removeProperty(property)
    }
  }
  const box = board.getBoundingClientRect()
  const scopeBox = scope.getBoundingClientRect()
  const scaleX = scopeBox.width / scope.offsetWidth, scaleY = scopeBox.height / scope.offsetHeight
  const width = box.width / scaleX, height = box.height / scaleY
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {resetScope(); return}
  const trigger = control?.getBoundingClientRect()
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value))
  const ease = value => value * value * (3 - 2 * value)
  const x = trigger ? clamp((trigger.left + trigger.width / 2 - box.left) / box.width) * width : width / 2
  const y = trigger ? clamp((trigger.top + trigger.height / 2 - box.top) / box.height) * height : 0
  const turn = themeTurn
  const start = -0.2, end = 1 + Math.sqrt(4.6 / turn.tight) + turn.curve
  const zone = turn.soft * 0.5 * height / Math.sqrt(turn.tight)
  const gone = (1 + turn.curve + zone / height - start) / (end - start)
  const veil = workbenchThemeVeil(doc, {zone, height, lag: turn.curve * height, center: x / width})
  if (!veil) {resetScope(); return}

  const palette = mode === 'dark' || mode === 'openterminal' ? turn.dark : turn.light
  const band = createWorkbenchThemeBand(doc, view, {width, height, x, y, start, end, turn, palette})
  if (!band) {resetScope(); return}
  const lean = createWorkbenchThemeLean(doc, {width, height, x, y})
  const mask = new view.Image()
  mask.src = veil.url
  const canvas = band.canvas
  // The scrollport clips children at its gutters. Keep the shader in the
  // parent and align it with the border box captured by the browser.
  canvas.style.left = (box.left - scopeBox.left) / scaleX + scope.scrollLeft - scope.clientLeft + 'px'
  canvas.style.top = (box.top - scopeBox.top) / scaleY + scope.scrollTop - scope.clientTop + 'px'
  canvas.style.borderRadius = view.getComputedStyle(board).borderRadius
  board.dataset.workbenchTransition = mode
  board.dataset.workbenchSweep = ''
  let transition, frame = 0, stopped = false, committed = false, began, revealStarted
  const commit = () => {
    if (committed) return
    committed = true
    apply()
  }
  const stop = () => {
    if (stopped) return
    stopped = true
    view.cancelAnimationFrame(frame)
    transition?.skipTransition()
    band.dispose()
    lean?.element.remove()
    delete board.dataset.workbenchTransition
    delete board.dataset.workbenchSweep
    resetScope()
    motion.removeEventListener('change', interrupt)
    view.removeEventListener('resize', interrupt)
    doc.removeEventListener('visibilitychange', interrupt)
    doc.removeEventListener('pointerdown', input, true)
    doc.removeEventListener('keydown', input, true)
    view.removeEventListener('message', frameInput)
    board.removeEventListener('scroll', interrupt)
    canvas.removeEventListener('webglcontextlost', interrupt)
  }
  function interrupt() {
    if (stopped) return
    commit()
    stop()
  }
  function input(event) {
    // The pictures are visual only. A fresh board or theme-menu action can
    // use the live controls immediately, even in the middle of a reveal.
    if (board.contains(event.target) || control?.contains(event.target) || event.target.closest?.('[data-workbench-theme-menu]')) interrupt()
  }
  function frameInput(event) {
    // The sandbox forwards pointer presses, which cannot bubble to the board.
    if (event.data?.type !== 'sherlock-content-pointer' || !event.source) return
    for (const frame of board.querySelectorAll('iframe[data-research-html-artifact],iframe[data-research-workbench-webpage]')) {
      if (frame.contentWindow === event.source) {interrupt(); return}
    }
  }
  const tick = time => {
    if (stopped) return
    if (!board.isConnected) {stop(); return}
    if (began === undefined) began = time
    let gather, progress, strength
    if (time - began < turn.gather) {
      const pull = clamp((time - began) / turn.gather)
      gather = ease(pull) * pull
      strength = ease(pull)
      progress = turn.peek * strength
    } else {
      if (revealStarted === undefined) {
        revealStarted = time
        scope.style.setProperty('--ew-theme-veil', 'url("' + veil.url + '")')
        scope.style.setProperty('--ew-theme-veil-size', '100% ' + (veil.length / height * 100) + '%')
        commit()
      }
      const elapsed = time - revealStarted
      const t = clamp(elapsed / turn.run)
      gather = Math.max(0, 1 - elapsed / turn.release) ** 2
      progress = turn.peek + (1 - turn.peek) * (1 - (1 - t) ** 2.4)
      strength = (1 - t) ** 1.2
      const top = (start + (end - start) * progress) * height - veil.crest
      scope.style.setProperty('--ew-theme-veil-top', (top / (height - veil.length) * 100) + '%')
      if (progress >= gone && transition) {
        const old = transition
        transition = undefined
        old.skipTransition()
      }
      if (t >= 1) {stop(); return}
    }
    lean?.draw(gather)
    band.draw(time, progress, clamp(strength * turn.alpha, 0, 1.5), turn.dusk * gather)
    frame = view.requestAnimationFrame(tick)
  }

  if (lean) scope.style.setProperty('--ew-theme-lean', 'url(#' + lean.id + ')')
  scope.append(canvas)
  if (lean) doc.body.append(lean.element)
  // Capture only the old board. Keeping the new board in a transition
  // pseudo-element removes its controls (including iframes) from hit testing.
  // The band stays live above the masked snapshot and the interactive board.
  try {
    transition = scope.startViewTransition(() => {
      if (!stopped) delete board.dataset.workbenchSweep
    })
  } catch {
    stop()
    return
  }
  transition.ready.then(() => {if (!stopped) frame = view.requestAnimationFrame(tick)}, interrupt)
  transition.finished.then(() => {if (transition) interrupt()}, interrupt)
  motion.addEventListener('change', interrupt)
  view.addEventListener('resize', interrupt)
  doc.addEventListener('visibilitychange', interrupt)
  doc.addEventListener('pointerdown', input, true)
  doc.addEventListener('keydown', input, true)
  view.addEventListener('message', frameInput)
  board.addEventListener('scroll', interrupt, {passive: true})
  canvas.addEventListener('webglcontextlost', interrupt)
  return stop
}

// The soft reveal from Liquid Glass's veilOf, specialized to its top-down theme sweep.
function workbenchThemeVeil(doc, {zone, height, lag, center}) {
  const coarse = 4, across = 96, crest = lag + zone
  const rows = Math.ceil((crest + zone + 1.5 * height) / coarse)
  const canvas = doc.createElement('canvas')
  canvas.width = across
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const picture = ctx.createImageData(across, rows)
  for (let i = 0; i < across; i++) {
    const cc = Math.max(-1, Math.min(1, ((i + 0.5) / across - center) / 0.5))
    const front = crest - lag * cc * cc
    for (let j = 0; j < rows; j++) {
      const t = Math.max(0, Math.min(1, ((j + 0.5) * coarse - front + zone) / (2 * zone)))
      picture.data[(j * across + i) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t))
    }
  }
  ctx.putImageData(picture, 0, 0)
  return {url: canvas.toDataURL('image/png'), length: rows * coarse, crest}
}

function createWorkbenchThemeBand(doc, view, {width, height, x, y, start, end, turn, palette}) {
  const canvas = doc.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.setAttribute('data-workbench-theme-band', '')
  const gl = canvas.getContext('webgl', {alpha: true, antialias: false, premultipliedAlpha: true})
  if (!gl) return

  const dpr = Math.min(2, view.devicePixelRatio || 1)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  const program = gl.createProgram()
  const vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER)
  const buffer = gl.createBuffer()
  const dispose = () => {
    canvas.remove()
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if (!program || !vs || !fs || !buffer) {dispose(); return}
  gl.shaderSource(vs, themeBandVertex)
  gl.shaderSource(fs, themeBandFragment)
  gl.compileShader(vs)
  gl.compileShader(fs)
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {dispose(); return}
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const attr = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(attr)
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0)
  gl.viewport(0, 0, canvas.width, canvas.height)
  const at = name => gl.getUniformLocation(program, name)
  gl.uniform2f(at('uRes'), canvas.width, canvas.height)
  gl.uniform2f(at('uOrigin'), x * dpr, y * dpr)
  gl.uniform2f(at('uTravel'), start, end)
  gl.uniform1f(at('uTight'), turn.tight)
  gl.uniform1f(at('uCurve'), turn.curve)
  gl.uniform1f(at('uCenter'), x / width)
  gl.uniform1f(at('uBrightness'), turn.brightness)
  gl.uniform1f(at('uSwell'), turn.swell)
  gl.uniform1f(at('uHue'), Math.random() * 0.4)
  for (const [index, channel] of ['A', 'B', 'C', 'D'].entries()) {
    gl.uniform3fv(at('uPal' + channel), palette[index])
  }
  // Top-down, cosine palette, no ring, wake, rim or extra tones. These unused
  // modes of the shared upstream shader retain WebGL's initial zero uniforms.
  const timeAt = at('uTime'), progressAt = at('uProgress'), alphaAt = at('uAlpha'), duskAt = at('uDusk')
  const born = view.performance.now()
  gl.clearColor(0, 0, 0, 0)
  return {canvas, dispose, draw(time, progress, strength, dusk) {
    gl.uniform1f(timeAt, (time - born) / 1000)
    gl.uniform1f(progressAt, progress)
    gl.uniform1f(alphaAt, strength)
    gl.uniform1f(duskAt, dusk)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }}
}

// Translate glass-gather's radial pull and softening field into a filter on the
// browser snapshot. The snapshot includes embedded charts and preserves their pixels.
function createWorkbenchThemeLean(doc, {width, height, x, y}) {
  const size = 96, canvas = doc.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const span = Math.max(120, Math.min(width, height))
  const reach = span * 1.15
  const maximum = span * 0.08
  const map = ctx.createImageData(size, size)
  const smooth = (a, b, value) => {
    const t = Math.max(0, Math.min(1, (value - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const dx = (column + 0.5) * width / size - x, dy = (row + 0.5) * height / size - y
      const distance = Math.hypot(dx, dy)
      const near = Math.exp(-distance / (0.45 * span))
      const within = 1 - smooth(0.6 * reach, reach, distance)
      const edgeX = Math.min(column + 0.5, size - column - 0.5) * width / size
      const edgeY = Math.min(row + 0.5, size - row - 0.5) * height / size
      const offset = (row * size + column) * 4
      map.data[offset] = 127.5 + 255 * (0.16 * dx * near * within * smooth(0, maximum, edgeX)) / maximum
      map.data[offset + 1] = 127.5 + 255 * (0.16 * dy * near * within * smooth(0, maximum, edgeY)) / maximum
      map.data[offset + 2] = 255 * near * near * smooth(48, 48 + 0.22 * span, distance) * within
      map.data[offset + 3] = 255
    }
  }
  ctx.putImageData(map, 0, 0)
  const make = (name, attributes) => {
    const node = doc.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
    return node
  }
  const id = 'ew-theme-lean-' + doc.defaultView.crypto.randomUUID()
  const element = make('svg', {'aria-hidden': 'true', width: 0, height: 0, 'data-workbench-theme-filter': ''})
  const filter = make('filter', {id, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB'})
  const field = make('feImage', {href: canvas.toDataURL('image/png'), preserveAspectRatio: 'none', result: 'field'})
  const warp = make('feDisplacementMap', {in: 'SourceGraphic', in2: 'field', xChannelSelector: 'R', yChannelSelector: 'G', scale: 0, result: 'warp'})
  const blur = make('feGaussianBlur', {in: 'warp', stdDeviation: 0, edgeMode: 'duplicate', result: 'blur'})
  const softMask = make('feColorMatrix', {in: 'field', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0', result: 'softMask'})
  const softness = make('feComposite', {in: 'blur', in2: 'softMask', operator: 'in', result: 'softness'})
  const merge = make('feMerge', {})
  // Retain the same theme under antialiased pixels at the filter's boundary.
  merge.append(make('feMergeNode', {in: 'SourceGraphic'}), make('feMergeNode', {in: 'warp'}), make('feMergeNode', {in: 'softness'}))
  filter.append(field, warp, blur, softMask, softness, merge)
  element.append(filter)
  return {element, id, draw(strength) {
    warp.setAttribute('scale', String(maximum * strength))
    blur.setAttribute('stdDeviation', String(16 * Math.min(1, span / 600) * strength))
  }}
}

export const workbenchThemeSweepSource = '/*!\n' + themeBandNotice + '*/\n' +
  'const themeTurn=' + JSON.stringify(themeTurn) + ';\n' +
  'const themeBandVertex=' + JSON.stringify(themeBandVertex) + ';\n' +
  'const themeBandFragment=' + JSON.stringify(themeBandFragment) + ';\n' +
  [startWorkbenchThemeSweep, workbenchThemeVeil, createWorkbenchThemeBand, createWorkbenchThemeLean].map(fn => fn.toString()).join('\n')
