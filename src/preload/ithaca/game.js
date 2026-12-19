import display from './ithaca-display.woff2?inline'
import style from './frame.css?raw'
import voyage from './voyage.webp?inline'
import portraits from './cards.webp?inline'
import shore from './shore.webp?inline'
import legends from './legends.webp?inline'
import homecoming from './return.webp?inline'
import chest from './chest.webp?inline'
import { collection, rank, settle, openChest, owned, usableDeck, MAX_LEVEL } from './progress.js'
import { cards, factions, meanCost, defaultDeck } from './cards.js'
import { ROUND, EXTRA, DT, battle, deploy, tick, refusal, score, clamp } from './battle.js'
import { arena, figurine, W, H, point } from './render.js'
import { lyre } from './audio.js'
import { icon } from './glyphs.js'

const storageKey = 'odyssey.ithaca.v1'
const PAGE_SIZE = 12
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
function card(id, act = '', index = -1, selected = false, locked = false, recent = false) {
  if (id == null) return `<div class="card empty" aria-label="空位 ${index + 1}"></div>`
  const c = cards[id],
    name = c.name
  const content =
    `<span class="picture"><span class="portrait" ${portrait(id)}></span></span>
    <span class="cost">${c.cost}</span><span class="name">${c.label}</span>` +
    (locked
      ? `<i>${icon('lock', 13)}</i>`
      : recent && !selected
        ? '<i class="new">新</i>'
        : selected
          ? `<i>${icon('check', 14)}</i>`
          : '')
  const cls = 'card ' + c.type + (selected ? ' selected' : '') + (locked ? ' locked' : '')
  if (!act) return `<div class="${cls}">${content}</div>`
  const prefix = act === 'drop' ? '移出' : act === 'replace' ? '替换' : act === 'slot' ? '手牌 ' + (index + 1) + ' ' : '查看'
  return action(
    act,
    prefix +
      name +
      (name === c.label ? '' : '，' + c.label) +
      '，' +
      c.cost +
      ' 神力' +
      (locked ? '，未解锁' : selected ? '，已出战' : ''),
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
const hint = (title, body, symbol) => `<div class="tips">${icon(symbol, 23)}<div><h3>${title}</h3><p>${body}</p></div></div>`

export function mountIthaca(shadow, storage) {
  const shell = shadow.host,
    doc = shell.ownerDocument
  const face = new FontFace('Ithaca Display', 'url("' + display + '") format("woff2")')
  doc.fonts.add(face)
  void face.load().catch(() => {})
  const setting = readSettings(storage),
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
  for (const [k, src] of Object.entries({ sheet0: portraits, sheet1: legends, sheet2: homecoming, voyage, shore, chest }))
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
  }
  function leave() {
    cancelAnimationFrame(frame)
    clearTimeout(ending)
    view?.dispose()
    view = null
    g = null
    field = null
    paused = false
    resetAim()
    dismiss()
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
            ) + hint('打完对战才有经验', '出牌至少 2 次，战败或平局也有经验。中途退出没有奖励。进度保存在本机。', 'twin')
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
      audio.play('knock')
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
    latest = recent
    forge()
  }

  function lobby() {
    leave()
    mode = 'lobby'
    screen.className = 'screen lobby'
    screen.innerHTML = `<header class="lobbyHead">
      <h1>伊萨卡之战</h1>${journey()}${round('rules', '对战规则', 'help')}${soundKey()}
    </header>
    <div class="opponent"></div>
    <div class="inner">
      <div class="bar"><strong>出战卡组</strong>${action('edit', '编辑卡组', '编辑卡组' + icon('next', 15))}</div>
      ${pack(setting.deck, 'info')}
      <div class="launch">${action('go', '开始对战', '开始对战', 'heroButton')}</div>
    </div>`
    opponent()
  }
  function opponent() {
    const { level } = setting,
      f = factions[level]
    $('.opponent').innerHTML =
      action(
        'intel',
        '了解对手' + f.name,
        `<span class="panorama" style="--scene:${level * 50}%"></span>
        <span class="opName"><strong>${f.name}</strong><small>${f.level}</small></span>`,
        'faction',
      ) +
      `<div class="arrows">${action('prev', '上一位对手', icon('back', 21))}${action('next', '下一位对手', icon('next', 21))}</div>`
  }
  function rules() {
    sheet(
      'rules',
      `<h2>对战规则</h2>
      ${hint('摧毁红方王宫', '你守蓝方。打掉敌方王宫即刻获胜。先破一座哨塔，就能在那一路过桥部署。', 'castle')}
      ${hint('组建 8 张牌的队伍', '前 4 张是起手牌。打出一张，下一张补入手中。点击卡牌查看能力，左右切换电脑对手。', 'cards')}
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
      <p>${f.desc}</p><div class="bar">${icon('cards', 17)}对手的卡组</div>
      ${pack(f.deck, '')}${action('close', '返回', '返回', 'heroButton')}`,
      true,
      'replace',
    )
  }
  function forge() {
    dismiss()
    mode = 'forge'
    screen.className = 'screen forge'
    const p = setting.progress
    const displayed = [...p.earned]
      .reverse()
      .map((id) => cards[id])
      .concat(cards.filter((c) => !p.earned.includes(c.id)))
      .filter((c) => filter === 'all' || filter === c.type)
    const pages = Math.ceil(displayed.length / PAGE_SIZE)
    page = clamp(page, 0, pages - 1)
    const items = displayed.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
    const pager =
      pages === 1
        ? '<span>共 ' + displayed.length + ' 张</span>'
        : action('minus', '上一页卡牌', icon('back', 19), '', page ? '' : 'disabled') +
          Array.from({ length: pages }, (_, i) =>
            action(
              'page',
              '第 ' + (i + 1) + ' 页卡牌',
              String(i + 1),
              page === i ? 'current' : '',
              `data-at="${i}"${page === i ? ' aria-current="page"' : ''}`,
            ),
          ).join('') +
          action('plus', '下一页卡牌', icon('next', 19), '', page + 1 < pages ? '' : 'disabled')
    screen.innerHTML = `<header class="cap">${action('back', '返回', icon('back', 21) + '返回')}<h2>编辑卡组</h2>
      ${action('default', '恢复默认卡组', icon('reset', 15) + '默认')}</header>
      <div class="bar">${caption(draft)}<b>${draft.length} / 8</b></div>${pack(draft, 'drop')}
      <div class="filter"><strong>卡牌库 <small>${rank(p).owned} / ${cards.length}</small></strong>
      ${Object.entries(categories)
        .map(([v, name]) =>
          action('filter', name, name, filter === v ? 'active' : '', `data-group="${v}" aria-pressed="${filter === v}"`),
        )
        .join('')}</div>
      <div class="pool pack">${items.map((c) => card(c.id, 'info', c.id, draft.includes(c.id), !owned(p, c.id), latest && p.earned.slice(-2).includes(c.id))).join('')}</div>
      <nav class="pager" aria-label="卡牌翻页">${pager}</nav>
      <div class="save"><p>${draft.length < 8 ? '再选 ' + (8 - draft.length) + ' 张即可出战' : '前 4 张为起手牌'}<br>上方移出，下方选牌</p>
      ${action('save', '保存卡组', '保存卡组', 'heroButton', usableDeck(p, draft) ? '' : 'disabled')}</div>`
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
      full = deck.length === 8,
      locked = !owned(setting.progress, id)
    const extra = `data-id="${id}"`
    const label = mode === 'lobby' ? '编辑卡组' : flag ? '移出卡组' : full ? '替换上阵' : '加入卡组'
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
          : action(
              mode === 'lobby' ? 'edit' : flag ? 'drop' : full ? 'which' : 'add',
              label,
              label,
              'heroButton' + (flag && mode !== 'lobby' ? ' remove' : ''),
              extra,
            )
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

  function which(id) {
    sheet(
      'which',
      `<h2>替换上阵</h2><p>选择一张出战牌，换成<strong>${cards[id].name}</strong></p>
      <div data-new="${id}">${pack(draft, 'replace')}</div>
      ${action('close', '取消替换', '取消替换', 'secondary')}`,
      true,
      'replace',
    )
  }

  function begin() {
    leave()
    if (!usableDeck(setting.progress, setting.deck)) setting.deck = defaultDeck.slice()
    mode = 'match'
    g = battle(setting.deck, setting.level, Date.now() >>> 0)
    const f = factions[g.level]
    screen.className = 'screen match'
    screen.innerHTML = `<header class="matchhead"><div class="portrait" ${portrait(f.id)}></div>
      <span class="enemy">${f.name}</span>
      <div class="clock">02:00</div>${soundKey()}${round('pause', '暂停游戏')}</header>
      <div class="field" role="application" aria-label="伊萨卡战场，选择手牌后在下方蓝色领地部署">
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
    audio.reset()
    audio.play('start')
    message('拖动手牌到下方领地，进攻红方王宫', '', 3450)
    stage.focus({ preventScroll: true })
    frame = requestAnimationFrame(loop)
  }
  function drawCards() {
    const p = g.sides[1]
    $('.hand').innerHTML =
      `<div class="next"><small>下一张</small>${card(p.queue[0])}</div>` +
      p.hand.map((id, slot) => card(id, 'slot', slot)).join('')
    handTone()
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
    let spawn = false
    for (const ev of events) {
      if (ev.type === 'double') $('.energy .label').textContent = '神力 ×2'
      if (ev.type === 'overtime' || ev.type === 'double') {
        message(ev.type === 'double' ? '神力加倍' : '加时 · 先破塔者胜', 'banner')
        audio.play('start')
      }
      if (ev.type === 'fall' && ev.id === -1) message(ev.side === 1 ? '我方哨塔陷落' : '破塔 · 该路可过桥部署', 'banner')
      if (ev.type === 'spawn') {
        spawn = true
        continue
      }
      audio.play(ev.type)
    }
    if (spawn) audio.play('spawn')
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
    audio.pulse(g.time, g.double)
    paint(dt)
    if (g.result) {
      resetAim()
      message('')
      if (g.result.winner === 1) setting.victories[g.level]++
      summary = settle(setting.progress, g)
      setting.progress = summary.progress
      save()
      audio.play(g.result.winner === 1 ? 'win' : 'loss')
      ending = setTimeout(result, 470)
    } else frame = requestAnimationFrame(loop)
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
    if (!['go', 'advance', 'pause', 'retreat', 'resume', 'knock'].includes(act)) audio.play('select')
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
        page--
        forge()
        break
      case 'plus':
        page++
        forge()
        break
      case 'page':
        page = Number(btn.dataset.at)
        forge()
        break
      case 'default':
        draft = defaultDeck.slice()
        forge()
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
        filter = btn.dataset.group
        page = 0
        forge()
        break
      case 'which':
        if (owned(setting.progress, id)) which(id)
        break
      case 'replace':
        draft[Number(btn.dataset.at)] = Number(btn.closest('[data-new]').dataset.new)
        audio.play('swap')
        forge()
        break
      case 'drop':
        draft = draft.filter((v) => v !== id)
        forge()
        break
      case 'add':
        if (owned(setting.progress, id) && draft.length < 8 && !draft.includes(id)) draft.push(id)
        audio.play('swap')
        forge()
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
    const box = field.getBoundingClientRect()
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
    if (!g || paused || g.result || aim.slot < 0 || !e.isPrimary || (drag && drag.id !== e.pointerId)) return
    aim.pointer = worldPoint(e)
  }
  function pointerUp(e) {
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
      resetAim()
      message('')
      drawCards()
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
      if (paused) resume()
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
    if (dialog || drag) return
    if (g && !g.result && /^[1-4]$/.test(e.key)) {
      audio.wake()
      choose(Number(e.key) - 1)
    }
  }
  function freeze() {
    pause()
    audio.quiet()
  }
  function suspend() {
    if (doc.hidden) freeze()
    model?.visible(active && !doc.hidden)
  }
  function pointerCancel(e) {
    if (drag && e.pointerId === drag.id) resetAim()
  }
  stage.addEventListener('keydown', keyboard)
  stage.addEventListener('click', perform)
  stage.addEventListener('pointerdown', pointerDown)
  stage.addEventListener('pointermove', pointerMove)
  stage.addEventListener('pointerup', pointerUp)
  stage.addEventListener('pointercancel', pointerCancel)
  stage.addEventListener('lostpointercapture', pointerCancel)
  stage.addEventListener('pointerleave', () => {
    if (!drag) aim.pointer = null
  })
  stage.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (g) resetAim()
  })
  window.addEventListener('blur', freeze)
  doc.addEventListener('visibilitychange', suspend)
  lobby()
  return {
    visible(flag) {
      active = flag
      if (!active) freeze()
      model?.visible(active && !doc.hidden)
    },
    dispose() {
      disposed = true
      clearTimeout(saveTimer)
      leave()
      size.disconnect()
      audio.dispose()
      window.removeEventListener('blur', freeze)
      doc.removeEventListener('visibilitychange', suspend)
      doc.fonts.delete(face)
      shadow.replaceChildren()
    },
  }
}
