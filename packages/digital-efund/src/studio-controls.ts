import type { HillsStage } from './hills-stage'
import { assistantImages } from '../../../src/preload/messaging/assistant-images'
import { forward } from './town-glyphs'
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
  const tags: HTMLButtonElement[] = []
  return (stage?: HillsStage) => {
    const studio = stage?.studio
    const box = stage?.studioDoor()
    door.hidden = !box
    if (box && studio) {
      count.textContent = studio.agents ? String(studio.agents.length) : ''
      door.setAttribute('aria-label', '进入工作室' + (studio.agents ? ' · ' + studio.agents.length + ' 位子智能体' : ''))
      Object.assign(door.style, {
        left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px',
      })
    }
    const ready = studio?.open && !stage?.moving
    const pins = ready ? stage!.studioNames() : []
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
      const close = !!studio!.selected
      button.hidden = close && studio!.selected !== agent.id
      if (button.dataset.character !== agent.character) {
        button.dataset.character = agent.character
        button.querySelector('img')!.src = assistantImages[agent.character]!
      }
      button.title = agent.name
      button.setAttribute('aria-label', close ? '返回工作室' : '近看' + agent.name + '的工位')
      button.querySelector('span')!.textContent = agent.name
      Object.assign(button.style, {
        left: pin.x + 'px', top: Math.min(stage!.height - 32, pin.y) + 'px',
        maxWidth: Math.max(54, Math.min(200, pin.width)) + 'px',
      })
    })
    floor.hidden = !ready || !!studio?.selected || (studio?.pages === 1 && !studio.unavailable)
    if (!floor.hidden && studio) {
      const multi = studio.pages > 1
      prev.hidden = next.hidden = !multi
      prev.disabled = !studio.page
      next.disabled = studio.page + 1 >= studio.pages
      floor.querySelector('span')!.textContent = studio.unavailable ? '子智能体暂时无法同步' :
        !studio.agents ? '正在同步子智能体…' : multi ? '第 ' + (studio.page + 1) + ' / ' + studio.pages + ' 层' :
        stage!.currentParcel?.home.mine ? '在聊天里添加子智能体后，这里就会出现它的工位' : '这里还没有子智能体'
    }
  }
}
