import { dailyUploads, uploadPoints, type TownWallet } from '../../../src/shared/town-points'
import { coin } from './town-glyphs'
import css from './town-points-hint.css?raw'

let sequence = 0

// The desktop toolbar and the standalone neighbourhood both have a balance
// button. Keep the hint local to its document, above clipped bars and dialogs.
export function pointsHint(button: HTMLButtonElement) {
  const doc = button.ownerDocument
  const win = doc.defaultView!
  const tip = doc.createElement('div')
  tip.id = 'town-points-hint-' + ++sequence
  tip.className = 'town-points-hint'
  tip.popover = 'manual'
  tip.setAttribute('role', 'tooltip')
  tip.dataset.odysseyLocalTooltip = ''
  tip.dataset.uiPreserve = ''
  const style = doc.createElement('style')
  style.textContent = css
  let wallet: TownWallet | undefined
  let active: AbortController | undefined

  function render() {
    const en = doc.documentElement.dataset.odysseyLocale === 'en'
    const amount = wallet ? ' ' + wallet.balance.toLocaleString(en ? 'en-US' : 'zh-CN') : ''
    const label = en ? `Community points${amount}, open Market` : `社区积分${amount}，进入市场`
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label)
    if (!active) return
    tip.innerHTML = `
      <div>${coin}<b>${en ? 'How to earn points' : '如何获取积分'}</b><span></span></div>
      ${en ? `Earn <b>${uploadPoints} points</b> for each new document you upload to the Knowledge Base.
        <p>No need to share. Identical content counts once per account. The daily limit of ${dailyUploads} documents resets at midnight Beijing time.</p>`
        : `在知识库上传新文档，每份得 <b>${uploadPoints} 积分</b>。
        <p>无需公开，同一账号的相同内容只计一次。<br>每天最多计 ${dailyUploads} 份，北京时间零点重置。</p>`}`
    if (wallet) {
      const progress = wallet.today + '/' + dailyUploads
      tip.querySelector('span')!.textContent = en ? 'Today ' + progress : '今日 ' + progress + ' 份'
    }
  }

  function position() {
    const box = button.getBoundingClientRect()
    if (!box.width || !box.height) return hide()
    const center = box.left + box.width / 2
    const left = Math.max(12, Math.min(center - tip.offsetWidth / 2, win.innerWidth - tip.offsetWidth - 12))
    tip.style.left = left + 'px'
    tip.style.top = box.bottom + 10 + 'px'
    tip.style.setProperty('--point-at', center - left + 'px')
  }

  const resize = new win.ResizeObserver(position)
  const locale = new win.MutationObserver(render)
  function hide() {
    if (!active) return
    active.abort()
    active = undefined
    resize.disconnect()
    locale.disconnect()
    button.removeAttribute('aria-describedby')
    tip.remove()
    style.remove()
  }
  function show() {
    if (active || !button.isConnected) return
    active = new win.AbortController()
    const { signal } = active
    render()
    doc.head.append(style)
    const container = button.closest('dialog') ?? doc.body
    container.append(tip)
    button.setAttribute('aria-describedby', tip.id)
    tip.showPopover()
    resize.observe(button)
    locale.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
    win.addEventListener('resize', position, { signal })
    win.addEventListener('blur', hide, { signal })
    doc.addEventListener('visibilitychange', hide, { signal })
    win.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      event.stopImmediatePropagation()
      hide()
    }, { capture: true, signal })
    position()
  }
  button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show() })
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show() })
  for (const event of ['pointerleave', 'pointerdown', 'blur', 'click']) button.addEventListener(event, hide)
  return {
    update(next?: TownWallet) {
      if (button.hasAttribute('aria-label') && next?.balance === wallet?.balance && next?.today === wallet?.today) return
      wallet = next
      render()
    },
    hide,
  }
}
