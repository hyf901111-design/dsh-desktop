import { homeLevels, readWallet } from '../../../src/shared/town-points'
import { pointsHint } from './town-points-hint'
import { townPages, type Resident, type TownHomes } from './resident'
import { address, addressRange, districtOf, outerLot, outerLots, areaName } from '../tools/home-lots.mjs'

import { trophy, sofa, coin, shop, back, search, chevron, home, map, book, check, plus, minus } from './town-glyphs'

// Treat “外圈4号”, “外圈 04” and a copied door label alike. Street
// numbers remain disjoint from the outer catalogue's internal lot IDs.
function matchesLot(lot: number, text: string) {
  const query = text
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/(?:号地块|号|地块)$/, '')

  const area = outerLot(lot)
  if (!area) return address(lot).includes(query) || areaName(districtOf(lot)).includes(query)
  if (/^(外圈|住宅用地)/.test(query)) return Math.abs(area.page) === Number(query.replace(/^(外圈|住宅用地)/, ''))
  return address(lot).includes(query) || area.landmark.includes(query)
}

type Menu = 'lot' | 'lookup' | 'org' | 'area'
export function hillControls(
  modal: HTMLDialogElement,
  actions: {
    back: () => void
    org: (org: string) => void
    choose: (lot: number) => void
    area: (index: number) => void
    visit: (r: Resident) => void
    zoom: (factor: number) => void
    overview: () => void
    market: () => void
  },
) {
  const pinned = document.documentElement.hasAttribute('data-town-points')
  modal.innerHTML = `
    <div class="hill-canvas"></div>
    <div class="hill-pins"></div>
    <span id="hills-market-pin" class="hill-glass" hidden aria-hidden="true">${shop}市场</span>
    <div class="hill-nav">
      <button type="button" id="hills-return" class="hill-glass">${back}<span>返回小镇</span></button>
      <div id="hills-owner" class="hill-glass" hidden></div>
      <button type="button" class="hill-glass" id="hills-arrange" aria-haspopup="dialog" hidden>${sofa}布置房间</button>
      <div class="hill-tools hill-glass" hidden>
        <button data-menu="org" type="button" hidden aria-label="切换组织"><span></span>${chevron}</button>
        <button data-menu="area" type="button" hidden aria-label="切换住宅用地"><span></span>${chevron}</button>
        <button data-market type="button" hidden aria-label="市场" aria-haspopup="dialog">${pinned ? shop : coin}<span></span></button>
        <button data-menu="lot" type="button" hidden aria-label="选地建房" title="选地建房">${home}<span>选地建房</span></button>
        <button data-mine type="button" hidden aria-label="我的家" title="我的家">${home}<span>我的家</span></button>
        <button data-menu="lookup" type="button" title="查找住户" aria-label="查找住户">${search}</button>
      </div>
    </div>
    <div id="hills-picker" class="hill-glass" hidden>
      <input type="search" aria-label="搜索姓名或门牌号" placeholder="姓名或门牌号" spellcheck="false" autocomplete="off">
      <div role="group"></div>
    </div>
    <div class="hill-zoom hill-glass" hidden>
      <button type="button" title="放大" aria-label="放大">${plus}</button>
      <button type="button" title="查看住宅全景" aria-label="查看住宅全景">${map}</button>
      <button type="button" title="缩小" aria-label="缩小">${minus}</button>
    </div>
    <button type="button" id="hills-study" aria-label="进入书房" disabled hidden>
      <span class="hill-glass">${book}书房</span>
    </button>
    <button type="button" id="hills-awards" aria-haspopup="dialog" hidden><span class="hill-glass">${trophy}荣誉柜</span></button>
    <div class="hill-note hill-glass" role="status" hidden><span></span><button type="button" hidden>重试</button></div>`
  const find = <E extends HTMLElement = HTMLButtonElement>(key: string) => modal.querySelector<E>(key)!
  const wrapper = find<HTMLDivElement>('.hill-canvas')
  const pins = find<HTMLDivElement>('.hill-pins')
  const leave = find('#hills-return')
  const owner = find<HTMLDivElement>('#hills-owner')
  const tools = find<HTMLDivElement>('.hill-tools')
  const build = find('[data-menu=lot]')
  const mine = find('[data-mine]')
  const market = find('[data-market]')
  const hint = pinned ? undefined : pointsHint(market)
  const stall = find<HTMLSpanElement>('#hills-market-pin')
  market.onclick = actions.market
  const org = find('[data-menu=org]')
  const area = find('[data-menu=area]')
  const picker = find<HTMLDivElement>('#hills-picker')
  const input = find<HTMLInputElement>('#hills-picker input')
  const rows = find<HTMLDivElement>('#hills-picker div')
  const zoom = find<HTMLDivElement>('.hill-zoom')
  const arrange = find('#hills-arrange')
  const awards = find('#hills-awards')
  const study = find('#hills-study')
  const note = find<HTMLDivElement>('.hill-note')
  const retry = find('.hill-note button')
  let menu: Menu | undefined,
    homes: TownHomes | undefined,
    page = 0
  leave.onclick = actions.back
  const [near, reset, far] = zoom.querySelectorAll('button')
  near!.onclick = () => actions.zoom(0.762)
  reset!.onclick = actions.overview
  far!.onclick = () => actions.zoom(1 / 0.762)

  function clearPicker(focus = false) {
    if (!menu) return false
    const node = find('[data-menu="' + menu + '"]')
    node.setAttribute('aria-expanded', 'false')
    menu = undefined
    picker.hidden = true
    rows.replaceChildren()
    input.value = ''
    if (focus && !node.hidden) node.focus({ preventScroll: true })
    return true
  }
  function renderPicker() {
    rows.replaceChildren()
    if (!menu || !homes) return
    const choices = document.createDocumentFragment()
    function option(name: string, perform: () => void, marked = false, no = '') {
      const el = document.createElement('button')
      el.type = 'button'
      if (menu === 'area') el.className = 'hill-area-option'
      const label = document.createElement('span')
      label.textContent = name
      el.append(label)
      if (no) {
        const small = document.createElement('small')
        small.textContent = no
        el.append(small)
      }
      if (marked) {
        el.setAttribute('aria-current', 'true')
        el.insertAdjacentHTML('beforeend', check)
      }
      el.onclick = () => {
        clearPicker()
        perform()
      }
      choices.append(el)
      return el
    }
    if (menu === 'area') {
      for (let i = 0; i < townPages(homes); i++) option(areaName(i), () => actions.area(i), page === i, addressRange(i))
      for (const a of outerLots) option(areaName(a.page), () => actions.area(a.page), page === a.page, a.landmark)
    }
    if (menu === 'org')
      for (const group of homes.organizations)
        option(group.name, () => actions.org(group.id), group.id === homes.organization?.id)
    if (menu === 'lot') {
      const q = input.value.trim()
      const lots = [...(homes.vacantLots ?? [])]
      const rank = (lot: number) => (districtOf(lot) === page ? -1 : Math.abs(districtOf(lot)))
      for (const lot of lots.sort((a, b) => rank(a) - rank(b) || a - b)) {
        if (!matchesLot(lot, q)) continue
        const info = outerLot(lot)?.landmark
        const row = option(address(lot) + ' 号地块', () => actions.choose(lot), false, info)
        if (info) row.className = 'hill-site-option'
      }
      if (!choices.childNodes.length) {
        const empty = document.createElement('p')
        empty.textContent = '没有匹配的空地'
        choices.append(empty)
      }
    }
    if (menu === 'lookup') {
      const q = input.value.trim().toLocaleLowerCase()
      for (const resident of homes.homes) {
        const no = address(resident.lot)
        if (!matchesLot(resident.lot, q) && !resident.owner.toLocaleLowerCase().includes(q)) continue
        option(resident.owner, () => actions.visit(resident), false, no)
      }
      if (!choices.childNodes.length) {
        const empty = document.createElement('p')
        empty.textContent = '没有找到住户'
        choices.append(empty)
      }
    }
    rows.append(choices)
  }
  input.oninput = renderPicker
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) rows.querySelector('button')?.click()
    }
    if (e.key === 'ArrowDown') rows.querySelector('button')?.focus()
  }
  rows.onkeydown = (e) => {
    if (!(e.target instanceof HTMLButtonElement)) return
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = e.key === 'ArrowUp' ? e.target.previousElementSibling : e.target.nextElementSibling
      if (next instanceof HTMLButtonElement) next.focus()
      else if (e.key === 'ArrowUp' && !input.hidden) input.focus()
    }
  }
  for (const node of tools.querySelectorAll<HTMLButtonElement>('[data-menu]')) {
    node.setAttribute('aria-controls', 'hills-picker')
    node.setAttribute('aria-expanded', 'false')
    node.onclick = () => {
      const old = menu
      clearPicker()
      if (old === node.dataset.menu) return
      menu = node.dataset.menu as Menu
      node.setAttribute('aria-expanded', 'true')
      picker.hidden = false
      input.hidden = menu !== 'lookup' && menu !== 'lot'
      input.placeholder = menu === 'lot' ? '地块编号或附近地标' : '姓名或门牌号'
      input.setAttribute('aria-label', menu === 'lot' ? '搜索可建地块' : '搜索姓名或门牌号')
      renderPicker()
      if (input.hidden)
        (rows.querySelector<HTMLButtonElement>('button[aria-current]') ?? rows.querySelector('button'))?.focus()
      else input.focus({ preventScroll: true })
    }
  }
  modal.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('#hills-picker,[data-menu]')) clearPicker()
    },
    true,
  )

  return {
    wrapper,
    leave,
    pins,
    stall,
    study,
    arrange,
    awards,
    clearPicker,
    showLots: () => {
      if (!build.hidden && menu !== 'lot') build.click()
    },
    message(text = '', again?: () => void, action = '重试') {
      note.hidden = !text
      note.querySelector('span')!.textContent = text
      retry.hidden = !again
      retry.textContent = action
      retry.onclick = again ?? null
    },
    show(next?: TownHomes, index = 0, resident?: Resident, ready = false, reading = false, studio?: { total?: number; close?: string }) {
      clearPicker()
      homes = next
      page = index
      const self = next?.homes.find((r) => r.mine)
      tools.hidden = !!resident || !next
      market.hidden = !next
      const wallet = readWallet(next?.wallet)
      market.querySelector('span')!.textContent = hint && wallet ? wallet.balance.toLocaleString('zh-CN') : '市场'
      if (hint) hint.update(wallet)
      else market.title = wallet ? '市场 · ' + wallet.balance + ' 积分' : '市场'
      stall.hidden = !!resident || !ready || !next || !stall.hasAttribute('data-lit')
      zoom.hidden = !!resident || !next
      pins.hidden = !!resident
      org.hidden = !next || next.organizations.length <= 1
      org.querySelector('span')!.textContent = next?.organization?.name ?? ''
      org.title = next?.organization?.name ?? ''
      area.hidden = !next
      const title = areaName(index)
      area.title = title
      area.querySelector('span')!.textContent = title
      area.dataset.short = index < 0 ? title.slice(-2) : '南桥'
      const overview = '查看住宅全景'
      reset!.title = overview
      reset!.setAttribute('aria-label', overview)
      build.hidden = !!self || !next?.vacantLots?.length
      mine.hidden = !self
      mine.onclick = self ? () => actions.visit(self) : null
      owner.hidden = !resident || reading
      owner.textContent = studio && resident
        ? (studio.close || resident.owner + '的工作室' + (studio.total === undefined ? '' : ' · ' + studio.total + ' 位子智能体'))
        : resident
        ? resident.owner + '的家' + (resident.level ? ' · ' + homeLevels[resident.level - 1]!.name : '')
        : ''
      leave.hidden = reading
      leave.querySelector('span')!.textContent = studio ? studio.close ? '返回工作室' : '返回住宅' : resident ? '返回数字社区' : '返回小镇'
      arrange.hidden = !!studio || reading || !ready || !resident?.mine || !next?.closet
      awards.hidden = !!studio || reading || !ready || !resident?.honorWall || !resident.interior?.pieces.some((p) => p.kind === 'cabinet')
      study.hidden = study.disabled = !!studio || reading || !ready || !resident
      if (resident && next && districtOf(resident.lot) === index) {
        if (next.organization) study.dataset.org = next.organization.id
        else delete study.dataset.org
        study.dataset.resident = resident.id
      } else {
        delete study.dataset.org
        delete study.dataset.resident
      }
    },
  }
}
