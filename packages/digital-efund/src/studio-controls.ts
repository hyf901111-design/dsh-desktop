import type { HillsStage } from './hills-stage'
import { type Entrance, placeEntrance } from './home-entrances'
import { assistantImages } from '../../../src/preload/messaging/assistant-images'
import { forward, plus } from './town-glyphs'
import css from './studio.css?raw'

export function studioControls(
  modal: HTMLDialogElement,
  enter: () => void,
  focus: (index: number) => void,
  page: (step: number) => void,
) {
  const style = document.createElement('style')
  style.textContent = css
  const door = document.createElement('button')
  door.id = 'hills-studio'
  door.type = 'button'
  door.hidden = true
  door.innerHTML = `<span class="hill-glass"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M2 5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6v2h3v2H7v-2h3v-2H4a2 2 0 0 1-2-2zm2 0v9h16V5z" fill-rule="evenodd"/>
  </svg>工作室<small></small></span>`
  door.onclick = enter
  const count = door.querySelector('small')!
  const labels = document.createElement('div')
  labels.id = 'studio-agents'
  const floor = document.createElement('div')
  floor.id = 'studio-floor'
  floor.className = 'hill-glass'
  floor.hidden = true
  floor.innerHTML = `<button type="button" aria-label="上一层" id="studio-prev">${forward}</button>
    <span role="status"></span><button type="button" aria-label="下一层" id="studio-next">${forward}</button>`
  const prev = floor.querySelector<HTMLButtonElement>('#studio-prev')!
  const next = floor.querySelector<HTMLButtonElement>('#studio-next')!
  prev.onclick = () => page(-1)
  next.onclick = () => page(1)
  modal.append(style, door, labels, floor)
  const create = document.createElement('button')
  create.type = 'button'
  create.className = 'hill-glass'
  create.dataset.studioCreate = ''
  create.setAttribute('aria-haspopup', 'dialog')
  create.innerHTML = plus + '<span></span>'
  const createLabel = create.querySelector('span')!
  const tags: HTMLButtonElement[] = []
  const editors = new Map<string, HTMLButtonElement>()
  return (stage?: HillsStage, box?: Entrance) => {
    const studio = stage?.studio
    door.hidden = !studio || !box
    if (box && studio) {
      count.textContent = studio.agents ? String(studio.agents.length) : ''
      door.setAttribute('aria-label', '进入工作室' + (studio.agents ? ' · ' + studio.agents.length + ' 位子智能体' : ''))
      placeEntrance(door, box)
    }
    const ready = studio?.open && !stage?.moving
    const cart = stage?.studioCreation()
    if (cart && stage) {
      const pad = stage.width < 480 ? 56 : 68
      const x = Math.max(pad, Math.min(stage.width - pad, cart.x))
      const y = Math.min(stage.height - 38, cart.y + 5)
      const en = document.documentElement.dataset.odysseyLocale === 'en'
      const title = en ? 'New subagent' : '创建子智能体'
      if (createLabel.textContent !== title) createLabel.textContent = title
      create.style.left = x + 'px'
      create.style.top = y + 'px'
      create.style.setProperty('--cart-offset', cart.x - x + 'px')
      create.style.setProperty('--cart-size', cart.scale + 'px')
      create.style.setProperty('--cart-gap', cart.y - y + 'px')
      if (!create.isConnected) labels.before(create)
    } else create.remove()
    const pins = ready ? stage!.studioNames() : []
    const visible = new Set<string>()
    while (tags.length > pins.length) tags.pop()!.remove()
    pins.forEach((pin, index) => {
      let button = tags[index]
      if (!button) {
        button = document.createElement('button')
        button.type = 'button'
        button.className = 'hill-glass'
        button.onclick = () => focus(index)
        const portrait = document.createElement('img')
        portrait.alt = ''
        button.append(portrait, document.createElement('span'))
        labels.append(button)
        tags.push(button)
      }
      const agent = studio!.room.agents[index]!
      if (pin.portrait) {
        const { x, y, size } = pin.portrait
        visible.add(agent.id)
        let editor = editors.get(agent.id)
        if (!editor) {
          editor = document.createElement('button')
          editor.type = 'button'
          editor.className = 'town-figure'
          editor.dataset.studioEdit = agent.id
          editor.setAttribute('aria-haspopup', 'dialog')
          labels.before(editor)
          editors.set(agent.id, editor)
        }
        const en = document.documentElement.dataset.odysseyLocale === 'en'
        editor.setAttribute('aria-label', (en ? 'Edit ' : '设置子智能体 · ') + agent.name)
        Object.assign(editor.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px' })
      }
      const close = !!studio!.selected
      button.hidden = close && studio!.selected !== agent.id
      if (button.dataset.character !== agent.character) {
        button.dataset.character = agent.character
        button.querySelector('img')!.src = assistantImages[agent.character]!
      }
      button.title = agent.name
      button.setAttribute('aria-label', close ? '返回工作室' : '近看' + agent.name + '的工位')
      button.querySelector('span')!.textContent = agent.name
      const width = Math.max(54, Math.min(200, pin.width))
      let x = pin.x
      // On the last row, leave the cart's face clear even for a long name.
      if (cart && pin.y + 16 > cart.y - cart.scale * 1.1) {
        const gap = cart.scale * 0.43 + width / 2 + 2
        x = cart.x < stage!.width / 2 ? Math.max(x, cart.x + gap) : Math.min(x, cart.x - gap)
      }
      Object.assign(button.style, {
        left: x + 'px', top: Math.min(stage!.height - 32, pin.y) + 'px',
        maxWidth: width + 'px',
      })
    })
    for (const [id, editor] of editors) {
      if (visible.has(id)) continue
      editor.remove()
      editors.delete(id)
    }
    floor.hidden = !ready || !!studio?.selected || (studio?.pages === 1 && !studio.unavailable)
    if (!floor.hidden && studio) {
      // The cart on a compact landscape view can share the bottom row.
      // Leave the centre clear elsewhere, including portrait windows.
      if (cart && stage && Math.abs(cart.x - stage.width / 2) < 170 && cart.y > stage.height - 88) {
        const shift = Math.min(88, stage.width / 2 - 99)
        floor.style.left = stage.width / 2 + (cart.x < stage.width / 2 ? shift : -shift) + 'px'
      } else floor.style.left = ''
      const multi = studio.pages > 1
      prev.hidden = next.hidden = !multi
      prev.disabled = !studio.page
      next.disabled = studio.page + 1 >= studio.pages
      floor.querySelector('span')!.textContent = studio.unavailable ? '子智能体暂时无法同步' :
        !studio.agents ? '正在同步子智能体…' : multi ? '第 ' + (studio.page + 1) + ' / ' + studio.pages + ' 层' :
        stage!.currentParcel?.home.mine ? '点击机器人创建首位子智能体' : '这里还没有子智能体'
    }
  }
}
