import type { HomeThemePoint } from './home-theme-renderer'
import { createWallpaperGl, setWallpaperPaper, wallpaperProgram, type WallpaperGlOptions } from './home-wallpaper-gl'

// Shader adapted from React Bits Line Waves, Copyright (c) 2026 David Haz.
// https://reactbits.dev/r/LineWaves-TS-CSS.json · build/figma-generation/LICENSE-react-bits.md

const MAX_RIPPLES = 4

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPixel;
uniform float uTime;
uniform float uLines;
uniform float uWidth;
uniform float uGlow;
uniform float uBrightness;
uniform float uHighlight;
uniform float uHighlightWidth;
uniform float uWarp;
uniform float uScale;
uniform float uRotation;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uCycle;
uniform float uEdge;
uniform vec4 uMouse;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform float uReveal;
uniform float uLight;
uniform float uOpacity;
uniform vec3 uPaper;
out vec4 fragColor;

vec2 rotate(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float bend(vec2 p, float t) {
  vec2 q = p * 2.0 / uScale;
  float w = 0.6 * sin(q.x * 0.55 + t * 0.4 + 0.6 * sin(q.y * 0.9 - t * 0.28));
  w += 0.21 * sin(q.x * 1.3 - t * 0.33 + q.y * 0.8 + 1.3);
  w += 0.12 * sin(q.y * 2.3 + q.x * 0.9 - t * 0.37 + 0.4);
  return w * uWarp * uScale * 0.46;
}

float river(vec2 p, float y, float t) {
  float drift = 0.7 * (0.18 * sin(p.x * 1.6 - t * 0.33 + 0.7) + 0.1 * sin(p.x * 3.1 + t * 0.21));
  float center = 0.5 * (0.2 * sin(t * 0.17) + 0.08 * sin(t * 0.29 + 1.3));
  float width = 0.13 * uHighlightWidth;
  float near = (y - center - drift) / width;
  float far = (y + 0.22 * sin(t * 0.13 + 2.0) - drift * 0.6 + 0.3) / (width * 0.55);
  return max(exp(-near * near), exp(-far * far) * 0.7);
}

vec3 palette(float x) {
  x = fract(x) * 3.0;
  if (x < 1.0) return mix(uColor1, uColor2, smoothstep(0.0, 1.0, x));
  if (x < 2.0) return mix(uColor2, uColor3, smoothstep(1.0, 2.0, x));
  return mix(uColor3, uColor1, smoothstep(2.0, 3.0, x));
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = rotate((gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y, uRotation);
  float t = uTime;

  vec2 mouse = rotate(uMouse.xy, uRotation);
  vec2 toMouse = p - mouse;
  float lens = exp(-dot(toMouse, toMouse) / (uMouse.w * uMouse.w));
  p.y -= (p.y - mouse.y) * lens * uMouse.z;

  float ring = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.w <= 0.0) continue;
    float x = (length(p - rotate(ripple.xy, uRotation)) - ripple.z * 0.6) / 0.08;
    float fade = exp(-ripple.z * 1.3) * smoothstep(0.0, 0.12, ripple.z);
    float bump = exp(-x * x);
    p.y -= x * bump * 0.07 * fade;
    ring += bump * fade;
  }

  float w = bend(p, t);
  float y = p.y + w;
  float phi = y * uLines;
  float fw = max(fwidth(phi), 1e-5);
  float crowd = smoothstep(0.18, 0.5, fw);

  float fold = smoothstep(1.3, 2.2, fw * uResolution.y / uLines);
  float shimmer = mix(1.0, smoothstep(0.15, 0.85, noise(vec2(y * 1.6 + t * 0.07, p.x * 0.55 - t * 0.22))), 0.5);
  float lit = max(river(p, y, t), fold * 0.9) * shimmer;
  float light = mix(1.0, 0.07 + 0.93 * lit, uHighlight);
  light += (1.0 - light) * min(lens * step(0.0001, uMouse.z) * 0.9 + ring * 0.6, 1.0);

  float dist = abs(fract(phi + 0.5) - 0.5) / fw;
  float width = uWidth * uPixel * (1.0 + mix(1.5, 0.6, uLight) * lit * uHighlight);
  float cover = clamp(min(dist + width * 0.5, 0.5) - max(dist - width * 0.5, -0.5), 0.0, 1.0);
  cover = mix(cover, min(width * fw, 1.0), crowd);
  float halo = exp(-dist / (2.2 * uPixel)) * (1.0 - crowd) * uGlow;
  float thread = mix(1.0, 0.55 + 0.45 * hash(vec2(floor(phi + 0.5), 7.3)), 0.45 * (1.0 - crowd));

  float span = 0.5 * sqrt(aspect * aspect + 1.0);
  float sweep = -span + (2.0 * span + 0.6) * uReveal;
  float reveal = 1.0 - smoothstep(sweep - 0.6, sweep, p.x);

  float edge = 1.0;
  if (uEdge > 0.0) {
    float ex = min(uv.x, 1.0 - uv.x) * aspect;
    float ey = min(uv.y, 1.0 - uv.y);
    edge = smootherstep(0.0, uEdge * 0.5, ex) * smootherstep(0.0, uEdge * 0.5, ey);
  }

  vec3 tint = palette(y * 0.3 + p.x * 0.2 + uCycle);
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;

  if (uLight > 0.5) {
    float low = min(tint.r, min(tint.g, tint.b));
    float chroma = max(tint.r, max(tint.g, tint.b)) - low;
    vec3 hue = (tint - low) / max(chroma, 1e-3);
    vec3 ink = mix(vec3(0.08), hue * 0.56 + 0.06, smoothstep(0.04, 0.2, chroma));
    float alpha = (cover + halo * 0.35) * thread * light * uBrightness * reveal * edge * 0.78 * uOpacity;
    alpha = clamp(alpha + grain, 0.0, 1.0);
    fragColor = vec4(ink * alpha + uPaper * (1.0 - alpha), 1.0);
    return;
  }

  float strength = (cover + halo) * thread * light * uBrightness * reveal * edge;
  vec3 color = clamp(tint * strength * uOpacity, 0.0, 1.0);
  float alpha = max(color.r, max(color.g, color.b));
  color = clamp(color + grain, 0.0, 1.0);
  fragColor = vec4(min(color, vec3(alpha)) + uPaper * (1.0 - alpha), 1.0);
}`

export function createLineWavesRenderer(canvas: HTMLCanvasElement, options: WallpaperGlOptions) {
  return createWallpaperGl(canvas, options, (gl, preview) => {
    const { program, uniforms: u } = wallpaperProgram(gl, FRAGMENT,
      ['uResolution', 'uPixel', 'uTime', 'uLines', 'uWidth', 'uGlow', 'uBrightness', 'uHighlight',
        'uHighlightWidth', 'uWarp', 'uScale', 'uRotation', 'uColor1', 'uColor2', 'uColor3',
        'uCycle', 'uEdge', 'uMouse', 'uRipples[0]', 'uReveal', 'uLight', 'uOpacity', 'uPaper'])
    gl.useProgram(program)
    gl.uniform1f(u.uLines, preview ? 44 : 72)
    gl.uniform1f(u.uWidth, preview ? .95 : 1.3)
    gl.uniform1f(u.uGlow, .6)
    gl.uniform1f(u.uBrightness, 1)
    gl.uniform1f(u.uHighlight, 1)
    gl.uniform1f(u.uHighlightWidth, 1)
    gl.uniform1f(u.uWarp, 1)
    gl.uniform1f(u.uScale, 1)
    gl.uniform1f(u.uRotation, -33 * Math.PI / 180)
    gl.uniform3f(u.uColor1, 1, 1, 1)
    gl.uniform3f(u.uColor2, 1, 1, 1)
    gl.uniform3f(u.uColor3, 1, 1, 1)
    gl.uniform1f(u.uCycle, 0)
    gl.uniform1f(u.uEdge, 0)
    gl.uniform1f(u.uReveal, 1)
    gl.uniform1f(u.uOpacity, 1)

    let pointer: HomeThemePoint | null = null
    let hoverX = 0, hoverY = 0, presence = 0, last = 0
    const ripples: { position: HomeThemePoint; start: number }[] = []
    const rippleData = new Float32Array(MAX_RIPPLES * 4)
    return {
      interact(position, ripple) {
        pointer = position
        if (position && ripple) {
          if (ripples.length >= MAX_RIPPLES) ripples.shift()
          ripples.push({ position, start: last })
        }
      },
      draw({ width, height, ratio }, seconds, dark) {
        const dt = Math.min(.1, Math.max(0, seconds - last))
        last = seconds
        const aspect = width / height
        if (pointer) {
          const follow = 1 - Math.exp(-dt * 10)
          if (presence < .002) [hoverX, hoverY] = pointer
          hoverX += (pointer[0] - hoverX) * follow
          hoverY += (pointer[1] - hoverY) * follow
        }
        presence += (Number(pointer !== null) - presence) * (1 - Math.exp(-dt * 5))
        while (ripples[0] && seconds - ripples[0].start > 2.6) ripples.shift()
        rippleData.fill(0)
        ripples.forEach(({ position, start }, index) => {
          rippleData.set([position[0] * aspect / 2, position[1] / 2, Math.max(0, seconds - start), 1], index * 4)
        })
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.useProgram(program)
        gl.uniform2f(u.uResolution, canvas.width, canvas.height)
        gl.uniform1f(u.uPixel, ratio)
        gl.uniform1f(u.uTime, seconds * .75)
        gl.uniform4f(u.uMouse, hoverX * aspect / 2, hoverY / 2, presence * .32, .2)
        gl.uniform4fv(u['uRipples[0]'], rippleData)
        gl.uniform1f(u.uLight, dark ? 0 : 1)
        setWallpaperPaper(gl, u.uPaper, dark)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      },
      dispose() { gl.deleteProgram(program) }
    }
  })
}
