import React, { useLayoutEffect, useRef, useState } from 'react'
import { deepSeekFlash } from '../../../packages/dsh-research-task-runtime/deepseek-flash.js'
import type { AthenaProfile } from '../../shared/athena-profile'
import { Avatar } from '../messaging/components'
import { knowledgeSharing, type MemoryPreview } from './summary'
import logo from '../../../build/sherlock-logo.svg?inline'
import stock from './badge.webp?inline'
import clip from './clip.webp?inline'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

// Inspired by React Bits Lanyard (https://reactbits.dev/components/lanyard).
// A damped pendulum with a sliding, elastic attachment. Keeping the two faces in
// the DOM lets the real Chat avatar animate, and avoids a second WebGL context.
function attachLanyard(stage: HTMLElement, button: HTMLButtonElement, strap: HTMLElement, flip: () => void) {
  const win = stage.ownerDocument.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  let width = 0, height = 0, card = 0, pivot = 0
  let x = 0, y = 0, vx = 0, vy = 0, twist = 0, spin = 0
  let frame = 0, lastTime = 0
  let drag: { id: number; x: number; y: number; time: number; moved: boolean } | undefined
  let suppressClick = false

  function paint() {
    const roll = 4 + clamp(twist - x * .08, -15, 11)
    const rad = roll * Math.PI / 180
    // Bound the rotated corners, not just the pointer, within the tab.
    const bottom = 1.36 * card
    const half = card * .51
    const slack = width / 2 - half - 9
    const dx = clamp(x, -slack + Math.max(0, bottom * Math.sin(rad)), slack + Math.min(0, bottom * Math.sin(rad)))
    const dy = clamp(y, -.105 * height, height - pivot - bottom * Math.cos(rad) - half * Math.abs(Math.sin(rad)) - 9)
    const lift = Math.min(1, (Math.abs(dx) + Math.abs(dy)) / 60)
    const tilt = clamp(dx * .14 + twist * .7, -14, 14)
    button.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) rotateZ(' + roll + 'deg) rotateY(' + tilt + 'deg) rotateX(' + lift * 7 + 'deg)'
    button.style.setProperty('--twin-light', (45 - tilt * 3) + '%')
    const length = pivot + dy
    const offset = width * .028 - dx
    const angle = Math.atan2(offset, length)
    strap.style.height = Math.max(0, Math.hypot(length, offset) - card * .207) + 'px'
    strap.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(' + angle + 'rad)'
  }
  function measure() {
    width = stage.clientWidth
    height = stage.clientHeight
    card = Math.min(height * .497, width * .69)
    pivot = (height - card * 1.36) * .79
    stage.style.setProperty('--twin-width', card + 'px')
    stage.style.setProperty('--twin-pivot', pivot + 'px')
    paint()
  }
  function settle() {
    win.cancelAnimationFrame(frame)
    frame = lastTime = x = y = vx = vy = twist = spin = 0
    paint()
  }
  function tick(time: number) {
    const dt = Math.min((time - lastTime) / 1000, 1 / 30)
    lastTime = time
    // Gravity returns the card, while the shorter vertical spring and swivelling clip settle independently.
    vx -= (76 * x + 5.8 * vx) * dt
    vy -= (178 * y + 10 * vy) * dt
    spin -= (95 * twist + 6.6 * spin + .95 * vx) * dt
    x += vx * dt
    y += vy * dt
    twist += spin * dt
    if (Math.abs(x) + Math.abs(y) + Math.abs(twist) + .1 * (Math.abs(vx) + Math.abs(vy) + Math.abs(spin)) < .12) return settle()
    paint()
    frame = win.requestAnimationFrame(tick)
  }
  function release() {
    if (drag) suppressClick = drag.moved
    drag = undefined
    delete button.dataset.dragging
    if (reduced.matches) return settle()
    win.cancelAnimationFrame(frame)
    lastTime = win.performance.now()
    frame = win.requestAnimationFrame(tick)
  }
  button.onpointerdown = event => {
    if (drag || !event.isPrimary || event.button !== 0) return
    win.cancelAnimationFrame(frame)
    drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y, time: event.timeStamp, moved: false }
    suppressClick = false
    button.setPointerCapture(event.pointerId)
    button.dataset.dragging = ''
    vx = vy = spin = 0
  }
  button.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return
    const nextX = clamp(event.clientX - drag.x, -width * .21, width * .21)
    const nextY = clamp(event.clientY - drag.y, -height * .08, height * .05)
    if (!drag.moved && Math.hypot(nextX - x, nextY - y) < 4) return
    drag.moved = true
    const dt = Math.max(8, event.timeStamp - drag.time) / 1000
    vx = clamp((nextX - x) / dt, -410, 410)
    vy = clamp((nextY - y) / dt, -230, 230)
    twist = clamp(.012 * vx - .065 * nextX, -9, 9)
    x = nextX
    y = nextY
    drag.time = event.timeStamp
    paint()
  }
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => {
    if (drag?.id !== event.pointerId) return
    if (event.timeStamp - drag.time > 64) vx = vy = 0
    release()
  }
  button.onclick = event => {
    if (event.detail && suppressClick) return
    flip()
    if (!reduced.matches) { spin = 32; release() }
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
    x = -24
    y = -14
    twist = 5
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

export function Badge({ profile, memory, en }: { profile: AthenaProfile; memory?: MemoryPreview | null; en: boolean }) {
  const stage = useRef<HTMLDivElement>(null)
  const badge = useRef<HTMLButtonElement>(null)
  const strap = useRef<HTMLSpanElement>(null)
  const [flipped, setFlipped] = useState(false)
  useLayoutEffect(() => attachLanyard(stage.current!, badge.current!, strap.current!, () => setFlipped(value => !value)), [])
  const model = !profile.model || profile.model.model === deepSeekFlash.id ? deepSeekFlash.name : profile.model.model
  const status = memory === undefined ? '…' : !memory ? (en ? 'Unavailable' : '暂不可用') :
    memory.enabled ? (en ? 'On' : '已开启') : (en ? 'Off' : '已关闭')
  const role = en ? 'Primary agent' : '主智能体'
  const hint = en ? 'Drag badge · Click to flip' : '拖动工卡 · 点击翻面'
  const face = { backgroundImage: 'url("' + stock + '")' }
  const nameWidth = Array.from(profile.name).reduce((n, char) => n + (char.charCodeAt(0) > 255 ? 1 : .58), 0)
  return <div className="odyssey-twin-badge">
    <div className="odyssey-twin-stage" ref={stage}>
      <span ref={strap} className="odyssey-twin-strap" aria-hidden="true">
        <span><img src={logo} alt="" draggable={false} /></span>
        <img className="odyssey-twin-clip" src={clip} alt="" draggable={false} />
      </span>
      <button ref={badge} className="odyssey-twin-card" type="button" aria-pressed={flipped}
        aria-label={profile.name + ' · ' + role + (en ? ' · Flip badge' : ' · 翻转工卡')} data-flipped={flipped}
        aria-description={flipped ? [model, status, knowledgeSharing(profile, en)].join(' · ') : hint} title={profile.name}>
        <span className="odyssey-twin-faces">
          <span className="odyssey-twin-face" style={face} aria-hidden={flipped}>
            <span className="odyssey-twin-brand"><b>EWork</b> Odyssey</span>
            <Avatar name={profile.name} character={profile.character} athena />
            <span className="odyssey-twin-identity">
              <strong data-wrap={nameWidth > 8.8} style={{ fontSize: (nameWidth > 8.8 ? 8.7 : clamp(79 / nameWidth, 9, 16)) + 'cqw' }}>{profile.name}</strong>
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
    </div>
    <span className="odyssey-twin-hint">{hint}</span>
  </div>
}
