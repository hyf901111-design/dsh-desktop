import { homeLevels } from '../../../src/shared/town-points'
import type { Resident, TownHomes } from './resident'
import { address, addressRange, districtCount, districtOf } from '../tools/home-lots.mjs'

export const icon = (d: string) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true"><path d="' +
  d +
  '"/></svg>'
export const coin =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#d58824"/><circle cx="12" cy="11" r="10" stroke="#ffe2a0" stroke-width="1.75" fill="#f7bd4a"/><path d="M12 3.8Q13.2 10 19.5 11Q13 12 12 18.6Q10.8 12 4.5 11Q10.7 10 12 3.8" fill="#fff8d2"/></svg>'
const shop = icon(
  'M3 10v11h18V10M2 9l2.4-6h15.2L22 9a3.4 3.4 0 0 1-6.66 0 3.35 3.35 0 0 1-6.68 0A3.4 3.4 0 0 1 2 9ZM9 21v-6h6v6',
)
export const shield = icon(
  'M12 2c3 2 6 2.9 8 3.4V11c0 5.3-4 9.1-8 11-4-1.9-8-5.7-8-11V5.4C6 4.9 9 4 12 2ZM12 7.5l1.1 2.6 2.8.3-2.1 1.8.6 2.7-2.4-1.5-2.4 1.5.6-2.7-2.1-1.8 2.8-.3Z',
)
const back = icon('m10 5-7 7 7 7M4 12h16')
const search = icon('M17 10.5a6.8 6.8 0 1 1-13.6 0 6.8 6.8 0 0 1 13.6 0ZM15.2 15.5l5.8 5.7')
const chevron = icon('m6 9 6 6 6-6')
const home = icon('m2 11 10-8.3L22 11M5 10v10h5v-6h4v6h5V10')
const map = icon('m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16M15 5v16')
const book = icon('M12 6C8 3 5 3 2 4v14q5-1 10 2 5-3 10-2V4q-5-1-10 2Zm0 0v14')
const check = icon('m5 12 4 5L20 6')
const plus = icon('M5 12h14M12 5v14')
const minus = icon('M5 12h14')

type Menu = 'lookup' | 'org' | 'area'
export function hillControls(
  modal: HTMLDialogElement,
  actions: {
    back: () => void
    org: (org: string) => void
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
    <button type="button" id="hills-guard-pin" class="hill-glass" hidden aria-controls="hills-guard">${shield}问保安</button>
    <div class="hill-nav">
      <button type="button" id="hills-return" class="hill-glass">${back}<span>返回小镇</span></button>
      <div id="hills-owner" class="hill-glass" hidden></div>
      <div class="hill-tools hill-glass" hidden>
        <button data-menu="org" type="button" hidden aria-label="切换组织"><span></span>${chevron}</button>
        <button data-menu="area" type="button" hidden aria-label="切换门牌范围"><span></span>${chevron}</button>
        <button data-market type="button" hidden aria-label="建材市场" aria-haspopup="dialog" title="建材市场">${coin}<span></span></button>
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
    }
    if (menu === 'area')
      for (let i = 0; i < districtCount(homes.homes); i++) option(addressRange(i), () => actions.area(i), i === page)
    if (menu === 'org')
      for (const group of homes.organizations)
        option(group.name, () => actions.org(group.id), group.id === homes.organization?.id)
    if (menu === 'lookup') {
      const q = input.value.trim().toLocaleLowerCase()
      for (const resident of homes.homes) {
        const no = address(resident.lot)
        if (!no.includes(q) && !resident.owner.toLocaleLowerCase().includes(q)) continue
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
    if (e.key === 'Enter') rows.querySelector('button')?.click()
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
      input.hidden = menu !== 'lookup'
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
      const count = districtCount(next?.homes ?? [])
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
      area.hidden = count <= 1
      area.querySelector('span')!.textContent = addressRange(index)
      mine.hidden = !self
      mine.onclick = self ? () => actions.visit(self) : null
      owner.hidden = !resident || reading
      owner.textContent = resident
        ? resident.owner + '的家' + (resident.level ? ' · ' + homeLevels[resident.level - 1]!.name : '')
        : ''
      leave.hidden = reading
      leave.querySelector('span')!.textContent = resident || asking ? '返回社区' : '返回小镇'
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
