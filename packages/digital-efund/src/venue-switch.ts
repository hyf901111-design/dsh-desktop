export const venues = ['mcdonalds', 'office', 'theater'] as const
export type Venue = (typeof venues)[number]
export type Presence = { venue: Venue; revision: number; allowed: Venue[] }
// Only a connected, managed scene with a confirmed empty roster is vacant.
export type VacantVenue = { venue: Venue; access: 'elsewhere' | 'closed' | 'unknown' }
export const venueKey = 'ework.digital-efund.venue'
export const toVenue = (value: unknown): Venue =>
  value === 'mcdonalds' || value === 'theater' ? value : 'office'
export function preferredVenue(win: Window): Venue {
  try {
    return toVenue(win.localStorage.getItem(venueKey))
  } catch {
    return 'office'
  }
}
export const inRestaurant = () => document.documentElement.dataset.odysseyVenue === 'mcdonalds'
export const inTheater = () => document.documentElement.dataset.odysseyVenue === 'theater'
export const meetingZone = () => (inTheater() ? '观众席' : inRestaurant() ? '长桌讨论区' : '会议室')
export const placeName = () => (inTheater() ? '剧院' : inRestaurant() ? '门店' : '办公室')
export const venueNames: Record<Venue, string> = { mcdonalds: '餐厅', office: '数字富凯', theater: '方达剧院' }
const paths: Record<Venue, string> = {
  office:
    'M5 2h8a1 1 0 0 1 1 1v18h-3v-5H7v5H4V3a1 1 0 0 1 1-1Zm2 3v3h2V5Zm4 0v3h1.5V5Zm-4 5v3h2v-3Zm4 0v3h1.5v-3ZM16 7h4a1 1 0 0 1 1 1v13h-5v-3h2v-2h-2v-2h2v-2h-2Z',
  theater:
    'M2 5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v11H2zm8 1.3v6.4l5.5-3.2zM1 19a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2H1zm8 0a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2H9zm8 0a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2h-6z',
  mcdonalds:
    'M5 3h14a2 2 0 0 1 1.9 1.4L23 10a3.5 3.5 0 0 1-5.6 2.1A3.6 3.6 0 0 1 12 12a3.6 3.6 0 0 1-5.4.1A3.5 3.5 0 0 1 1 10l2.1-5.6A2 2 0 0 1 5 3Zm-2 11a5 5 0 0 0 3.6-.2A5 5 0 0 0 12 14a5 5 0 0 0 5.4-.2A5 5 0 0 0 21 14v5a2 2 0 0 1-2 2h-4v-5h-4v5H5a2 2 0 0 1-2-2Zm2.5 2v3h3v-3Z',
}
const icon = (path: string) =>
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="' +
  path +
  '"/></svg>'
const chevron = icon(
  'M5.3 9.3a1 1 0 0 1 1.4 0l5.3 5.2 5.3-5.2a1 1 0 0 1 1.4 1.4l-6 6a1 1 0 0 1-1.4 0l-6-6a1 1 0 0 1 0-1.4Z',
)
const check = icon(
  'M4 11.3a1.2 1.2 0 0 1 1.7 0l4 4 8.6-9a1.2 1.2 0 0 1 1.8 1.6L10.6 18a1.2 1.2 0 0 1-1.7 0L4 13a1.2 1.2 0 0 1 0-1.7Z',
)

// The installed app owns its top bar and storage. Standalone uses the same
// control in the corner of the scene. Neither path touches a chat session.
export function mountVenueSwitch(
  doc: Document,
  bar: HTMLElement,
  initial: Venue,
  change: (next: Venue) => void,
  openHome: () => void,
  floating = false,
  move?: (venue: Venue, revision: number) => Promise<void>,
) {
  const win = doc.defaultView!
  const css = doc.createElement('style')
  css.textContent = `
  .od-venue {display:flex; align-items:center; order:2; flex:none; -webkit-app-region:no-drag; color:var(--af-muted,#464649);}
  .od-venue[hidden] {display:none}
  .od-venue[data-floating] {position:fixed; top:13px; left:15px; z-index:3; border-radius:9px;
    background:rgba(255,255,255,.72); backdrop-filter:blur(14px); box-shadow:0 1px 3px #1015200d;}
  [data-night] .od-venue[data-floating] {color:#e5e5e7; background:rgba(47,48,52,.8); color-scheme:dark}
  .od-venue button:is(.od-venue-button,.od-presence-button),.od-venue button.od-venue-home,.od-venue .od-venue-list > button {
    border:none; background:none; box-shadow:none; font:500 13px/1.3 system-ui,sans-serif; color:inherit;
    margin:0; padding:0 8px; height:30px; border-radius:7px; display:flex; align-items:center; gap:6px; cursor:pointer;
    white-space:nowrap; -webkit-app-region:no-drag; min-width:0;
  }
  .od-venue :is(.od-venue-button,.od-presence-button) svg:last-child {width:13px;height:13px}
  .od-venue button.od-venue-home {width:30px; padding:0; justify-content:center}
  .od-venue .od-presence-button[hidden],.od-venue .od-venue-list [hidden] {display:none!important}
  .od-venue button.od-presence-button {margin-left:4px}
  .od-venue .od-presence-button::before {content:''; border-left:1px solid currentColor; opacity:.23; height:14px; margin-left:-8px; margin-right:3px}
  .od-venue .od-presence-button[aria-busy=true] {opacity:.65;cursor:progress}
  .od-venue[data-small] :is(.od-venue-button,.od-presence-button) span {display:none}
  .od-venue[data-small] button:is(.od-venue-button,.od-presence-button) {gap:2px;padding:0 3px}
  .od-venue[data-small] .od-presence-button::before {display:none}
  .od-venue[data-compact] .od-presence-button span {display:none}
  .od-venue button:is(.od-venue-button,.od-presence-button,.od-venue-home):is(:hover,[aria-expanded=true]) {color:var(--af-text,inherit);background:var(--af-control,#8882)}
  .od-venue .od-venue-list {
    position:fixed; inset:auto; margin:0; z-index:12; display:grid; gap:1px; width:151px; padding:5px; box-sizing:border-box;
    color:var(--af-text,light-dark(#2a2a2d,#eee)); background:var(--odyssey-menu,light-dark(#fff,#2c2c2e));
    border:1px solid var(--odyssey-menu-border,light-dark(#0002,#fff2)); border-radius:12px;
    box-shadow:var(--odyssey-menu-shadow,0 7px 25px #08091026); backdrop-filter:var(--odyssey-menu-blur,blur(20px));
  }
  .od-venue .od-venue-list[hidden] {display:none}
  .od-venue .od-venue-list > button {height:34px; gap:9px; width:100%}
  .od-venue .od-venue-list[data-placement] {width:222px; max-width:calc(100vw - 12px)}
  .od-venue .od-venue-list > small {display:block; padding:7px 9px; font:12px/1.55 system-ui,sans-serif; color:var(--af-muted,inherit);opacity:.85}
  .od-venue .od-venue-list > small:first-child {font-weight:600}
  .od-venue .od-venue-list > small:last-child {margin-top:3px;border-top:1px solid var(--af-line,#8883)}
  .od-venue .od-venue-list > button:disabled {cursor:default;opacity:.5}
  .od-venue .od-venue-list > button:disabled::after {content:'未开放';font-size:11px}
  .od-venue .od-venue-list > button:enabled:is(:hover,:focus-visible) {background:var(--odyssey-menu-row,#80808022)}
  .od-venue .od-venue-list > button svg:last-child {margin-left:auto; opacity:0}
  .od-venue .od-venue-list > button[aria-checked=true] svg:last-child {opacity:1}
  .od-venue .od-presence-note {position:fixed;z-index:15;margin:0;border:1px solid var(--af-line,#8883);padding:8px 12px;border-radius:9px;
    max-width:min(285px,calc(100vw - 36px));box-sizing:border-box;background:var(--odyssey-menu,light-dark(#fff,#292929));color:var(--af-text,inherit);
    font:12px/1.5 system-ui,sans-serif;box-shadow:0 4px 20px #0002;pointer-events:none}
  .od-venue button:focus-visible {outline:2px solid var(--af-focus,#6695ea);outline-offset:-2px}
  `
  const box = doc.createElement('div')
  box.className = 'od-venue'
  box.hidden = true
  box.toggleAttribute('data-floating', floating)
  const home = doc.createElement('button')
  home.type = 'button'
  home.className = 'od-venue-home'
  home.title = '返回场景首页'
  home.setAttribute('aria-label', home.title)
  home.innerHTML = icon(
    'M3 5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm10 0a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM3 15a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm10 0a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z',
  )
  home.onclick = () => {
    close()
    openHome()
  }
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'od-venue-button'
  button.setAttribute('aria-haspopup', 'menu')
  button.setAttribute('aria-expanded', 'false')
  const agent = button.cloneNode() as HTMLButtonElement
  agent.className = 'od-presence-button'
  agent.hidden = true
  const pin = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>'
  const note = doc.createElement('div')
  note.className = 'od-presence-note'
  note.setAttribute('role', 'status')
  note.hidden = true
  const title = doc.createElement('small'), help = doc.createElement('small')
  title.textContent = '我的分身出现在哪个场景'
  const menu = doc.createElement('div')
  menu.className = 'od-venue-list'
  if ('showPopover' in menu) menu.setAttribute('popover', 'manual')
  menu.hidden = true
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', '切换场景')
  menu.append(title)
  let trigger = button
  let selected = initial
  let presence: Presence | undefined
  let saving = false, timer = 0
  const choices = venues.map((venue) => {
    const item = doc.createElement('button')
    item.type = 'button'
    item.setAttribute('role', 'menuitemradio')
    item.setAttribute('aria-label', venueNames[venue])
    item.innerHTML = icon(paths[venue]) + venueNames[venue] + check
    item.onclick = () => {
      close(true)
      if (trigger === agent) void choose(venue)
      else if (selected !== venue) change(venue)
    }
    menu.append(item)
    return { venue, item }
  })
  menu.append(help)
  box.append(css, home, button, agent, menu, note)
  bar.append(box)
  function renderOptions() {
    const moving = trigger === agent
    menu.toggleAttribute('data-placement', moving)
    menu.setAttribute('aria-label', moving ? '选择分身所在场景' : '切换场景')
    title.hidden = help.hidden = !moving
    help.textContent = presence?.allowed.length
      ? '分身只在所选场景出现。浏览其他场景不会移动分身。'
      : '当前没有可选场景，请核对主智能体的开放设置和后台显示范围。'
    for (const { venue, item } of choices) {
      item.disabled = moving && !presence?.allowed.includes(venue)
      item.setAttribute('aria-checked', String(!item.disabled && venue === (moving ? presence?.venue : selected)))
    }
  }
  function reflect(value: Venue, remember = true) {
    box.hidden = false
    selected = value
    box.dataset.venue = value
    if (remember)
      try {
        win.localStorage.setItem(venueKey, value)
      } catch {
        /* Disabled storage is OK. */
      }
    button.innerHTML = icon(paths[value]) + '<span>' + venueNames[value] + '</span>' + chevron
    button.title = '切换场景'
    button.setAttribute('aria-label', '切换场景，当前为' + venueNames[value])
    renderOptions()
  }
  function locate(value?: Presence) {
    if (value && presence && value.revision < presence.revision) return
    presence = value
    agent.hidden = !value || !move
    if (!value) {
      if (trigger === agent) close()
      note.hidden = true
      return
    }
    const name = value.allowed.includes(value.venue) ? venueNames[value.venue] : '未入场'
    agent.innerHTML = pin + '<span>分身 · ' + name + '</span>' + chevron
    agent.title = '我的分身所在场景，' + name
    agent.setAttribute('aria-label', agent.title)
    renderOptions()
  }
  function align(element: HTMLElement, source: HTMLElement) {
    const rect = source.getBoundingClientRect()
    element.style.top = rect.bottom + 5 + 'px'
    element.style.left = Math.max(6, Math.min(rect.left, win.innerWidth - element.offsetWidth - 6)) + 'px'
  }
  async function choose(next: Venue) {
    if (!move || saving || !presence || !presence.allowed.includes(next) || next === presence.venue) return
    saving = true
    agent.setAttribute('aria-busy', 'true')
    let text = '分身已移至' + venueNames[next]
    try {
      await move(next, presence.revision)
    } catch (error) {
      text = error instanceof Error ? error.message : '暂时无法确认分身位置。'
    } finally {
      saving = false
      agent.removeAttribute('aria-busy')
    }
    if (!box.isConnected || box.hidden || agent.hidden) return
    note.textContent = text
    note.hidden = false
    align(note, agent)
    win.clearTimeout(timer)
    timer = win.setTimeout(() => { note.hidden = true }, 3600)
  }
  function fit() {
    const width = floating ? win.innerWidth : bar.clientWidth
    box.toggleAttribute('data-small', width < (floating ? 460 : 520))
    box.toggleAttribute('data-compact', width < (floating ? 620 : 670))
    if (!menu.hidden) align(menu, trigger)
    if (!note.hidden) align(note, agent)
  }
  const close = (focus = false) => {
    if (!menu.hidden) menu.hidePopover?.()
    menu.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (focus) trigger.focus({ preventScroll: true })
  }
  const open = (source: HTMLButtonElement) => {
    if (source === agent && saving) return
    if (!menu.hidden) close()
    note.hidden = true
    trigger = source
    renderOptions()
    menu.hidden = false
    menu.showPopover?.()
    fit()
    source.setAttribute('aria-expanded', 'true')
    const enabled = choices.filter(c => !c.item.disabled)
    const picked = enabled.find(c => c.item.getAttribute('aria-checked') === 'true') ?? enabled[0]
    picked?.item.focus({ preventScroll: true })
  }
  for (const source of [button,agent]) source.onclick = () => {
    if (!menu.hidden && trigger === source) close()
    else open(source)
  }
  box.onkeydown = (e) => {
    if (e.key === 'Escape' && !menu.hidden) close(true)
    else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      if (menu.hidden) open(doc.activeElement === agent ? agent : button)
      else {
        const enabled = choices.filter(c => !c.item.disabled)
        const j = enabled.findIndex(({ item }) => item === doc.activeElement)
        const n = enabled.length
        const next = (j + (e.key === 'ArrowUp' ? -1 : 1) + n) % n
        enabled[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : next]?.item.focus()
      }
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  const outside = (e: Event) => {
    if (!box.contains(e.target as Node)) close()
  }
  const blur = () => close()
  const resize = new win.ResizeObserver(fit)
  resize.observe(bar)
  doc.addEventListener('pointerdown', outside, true)
  doc.addEventListener('focusin', outside, true)
  win.addEventListener('blur', blur)
  fit()
  return {
    reflect,
    locate,
    hide() {
      note.hidden = true
      close()
      box.hidden = true
    },
    dispose() {
      win.clearTimeout(timer)
      resize.disconnect()
      doc.removeEventListener('pointerdown', outside, true)
      doc.removeEventListener('focusin', outside, true)
      win.removeEventListener('blur', blur)
      box.remove()
    },
  }
}
