import type { HomeThemePoint } from './home-theme-renderer'
import { createWallpaperGl, setWallpaperPaper, wallpaperProgram, type WallpaperGlOptions } from './home-wallpaper-gl'

// Shaders adapted from React Bits Ghost Fibers, Copyright (c) 2026 David Haz.
// https://reactbits.dev/r/GhostFibers-TS-CSS.json · build/figma-generation/LICENSE-react-bits.md

const CAMERA = 7.5
const FOV = .56
const FOCAL = 1 / (2 * Math.tan(FOV / 2))
const RIBBON_LENGTH = 24
const PLACEMENTS = [[0, 0, 0, 0], [1.9, -4.6, -.08, 2.4], [-1.05, 2, .12, 4.1]] as const
const RIBBON_GAIN = [1, .5, .55] as const

const HEADER = `#version 300 es
precision highp float;
`;

const SHAPE = `
uniform float uTime;
uniform float uTwist;
uniform float uRoll;
uniform float uWaves;
uniform float uWidth;
uniform float uRibbon;
uniform mat3 uOrient;
uniform float uScale;
uniform vec4 uPlace;
uniform float uVolume;

float hash11(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

vec3 centerLocal(float s) {
  float t = uTime;
  float ph = uPlace.w;
  float x = s * ${RIBBON_LENGTH.toFixed(1)};
  float y = uWaves * (0.52 * sin(x * 0.43 + t * 0.31 + ph) + 0.26 * sin(x * 0.79 - t * 0.23 + 1.3 + ph * 0.7)) + uPlace.x + x * uPlace.z;
  float z = uWaves * 0.65 * sin(x * 0.33 + t * 0.19 + 0.7 + ph * 1.3) + uPlace.y;
  return vec3(x, y, z);
}

float twistAt(float s, float layer) {
  float x = s * ${RIBBON_LENGTH.toFixed(1)};
  return uTwist * 0.483 * x + uRoll + uPlace.w * 0.6 + layer * uVolume * 0.42 + 0.5 * sin(x * 0.26 + uTime * 0.27 + uPlace.w);
}

vec3 ribbonPoint(float s, float v, float n, float layer, out vec3 normal) {
  vec3 c0 = centerLocal(s);
  vec3 c1 = centerLocal(s + 0.004);
  vec3 tangent = normalize(c1 - c0);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 n0 = normalize(up - tangent * dot(up, tangent));
  vec3 b0 = cross(tangent, n0);
  float th = twistAt(s, layer);
  vec3 across = cos(th) * n0 + sin(th) * b0;
  vec3 sheet = -sin(th) * n0 + cos(th) * b0;
  float halfWidth = uWidth * (0.78 + 0.22 * cos(s * 3.14159));
  vec3 local = c0 + across * v * halfWidth + sheet * (n + layer * uVolume * 0.16) * halfWidth;
  normal = uOrient * sheet;
  return uOrient * (local * uScale);
}
`;

const DOT_VERTEX = `${HEADER}
${SHAPE}
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform vec2 uViewport;
uniform float uDpr;
uniform float uFibers;
uniform float uDots;
uniform float uFlow;
uniform float uSize;
uniform float uFocus;
uniform float uDof;
uniform float uMaxCoc;
uniform float uFocal;
uniform float uIntro;
uniform vec4 uPulse;
uniform vec4 uHover;
uniform float uPart;
uniform float uDotLength;
uniform float uSparkle;
uniform float uDepthSpread;
uniform float uGain;
uniform float uTips;
uniform float uTint;
uniform float uGradient;
uniform float uFold;

out vec2 vLocal;
out float vRadius;
out float vSegment;
out vec3 vLight;
out float vTint;

vec3 project(vec3 world, out float depth) {
  vec4 clip = uViewProj * vec4(world, 1.0);
  depth = clip.w;
  vec2 ndc = clip.xy / clip.w;
  return vec3((ndc * 0.5 + 0.5) * uViewport, clip.w);
}

vec2 part(vec2 px) {
  if (uPart <= 0.0 || uHover.w <= 0.0) return px;
  vec2 away = px - uHover.xy;
  float dist = length(away);
  float radius = uHover.z;
  float push = uPart * uHover.w * radius * 0.55 * exp(-dist * dist / (radius * radius));
  return px + away / max(dist, 1e-3) * push * smoothstep(0.0, radius * 0.25, dist);
}

void main() {
  int perFiber = int(uDots);
  int fiber = gl_InstanceID / perFiber;
  int bead = gl_InstanceID - fiber * perFiber;
  float fi = float(fiber);
  float fk = float(bead);

  float seed = hash11(fi * 1.731 + uRibbon * 17.0);
  float s = fract((fk + uFlow + seed * uDots) / uDots) - 0.5;
  float sNext = s + 1.0 / uDots;
  float layer = mod(fi, 3.0) - 1.0;
  float slot = floor(fi / 3.0);
  float perLayer = max(floor(uFibers / 3.0), 1.0);
  float v = ((slot + 0.5) / perLayer) * 2.0 - 1.0 + (hash11(fi * 3.113 + 4.0) - 0.5) * (1.6 / perLayer) + layer * 0.12 / perLayer;
  float depthOffset = (hash11(fi * 7.919 + 2.0) - 0.5) * uDepthSpread * (0.35 + 6.0 * s * s);

  vec3 normal;
  vec3 world = ribbonPoint(s, v, depthOffset, layer, normal);
  vec3 nextNormal;
  vec3 nextWorld = ribbonPoint(sNext, v, depthOffset, layer, nextNormal);

  float depth;
  vec3 p0 = project(world, depth);
  float nextDepth;
  vec3 p1 = project(nextWorld, nextDepth);
  vec2 px = part(p0.xy);
  vec2 pxNext = part(p1.xy);

  float baseRadius = max(0.5 * uSize * uDpr * uFocal / max(depth, 0.1), 0.45);
  float coc = min(uDof * abs(1.0 - uFocus / max(depth, 0.1)) * uViewport.y * 0.035, uMaxCoc * uDpr);
  float radius = baseRadius + coc;
  float spill = max(10.0 * uDpr, baseRadius);
  float energy = pow(baseRadius / min(radius, spill), 1.25) * pow(min(1.0, spill / radius), 2.0);

  vec3 toEye = normalize(uEye - world);
  float facing = abs(dot(normalize(normal), toEye));
  float focalPx = uViewport.y * ${FOCAL.toFixed(5)} / max(depth, 0.1);
  float widthPx = 2.0 * uWidth * uScale * focalPx;
  float stack = (widthPx * facing + 2.0 * baseRadius) / (widthPx + 2.0 * baseRadius);
  float spacingFace = length(nextWorld - world) * focalPx;
  float trail = (length(p1.xy - p0.xy) + 2.0 * baseRadius) / (spacingFace + 2.0 * baseRadius);
  float crowd = sqrt(clamp(stack * trail, 0.002, 1.0));
  float fold = pow(1.0 - facing, 6.0) * uFold;
  float endFade = smoothstep(0.5, 0.4, abs(s)) * smoothstep(1.6, 4.2, depth);
  float tipEnd = mix(0.6, 0.06 + 0.26 * hash11(fi * 9.137 + uPlace.w * 3.0), uTips);
  float tip = exp(-pow((s - tipEnd) / 0.0065, 2.0)) * uTips;
  endFade *= smoothstep(tipEnd + 0.003, tipEnd - 0.001, s);
  float appear = smoothstep(0.0, 0.12, uIntro * 1.3 - (s + 0.5) - seed * 0.12);
  float twinklePhase = hash11(fi * 13.7 + fk * 0.917 + uRibbon * 3.0);
  float twinkle = pow(max(sin(uTime * (1.2 + 2.6 * twinklePhase) * 3.0 + twinklePhase * 61.0), 0.0), 36.0) * uSparkle * (1.0 - 0.85 * uDotLength);
  float pulseGap = abs(s - uPulse.x) - uPulse.y * 0.42;
  float pulse = uPulse.z * exp(-pulseGap * pulseGap / 0.0018) * (abs(uPulse.w - uRibbon) < 0.5 ? 1.0 : 0.35);
  float strength = mix(0.45, 1.0, hash11(fi * 5.37 + 1.0)) * mix(1.0, 0.72, abs(layer) * uVolume);
  float intensity = energy * crowd * strength * endFade * appear * 0.8 * uGain * (1.0 + fold * 7.0 + twinkle * 5.0 + pulse * 4.0 + tip * 7.0);
  float highlight = clamp(fold * 0.55 + twinkle + pulse + tip, 0.0, 1.0);

  vec2 segment = (pxNext - px) * uDotLength;
  float segmentLength = length(segment);
  intensity *= mix(1.0, (2.0 * radius) / (segmentLength + 2.0 * radius) * 1.6, uDotLength);
  vec2 axis = segmentLength > 1e-3 ? segment / segmentLength : vec2(1.0, 0.0);
  vec2 perp = vec2(-axis.y, axis.x);
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : 0.0, gl_VertexID >= 2 ? 1.0 : 0.0);
  float along = mix(-radius, segmentLength + radius, corner.x);
  float across = mix(-radius, radius, corner.y);
  vec2 position = px + axis * along + perp * across;

  vLocal = vec2(along, across);
  vRadius = radius;
  vSegment = segmentLength;
  vLight = vec3(intensity, highlight, coc / max(radius, 1e-3));
  float depthTint = clamp(uTint + smoothstep(uFocus, uFocus + 5.0, depth) * 0.5, 0.0, 1.0);
  vTint = uGradient < 0.5 ? depthTint : uGradient < 1.5 ? smoothstep(-0.42, 0.42, s) : clamp(v * 0.5 + 0.5, 0.0, 1.0);
  if (intensity < 0.0005) position = vec2(-1e4);
  gl_Position = vec4(position / uViewport * 2.0 - 1.0, 0.0, 1.0);
}`;

const DUST_VERTEX = `${HEADER}
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uDpr;
uniform float uTime;
uniform float uSize;
uniform float uFocus;
uniform float uDof;
uniform float uMaxCoc;
uniform float uFocal;
uniform float uIntro;
uniform float uSparkle;
uniform float uScale;
uniform float uGradient;
uniform float uGain;

out vec2 vLocal;
out float vRadius;
out float vSegment;
out vec3 vLight;
out float vTint;

float hash11(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

void main() {
  float id = float(gl_InstanceID);
  vec3 seed = vec3(hash11(id * 1.37 + 0.3), hash11(id * 2.91 + 1.7), hash11(id * 4.17 + 2.9));
  vec3 box = vec3(9.0, 5.4, 6.0);
  vec3 p = (seed - 0.5) * box;
  p.z -= 0.6;
  p += 0.18 * vec3(sin(uTime * 0.21 + seed.x * 40.0), sin(uTime * 0.17 + seed.y * 40.0), sin(uTime * 0.13 + seed.z * 40.0));
  p *= mix(1.0, uScale, 0.5);
  vec4 clip = uViewProj * vec4(p, 1.0);
  float depth = clip.w;
  vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uViewport;
  float size = uSize * mix(0.5, 1.4, hash11(id * 7.7));
  float baseRadius = max(0.5 * size * uDpr * uFocal / max(depth, 0.1), 0.45);
  float coc = min(uDof * abs(1.0 - uFocus / max(depth, 0.1)) * uViewport.y * 0.035, uMaxCoc * uDpr * 1.6);
  float radius = baseRadius + coc;
  float spill = max(10.0 * uDpr, baseRadius);
  float energy = pow(baseRadius / min(radius, spill), 0.9) * pow(min(1.0, spill / radius), 2.0);
  float twinkle = pow(max(sin(uTime * (0.8 + 1.6 * seed.y) * 2.0 + seed.z * 50.0), 0.0), 8.0);
  float intensity = energy * (0.35 + 0.65 * twinkle) * mix(0.4, 1.0, seed.x) * smoothstep(0.3, 1.0, uIntro) * (depth > 0.2 ? 1.0 : 0.0);
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : 0.0, gl_VertexID >= 2 ? 1.0 : 0.0) * 2.0 - 1.0;
  vec2 position = px + corner * radius;
  vLocal = corner * radius;
  vRadius = radius;
  vSegment = 0.0;
  vLight = vec3(intensity * 0.8 * uGain, 0.3 + 0.6 * twinkle * uSparkle, coc / max(radius, 1e-3));
  vTint = uGradient < 0.5 ? 0.45 + 0.55 * seed.y : seed.y;
  gl_Position = vec4(position / uViewport * 2.0 - 1.0, 0.0, 1.0);
}`;

const DOT_FRAGMENT = `${HEADER}
uniform vec3 uGlowColor;
uniform vec3 uLineColor;
uniform vec3 uSecondaryColor;
in vec2 vLocal;
in float vRadius;
in float vSegment;
in vec3 vLight;
in float vTint;
out vec4 outColor;
void main() {
  float along = clamp(vLocal.x, 0.0, vSegment);
  float d = length(vec2(vLocal.x - along, vLocal.y));
  float rho = d / max(vRadius, 1e-3);
  if (rho > 1.0) discard;
  float soft = clamp(2.6 / max(vRadius, 1e-3), 0.14, 1.0);
  float disk = 1.0 - smoothstep(1.0 - soft, 1.0, rho);
  float bokeh = disk * (0.94 + 0.08 * smoothstep(0.55, 0.95, rho));
  float core = exp(-rho * rho * 3.2);
  float shape = mix(core, bokeh, smoothstep(0.25, 0.7, vLight.z));
  vec3 color = mix(mix(uGlowColor, uSecondaryColor, vTint), uLineColor, vLight.y);
  outColor = vec4(color * shape * vLight.x, shape * vLight.x);
}`;

const FULLSCREEN = `${HEADER}
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const BRIGHT_FRAGMENT = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
vec3 pick(vec2 uv) {
  vec3 c = texture(uSource, uv).rgb;
  float peak = max(max(c.r, c.g), c.b);
  return c * smoothstep(0.35, 1.2, peak);
}
void main() {
  vec2 o = uTexel;
  vec3 c = pick(vUv + vec2(-o.x, -o.y)) + pick(vUv + vec2(o.x, -o.y)) + pick(vUv + vec2(-o.x, o.y)) + pick(vUv + vec2(o.x, o.y));
  outColor = vec4(c * 0.25, 1.0);
}`;

const DOWN_FRAGMENT = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 o = uTexel;
  vec3 c = texture(uSource, vUv).rgb * 4.0;
  c += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb;
  c += texture(uSource, vUv + vec2(o.x, -o.y)).rgb;
  c += texture(uSource, vUv + vec2(-o.x, o.y)).rgb;
  c += texture(uSource, vUv + vec2(o.x, o.y)).rgb;
  outColor = vec4(c / 8.0, 1.0);
}`;

const UP_FRAGMENT = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 o = uTexel;
  vec3 c = texture(uSource, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  c += texture(uSource, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  c += texture(uSource, vUv + vec2(0.0, o.y * 2.0)).rgb;
  c += texture(uSource, vUv + vec2(o.x, o.y)).rgb * 2.0;
  c += texture(uSource, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  c += texture(uSource, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  c += texture(uSource, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  c += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  outColor = vec4(c / 12.0, 1.0);
}`;

const COMPOSITE_FRAGMENT = `${HEADER}
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uGlow;
uniform float uBrightness;
uniform float uLightMode;
uniform float uGrain;
uniform float uVignette;
uniform float uFrame;
uniform vec2 uView;
uniform float uDpr;
uniform vec3 uPaper;
in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

void main() {
  vec4 scene = texture(uScene, vUv);
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 light = (scene.rgb + bloom * uGlow) * uBrightness;
  float reach = max(uVignette * 0.3, 1e-4);
  float mask = uVignette > 0.0 ? smoother(vUv.x / reach) * smoother((1.0 - vUv.x) / reach) * smoother(vUv.y / reach) * smoother((1.0 - vUv.y) / reach) : 1.0;
  vec2 cell = floor(vUv * uView / max(uDpr, 1.0));
  float grain = hash(cell + uFrame * 17.31) + hash(cell * 1.31 + uFrame * 3.7 + 9.1) - 1.0;
  if (uLightMode > 0.5) {
    float amount = scene.a * uBrightness;
    float ink = (1.0 - exp(-amount * 1.5)) * mask;
    ink = clamp(ink * (1.0 + grain * uGrain * 2.0), 0.0, 1.0);
    vec3 hue = clamp(scene.rgb / max(scene.a, 1e-4), 0.0, 1.0);
    vec3 tone = hue * mix(1.0, 0.72, clamp(amount * 0.35, 0.0, 1.0));
    outColor = vec4(tone * ink + uPaper * (1.0 - ink), 1.0);
    return;
  }
  vec3 color = (1.0 - exp(-light * 1.25)) * mask;
  float peak = max(color.r, max(color.g, color.b));
  color = max(color + grain * uGrain * (0.25 + 0.75 * sqrt(peak)), 0.0);
  float alpha = max(color.r, max(color.g, color.b));
  outColor = vec4(color + uPaper * (1.0 - alpha), 1.0);
}`;

type Target = {
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
  width: number
  height: number
}

// Column-major Rz(roll) · Rx(pitch) · Ry(yaw), as consumed by the ribbon vertex shaders.
function ribbonOrientation(yaw: number, pitch: number) {
  const roll = Math.PI / 10
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cr = Math.cos(roll), sr = Math.sin(roll)
  return [
    cr * cy + sr * sp * sy, sr * cy - cr * sp * sy, -cp * sy,
    -sr * cp, cr * cp, sp,
    cr * sy - sr * sp * cy, sr * sy + cr * sp * cy, cp * cy
  ]
}

function viewProjection(aspect: number) {
  const focal = 1 / Math.tan(FOV / 2)
  const range = 1 / (.1 - 60)
  const depth = (60 + .1) * range
  return [focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0, depth, -1, 0, 0, 2 * .1 * 60 * range - depth * CAMERA, CAMERA]
}

function ribbonNear(pointer: HomeThemePoint, time: number, fit: number, orient: number[], projection: number[]) {
  let nearest = { gap: Infinity, ribbon: 0, along: 0, depth: CAMERA }
  for (const [ribbon, [offsetY, offsetZ, slope, phase]] of PLACEMENTS.entries()) {
    for (let sample = 0; sample <= 72; sample++) {
      const along = sample / 72 - .5
      const x = along * RIBBON_LENGTH
      const y = .52 * Math.sin(x * .43 + time * .31 + phase)
        + .26 * Math.sin(x * .79 - time * .23 + 1.3 + phase * .7) + offsetY + x * slope
      const z = .65 * Math.sin(x * .33 + time * .19 + .7 + phase * 1.3) + offsetZ
      const worldX = fit * (orient[0]! * x + orient[3]! * y + orient[6]! * z)
      const worldY = fit * (orient[1]! * x + orient[4]! * y + orient[7]! * z)
      const depth = CAMERA - fit * (orient[2]! * x + orient[5]! * y + orient[8]! * z)
      if (depth <= .1) continue
      const gap = Math.hypot(worldX * projection[0]! / depth - pointer[0], worldY * projection[5]! / depth - pointer[1])
      if (gap < nearest.gap) nearest = { gap, along, ribbon, depth }
    }
  }
  return nearest
}

export function createGhostFibersRenderer(canvas: HTMLCanvasElement, options: WallpaperGlOptions) {
  return createWallpaperGl(canvas, options, (gl, preview) => {
    const programs: WebGLProgram[] = [], targets: Target[] = []
    const float = !!gl.getExtension('EXT_color_buffer_float')
    function program<const Names extends readonly string[]>(vertex: string, fragment: string, names: Names) {
      const value = wallpaperProgram(gl, fragment, names, vertex)
      programs.push(value.program)
      return value
    }
    function makeTarget(): Target {
      const texture = gl.createTexture(), framebuffer = gl.createFramebuffer()
      if (!texture || !framebuffer) {
        gl.deleteTexture(texture)
        gl.deleteFramebuffer(framebuffer)
        throw Error('Cannot allocate fiber pass')
      }
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      const target = { texture, framebuffer, width: 0, height: 0 }
      targets.push(target)
      return target
    }
    function allocate(target: Target, width: number, height: number) {
      if (target.width === width && target.height === height) return true
      gl.bindTexture(gl.TEXTURE_2D, target.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, width, height, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false
      target.width = width
      target.height = height
      return true
    }
    function dispose() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      for (const slot of [gl.TEXTURE0, gl.TEXTURE1]) {
        gl.activeTexture(slot)
        gl.bindTexture(gl.TEXTURE_2D, null)
      }
      for (const target of targets) {
        gl.deleteTexture(target.texture)
        gl.deleteFramebuffer(target.framebuffer)
      }
      for (const shader of programs) gl.deleteProgram(shader)
    }

    try {
      const common = ['uViewProj', 'uViewport', 'uDpr', 'uTime', 'uSize', 'uFocus', 'uDof', 'uMaxCoc', 'uFocal',
        'uIntro', 'uSparkle', 'uScale', 'uGradient', 'uGain', 'uGlowColor', 'uLineColor', 'uSecondaryColor'] as const
      const dots = program(DOT_VERTEX, DOT_FRAGMENT, [...common, 'uTwist', 'uRoll', 'uWaves', 'uWidth', 'uRibbon',
        'uOrient', 'uPlace', 'uVolume', 'uEye', 'uFibers', 'uDots', 'uFlow', 'uPulse', 'uHover',
        'uPart', 'uDotLength', 'uDepthSpread', 'uTips', 'uTint', 'uFold'])
      const dust = program(DUST_VERTEX, DOT_FRAGMENT, common)
      const passes = [BRIGHT_FRAGMENT, DOWN_FRAGMENT, UP_FRAGMENT].map(source => program(FULLSCREEN, source, ['uSource', 'uTexel']))
      const composite = program(FULLSCREEN, COMPOSITE_FRAGMENT, ['uScene', 'uBloom', 'uGlow',
        'uBrightness', 'uLightMode', 'uGrain', 'uVignette', 'uFrame', 'uView', 'uDpr', 'uPaper'])
      const scene = makeTarget()
      const bloom = Array.from({ length: 5 }, makeTarget)
      const threads = preview ? 44 : 72
      const dotsPerFiber = preview ? 145 : 260
      const gain = Math.pow((threads * dotsPerFiber) / (72 * 260), -.72)

      function setFixed(shader: typeof dust, size: number, blur: number) {
        gl.useProgram(shader.program)
        const u = shader.uniforms
        gl.uniform1f(u.uSize, size)
        gl.uniform1f(u.uDof, .85)
        gl.uniform1f(u.uMaxCoc, blur)
        gl.uniform1f(u.uFocal, CAMERA)
        gl.uniform1f(u.uIntro, 1)
        gl.uniform1f(u.uSparkle, .5)
        gl.uniform1f(u.uGradient, 0)
        for (const color of [u.uGlowColor, u.uLineColor, u.uSecondaryColor]) gl.uniform3f(color, 1, 1, 1)
      }
      setFixed(dots, preview ? 1.18 : 1.6, preview ? 13 : 22)
      const u = dots.uniforms
      gl.uniform1f(u.uTwist, 1.2)
      gl.uniform1f(u.uWaves, 1)
      gl.uniform1f(u.uWidth, .62)
      gl.uniform1f(u.uVolume, .7)
      gl.uniform3f(u.uEye, 0, 0, CAMERA)
      gl.uniform1f(u.uFibers, threads)
      gl.uniform1f(u.uDots, dotsPerFiber)
      gl.uniform1f(u.uPart, 0)
      gl.uniform1f(u.uDotLength, 0)
      gl.uniform1f(u.uDepthSpread, .12)
      gl.uniform1f(u.uTips, 0)
      gl.uniform1f(u.uFold, 1)

      setFixed(dust, preview ? 1.5 : 2.2, preview ? 13 : 22)
      gl.uniform1f(dust.uniforms.uGain, 1)
      const c = composite.uniforms
      gl.useProgram(composite.program)
      gl.uniform1i(c.uScene, 0)
      gl.uniform1i(c.uBloom, 1)
      gl.uniform1f(c.uBrightness, 1)
      gl.uniform1f(c.uVignette, .3)
      gl.uniform1f(c.uGrain, .06)

      let pointer: HomeThemePoint | null = null
      let clicked: HomeThemePoint | null = null
      let pulse = { along: 0, ribbon: 0, started: -Infinity }
      let lookX = 0, lookY = 0, focus = CAMERA, last = 0

      function drawBloom(pass: typeof passes[number], target: Target, source: Target, offset: number) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer)
        gl.viewport(0, 0, target.width, target.height)
        gl.useProgram(pass.program)
        gl.bindTexture(gl.TEXTURE_2D, source.texture)
        gl.uniform1i(pass.uniforms.uSource, 0)
        gl.uniform2f(pass.uniforms.uTexel, offset / source.width, offset / source.height)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }

      return {
        interact(position, ripple) {
          pointer = position
          if (position && ripple) clicked = position
        },
        draw({ width, height, ratio }, seconds, dark) {
          const dt = Math.min(.1, Math.max(0, seconds - last))
          last = seconds
          const time = seconds * .5
          const follow = 1 - Math.exp(-dt * 4)
          lookX += ((pointer?.[0] ?? 0) * .25 - lookX) * follow
          lookY += ((pointer?.[1] ?? 0) * .25 - lookY) * follow
          const orient = ribbonOrientation(.65 * .85 + lookX * .22, .12 - lookY * .14)
          const projection = viewProjection(width / height)
          const fit = Math.max(.6, Math.min(1, width / height / 1.5))
          const near = pointer ? ribbonNear(pointer, time, fit, orient, projection) : null
          focus += ((near?.depth ?? CAMERA) - focus) * (1 - Math.exp(-dt / .35))
          if (clicked) {
            const nearClick = ribbonNear(clicked, time, fit, orient, projection)
            pulse = { along: nearClick.along, ribbon: nearClick.ribbon, started: seconds }
            clicked = null
          }

          const w = canvas.width, h = canvas.height
          gl.activeTexture(gl.TEXTURE0)
          if (!allocate(scene, w, h)) return false
          gl.bindTexture(gl.TEXTURE_2D, null)
          gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer)
          gl.viewport(0, 0, w, h)
          gl.clearColor(0, 0, 0, 0)
          gl.clear(gl.COLOR_BUFFER_BIT)
          gl.enable(gl.BLEND)
          gl.blendFunc(gl.ONE, gl.ONE)
          for (const shader of [dots, dust]) {
            gl.useProgram(shader.program)
            const uniforms = shader.uniforms
            gl.uniformMatrix4fv(uniforms.uViewProj, false, projection)
            gl.uniform2f(uniforms.uViewport, w, h)
            gl.uniform1f(uniforms.uDpr, ratio)
            gl.uniform1f(uniforms.uTime, time)
            gl.uniform1f(uniforms.uFocus, focus)
            gl.uniform1f(uniforms.uScale, fit)
            if (shader === dust) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, preview ? 45 : 110)
          }
          gl.useProgram(dots.program)
          gl.uniformMatrix3fv(u.uOrient, false, orient)
          gl.uniform1f(u.uRoll, time * .15)
          gl.uniform1f(u.uFlow, seconds * 4.8)
          const age = Math.min(1.8, seconds - pulse.started)
          gl.uniform4f(u.uPulse, pulse.along, age, (1 - age / 1.8) ** 2, pulse.ribbon)
          gl.uniform4f(u.uHover, 0, 0, 0, 1)
          for (const [index, placement] of PLACEMENTS.entries()) {
            gl.uniform1f(u.uRibbon, index)
            gl.uniform4fv(u.uPlace, placement)
            gl.uniform1f(u.uGain, RIBBON_GAIN[index]! * gain)
            gl.uniform1f(u.uTint, 0)
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, threads * dotsPerFiber)
          }
          gl.disable(gl.BLEND)

          if (dark) {
            for (const [index, target] of bloom.entries()) {
              const divisor = 2 ** (index + 1)
              if (!allocate(target, Math.max(1, Math.round(w / divisor)), Math.max(1, Math.round(h / divisor)))) return false
            }
            drawBloom(passes[0]!, bloom[0]!, scene, .5)
            for (let index = 1; index < bloom.length; index++) drawBloom(passes[1]!, bloom[index]!, bloom[index - 1]!, 1)
            gl.enable(gl.BLEND)
            for (let index = bloom.length - 1; index > 0; index--) drawBloom(passes[2]!, bloom[index - 1]!, bloom[index]!, .5)
            gl.disable(gl.BLEND)
          }

          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
          gl.viewport(0, 0, w, h)
          gl.useProgram(composite.program)
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, scene.texture)
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D, dark ? bloom[0]!.texture : scene.texture)
          gl.uniform1f(c.uGlow, dark ? .8 : 0)
          gl.uniform1f(c.uLightMode, dark ? 0 : 1)
          gl.uniform1f(c.uFrame, Math.floor(seconds * 24) % 977)
          gl.uniform2f(c.uView, w, h)
          gl.uniform1f(c.uDpr, ratio)
          setWallpaperPaper(gl, c.uPaper, dark)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        },
        dispose
      }
    } catch (error) {
      dispose()
      throw error
    }
  })
}
