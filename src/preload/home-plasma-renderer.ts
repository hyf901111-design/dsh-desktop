import type { HomeThemePoint } from './home-theme-renderer'
import { createWallpaperGl, setWallpaperPaper, wallpaperProgram, type WallpaperGlOptions } from './home-wallpaper-gl'

// Shader adapted from React Bits Plasma, Copyright (c) 2026 David Haz.
// https://reactbits.dev/r/Plasma-TS-CSS.json · build/figma-generation/LICENSE-react-bits.md

const VOLUME = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform vec2 uScale;
uniform float uZoom;
uniform float uTime;
uniform float uTwist;
uniform float uWave;
uniform float uSharpness;
uniform vec2 uOrbit;
uniform float uDither;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 c = (gl_FragCoord.xy * uScale - 0.5 * uView) / uZoom;
  vec3 rd = normalize(vec3(c, uView.y));
  vec3 ro = vec3(0.0, 0.0, -4.0);
  float cy = cos(uOrbit.x);
  float sy = sin(uOrbit.x);
  float cx = cos(uOrbit.y);
  float sx = sin(uOrbit.y);
  mat3 orbit = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
  ro = orbit * ro;
  rd = orbit * rd;
  float z = 0.0;
  float density = 0.0;
  float band = 0.0;
  for (int i = 0; i < 60; i++) {
    vec3 p = ro + rd * z;
    vec3 s = p;
    float d = p.y - uTime;
    p.x += uWave * (1.0 + p.y) * sin(d + p.x * 0.1) * cos(0.34 * d + p.x * 0.05);
    vec2 q = p.xz *= mat2(cos(p.y * uTwist + vec4(0.0, 11.0, 33.0, 0.0) - uTime));
    float shell = abs(sqrt(length(q * q)) - 0.25 * (5.0 + s.y)) / 3.0;
    float stepLength = shell + 0.0008;
    z += stepLength;
    float phase = s.y + p.z * 0.5 + s.z - length(s - p);
    float weight = (1.0 + sin(phase + 8.0)) * exp(-shell * uSharpness) * stepLength;
    density += weight;
    band += weight * (0.5 + 0.5 * sin(phase * 0.5 + 1.0));
  }
  vec2 encoded = sqrt(vec2(density, band) / (1.0 + vec2(density, band)));
  encoded += (vec2(hash(gl_FragCoord.xy), hash(gl_FragCoord.yx + 17.0)) - 0.5) * uDither;
  outColor = vec4(encoded, 0.0, 1.0);
}`

const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uVolume;
uniform vec2 uResolution;
uniform vec3 uColor;
uniform vec3 uHighlight;
uniform vec3 uInk;
uniform float uGain;
uniform float uShine;
uniform float uPresence;
uniform float uGrain;
uniform float uFade;
uniform float uOpacity;
uniform float uTime;
uniform float uLightMode;
uniform vec3 uHeat;
uniform vec3 uPaper;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float smootherstep(float edge, float x) {
  float t = clamp(x / max(edge, 0.0001), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 encoded = clamp(texture(uVolume, uv).rg, 0.0, 0.9995);
  encoded *= encoded;
  vec2 volume = encoded / (1.0 - encoded);
  vec2 offset = (gl_FragCoord.xy - uHeat.xy) / uResolution.y;
  float heat = uHeat.z * exp(-dot(offset, offset) / 0.05);
  float density = volume.r * uGain * uPresence * (1.0 + heat * 0.35);
  float band = clamp(volume.g / max(volume.r, 0.00001), 0.0, 1.0);
  vec3 tint = mix(uColor, uHighlight, band * 0.35);
  vec3 hdr = tint * density + uHighlight * density * density * uShine;
  float peak = max(hdr.r, max(hdr.g, hdr.b));
  float level = 1.0 - exp(-peak);
  float hot = smoothstep(1.0, 3.0, peak);
  float edge = uFade * 0.5;
  float mask = smootherstep(edge, uv.x) * smootherstep(edge, 1.0 - uv.x) * smootherstep(edge, uv.y) * smootherstep(edge, 1.0 - uv.y);
  mask *= uOpacity;
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain;
  if (uLightMode > 0.5) {
    vec3 color = mix(uInk, vec3(1.0), hot * 0.75);
    float alpha = clamp(pow(level, 0.8) * 0.9 * (1.0 + grain), 0.0, 1.0) * mask;
    outColor = vec4(color * alpha + uPaper * (1.0 - alpha), 1.0);
  } else {
    vec3 hue = hdr / max(peak, 0.0001);
    vec3 color = mix(hue * level, vec3(level), hot * 0.6);
    color = pow(color, vec3(1.0 / 2.2));
    color = clamp(color + grain * level, 0.0, 1.0) * mask;
    float alpha = max(color.r, max(color.g, color.b));
    outColor = vec4(color + uPaper * (1.0 - alpha), 1.0);
  }
}`

const PRESET = {
  scale: 0.85, twist: 0.85, grain: 0.05, quality: 0.65,
  opacity: 0.85, fade: 0.5, brightness: 1.25, speed: 1.4, wave: 1.7
} as const
const BASE = [166, 163, 184].map(v => (v / 255) ** 2.2)
const HIGHLIGHT = BASE.map(v => v + (1 - v) * .85)
const LUMINANCE = .2126 * BASE[0]! + .7152 * BASE[1]! + .0722 * BASE[2]!
const INK = BASE.map(v => (v * Math.min(1, .16 / LUMINANCE)) ** (1 / 2.2))

export function createPlasmaRenderer(canvas: HTMLCanvasElement, options: WallpaperGlOptions) {
  return createWallpaperGl(canvas, options, gl => {
    const volume = wallpaperProgram(gl, VOLUME,
      ['uView', 'uScale', 'uZoom', 'uTime', 'uTwist', 'uWave', 'uSharpness', 'uOrbit', 'uDither'])
    const target = gl.createTexture(), framebuffer = gl.createFramebuffer()
    const disposeVolume = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.deleteTexture(target)
      gl.deleteFramebuffer(framebuffer)
      gl.deleteProgram(volume.program)
    }
    if (!target || !framebuffer) { disposeVolume(); throw Error('Cannot allocate plasma volume') }
    let composite: ReturnType<typeof createComposite>
    function createComposite() {
      return wallpaperProgram(gl, COMPOSITE,
        ['uVolume', 'uResolution', 'uColor', 'uHighlight', 'uInk', 'uGain', 'uShine', 'uPresence',
          'uGrain', 'uFade', 'uOpacity', 'uTime', 'uLightMode', 'uHeat', 'uPaper'])
    }
    try { composite = createComposite() } catch (error) { disposeVolume(); throw error }

    const float = !!gl.getExtension('EXT_color_buffer_float')
    gl.bindTexture(gl.TEXTURE_2D, target)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.useProgram(volume.program)
    gl.uniform1f(volume.uniforms.uZoom, PRESET.scale)
    gl.uniform1f(volume.uniforms.uTwist, PRESET.twist)
    gl.uniform1f(volume.uniforms.uWave, .4 * PRESET.wave)
    gl.uniform1f(volume.uniforms.uSharpness, 55)
    gl.uniform1f(volume.uniforms.uDither, float ? 0 : 1 / 255)

    const c = composite.uniforms
    gl.useProgram(composite.program)
    gl.uniform1i(c.uVolume, 0)
    gl.uniform3fv(c.uColor, BASE)
    gl.uniform3fv(c.uHighlight, HIGHLIGHT)
    gl.uniform3fv(c.uInk, INK)
    gl.uniform1f(c.uGain, 4.8 * PRESET.brightness)
    gl.uniform1f(c.uShine, .025)
    gl.uniform1f(c.uPresence, 1)
    gl.uniform1f(c.uGrain, PRESET.grain)
    gl.uniform1f(c.uFade, PRESET.fade)
    gl.uniform1f(c.uOpacity, PRESET.opacity)

    let pointer: HomeThemePoint | null = null
    let yaw = 0, pitch = 0, heat = 0, heatX = 0, heatY = 0, last = 0
    let targetWidth = 0, targetHeight = 0
    return {
      interact(position) { pointer = position },
      draw({ width, height }, seconds, dark) {
        const dt = Math.min(.1, Math.max(0, seconds - last))
        last = seconds
        const follow = 1 - Math.exp(-dt * 5)
        yaw += ((pointer?.[0] ?? 0) * .45 - yaw) * follow
        pitch += (-(pointer?.[1] ?? 0) * .09 - pitch) * follow
        heat += (Number(pointer !== null) - heat) * follow
        heatX += ((pointer?.[0] ?? 0) - heatX) * follow
        heatY += ((pointer?.[1] ?? 0) - heatY) * follow

        const quality = Math.min(PRESET.quality, Math.sqrt(1_600_000 / (width * height)))
        const w = Math.max(1, Math.round(width * quality)), h = Math.max(1, Math.round(height * quality))
        gl.activeTexture(gl.TEXTURE0)
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
        if (w !== targetWidth || h !== targetHeight) {
          targetWidth = w
          targetHeight = h
          gl.bindTexture(gl.TEXTURE_2D, target)
          gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null)
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0)
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false
        }
        gl.bindTexture(gl.TEXTURE_2D, null)
        gl.viewport(0, 0, w, h)
        gl.useProgram(volume.program)
        const v = volume.uniforms
        const clock = seconds * PRESET.speed
        gl.uniform2f(v.uView, width, height)
        gl.uniform2f(v.uScale, width / w, height / h)
        gl.uniform1f(v.uTime, clock * .4)
        gl.uniform2f(v.uOrbit, yaw, pitch)
        gl.drawArrays(gl.TRIANGLES, 0, 3)

        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.useProgram(composite.program)
        gl.uniform2f(c.uResolution, canvas.width, canvas.height)
        gl.uniform1f(c.uTime, clock % 1000)
        gl.uniform1f(c.uLightMode, dark ? 0 : 1)
        gl.uniform3f(c.uHeat, (heatX + 1) * canvas.width / 2, (heatY + 1) * canvas.height / 2, heat)
        setWallpaperPaper(gl, c.uPaper, dark)
        gl.bindTexture(gl.TEXTURE_2D, target)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      },
      dispose() { disposeVolume(); gl.deleteProgram(composite.program) }
    }
  })
}
