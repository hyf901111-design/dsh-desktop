import { dailyUploads, uploadPoints, homeLevels, type HomeLevel } from '../../../src/shared/town-points'
import type { Resident, TownHomes } from './resident'
import { homeDesign, floorArea } from './home-design'
import { displayModels } from './hills-models'
import { coin, close, rotate } from './town-glyphs'
import styles from './hills-market.css?raw'

const names = ['一', '二', '三']
type Callbacks = {
  upgrade: (level: HomeLevel) => Promise<boolean>
  visit: (resident?: Resident) => void
  dismiss: () => void
}

export function createMarket(signal: AbortSignal, actions: Callbacks) {
  const modal = document.createElement('dialog')
  modal.id = 'hills-market'
  modal.setAttribute('aria-labelledby', 'hills-market-title')
  const style = document.createElement('style')
  style.textContent = styles
  document.head.append(style)
  modal.innerHTML = `
    <header>
      <h2 id="hills-market-title">建材市场</h2>
      <div class="hm-balance" title="我的社区积分">${coin}<strong></strong> 积分</div>
      <button type="button" class="hm-close" title="关闭" aria-label="关闭建材市场">${close}</button>
    </header>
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
      <div class="hm-rotate">${rotate} 拖动旋转</div>
    </section>
    <footer>
      <div class="hm-info">
        <div class="hm-result" role="status"></div>
        <div class="hm-rule"></div>
      </div>
      <div class="hm-actions">
        <button type="button" id="hills-go-home">回家看看</button>
        <button type="button" id="hills-upgrade" disabled></button>
      </div>
    </footer>`
  document.body.append(modal)
  const button = (q: string) => modal.querySelector<HTMLButtonElement>(q)!
  const text = (q: string, v: string) => {
    modal.querySelector(q)!.textContent = v
  }
  const upgrade = button('#hills-upgrade')
  const visit = button('#hills-go-home')
  const turntable = modal.querySelector<HTMLElement>('.hm-turntable')!
  let owner: Resident | undefined, homes: TownHomes | undefined
  let clearModels: (() => void) | undefined
  let series = '',
    busy = false,
    change = 0
  let message = ''
  function closeMarket() {
    change++
    if (modal.open) {
      modal.close()
      queueMicrotask(actions.dismiss)
    }
    series = message = ''
    homes = owner = undefined
    clearModels?.()
    clearModels = undefined
    turntable.replaceChildren()
    busy = false
    text('.hm-balance strong', '')
    text('.hm-result', '')
    text('.hm-rule', '')
    delete upgrade.dataset.level
    upgrade.disabled = true
  }
  function preview() {
    const id = owner?.id ?? 'preview'
    const blueprint = owner?.blueprint ?? owner?.lot ?? 1
    const key = JSON.stringify([id, blueprint])
    if (key === series) return
    series = key
    const designs = homeLevels.map(({ level }) => homeDesign(id, blueprint, level))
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
  function update(data?: TownHomes) {
    if (!modal.open || !data) return
    homes = data
    const nextOwner = homes.homes.find((h) => h.mine)
    if (owner?.id && nextOwner?.id !== owner.id) return closeMarket()
    owner = nextOwner
    preview()
    const wallet = homes.wallet
    const level = wallet?.level ?? owner?.level
    const next = level && level < 3 ? homeLevels[Number(level)] : undefined
    const gap = Math.max(0, (next?.cost ?? 0) - (wallet?.balance ?? 0))
    text('.hm-balance strong', wallet?.balance.toLocaleString('zh-CN') ?? '—')
    for (const el of modal.querySelectorAll<HTMLElement>('[data-rank]')) {
      const rank = Number(el.dataset.rank)
      el.toggleAttribute('data-current', !!owner && rank === level)
      el.toggleAttribute('data-built', !!owner && !!level && rank <= level)
    }
    visit.hidden = busy || (owner ? !message && !!next : !homes.vacantLots?.length)
    visit.textContent = owner ? '回家看看' : '选地建房'
    upgrade.hidden = !next || !owner || !wallet
    upgrade.disabled = busy || gap > 0 || upgrade.hidden
    if (next && owner && wallet) {
      upgrade.dataset.level = String(next.level)
      upgrade.textContent = busy ? '升级中…' : next.cost + ' 积分升级至' + names[next.level - 1] + '级'
    } else delete upgrade.dataset.level
    const docs = Math.ceil(gap / uploadPoints)
    const quota = dailyUploads - (wallet?.today ?? 0)
    const tip = !wallet
      ? '暂时无法读取积分'
      : !owner
        ? homes.vacantLots?.length
          ? '在住宅用地选择空地，免费建房'
          : '请先创建并同步数字分身'
        : !next
          ? '山景别墅已是最高等级'
          : !gap
            ? '可以升级为' + next.name
            : quota === 0
              ? '今日积分已领满，明天再来吧'
              : '再上传 ' + docs + ' 份新文档可升级为' + next.name
    text('.hm-result', busy ? '正在升级住宅…' : message || tip)
    text(
      '.hm-rule',
      '知识库上传新文档每份 +' +
        uploadPoints +
        ' 积分，同一内容只计一次' +
        (wallet ? ' · 今日 ' + wallet.today + '/' + dailyUploads + ' 份' : ''),
    )
    modal.toggleAttribute('data-busy', busy)
  }
  visit.onclick = () => {
    if (busy || visit.hidden) return
    const person = owner
    closeMarket()
    actions.visit(person)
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
  button('.hm-close').onclick = closeMarket
  modal.oncancel = (e) => {
    e.preventDefault()
    closeMarket()
  }
  modal.onkeydown = (e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    e.preventDefault()
    if (!e.repeat) closeMarket()
  }
  modal.onclick = (e) => {
    if (e.target !== modal) return
    const b = modal.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeMarket()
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
    open(data: TownHomes) {
      if (modal.open || signal.aborted) return
      modal.showModal()
      update(data)
    },
    update,
    close: closeMarket,
    get active() {
      return modal.open
    },
  }
}
