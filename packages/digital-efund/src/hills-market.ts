import { dailyUploads, uploadPoints, homeLevels, type HomeLevel } from '../../../src/shared/town-points'
import { decorCatalog, itemPrice, selectedItem, type HomeItem } from '../../../src/shared/town-decor'
import type { Resident, TownHomes } from './resident'
import type { Surfaces } from './surfaces'
import { homeDesign, floorArea } from './home-design'
import { displayModels } from './hills-models'
import type { MarketTrip } from './market-flight'
import { counters, type Counter } from './hills-hall'
import { showHall, showroom } from './hills-showroom'
import { coin, close, rotate, back, home } from './town-glyphs'
import styles from './hills-market.css?raw'

const names = ['一', '二', '三']
const categories: Record<Counter, string> = {
  yard: '庭院',
  style: '建筑',
  roof: '屋顶',
  room: '软装',
  expand: '扩建',
  furniture: '家具',
}
type Callbacks = {
  trip: MarketTrip
  returnLabel: () => string
  canVisit: () => boolean
  upgrade: (level: HomeLevel) => Promise<boolean>
  decorate: (item: HomeItem, price: number, version: number, lot: number) => Promise<boolean>
  visit: (resident?: Resident, arrange?: boolean) => void
  surfaces: () => Surfaces | undefined
  night: () => boolean
  dismiss: () => void
}

export function createMarket(signal: AbortSignal, actions: Callbacks) {
  const modal = document.createElement('dialog')
  modal.id = 'hills-market'
  const style = document.createElement('style')
  style.textContent = styles
  document.head.append(style)
  modal.innerHTML = `
    <header>
      <button type="button" class="hm-back">${back}<span></span></button>
      <div class="hm-categories" role="group" aria-label="商品分类" hidden></div>
      <div class="hm-balance" title="我的社区积分">${coin}<strong></strong> 积分</div>
      <button type="button" class="hm-close" title="关闭市场" aria-label="关闭市场">${close}</button>
    </header>
    <section class="hm-hall" aria-label="市场大厅"></section>
    <section class="hm-display" hidden>
      <div class="hm-desk">
        <div class="hm-rotate">${rotate}</div>
        <div class="hm-caption"></div>
      </div>
      <div class="hm-options" role="group" aria-label="挑选商品"></div>
    </section>
    <section class="hm-models" aria-label="住宅等级对比">
      <div class="hm-labels">
        ${homeLevels.map(({ level }) => `<div data-rank="${level}"><span>${names[level - 1]}级</span><small>当前</small></div>`).join('')}
      </div>
      <div class="hm-turntable"></div>
      <div class="hm-spec">
        ${homeLevels
          .map(
            ({ level, name, cost }) => `
          <div data-rank="${level}">
            <strong>${name}</strong>
            <span class="hm-area"></span>
            <small>${cost ? cost + ' 积分' : '初始住宅'}</small>
          </div>`,
          )
          .join('')}
      </div>
      <div class="hm-rotate">${rotate}</div>
    </section>
    <footer>
      <div class="hm-result" role="status"></div>
      <div class="hm-actions">
        <button type="button" id="hills-go-home">${home}<span></span></button>
        <button type="button" id="hills-upgrade" hidden disabled></button>
        <button type="button" id="hills-decorate" hidden disabled></button>
      </div>
    </footer>`
  document.body.append(modal)
  const get = <E extends HTMLElement = HTMLElement>(q: string) => modal.querySelector<E>(q)!
  const text = (q: string, v: string) => {
    get(q).textContent = v
  }
  const upgrade = get<HTMLButtonElement>('#hills-upgrade')
  const buy = get<HTMLButtonElement>('#hills-decorate')
  const visit = get<HTMLButtonElement>('#hills-go-home')
  const leave = get<HTMLButtonElement>('.hm-back')
  const nav = get('.hm-categories')
  const tabs = counters.map(({ id, name }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.category = id
    button.textContent = categories[id]
    button.title = name
    button.setAttribute('aria-label', name)
    button.onclick = () => {
      if (zone !== id) openZone(id)
    }
    nav.append(button)
    return { id, button }
  })
  const hall = get('.hm-hall'),
    display = get('.hm-display'),
    compare = get('.hm-models')
  const choices = get('.hm-options'),
    turntable = get('.hm-turntable')
  let owner: Resident | undefined, homes: TownHomes | undefined
  let gallery: ReturnType<typeof showHall> | undefined,
    clearModels: (() => void) | undefined,
    booth: ReturnType<typeof showroom> | undefined
  let zone: Counter | undefined, selected: HomeItem | undefined
  let series = '',
    busy = false,
    change = 0,
    message = '',
    dark = false
  const options = new Map<HomeItem, HTMLButtonElement>()

  function release(closing = false) {
    if (closing || dark !== actions.night()) {
      gallery?.dispose()
      gallery = undefined
    }
    clearModels?.()
    clearModels = undefined
    booth?.reset()
    if (closing) {
      booth?.dispose()
      booth = undefined
    }
    turntable.replaceChildren()
    choices.replaceChildren()
    options.clear()
    selected = undefined
    series = message = ''
    modal.removeAttribute('data-static')
    delete upgrade.dataset.level
    for (const k of ['org', 'lot', 'sku', 'price', 'version']) delete buy.dataset[k]
    upgrade.disabled = buy.disabled = true
    upgrade.hidden = buy.hidden = true
  }
  function closeMarket(dismiss = true) {
    change++
    if (modal.open) {
      modal.close()
      if (dismiss) queueMicrotask(actions.dismiss)
    }
    release(true)
    homes = owner = zone = undefined
    busy = false
    text('.hm-balance strong', '')
    text('.hm-result', '')
  }
  function retreat() {
    if (!modal.open || busy) return
    if (zone || !gallery) closeMarket()
    else gallery.retreat(closeMarket)
  }
  function openZone(id?: Counter, arriving = false) {
    if (busy || !modal.open || (id && (!homes || hall.inert))) return
    const previous = zone
    const surfaces = actions.surfaces()
    if (!surfaces) return closeMarket()
    release()
    zone = id
    modal.dataset.zone = id ?? 'hall'
    hall.hidden = !!id
    compare.hidden = id !== 'expand'
    display.hidden = !id || id === 'expand'
    if (hall.hidden) gallery?.park()
    if (display.hidden) booth?.park()
    leave.disabled = false
    modal.scrollTop = 0
    leave.title = id ? '返回市场' : actions.returnLabel()
    leave.setAttribute('aria-label', leave.title)
    text('.hm-back span', id ? '' : leave.title)
    modal.setAttribute('aria-label', counters.find((c) => c.id === id)?.name ?? '市场')
    nav.hidden = !id
    get('.hm-close').hidden = !id
    // Reuse the same home action in the hall and at checkout.
    if (!id) get('header').append(visit)
    else if (!previous) get('.hm-actions').prepend(visit)
    if (!id) {
      dark = actions.night()
      gallery ??= showHall(hall, surfaces, dark, openZone, actions.trip, arriving)
    } else if (id !== 'expand') {
      booth ??= showroom(get('.hm-desk'), surfaces)
      for (const item of decorCatalog) {
        if (item.slot !== id) continue
        const button = document.createElement('button')
        button.type = 'button'
        button.dataset.sku = item.sku
        button.innerHTML = '<i></i><b></b><small></small>'
        button.title = item.hint
        button.querySelector('i')!.style.backgroundColor = item.color
        button.querySelector('b')!.textContent = item.name
        button.onclick = () => {
          if (busy || !homes || !modal.open || selected === item) return
          selected = item
          message = ''
          update(homes)
        }
        choices.append(button)
        options.set(item, button)
        if (!selected || equipped(item)) selected = item
      }
    }
    update(homes)
    if (id) get('.hm-categories [aria-pressed="true"]').focus({ preventScroll: true })
    else if (previous) get('[data-counter="' + previous + '"]').focus({ preventScroll: true })
  }
  function equipped(item: HomeItem) {
    return (
      !!owner &&
      (item.slot === 'furniture'
        ? !!homes?.closet?.owned.includes(item.sku)
        : selectedItem(owner.look, item.slot) === item.sku)
    )
  }
  function preview() {
    const id = owner?.id ?? 'preview'
    const blueprint = owner?.blueprint ?? owner?.lot ?? 1
    const key = JSON.stringify([id, blueprint, owner?.look])
    if (key === series) return
    series = key
    const designs = homeLevels.map(({ level }) => homeDesign(id, blueprint, level, owner?.look))
    for (const d of designs) text('[data-rank="' + d.level + '"] .hm-area', floorArea(d) + ' m²')
    clearModels?.()
    clearModels = undefined
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-label', '三档住宅模型，可拖动或按左右键旋转')
    canvas.tabIndex = 0
    turntable.replaceChildren(canvas)
    try {
      clearModels = displayModels(canvas, designs)
      modal.removeAttribute('data-static')
    } catch (error) {
      modal.setAttribute('data-static', '')
      turntable.replaceChildren()
      console.warn('暂时无法显示住宅模型', error)
    }
  }
  function levels(data: TownHomes) {
    preview()
    const wallet = data.wallet
    const level = wallet?.level ?? owner?.level
    const next = level && level < 3 ? homeLevels[Number(level)] : undefined
    const gap = Math.max(0, (next?.cost ?? 0) - (wallet?.balance ?? 0))
    for (const el of modal.querySelectorAll<HTMLElement>('[data-rank]')) {
      const rank = Number(el.dataset.rank)
      el.toggleAttribute('data-current', !!owner && rank === level)
      el.toggleAttribute('data-built', !!owner && !!level && rank <= level)
    }
    upgrade.hidden = !next || !owner || !wallet
    upgrade.disabled = busy || gap > 0 || upgrade.hidden
    if (next && owner && wallet) {
      upgrade.dataset.level = String(next.level)
      upgrade.textContent = busy ? '升级中…' : '升级至' + names[next.level - 1] + '级 · ' + next.cost + ' 积分'
    } else delete upgrade.dataset.level
    if (!owner) return ''
    if (!wallet) return '暂时无法读取积分'
    return gap ? '还差 ' + gap + ' 积分' : ''
  }
  function product(data: TownHomes, item: HomeItem) {
    const { closet, wallet, organization } = data
    const furniture = item.slot === 'furniture'
    const current = equipped(item)
    const price = itemPrice(item, closet ?? { version: 0, owned: [] })
    const enough = !!wallet && wallet.balance >= price
    for (const [entry, b] of options) {
      const cost = itemPrice(entry, closet ?? { version: 0, owned: [] })
      b.setAttribute('aria-pressed', String(entry === item))
      b.disabled = busy
      b.querySelector('small')!.textContent = equipped(entry)
        ? furniture
          ? '已解锁'
          : '使用中'
        : cost
          ? cost + ' 积分'
          : entry.cost && (closet?.owned.includes(entry.sku) || closet?.starter === entry.sku)
            ? '已拥有'
            : '免费'
    }
    text('.hm-caption', item.hint)
    booth?.show(owner, item)
    buy.hidden = !owner || !closet || !wallet || current
    buy.disabled = busy || buy.hidden || !enough
    if (organization) buy.dataset.org = organization.id
    else delete buy.dataset.org
    if (closet && owner)
      Object.assign(buy.dataset, {
        lot: String(owner.lot),
        sku: item.sku,
        price: String(price),
        version: String(closet.version),
      })
    buy.textContent = busy ? '处理中…' : price ? (furniture ? '解锁' : '购买并使用') + ' · ' + price + ' 积分' : '免费使用'
    if (!owner) return ''
    if (!closet || !wallet) return '暂时无法读取已购商品'
    if (!enough) return '还差 ' + (price - wallet.balance) + ' 积分'
    return item.slot === 'style' && !closet.starter ? '首款免费' : ''
  }
  function update(data?: TownHomes) {
    if (!modal.open || !data) return
    const next = data.homes.find((h) => h.mine)
    if (owner && (owner.id !== next?.id || owner.lot !== next.lot)) return closeMarket()
    owner = next
    homes = data
    gallery?.viewer(data.viewer ?? owner)
    const { wallet } = data
    text('.hm-balance strong', wallet?.balance.toLocaleString('zh-CN') ?? '—')
    get('.hm-balance').title = wallet
      ? `知识库上传新文档每份 +${uploadPoints} 积分，同一内容只计一次 · 今日 ${wallet.today}/${dailyUploads} 份`
      : '我的社区积分'
    modal.toggleAttribute('data-busy', busy)
    leave.disabled = busy
    for (const { id, button } of tabs) {
      button.disabled = busy
      button.setAttribute('aria-pressed', String(id === zone))
    }
    visit.hidden = !actions.canVisit() || (!owner && !data.vacantLots?.length)
    visit.disabled = busy
    modal.toggleAttribute('data-owner', !!owner)
    text('#hills-go-home span', !owner ? '选地建房' : zone === 'furniture' ? '回家布置' : '回家')
    const result = zone === 'expand' ? levels(data) : selected ? product(data, selected) : ''
    text('.hm-result', busy ? '' : message || result)
  }
  visit.onclick = () => {
    if (busy || visit.hidden) return
    const person = owner,
      arrange = zone === 'furniture'
    closeMarket()
    actions.visit(person, arrange)
  }
  buy.onclick = async (e) => {
    if (
      !e.isTrusted ||
      e.detail > 1 ||
      !modal.open ||
      busy ||
      buy.disabled ||
      buy.hidden ||
      !homes?.closet ||
      !homes.wallet ||
      !selected ||
      !owner ||
      equipped(selected)
    )
      return
    const item = selected
    const price = itemPrice(item, homes.closet)
    if (price !== Number(buy.dataset.price) || price > homes.wallet.balance || item.sku !== buy.dataset.sku) return
    const order = ++change
    busy = true
    message = ''
    const pending = actions.decorate(item, price, homes.closet.version, owner.lot)
    update(homes)
    const ok = await pending.catch(() => false)
    if (!modal.open || order !== change) return
    busy = false
    message =
      ok || equipped(item)
        ? item.slot === 'furniture'
          ? '已解锁' + item.name
          : '已换用' + item.name
        : '未确认本次变更，请核对积分和已有款式'
    update(homes)
    if (!visit.hidden && buy.hidden) visit.focus({ preventScroll: true })
  }
  upgrade.onclick = async (e) => {
    if (!e.isTrusted || busy || upgrade.disabled || !owner || !homes?.wallet || !modal.open || e.detail > 1) return
    const next = homeLevels[Number(homes.wallet.level)]
    if (!next || next.level !== Number(upgrade.dataset.level) || next.cost > homes.wallet.balance) return
    const order = ++change
    busy = true
    message = ''
    // The outgoing native command must still belong to the original trusted click.
    const pending = actions.upgrade(next.level)
    update(homes)
    const ok = await pending.catch(() => false)
    if (!modal.open || order !== change) return
    busy = false
    message = ok || homes?.wallet?.level === next.level ? '已升级为' + next.name : '升级未完成，请核对积分后再试'
    update(homes)
    if (!visit.hidden) visit.focus({ preventScroll: true })
  }
  leave.onclick = () => (zone ? openZone() : retreat())
  get('.hm-close').onclick = retreat
  modal.oncancel = (e) => {
    e.preventDefault()
    retreat()
  }
  modal.onkeydown = (e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    e.preventDefault()
    if (!e.repeat) retreat()
  }
  signal.addEventListener(
    'abort',
    () => {
      closeMarket()
      modal.remove()
      style.remove()
    },
    { once: true },
  )
  return {
    open(data?: TownHomes) {
      if (modal.open || signal.aborted) return
      modal.setAttribute('aria-label', '市场')
      homes = data
      owner = data?.homes.find((h) => h.mine)
      if (!data) {
        leave.disabled = false
        visit.hidden = true
        upgrade.hidden = buy.hidden = true
        text('.hm-balance strong', '—')
        text('.hm-result', '正在读取积分…')
      }
      modal.showModal()
      openZone(undefined, true)
    },
    lobby() {
      if (zone && !busy) openZone()
    },
    theme() {
      if (modal.open && !zone && dark !== actions.night()) openZone()
    },
    update,
    close: () => closeMarket(false),
    get active() {
      return modal.open
    },
  }
}
