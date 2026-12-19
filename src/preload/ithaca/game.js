import display from './ithaca-display.woff2?inline'
import style from './frame.css?raw'
import voyage from './voyage.webp?inline'
import day from './day.webp?inline'
import portraits from './cards.webp?inline'
import shore from './shore.webp?inline'
import legends from './legends.webp?inline'
import homecoming from './return.webp?inline'
import chest from './chest.webp?inline'
import { collection, rank, settle, openChest, owned, usableDeck, MAX_LEVEL } from './progress.js'
import { cards, factions, meanCost, defaultDeck } from './cards.js'
import { ROUND, EXTRA, DT, battle, deploy, tick, refusal, score, clamp } from './battle.js'
import { rivals } from './rivals.js'
import { arena, figurine, W, H, point } from './render.js'
import { lyre } from './audio.js'
import { icon } from './glyphs.js'

const storageKey = 'odyssey.ithaca.v1'
const PAGE_SIZE = 8
const categories = { all: '全部', unit: '角色', spell: '法术', building: '建筑' }
const SLOTS = defaultDeck.length
function readSettings(storage) {
  let state
  try {
    state = JSON.parse(storage ? storage.read() : localStorage.getItem(storageKey))
  } catch {}
  const progress = collection(state?.progress)
  return {
    progress,
    deck: usableDeck(progress, state?.deck) ? state.deck : defaultDeck.slice(),
    level: [0, 1, 2].includes(state?.level) ? state.level : 0,
    mute: state?.mute === true,
    victories: factions.map((_, i) =>
      Number.isSafeInteger(state?.victories?.[i]) ? clamp(state.victories[i], 0, 9999) : 0,
    ),
  }
}
const clock = (t) => [Math.floor(t / 60), Math.floor(t) % 60].map((n) => String(n).padStart(2, '0')).join(':')
const action = (act, name, content, cls = '', extra = '') =>
  `<button type="button" class="${cls}" aria-label="${name}" data-do="${act}" ${extra}>${content}</button>`
const round = (act, name, symbol = act, extra = '') => action(act, name, icon(symbol), 'round ' + extra)
const portrait = (id) =>
  `style="--x:${((id % 4) * 100) / 3}%;--y:${(Math.floor((id % 16) / 4) * 100) / 3}%;--atlas:var(--sheet${Math.floor(id / 16)})"`
const stats = (items) =>
  '<div class="stats">' + items.map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('') + '</div>'
function card(id, act = '', index = -1, locked = false, recent = false) {
  const c = cards[id],
    name = c.name
  const content = `<span class="cardFace">
    <span class="picture"><span class="portrait" ${portrait(id)}></span></span>
    <span class="cost">${c.cost}</span><span class="name">${c.label}</span>
    ${locked ? `<i>${icon('lock', 13)}</i>` : recent ? '<i class="new">新</i>' : ''}
  </span>`
  const cls = 'card ' + c.type + (locked ? ' locked' : '')
  if (!act) return `<div class="${cls}">${content}</div>`
  const prefix =
    act === 'pick' && !locked
      ? index < 0
        ? '候选 '
        : '出战第 ' + (index + 1) + ' 张 '
      : act === 'slot'
        ? '手牌 ' + (index + 1) + ' '
        : '查看'
  return action(
    act,
    prefix + name + (name === c.label ? '' : '，' + c.label) + '，' + c.cost + ' 神力' + (locked ? '，未解锁' : ''),
    content,
    cls,
    `data-id="${id}" data-at="${index}" title="${name} · ${c.text}"`,
  )
}
function pack(deck, act) {
  return '<div class="pack">' + Array.from({ length: SLOTS }, (_, i) => card(deck[i], act, i)).join('') + '</div>'
}
const caption = (deck) =>
  `<strong>出战卡组</strong><span class="avg" title="平均神力">${icon('crystal', 13)}${deck.length ? meanCost(deck) : '—'}</span>`
const hint = (title, body, symbol) =>
  `<div class="tips">${icon(symbol, 23)}<div><h3>${title}</h3><p>${body}</p></div></div>`

export function mountIthaca(shadow, storage) {
  const shell = shadow.host,
    doc = shell.ownerDocument
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const face = new FontFace('Ithaca Display', 'url("' + display + '") format("woff2")')
  doc.fonts.add(face)
  void face.load().catch(() => {})
  const setting = readSettings(storage),
    opponents = rivals(),
    audio = lyre()
  const atlas = [portraits, legends, homecoming].map((url) => {
    const img = new Image()
    img.src = url
    return img
  })
  if (setting.mute) audio.mute(true)
  shadow.innerHTML = `<style>${style}</style><section class="stage" tabindex="0" aria-label="伊萨卡之战">
    <div class="screen"></div><div class="layer modal" hidden></div><div class="notice" role="status" hidden></div><div class="saveAlert" role="alert" hidden>未能保存进度，请检查本地存储</div></section>`
  const $ = (s) => shadow.querySelector(s)
  const stage = $('.stage'),
    screen = $('.screen'),
    modal = $('.modal'),
    notice = $('.notice')
  for (const [k, src] of Object.entries({
    sheet0: portraits,
    sheet1: legends,
    sheet2: homecoming,
    voyage,
    day,
    shore,
    chest,
  }))
    stage.style.setProperty('--' + k, 'url("' + src + '")')
  const size = new ResizeObserver(() => {
    const scale = Math.min(shell.clientWidth / 396, shell.clientHeight / 704)
    stage.style.transform = 'scale(' + scale + ')'
  })
  size.observe(shell)
  const aim = { slot: -1, pointer: null }
  let mode = 'lobby',
    draft = [],
    filter = 'all',
    dialog = '',
    model,
    field,
    g,
    view,
    paused = false,
    active = true,
    drag
  let page = 0,
    latest = false,
    summary
  let frame = 0,
    start = 0,
    bank = 0,
    noticeTimer,
    saveTimer,
    ending = 0,
    disposed = false,
    restoreFocus
  let lastClock = '',
    lastPower = -1
  function save() {
    try {
      const data = JSON.stringify(setting)
      if (!storage) localStorage.setItem(storageKey, data)
      else if (!storage.write(data)) throw Error('Save unavailable')
      $('.saveAlert').hidden = true
    } catch {
      const warning = $('.saveAlert')
      warning.hidden = false
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        warning.hidden = true
      }, 5000)
    }
  }
  const soundKey = () => round('mute', setting.mute ? '开启声音' : '静音', setting.mute ? 'silent' : 'sound')
  function message(text, cls = '', ms = 1700) {
    clearTimeout(noticeTimer)
    notice.className = 'notice ' + cls
    notice.hidden = !text
    notice.textContent = text
    if (text)
      noticeTimer = setTimeout(() => {
        notice.hidden = true
      }, ms)
  }
  function close() {
    model?.dispose()
    model = null
    modal.hidden = true
    modal.innerHTML = ''
    dialog = ''
    if (active && restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true })
    restoreFocus = null
  }
  function sheet(kind, content, closable = true, cls = '') {
    if (!dialog) restoreFocus = shadow.activeElement
    model?.dispose()
    model = null
    dialog = kind
    message('')
    modal.innerHTML = `<div class="panel ${cls}" role="dialog" aria-modal="true" aria-labelledby="ith-title">${closable ? round('close', '关闭', 'close', 'close') : ''}${content}</div>`
    modal.hidden = false
    screen.inert = true
    const title = modal.querySelector('h2')
    if (title) title.id = 'ith-title'
    if (active) modal.querySelector('button')?.focus({ preventScroll: true })
  }
  function dismiss() {
    screen.inert = false
    close()
    if (mode === 'lobby') weather()
  }
  function leave() {
    releaseCard()
    cancelAnimationFrame(frame)
    clearTimeout(ending)
    view?.dispose()
    view = null
    g = null
    field = null
    paused = false
    resetAim()
    screen.inert = false
    close()
    message('')
  }
  function journey() {
    const { level, pending } = rank(setting.progress)
    return action(
      'rank',
      pending ? '打开卡牌宝箱，剩余 ' + pending + ' 个' : '查看升级进度',
      icon('chest', 20) + (pending ? '开箱 ×' + pending : '等级 ' + level),
      'journey' + (pending ? ' ready' : ''),
      'title="战斗升级，开启卡牌宝箱"',
    )
  }
  function meter() {
    const { level, into, need, complete } = rank(setting.progress)
    return `<div class="levelMeter"><span>等级 ${level}</span>
      <div class="xpTrack"><div style="width:${complete ? 100 : (100 * into) / need}%"></div></div>
      <span>${complete ? '已满级' : into + ' / ' + need}</span></div>`
  }
  function ledger() {
    const { owned: count, complete, pending } = rank(setting.progress)
    sheet(
      'ledger',
      `<h2>卡牌宝箱</h2><div class="treasureSpot"><div class="chestIcon"></div></div>
      ${meter()}${stats([
        ['已收集', count + ' / ' + cards.length],
        ['待开启', pending],
        ['最高等级', MAX_LEVEL],
      ])}
      ${
        complete
          ? '<p>你已收齐全部卡牌。自由组合你的 8 张牌，挑战不同的对手。</p>'
          : hint(
              '每升一级，获得一个宝箱',
              '每箱必得 2 张未拥有的牌。赢下初阵、进阶、艰险对战，分别获得 110、135、160 点经验。',
              'cards',
            ) +
            hint('打完对战才有经验', '出牌至少 2 次，战败或平局也有经验。中途退出没有奖励。进度保存在本机。', 'twin')
      }
      ${action('close', '知道了', '知道了', 'heroButton')}`,
    )
  }
  let taps = 0
  function treasury() {
    const { pending, level } = rank(setting.progress)
    if (!pending) {
      ledger()
      return
    }
    taps = 0
    sheet(
      'unseal',
      `<h2>卡牌宝箱</h2><p>等级 ${level}　·　待开启 ${pending} 个</p>
      ${action('knock', '敲击宝箱', `<span class="chestIcon"></span><span class="locks">${'<i></i>'.repeat(3)}</span><b>点按宝箱 3 次</b>`, 'knock')}
      <p>必得两张新卡牌</p>
      ${action('home', '稍后开启', '稍后开启', 'secondary')}`,
      false,
      'treasury',
    )
  }
  function knock() {
    if (dialog !== 'unseal' || taps >= 3) return
    taps++
    const chest = $('.knock')
    chest.querySelectorAll('i')[taps - 1].classList.add('lit')
    chest.querySelector('b').textContent = '再点 ' + (3 - taps) + ' 次'
    if (taps < 3) {
      audio.play('knock', {}, taps)
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        chest
          .querySelector('.chestIcon')
          .animate(
            [
              { transform: 'translateY(0)' },
              { transform: 'translate(-5px,-9px) rotate(-5deg)' },
              { transform: 'translate(6px,-4px) rotate(4deg)' },
              { transform: 'translateX(-3px) rotate(-1deg)' },
              { transform: 'translateY(0)' },
            ],
            { duration: 320 },
          )
      return
    }
    const reward = openChest(setting.progress)
    if (!reward) {
      lobby()
      return
    }
    setting.progress = reward.progress
    save()
    audio.play('reveal')
    const remaining = rank(setting.progress).pending
    const gems = Array.from(
      { length: 22 },
      (_, i) => `<i style="--angle:${i * 137.5}deg;--dist:${84 + (i % 8) * 12}px;--delay:${(i % 7) * 0.04}s"></i>`,
    ).join('')
    sheet(
      'reward',
      `<h2>获得新卡牌</h2>
      <div class="unlocked">${reward.drawn.map((id) => `<div>${card(id)}<small>${cards[id].name === cards[id].label ? cards[id].role : cards[id].name}</small></div>`).join('')}</div>
      <div class="lid"><div class="chestIcon"></div>${gems}</div>
      <p>已收集 ${rank(setting.progress).owned} / ${cards.length} 张卡牌</p>
      ${remaining ? action('rank', '继续开箱', '继续开箱 · ' + remaining, 'heroButton') : ''}
      ${action('newCards', '编入卡组', '编入卡组', remaining ? 'secondary' : 'heroButton')}
      ${action('home', '返回大厅', '返回大厅', 'secondary')}`,
      false,
      'treasury reward',
    )
  }
  function edit(recent = false) {
    leave()
    draft = setting.deck.slice()
    filter = 'all'
    page = 0
    audio.score('home')
    history = []
    picked = null
    latest = recent
    forge()
  }

  function lobby() {
    leave()
    mode = 'lobby'
    audio.score('home')
    if (active && doc.hasFocus()) audio.resume()
    screen.className = 'screen lobby'
    screen.innerHTML = `<header class="lobbyHead">
      <b lang="en">ODYSSEY · III</b>${journey()}${round('rules', '对战规则', 'help')}${soundKey()}
    </header>
    <div class="cover bordered">
      <h1 lang="en" aria-label="伊萨卡之战">Battle for Ithaca</h1>
      <button type="button" data-do="intel" class="illustration" aria-label="查看对手卡组" tabindex="-1"></button><canvas class="weather" width="376" height="500" aria-hidden="true"></canvas>
      <i class="corners"></i>
    </div>
    <div class="menu bordered">
      <div class="opponent"></div>
      <div class="actions">${action('go', '开始对战', '开始对战', 'heroButton')}
        <div class="deckPeek">${action('edit', '编辑卡组', '编辑卡组', 'secondary')}
        <div class="fan" aria-label="出战卡组预览">${setting.deck.map((id, i) => card(id, 'info', i)).join('')}</div></div>
      </div>
    </div>`
    // Keep the fan open while crossing the opponent row, without laying a
    // transparent hit target over that row or the edit button.
    const menu = $('.menu')
    $('.deckPeek').addEventListener('pointerenter', () => menu.classList.add('peek'))
    menu.addEventListener('pointerleave', () => menu.classList.remove('peek'))
    opponent()
    weather()
  }
  function opponent() {
    const { level } = setting,
      f = factions[level]
    $('.illustration').style.setProperty('--scene', level * 50 + '%')
    if (!reduced.matches)
      $('.illustration').animate([{ opacity: 0.1 }, { opacity: 1 }], { duration: 380, easing: 'steps(8)' })
    $('.opponent').innerHTML =
      action('prev', '上一位对手', icon('back', 21)) +
      action(
        'intel',
        '了解对手' + f.name,
        `<span class="opName"><strong>${f.name}</strong><small>${f.level}</small></span>
         <span class="story">${['他举起巨石，挡住了归乡的船。', '酒已倒满。别让你的战士饮下它。', '浪头越过城墙，海神正在索债。'][level]}</span>`,
        'faction',
      ) +
      action('next', '下一位对手', icon('next', 21))
  }
  function weather(t = 0) {
    cancelAnimationFrame(frame)
    if (mode !== 'lobby' || disposed || !active || dialog || doc.hidden || reduced.matches) return
    if (!t || t - start > 62) {
      start = t
      const c = $('.weather').getContext('2d'),
        night = setting.level,
        time = t * 0.001
      c.clearRect(0, 0, 376, 500)
      c.fillStyle = '#fff'
      for (let i = 0; i < 66; i++) {
        const speed = night === 2 ? 2.53 : 1
        const beat = (time * (0.15 + (i % 6) * 0.054) * speed + i * 0.637) % 1
        const x =
          (i * 109 + Math.round(beat * (night === 2 ? -79 : 42) + 9 * Math.sin(time * (1 + (i % 3) * 0.5) + i)) + 376) %
          376
        const y = Math.round(night === 2 ? beat * 510 : (i * 77 + 520 - beat * (night === 1 ? 122 : 68)) % 500)
        if (beat < 0.08 || beat > 0.9 || y < 18) continue
        if (night === 2) {
          for (let k = 0; k < 5; k++) c.fillRect(x - (k >> 1), y + k, 1, 1)
        } else {
          c.fillRect(x, y, i % 6 ? 1 : 2, 1)
          if (i % 4 === 0 && beat > 0.4 && beat < 0.52) {
            c.fillRect(x - 2, y, 5, 1)
            c.fillRect(x, y - 2, 1, 5)
          }
        }
      }
      for (let i = 0; i < 30; i++) {
        const phase = (time * 0.71 + i * 0.789) % 1
        const x = ((i * 67) % 376) + Math.round(phase * 16)
        const y = 464 + ((i * 5) % 36) + Math.round(3 * Math.sin(phase * 6.28))
        c.fillRect(x, y, Math.round(6 * Math.sin(phase * Math.PI)), 1)
      }
    }
    frame = requestAnimationFrame(weather)
  }

  function rules() {
    sheet(
      'rules',
      `<h2>对战规则</h2>
      ${hint('摧毁对岸的王宫', '我方在下，实心血条。敌方在上，斜纹血条。攻破一座哨塔，就能在这条路过桥部署。', 'castle')}
      ${hint('组建 8 张牌的队伍', '前 4 张是起手牌。打出一张，下一张补入手中。在卡组里点两次牌查看能力。', 'cards')}
      ${hint('花费神力出牌', '把手牌拖到场内，也可以点牌后再点位置。角色自动进攻，法术可打全场。神力最多 10 点。', 'crystal')}
      ${hint('两分钟决胜', '最后 30 秒神力加速。时间到，存活据点多的一方胜。持平则加时 30 秒，先破塔者胜，仍平则比据点总生命。', 'twin')}
      ${hint('升级开箱', '升一级就能开一个宝箱，必得两张新牌。点大厅顶部的等级查看进度。', 'crown')}
      ${action('close', '知道了', '知道了', 'heroButton')}`,
    )
  }
  function intel() {
    const f = factions[setting.level]
    sheet(
      'intel',
      `<h2>${f.name}</h2><h3>${f.map} · ${f.level}　${setting.victories[setting.level]} 胜</h3>
      <p>${f.desc}</p><div class="bar">${icon('cards', 17)}本局对手卡组</div>
      ${pack(opponents.scout(setting.level).deck, '')}${action('close', '返回', '返回', 'heroButton')}`,
      true,
      'replace',
    )
  }
  let picked = null,
    history = [],
    handDrag = null,
    lastWheel = -Infinity

  function candidates() {
    const p = setting.progress
    const newest = p.earned.slice().reverse()
    return newest
      .map((id) => cards[id])
      .concat(cards.filter((c) => !newest.includes(c.id)))
      .filter((c) => !draft.includes(c.id) && (filter === 'all' || filter === c.type))
  }
  function forge() {
    dismiss()
    mode = 'forge'
    screen.className = 'screen forge'
    const p = setting.progress,
      displayed = candidates()
    const pages = Math.max(1, Math.ceil(displayed.length / PAGE_SIZE))
    page = clamp(page, 0, pages - 1)
    const items = displayed.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
    const pager =
      pages === 1
        ? ''
        : action('minus', '上一页卡牌', icon('back', 20), '', page ? '' : 'disabled') +
          Array.from({ length: pages }, (_, i) =>
            action(
              'page',
              '第 ' + (i + 1) + ' 页卡牌',
              '<i></i>',
              page === i ? 'current' : '',
              `data-at="${i}"${page === i ? ' aria-current="page"' : ''}`,
            ),
          ).join('') +
          action('plus', '下一页卡牌', icon('next', 20), '', page + 1 < pages ? '' : 'disabled')
    screen.innerHTML = `<header class="cap">${action('back', '返回', icon('back', 22) + '返回')}<h2 lang="en">War Deck</h2>
      ${action('undo', '撤销上次换牌', icon('reset', 16) + '撤销', '', history.length ? '' : 'disabled')}</header>
      <div class="bar">${caption(draft)}<small class="instruction">首行是起手牌</small></div>${pack(draft, 'pick')}
      <div class="guide bordered" aria-live="polite"></div>
      <div class="filter"><strong>卡牌库 <small>${rank(p).owned} / ${cards.length}</small></strong>
      ${Object.entries(categories)
        .map(([v, name]) =>
          action(
            'filter',
            name,
            name,
            filter === v ? 'active' : '',
            `data-group="${v}" aria-pressed="${filter === v}"`,
          ),
        )
        .join('')}</div>
      <div class="pool pack">${items.map((c) => card(c.id, 'pick', -1, !owned(p, c.id), latest && p.earned.slice(-2).includes(c.id))).join('') || '<p>这类卡牌已全部上阵</p>'}</div>
      <nav class="pager" aria-label="卡牌翻页">${pager}</nav>
      <div class="save">${action('default', '恢复默认卡组', '恢复默认', 'secondary', draft.join() === defaultDeck.join() ? 'disabled' : '')}
        ${action('save', '保存卡组', '保存卡组', 'heroButton', usableDeck(p, draft) ? '' : 'disabled')}</div>`
    selection()
  }
  function selection() {
    for (const btn of screen.querySelectorAll('[data-do="pick"]')) {
      const chosen = picked === Number(btn.dataset.id)
      btn.classList.toggle('chosen', chosen)
      btn.setAttribute('aria-pressed', String(chosen))
    }
    const c = cards[picked]
    $('.instruction').textContent = c ? (draft.includes(c.id) ? '选一张牌互换' : '选择要替换的出战牌') : '首行是起手牌'
    $('.guide').innerHTML = c
      ? `<div><strong>${c.name}</strong><small>${c.role}${c.air && c.type === 'unit' ? ' · 可对空' : ''}</small><p>${c.text.split(/[。；]/)[0]}</p></div>
      ${action('info', '查看' + c.name + '详情', '详情' + icon('next', 14), 'read', `data-id="${c.id}"`)}`
      : `<div class="intro">${icon('cards', 22)}<div><b>把下方的牌拖进卡组</b><p>也可以各点一张互换，点两次查看详情</p></div></div>`
  }
  function clearPick() {
    picked = null
    if (mode === 'forge' && $('.guide')) selection()
  }
  function adjust(next, undo = false) {
    if (!usableDeck(setting.progress, next) || draft.join() === next.join()) return
    if (!undo) {
      history.push(draft)
      if (history.length > 32) history.shift()
    }
    const focus = shadow.activeElement?.matches(':focus-visible') ? shadow.activeElement.dataset.id : null
    const prior = draft
    const before = new Map(
      [...screen.querySelectorAll('[data-do="pick"]')].map((el) => [el.dataset.id, el.getBoundingClientRect()]),
    )
    draft = next
    picked = null
    forge()
    if (focus) screen.querySelector('[data-id="' + focus + '"]')?.focus({ preventScroll: true })
    audio.play('swap')
    if (reduced.matches) return
    // Reuse actual positions so animation follows a swap even in a resized panel.
    const scale = stage.getBoundingClientRect().width / W
    if (!scale) return
    for (const el of screen.querySelectorAll('[data-do="pick"]')) {
      const from = before.get(el.dataset.id),
        to = el.getBoundingClientRect()
      if (!from || Math.abs(from.top - to.top) + Math.abs(from.left - to.left) < 2) continue
      const x = (from.left - to.left) / scale,
        y = (from.top - to.top) / scale
      const moves = prior.includes(+el.dataset.id) || draft.includes(+el.dataset.id)
      el.animate(
        [
          { transform: `translate(${x}px,${y}px)`, zIndex: moves ? 8 : 0 },
          {
            transform: `translate(${x * 0.43}px,${y * 0.43 - (moves ? 12 : 0)}px) rotate(${moves ? Math.sign(y || x) * 4 : 0}deg)`,
            zIndex: moves ? 8 : 0,
            offset: 0.47,
          },
          { transform: 'none', zIndex: moves ? 8 : 0 },
        ],
        { duration: moves ? 286 : 174, easing: 'cubic-bezier(.21,.63,.28,1)' },
      )
    }
  }
  function swap(a, b) {
    if (!owned(setting.progress, a) || !owned(setting.progress, b) || a === b) return false
    if (!draft.includes(a) && !draft.includes(b)) return false
    adjust(draft.map((id) => (id === a ? b : id === b ? a : id)))
    return true
  }
  function pick(id) {
    if (!owned(setting.progress, id) || id === picked) {
      examine(id)
      return
    }
    if (picked !== null && swap(picked, id)) return
    picked = id
    selection()
  }
  function grip(e) {
    const button = e.target.closest('[data-do="pick"]:not(.locked)')
    if (!active || dialog || !button || !e.isPrimary || e.button !== 0) return
    releaseCard()
    audio.wake()
    // Capture only after the pointer crosses the drag threshold. Normal
    // clicks, pen taps and keyboard activation all use the same pick path.
    handDrag = { button, id: +button.dataset.id, pointer: e.pointerId, x: e.clientX, y: e.clientY }
  }
  function moveCard(e) {
    const grip = handDrag
    if (grip.pointer !== e.pointerId) return
    if (!e.buttons) {
      releaseCard()
      return
    }
    if (!grip.ghost) {
      if (Math.hypot(e.clientX - grip.x, e.clientY - grip.y) < 5) return
      stage.setPointerCapture(grip.pointer)
      const ghost = doc.createElement('div')
      ghost.className = 'lift'
      ghost.setAttribute('aria-hidden', 'true')
      ghost.innerHTML = card(grip.id)
      grip.ghost = ghost
      grip.button.classList.add('held')
      stage.append(ghost)
      audio.play('deal')
    }
    const box = stage.getBoundingClientRect(),
      scale = box.width / W
    if (scale <= 0) return
    grip.ghost.style.transform = `translate(${(e.clientX - box.left) / scale - 42}px,${(e.clientY - box.top) / scale - 59}px) rotate(-5deg)`
    const candidate = shadow.elementFromPoint(e.clientX, e.clientY)?.closest('[data-do="pick"]:not(.locked)')
    const target =
      candidate && candidate !== grip.button && (draft.includes(grip.id) || draft.includes(+candidate.dataset.id))
        ? candidate
        : null
    if (target !== grip.target) {
      grip.target?.classList.remove('landing')
      target?.classList.add('landing')
      grip.target = target
    }
  }
  function releaseCard(e) {
    const grip = handDrag
    if (!grip || (e && e.pointerId !== grip.pointer)) return
    handDrag = null
    grip.ghost?.remove()
    grip.button.classList.remove('held')
    grip.target?.classList.remove('landing')
    if (stage.hasPointerCapture(grip.pointer)) stage.releasePointerCapture(grip.pointer)
    if (e?.type === 'pointerup' && grip.ghost && grip.target) swap(grip.id, +grip.target.dataset.id)
  }
  function turnPage(change) {
    const target = clamp(page + change, 0, Math.max(0, Math.ceil(candidates().length / PAGE_SIZE) - 1))
    if (page === target) return
    if (!draft.includes(picked)) picked = null
    page = target
    forge()
    audio.play('deal')
    if (!reduced.matches)
      $('.pool').animate(
        [
          { transform: `translateX(${18 * Math.sign(change)}px)`, opacity: 0.28 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 190 },
      )
  }

  function attributes(c) {
    if (c.type === 'spell') {
      const trait = { 25: '治疗', 26: '护盾', 42: '召唤数', 43: '持续秒数' }[c.id] || '总伤害'
      return [
        [trait, c.power],
        ['半径', c.radius],
        ['延迟', c.delay + ' 秒'],
      ]
    }
    if (c.type === 'building' && !c.power)
      return [
        ['生命', c.hp],
        ['存在', c.life + ' 秒'],
        c.id === 31 ? ['半径', c.range] : c.period ? ['间隔', c.period + ' 秒'] : ['神力', c.cost],
      ]
    return [
      ['生命', c.hp],
      [c.id === 15 ? '治疗' : '伤害', c.power],
      ['射程', c.range],
      [c.life ? '存在' : '攻击间隔', (c.life || c.period) + ' 秒'],
    ]
  }
  function examine(id, rotate = false) {
    const c = cards[id],
      deck = mode === 'lobby' ? setting.deck : draft
    const flag = deck.includes(id),
      locked = !owned(setting.progress, id)
    const extra = `data-id="${id}"`
    const label = mode === 'lobby' ? '编辑卡组' : flag ? '选择这张出战牌' : '选择替换位置'
    const preview = rotate
      ? '<div class="model"><canvas aria-label="旋转查看模型"></canvas><small>拖动旋转</small></div>'
      : `<div class="artwork portrait" ${portrait(id)}></div>`
    sheet(
      'detail',
      `<h2>${c.name}</h2><div class="features">${preview}</div>
      ${c.type === 'spell' ? '' : action(rotate ? 'info' : 'rotate', rotate ? '查看原画' : '查看 3D 模型', icon(rotate ? 'cards' : 'reset', 15) + (rotate ? '查看原画' : '查看 3D 模型'), 'modeSwitch', extra)}
      <div class="classification">${icon('crystal', 15)} ${c.cost}　${categories[c.type]} · ${c.role}${c.air && c.type !== 'spell' ? ' · 可对空' : ''}${c.count > 1 ? ' · ' + c.count + ' 个单位' : ''}</div>
      ${stats(attributes(c))}<p>${c.text}</p>
      ${
        locked
          ? '<div class="lockNotice">' + icon('lock', 16) + '战斗升级后，开启卡牌宝箱解锁</div>'
          : action(mode === 'lobby' ? 'edit' : 'equip', label, label, 'heroButton', extra)
      }`,
      true,
      'detail',
    )
    if (rotate) {
      model = figurine($('.model canvas'), c)
      if (!model) {
        examine(id)
        $('.modeSwitch').remove()
        message('当前设备不支持 3D 展示')
      }
    }
  }

  function begin() {
    leave()
    if (!usableDeck(setting.progress, setting.deck)) setting.deck = defaultDeck.slice()
    mode = 'match'
    const rival = opponents.draw(setting.level)
    g = battle(setting.deck, setting.level, rival.seed, rival.deck)
    const f = factions[g.level]
    screen.className = 'screen match'
    screen.innerHTML = `<header class="matchhead"><div class="portrait" ${portrait(f.id)}></div>
      <span class="enemy">${f.name}</span>
      <div class="clock">02:00</div>${soundKey()}${round('pause', '暂停游戏')}</header>
      <div class="field" role="application" aria-label="伊萨卡战场，选择手牌后在下方领地部署">
        <canvas data-ground></canvas><canvas data-world></canvas><canvas data-vfx></canvas>
      </div>
      <div class="rack"><div class="energy">${icon('crystal', 21)}<span class="power">6</span>
        <div class="charge" role="meter" aria-label="神力" aria-valuemin="0" aria-valuemax="10"><div></div></div>
        <span class="label">神力</span></div><div class="hand"></div></div>`
    field = $('.field')
    view = arena(field, atlas)
    lastPower = -1
    lastClock = ''
    drawCards()
    paint(0)
    start = performance.now()
    bank = 0
    audio.score('march', setting.level)
    audio.play('start')
    message('拖动手牌到下半场，攻占对岸王宫', '', 3450)
    stage.focus({ preventScroll: true })
    frame = requestAnimationFrame(loop)
  }
  function drawCards(dealt = -1) {
    const p = g.sides[1]
    $('.hand').innerHTML =
      `<div class="next"><small>下一张</small>${card(p.queue[0])}</div>` +
      p.hand.map((id, slot) => card(id, 'slot', slot)).join('')
    handTone()
    if (dealt !== -1 && !reduced.matches) {
      const next = $('.next').getBoundingClientRect(),
        slot = $('[data-do="slot"][data-at="' + dealt + '"]'),
        rect = slot.getBoundingClientRect(),
        scale = stage.getBoundingClientRect().width / W
      if (scale)
        slot.animate(
          [
            { transform: 'translateX(' + (next.left - rect.left) / scale + 'px) scale(.58)', opacity: 0.56 },
            { transform: 'translateY(-6px)', opacity: 1, offset: 0.78 },
            { transform: 'none' },
          ],
          { duration: 258, easing: 'cubic-bezier(.2,.8,.38,1)' },
        )
    }
  }
  function handTone() {
    const p = g.sides[1]
    for (const btn of shadow.querySelectorAll('[data-do="slot"]')) {
      const selected = aim.slot === Number(btn.dataset.at)
      btn.classList.toggle('chosen', selected)
      btn.classList.toggle('dormant', cards[btn.dataset.id].cost > p.energy)
      btn.setAttribute('aria-pressed', String(selected))
    }
    field.classList.toggle('armed', aim.slot >= 0)
  }
  function resetAim() {
    if (drag && stage.hasPointerCapture(drag.id)) stage.releasePointerCapture(drag.id)
    drag = null
    aim.slot = -1
    aim.pointer = null
    if (field) handTone()
  }
  function choose(slot) {
    if (slot === aim.slot) {
      resetAim()
      message('')
      return
    }
    const player = g.sides[1],
      card = cards[player.hand[slot]]
    aim.slot = slot
    aim.pointer = null
    handTone()
    if (card.cost > player.energy) {
      message('神力不足 · 需要 ' + card.cost + ' 点', 'warn', 1050)
      audio.play('no')
    } else {
      message(card.name + ' · ' + card.role, '', 1200)
      audio.play('select')
    }
  }
  function paint(dt) {
    const player = g.sides[1]
    const now = Math.max(0, Math.ceil((g.overtime ? ROUND + EXTRA : ROUND) - g.time - 0.0001))
    const timer = (g.overtime ? '加时' : '') + now
    if (lastClock !== timer) {
      $('.clock').innerHTML = (g.overtime ? '<em>加时</em>' : '') + clock(now)
      $('.clock').classList.toggle('ot', g.overtime || now <= 10)
      lastClock = timer
    }
    if (lastPower !== Math.floor(player.energy)) {
      $('.power').textContent = String(Math.floor(player.energy))
      $('.charge').setAttribute('aria-valuenow', String(Math.floor(player.energy)))
      lastPower = Math.floor(player.energy)
      handTone()
    }
    $('.charge>div').style.transform = 'scaleX(' + player.energy / 10 + ')'
    const events = g.events.splice(0)
    for (const ev of events) {
      if (ev.type === 'double') {
        $('.energy .label').textContent = '神力 ×2'
        audio.score('rush')
      }
      if (ev.type === 'overtime' || ev.type === 'double') {
        message(ev.type === 'double' ? '神力加倍' : '加时 · 先破塔者胜', 'banner')
        audio.play('start')
      }
      if (ev.type === 'fall' && ev.id === -1)
        message(ev.side === 1 ? '我方哨塔陷落' : '破塔 · 该路可过桥部署', 'banner')
      audio.play(ev.type, ev)
    }
    view.draw(g, aim, dt, events)
  }
  function loop(t) {
    if (!active || paused || !g || disposed || g.result) return
    const dt = clamp((t - start) / 1000, 0, 0.2)
    if (dt < 0.014) {
      frame = requestAnimationFrame(loop)
      return
    }
    start = t
    bank += dt
    while (bank >= DT && !g.result) {
      tick(g)
      bank -= DT
    }
    paint(dt)
    if (g.result) {
      resetAim()
      message('')
      if (g.result.winner === 1) setting.victories[g.level]++
      summary = settle(setting.progress, g)
      setting.progress = summary.progress
      save()
      audio.score('rest')
      audio.play(g.result.winner === 1 ? 'win' : 'loss')
      finish(t)
    } else frame = requestAnimationFrame(loop)
  }
  function finish(t) {
    // Hold the board while the last volley lands so the keep can crumble.
    const aftermath = (now) => {
      if (!g?.result || disposed || !active) return
      view.draw(g, aim, Math.min(0.06, (now - start) * 0.001), [])
      start = now
      if (now - t < 820) frame = requestAnimationFrame(aftermath)
    }
    if (!reduced.matches) frame = requestAnimationFrame(aftermath)
    ending = setTimeout(result, reduced.matches ? 160 : 850)
  }
  function result() {
    if (!g?.result || disposed) return
    const win = g.result.winner === 1,
      player = g.sides[1]
    const title = win ? '凯旋' : g.result.winner === 0 ? '平局' : '战败'
    const a = score(g, 1),
      b = score(g, -1)
    const hp = g.result.reason === '据点总生命' ? ' · ' + Math.round(a.health) + ' 比 ' + Math.round(b.health) : ''
    const { pending, complete, level } = rank(setting.progress)
    const gained = summary.gained ? '经验 +' + summary.gained : complete ? '已满级' : '出牌不足 2 次，本局无经验'
    sheet(
      'result',
      `<div class="sigil">${icon(win ? 'crown' : 'twin', 45)}</div>
      <h2 class="metal">${title}</h2><p>${factions[g.level].map} · ${g.result.reason}${hp}</p>
      ${stats([
        ['我方 / 敌方据点', a.towers + ' / ' + b.towers],
        ['用时', clock(Math.round(g.time))],
        ['出牌', player.plays],
      ])}
      <div class="gained">${summary.levels ? '升至 ' + level + ' 级　·　' : ''}${gained}</div>${meter()}
      ${pending ? action('rank', '开启卡牌宝箱', '开启卡牌宝箱' + (pending > 1 ? ' ×' + pending : ''), 'heroButton earn') : ''}
      ${win && g.level < 2 ? action('advance', '挑战下一位对手', '挑战' + factions[g.level + 1].name, pending ? 'secondary' : 'heroButton') : ''}
      ${action('go', '再战一局', '再战一局', pending || (win && g.level < 2) ? 'secondary' : 'heroButton')}
      ${action('home', '返回大厅', '返回大厅', 'secondary')}`,
      false,
      'result',
    )
  }
  function pause() {
    if (!g || paused || g.result) return
    cancelAnimationFrame(frame)
    paused = true
    audio.quiet()
    resetAim()
    paint(0)
    sheet(
      'pause',
      `<h2>已暂停</h2>
      ${hint('战场指令', '按 1–4 选牌，点击或拖到场上部署。按 Esc 取消选择或暂停。', 'cards')}
      ${hint('战术建议', factions[g.level].desc, 'twin')}
      ${action('resume', '继续对战', icon('play') + '继续对战', 'heroButton')}
      ${action('retreat', '退出对战', '退出对战', 'secondary')}`,
      false,
    )
  }
  function resume() {
    if (!g || !active || !paused || g.result) return
    dismiss()
    audio.wake()
    paused = false
    start = performance.now()
    stage.focus({ preventScroll: true })
    frame = requestAnimationFrame(loop)
  }
  function confirmLeave() {
    sheet(
      'retreat',
      `<h2>退出本局？</h2><p>本局进度将丢失。出战卡组和已有胜场会保留。</p>
      ${action('resume', '继续对战', '继续对战', 'heroButton')}
      ${action('home', '确认退出', '确认退出', 'secondary')}`,
      false,
    )
  }
  function perform(e) {
    const btn = e.target.closest('button')
    if (!btn || btn.disabled || !active || (modal.hidden === false && !modal.contains(btn))) return
    const act = btn.dataset.do,
      id = Number(btn.dataset.id)
    if (act === 'slot') {
      if (e.detail === 0 && g && !paused && !g.result) choose(Number(btn.dataset.at))
      return
    }
    if (act === 'mute') {
      setting.mute = !setting.mute
      audio.mute(setting.mute)
      save()
      btn.outerHTML = soundKey()
      audio.play('select')
      return
    }
    if (!paused) audio.wake()
    if (
      ![
        'go',
        'advance',
        'pause',
        'retreat',
        'resume',
        'knock',
        'minus',
        'plus',
        'page',
        'save',
        'undo',
        'default',
        'home',
      ].includes(act)
    )
      audio.play('select')
    switch (act) {
      case 'prev':
      case 'next':
        setting.level = (setting.level + (act === 'prev' ? -1 : 1) + factions.length) % factions.length
        save()
        opponent()
        break
      case 'intel':
        intel()
        break
      case 'rules':
        rules()
        break
      case 'close':
        dismiss()
        break
      case 'info':
        examine(id)
        break
      case 'rotate':
        examine(id, true)
        break
      case 'rank':
        treasury()
        break
      case 'knock':
        knock()
        break
      case 'newCards':
        edit(true)
        break
      case 'edit':
        edit()
        break
      case 'minus':
        turnPage(-1)
        break
      case 'plus':
        turnPage(1)
        break
      case 'page':
        turnPage(Number(btn.dataset.at) - page)
        break
      case 'pick':
        pick(id)
        break
      case 'undo':
        if (history.length) adjust(history.pop(), true)
        break
      case 'default':
        adjust(defaultDeck.slice())
        break
      case 'back':
        if (setting.deck.join(',') === draft.join(',')) lobby()
        else
          sheet(
            'back',
            `<h2>放弃本次调整？</h2><p>返回后仍使用上一次保存的卡组。</p>
          ${action('close', '继续编辑', '继续编辑', 'heroButton')}${action('home', '放弃调整', '放弃调整', 'secondary')}`,
          )
        break
      case 'filter':
        if (!draft.includes(picked)) picked = null
        filter = btn.dataset.group
        page = 0
        forge()
        break
      case 'equip':
        if (!owned(setting.progress, id)) return
        dismiss()
        picked = id
        selection()
        break
      case 'save':
        if (!usableDeck(setting.progress, draft)) return
        setting.deck = draft.slice()
        lobby()
        save()
        audio.play('swap')
        break
      case 'advance':
        setting.level++
        save()
        begin()
        break
      case 'go':
        begin()
        break
      case 'pause':
        pause()
        break
      case 'retreat':
        confirmLeave()
        break
      case 'resume':
        resume()
        break
      case 'home':
        lobby()
        break
    }
  }

  function worldPoint(e) {
    const box = field.querySelector('[data-ground]').getBoundingClientRect()
    if (
      !box.width ||
      !box.height ||
      e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom
    )
      return null
    return point(((e.clientX - box.left) * W) / box.width, ((e.clientY - box.top) * H) / box.height, g, aim.slot)
  }
  function pointerDown(e) {
    if (mode === 'forge') {
      grip(e)
      return
    }
    if (!g || g.result || paused || !active || !e.isPrimary || e.button !== 0 || drag) return
    const btn = e.target.closest('[data-do="slot"]')
    if (!btn && !field.contains(e.target)) return
    e.preventDefault()
    stage.focus({ preventScroll: true })
    audio.wake()
    let repeat = false
    if (btn) {
      const slot = Number(btn.dataset.at)
      repeat = slot === aim.slot
      if (!repeat) choose(slot)
    } else if (aim.slot < 0) {
      message('先选一张手牌')
      return
    }
    drag = { id: e.pointerId, card: !!btn, repeat }
    stage.setPointerCapture(e.pointerId)
    aim.pointer = worldPoint(e)
  }
  function pointerMove(e) {
    if (handDrag) {
      moveCard(e)
      return
    }
    if (!g || paused || g.result || aim.slot < 0 || !e.isPrimary || (drag && drag.id !== e.pointerId)) return
    aim.pointer = worldPoint(e)
  }
  function pointerUp(e) {
    if (handDrag) {
      releaseCard(e)
      return
    }
    if (!drag || e.pointerId !== drag.id) return
    const { card, repeat } = drag
    drag = null
    aim.pointer = null
    const p = worldPoint(e)
    if (!p) {
      if (!card || repeat) {
        resetAim()
        message('')
      }
      return
    }
    const reason = refusal(g, 1, aim.slot, p.x, p.y)
    if (reason) {
      message(reason, 'warn', 1250)
      audio.play('no')
      return
    }
    if (deploy(g, 1, aim.slot, p.x, p.y)) {
      const slot = aim.slot
      resetAim()
      message('')
      drawCards(slot)
      paint(0)
    }
  }
  function keyboard(e) {
    if (!active || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
    if (dialog && e.key === 'Tab') {
      const buttons = modal.querySelectorAll('button:enabled')
      const first = buttons[0],
        last = buttons[buttons.length - 1]
      if (e.shiftKey ? shadow.activeElement === first : shadow.activeElement === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first)?.focus()
      }
    }
    e.stopPropagation()
    if (e.repeat) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (handDrag) releaseCard()
      else if (mode === 'forge' && picked !== null && !dialog) clearPick()
      else if (paused) resume()
      else if (['unseal', 'reward'].includes(dialog)) lobby()
      else if (dialog && dialog !== 'result') dismiss()
      else if (g && !g.result) {
        if (aim.slot !== -1) {
          resetAim()
          message('')
        } else pause()
      } else if (mode === 'forge' && !dialog) $('[data-do="back"]').click()
      return
    }
    if (dialog || drag || handDrag) return
    if (mode === 'forge' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      turnPage(e.key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (g && !g.result && /^[1-4]$/.test(e.key)) {
      audio.wake()
      choose(Number(e.key) - 1)
    }
  }
  function freeze() {
    releaseCard()
    cancelAnimationFrame(frame)
    pause()
    audio.quiet()
  }
  function suspend() {
    if (doc.hidden) freeze()
    else if (active) focus()
    model?.visible(active && !doc.hidden)
  }
  function focus() {
    if (!active || disposed || doc.hidden) return
    if (mode === 'lobby') weather()
    if (!paused) audio.resume()
  }
  function pointerCancel(e) {
    releaseCard(e)
    if (drag && e.pointerId === drag.id) resetAim()
  }
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!active || mode !== 'forge' || dialog || handDrag || !e.target.closest('.pool,.pager') || e.ctrlKey) return
      e.preventDefault()
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (Math.abs(delta) > 3 && e.timeStamp - lastWheel > 320) {
        turnPage(Math.sign(delta))
        lastWheel = e.timeStamp
      }
    },
    { passive: false },
  )
  stage.addEventListener('keydown', keyboard)
  stage.addEventListener('click', perform)
  stage.addEventListener('pointerdown', pointerDown)
  stage.addEventListener('pointermove', pointerMove)
  stage.addEventListener('pointerup', pointerUp)
  stage.addEventListener('pointercancel', pointerCancel)
  stage.addEventListener('lostpointercapture', pointerCancel)
  stage.addEventListener('pointerleave', () => {
    if (!drag) aim.pointer = null
    if (handDrag && !handDrag.ghost) releaseCard()
  })
  stage.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (g) resetAim()
    if (mode === 'forge' && active && !dialog) {
      releaseCard()
      const el = e.target.closest('[data-do=pick]')
      if (el) examine(+el.dataset.id)
    }
  })
  window.addEventListener('blur', freeze)
  window.addEventListener('focus', focus)
  doc.addEventListener('visibilitychange', suspend)
  lobby()
  return {
    visible(flag) {
      active = flag
      if (!active) freeze()
      else if (doc.hasFocus()) focus()
      model?.visible(active && !doc.hidden)
    },
    dispose() {
      disposed = true
      clearTimeout(saveTimer)
      leave()
      size.disconnect()
      audio.dispose()
      window.removeEventListener('blur', freeze)
      window.removeEventListener('focus', focus)
      doc.removeEventListener('visibilitychange', suspend)
      doc.fonts.delete(face)
      shadow.replaceChildren()
    },
  }
}
