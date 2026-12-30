import * as finish from './finishes'
import * as T from 'three'
import { PI, random, TAU } from './kit'
import studioHome from '../../../docs/images/odyssey/guide/zh/work-home.webp'
import logoUrl from '../assets/efund-logo.png'

type Pen = CanvasRenderingContext2D
type Paint = (p: Pen, w: number, h: number) => void

export function paintTexture(w: number, h: number, paint: Paint, sharp = true) {
  const paper = document.createElement('canvas')
  paper.width = w
  paper.height = h
  const p = paper.getContext('2d')!
  p.imageSmoothingEnabled = false
  paint(p, w, h)
  const map = new T.CanvasTexture(paper)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = sharp ? T.NearestFilter : T.LinearFilter
  map.anisotropy = 4
  return map
}

function pbr(roughness = 0.77, metalness = 0.02, map: T.Texture | null = null) {
  return new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness, map })
}

function lit(map: T.Texture | null = null, cut = false) {
  return new T.MeshBasicMaterial({ vertexColors: true, map, alphaTest: cut ? 0.45 : 0 })
}

function transparent(map: T.Texture | null, opacity: number, order: number) {
  const m = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    map,
    opacity,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
  m.userData.order = order
  return m
}

function woodGrain(p: Pen, w: number, h: number) {
  const r = random(7842)
  p.fillStyle = '#f0eee9'
  p.fillRect(0, 0, w, h)
  for (let j = 0; j < h; j++) {
    p.fillStyle = 'rgba(104,57,26,' + r() * 0.085 + ')'
    p.fillRect(0, j, w, 1)
    for (let i = 0; i < 3; i++) {
      p.fillStyle = r() < 0.5 ? '#fff8e820' : '#73452b17'
      const x = Math.floor(r() * w),
        len = Math.ceil(r() * w * 0.45)
      p.fillRect(x, j, len, 1)
      p.fillRect(x - w, j, len, 1)
    }
  }
  for (let i = 0; i < 14; i++) {
    p.strokeStyle = '#82583b19'
    p.beginPath()
    p.ellipse(r() * w, r() * h, 10 + r() * 46, 1 + r() * 3, 0, 0, TAU)
    p.stroke()
  }
}

function weave(p: Pen, w: number, h: number) {
  const r = random(128)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = Math.floor(230 + r() * 22 - ((x + y) % 2) * 23)
      p.fillStyle = `rgb(${c},${c},${c})`
      p.fillRect(x, y, 1, 1)
    }
}

function marble(p: Pen, w: number, h: number) {
  const r = random(8141)
  p.fillStyle = '#f6f4ed'
  p.fillRect(0, 0, w, h)
  for (let i = 0; i < 4000; i++) {
    p.fillStyle = r() < 0.7 ? '#67493a22' : '#ffffffeb'
    p.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1)
  }
  for (let i = 0; i < 7; i++) {
    let x = r() * w
    p.fillStyle = '#81684c17'
    for (let j = 0; j < h; j++) {
      x += Math.cos(j / 27) + r() * 4 - 3
      p.fillRect(Math.round(x), j, 1 + Math.floor(r() * 4), 1)
    }
  }
}

function board(index: number) {
  return paintTexture(192, 108, (p, w, h) => {
    const r = random(index * 453 + 23)
    const light = index === 2
    const bg = light ? '#d9e6ed' : '#0d203b',
      grid = light ? '#becdd3' : '#1e3955'
    const fg = light ? '#3d5773' : '#c4e6ff',
      accent = ['#74cacc', '#eaac71', '#2179a1', '#7db9ff'][index % 4]
    p.fillStyle = bg
    p.fillRect(0, 0, w, h)
    p.fillStyle = light ? '#2c7e97' : '#244064'
    p.fillRect(0, 0, w, 13)
    p.fillStyle = accent
    p.fillRect(4, 4, 5, 5)
    p.fillStyle = '#e7faff'
    p.fillRect(12, 5, 23, 3)
    for (let x = 47; x < 180; x += 23) p.fillRect(x, 6, 13, 1)
    p.fillStyle = grid
    for (let y = 24; y < 104; y += 13) p.fillRect(6, y, w - 12, 1)
    for (let x = 10; x < 130; x += 16) p.fillRect(x, 19, 1, 83)
    if (index === 2) {
      for (let i = 0; i < 19; i++) {
        p.fillStyle = i % 3 ? accent : '#ef9062'
        const height = Math.round(r() * 20 + i * 1.7 + 10)
        p.fillRect(10 + i * 6, 92 - height, 4, height)
      }
    } else if (index === 4) {
      let y = 58
      for (let i = 0; i < 24; i++) {
        const d = Math.round((r() - 0.55) * 19)
        const next = Math.max(25, Math.min(72, y + d))
        p.fillStyle = next > y ? '#28ceb8' : '#dc8669'
        p.fillRect(8 + 5 * i, Math.min(y, next) - 5, 1, Math.abs(next - y) + 10)
        p.fillRect(7 + 5 * i, Math.min(y, next), 3, Math.abs(next - y) + 2)
        p.fillRect(7 + 5 * i, 98 - Math.abs(d), 3, Math.abs(d) + 1)
        y = next
      }
    } else {
      let y = 69
      p.beginPath()
      p.moveTo(6, y)
      for (let i = 0; i < 60; i++) {
        const ny = Math.max(22, Math.min(75, y + (r() - 0.55) * 14 - 0.42))
        p.fillStyle = ny > y ? '#fb7963' : accent
        p.fillRect(7 + i * 2, 100 - r() * 14, 1, 14)
        p.lineTo(7 + i * 2, ny)
        y = ny
      }
      p.lineWidth = 2
      p.strokeStyle = accent
      p.stroke()
      p.lineTo(125, 81)
      p.lineTo(6, 81)
      p.fillStyle = accent + '30'
      p.fill()
      p.fillStyle = bg
      p.fillRect(0, 101, w, 7)
    }
    if (index === 1) {
      for (let i = 0; i < 4; i++) {
        p.beginPath()
        p.arc(159, 44, 17, (i * PI) / 2, ((i + 1) * PI) / 2 - 0.09)
        p.strokeStyle = ['#73dfc6', '#90bcff', '#ffb564', '#5270ac'][i]
        p.lineWidth = 8
        p.stroke()
      }
    }
    for (let j = index === 1 ? 7 : 0; j < 11; j++) {
      const y = 20 + j * 7.5
      p.fillStyle = fg
      p.fillRect(134, y, 6 + Math.floor(r() * 11), 2)
      p.fillStyle = r() < 0.4 ? '#f17c52' : accent
      p.fillRect(159, y, 4 + Math.floor(r() * 23), 2)
    }
  })
}

// Tiny original landscape print shared by the lounge and idle displays.
function harbour(p: Pen, w: number, h: number) {
  const r = random(98)
  const sky = p.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#164477')
  sky.addColorStop(0.56, '#ef936e')
  sky.addColorStop(0.57, '#ffe4a3')
  sky.addColorStop(1, '#2886a0')
  p.fillStyle = sky
  p.fillRect(0, 0, w, h)
  p.fillStyle = '#ffe2a4'
  p.beginPath()
  p.arc(w * 0.6, h * 0.42, h * 0.144, 0, TAU)
  p.fill()
  for (let i = 0; i < 3; i++) {
    p.fillStyle = ['#776688', '#3d5275', '#163450'][i]
    let n = 0
    for (let x = 0; x < w; x++) {
      n = n * 0.95 + (r() - 0.5) * 0.034
      const d = Math.max(0, 0.64 + Math.sin(x * 0.065 + i * 1.8) * 0.19 + n + i * 0.1 - Math.sin((x / w) * PI) * 0.76)
      p.fillRect(x, Math.floor(h * (0.57 - d * 0.32 + i * 0.04)), 1, h * d * 0.32 + 1)
    }
  }
  for (let i = 0; i < 85; i++) {
    p.fillStyle = r() < 0.6 ? '#ffe198ad' : '#ffa66677'
    p.fillRect(w * (0.47 + r() * 0.23), h * (0.59 + r() * 0.39), 2 + r() * 7, 1)
  }
  p.fillStyle = '#f5ead7'
  p.beginPath()
  p.moveTo(0.43 * w, 0.77 * h)
  p.lineTo(0.43 * w, 0.57 * h)
  p.lineTo(0.36 * w, 0.77 * h)
  p.fill()
  p.fillStyle = '#e8542f'
  p.beginPath()
  p.moveTo(0.445 * w, 0.77 * h)
  p.lineTo(0.445 * w, 0.52 * h)
  p.lineTo(0.505 * w, 0.77 * h)
  p.fill()
  p.fillStyle = '#132a39'
  p.fillRect(w * 0.35, h * 0.79, w * 0.17, h * 0.036)
}

function cutout(map: T.Texture, pbrFinish = true) {
  const m = pbrFinish ? pbr(0.76, 0, map) : lit(map, true)
  m.alphaTest = 0.42
  m.side = T.DoubleSide
  return m
}

function carpet() {
  const t = paintTexture(768, 768, finish.carpet, false)
  t.wrapS = t.wrapT = T.RepeatWrapping
  return pbr(0.94, 0, t)
}

export class Surfaces {
  paint = pbr()
  wood = pbr(0.66, 0.01, paintTexture(128, 64, woodGrain))
  fabric = pbr(0.96, 0, paintTexture(96, 96, weave))
  stone = pbr(0.42, 0.03, paintTexture(128, 128, marble))
  metal = pbr(0.31, 0.45)
  foliage = Object.assign(pbr(0.69, 0), { side: T.DoubleSide })
  light = lit()
  frost = transparent(null, 0.61, 2)
  glass = transparent(null, 0.098, 2)
  etch = transparent(null, 0.29, 3)
  gleam = transparent(null, 0.047, 3)
  contact = transparent(
    paintTexture(
      64,
      64,
      (p, w, h) => {
        const g = p.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
        g.addColorStop(0, '#fff')
        g.addColorStop(0.45, '#ffffff84')
        g.addColorStop(1, '#ffffff00')
        p.fillStyle = g
        p.fillRect(0, 0, w, h)
      },
      false,
    ),
    0.41,
    1,
  )
  // One idle texture shared across the room. Never render the viewer's
  // real conversations into the 3D scene.
  computer = new T.MeshBasicMaterial({ map: paintTexture(480, 270, p => {
    const glow = p.createRadialGradient(240, 220, 0, 240, 172, 277)
    glow.addColorStop(0, '#284966')
    glow.addColorStop(1, '#0c1523')
    p.fillStyle = glow
    p.fillRect(0, 0, 480, 270)
    p.fillStyle = '#f9fbff'
    p.textAlign = 'center'
    p.font = '600 31px system-ui'
    p.fillText('EWork Odyssey', 240, 145)
  }, false) })
  // Share one public, synthetic client preview between the studio monitors.
  // No private window capture, live web view or per-agent texture allocation.
  private loadingStudio?: Promise<void>
  studioComputer = this.computer
  prepareStudio() {
    return this.loadingStudio ??= (async () => {
      const image = new Image()
      image.src = studioHome
      try {
        await image.decode()
        const map = paintTexture(960, 540, (p, w, h) => {
          p.imageSmoothingEnabled = true
          p.imageSmoothingQuality = 'high'
          p.drawImage(image, 0, 0, w, h)
        }, false)
        this.studioComputer = new T.MeshBasicMaterial({ map })
      } catch {
        // The standard home screen remains usable if decoding fails.
      }
    })()
  }
  screens = [lit(board(0)), lit(board(1)), lit(board(2)), lit(paintTexture(192, 108, harbour)), lit(board(3))]
  print = pbr(0.86, 0, paintTexture(192, 128, harbour))
  carpet = carpet()
  tile = pbr(0.6, 0.013, paintTexture(384, 384, finish.limestone, false))
  // Only the office entrance needs the procedurally painted moss wall.
  private moss?: T.MeshStandardMaterial
  get livingWall() {
    return (this.moss ??= pbr(0.96, 0, paintTexture(1024, 576, finish.moss, false)))
  }
  lacquer = pbr(0.34, 0.07)
  private stencil?: ReturnType<typeof cutout>
  private holes?: ReturnType<typeof cutout>
  private grille?: ReturnType<typeof cutout>
  private lobby?: ReturnType<typeof transparent>
  get numbers() { return this.stencil ??= cutout(paintTexture(864, 544, finish.stencil, false)) }
  get perforated() { return this.holes ??= cutout(paintTexture(256, 256, finish.perforated, false)) }
  get mesh() { return this.grille ??= cutout(paintTexture(512, 100, finish.steelMesh, false)) }
  get door() { return this.lobby ??= transparent(paintTexture(256, 512, finish.lobbyGlass, false), 0.92, 4) }
  landscape = pbr(0.8, 0, paintTexture(240, 280, finish.mountain))
  moon = pbr(0.82, 0, paintTexture(240, 280, finish.moon))
  headlines = lit(paintTexture(420, 236, finish.headlines, false))
  halo = transparent(
    paintTexture(
      128,
      128,
      (p, w, h) => {
        const gradient = p.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
        gradient.addColorStop(0, '#fff')
        gradient.addColorStop(0.42, '#fff6e1a8')
        gradient.addColorStop(1, '#fff5d900')
        p.fillStyle = gradient
        p.fillRect(0, 0, w, h)
      },
      false,
    ),
    0.52,
    1,
  )
  plaque = lit(null, true)
  brand = lit(null, true)
  logo = new Image()

  async load() {
    this.logo.src = logoUrl
    await this.logo.decode()
    this.brand.map = new T.Texture(this.logo)
    this.brand.map.colorSpace = T.SRGBColorSpace
    this.brand.map.needsUpdate = true
    const image = this.logo
    this.plaque.map = paintTexture(
      920,
      226,
      (p, w, h) => {
        p.drawImage(image, 0, 0, 157, image.height, 35, 46, 156, 98)
        p.fillStyle = 'white'
        p.font = '600 112px Arial,sans-serif'
        p.fillText('Fund FinTech', 200, 143, w - 224)
        p.fillRect(523, h - 44, 350, 2)
        p.fillRect(523, h - 58, 174, 4)
      },
      false,
    )
  }
}
