import type { HomeThemeRenderer } from './home-theme-renderer'

const VERTEX_SHADER = `#version 300 es
precision highp float;
uniform vec2 uGrid;
uniform float uAspect;
uniform float uPixelRatio;
uniform float uTime;
out float vCrest;
out float vOpacity;

float hash(float value) {
  return fract(sin(value) * 43758.5453);
}

// Gerstner waves lift the surface and crowd neighboring particles at the crests.
vec3 wave(vec2 point, vec2 direction, float frequency, float amplitude, float speed) {
  float phase = dot(point, direction) * frequency + uTime * speed;
  return vec3(direction * (-0.55 * amplitude * sin(phase)), amplitude * cos(phase));
}

void main() {
  float id = float(gl_VertexID);
  float grain = hash(id + 0.73);
  vec2 cell = vec2(mod(id, uGrid.x), floor(id / uGrid.x));
  vec2 uv = (cell + vec2(grain, hash(id + 71.31))) / uGrid;
  // The near rows have more samples per world unit. Each row widens to fill
  // the view frustum so that window shape doesn't stretch the wave geometry.
  float depth = 1.35 * exp(uv.y * 3.28);
  vec2 point = vec2((uv.x - 0.5) * 1.55 * depth * uAspect, depth);
  vec3 swell = wave(point, vec2(0.20, 0.98), 1.16, 0.37, 0.72)
    + wave(point, vec2(-0.48, 0.88), 1.68, 0.22, 0.94)
    + wave(point, vec2(0.81, 0.59), 2.35, 0.10, 1.19)
    + wave(point, vec2(-0.22, 0.98), 4.8, 0.034, 1.58);
  point += swell.xy;
  vec2 view = vec2(1.52 * point.x / uAspect, 1.52 * (swell.z - 2.25)) / point.y;
  view.y += 0.75;
  gl_Position = vec4(view, 0.0, 1.0);

  float distanceFade = 1.0 - smoothstep(8.0, 29.0, point.y);
  vec2 fromComposer = (view + vec2(0.0, 0.05)) * vec2(1.8, 2.45);
  float quietCenter = 1.0 - 0.45 * exp(-dot(fromComposer, fromComposer));
  vCrest = smoothstep(0.08, 0.56, swell.z);
  vOpacity = (0.048 + 0.64 * vCrest * vCrest) * (0.48 + 0.52 * grain) * distanceFade * quietCenter;
  gl_PointSize = max(1.0, uPixelRatio * (0.75 + 0.75 / (1.0 + 0.16 * point.y) + 0.32 * vCrest));
}
`

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform vec3 uWater;
uniform vec3 uFoam;
uniform float uInkStrength;
in float vCrest;
in float vOpacity;
out vec4 color;

void main() {
  float distanceToCenter = length(gl_PointCoord - 0.5);
  float coverage = 1.0 - smoothstep(0.12, 0.58, distanceToCenter);
  color = vec4(mix(uWater, uFoam, vCrest), coverage * vOpacity * uInkStrength);
}
`

const DARK = {
  background: [18 / 255, 20 / 255, 27 / 255],
  water: [0.38, 0.45, 0.58],
  foam: [0.86, 0.91, 0.98],
  strength: 1
} as const
const LIGHT = {
  background: [247 / 255, 248 / 255, 251 / 255],
  water: [0.45, 0.50, 0.59],
  foam: [0.28, 0.34, 0.45],
  strength: 0.82
} as const

/** The homepage and gallery own animation scheduling, so this surface only draws on demand. */
export function createContourTideRenderer(
  canvas: HTMLCanvasElement,
  options: { dark: boolean; thumbnail?: boolean; preview?: boolean }
): HomeThemeRenderer | null {
  let context: WebGL2RenderingContext | null
  try {
    context = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'low-power', preserveDrawingBuffer: options.thumbnail === true
    })
  } catch { return null }
  if (!context) return null
  const gl = context
  const shaders: WebGLShader[] = []
  const program = gl.createProgram()
  let disposed = false
  let columns = 0, rows = 0, aspect = 1, ratio = 1

  function dispose() {
    if (disposed) return
    disposed = true
    canvas.removeEventListener('webglcontextlost', onContextLost)
    gl.useProgram(null)
    if (program) gl.deleteProgram(program)
    for (const shader of shaders) gl.deleteShader(shader)
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  function onContextLost(event: Event) {
    event.preventDefault()
    dispose()
  }

  function attachShader(target: WebGLProgram, kind: number, source: string) {
    const shader = gl.createShader(kind)
    if (!shader) throw new Error('Cannot allocate Contour Tide shader')
    shaders.push(shader)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || 'Cannot compile Contour Tide shader')
    }
    gl.attachShader(target, shader)
  }

  try {
    if (!program) throw new Error('Cannot allocate Contour Tide program')
    attachShader(program, gl.VERTEX_SHADER, VERTEX_SHADER)
    attachShader(program, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Cannot link Contour Tide program')
    }
    gl.useProgram(program)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    const grid = gl.getUniformLocation(program, 'uGrid')
    const viewAspect = gl.getUniformLocation(program, 'uAspect')
    const pixelRatio = gl.getUniformLocation(program, 'uPixelRatio')
    const time = gl.getUniformLocation(program, 'uTime')
    const water = gl.getUniformLocation(program, 'uWater')
    const foam = gl.getUniformLocation(program, 'uFoam')
    const strength = gl.getUniformLocation(program, 'uInkStrength')
    const preview = options.preview || options.thumbnail
    const maxDimension = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    let lastMode: boolean | undefined

    function resize(width: number, height: number) {
      if (disposed || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
      const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1
      ratio = Math.min(dpr, preview ? 2 : 1.35, Math.sqrt(1_600_000 / (width * height)), maxDimension / Math.max(width, height))
      const w = Math.max(1, Math.round(width * ratio))
      const h = Math.max(1, Math.round(height * ratio))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      aspect = width / height
      // Bound the work on large and Retina windows while keeping preview dots
      // dense enough to retain the shape of each crest at card size.
      columns = Math.min(560, Math.max(144, Math.round(w * 0.56)))
      rows = Math.min(216, Math.max(96, Math.round(h * 0.34)))
    }

    function render(seconds: number, dark = options.dark) {
      if (disposed || gl.isContextLost()) return false
      if (!columns) resize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight))
      const palette = dark ? DARK : LIGHT
      if (dark !== lastMode) {
        gl.clearColor(...palette.background, 1)
        gl.uniform3fv(water, palette.water)
        gl.uniform3fv(foam, palette.foam)
        gl.uniform1f(strength, palette.strength)
        lastMode = dark
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(grid, columns, rows)
      gl.uniform1f(viewAspect, aspect)
      gl.uniform1f(pixelRatio, ratio)
      gl.uniform1f(time, 2.8 + (Number.isFinite(seconds) ? seconds : 0))
      gl.drawArrays(gl.POINTS, 0, columns * rows)
      return !gl.isContextLost()
    }

    canvas.addEventListener('webglcontextlost', onContextLost)
    return { backend: 'webgl2', resize, render, dispose }
  } catch {
    dispose()
    return null
  }
}
