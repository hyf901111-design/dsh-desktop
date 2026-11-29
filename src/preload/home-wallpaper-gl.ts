import type { HomeThemeRenderer } from './home-theme-renderer'

export type WallpaperGlOptions = { dark: boolean; preview?: boolean; thumbnail?: boolean }
export type WallpaperGlSize = { width: number; height: number; ratio: number }
type WallpaperGlScene = {
  draw(size: WallpaperGlSize, seconds: number, dark: boolean): boolean | void
  interact?: HomeThemeRenderer['interact']
  dispose?(): void
}

const TRIANGLE = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
void main() { gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0); }
`

export function wallpaperProgram<const Names extends readonly string[]>(gl: WebGL2RenderingContext, fragment: string, names: Names, vertexSource = TRIANGLE) {
  const vertex = gl.createShader(gl.VERTEX_SHADER)
  const pixel = gl.createShader(gl.FRAGMENT_SHADER)
  const program = gl.createProgram()
  try {
    if (!vertex || !pixel || !program) throw Error('Cannot allocate wallpaper shader')
    for (const [shader, source] of [[vertex, vertexSource], [pixel, fragment]] as const) {
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? 'Wallpaper shader compilation failed')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? 'Wallpaper shader linking failed')
    const uniforms = {} as Record<Names[number], WebGLUniformLocation | null>
    for (const name of names as readonly Names[number][]) uniforms[name] = gl.getUniformLocation(program, name)
    return { program, uniforms }
  } catch (error) {
    gl.deleteProgram(program)
    throw error
  } finally {
    gl.deleteShader(vertex)
    gl.deleteShader(pixel)
  }
}

// Use the same opaque canvas colors for the gallery preview, its still and the desktop.
export function setWallpaperPaper(gl: WebGL2RenderingContext, location: WebGLUniformLocation | null, dark: boolean) {
  if (dark) gl.uniform3f(location, 18 / 255, 15 / 255, 23 / 255)
  else gl.uniform3f(location, 247 / 255, 248 / 255, 252 / 255)
}

export function createWallpaperGl(
  canvas: HTMLCanvasElement, options: WallpaperGlOptions,
  createScene: (gl: WebGL2RenderingContext, preview: boolean) => WallpaperGlScene
): HomeThemeRenderer | null {
  let context: WebGL2RenderingContext | null
  try {
    context = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: options.thumbnail === true
    })
  } catch { return null }
  if (!context) return null
  const gl = context
  const preview = options.preview === true || options.thumbnail === true
  const vao = gl.createVertexArray()
  const lose = () => { if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext() }
  if (!vao) { lose(); return null }
  let scene: WallpaperGlScene
  try { scene = createScene(gl, preview) } catch {
    gl.deleteVertexArray(vao)
    lose()
    return null
  }
  let size: WallpaperGlSize | undefined
  let disposed = false
  function resize(width: number, height: number) {
    if (disposed || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
    const ratio = Math.min(canvas.ownerDocument.defaultView?.devicePixelRatio || 1,
      2, Math.sqrt(2_400_000 / (width * height)), 4096 / Math.max(width, height))
    if (size?.width === width && size.height === height && size.ratio === ratio) return
    size = { width, height, ratio }
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
  }
  return {
    backend: 'webgl2',
    resize,
    interact: preview ? undefined : scene.interact,
    render(seconds, dark = options.dark) {
      if (disposed || gl.isContextLost()) return false
      if (!size) resize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight))
      if (!size) return false
      gl.bindVertexArray(vao)
      return scene.draw(size, Number.isFinite(seconds) ? seconds : 0, dark) !== false
    },
    dispose() {
      if (disposed) return
      disposed = true
      gl.useProgram(null)
      gl.bindVertexArray(null)
      gl.deleteVertexArray(vao)
      scene.dispose?.()
      lose()
    }
  }
}
