import type { HomeThemePoint, HomeThemeRenderer } from './home-theme-renderer'

const EYE_HEIGHT = 2.36
const FOCAL_LENGTH = 1.58
const HORIZON = 0.80
const RIPPLE_SECONDS = 2.35
const MAX_RIPPLES = 3
// Keep ambient travel independent of the pointer ripple clock.
const SWELL_RATE = 2.10

const VERTEX_SHADER = `#version 300 es
precision highp float;
uniform vec2 uGrid;
uniform float uAspect;
uniform float uPixelRatio;
uniform float uTime;
uniform vec3 uPointer;
uniform vec2 uParallax;
uniform vec3 uRipples[${MAX_RIPPLES}];
uniform int uRippleCount;
out float vGlint;
out float vOpacity;

const float eyeHeight = ${EYE_HEIGHT};
const float focalLength = ${FOCAL_LENGTH};
const float horizon = ${HORIZON.toFixed(2)};

struct Wave {
  vec2 shift;
  vec2 gradient;
  float height;
  float compression;
};

float hash(float value) {
  return fract(sin(value) * 43758.5453);
}

void addSwell(inout Wave shape, vec2 point, vec2 direction, float frequency, float amplitude, float phaseOffset) {
  float phase = dot(point, direction) * frequency + phaseOffset;
  float bottomToCrest = cos(phase);
  float slope = -amplitude * frequency * sin(phase);
  shape.shift += direction * (slope * 0.66 / frequency);
  shape.gradient += direction * slope;
  shape.height += amplitude * bottomToCrest;
  shape.compression += amplitude * frequency * bottomToCrest;
}

void addPointerSurface(inout Wave shape, vec2 point) {
  if (uPointer.z > 0.001) {
    vec2 offset = point - uPointer.xy;
    float bump = 0.23 * uPointer.z * exp(-dot(offset, offset) / 1.50);
    shape.height += bump;
    shape.gradient -= offset * (bump * 1.33);
  }
  for (int index = 0; index < uRippleCount; index++) {
    vec3 pulse = uRipples[index];
    vec2 offset = point - pulse.xy;
    float radius = length(offset);
    float travel = radius - pulse.z * 3.1;
    float life = 1.0 - smoothstep(0.0, ${RIPPLE_SECONDS}, pulse.z);
    float envelope = 0.115 * life * exp(-travel * travel * 2.6);
    float ring = cos(travel * 8.2) * envelope;
    shape.height += ring;
    shape.gradient -= offset / max(radius, 0.05) * (sin(travel * 8.2) * envelope * 8.2);
  }
}

void main() {
  float id = float(gl_VertexID);
  float grain = hash(id + 0.73);
  vec2 cell = vec2(mod(id, uGrid.x), floor(id / uGrid.x));
  vec2 jitter = 0.5 + (vec2(grain, hash(id + 71.31)) - 0.5) * 0.74;
  vec2 uv = (cell + jitter) / uGrid;
  // Sampling in reciprocal depth keeps the foreground populated. The curved
  // distribution reserves enough samples for compressed swells at the horizon.
  float depth = 1.0 / mix(1.0 / 1.64, 1.0 / 58.0, pow(uv.y, 0.83));
  vec2 point = vec2((uv.x - 0.5) * 1.47 * depth * uAspect, depth);
  float modulation = sin(point.x * 0.32 - point.y * 0.16 + uTime * 0.19);
  float crossSwell = sin(point.x * 0.46 + point.y * 0.27 - uTime * 0.24);
  Wave shape = Wave(vec2(0.0), vec2(0.0), 0.0, 0.0);
  addSwell(shape, point, vec2(0.12, 0.99), 1.22, 0.32, uTime * 0.96 + 0.64 * modulation + 0.44 * crossSwell);
  addSwell(shape, point, vec2(-0.24, 0.97), 1.66, 0.20, uTime * 1.17 + 1.7 - 0.50 * crossSwell);
  addSwell(shape, point, vec2(0.32, 0.95), 2.51, 0.105, uTime * 1.47 - 0.48 * modulation);
  addSwell(shape, point, vec2(-0.45, 0.89), 3.38, 0.052, uTime * 1.73 + 2.9);
  addSwell(shape, point, vec2(0.18, 0.98), 5.76, 0.027, uTime * 2.13);
  // The near water is a sheet of fine particles. The taller, overlapping
  // swells are farther out where perspective compresses their crests.
  float swellDepth = mix(0.49, 1.0, smoothstep(2.35, 5.4, depth));
  shape.shift *= swellDepth;
  shape.height *= swellDepth;
  shape.gradient *= swellDepth;
  addPointerSurface(shape, point);

  point += shape.shift;
  vec2 view = focalLength * vec2(point.x / uAspect, shape.height - eyeHeight) / point.y;
  view.y += horizon;
  view += uParallax / (1.0 + 0.12 * point.y);
  gl_Position = vec4(view, 0.0, 1.0);

  vec3 normal = normalize(vec3(-shape.gradient.x, 1.0, -shape.gradient.y));
  vec3 toCamera = normalize(vec3(-point.x, eyeHeight - shape.height, -point.y));
  vec3 halfVector = normalize(toCamera + vec3(-0.20, 0.69, 0.70));
  float specular = pow(max(dot(normal, halfVector), 0.0), 38.0);
  float crest = smoothstep(0.08, 0.54, shape.compression);
  float depthFade = 1.0 - smoothstep(22.0, 56.0, point.y);
  float reflectionDepth = mix(0.075, 1.0, smoothstep(-0.37, 0.35, view.y));
  float distantReflection = mix(1.0, 1.74, smoothstep(0.23, 0.69, view.y));
  float foreground = 1.0 - smoothstep(-0.82, 0.03, view.y);
  float grainBands = 0.89 + 0.22 * smoothstep(-0.7, 0.7, sin(point.x * 0.86 + point.y * 8.1 + modulation));
  float visibleGrain = mix(0.112, 0.134 * grainBands, foreground);
  float grainLight = 0.52 + 0.48 * grain;
  float brokenFoam = 0.45 + 0.55 * smoothstep(-0.5, 0.7, sin(point.x * 1.55 + point.y * 1.13 + uTime * 0.31));
  vGlint = clamp(specular * crest * reflectionDepth * distantReflection * brokenFoam * 3.15, 0.0, 1.0);
  vOpacity = (visibleGrain + 0.082 * crest * reflectionDepth + 1.02 * vGlint) * grainLight * depthFade;

  // The glow stays sub-pixel at normal desktop scale. Brighter particles
  // grow slightly, so a highlight looks like foam rather than a solid stroke.
  gl_PointSize = max(1.47, uPixelRatio * (0.93 + 0.41 * grain + 0.55 * vGlint));
}
`

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform vec3 uWater;
uniform vec3 uFoam;
uniform float uInkStrength;
in float vGlint;
in float vOpacity;
out vec4 color;

void main() {
  float radius = length(gl_PointCoord - 0.5);
  float coverage = 1.0 - smoothstep(0.055, 0.51, radius);
  color = vec4(mix(uWater, uFoam, sqrt(vGlint)), coverage * vOpacity * uInkStrength);
}
`

const DARK = {
  background: [12 / 255, 14 / 255, 18 / 255],
  water: [0.42, 0.47, 0.55],
  foam: [0.86, 0.91, 0.99],
  strength: 1
} as const
const LIGHT = {
  background: [247 / 255, 248 / 255, 251 / 255],
  water: [0.49, 0.54, 0.62],
  foam: [0.16, 0.22, 0.34],
  strength: 1.14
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
    const pointerUniform = gl.getUniformLocation(program, 'uPointer')
    const parallax = gl.getUniformLocation(program, 'uParallax')
    const ripplesUniform = gl.getUniformLocation(program, 'uRipples[0]')
    const rippleCount = gl.getUniformLocation(program, 'uRippleCount')
    const water = gl.getUniformLocation(program, 'uWater')
    const foam = gl.getUniformLocation(program, 'uFoam')
    const strength = gl.getUniformLocation(program, 'uInkStrength')
    const preview = options.preview || options.thumbnail
    const maxDimension = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    let lastMode: boolean | undefined
    let lastTime = 0
    let target: HomeThemePoint | null = null
    let pointerX = 0, pointerY = 0, pointerStrength = 0
    const ripples: { position: HomeThemePoint; started: number }[] = []
    const pulses = new Float32Array(MAX_RIPPLES * 3)

    function toWorld(position: HomeThemePoint): HomeThemePoint {
      const z = EYE_HEIGHT * FOCAL_LENGTH / Math.max(0.17, HORIZON - position[1])
      return [position[0] * z * aspect / FOCAL_LENGTH, z]
    }

    function interact(position: HomeThemePoint | null, ripple = false) {
      if (disposed || preview) return
      target = position && position[1] < HORIZON - 0.17 ? position : null
      if (ripple && target) {
        if (ripples.length === MAX_RIPPLES) ripples.shift()
        ripples.push({ position: toWorld(target), started: lastTime })
      }
    }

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
      columns = Math.min(920, Math.max(176, Math.round(w * (preview ? 0.92 : 0.97))))
      rows = Math.min(390, Math.max(136, Math.round(h * 0.64)))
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
      const elapsed = Number.isFinite(seconds) ? seconds : 0
      const blend = 1 - Math.exp(-9 * Math.max(0, Math.min(0.1, elapsed - lastTime)))
      lastTime = elapsed
      if (target) {
        // Start the movement at the cursor after entering from outside the sea.
        const smoothing = pointerStrength < 0.005 ? 1 : blend
        pointerX += (target[0] - pointerX) * smoothing
        pointerY += (target[1] - pointerY) * smoothing
      }
      pointerStrength += ((target ? 1 : 0) - pointerStrength) * blend
      const [x, z] = toWorld([pointerX, pointerY])
      gl.uniform3f(pointerUniform, x, z, pointerStrength)
      gl.uniform2f(parallax, pointerX * 0.033 * pointerStrength, pointerY * 0.025 * pointerStrength)
      while (ripples.length && elapsed - ripples[0]!.started > RIPPLE_SECONDS) ripples.shift()
      for (const [index, pulse] of ripples.entries()) {
        pulses[index * 3] = pulse.position[0]
        pulses[index * 3 + 1] = pulse.position[1]
        pulses[index * 3 + 2] = Math.max(0, elapsed - pulse.started)
      }
      gl.uniform1i(rippleCount, ripples.length)
      if (ripples.length) gl.uniform3fv(ripplesUniform, pulses, 0, ripples.length * 3)
      gl.uniform1f(time, 3.65 + elapsed * SWELL_RATE)
      gl.drawArrays(gl.POINTS, 0, columns * rows)
      return !gl.isContextLost()
    }

    canvas.addEventListener('webglcontextlost', onContextLost)
    return { backend: 'webgl2', resize, render, interact, dispose }
  } catch {
    dispose()
    return null
  }
}
