import * as T from 'three'
import sidebarLogo from '../../../build/sherlock-logo.svg?raw'
import { paintTexture } from './surfaces'

export const graphite = 0x222427,
  aluminium = 0xb6b7b8,
  oak = 0xd6aa7d,
  maple = 0xe8c9a1,
  ivory = 0xfff2df,
  stone = 0xddd9d2

// The client sidebar uses this SVG as a monochrome mask. Rasterise the
// same outlines once, including the ODYSSEY overline, without a font or URL.
export function standbyScreen() {
  const svg = new DOMParser().parseFromString(sidebarLogo, 'image/svg+xml').documentElement
  const [x, y, width, height] = svg.getAttribute('viewBox')!.split(/\s+/).map(Number)
  return paintTexture(
    2048,
    1152,
    (p, w, h) => {
      const silver = p.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.58)
      silver.addColorStop(0, '#484b51')
      silver.addColorStop(1, '#34363b')
      p.fillStyle = silver
      p.fillRect(0, 0, w, h)
      p.translate(w / 2, h / 2)
      const scale = (w * 0.222) / width
      p.scale(scale, scale)
      p.translate(-x - width / 2, -y - height / 2)
      p.fillStyle = '#ffffff'
      for (const path of svg.querySelectorAll('path')) {
        p.fill(
          new Path2D(path.getAttribute('d')!),
          path.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero',
        )
      }
    },
    false,
  )
}

function artwork(w: number, h: number, draw: (p: CanvasRenderingContext2D) => void) {
  return new T.MeshBasicMaterial({ map: paintTexture(w, h, draw, false), vertexColors: true })
}

// Recessed wayfinding at the two entries.
function lettering(words: string, ratio: number, bg = '#282a2c', fg = '#f4f3f0') {
  const h = 120,
    w = Math.round(ratio * h)
  const sign = artwork(w, h, (p) => {
    if (bg) {
      p.fillStyle = bg
      p.fillRect(0, 0, w, h)
    }
    p.textAlign = 'center'
    p.textBaseline = 'middle'
    p.font = '500 82px system-ui,sans-serif'
    p.fillStyle = fg
    p.fillText(words, w / 2, h / 2, w * 0.9)
  })
  if (!bg) {
    sign.transparent = true
    sign.depthWrite = false
    sign.userData.order = 1
  }
  return sign
}

export function theaterArt() {
  return {
    booth: lettering('放映室', 3.1, ''),
    exit: lettering('←  出口', 3.65, '#135248', '#e9fff6'),
    house: lettering('方达剧院', 4.03, '', '#252a2e'),
    row: Array.from({ length: 6 }, (_, r) => lettering(String(r + 1), 1.07)),
    console: artwork(400, 243, (p) => {
      p.fillStyle = '#151a22'
      p.fillRect(0, 0, 400, 243)
      p.fillStyle = '#465163'
      p.fillRect(18, 16, 237, 132)
      p.fillStyle = '#d6e0eb'
      p.beginPath()
      p.moveTo(121, 53)
      p.lineTo(167, 81)
      p.lineTo(121, 109)
      p.fill()
      for (let i = 0; i < 4; i++) {
        p.fillStyle = ['#699dcc', '#91b8eb', '#64bfb3', '#559494'][i]!
        for (let j = 0; j < 44; j++)
          p.fillRect(21 + 8 * j, 169 + 16 * i, 6, 3 + 5 * Math.sin(i * 53 + j * 24.2))
        p.fillRect(274, 23 + 19 * i, 80 + 20 * Math.sin(i * 4), 6)
      }
      p.fillStyle = '#f9f9fb'
      p.fillRect(152, 157, 2, 79)
    }),
  }
}
export type TheaterArt = ReturnType<typeof theaterArt>
