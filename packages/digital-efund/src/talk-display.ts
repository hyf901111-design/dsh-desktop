import * as T from 'three'
import {
  beijingInput,
  beijingSeconds,
  suggestedTalk,
  talkTime,
  type TheaterProgram,
  type TheaterTalk,
} from '../../../src/shared/theater-talks'
import type { Tour } from './camera'
import { desktop, focusControl } from './desktop'
import { programScreens, programSign, type ProgramScreen } from './theater-plan'
import type { Cinema } from './theater'
import { signSize } from './theater-marquee'
import css from './talk-display.css?raw'

const icons = {
  board: 'M1 9h3v7H1zm5-4h3v15H6zm5 2h3v10h-3zm5-4h3v18h-3zm5 5h2v9h-2z',
  close: 'M6.4 4.8 12 10.4l5.6-5.6 1.6 1.6-5.6 5.6 5.6 5.6-1.6 1.6-5.6-5.6-5.6 5.6-1.6-1.6 5.6-5.6-5.6-5.6z',
  back: 'M14.5 5 7.5 12l7 7 1.7-1.7-5.3-5.3 5.3-5.3z',
  next: 'M9.5 5 16.5 12l-7 7-1.7-1.7 5.3-5.3-5.3-5.3z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  pick: 'M3 11.8 9.6 18.4 21 7l-1.9-1.9-9.5 9.5-4.7-4.7z',
  people:
    'M9 3a4 4 0 1 0 .001 8A4 4 0 0 0 9 3zM1 20v-1a8 6 0 0 1 16 0v1zM14 4a4 4 0 1 1 0 6 5.5 5.5 0 0 0 0-6zm2 9q7 0 7 6v1h-4q0-5-3-7z',
  calendar:
    'M5 3h2v3h10V3h2v3h1a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1zm-1 8v9h16v-9zm3 2h3v3H7zm6 0h3v3h-3z',
}
function glyph(name: keyof typeof icons) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  icon.setAttribute('viewBox', '0 0 24 24')
  icon.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(icon.namespaceURI, 'path')
  path.setAttribute('fill-rule', 'evenodd')
  path.setAttribute('d', icons[name])
  icon.append(path)
  return icon
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
function control(label: string, action: () => void, cls = '', icon?: keyof typeof icons) {
  const button = el('button', cls, cls === 'icon' ? '' : label)
  button.type = 'button'
  if (icon) button.prepend(glyph(icon))
  button.setAttribute('aria-label', label)
  button.onclick = action
  return button
}

type Guest = { id: string; name: string }
type Mode = 'list' | 'reserve' | 'members' | 'detail'
export function mountTalkDisplay(
  root: HTMLElement,
  cinema: Cinema,
  tour: Tour,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  redraw: () => void,
  enter: () => void,
  exit: () => void,
) {
  const style = el('style', '', css)
  document.head.append(style)
  const display = el('section')
  display.id = 'talk-display'
  display.hidden = true
  display.tabIndex = -1
  display.setAttribute('aria-label', '演讲排期')
  const head = el('header'),
    body = el('div', 'program-body'),
    foot = el('footer')
  const status = el('span', 'program-status')
  status.setAttribute('role', 'status')
  display.append(head, body, foot)
  let accessiblePanel: ProgramScreen = programScreens[0]
  const entry = control('查看演讲排期', () => open(accessiblePanel), 'talk-access')
  entry.title = '演讲排期'
  entry.hidden = true
  root.append(entry, display)
  let openNow = false,
    mode: Mode = 'list',
    version = 0,
    nextRefresh = 0,
    busy = false
  let index = 0,
    cursors: (number | null)[] = [null]
  let page: TheaterProgram | undefined
  let loadedAt = 0,
    limit = false,
    failure = '',
    feedback = '',
    chosen: TheaterTalk | undefined
  let draft = { ...suggestedTalk(Date.now() / 1000), title: '', operationId: '' }
  let guests: Guest[] | undefined
  let picked = new Set<string>()
  const shown = () => !signal.aborted && !root.hidden && !document.documentElement.hasAttribute('data-venue-home')
  const now = () => (page ? page.now + (performance.now() - loadedAt) / 1000 : Date.now() / 1000)
  const active = () => openNow && tour.visit.kind === 'program'
  const point = new T.Vector3()
  function reset() {
    version++
    openNow = false
    page = undefined
    index = nextRefresh = 0
    cursors = [null]
    busy = limit = false
    guests = chosen = undefined
    feedback = failure = ''
    picked.clear()
    display.hidden = entry.hidden = true
    body.replaceChildren()
    delete root.dataset.program
    cinema.marquee.light()
    cinema.marquee.display()
  }
  signal.addEventListener(
    'abort',
    () => {
      reset()
      style.remove()
    },
    { once: true },
  )
  function close() {
    if (!openNow) return
    const first = !index && page
    reset()
    if (first) cinema.marquee.display(first,'暂无排期')
    focusControl(canvas)
    exit()
  }
  function open(panel: ProgramScreen) {
    if (!shown() || openNow || tour.visit.active || tour.travelling) return
    enter()
    openNow = true
    entry.hidden = true
    root.dataset.program = ''
    cinema.marquee.light()
    const { y, z, distance } = programSign
    tour.visit.atDesk(
      { x: panel.x, y, z: z + distance, pitch: 0, yaw: 0 },
      () => signSize(innerWidth, innerHeight).fov,
      'program',
    )
    mode = 'list'
    void load(0)
    redraw()
  }
  function follow() {
    if (!shown()) return
    if (openNow && !active()) reset()
    if (!openNow) cinema.marquee.syncClock(now())
    if (!document.hidden && !busy && (!openNow || mode === 'list') && performance.now() >= nextRefresh) void load(index)
    if (active() && !tour.travelling) {
      const { width, height } = signSize(innerWidth, innerHeight)
      if (display.hidden) {
        display.hidden = false
        render()
        focusControl(display)
      }
      if (display.style.width !== width + 'px') {
        display.style.width = width + 'px'
        display.style.height = height + 'px'
      }
    }
    // There is a single keyboard action for the same schedule, even when
    // both screens are in view. When zoomed in use the one still on screen.
    if (!tour.visit.active && !tour.travelling && tour.camera.position.z > programSign.z) {
      for (const panel of programScreens) {
        point.set(panel.x, programSign.y, programSign.z).project(tour.camera)
        if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue
        accessiblePanel = panel
        const x = Math.round(((1 + point.x) * innerWidth) / 2)
        const y = Math.round(((1 - point.y) * innerHeight) / 2)
        entry.hidden = false
        entry.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)'
        return
      }
    }
    entry.hidden = true
  }
  function note(text: string, problem = false) {
    status.textContent = text
    status.classList.toggle('problem', problem)
  }
  async function load(target: number) {
    const request = ++version
    busy = true
    nextRefresh = performance.now() + 60000
    const after = cursors[target]
    try {
      if (!desktop) throw Error('登录客户端后查看排期')
      const response = await desktop.request({ action: 'talks', after })
      if (request !== version) return
      limit = response.status === 403 || response.status === 401
      if (response.status !== 200 || !Array.isArray(response.body?.items))
        throw Error(response.body?.error || '排期暂不可用')
      page = response.body as TheaterProgram
      loadedAt = performance.now()
      failure = ''
      if (target > 0 && !page.items.length) return void load(target - 1)
      index = target
      cursors = cursors.slice(0, index + 1)
      if (page.after !== null) cursors.push(page.after)
      cinema.marquee.display(page, '暂无排期')
    } catch (error) {
      if (request !== version) return
      failure = error instanceof Error ? error.message : '排期暂不可用'
      page = undefined
      cinema.marquee.display(undefined, '查看排期')
    } finally {
      if (request === version) {
        busy = false
        if (active() && mode === 'list') render()
        redraw()
      }
    }
  }
  function back() {
    if (busy && mode !== 'list' && mode !== 'members') return
    if (mode === 'list') return close()
    if (mode === 'members') {
      version++
      busy = false
      mode = 'reserve'
    } else {
      mode = 'list'
      feedback = ''
      if (performance.now() >= nextRefresh) void load(index)
    }
    render()
    focusControl(display)
  }
  function pageTitle(title: string) {
    const mark = mode === 'list' ? glyph('board') : control('返回', back, 'icon', 'back')
    const closeButton = control('返回剧院全景', close, 'icon', 'close')
    head.replaceChildren(mark, el('strong', '', title), el('small', '', '北京时间'), closeButton)
  }
  function list() {
    pageTitle('演讲排期')
    if (!page?.items.length) {
      const placeholder = el('div', 'program-empty')
      placeholder.append(glyph('calendar'), el('strong', '', failure || (busy ? '正在读取排期…' : '暂无排期')))
      if (failure && !limit && desktop) placeholder.append(control('重新加载', () => void load(0), 'subtle'))
      body.append(placeholder)
    }
    for (const talk of page?.items ?? []) {
      const start = beijingInput(talk.startsAt),
        end = beijingInput(talk.endsAt)
      const row = control(
        talk.title,
        () => {
          chosen = talk
          mode = 'detail'
          render()
        },
        'slot',
      )
      const live = talk.startsAt <= now() && talk.endsAt > now()
      const today = beijingInput(now()).slice(0, 10) === start.slice(0, 10)
      const date = el('time', '', today ? '今天' : start.slice(5, 10).replace('-', '/'))
      const time = el('b', '', start.slice(11))
      time.append(
        el(
          'small',
          '',
          ' – ' +
            (start.slice(0, 10) === end.slice(0, 10) ? '' : end.slice(5, 10).replace('-', '/') + ' ') +
            end.slice(11),
        ),
      )
      const info = el('span', 'slot-info')
      info.append(el('strong', '', talk.title), el('small', '', talk.speaker))
      row.replaceChildren(date, time, info)
      if (live || talk.mine) row.append(el('span', live ? 'slot-live' : 'slot-mine', live ? '进行中' : '我的'))
      row.append(glyph('next'))
      body.append(row)
    }
    const controls = el('div', 'pager')
    if (index > 0 || page?.after) {
      const prev = control('上一页', () => void load(index - 1), 'icon', 'back')
      const next = control('下一页', () => void load(index + 1), 'icon', 'next')
      prev.disabled = !index
      next.disabled = !page?.after
      controls.append(prev, el('span', '', String(index + 1)), next)
    }
    const reserve = control(
      '预约演讲',
      () => {
        const next = suggestedTalk(now())
        draft = { ...next, title: '', operationId: crypto.randomUUID() }
        guests = undefined
        picked.clear()
        mode = 'reserve'
        render()
        focusControl(body.querySelector('input'))
      },
      'primary',
      'plus',
    )
    reserve.disabled = busy || limit || !page
    note(feedback)
    foot.append(controls, status, reserve)
  }
  function render() {
    head.replaceChildren()
    body.replaceChildren()
    foot.replaceChildren()
    body.scrollTop = 0
    note('')
    if (mode === 'list') list()
    else if (mode === 'reserve') form()
    else if (mode === 'members') selectMembers()
    else if (chosen) detail(chosen)
  }
  function detail(talk: TheaterTalk) {
    pageTitle('演讲详情')
    const info = el('div', 'talk-detail')
    info.append(el('time', '', talkTime(talk)), el('strong', '', talk.title), el('span', '', '主讲人　' + talk.speaker))
    body.append(info)
    foot.append(status)
    if (talk.mine && talk.startsAt > now()) {
      const cancel = control(
        '取消预约',
        () => {
          note('取消后将通知原收件人。')
          cancel.replaceChildren(document.createTextNode('确认取消'))
          cancel.setAttribute('aria-label', '确认取消')
          cancel.dataset.command = 'cancel-talk'
          cancel.onclick = () => send({ action: 'cancel-talk', id: talk.id, revision: talk.revision }, '已取消预约')
        },
        'danger',
      )
      foot.append(cancel)
    }
  }
  function form() {
    pageTitle('预约演讲')
    const fields = el('div', 'booking-fields')
    function field(label: string, key: 'title' | 'start' | 'end') {
      const wrap = el('label', '', label)
      const input = el('input')
      input.type = key === 'title' ? 'text' : 'datetime-local'
      input.autocomplete = 'off'
      input.setAttribute('aria-label', label)
      input.value = draft[key]
      wrap.append(input)
      fields.append(wrap)
      return input
    }
    const title = field('演讲主题', 'title')
    title.maxLength = 60
    title.placeholder = '填写主题'
    const start = field('开始时间', 'start'),
      end = field('结束时间', 'end')
    const pick = control(
      '提醒成员',
      () => {
        mode = 'members'
        render()
      },
      'recipients',
      'people',
    )
    const text = el(
      'span',
      '',
      picked.size
        ? (guests ?? [])
            .filter((g) => picked.has(g.id))
            .map((g) => g.name)
            .join('、')
        : '只提醒自己',
    )
    pick.append(text, glyph('next'))
    const submit = control(
      '提交预约',
      () => {
        if (!valid()) return
        void send(
          {
            action: 'reserve-talk',
            operationId: draft.operationId,
            title: draft.title.trim(),
            startsAt: beijingSeconds(draft.start),
            endsAt: beijingSeconds(draft.end),
            recipients: [...picked],
          },
          '已预约',
        )
      },
      'primary',
    )
    submit.dataset.command = 'reserve-talk'
    function valid() {
      const a = beijingSeconds(draft.start),
        b = beijingSeconds(draft.end)
      const reason = !(a && b)
        ? '请选择起止时间'
        : a <= now()
          ? '请选择未来的时间'
          : b <= a
            ? '结束时间应晚于开始时间'
            : ''
      submit.disabled = !draft.title.trim() || !!reason
      note(reason || (picked.size ? '提醒自己和 ' + picked.size + ' 位成员' : ''), !!reason)
      return !submit.disabled
    }
    title.oninput = () => {
      draft.title = title.value
      valid()
    }
    start.onchange = () => {
      const a = beijingSeconds(start.value),
        duration = beijingSeconds(draft.end) - beijingSeconds(draft.start)
      if (a && duration > 0) end.value = draft.end = beijingInput(a + duration)
      draft.start = start.value
      valid()
    }
    end.onchange = () => {
      draft.end = end.value
      valid()
    }
    valid()
    fields.append(pick)
    body.append(fields)
    foot.append(status, submit)
  }
  function selectMembers() {
    pageTitle('提醒成员')
    if (!guests) {
      const request = ++version
      busy = true
      body.append(el('div', 'program-empty', '正在读取成员…'))
      void desktop
        ?.request({ action: 'talk-members' })
        .then((response) => {
          if (request !== version || mode !== 'members') return
          if (response.status !== 200 || !Array.isArray(response.body?.members)) throw Error()
          guests = response.body.members
          picked = new Set([...picked].filter((id) => guests!.some((g) => g.id === id)))
          busy = false
          render()
        })
        .catch(() => {
          if (request !== version) return
          busy = false
          const fail = el('div', 'program-empty', '暂时无法读取成员')
          fail.append(control('重试', render, 'subtle'))
          body.replaceChildren(fail)
        })
      return
    }
    const search = el('input')
    search.type = 'search'
    search.placeholder = '搜索剧院成员'
    search.setAttribute('aria-label', search.placeholder)
    const choices = el('div', 'talk-guests')
    function show() {
      choices.replaceChildren()
      for (const g of guests ?? []) {
        if (!g.name.toLowerCase().includes(search.value.trim().toLowerCase())) continue
        const button = control(
          g.name,
          () => {
            if (picked.has(g.id)) picked.delete(g.id)
            else picked.add(g.id)
            button.setAttribute('aria-pressed', String(picked.has(g.id)))
            note('已选 ' + picked.size + ' 人')
          },
          'guest',
        )
        button.setAttribute('aria-pressed', String(picked.has(g.id)))
        button.append(glyph('pick'))
        choices.append(button)
      }
      if (!choices.children.length) choices.append(el('span', '', search.value ? '未找到成员' : '暂无其他剧院成员'))
    }
    search.oninput = show
    show()
    body.append(search, choices)
    note('已选 ' + picked.size + ' 人')
    foot.append(status, control('完成', back, 'primary'))
  }
  async function send(data: object, success: string) {
    if (busy || !desktop) return
    const request = ++version
    busy = true
    const controls = display.querySelectorAll<HTMLInputElement | HTMLButtonElement>('button,input')
    for (const control of controls) control.disabled = true
    note('正在提交…')
    try {
      const response = await desktop.request(data)
      if (request !== version) return
      if (response.status !== 200) {
        if (response.status === 409) {
          nextRefresh = 0
          guests = undefined
        }
        throw Error(response.body?.error || '未能提交，请重试')
      }
      feedback = success
      mode = 'list'
      await load(0)
    } catch (error) {
      if (request !== version) return
      busy = false
      for (const control of controls) control.disabled = false
      note(error instanceof Error ? error.message : '未能提交，请重试', true)
    }
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (!active() || e.isComposing || e.defaultPrevented) return
      if (e.key === 'Escape') {
        e.preventDefault()
        back()
        return
      }
      if (e.key === 'Tab' && !display.hidden) {
        const all = display.querySelectorAll<HTMLElement>('button:enabled,input:enabled')
        const first = all[0],
          last = all[all.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === display)) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    },
    { capture: true, signal },
  )
  return {
    open,
    follow,
    reset,
    get active() {
      return openNow
    },
  }
}
