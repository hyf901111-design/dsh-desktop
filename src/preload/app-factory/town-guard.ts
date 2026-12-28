import { close, forward, home, send, shield, shop } from '../../../packages/digital-efund/src/town-glyphs'
import { address } from '../../../packages/digital-efund/tools/home-lots.mjs'
import type { Resident, TownHomes } from '../../../packages/digital-efund/src/resident'
import type { OfficeRequest } from '../../shared/digital-office'
import styles from './town-guard.css?raw'

type Visit = {
  ticket: number
  neighborhood: TownHomes
  current: () => boolean
  close: () => void
  speak: () => void
  expired: () => void
  guide: (resident: Resident) => void
}

// This is a short-lived visit inside the trusted conversation tab. Only a
// physical action in this tab may send a question. No room, @ mention,
// normal composer or assistant session is created.
export function mountGuard(doc: Document, request: OfficeRequest, visit: Visit) {
  const view = doc.defaultView!
  const pane = doc.createElement('div')
  pane.id = 'hills-guard'
  pane.setAttribute('role', 'region')
  pane.setAttribute('aria-label', '社区保安')
  pane.innerHTML = `
    <div class="tg-heading">
      <span class="tg-badge">${shield}</span>
      <div><b>社区保安</b><small>DeepSeek Flash</small></div>
      <button type="button" aria-label="结束问询" title="结束问询">${close}</button>
    </div>
    <div class="tg-log" role="log" aria-label="保安问询" aria-live="polite" aria-relevant="additions text"></div>
    <div class="tg-hints" role="group" aria-label="快捷提问">
      <button type="button">${home}我家在哪</button>
      <button type="button">${shop}怎么升级住宅</button>
    </div>
    <div class="tg-input">
      <textarea rows="1" aria-label="向保安提问" placeholder="问住户位置或社区规则…" maxlength="600" autocomplete="off" spellcheck="false"></textarea>
      <button type="button" aria-label="发送" disabled>${send}</button>
    </div>`
  const style = doc.createElement('style')
  style.textContent = styles
  pane.prepend(style)
  const log = pane.querySelector<HTMLElement>('.tg-log')!
  const input = pane.querySelector('textarea')!
  const submit = pane.querySelector<HTMLButtonElement>('.tg-input button')!
  const finish = pane.querySelector<HTMLButtonElement>('.tg-heading button')!
  const hints = pane.querySelectorAll<HTMLButtonElement>('.tg-hints button')
  const { homes, organization } = visit.neighborhood
  const roster = new Map(homes.map((r) => [r.id, r]))
  let lastLot: number | undefined
  let previous: string | undefined
  let pending = false,
    disposed = false,
    attached = false
  const valid = () => !disposed && visit.current()
  function note(text: string, kind = 'reply') {
    const line = doc.createElement('div')
    line.className = 'tg-' + kind
    line.textContent = text
    log.appendChild(line)
    return line
  }
  note('您好，我在社区门口值班。告诉我姓名或门牌号，我来带路。也可以问我怎么赚积分、升级房子。')
  function update() {
    submit.disabled = pending || !input.value.trim()
    hints.forEach((button) => {
      button.disabled = pending
    })
    input.style.height = 'auto'
    input.style.height = Math.min(112, Math.max(26, input.scrollHeight)) + 'px'
    log.setAttribute('aria-busy', String(pending))
  }
  async function navigate(resident: Resident) {
    if (pending || !valid()) return
    pending = true
    update()
    try {
      // A move or a revocation can arrive between reading and clicking a
      // reply. Never substitute the new occupant of an old address.
      const result = await request({ action: 'homes', org: organization?.id })
      if (!valid()) return
      if (result.status === 401 || result.status === 403) return visit.expired()
      if (result.status !== 200) throw Error()
      const map = result.body as TownHomes
      if (
        map.organization?.id !== organization?.id ||
        !map.homes.some((h) => h.id === resident.id && h.lot === resident.lot && h.owner === resident.owner)
      )
        return visit.expired()
      visit.guide(resident)
    } catch {
      if (valid()) note('暂时无法确认住户位置，请稍后再试。', 'notice')
    } finally {
      pending = false
      if (valid()) {
        update()
        log.scrollTop = log.scrollHeight
      }
    }
  }
  function choices(destinations: Resident[]) {
    const rows = doc.createElement('div')
    rows.className = 'tg-destinations'
    for (const entry of destinations) {
      const button = doc.createElement('button')
      button.type = 'button'
      button.innerHTML = home + '<span></span>' + forward
      button.querySelector('span')!.textContent =
        destinations.length === 1 ? '带我过去' : entry.owner + ' · ' + address(entry.lot) + ' 号'
      button.onclick = (e) => {
        if (e.isTrusted) void navigate(entry)
      }
      rows.append(button)
    }
    log.append(rows)
  }
  async function ask(value: string, shortcut = false) {
    const text = value.trim()
    if (!valid() || pending || !text || text.length > 600) return
    pending = true
    if (!shortcut) input.value = ''
    note(text, 'me')
    const waiting = note('正在查询…', 'notice')
    update()
    log.scrollTop = log.scrollHeight
    input.focus({ preventScroll: true })
    try {
      const result = await request({ action: 'ask-guard', org: organization?.id, text, previous, lastLot })
      if (!valid()) return
      if (result.status === 401 || result.status === 403) return visit.expired()
      const { body } = result
      if (result.status !== 200 || typeof body.text !== 'string' || !Array.isArray(body.targets)) {
        waiting.textContent =
          result.status === 409
            ? '社区资料刚刚更新，请再问一次。'
            : result.status === 429
              ? '请稍等片刻再问。'
              : '暂时联系不上保安，请稍后再试。'
        return
      }
      const residents: Resident[] = []
      for (const item of body.targets) {
        const target = roster.get(item.id)
        if (!target || target.lot !== item.lot) return visit.expired()
        residents.push(target)
      }
      waiting.remove()
      const reply = note(body.text)
      if (body.model === null) {
        const source = doc.createElement('small')
        source.textContent = '来自社区资料'
        reply.append(source)
      }
      if (residents.length) choices(residents)
      lastLot = residents.length === 1 ? residents[0]!.lot : undefined
      previous = text.slice(0, 320)
      visit.speak()
      log.scrollTop = residents.length > 1 ? reply.offsetTop : log.scrollHeight
    } catch {
      if (valid()) waiting.textContent = '暂时联系不上保安，请稍后再试。'
    } finally {
      pending = false
      if (valid()) update()
    }
  }
  finish.onclick = (e) => {
    if (e.isTrusted) visit.close()
  }
  hints[0]!.onclick = (e) => {
    if (e.isTrusted) void ask('我家在哪？', true)
  }
  hints[1]!.onclick = (e) => {
    if (e.isTrusted) void ask('怎么赚积分、升级住宅？', true)
  }
  if (!homes.some((h) => h.mine)) hints[0]!.hidden = true
  submit.onclick = (e) => {
    if (e.isTrusted) void ask(input.value)
  }
  input.oninput = update
  pane.onkeydown = (e) => {
    if (!e.isTrusted || e.isComposing || e.keyCode === 229) return
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) visit.close()
    }
    if (e.target === input && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (!e.repeat) void ask(input.value)
    }
  }
  function attach(target: HTMLElement | undefined, dark: boolean) {
    pane.dataset.dark = String(dark)
    if (!target) {
      pane.parentElement?.removeAttribute('data-office-guard')
      pane.remove()
      return
    }
    if (pane.parentElement !== target) {
      pane.parentElement?.removeAttribute('data-office-guard')
      target.setAttribute('data-office-guard', '')
      target.append(pane)
      update()
      log.scrollTop = log.scrollHeight
    }
    if (!attached && target.dataset.researchActive === 'true') {
      attached = true
      view.requestAnimationFrame(() => {
        if (valid() && pane.isConnected) input.focus({ preventScroll: true })
      })
    }
  }
  return {
    ticket: visit.ticket,
    attach,
    dispose() {
      disposed = true
      attach(undefined, false)
      log.replaceChildren()
      input.value = ''
      previous = undefined
      roster.clear()
    },
  }
}
