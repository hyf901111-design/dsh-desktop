import { Vector3 } from 'three'
import { address, districtOf } from '../tools/home-lots.mjs'
import { homeLevels } from '../../../src/shared/town-points'
import { plotFor, siteBoundary, sitePoint } from './hills-plan'
import type { HillsStage } from './hills-stage'
import { home, check } from './town-glyphs'
import { styles, type HouseStyle } from '../../../src/shared/town-decor'
import { homeDesign } from './home-design'
import { Studio } from './hills-preview'
import { offeredLots, type TownHomes } from './resident'

const ns = 'http://www.w3.org/2000/svg'

// The outline and the garden use the same survey. Project at ground level,
// including the change in grade between the back and the front of the lot.
function boundary(lot: number) {
  return siteBoundary(plotFor(lot)).map(({ x, y, z }) => new Vector3(x, y, z))
}

export function constructionSites(
  signal: AbortSignal,
  onConfirm: (lot: number, style: HouseStyle) => Promise<void>,
  onCancel: () => void,
  currentStage: () => HillsStage | undefined,
) {
  const overlay = document.createElementNS(ns, 'svg')
  overlay.classList.add('hill-sites')
  overlay.setAttribute('aria-hidden', 'true')
  const sites = new Map<number, { path: SVGPathElement; corners: Vector3[]; center: Vector3 }>()
  const pin = document.createElement('span')
  pin.className = 'hill-lot-pin'
  pin.setAttribute('aria-hidden', 'true')
  pin.innerHTML = '<i>' + home + '</i><span><b></b><small>免费建房</small></span>'
  const number = pin.querySelector('b')!
  let chosen: number | undefined
  let hover: number | undefined
  let busy = false
  const sheet = document.createElement('dialog')
  sheet.id = 'hills-build'
  sheet.setAttribute('aria-labelledby', 'hills-build-title')
  sheet.setAttribute('aria-describedby', 'hills-build-info')
  sheet.innerHTML = `<div class="hill-site-copy"><strong id="hills-build-title">确定在此处建设房屋吗？</strong>
    <span id="hills-build-info"></span><small></small></div>
    <div class="hill-home-types" role="group" aria-label="选择房屋风格">
      ${styles.map(([id, name, , description]) => '<button type="button" data-style="' + id + '" title="' + description + '"><canvas aria-hidden="true"></canvas><span>' + name + '</span>' + check + '</button>').join('')}
    </div>
    <div class="hill-site-actions"><button type="button">取消</button>
    <button type="button" id="hills-confirm">${home}<span>确认建房</span></button></div>`
  document.body.append(sheet)
  const cancel = sheet.querySelector<HTMLButtonElement>('.hill-site-actions button')!
  const choices = Array.from(sheet.querySelectorAll<HTMLButtonElement>('.hill-home-types button'))
  let selected: HouseStyle = styles[0][0]
  const selection = (lot: number, level: 1 | 2 | 3) => {
    let studio: Studio | undefined
    try {
      studio = new Studio()
      for (const [i, [style]] of styles.entries()) {
        const model = homeDesign('preview', lot, level, { style })
        studio.still(choices[i]!.querySelector('canvas')!, studio.exterior(model, false))
      }
    } catch {
      // Native HTML choices stay usable if the graphics context was evicted.
      sheet.toggleAttribute('data-basic', true)
    } finally {
      studio?.dispose()
    }
    const pick = (style: HouseStyle) => {
      if (busy || !sheet.open || chosen !== lot) return
      selected = style
      confirm.dataset.style = style
      for (const option of choices) option.setAttribute('aria-pressed', String(option.dataset.style === style))
      currentStage()?.fitLot(lot, homeDesign('preview', lot, level, { style }))
    }
    for (const [i, [style]] of styles.entries()) choices[i]!.onclick = () => pick(style)
    pick(selected)
    fit()
  }
  function fit() {
    if (!busy && sheet.open && chosen)
      currentStage()?.frameLot(chosen, window.innerHeight - sheet.getBoundingClientRect().top + 22)
  }
  window.addEventListener(
    'resize',
    () => {
      if (sheet.open) requestAnimationFrame(fit)
    },
    { signal },
  )
  const confirm = sheet.querySelector<HTMLButtonElement>('#hills-confirm')!
  const label = confirm.querySelector('span')!
  function mark(lot?: number) {
    if (hover === lot) return
    if (hover) sites.get(hover)?.path.removeAttribute('data-hover')
    hover = lot
    if (hover) {
      sites.get(hover)?.path.setAttribute('data-hover', '')
      number.textContent = address(hover) + ' 号地块'
    }
    pin.hidden = !lot
  }
  function close() {
    if (sheet.open) {
      currentStage()?.fitLot()
      sheet.close()
    }
    for (const option of choices) {
      option.disabled = false
      option.onclick = null
    }
    delete confirm.dataset.style
    overlay.parentElement?.removeAttribute('data-choosing')
    chosen = undefined
    mark()
    busy = false
    confirm.disabled = cancel.disabled = false
    label.textContent = '确认建房'
    delete confirm.dataset.org
    delete confirm.dataset.lot
  }
  function dismiss() {
    if (!sheet.open || busy) return
    close()
    onCancel()
  }
  sheet.oncancel = (e) => {
    e.preventDefault()
    dismiss()
  }
  sheet.onkeydown = (e) => {
    if (e.key !== 'Escape' || e.isComposing) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) dismiss()
  }
  cancel.onclick = dismiss
  confirm.onclick = async (e) => {
    if (!e.isTrusted || busy || !chosen || !sheet.open || e.detail > 1) return
    busy = confirm.disabled = cancel.disabled = true
    label.textContent = '建设中…'
    for (const option of choices) option.disabled = true
    await onConfirm(chosen, selected)
  }
  signal.addEventListener(
    'abort',
    () => {
      close()
      sheet.remove()
    },
    { once: true },
  )
  function position(x: number, y: number) {
    const left = Math.max(76, Math.min(window.innerWidth - 76, x))
    pin.style.left = left + 'px'
    pin.style.setProperty('--stem', Math.max(-46, Math.min(46, x - left)) + 'px')
    pin.toggleAttribute('data-below', y < 145)
    pin.style.top = y + 'px'
  }
  return {
    get open() {
      return sheet.open
    },
    close,
    bind(container: HTMLElement, homes: TownHomes, page: number) {
      close()
      sites.clear()
      overlay.replaceChildren()
      pin.hidden = true
      for (const lot of offeredLots(homes)) {
        if (districtOf(lot) !== page) continue
        const path = document.createElementNS(ns, 'path')
        path.dataset.lot = String(lot)
        const corners = boundary(lot)
        const { x, y, z } = sitePoint(plotFor(lot), 0.5, 0.5)
        const center = new Vector3(x, y, z)
        sites.set(lot, { path, corners, center })
        overlay.append(path)
      }
      if (sites.size) container.append(overlay, pin)
    },
    locate(stage: HillsStage, w: number, h: number) {
      if (!overlay.isConnected || stage.currentParcel) return
      for (const [lot, { path, corners, center }] of sites) {
        if (chosen && lot !== chosen) continue
        const { x, y } = stage.project(center)
        const radius = (9 * h) / stage.span
        if (x < -radius || x > w + radius || y < -radius || y > h + radius) {
          if (path.hasAttribute('d')) path.removeAttribute('d')
          continue
        }
        const points = corners.map((p) => stage.project(p))
        const d = 'M' + points.map((p) => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('L') + 'Z'
        if (path.getAttribute('d') !== d) path.setAttribute('d', d)
        if (hover === lot) position(x, y)
      }
    },
    hover(lot?: number) {
      if (chosen || hover === lot) return
      mark(lot)
      if (lot) {
        const path = sites.get(lot)?.path
        if (path) {
          const b = path.getBBox()
          position(b.x + b.width / 2, b.y + b.height / 2)
        }
      }
    },
    choose(lot: number, homes: TownHomes) {
      if (!sites.has(lot) || sheet.open) return false
      chosen = lot
      mark(lot)
      overlay.parentElement!.setAttribute('data-choosing', '')
      confirm.dataset.lot = String(lot)
      if (homes.organization) confirm.dataset.org = homes.organization.id
      const name = homeLevels[(homes.wallet?.level ?? 1) - 1]!.name
      sheet.querySelector('#hills-build-info')!.textContent = address(lot) + ' 号地块 · ' + name + ' · 免费建房'
      const reminder = sheet.querySelector('small')!
      reminder.hidden = !homes.organization
      reminder.textContent = homes.organization ? homes.organization.name + ' · 建成后如需换地，请联系管理员' : ''
      sheet.showModal()
      selection(lot, homes.wallet?.level ?? 1)
      cancel.focus({ preventScroll: true })
      return true
    },
  }
}
