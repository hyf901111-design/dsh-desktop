import { boardFixture } from '../../../test/fixtures/siren-board'
export function mountBoard(main: HTMLElement, initial: Record<string,unknown>) {
  const board = boardFixture()
  const selected = initial.selected
  const names = new Set<string>()
  for (const node of board.state.artifacts) {
    const title=initial[node.id+'_title'], width=initial[node.id+'_width'], height=initial[node.id+'_height']
    if(typeof title!=='string' || !/^\p{Script=Han}{2,8}$/u.test(title) || names.has(title) ||
        typeof width!=='number' || !Number.isInteger(width) || width<260 || width>405 ||
        typeof height!=='number' || !Number.isInteger(height) || height<175 || height>270)
      throw Error('invalid initial card')
    names.add(title)
    Object.assign(node,{title,width,height})
  }
  if(typeof selected !== 'string')throw Error('missing active card id')
  if (!board.state.artifacts.some((item) => item.id === selected)) throw Error('missing selected card')
  board.state.selection.selectedNodeIds = [selected]
  let serial = 0,
    previous: any
  const root = document.createElement('div')
  root.className = 'qa-canvas'
  root.innerHTML =
    '<header><h2 class="srb-board-title">研究看板</h2><button class="qa-button">撤销上一步</button></header><div role="group" aria-label="研究画布" class="qa-grid"></div><p class="qa-tips">选中卡片以蓝色边框标记。修改标题或宽高后按回车确认。尺寸单位为像素。</p><output></output>'
  main.appendChild(root)
  const css = document.createElement('style')
  css.textContent =
    '.qa-canvas{height:100%;overflow:auto;background:#f5f6fa;padding:20px;position:absolute;inset:0;z-index:1}.qa-grid{background:radial-gradient(#dadddf 1px,transparent 1px) 0 0/16px 16px;position:relative;height:675px;min-width:1235px}.qa-canvas header{display:flex;align-items:center;justify-content:space-between;padding:0 15px 10px}.qa-canvas section{background:white;border:1px solid #cdd5e1;border-radius:16px;position:absolute;padding:15px;box-shadow:0 4px 18px #39496809;box-sizing:border-box}.qa-canvas section.selected{border:2px solid #036ada;box-shadow:0 0 0 3px #dbeafe}.qa-canvas input{color:#1d2c3b;background:#f5f7fb;font:16px system-ui;border:1px solid #d3dce6;border-radius:7px;box-sizing:border-box;padding:6px;width:64px}.qa-canvas input[type=text]{font-size:18px;font-weight:600;width:100%;margin:10px 0}.qa-canvas label{font-size:14px;color:#405777}.qa-sizes{display:flex;gap:9px}.qa-canvas small{color:#205b84;letter-spacing:1px;font-size:12px}.qa-canvas .qa-tips{font-size:14px;color:#485e73}'
  root.append(css)
  const undo = root.querySelector('button')!,
    grid = root.querySelector('.qa-grid') as HTMLElement
  const status = root.querySelector('output')!
  const nextId = () => 'fixture-' + ++serial
  const active = () => root.isConnected && !root.hidden
  const handle = async (method: string, args: any) => {
    if (!active() || !['inspect', 'apply', 'undo'].includes(method)) throw Error('inactive canvas')
    const result: any = await board.request(method, args)
    if (method !== 'inspect') {
      previous = result?.canUndo ? result : undefined
      paint()
    }
    return result
  }
  function protect(fn: () => Promise<any>) {
    void fn().catch(() => {
      status.textContent = '请核对输入的目标和数值'
    })
  }
  undo.onclick = () =>
    protect(async () => {
      if (!previous) return
      await handle('undo', { requestId: nextId(), actionId: previous.actionId, revision: previous.revision })
    })
  function paint() {
    undo.disabled = !previous
    grid.replaceChildren()
    status.textContent = ''
    for (const node of board.state.artifacts) {
      const el = document.createElement('section')
      const active = board.state.selection.selectedNodeIds.includes(node.id)
      if (active) el.classList.add('selected')
      const subtitle = document.createElement('small')
      subtitle.textContent = active ? '已选中' : '研究卡片'
      el.append(subtitle)
      el.setAttribute('aria-label', node.title)
      Object.assign(el.style, {
        top: node.y + 'px',
        left: node.x + 'px',
        width: node.width + 'px',
        height: node.height + 'px',
      })
      const size = document.createElement('div')
      size.className = 'qa-sizes'
      for (const key of ['title', 'width', 'height'] as const) {
        const label = document.createElement('label')
        const name = key === 'title' ? '标题' : key === 'width' ? '宽' : '高'
        const field = document.createElement('input')
        field.type = key === 'title' ? 'text' : 'number'
        field.value = String(node[key])
        field.setAttribute('aria-label', node.title + ' ' + name)
        field.dataset.key = node.id + '_' + key
        if (key === 'title') field.maxLength = 32
        else label.textContent = name + ' '
        field.onchange = () =>
          protect(async () => {
            const before: any = await handle('inspect', {})
            const data = key === 'title' ? field.value.trim() : Number(field.value)
            const args = {
              requestId: nextId(),
              revision: before.revision,
              changes: [{ op: 'update', id: node.id, fields: { [key]: data } }],
            }
            await handle('apply', args)
          })
        field.onkeydown = (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault()
            field.blur()
          }
        }
        label.append(field)
        if (key === 'title') el.append(label)
        else size.append(label)
      }
      el.append(size)
      grid.append(el)
    }
    grid.style.zoom = String(Math.min(1, (main.clientWidth - 48) / 1320))
  }
  paint()
  const state = () => {
    const data: any = { board: true, selected: board.state.selection.selectedNodeIds.join(',') }
    for (const n of board.state.artifacts) {
      for (const key of ['title', 'width', 'height'] as const) {
        const slot = n.id + '_' + key
        const input = grid.querySelector('[data-key="' + slot + '"]') as HTMLInputElement
        data[slot] = input?.value === String(n[key]) ? n[key] : 'unconfirmed'
      }
      data[n.id + '_geometry'] = [n.x, n.y, n.excerpt].join(',')
    }
    return data
  }
  return { handle, state, active, close: () => root.remove() }
}
