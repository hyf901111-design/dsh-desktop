import { DirectionalLight } from 'three'
import {
  caseSize,
  exhibitHonor,
  readHonor,
  type Exhibit,
  type Award,
  type FloorPlan,
} from '../../../src/shared/town-floor'
import { plus, remove, trophy } from './town-glyphs'
import { Studio, exhibit } from './hills-preview'
import { Kit } from './kit'
import { cabinet } from './hills-collection'
import type { Surfaces } from './surfaces'
import type { HomeDesign } from './home-design'

const kinds = { cup: '奖杯', medal: '奖牌', certificate: '奖状' }
const bayName = (n: number) => (n < 3 ? '上' : '下') + '层' + ['左', '中', '右'][n % 3] + '格'

// Never interpolate records (including administrator text) into markup.
// Organization titles are always resolved from the current grant list.
export function honors(
  stage: HTMLElement,
  pane: HTMLElement,
  s: Surfaces,
  studio: Studio,
  d: HomeDesign,
  plan: FloorPlan,
  list: Award[],
  change: ((slot: number, entry?: Exhibit) => void) | undefined,
  initial: number,
  choose: (i: number) => void,
) {
  const q = <T extends HTMLElement = HTMLButtonElement>(sel: string) => pane.querySelector<T>(sel)!
  let slot = initial
  const model = exhibit(
    Kit.build('honors', s, (k) => cabinet(k, d, plan.display, list)),
    3.087,
    2.852,
    1.278,
    0.044,
    0,
  )
  // The window is behind the case. A front light in this view lets
  // the engraving and the metal rims catch a warm highlight.
  const key = new DirectionalLight(0xffefd0, 1.44)
  key.position.set(-2, 2.3, 3.8)
  const fill = new DirectionalLight(0xfff8ed, 0.637)
  fill.position.set(1.365, 0.486, 1.367)
  model.root.add(key, fill)
  stage.innerHTML = '<div class="he-case"><canvas aria-label="荣誉陈列柜"></canvas></div>'
  const holder = stage.querySelector<HTMLElement>('.he-case')!
  const canvas = holder.querySelector('canvas')!
  const draw = () => studio.paint(canvas, model)
  const resize = new ResizeObserver(draw)
  resize.observe(holder)
  const buttons = Array.from({ length: caseSize }, (_, i) => {
    const btn = document.createElement('button')
    const entry = plan.display.find((e) => e.slot === i)
    const title = entry && exhibitHonor(entry, list)?.title
    btn.type = 'button'
    btn.style.left = 5.6 + (i % 3) * 29.77 + '%'
    btn.style.top = (i < 3 ? 9.2 : 42.84) + '%'
    btn.title = bayName(i) + ' · ' + (title || '空位')
    btn.setAttribute('aria-label', btn.title)
    if (!title && change) btn.innerHTML = plus
    btn.disabled = !title && !change
    btn.onclick = () => {
      slot = i
      choose(i)
      info()
    }
    holder.append(btn)
    return btn
  })
  function info() {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === slot && !b.disabled)))
    const pin = plan.display.find((e) => e.slot === slot)
    const honor = pin && exhibitHonor(pin, list)
    pane.innerHTML = `<div class="he-exhibit">
      <small></small><h3></h3><p></p><p></p>
      <button type="button" class="he-hide" hidden>${remove}从柜中取下</button>
    </div>`
    q('small').textContent = honor ? (pin?.grant ? '组织颁发' : '个人记录') + ' · ' + kinds[honor.kind] : '荣誉陈列柜'
    q('h3').textContent = honor?.title ?? (change ? bayName(slot) + ' · 空位' : '尚未陈列荣誉')
    q('p').textContent = honor?.period ?? (change ? '选择组织荣誉或填写一条个人记录。' : '')
    const note = q('p+p')
    note.textContent = honor?.note || ''
    if (!change) return
    const hide = q('.he-hide')
    hide.hidden = !pin
    hide.onclick = () => change(slot)
    const source = document.createElement('section')
    source.className = 'he-source'
    source.innerHTML = `<h4>组织颁发</h4><div class="he-grants"></div>
      <details><summary>${plus}个人记录</summary>
        <form>
        <label>成果名称<input name="title" placeholder="如完成年度课题" required maxlength="40"></label>
        <div class="he-pair"><label>形式<select name="kind"><option value="cup">奖杯</option><option value="certificate">奖状</option><option value="medal">奖牌</option></select></label>
        <label>年份或月份<input name="period" placeholder="2026-06" maxlength="7" required></label></div>
        <label>说明（选填）<input name="note" maxlength="120" placeholder="记录一段工作经历"></label>
        <small>访客会看到“个人记录”标识。</small>
        <button type="button" class="he-primary">${pin ? '替换此格' : '放入此格'}</button></form>
      </details>`
    pane.append(source)
    const grants = q('.he-grants')
    if (!list.length) grants.textContent = '暂未收到本组织颁发的荣誉'
    for (const grant of list) {
      const placed = plan.display.find((e) => e.grant === grant.id)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.innerHTML = trophy + '<span></span><small></small>'
      btn.querySelector('span')!.textContent = grant.title + ' · ' + grant.period
      btn.querySelector('small')!.textContent = placed
        ? placed.slot === slot
          ? '已陈列'
          : '移到此格'
        : pin
          ? '替换'
          : '放入'
      btn.disabled = placed?.slot === slot
      btn.onclick = () => change(slot, { slot, grant: grant.id })
      grants.append(btn)
    }
    const form = q<HTMLFormElement>('form')
    const warn = q('form small')
    const details = q<HTMLDetailsElement>('details')
    if (!list.length || pin?.personal) details.open = true
    const sourceValue = pin?.personal ?? {
      title: '',
      kind: 'certificate',
      period: String(new Date().getFullYear()),
      note: '',
    }
    for (const [name, value] of Object.entries(sourceValue)) {
      const el = form.elements.namedItem(name)
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = value
    }
    // The town frame forbids browser form submissions. Keep the draft
    // in memory until the owner's trusted Save action.
    const place = q('form button')
    form.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        place.click()
      }
    }
    place.onclick = () => {
      const personal = readHonor(Object.fromEntries(new FormData(form)))
      if (!personal) {
        warn.setAttribute('role', 'alert')
        warn.textContent = '请填写成果名称和年份或月份，例如 2026-06。'
        return
      }
      change(slot, { slot, personal })
    }
    pane.scrollTop = 0
  }
  info()
  return () => {
    resize.disconnect()
    model.dispose()
    holder.remove()
  }
}
