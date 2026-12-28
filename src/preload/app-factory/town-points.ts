import { coin } from '../../../packages/digital-efund/src/town-glyphs'
import { readWallet } from '../../shared/town-points'

// Never display a number supplied by the WebGL frame. A missing balance
// (during login or after expiry) is different from a confirmed zero.
export function mountTownPoints(header: HTMLElement, enter: () => void) {
  const button = header.ownerDocument.createElement('button')
  button.type = 'button'
  button.className = 'im-office-points'
  button.setAttribute('aria-haspopup', 'dialog')
  button.innerHTML = coin
  const text = header.ownerDocument.createElement('span')
  button.append(text)
  button.onclick = (event) => {
    if (event.isTrusted && event.detail < 2) enter()
  }
  function update(input?: unknown) {
    const wallet = readWallet(input)
    const value = wallet?.balance.toLocaleString('zh-CN')
    const title = value ? '社区积分 ' + value + '，进入市场' : '社区积分，进入市场'
    if (button.title === title) return
    text.textContent = value ?? '—'
    button.title = title
    button.setAttribute('aria-label', title)
  }
  update()
  header.append(button)
  return {
    update,
    afterSettings() {
      // Keep keyboard focus order in sync with the visual order.
      header.append(button)
    },
    dispose() {
      button.onclick = null
      button.remove()
    },
  }
}
