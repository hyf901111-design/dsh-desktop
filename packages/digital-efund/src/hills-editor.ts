import { Box3 } from 'three'
import {
  kitOf,
  layouts,
  rows,
  columns,
  maxPieces,
  footprint,
  starterFloor,
  withoutHonorWall,
  fits,
  furnishings,
  type FloorPlan,
  type Piece,
  type Furnishing,
  type Exhibit,
  type Award,
} from '../../../src/shared/town-floor'
import { findItem } from '../../../src/shared/town-decor'
import { interiorDesign, homeDesign, type HomeDesign, floorArea } from './home-design'
import type { Resident, TownHomes } from './resident'
import { Kit } from './kit'
import type { Surfaces } from './surfaces'
import { roomStructure } from './hills-interior'
import { arrange } from './hills-arrange'
import { honors } from './hills-honors'
import { Studio, exhibit } from './hills-preview'
import { furniture, partition } from './hills-placement'
import { back, close, remove, rotate, undo, trophy, check } from './town-glyphs'
import css from './hills-editor.css?raw'

const labels = ['家具', '分区', '户型', '荣誉柜']
const itemKeys = Object.keys(furnishings) as Furnishing[]
const fallback = '选择一件家具后，拖动或点击空位摆放'
type Save = (floor: FloorPlan | null, version: number, lot: number) => Promise<boolean>
type Draft = { plan: FloorPlan; selected: number }

export function homeEditor(signal: AbortSignal, save: Save) {
  const modal = document.createElement('dialog'),
    style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  modal.id = 'hills-editor'
  modal.setAttribute('aria-labelledby', 'he-title')
  modal.innerHTML = `<header><button type="button" class="he-back" aria-label="退出布置">${back}</button>
    <strong id="he-title"></strong><small></small>
    <button type="button" class="he-undo" title="撤销">${undo}撤销</button>
    <button type="button" class="he-primary" id="hills-save">${check}保存布置</button></header>
    <div class="he-content"><section class="he-stage">
      <canvas class="he-plan" tabindex="0" aria-label="拖动家具调整位置"></canvas>
      <div class="he-front"></div><button type="button" class="he-top">俯视</button>
      <div class="he-hand"><b></b><button type="button" data-act="rotate">${rotate}旋转</button>
      <button type="button" data-act="remove">${remove}移除</button>
      <button type="button" data-act="show">${trophy}陈列</button><button type="button" data-act="cancel" aria-label="取消选择">${close}</button></div>
      <div class="he-feedback" role="status"></div>
    </section><aside><nav aria-label="布置选项">${labels.map((t) => '<button type="button">' + t + '</button>').join('')}</nav>
      <div class="he-pane"></div></aside></div>
    <div class="he-notice" role="alert" hidden><span></span><button class="he-no" type="button">取消</button>
      <button type="button" class="he-yes he-primary"></button></div>`
  document.body.append(modal)
  const el = <T extends HTMLElement = HTMLButtonElement>(sel: string) => modal.querySelector<T>(sel)!
  const stage = el<HTMLCanvasElement>('.he-plan'),
    panel = el<HTMLDivElement>('.he-pane'),
    front = el<HTMLDivElement>('.he-front')
  const tabs = Array.from(modal.querySelectorAll<HTMLButtonElement>('nav button'))
  const ok = el('#hills-save'),
    cancel = el('.he-back'),
    revert = el('.he-undo'),
    top = el('.he-top')
  const notice = el('.he-notice'),
    feedback = el('.he-feedback'),
    hand = el('.he-hand')
  let viewer = false,
    busy = false,
    changed = false,
    conflict = false,
    axis = false,
    section = 0,
    slot = 0
  let seq = 0,
    org: string | undefined,
    version = 0
  let saved = '',
    host: Resident,
    roster: TownHomes,
    materials: Surfaces,
    d: HomeDesign
  let records: Award[] = [],
    studio: Studio | undefined,
    view: ReturnType<typeof arrange> | undefined,
    unmount: (() => void) | undefined
  let plan: FloorPlan = starterFloor(),
    index = -1
  const history: Draft[] = []
  const stow = () => {
    unmount?.()
    unmount = undefined
  }
  const say = (t: string) => {
    feedback.textContent = t
    feedback.hidden = !t
  }
  function exit() {
    seq++
    modal.inert = false
    view?.dispose()
    view = undefined
    stow()
    studio?.dispose()
    studio = undefined
    history.length = 0
    records = []
    notice.hidden = true
    el('.he-yes').onclick = el('.he-no').onclick = null
    panel.replaceChildren()
    say('')
    el('#he-title').textContent = ''
    front.replaceChildren()
    stage.width = stage.height = 1
    for (const k of ['org', 'floor', 'version', 'lot']) delete ok.dataset[k]
    modal.close()
    // Do not retain another employee's private records in the closed sheet.
    plan = starterFloor(3)
    saved = ''
    roster = { organizations: [], homes: [] }
    host = { id: '', lot: 0, owner: '', name: '', mine: false, character: '' }
  }
  signal.addEventListener(
    'abort',
    () => {
      exit()
      modal.remove()
      style.remove()
    },
    { once: true },
  )
  function ask(label: string, text: string, yes: () => void) {
    notice.hidden = false
    el('.he-notice span').textContent = text
    const approve = el('.he-yes')
    approve.textContent = label
    approve.onclick = () => {
      notice.hidden = true
      yes()
    }
    el('.he-no').onclick = () => {
      notice.hidden = true
    }
  }
  function leave() {
    if (busy) return
    if (!notice.hidden) {
      notice.hidden = true
      return
    }
    if (changed && !viewer) ask('放弃修改', '离开后将放弃本次布置，原有陈列会保留。', exit)
    else exit()
  }
  cancel.onclick = leave
  modal.oncancel = (e) => {
    e.preventDefault()
    leave()
  }
  function sync() {
    const floor = JSON.stringify(plan)
    changed = floor !== saved
    ok.disabled = viewer || busy || conflict || !changed
    revert.disabled = !history.length || busy
    modal.toggleAttribute('data-busy', busy)
    if (viewer) return
    ok.dataset.lot = String(host.lot)
    if (org) ok.dataset.org = org
    else delete ok.dataset.org
    ok.dataset.version = String(version)
    ok.dataset.floor = floor
  }
  function select(i: number) {
    index = i
    const piece = plan.pieces[index]
    hand.hidden = !piece || section === 3
    if (piece) {
      el('.he-hand b').textContent = furnishings[piece.kind][0]
      el('[data-act=show]').hidden = piece.kind !== 'cabinet'
    }
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-kind]'))
      button.setAttribute('aria-pressed', String(button.dataset.kind === piece?.kind))
    view?.select(index)
    say(section === 3 ? '' : piece ? '拖动移动 · 方向键微调 · R 旋转' : fallback)
  }
  function remember() {
    history.push({ plan, selected: index })
    if (history.length > 50) history.shift()
  }
  function refresh() {
    sync()
    view?.refresh(plan, records, index)
    if (section === 3) show(3)
    else select(index)
  }
  function update(next: FloorPlan, i = index) {
    if (busy || viewer || conflict) return
    remember()
    plan = next
    index = i
    refresh()
  }
  function undoEdit() {
    if (viewer || busy || conflict) return
    const previous = history.pop()
    if (!previous) return
    plan = previous.plan
    index = previous.selected
    if (section === 3 && !plan.pieces.some((p) => p.kind === 'cabinet')) show(0)
    refresh()
  }
  revert.onclick = undoEdit
  function move(i: number, p: Piece) {
    if (viewer || busy || conflict || !plan.pieces[i]) return
    if (!fits(p, plan.pieces, i)) {
      say('这里放不下，请留出书房、入口和其他家具的位置')
      return
    }
    if (JSON.stringify(plan.pieces[i]) !== JSON.stringify(p))
      update({ ...plan, pieces: plan.pieces.map((q, j) => (i === j ? p : q)) }, i)
  }
  function add(kind: Furnishing) {
    if (kind === 'cabinet') {
      if (!host.honorWall) return false
      const current = plan.pieces.findIndex((p) => p.kind === kind)
      if (current !== -1) {
        select(current)
        return true
      }
    }
    if (plan.pieces.length >= maxPieces) {
      say('已摆放 ' + maxPieces + ' 件，请先移除一件')
      return false
    }
    for (let turn = 0; turn < 2; turn++)
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < columns; x++) {
          const p = { kind, x, y, turn }
          if (!fits(p, plan.pieces)) continue
          update({ ...plan, pieces: [...plan.pieces, p] }, plan.pieces.length)
          return true
        }
    say('请先为这件家具腾出空间')
    return false
  }
  function rotatePiece() {
    const p = plan.pieces[index]
    if (!p) return
    const old = footprint(p),
      turned = { ...p, turn: (p.turn + 1) % 4 },
      box = footprint(turned)
    const cx = Math.round(p.x + (old.w - box.w) / 2),
      cy = Math.round(p.y + (old.h - box.h) / 2)
    const choices = [{ ...turned, x: cx, y: cy }, turned]
    // Keep one edge fixed when turning a piece standing against a wall.
    for (const x of [cx, p.x, p.x + old.w - box.w])
      for (const y of [cy, p.y, p.y + old.h - box.h]) choices.push({ ...turned, x, y })
    const valid = choices.find((q) => fits(q, plan.pieces, index))
    if (valid) move(index, valid)
    else say('转向后空间不够，请先挪到空地')
  }
  function discard() {
    const piece = plan.pieces[index]
    if (!piece) return
    const perform = () =>
      update(
        { pieces: plan.pieces.filter((_, j) => j !== index), display: piece.kind === 'cabinet' ? [] : plan.display },
        -1,
      )
    if (piece.kind === 'cabinet' && plan.display.length)
      ask('移除陈列柜', '将取下所有展品并清除个人记录，组织颁发的荣誉仍可再次选用。', perform)
    else perform()
  }
  el('[data-act=rotate]').onclick = rotatePiece
  el('[data-act=remove]').onclick = discard
  el('[data-act=show]').onclick = () => show(3)
  el('[data-act=cancel]').onclick = () => select(-1)
  top.onclick = () => {
    axis = !axis
    top.textContent = axis ? '立体' : '俯视'
    view?.top(axis)
  }
  function pin(i: number, entry?: Exhibit) {
    const next = plan.display.filter((e) => e.slot !== i && (!entry?.grant || e.grant !== entry.grant))
    if (entry) next.push(entry)
    update({ ...plan, display: next.sort((a, b) => a.slot - b.slot) })
    say(entry ? '已放入，保存布置后生效' : '已取下，保存布置后生效')
  }
  function grid() {
    const guide = document.createElement('p')
    guide.className = 'he-hint'
    guide.textContent =
      section === 2
        ? '选择布局后仍可调整隔断和家具。'
        : section === 1
          ? '用墙面、门洞和格栅划分房间。'
          : '点击添加，拖动调整位置。'
    panel.append(guide)
    const group = document.createElement('div')
    group.className = 'he-cards'
    panel.append(group)
    if (section === 2) {
      for (const [i, name] of layouts.entries()) {
        const p = starterFloor(i, host.honorWall),
          b = document.createElement('button')
        b.type = 'button'
        b.innerHTML = '<canvas></canvas><span>' + name + '</span>'
        group.append(b)
        const geo = roomStructure(d, materials, false, p)
        studio!.still(b.querySelector('canvas')!, exhibit(geo, d.width * 1.23, d.depth * 1.42, 1.112, 0.811, 0.182))
        b.onclick = () => {
          const swap = () => {
            if (i !== 3) p.display = [...plan.display]
            update(p, -1)
            show(0)
          }
          if (i === 3 && plan.display.length)
            ask('清空布置', '清空会移除家具、隔断和个人记录，书房与组织荣誉会保留。', swap)
          else swap()
        }
      }
      return
    }
    const unlocked = roster.closet?.owned ?? []
    const locked = new Set<string>()
    for (const kind of itemKeys) {
      if (kind === 'cabinet' && !host.honorWall) continue
      if ((section === 1) !== partition(kind)) continue
      const sku = kitOf(kind)
      if (sku && !unlocked.includes(sku)) {
        locked.add(findItem(sku)!.name)
        continue
      }
      const [name, w, h] = furnishings[kind]
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.kind = kind
      b.innerHTML = '<canvas></canvas><span>' + name + '</span>'
      b.title = name + ' · ' + w + ' × ' + h
      b.onclick = () => add(kind)
      group.append(b)
      const root = Kit.build('sample', materials, (k) => furniture(k, d, kind))
      const model = new Box3().setFromObject(root)
      const high =
        ['lamp', 'cabinet', 'books', 'files', 'easel', 'piano', 'fig', 'bust'].includes(kind) || partition(kind)
      const longer = Math.max(w, h) * 0.5
      const ceiling = Math.min(2.62, model.max.y)
      studio!.still(
        b.querySelector('canvas')!,
        exhibit(
          root,
          Math.max(1.36, longer * 1.36),
          high ? Math.max(2.13, ceiling * 1.13 + 0.276) : Math.max(1.35, ceiling + longer * 0.616),
          ceiling * 0.465,
          high ? 0.251 : 0.456,
          0.479,
        ),
      )
    }
    if (locked.size) {
      const tip = document.createElement('p')
      tip.className = 'he-hint'
      tip.textContent = '市场还有' + [...locked].join('、') + '套组。'
      panel.append(tip)
    }
  }

  function show(next: number) {
    if (!studio || !modal.open || busy || (next === 3 && !host.honorWall)) return
    if (next === 3 && !plan.pieces.some((p) => p.kind === 'cabinet')) {
      if (viewer || !add('cabinet')) return
      slot = 0
    }
    section = next
    stow()
    panel.replaceChildren()
    panel.scrollTop = 0
    const gallery = section === 3
    stage.hidden = top.hidden = gallery
    front.hidden = !gallery
    modal.dataset.section = String(section)
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === section)))
    if (gallery)
      unmount = honors(
        front,
        panel,
        materials,
        studio,
        d,
        plan,
        records,
        viewer ? undefined : pin,
        slot,
        (i) => (slot = i),
      )
    else grid()
    select(index)
    sync()
    if (!gallery) view?.paint()
  }
  tabs.forEach((b, i) => (b.onclick = () => show(i)))
  modal.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      leave()
      return
    }
    if (
      viewer ||
      busy ||
      conflict ||
      !notice.hidden ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undoEdit()
      return
    }
    const p = plan.pieces[index]
    if (!p || section === 3 || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Delete' || e.key === 'Backspace') discard()
    else if (e.key.toLowerCase() === 'r') rotatePiece()
    else if (e.key.startsWith('Arrow'))
      move(index, {
        ...p,
        x: p.x + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
        y: p.y + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'),
      })
    else return
    e.preventDefault()
  }
  ok.onclick = async () => {
    if (viewer || ok.disabled || busy || conflict || !notice.hidden) return
    const at = seq
    busy = true
    sync()
    say('正在保存…')
    const success = await save(plan, version, host.lot).catch(() => false)
    if (seq !== at || !modal.open) return
    busy = false
    sync()
    if (success) exit()
    else {
      reconcile(roster)
      const message =
        roster.closet?.version === version
          ? host.honorWall
            ? '未能保存，请检查当前荣誉和家具再试'
            : '未能保存，请检查家具布置后再试'
          : '这栋住宅已在其他设备更新，请重新打开布置'
      say(message)
    }
  }
  function open(data: TownHomes, resident: Resident, s: Surfaces, readOnly: boolean) {
    if (modal.open || (!readOnly && (!data.closet || !resident.mine))) return
    if (readOnly && !resident.honorWall) return
    seq++
    org = data.organization?.id
    host = resident
    materials = s
    roster = data
    version = data.closet?.version ?? 0
    viewer = readOnly
    tabs[3]!.hidden = !host.honorWall
    plan = host.interior ?? starterFloor(0, host.honorWall)
    records = host.honorWall ? (viewer ? resident.awards : data.awards) ?? [] : []
    saved = JSON.stringify(host.interior ?? null)
    history.length = 0
    index = -1
    slot = plan.display[0]?.slot ?? 0
    d = interiorDesign(homeDesign(host.id, host.blueprint ?? host.lot, host.level, host.look), true)
    busy = conflict = axis = false
    el('#he-title').textContent = viewer ? host.owner + '的荣誉柜' : '布置房间'
    el('header small').textContent = viewer ? '' : floorArea(d) + ' m²'
    cancel.setAttribute('aria-label', viewer ? '返回住宅' : '退出布置')
    top.textContent = '俯视'
    ok.hidden = revert.hidden = el('nav').hidden = viewer
    modal.toggleAttribute('data-visitor', viewer)
    studio = new Studio()
    modal.showModal()
    if (!viewer) {
      view = arrange(stage, studio, materials, d, { select, move })
      view.refresh(plan, records, index)
    }
    show(viewer ? 3 : 0)
    if (!resident.interior && !viewer) say('从会客厅开始布置，保存后替换原户型')
    cancel.focus({ preventScroll: true })
  }
  function reconcile(data: TownHomes) {
    if (!modal.open) return
    const fresh = data.homes.find((h) => h.id === host.id)
    if (!fresh || fresh.mine !== host.mine || data.organization?.id !== org || (!viewer && !data.closet)) return exit()
    if (viewer) {
      if (!fresh.honorWall || !fresh.interior?.pieces.some((p) => p.kind === 'cabinet')) return exit()
      if (JSON.stringify(host) !== JSON.stringify(fresh)) {
        plan = fresh.interior
        records = fresh.awards ?? []
        d = interiorDesign(homeDesign(fresh.id, fresh.blueprint ?? fresh.lot, fresh.level, fresh.look), true)
        el('#he-title').textContent = fresh.owner + '的荣誉柜'
        if (!plan.display.some((e) => e.slot === slot)) slot = plan.display[0]?.slot ?? 0
        show(3)
      }
    } else if (!busy) {
      // An administrator can change permission while a resident is arranging
      // furniture. Scrub the undo stack as well as the current draft without
      // throwing away unrelated edits or allowing a previous modal to restore it.
      if (!!host.honorWall !== !!fresh.honorWall) {
        tabs[3]!.hidden = !fresh.honorWall
        host = { ...host, honorWall: fresh.honorWall }
        roster = data
        notice.hidden = true
        el('.he-yes').onclick = el('.he-no').onclick = null
        if (!fresh.honorWall) {
          for (const item of history) {
            item.plan = withoutHonorWall(item.plan)
            item.selected = -1
          }
          plan = withoutHonorWall(plan)
          records = []
          index = -1
          if (version === data.closet?.version) saved = JSON.stringify(fresh.interior ?? null)
        }
        show(0)
        refresh()
        say(fresh.honorWall ? '管理员已开通荣誉墙' : '管理员已关闭荣誉墙，其他布置已保留')
      }
      if (
        !conflict &&
        (data.closet?.version !== version ||
          fresh.lot !== host.lot ||
          fresh.level !== host.level ||
          JSON.stringify(fresh.look) !== JSON.stringify(host.look))
      ) {
        conflict = true
        ask('重新载入', '住宅已在其他设备更新。重新载入会放弃当前草稿。', () => {
          const data = roster,
            next = host
          exit()
          open(data, next, materials, false)
        })
      }
      if (JSON.stringify(data.awards ?? []) !== JSON.stringify(records)) {
        records = data.awards ?? []
        const allowed = (p: FloorPlan) => p.display.filter((e) => !e.grant || records.some((a) => a.id === e.grant))
        for (const item of history) item.plan = { ...item.plan, display: allowed(item.plan) }
        plan = { ...plan, display: allowed(plan) }
        refresh()
        say('可陈列的组织荣誉已更新')
      }
    }
    if (!busy) host = fresh
    roster = data
    sync()
  }
  return {
    open,
    reconcile,
    exit,
    suspend(state: boolean) {
      modal.inert = state
    },
    get active() {
      return modal.open
    },
  }
}
