import type { Resident, TownHomes } from './resident'
import { address, districtCount, districtOf } from '../tools/home-lots.mjs'

const icon = (d: string) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true"><path d="' +
  d +
  '"/></svg>'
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
  },
) {
  modal.innerHTML = `
    <div class="hill-canvas"></div>
    <div class="hill-pins"></div>
    <div class="hill-nav">
      <button type="button" id="hills-return" class="hill-glass">${back}<span>返回小镇</span></button>
      <div id="hills-owner" class="hill-glass" hidden></div>
      <div class="hill-tools hill-glass" hidden>
        <button data-menu="org" type="button" hidden aria-label="切换组织"><span></span>${chevron}</button>
        <button data-menu="area" type="button" hidden aria-label="切换街区"><span></span>${chevron}</button>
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
      for (let i = 0; i < districtCount(homes.homes); i++)
        option('第 ' + (i + 1) + ' 街区', () => actions.area(i), i === page)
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
    study,
    clearPicker,
    message(text = '', again?: () => void) {
      note.hidden = !text
      note.querySelector('span')!.textContent = text
      retry.hidden = !again
      retry.onclick = again ?? null
    },
    show(next?: TownHomes, index = 0, resident?: Resident, ready = false, reading = false) {
      clearPicker()
      homes = next
      page = index
      const self = next?.homes.find((r) => r.mine)
      const count = districtCount(next?.homes ?? [])
      tools.hidden = !!resident || !next || (!next.homes.length && next.organizations.length <= 1)
      zoom.hidden = !!resident || !next
      pins.hidden = !!resident
      org.hidden = !next || next.organizations.length <= 1
      org.querySelector('span')!.textContent = next?.organization?.name ?? ''
      org.title = next?.organization?.name ?? ''
      area.hidden = count <= 1
      area.querySelector('span')!.textContent = '第 ' + (index + 1) + ' 街区'
      mine.hidden = !self
      mine.onclick = self ? () => actions.visit(self) : null
      owner.hidden = !resident || reading
      owner.textContent = resident ? resident.owner + '的家' : ''
      leave.hidden = reading
      leave.querySelector('span')!.textContent = resident ? '返回社区' : '返回小镇'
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
