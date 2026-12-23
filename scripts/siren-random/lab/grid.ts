import type { ShownBook } from './ledger'

export function mountGrid(host: HTMLElement, book: ShownBook) {
  const root = document.createElement('section')
  root.className = 'qa-sheet'
  root.innerHTML = '<header><h2>门店周报</h2><button>撤销上一步</button></header>' +
    '<p>点击单元格编辑。按回车或移开焦点保存。</p>' +
    '<table aria-label="门店周报"></table><output aria-live="polite"></output>'
  host.append(root)
  const table = root.querySelector('table')!
  const undo = root.querySelector('button')!
  const notice = root.querySelector('output')!
  const inputs = new Map<string, HTMLInputElement>()
  let busy = false
  function paint(row: ShownBook) {
    if (!root.isConnected || row.revision < book.revision) return false
    book = row
    undo.disabled = !row.undo
    for (const [ref, el] of inputs) {
      el.value = String(row.cells[ref])
      const rowName = row.cells['A' + ref[1]]
      const colName = row.cells[ref[0] + '1']
      el.setAttribute('aria-label', ref + ' ' + (ref[1] === '1' ? '表头' : rowName) + ' ' + colName)
    }
    return true
  }
  async function save(ref: string) {
    if (!root.isConnected || busy) return
    const text = inputs.get(ref)?.value.trim()
    const value = ref === 'undo' ? null : typeof book.cells[ref] === 'number' && /^\d+$/.test(text!) ? Number(text) : text
    if (ref !== 'undo' && value === book.cells[ref]) return
    busy = true
    try {
      const row = await window.trial.edit(book.revision, ref, value)
      if (paint(row)) notice.textContent = ref === 'undo' ? '已撤销' : ref + ' 已保存'
    } catch {
      notice.textContent = '没有保存，请核对单元格和值'
    } finally {
      busy = false
    }
  }
  const heading = table.createTHead().insertRow()
  for (const s of ['', 'A', 'B', 'C', 'D']) {
    const th = document.createElement('th')
    th.textContent = s
    heading.append(th)
  }
  const body = table.createTBody()
  for (let i = 1; i <= 5; i++) {
    const row = body.insertRow()
    const th = document.createElement('th')
    th.textContent = String(i)
    row.append(th)
    for (const column of 'ABCD') {
      const ref = column + i
      const input = document.createElement('input')
      input.spellcheck = false
      input.dataset.ref = ref
      input.type = 'text'
      input.onfocus = () => input.select()
      input.onchange = () => void save(ref)
      input.onkeydown = (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault()
          input.blur()
        }
      }
      inputs.set(ref, input)
      row.insertCell().append(input)
    }
  }
  undo.onclick = () => void save('undo')
  paint(book)
  function state() {
    const values: Record<string, unknown> = { grid: true }
    if (book.invalid) values.unsupported = true
    for (const [ref, input] of inputs) {
      const value = book.cells[ref]
      values[ref] = String(value) === input.value ? value : 'unconfirmed'
    }
    return values
  }
  return { active: () => root.isConnected, close: () => root.remove(), state, paint }
}
