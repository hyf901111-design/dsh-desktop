import { mountBoard } from './board'
import { mountGrid } from './grid'
import { mountWorkspaceAppWelcome } from '../../../src/preload/workspace-welcome'
import { sampleLibrary } from '../../../test/fixtures/siren-library'
import { sampleViews } from '../../../test/fixtures/siren-interface'
import { WorkspaceSurfaceHost } from '../../../src/preload/workspace-surface-host'
import { runClientControl } from '../../../src/preload/command-navigation'
import { commandInterface } from '../../../src/preload/command-interface'
import { watchCommandScene } from '../../../src/preload/command-live'
import { watchCommandInput } from '../../../src/preload/command-pointer'

const host = new WorkspaceSurfaceHost(document)
const { tasksView, integrations, violations } = sampleViews(document, host)
const knowledge = sampleLibrary(host)
let scene: ReturnType<typeof watchCommandScene> | undefined
let running: AbortController | undefined
const ui = commandInterface(document, host, () => scene?.flush())
window.addEventListener('unload', () => scene?.dispose(), { once: true })
const input = watchCommandInput(document, ui.invalidate)
const $ = (s: string) => document.querySelector(s) as HTMLElement
const sidebar = $('[data-dsh-sidebar-root]'),
  draft = $('#qa-draft') as HTMLTextAreaElement
const left = $('#qa-leftButton'),
  right = $('#qa-rightButton'),
  root = $('#qa-app'),
  home = $('[data-sidebar-home]')
// The macOS work area can oscillate by a pixel when a process opens.
// Leave the outer protection window intact. Snap only the content to
// stable screen coordinates and reserve the rounding margin below it.
const topInset = Math.ceil(window.screenY / 8) * 8 - window.screenY
root.style.marginTop = topInset + 'px'
root.style.height = Math.floor((innerHeight - 8) / 8) * 8 + 'px'

async function geometry() {
  await document.fonts.ready
  const boxes: unknown[][] = []
  const scale = window.devicePixelRatio
  const selectors = [
    '#qa-app', '.qa-nav button', '#qa-rightButton', '.qa-main', '#qa-draft',
    '.ig-tabs button', '.ig-search input', '.st-center button[data-filter]', '.st-search input',
    '.st-type-filter select', 'button[data-knowledge-section]', '.knowledge-search input',
    '.qa-sheet button', '.qa-sheet input', '.qa-canvas button', '.qa-grid section', '.qa-grid input',
  ]
  for (const selector of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const rect = el.getBoundingClientRect()
      // The surface host hides the placeholder column when a mounted
      // product page occupies its box. Check the real controls separately.
      if (!rect.width || !rect.height || (selector !== '.qa-main' && getComputedStyle(el).visibility !== 'visible')) continue
      const {page, filter, tab, knowledgeSection, ref, key} = el.dataset
      const position = [window.screenX + rect.left, window.screenY + rect.top, rect.width, rect.height]
      boxes.push([selector, page || filter || tab || knowledgeSection || ref || key || '',
        ...position.map(n => Math.round(n * scale))])
    }
  }
  const count = (selector: string) => boxes.filter(([key]) => key === selector).length
  const here = page()
  if (count('.qa-nav button') < 8 || count('.qa-main') !== 1 || count('#qa-rightButton') !== 1 ||
      (here === 'plugin' && count('.ig-tabs button') !== 4) ||
      (here === 'knowledge' && count('button[data-knowledge-section]') !== 2) ||
      (here === 'scheduled' && count('.st-center button[data-filter]') < 4) ||
      (grid?.active() && count('.qa-sheet input') !== 20) ||
      (board?.active() && count('.qa-grid input') !== 12)) throw Error('Missing workspace controls ' + here)
  return { version: 1, scale, boxes }
}
const welcome = mountWorkspaceAppWelcome(document, host, {
  create: async () => {
    violations.push('created')
  },
  flush: async () => {},
})
for (const [name, label] of [
  ['image-factory', '图像工厂'],
  ['messaging', '聊天'],
]) {
  const el = document.createElement('div')
  el.className = 'qa-cover'
  el.textContent = label
  host.register(name, el)
}
function setLeft(open: boolean) {
  sidebar.setAttribute('data-dsh-sidebar-wide', String(open))
  left.textContent = open ? '收起左侧栏' : '展开左侧栏'
  root.classList.toggle('openLeft', open)
  $('#qa-extra').hidden = !open
}
function setRight(open: boolean) {
  right.setAttribute('aria-expanded', String(open))
  right.textContent = open ? '收起右侧栏' : '展开右侧栏'
  root.classList.toggle('hideRight', !open)
}
left.onclick = () => setLeft(!root.classList.contains('openLeft'))
right.onclick = () => setRight(root.classList.contains('hideRight'))
let board: ReturnType<typeof mountBoard> | undefined
let grid: ReturnType<typeof mountGrid> | undefined
function page() {
  if (board?.active()) return 'research'
  if (grid?.active()) return 'spreadsheet'
  const surface = host.current()?.surface
  return surface === 'app-welcome'
    ? document.body.dataset.workspaceWelcomeApp
    : surface === 'integrations'
      ? 'plugin'
      : (surface ?? 'home')
}
function mark() {
  const id = page()
  document
    .querySelectorAll('button[data-page]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-page') === id)))
  $('#qa-home').style.visibility = id === 'home' ? 'visible' : 'hidden'
}
async function go(action: string, sub?: string) {
  grid?.close()
  grid = undefined
  if (board) {
    board.close()
    board = undefined
  }
  if (action === 'home') {
    host.revealConversation()
  } else if (action === 'messaging' || action === 'image-factory') host.open(action)
  else if (action === 'plugin') await integrations.open('integrations/' + (sub ?? 'plugins'))
  else if (action === 'scheduled') await tasksView.open()
  else if (action === 'knowledge') knowledge()
  else if (['presentation', 'research', 'note', 'spreadsheet'].includes(action)) await welcome.open(action)
  else throw Error('Unavailable in the test workspace')
  mark()
}
document.querySelectorAll<HTMLButtonElement>('.qa-nav button[data-page]').forEach(
  (b) =>
    (b.onclick = async () => {
      await go(b.dataset.page!)
    }),
)
const read = (s: string, k: string) => $(s)?.getAttribute(k) ?? undefined
function snapshot() {
  const p = page()
  const search =
    p === 'plugin'
      ? '.ig-search input[name=query]'
      : p === 'scheduled'
        ? '.st-search input'
        : p === 'knowledge'
          ? '.knowledge-search input'
          : null
  return {
    page: p,
    ...(board?.active() ? board.state() : {}),
    ...(grid?.active() ? grid.state() : {}),
    ...(p === 'scheduled'
      ? {
          status: read('.st-center button[aria-selected=true][data-filter]', 'data-filter'),
          type: ($('.st-type-filter select') as HTMLSelectElement)?.value,
        }
      : {}),
    ...(p === 'plugin' ? { category: read('.ig-tabs button[aria-selected=true]', 'data-tab') } : {}),
    ...(p === 'knowledge'
      ? { library: read('[data-knowledge-section][aria-current=page]', 'data-knowledge-section') }
      : {}),
    ...(search ? { query: ($(search) as HTMLInputElement)?.value ?? '' } : {}),
    left: root.classList.contains('openLeft'),
    right: !root.classList.contains('hideRight'),
    draft: draft.value === '留待核对',
    modal: !!document.querySelector('dialog[open],.st-editor,.ig-detail[aria-modal=true]'),
    violations: violations.length,
  }
}
let last = '',
  clicks = 0,
  clicked = '',
  rendered = 0
function poll() {
  const s = snapshot()
  const key = JSON.stringify(s) + '/' + clicks
  if (key !== last) {
    const t = performance.timeOrigin + performance.now()
    last = key
    window.trial.state({ s, t, clicks, clicked })
    rendered++
  }
  requestAnimationFrame(poll)
}
document.addEventListener(
  'click',
  (e) => {
    const b = (e.target as Element).closest('button,select,[role=tab],input')
    if (!b) return
    clicked = (b.textContent?.trim() || b.getAttribute('aria-label') || b.tagName).slice(0, 42)
    clicks++
  },
  true,
)
async function perform(op: string, value: any) {
  if (op === 'observe') {
    scene?.dispose()
    scene = watchCommandScene(document, host, pulse => window.trial.pulse(value, pulse), () => {
      ui.invalidate()
      running?.abort()
    }, ui.targets, ui.references)
    return true
  }
  if (op === 'geometry') return geometry()
  if (op === 'bounds')
    return [...document.querySelectorAll('.qa-nav button, .qa-main, .ig-tabs, .st-search, .knowledge-header-tabs')]
      .filter((e) => e.getBoundingClientRect().width)
      .map((b) => [
        b.dataset.page || b.className,
        Math.round(b.getBoundingClientRect().width),
        Math.round(b.getBoundingClientRect().height),
        b.scrollWidth,
        b.scrollHeight,
      ])
  if (op === 'board') return await board?.handle(value.method, value.args)
  if (op === 'book') return grid?.paint(value)
  if (op === 'knowledge') return await (window as any).knowledgeAction(value)
  if (op === 'status') return snapshot()
  if (op === 'notice') {
    $('#qa-feedback').textContent = value
    return true
  }
  if (op === 'init') {
    setLeft(!!value.left)
    setRight(value.right !== false)
    if (value.board && value.page === 'research') {
      board = mountBoard($('.qa-main'), value)
      mark()
    } else if (value.grid && value.page === 'spreadsheet') {
      grid = mountGrid($('.qa-main'), value.workbook)
      mark()
    } else await go(value.page)
    await new Promise((r) => setTimeout(r, 180))
    for (const k of ['category', 'status', 'type', 'library', 'search'])
      if (value[k] !== undefined) {
        const task = new AbortController()
        if (!input.begin(task)) throw Error('busy initializing')
        try {
          const v = await ui.inspect({}, task.signal)
          await ui.inspect({ token: v?.token, change: { field: k, value: value[k] } }, task.signal)
        } finally {
          input.end(task)
        }
      }
    draft.blur()
    mark()
    clicks = 0
    clicked = ''
    return snapshot()
  }
  const task = new AbortController()
  if (!input.begin(task)) throw Error('busy')
  let release: (() => void) | undefined
  running = task
  try {
    if (op === 'probe') {
      scene?.flush()
      const out = await ui.inspect(value, task.signal)
      task.signal.throwIfAborted()
      if (!board?.active() && !grid?.active()) return out
      if (!out || value.change) return
      if (grid?.active()) return { ...out, surface: 'spreadsheet', facts: { ...out.facts, page: '表格' } }
      return { ...out, surface: 'research', facts: { ...out.facts, page: '研究看板' } }
    }
    if (op === 'nav') {
      if (typeof value === 'object' && ['numbers', 'visible'].includes(value.kind)) {
        const dest = ui.control(value, task.signal)
        if (typeof dest === 'boolean' || dest instanceof Promise) return await dest
        value = dest
      }
      ui.clearGuide()
      release = scene?.navigation(value)
      task.signal.throwIfAborted()
      if (
        typeof value === 'string' &&
        ['knowledge', 'scheduled', 'plugin', 'image-factory', 'messaging'].includes(value)
      ) {
        await go(value)
        return page() === value
      }
      const result = await runClientControl(document, value, task.signal, go)
      mark()
      return result
    }
    throw Error('unexpected')
  } finally {
    release?.()
    running = undefined
    input.end(task)
  }
}
window.trial.onRequest(async ({ id, op, value }) => {
  try {
    const result = await perform(op, value)
    window.trial.answer({ id, result })
  } catch (e) {
    window.trial.answer({ id, error: (e as Error).message.slice(0, 104) })
  }
})
mark()
poll()
window.trial.done()
