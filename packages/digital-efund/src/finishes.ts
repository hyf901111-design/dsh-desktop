import { Color } from 'three'
import { random, TAU } from './kit'
type Brush = CanvasRenderingContext2D

// The same modular grey carpet continues from the glass partition into the work bays.
// Vary the lengths of the yarns as well as the tone, so the pattern reads at eye level.
export function carpet(p: Brush, w: number, h: number) {
  const r = random(142)
  p.fillStyle = '#ddd9ce'
  p.fillRect(0, 0, w, h)
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 8; col++) {
      p.save()
      const size = w / 8
      p.translate((col + 0.5) * size, (row + 0.5) * size)
      if ((row + col) % 2) p.rotate(Math.PI / 2)
      p.translate(-size / 2, -size / 2)
      p.beginPath()
      p.rect(0, 0, size, size)
      p.clip()
      const shade = 178 + Math.floor(37 * r())
      for (let x = 0; x < size; x++) {
        let y = -r() * size * 0.75
        while (y < size) {
          const v = shade + Math.round((r() - 0.5) * 27) + (x % 2) * 7
          const l = 2 + r() * size * 0.66
          p.fillStyle = 'rgb(' + v + ',' + (v - 4) + ',' + (v - 12) + ')'
          p.fillRect(x, Math.floor(y), 1, Math.ceil(l + 1))
          y += l
        }
      }
      for (let j = 0; j < 13; j++) {
        p.fillStyle = r() < 0.51 ? '#624f4018' : '#fffdf83e'
        const x = Math.floor(r() * size),
          y = Math.floor(r() * size),
          a = 4 + Math.floor(r() * size * 0.41)
        for (let i = 0; i < a; i++) p.fillRect(x + i, y + Math.round(r() * 8), 1, 10 + r() * size * 0.58)
      }
      p.restore()
    }
}

export function limestone(p: Brush, w: number, h: number) {
  const r = random(937)
  p.fillStyle = '#efede8'
  p.fillRect(0, 0, w, h)
  for (let pass = 0; pass < 4; pass++) {
    const size = 5 * 2 ** pass
    for (let i = 0; i < size * size * 1.7; i++) {
      const x = w * r(),
        y = h * r(),
        radius = (w * (0.3 + r())) / size
      const grad = p.createRadialGradient(x, y, 0, x, y, radius)
      const color = r() < 0.6 ? '#876e58' : '#ffffff'
      grad.addColorStop(0, color + (pass ? '18' : '1e'))
      grad.addColorStop(1, color + '00')
      p.fillStyle = grad
      p.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
    }
  }
  for (let i = 0; i < 18000; i++) {
    p.fillStyle = r() < 0.49 ? '#64585416' : '#ffffff78'
    p.fillRect(r() * w, r() * h, 1 + r(), 1)
  }
}

// A relief made of preserved moss in shades of chartreuse, forest and citron.
// Lighting and thickness change continuously across panels, not in repeating tiles.
export function moss(p: Brush, w: number, h: number) {
  const r = random(4332)
  const palette = ['#254921', '#31692b', '#508630', '#72a035', '#a2af2b', '#dabf32']
  p.fillStyle = palette[0]
  p.fillRect(0, 0, w, h)
  for (let j = 0; j < 25500; j++) {
    const x = r() * w,
      y = r() * h
    const a = x / w,
      b = y / h
    const n =
      0.055 * Math.sin(a * 85 - b * 19) +
      0.13 * Math.cos(a * 13 + b * 14) +
      0.09 * Math.sin(a * 21 - b * 23) +
      0.18 * Math.sin(a * 9 - 2) * Math.cos(b * 7) +
      0.14 * Math.sin(b * 7 - 1.9) +
      0.12 * Math.cos(a * 21 - 1.7)
    const tone = Math.min(palette.length - 1, Math.max(0, Math.round(2.1 + 5 * n + r() * 0.66)))
    const s = 1.5 + Math.pow(r(), 2) * 8
    p.fillStyle = '#15290aa4'
    p.fillRect(x - s * 0.94, y - s * 0.37, s * 1.81, s * 1.54)
    p.fillStyle = palette[tone]
    p.beginPath()
    p.arc(x, y, s, 0, TAU)
    p.fill()
    for (let k = 0; k < 5; k++) {
      const u = x + s * (r() - 0.5) * 1.47,
        v = y + s * (r() - 0.68) * 1.25
      p.fillStyle = k % 2 ? '#edff8c4a' : '#18441742'
      p.fillRect(u, v, s * 0.45, s * 0.44)
    }
  }
  const shadow = p.createLinearGradient(0, 0, 0, h)
  shadow.addColorStop(0, '#0c2708d4')
  shadow.addColorStop(0.25, '#12341100')
  shadow.addColorStop(0.81, '#2043240a')
  shadow.addColorStop(1, '#14281892')
  p.fillStyle = shadow
  p.fillRect(0, 0, w, h)
  for (let i = 0; i < 5; i++) {
    const x = ((i + 0.5) * w) / 5,
      y = h * 0.31
    const light = p.createRadialGradient(x, y, 0, x, y, w * 0.16)
    light.addColorStop(0, '#ceff6361')
    light.addColorStop(1, '#ccff7700')
    p.fillStyle = light
    p.fillRect(0, 0, w, h)
  }
}
export function stencil(p: Brush, w: number, h: number) {
  p.textAlign = 'center'
  p.textBaseline = 'middle'
  const a = w / 6,
    b = h / 4
  for (const [x, y, n, f] of [
    [1, 0, 2, 0.86],
    [2, 0, 31, 0.51],
    [5, 0, 6, 0.87],
    [2, 1, 9, 0.84],
    [3, 1, 10, 0.58],
    [2, 2, 15, 0.39],
    [4, 2, 17, 0.71],
    [3, 3, 22, 0.35],
  ]) {
    const cx = (x + 0.46) * a,
      cy = (y + 0.47) * b
    p.fillStyle = '#565754'
    p.font = '900 ' + Math.floor(b * f) + 'px Georgia, serif'
    p.fillText(String(n), cx, cy)
    for (let i = 0; i < (n < 10 ? 1 : 2); i++)
      p.clearRect(cx + (n < 10 ? 0 : (i - 0.5) * f * b * 0.48), cy - b * 0.5, 2.7, b * 0.95)
  }
}

export function perforated(p: Brush, w: number, h: number) {
  p.fillStyle = '#e9ebdf'
  p.fillRect(0, 0, w, h)
  const n = 21
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 23; j++) {
      p.clearRect(((i + 0.24) * w) / n, ((j + 0.22) * h) / 23, (0.54 * w) / n, (0.61 * h) / 23)
    }
}
export function steelMesh(p: Brush, w: number, h: number) {
  p.strokeStyle = '#3c3935'
  p.lineWidth = 1.25
  for (let i = -h; i < w + h; i += 9) {
    p.beginPath()
    p.moveTo(i, 0)
    p.lineTo(i - 0.67 * h, h)
    p.moveTo(i, 0)
    p.lineTo(i + 0.67 * h, h)
    p.stroke()
  }
}
export function lobbyGlass(p: Brush, w: number, h: number) {
  p.fillStyle = '#f6f6edc9'
  p.fillRect(0, 0, w, h)
  for (const [x, y, z, n] of [
    [0.38, 0.27, 0.32, 28],
    [1.06, 0.39, 0.33, 23],
  ]) {
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n
      p.strokeStyle = ['#a8624f', '#52688a', '#bca378', '#ce9376'][i % 4]
      p.fillStyle = p.strokeStyle
      p.beginPath()
      const radius = z * w * (i % 2 ? 1 : 0.81)
      p.moveTo(x * w + Math.cos(a) * w * 0.04, y * h + Math.sin(a) * w * 0.04)
      p.lineTo(x * w + Math.cos(a) * radius, y * h + Math.sin(a) * radius)
      p.lineWidth = 2.4
      p.stroke()
      p.beginPath()
      p.arc(x * w + Math.cos(a) * radius, y * h + Math.sin(a) * radius, 3.5, 0, TAU)
      p.fill()
    }
  }
  p.fillStyle = '#ac8559'
  p.textAlign = 'center'
  p.font = 'bold ' + Math.floor(w * 0.225) + 'px Georgia'
  p.fillText('25', 0.42 * w, 0.575 * h)
  p.font = 'bold ' + Math.floor(w * 0.046) + 'px Georgia'
  p.fillText('th', 0.565 * w, 0.526 * h)
  for (let i = 0; i < w; i += 8) {
    p.fillStyle = '#bd7759'
    p.fillRect(i, h * 0.932, 2, h * 0.07)
    p.fillStyle = '#253e69'
    p.fillRect(i, h * (0.97 + 0.018 * Math.sin((6 * i) / w)), 7, h * 0.06)
  }
}
export function mountain(p: Brush, w: number, h: number) {
  const r = random(112)
  const sky = p.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#a6a4c6')
  sky.addColorStop(0.62, '#f4d6c1')
  sky.addColorStop(1, '#f4b27b')
  p.fillStyle = sky
  p.fillRect(0, 0, w, h)
  for (let j = 0; j < 5; j++) {
    p.fillStyle = ['#b59b96', '#aa826c', '#865942', '#624839', '#424133'][j]
    let n = 0
    for (let i = 0; i < w; i++) {
      n = n * 0.95 + (r() - 0.5) * 0.018
      p.fillRect(
        i,
        (0.57 + j * 0.091 + n + 0.058 * Math.sin(i * 0.044 + j) + 0.067 * Math.cos(0.018 * i - j * 2)) * h,
        1,
        h,
      )
    }
  }
}
export function moon(p: Brush, w: number, h: number) {
  const r = random(998)
  p.fillStyle = '#22252a'
  p.fillRect(0, 0, w, h)
  for (let i = 0; i < 610; i++) {
    p.fillStyle = '#ffffffb8'
    p.fillRect(r() * w, r() * h, 1, 1)
  }
  p.save()
  p.beginPath()
  p.arc(w * 0.34, h * 0.73, w * 0.65, 0, TAU)
  p.clip()
  p.fillStyle = '#9b9b95'
  p.fillRect(0, 0, w, h)
  for (let i = 0; i < 600; i++) {
    p.fillStyle = r() > 0.4 ? '#49464139' : '#eae8da5a'
    p.beginPath()
    p.arc(r() * w, r() * h, 1 + r() ** 5 * 21, 0, TAU)
    p.fill()
  }
  const shade = p.createRadialGradient(0, h * 0.12, 0, 0, h * 0.12, h)
  shade.addColorStop(0, '#15191a00')
  shade.addColorStop(0.76, '#15191ac6')
  shade.addColorStop(1, '#101316')
  p.fillStyle = shade
  p.fillRect(0, 0, w, h)
  p.restore()
}
export function headlines(p: Brush, w: number, h: number) {
  const r = random(888)
  p.fillStyle = '#ddecf5'
  p.fillRect(0, 0, w, h)
  p.fillStyle = '#477ab0'
  p.fillRect(0, 0, w, 8)
  p.fillStyle = '#6a95bc'
  p.fillRect(12, 16, w * 0.22, 11)
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 5; i++) {
      const x = 12 + (i * (w - 20)) / 5,
        y = 40 + (j * (h - 41)) / 2,
        a = (w - 20) / 5 - 7
      p.fillStyle = ['#db936f', '#8abad6', '#5d7197', '#99b6cc', '#8eacd8'][(i + j) % 5]
      p.fillRect(x, y, a, 54)
      for (let q = 0; q < 8; q++) {
        p.fillStyle = r() < 0.5 ? '#ecf5ffa3' : '#41639460'
        p.fillRect(x + r() * (a - 25), y + r() * 20, 8 + r() * 16, 13 + r() * 19)
      }
      for (let f = 0; f < 3; f++) {
        p.fillStyle = '#517391'
        p.fillRect(x, y + 61 + f * 8, a * (0.36 + r() * 0.6), 3)
      }
    }
}
export function city(p: Brush, w: number, h: number, night = 0) {
  const blend = (day: number, evening: number) => new Color(day).lerp(new Color(evening), night).getStyle()
  const towers = [blend(0xc3d1d4, 0x27334e), blend(0xa5b8bd, 0x19273d), blend(0x738996, 0x101924)]
  const lit = [blend(0xfff7bd, 0xffcd87), blend(0xfff7bd, 0xffe8bd), blend(0xfff7bd, 0x95c5ff)]
  const r = random(521)
  const sky = p.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, blend(0x9abece, 0x0c172c))
  sky.addColorStop(0.62, blend(0xf3f4ee, 0x385074))
  sky.addColorStop(1, blend(0xdedbca, 0x957974))
  p.fillStyle = sky
  p.fillRect(0, 0, w, h)
  for (let layer = 0; layer < 3; layer++) {
    let x = -31
    while (x < w) {
      const a = 32 + r() * 84,
        y = h * (0.2 + 0.16 * layer + r() * 0.42)
      p.fillStyle = towers[layer]
      p.fillRect(x, y, a, h)
      p.fillStyle = '#233d5c3b'
      p.fillRect(x - 0.06 * a, y + 3, a * 0.21, h)
      for (let i = 0; i < 21; i++)
        for (let u = x + 4; u < x + a - 6; u += 7) {
          const lamp = r()
          const glowing = lamp < 0.16
          p.fillStyle = glowing ? lit[Math.floor(lamp * 18)] : '#21365430'
          p.globalAlpha = glowing ? 0.46 + night * (0.1 + 0.15 * layer) : 1
          p.fillRect(u, y + 3 + i * 10, 5, 6)
          p.globalAlpha = 1
        }
      x += a + 8 + r() * 54
    }
  }
}
