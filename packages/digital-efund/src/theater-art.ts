import * as T from 'three'
import { PI, random, TAU } from './kit'
import { paintTexture } from './surfaces'

type Pen = CanvasRenderingContext2D
export const gold = 0xe7ad53,
  ivory = 0xffe2a0,
  trim = 0x995c32,
  scarlet = 0xae1937,
  ink = 0x211d2a
export const timber = 0x7e3e32,
  ruby = 0x7c142c
const font = '"Songti SC","STSong","Noto Serif CJK SC",serif'
function jewel(p: Pen, x: number, y: number, size: number) {
  p.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4,
      r = i % 2 ? size * 0.217 : size
    p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.34)
  }
  p.closePath()
  p.fill()
}

// Original pre-show card. Keep the image on the physical screen even in
// first person, with no HTML text floating on top of the film.
export function featureCard(p: Pen, w: number, h: number) {
  const rand = random(802)
  const sky = p.createRadialGradient(945, 882, 50, 970, 550, 1110)
  sky.addColorStop(0, '#9b644f')
  sky.addColorStop(0.25, '#344476')
  sky.addColorStop(0.55, '#182650')
  sky.addColorStop(1, '#080c1a')
  p.fillStyle = sky
  p.fillRect(0, 0, w, h)
  for (let i = 0; i < 720; i++) {
    const x = rand() * w,
      y = rand() * h
    p.fillStyle = rand() < 0.55 ? '#ffdc91' : '#d4deff'
    p.globalAlpha = 0.18 + rand() * 0.65
    if (i % 17 === 0) jewel(p, x, y, 1.3 + rand() * 6)
    else p.fillRect(x, y, rand() * 2.95, rand() * 3)
  }
  p.globalAlpha = 1
  p.save()
  p.translate(w / 2, h * 0.93)
  p.strokeStyle = '#e6b97955'
  p.lineWidth = 1.5
  for (const radius of [673, 685, 697, 762, 773, 785, 866, 870]) {
    p.beginPath()
    p.arc(0, 0, radius, PI, TAU)
    p.stroke()
  }
  p.fillStyle = '#ffdf9632'
  for (let i = 0; i < 86; i++) {
    p.rotate(-PI / 86)
    p.fillRect(708, 0, i % 2 ? 7 : 38, 2.4)
  }
  p.restore()
  for (const side of [-1, 1]) {
    p.save()
    p.translate(side === 1 ? 0 : w, 0)
    p.scale(side, 1)
    for (let i = 0; i < 9; i++) {
      const x = i * 26 - 29
      p.fillStyle = i % 2 ? '#d3a77c11' : '#03071e32'
      p.fillRect(x, 0, 26, h)
      p.strokeStyle = '#f9c17491'
      p.lineWidth = 3
      p.beginPath()
      p.moveTo(x, 0)
      p.lineTo(x, 326 - i * 16)
      p.lineTo(x + 85, 418 - i * 16)
      p.lineTo(x + 85, h)
      p.stroke()
    }
    for (let i = 0; i < 9; i++) {
      p.strokeStyle = i % 3 === 0 ? '#ffdb87' : '#df945893'
      p.lineWidth = i % 3 === 0 ? 4 : 2
      p.beginPath()
      p.moveTo(0, h - 461 + i * 32)
      p.bezierCurveTo(581, h - 113 + i * 22, 634, h - 34 + i * 8, w * 0.61, h + 5)
      p.stroke()
    }
    p.restore()
  }
  // A tiny, backlit skyline below the title.
  for (let j = 0; j < 2; j++) {
    for (let x = 0; x < w; ) {
      const width = 13 + rand() * 43
      const y = h - 40 - rand() * (j === 0 ? 190 : 116)
      p.fillStyle = j === 0 ? '#10182ea3' : '#090f22'
      p.fillRect(x, y, width, h - y)
      if (rand() > 0.71) p.fillRect(x + width * 0.4, y - rand() * 40, 3, 42)
      for (let a = x + 5; a < x + width - 4; a += 8)
        for (let b = y + 5; b < h; b += 10) {
          if (rand() < 0.61) continue
          p.fillStyle = rand() > 0.42 ? '#fcc7828c' : '#a6daff69'
          p.fillRect(a, b, 3, 4)
        }
      x += width + rand() * 3
    }
  }
  p.fillStyle = '#ffdb8c'
  p.save()
  p.translate(w / 2, 259)
  const fan = p.createLinearGradient(0, -94, 0, 74)
  fan.addColorStop(0, '#ffefa7')
  fan.addColorStop(1, '#d38849')
  p.fillStyle = fan
  for (let i = -4; i <= 4; i++) {
    p.save()
    p.translate(i * 20, 0)
    p.rotate(i * 0.205)
    const h = 109 - Math.abs(i) * 12
    p.beginPath()
    p.moveTo(-10, -h)
    p.lineTo(10, -h)
    p.lineTo(4, 4)
    p.lineTo(-4, 4)
    p.fill()
    p.restore()
  }
  jewel(p, 0, 39, 24)
  p.restore()
  const gradient = p.createLinearGradient(0, 371, 0, 596)
  gradient.addColorStop(0, '#fff4d2')
  gradient.addColorStop(0.47, '#ffdf9f')
  gradient.addColorStop(1, '#e7a453')
  p.textAlign = 'center'
  p.fillStyle = gradient
  p.shadowColor = '#f8c25c50'
  p.shadowBlur = 19
  p.font = 'bold 208px ' + font
  Array.from('方达剧院').forEach((s, i) => p.fillText(s, w / 2 + (i - 1.5) * 268, 569))
  p.shadowBlur = 0
  p.fillStyle = '#ffe5a8'
  p.font = '500 37px Georgia,serif'
  const title = 'FANGDA   THEATRE'
  Array.from(title).forEach((s, i) => p.fillText(s, w / 2 + (i - (title.length - 1) / 2) * 39, 704))
  for (const sign of [-1, 1]) {
    jewel(p, w / 2 + sign * 371, 690, 11)
    p.fillRect(w / 2 + sign * 406, 689, sign * 142, 2)
    jewel(p, w / 2 + sign * 590, 464, 25)
  }
}
function lettering(words: string, bg: string, color: string, ratio = 4.4) {
  const h = 160,
    w = Math.round(ratio * h)
  return artwork(w, h, (p) => {
    p.fillStyle = bg
    p.fillRect(0, 0, w, h)
    p.textAlign = 'center'
    p.textBaseline = 'middle'
    p.font = 'bold 110px system-ui,sans-serif'
    p.fillStyle = color
    p.fillText(words, w / 2, 82, w * 0.94)
  })
}
function poster(p: Pen, variant: number) {
  const palette = [
    ['#172044', '#ae6c88', '#ffc97f', '#172445'],
    ['#151b2c', '#2f7d7e', '#f4e2ab', '#0b3134'],
    ['#351229', '#bd482f', '#ffe8a7', '#461729'],
  ][variant]!
  const [top, sky, sun, base] = palette
  const grad = p.createLinearGradient(0, 0, 0, 690)
  grad.addColorStop(0, top)
  grad.addColorStop(0.68, sky)
  grad.addColorStop(1, sun)
  p.fillStyle = grad
  p.fillRect(0, 0, 440, 660)
  p.fillStyle = sun
  const rand = random(21 + variant)
  for (let i = 0; i < 74; i++) jewel(p, rand() * 440, rand() * 350, 1 + rand() * 2.6)
  p.beginPath()
  p.arc(variant === 0 ? 246 : 185, 282, 105 + variant * 15, 0, TAU)
  p.fill()
  for (let j = 0; j < 4; j++) {
    p.fillStyle = base
    p.globalAlpha = 0.45 + j * 0.18
    p.beginPath()
    p.moveTo(0, 660)
    for (let x = -10; x < 480; x += 31) {
      const y = 290 + 67 * j + Math.sin(x * 0.019 + j * 4) * 48 - rand() * 60
      p.lineTo(x, y)
      if (!variant) p.lineTo(x + 31, y)
    }
    p.lineTo(440, 660)
    p.fill()
  }
  p.globalAlpha = 1
  p.strokeStyle = '#ffe396'
  p.lineWidth = 3
  p.strokeRect(14, 14, 412, 632)
  p.fillStyle = sun
  p.font = 'bold 81px ' + font
  p.textAlign = 'center'
  p.fillText(['星港', '远山', '微光'][variant]!, 220, 577)
  p.font = '400 18px Georgia'
  p.fillText('F A N G D A    /    0' + (variant + 1), 220, 615)
}
function artwork(w: number, h: number, draw: (p: Pen) => void) {
  return new T.MeshBasicMaterial({ map: paintTexture(w, h, draw, false), vertexColors: true })
}
export function theaterArt() {
  return {
    booth: lettering('放 映 室', '#291f2d', '#ffde9e', 3.81),
    exit: lettering('← 安全出口', '#176951', '#eefff3', 4.74),
    snacks: lettering('POPCORN', '#8a1f32', '#ffecb4', 4.85),
    house: lettering('方 达 剧 院', '#4d172d', '#ffd891', 5.34),
    row: Array.from({ length: 6 }, (_, r) => lettering(String(r + 1), '#341d24', '#ffe5ab', 1.07)),
    posters: [0, 1, 2].map((i) => artwork(440, 660, (p) => poster(p, i))),
    console: artwork(400, 243, (p) => {
      p.fillStyle = '#112136'
      p.fillRect(0, 0, 400, 243)
      p.strokeStyle = '#e8ad5a'
      p.lineWidth = 2
      p.strokeRect(17, 17, 221, 126)
      for (let i = 0; i < 4; i++) {
        p.fillStyle = ['#faaf68', '#67dfc8', '#5cb9ed', '#c686e3'][i]!
        for (let j = 0; j < 39; j++) p.fillRect(22 + 9 * j, 164 + 16 * i, 7, 2 + 6 * Math.sin(i * 53 + j * 24.2))
        p.fillRect(258, 22 + 22 * i, 89 + 24 * Math.sin(i * 4), 5)
      }
      p.beginPath()
      p.moveTo(107, 47)
      p.lineTo(160, 80)
      p.lineTo(107, 113)
      p.fill()
    }),
  }
}
export type TheaterArt = ReturnType<typeof theaterArt>
