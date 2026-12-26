import React, { useLayoutEffect, useRef, useState } from 'react'
import { deepSeekFlash } from '../../../packages/dsh-research-task-runtime/deepseek-flash.js'
import type { AthenaProfile } from '../../shared/athena-profile'
import { Avatar } from '../messaging/components'
import { TwinVoiceButton } from '../twin-voice-button'
import { Lanyard } from './lanyard'
import { knowledgeSharing, type MemoryPreview } from './summary'
import logo from '../../../build/sherlock-logo.svg?inline'
import stock from './badge.webp?inline'
import clip from './clip.webp?inline'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

// Quadratic segments share tangents at the midpoints. The last segment
// always ends at the ring, even while the two layers are moving apart.
function ribbonPath({ nodes }: Lanyard['front']) {
  const start = nodes[0]!, end = nodes[nodes.length - 1]!
  let d = 'M' + start.x + ' ' + start.y
  let length = 0
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1]!, b = nodes[i]!
    length += Math.hypot(b.x - a.x, b.y - a.y)
    if (i > 1) d += ' Q' + a.x + ' ' + a.y + ' ' + (a.x + b.x) / 2 + ' ' + (a.y + b.y) / 2
  }
  const tangent = nodes[1]!
  const angle = Math.atan2(tangent.y - start.y, tangent.x - start.x) * 180 / Math.PI
  return { d: d + ' L' + end.x + ' ' + end.y, length, fade: 'translate(' + start.x + ' 0) rotate(' + angle + ')' }
}

function Strap() {
  const id = React.useId().replaceAll(':', '')
  return <span className="odyssey-twin-strap" aria-hidden="true">
    <svg width="1" height="1" fill="none" strokeLinejoin="round">
      <defs>
        <pattern id={id + '-weave'} width="3" height="3" patternUnits="userSpaceOnUse">
          <rect width="3" height="3" fill="#27272a" />
          <path d="M0 0L3 3" stroke="#ffffff18" strokeWidth=".75" />
          <path d="M3 0L0 3" stroke="#0007" strokeWidth=".85" />
        </pattern>
        {['back', 'front'].map(side => {
          const key = id + '-' + side
          return <React.Fragment key={key}>
            <path id={key} data-band={side} />
            <linearGradient id={key + '-fade'} data-fade={side} gradientUnits="userSpaceOnUse" x2="9" y2="0">
              <stop stopColor="black" />
              <stop offset="1" stopColor="white" />
            </linearGradient>
            <mask id={key + '-anchor'} maskUnits="userSpaceOnUse" x="-100vw" y="-100vh" width="200vw" height="200vh">
              <rect x="-100vw" y="-100vh" width="200vw" height="200vh" fill={'url(#' + key + '-fade)'} />
            </mask>
          </React.Fragment>
        })}
        <linearGradient id={id + '-light'} x2="65%" y2="85%">
          <stop stopOpacity=".25" />
          <stop offset=".34" stopColor="white" stopOpacity=".07" />
          <stop offset=".75" stopOpacity=".18" />
          <stop offset="1" stopColor="white" stopOpacity=".04" />
        </linearGradient>
      </defs>
      <g mask={'url(#' + id + '-back-anchor)'}>
        <use href={'#' + id + '-back'} stroke="#0e0e0f" />
        <use href={'#' + id + '-back'} stroke={'url(#' + id + '-weave)'} strokeOpacity=".48" className="twin-weave" />
      </g>
      <g mask={'url(#' + id + '-front-anchor)'}>
        <use href={'#' + id + '-front'} stroke="#101012" />
        <use href={'#' + id + '-front'} stroke="#49494b" className="twin-seam" />
        <use href={'#' + id + '-front'} stroke={'url(#' + id + '-weave)'} className="twin-weave" />
        <use href={'#' + id + '-front'} stroke={'url(#' + id + '-light)'} />
      </g>
    </svg>
    <span>
      <img src={logo} alt="" draggable={false} />
      <img src={logo} alt="" draggable={false} />
      <img src={logo} alt="" draggable={false} />
    </span>
  </span>
}

function attachLanyard(stage: HTMLElement, button: HTMLButtonElement, flip: () => void) {
  const win = stage.ownerDocument.defaultView!
  const bindRibbon = (side: 'front' | 'back') => {
    const path = stage.querySelector<SVGPathElement>('[data-band=' + side + ']')!
    const gradient = stage.querySelector<SVGLinearGradientElement>('[data-fade=' + side + ']')!
    return (ribbon: Lanyard['front']) => {
      const curve = ribbonPath(ribbon)
      path.setAttribute('d', curve.d)
      gradient.setAttribute('gradientTransform', curve.fade)
      return curve
    }
  }
  const drawFront = bindRibbon('front')
  const drawBack = bindRibbon('back')
  const print = stage.querySelector<HTMLElement>('.odyssey-twin-strap > span')!
  const sound = stage.querySelector<HTMLElement>('.odyssey-twin-voice-anchor')!
  const clasp = stage.querySelector<HTMLElement>('.odyssey-twin-clip')!
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const band = new Lanyard()
  let frame = 0, lastTime = 0
  let drag: { id: number; startX: number; startY: number; pointerX: number; pointerY: number
    gripX: number; gripY: number; twist: number; scale: number; time: number; moved: boolean } | undefined
  let suppressClick = false

  function paint() {
    const { x, y, twist, card, swivel } = band
    const lift = Math.min(1, (Math.abs(x) + Math.abs(y)) / 75)
    const tilt = clamp(x * .035 - twist * .42, -12, 12)
    const offset = 'translate3d(' + x + 'px,' + y + 'px,0)'
    button.style.transform = offset + ' rotateZ(' + band.rotation + 'rad) perspective(1300px) rotateY(' + tilt + 'deg) rotateX(' + lift * 6 + 'deg)'
    sound.style.transform = button.style.transform
    button.style.setProperty('--twin-light', (45 - tilt * 3) + '%')
    clasp.style.transform = offset + ' rotate(' + swivel + 'rad)'
    drawBack(band.back)
    const { d, length } = drawFront(band.front)
    print.style.setProperty('--twin-print-path', 'path("' + d + '")')
    print.style.setProperty('--twin-repeat', String(clamp(length / Math.max(1, card) - 2.9, 0, .78)))
    print.style.setProperty('--twin-print', clamp(length - .103 * card, 0, .27 * card) + 'px')
  }
  function measure() {
    band.width = stage.clientWidth
    const height = stage.clientHeight
    band.card = Math.min(height * .49, band.width * .69)
    band.pivot = (height - band.card * 1.36) * .79
    stage.style.setProperty('--twin-width', band.card + 'px')
    stage.style.setProperty('--twin-pivot', band.pivot + 'px')
    band.advance(0, true, true)
    paint()
  }
  function settle() {
    win.cancelAnimationFrame(frame)
    delete stage.dataset.free
    frame = lastTime = 0
    band.reset()
    paint()
  }
  function tick(time: number) {
    const dt = clamp((time - lastTime) / 1000, 0, 1 / 20)
    lastTime = time
    band.advance(dt, !!drag)
    if (!drag && band.resting) return settle()
    paint()
    frame = drag && band.bandStill ? 0 : win.requestAnimationFrame(tick)
  }
  function animate() {
    if (frame || reduced.matches) return
    lastTime = win.performance.now()
    frame = win.requestAnimationFrame(tick)
  }
  function release() {
    if (drag) suppressClick = drag.moved
    drag = undefined
    delete button.dataset.dragging
    if (reduced.matches) return settle()
    animate()
  }
  button.onpointerdown = event => {
    if (drag || !event.isPrimary || event.button !== 0) return
    const rect = stage.getBoundingClientRect()
    const scale = rect.width / band.width || 1
    drag = { id: event.pointerId, startX: band.x, startY: band.y, pointerX: event.clientX, pointerY: event.clientY, scale,
      gripX: (event.clientX - rect.left) / scale - band.width / 2 - band.x,
      gripY: (event.clientY - rect.top) / scale - band.pivot - band.y, twist: band.twist, time: event.timeStamp, moved: false }
    suppressClick = false
    button.setPointerCapture(event.pointerId)
    button.dataset.dragging = ''
    band.vx = band.vy = band.spin = 0
  }
  button.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return
    const dx = (event.clientX - drag.pointerX) / drag.scale
    const dy = (event.clientY - drag.pointerY) / drag.scale
    const travel = Math.hypot(dx, dy)
    if (!drag.moved && travel < 4) return
    if (!drag.moved) stage.dataset.free = ''
    drag.moved = true
    // Keep the grabbed point under the pointer, even beyond the tab.
    const rawX = drag.startX + dx
    const pull = -15 * Math.atan2(rawX, Math.max(.42 * band.card, band.pivot + drag.startY + dy))
    const twist = drag.twist + (pull - drag.twist) * Math.min(1, travel / 95)
    const delta = (twist - drag.twist) * Math.PI / 180
    const nextX = rawX + drag.gripX * (1 - Math.cos(delta)) + drag.gripY * Math.sin(delta)
    const nextY = drag.startY + dy + drag.gripY * (1 - Math.cos(delta)) - drag.gripX * Math.sin(delta)
    // Use a short velocity history so a single coalesced pointer event
    // doesn't decide the direction and speed of a throw.
    const dt = clamp((event.timeStamp - drag.time) / 1000, 1 / 240, .05)
    const mix = 1 - Math.exp(-dt / .024)
    band.vx += mix * (clamp((nextX - band.x) / dt, -980, 980) - band.vx)
    band.vy += mix * (clamp((nextY - band.y) / dt, -620, 620) - band.vy)
    band.spin += mix * (clamp((twist - band.twist) / dt, -100, 100) - band.spin)
    band.twist = twist
    band.x = nextX
    band.y = nextY
    drag.time = event.timeStamp
    band.advance(0, true, reduced.matches)
    paint()
    animate()
  }
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => {
    if (drag?.id !== event.pointerId) return
    if (event.timeStamp - drag.time > 64) band.vx = band.vy = band.spin = 0
    release()
  }
  button.onclick = event => {
    if (event.detail && suppressClick) return
    flip()
    if (!reduced.matches) { band.spin = 32; release() }
  }
  const cancel = () => {
    if (drag && button.hasPointerCapture(drag.id)) button.releasePointerCapture(drag.id)
    drag = undefined
    delete button.dataset.dragging
    settle()
  }
  const resize = new win.ResizeObserver(measure)
  resize.observe(stage)
  measure()
  reduced.addEventListener('change', cancel)
  win.addEventListener('blur', cancel)
  if (!reduced.matches) {
    band.x = -24
    band.y = -14
    band.twist = 5
    release()
  }
  return () => {
    resize.disconnect()
    reduced.removeEventListener('change', cancel)
    win.removeEventListener('blur', cancel)
    win.cancelAnimationFrame(frame)
    button.onpointerdown = button.onpointermove = button.onpointerup = button.onpointercancel = button.onlostpointercapture = button.onclick = null
  }
}

export function Badge({ accountId, profile, memory, en }: { accountId: string; profile: AthenaProfile; memory?: MemoryPreview | null; en: boolean }) {
  const stage = useRef<HTMLDivElement>(null)
  const badge = useRef<HTMLButtonElement>(null)
  const [flipped, setFlipped] = useState(false)
  useLayoutEffect(() => attachLanyard(stage.current!, badge.current!, () => setFlipped(value => !value)), [])
  const model = !profile.model || profile.model.model === deepSeekFlash.id ? deepSeekFlash.name : profile.model.model
  const status = memory === undefined ? '…' : !memory ? (en ? 'Unavailable' : '暂不可用') :
    memory.enabled ? (en ? 'On' : '已开启') : (en ? 'Off' : '已关闭')
  const role = en ? 'Primary agent' : '主智能体'
  const face = { backgroundImage: 'url("' + stock + '")' }
  const suffix = profile.name.endsWith('的数字分身') ? '的数字分身' : ''
  const owner = profile.name.slice(0, profile.name.length - suffix.length)
  const width = Array.from(owner).reduce((n, char) => n + (char.charCodeAt(0) > 255 ? 1 : .6), 0)
  const wide = width > 5
  const size = wide ? clamp(76 / width, 7, 12) : clamp(43 / width, 8.6, 14.2)
  return <div className="odyssey-twin-badge">
    <div className="odyssey-twin-stage" ref={stage}>
      <Strap />
      <img className="odyssey-twin-clip" src={clip} alt="" draggable={false} />
      <button ref={badge} className="odyssey-twin-card" type="button" aria-pressed={flipped}
        aria-label={profile.name + ' · ' + role + (en ? ' · Flip badge' : ' · 翻转工卡')} data-flipped={flipped}
        aria-description={flipped ? [model, status, knowledgeSharing(profile, en)].join(' · ') : (en ? 'Draggable' : '可拖动')} title={profile.name}>
        <span className="odyssey-twin-faces">
          <span className="odyssey-twin-face" style={face} aria-hidden={flipped}>
            <span className="odyssey-twin-brand"><b>EWork</b> Odyssey</span>
            <Avatar name={profile.name} character={profile.character} athena assistantOwnerId={accountId} appearance={profile.appearance} />
            <span className="odyssey-twin-identity">
              <strong data-wrap={wide} style={{ fontSize: size + 'cqw' }} data-ui-preserve="">
                <span>{owner}</span>{suffix && <small>{suffix}</small>}
              </strong>
              <span>{role}</span>
            </span>
          </span>
          <span className="odyssey-twin-face odyssey-twin-reverse" style={face} aria-hidden={!flipped}>
            <span>{en ? 'Model' : '模型'}<b>{model}</b></span>
            <span>{en ? 'Long-term memory' : '长期记忆'}<b>{status}</b></span>
            <span>{en ? 'Knowledge access' : '知识库访问范围'}<b>{knowledgeSharing(profile, en)}</b></span>
          </span>
        </span>
      </button>
      <div className="odyssey-twin-voice-anchor" aria-hidden={flipped}>
        {!flipped && <TwinVoiceButton badge en={en}
          person={{ id: accountId, name: profile.name, character: profile.character, appearance: profile.appearance }} />}
      </div>
    </div>
  </div>
}
