import { askGuard } from './hills-directions'
import { icon, shield } from './hills-controls'
import { address } from '../tools/home-lots.mjs'
import type { Resident } from './resident'

// A visit to the gate has no session, transcript or remote lookup. The
// roster comes exclusively from the same response that draws the houses.
export function guardPanel(parent: HTMLDialogElement, guide: (r: Resident) => void, speak: () => void) {
  const card = document.createElement('section')
  card.id = 'hills-guard'
  card.className = 'hill-glass'
  card.setAttribute('aria-label', '社区保安')
  card.hidden = true
  card.innerHTML = `
    <header>${shield}社区保安</header>
    <div role="log" aria-live="polite" aria-relevant="additions"></div>
    <div class="guard-input">
      <input type="text" aria-label="向保安问路" autocomplete="off" spellcheck="false" maxlength="96" placeholder="姓名或门牌号">
      <button type="button" disabled aria-label="发送提问">${icon('M12 20V4M5 11l7-7 7 7')}</button>
    </div>`
  parent.append(card)
  const log = card.querySelector<HTMLElement>('[role=log]')!
  const input = card.querySelector('input')!
  const send = card.querySelector('button')!
  let roster: Resident[] = []
  let last: Resident | undefined
  function chat(question: string) {
    const box = document.createElement('div')
    if (question) {
      const q = document.createElement('p')
      q.className = 'guard-question'
      q.textContent = question
      box.append(q)
    }
    const answer = askGuard(question, roster, last)
    const line = document.createElement('p')
    line.textContent = answer.line
    box.append(line)
    const options = answer.residents
    if (options.length === 1) last = options[0]
    else if (options.length || answer.unknown) last = undefined
    for (const r of options) {
      const visit = document.createElement('button')
      visit.type = 'button'
      visit.innerHTML = '<span></span><small></small>' + icon('m9 5 7 7-7 7')
      visit.querySelector('span')!.textContent = options.length === 1 ? '带我过去' : r.owner
      visit.querySelector('small')!.textContent = address(r.lot) + ' 号'
      visit.onclick = () => guide(r)
      box.append(visit)
    }
    log.append(box)
    while (log.children.length > 12) log.firstElementChild!.remove()
    log.scrollTop = box.offsetTop
    speak()
  }
  const submit = () => {
    const q = input.value.trim()
    if (!q || card.hidden) return
    input.value = ''
    send.disabled = true
    chat(q)
    input.focus({ preventScroll: true })
  }
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return
    e.preventDefault()
    e.stopPropagation()
    submit()
  }
  send.onclick = submit
  input.oninput = () => (send.disabled = !input.value.trim())
  function close() {
    card.hidden = true
    log.replaceChildren()
    last = undefined
    roster = []
    input.value = ''
    send.disabled = true
  }
  return {
    get active() {
      return !card.hidden
    },
    open(residents: Resident[]) {
      close()
      roster = residents
      card.hidden = false
      chat('')
      input.focus({ preventScroll: true })
    },
    close,
  }
}
