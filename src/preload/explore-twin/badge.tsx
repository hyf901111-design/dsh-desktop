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
// A damped pendulum with an elastic tether. Keeping the two faces in
// the DOM lets the real Chat avatar animate, and avoids a second WebGL context.
function attachLanyard(stage: HTMLElement, button: HTMLButtonElement, flip: () => void) {
  const win = stage.ownerDocument.defaultView!
  const straps = stage.querySelectorAll<HTMLElement>('.odyssey-twin-strap')
  const clasp = stage.querySelector<HTMLElement>('.odyssey-twin-clip')!
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  let width = 0, height = 0, card = 0, pivot = 0
  let x = 0, y = 0, vx = 0, vy = 0, twist = 0, spin = 0
  let frame = 0, lastTime = 0
  let drag: { id: number; startX: number; startY: number; pointerX: number; pointerY: number
    gripX: number; gripY: number; angle: number; scale: number; time: number; moved: boolean } | undefined
  let suppressClick = false

  const rotation = (offset: number) => (4 + clamp(twist - offset * .055, -18, 13)) * Math.PI / 180
  function paint() {
    const lift = Math.min(1, (Math.abs(x) + Math.abs(y)) / 75)
    const tilt = clamp(x * .045 + twist * .7, -12, 12)
    const offset = 'translate3d(' + x + 'px,' + y + 'px,0)'
    button.style.transform = offset + ' rotateZ(' + rotation(x) + 'rad) perspective(1300px) rotateY(' + tilt + 'deg) rotateX(' + lift * 6 + 'deg)'
    button.style.setProperty('--twin-light', (45 - tilt * 3) + '%')
    // The clip swivels around the slot. Both sides of the strap have their
    // own fixed anchor and meet at the clip, even above or behind the card.
    const angle = clamp(Math.atan2(width * .028 - x, Math.max(45, pivot + y)), -1.1, 1.1)
    clasp.style.transform = offset + ' rotate(' + angle + 'rad)'
    const hookX = x + Math.sin(angle) * card * .207
    const hookY = pivot + y - Math.cos(angle) * card * .207
    straps.forEach((strap, index) => {
      const anchor = width * (index ? .028 : -.035)
      const turn = Math.atan2(anchor - hookX, hookY)
      strap.style.height = Math.hypot(anchor - hookX, hookY) + 'px'
      strap.style.transform = 'translateX(' + anchor + 'px) rotate(' + turn + 'rad)'
      if (index) strap.style.setProperty('--twin-logo-angle', turn < -.7 ? '90deg' : '-90deg')
    })
  }
  function measure() {
    width = stage.clientWidth
    height = stage.clientHeight
    card = Math.min(height * .49, width * .69)
    pivot = (height - card * 1.36) * .79
    stage.style.setProperty('--twin-width', card + 'px')
    stage.style.setProperty('--twin-pivot', pivot + 'px')
    paint()
  }
  function settle() {
    win.cancelAnimationFrame(frame)
    delete stage.dataset.free
    frame = lastTime = x = y = vx = vy = twist = spin = 0
    paint()
  }
  function tick(time: number) {
    const dt = Math.min((time - lastTime) / 1000, 1 / 30)
    lastTime = time
    // Gravity returns the card, while the shorter vertical spring and swivelling clip settle independently.
    vx -= (62 * x + 7.6 * vx) * dt
    vy -= (124 * y + 12 * vy) * dt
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
    const rect = stage.getBoundingClientRect()
    const scale = rect.width / width || 1
    drag = { id: event.pointerId, startX: x, startY: y, pointerX: event.clientX, pointerY: event.clientY, scale,
      gripX: (event.clientX - rect.left) / scale - width / 2 - x,
      gripY: (event.clientY - rect.top) / scale - pivot - y, angle: rotation(x), time: event.timeStamp, moved: false }
    suppressClick = false
    button.setPointerCapture(event.pointerId)
    button.dataset.dragging = ''
    vx = vy = spin = 0
  }
  button.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return
    const dx = (event.clientX - drag.pointerX) / drag.scale
    const dy = (event.clientY - drag.pointerY) / drag.scale
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    if (!drag.moved) stage.dataset.free = ''
    drag.moved = true
    // Keep the point under the pointer as the card rotates. No tab-sized
    // position clamp: pointer capture lasts across the entire client window.
    const rawX = drag.startX + dx
    twist = clamp(-.027 * rawX, -6, 6)
    const delta = rotation(rawX) - drag.angle
    const nextX = rawX + drag.gripX * (1 - Math.cos(delta)) + drag.gripY * Math.sin(delta)
    const nextY = drag.startY + dy + drag.gripY * (1 - Math.cos(delta)) - drag.gripX * Math.sin(delta)
    const dt = Math.max(8, event.timeStamp - drag.time) / 1000
    vx = clamp((nextX - x) / dt, -410, 410)
    vy = clamp((nextY - y) / dt, -230, 230)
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
  const [flipped, setFlipped] = useState(false)
  useLayoutEffect(() => attachLanyard(stage.current!, badge.current!, () => setFlipped(value => !value)), [])
  const model = !profile.model || profile.model.model === deepSeekFlash.id ? deepSeekFlash.name : profile.model.model
  const status = memory === undefined ? '…' : !memory ? (en ? 'Unavailable' : '暂不可用') :
    memory.enabled ? (en ? 'On' : '已开启') : (en ? 'Off' : '已关闭')
  const role = en ? 'Primary agent' : '主智能体'
  const face = { backgroundImage: 'url("' + stock + '")' }
  const nameWidth = Array.from(profile.name).reduce((n, char) => n + (char.charCodeAt(0) > 255 ? 1 : .58), 0)
  return <div className="odyssey-twin-badge">
    <div className="odyssey-twin-stage" ref={stage}>
      <span className="odyssey-twin-strap" aria-hidden="true" />
      <span className="odyssey-twin-strap" aria-hidden="true">
        <span><img src={logo} alt="" draggable={false} /></span>
      </span>
      <img className="odyssey-twin-clip" src={clip} alt="" draggable={false} />
      <button ref={badge} className="odyssey-twin-card" type="button" aria-pressed={flipped}
        aria-label={profile.name + ' · ' + role + (en ? ' · Flip badge' : ' · 翻转工卡')} data-flipped={flipped}
        aria-description={flipped ? [model, status, knowledgeSharing(profile, en)].join(' · ') : (en ? 'Draggable' : '可拖动')} title={profile.name}>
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
  </div>
}
