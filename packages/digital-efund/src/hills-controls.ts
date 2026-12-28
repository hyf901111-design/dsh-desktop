import { homeLevels } from '../../../src/shared/town-points'
import { townPages, type Resident, type TownHomes } from './resident'
import { address, addressRange, districtOf, outerLot, outerPage } from '../tools/home-lots.mjs'

import { coin, shop, shield, back, search, chevron, home, map, book, check, plus, minus } from './town-glyphs'

// Treat “外圈4号”, “外圈 04” and a copied door label alike. Street
// numbers remain disjoint from the outer catalogue's internal lot IDs.
function matchesLot(lot: number, text: string) {
  const query = text
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/(?:号地块|号|地块)$/, '')
    .replace(/^外圈([1-9])$/, '外圈0$1')
  return address(lot).replace(/\s+/g, '').includes(query) || !!outerLot(lot)?.landmark.includes(query)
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
    guard: () => void
  },
) {
  modal.innerHTML = `
    <div class="hill-canvas"></div>
    <div class="hill-pins"></div>
    <button type="button" id="hills-market-pin" class="hill-glass" hidden aria-haspopup="dialog">${shop}建材市场</button>
    <button type="button" id="hills-guard-pin" class="hill-glass" hidden>${shield}问保安</button>
    <div class="hill-nav">
      <button type="button" id="hills-return" class="hill-glass">${back}<span>返回小镇</span></button>
      <div id="hills-owner" class="hill-glass" hidden></div>
      <div class="hill-tools hill-glass" hidden>
        <button data-menu="org" type="button" hidden aria-label="切换组织"><span></span>${chevron}</button>
        <button data-menu="area" type="button" hidden aria-label="切换门牌范围"><span></span>${chevron}</button>
        <button data-market type="button" hidden aria-label="建材市场" aria-haspopup="dialog" title="建材市场">${coin}<span></span></button>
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
      <button type="button" title="回到社区中心" aria-label="回到社区中心">${map}</button>
      <button type="button" title="缩小" aria-label="缩小">${minus}</button>
    </div>
    <button type="button" id="hills-study" aria-label="进入书房" disabled hidden>
      <span class="hill-glass">${book}书房</span>
    </button>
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
  const gate = find('#hills-guard-pin')
  gate.onclick = actions.guard
  const stall = find('#hills-market-pin')
  market.onclick = stall.onclick = actions.market
  const org = find('[data-menu=org]')
  const area = find('[data-menu=area]')
  const picker = find<HTMLDivElement>('#hills-picker')
  const input = find<HTMLInputElement>('#hills-picker input')
  const rows = find<HTMLDivElement>('#hills-picker div')
  const zoom = find<HTMLDivElement>('.hill-zoom')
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
  const hasPark = (data: TownHomes) =>
    page === outerPage || data.homes.some((r) => outerLot(r.lot)) || data.vacantLots?.some((lot) => outerLot(lot))
  function renderPicker() {
    rows.replaceChildren()
    if (!menu || !homes) return
    const choices = document.createDocumentFragment()
    function option(name: string, perform: () => void, marked = false, no = '') {
      const el = document.createElement('button')
      el.type = 'button'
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
      if (hasPark(homes)) option(addressRange(outerPage), () => actions.area(outerPage), page === outerPage)
      const count = townPages(homes)
      if (count === 1) option('社区街道', () => actions.area(0), page === 0, addressRange(0))
      else for (let i = 0; i < count; i++) option(addressRange(i), () => actions.area(i), i === page)
    }
    if (menu === 'org')
      for (const group of homes.organizations)
        option(group.name, () => actions.org(group.id), group.id === homes.organization?.id)
    if (menu === 'lot') {
      const q = input.value.trim()
      const lots = [...(homes.vacantLots ?? [])]
      const rank = (lot: number) => (districtOf(lot) === page ? 0 : outerLot(lot) ? 1 : 2)
      for (const lot of lots.sort((a, b) => rank(a) - rank(b))) {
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
      if (input.hidden) rows.querySelector('button')?.focus({ preventScroll: true })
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
    gate,
    study,
    clearPicker,
    message(text = '', again?: () => void) {
      note.hidden = !text
      note.querySelector('span')!.textContent = text
      retry.hidden = !again
      retry.onclick = again ?? null
    },
    show(next?: TownHomes, index = 0, resident?: Resident, ready = false, reading = false, asking = false) {
      clearPicker()
      homes = next
      page = index
      const self = next?.homes.find((r) => r.mine)
      const count = townPages(next)
      tools.hidden = asking || !!resident || !next
      market.hidden = !next
      market.querySelector('span')!.textContent = next?.wallet
        ? next.wallet.balance.toLocaleString('zh-CN')
        : '建材市场'
      market.title = next?.wallet ? '建材市场 · ' + next.wallet.balance + ' 积分' : '建材市场'
      gate.hidden = asking || !!resident || !ready || !next
      stall.hidden = asking || !!resident || !ready || !next
      zoom.hidden = asking || !!resident || !next
      pins.hidden = asking || !!resident
      org.hidden = !next || next.organizations.length <= 1
      org.querySelector('span')!.textContent = next?.organization?.name ?? ''
      org.title = next?.organization?.name ?? ''
      area.hidden = count <= 1 && !(next && hasPark(next))
      area.querySelector('span')!.textContent = index === 0 && count === 1 ? '社区街道' : addressRange(index)
      const overview = index === outerPage ? '查看外圈全景' : '回到社区中心'
      reset!.title = overview
      reset!.setAttribute('aria-label', overview)
      build.hidden = !!self || !next?.vacantLots?.length
      mine.hidden = !self
      mine.onclick = self ? () => actions.visit(self) : null
      owner.hidden = !resident || reading
      owner.textContent = resident
        ? resident.owner + '的家' + (resident.level ? ' · ' + homeLevels[resident.level - 1]!.name : '')
        : ''
      leave.hidden = reading
      leave.querySelector('span')!.textContent =
        resident && index === outerPage ? '返回外圈' : resident || asking ? '返回社区' : '返回小镇'
      study.hidden = study.disabled = reading || !ready || !resident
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
