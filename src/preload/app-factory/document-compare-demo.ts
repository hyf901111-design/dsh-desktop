import { compareDemoTurns, compareDraftTitle, compareReviewControls } from '../../../packages/dsh-research-task-runtime/document-compare-guide-copy.js'
import { KNOWLEDGE_FILE_DRAG_TYPE } from '../../shared/knowledge-drag'
import { createHomeGuidePointer, homeGuideTargetPoint } from '../home-guide-pointer'
import { observeHomeGuideUserActions } from '../home-guide-user-actions'
import { closeExploreWithGuidePointer } from '../home-guide-explore-entry'
import type { HomeOperationActionContext } from '../home-operations'
import type { AppFactoryObservation } from './runtime'
import type { FactoryBoardData, FactoryBoardItem } from './board'
import { requestFactoryIcon } from './agent'
import compareBrand from './document-compare/compare-brand.svg?raw'

const iconPrompt = '两份并排的竖版文档，各有三条短横线。圆角实心，单色，无文字。'
// Replay the approved artwork through the native icon generator during this demo.
export const documentCompareDemoIcon = 'data:image/svg+xml,' + encodeURIComponent(compareBrand.trim())

function delay(win: Window, milliseconds: number, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', cancel)
    const timer = win.setTimeout(() => { cleanup(); resolve() }, milliseconds)
    const cancel = () => { win.clearTimeout(timer); cleanup(); reject(signal.reason) }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export async function generateDocumentCompareDemoIcon(
  doc: Document, description: string, signal: AbortSignal,
) {
  if (description !== iconPrompt) return requestFactoryIcon(doc, description, signal)
  await delay(doc.defaultView!, 1000, signal)
  signal.throwIfAborted()
  return documentCompareDemoIcon
}

export function documentComparePrototype(width: number): FactoryBoardData {
  const frame = (id: string, text: string, x: number, y: number, width: number, height: number): FactoryBoardItem =>
    ({ id, kind: 'frame', text, x, y, width, height })
  const text = (id: string, value: string, x: number, y: number, width: number): FactoryBoardItem =>
    ({ id, kind: 'text', text: value, x, y, width, height: 40 })
  const items: FactoryBoardItem[] = [
    text('title', compareDraftTitle, 20, 13, 180),
    frame('old', '旧稿', 20, 77, 165, 236),
    frame('new', '新稿', 199, 77, 165, 236),
    frame('changes', '差异列表', 378, 77, 155, 236),
    { id: 'old-import', kind: 'button', text: '选择旧稿', x: 42, y: 132, width: 122, height: 36 },
    { id: 'new-import', kind: 'button', text: '选择新稿', x: 220, y: 132, width: 122, height: 36 },
    { id: 'search', kind: 'input', text: '搜索两篇文档', x: 390, y: 132, width: 131, height: 36 },
    text('old-content', '档案保留 30 天', 39, 196, 125),
    text('new-content', '档案保留 90 天', 218, 196, 125),
    text('change-content', '修改 · 保留期限', 394, 229, 122),
  ]
  const zoom = Math.min(1, Math.max(.42, (width - 24) / 550))
  const center = Math.max(0, (width - 550 * zoom) / 2)
  return { items: items.map(item => ({ ...item, x: center + item.x * zoom, y: 22 + item.y * zoom,
    width: item.width * zoom, height: item.height * zoom })), viewport: { x: 0, y: 0, zoom: 1 } }
}

type DemoDraft = {
  current(): boolean
  apply(turn: (typeof compareDemoTurns)[number]['id'], wait: (ms: number) => Promise<void>, report: () => Promise<void>): Promise<void>
  observe(): Promise<AppFactoryObservation | undefined>
  sampleFiles(): Promise<{ fileId: string; name: string }[]>
  published(): boolean
  close(): void
}

export async function playDocumentCompareDemo(doc: Document, options: {
  entry: HomeOperationActionContext
  home(signal: AbortSignal): Promise<void>
  bind(stop: () => void): DemoDraft
}) {
  const win = doc.defaultView!
  const controller = new win.AbortController()
  const signal = AbortSignal.any([options.entry.signal, controller.signal])
  const runId = win.crypto.randomUUID()
  const stop = () => controller.abort()
  let draft: DemoDraft | undefined
  let sessionId = ''
  let prepared = false
  const notifyModel = (phase: 'capture' | 'attach' | 'release') =>
    doc.dispatchEvent(new win.CustomEvent('sherlock:document-compare-model', { detail: { phase, runId, sessionId } }))
  const check = () => {
    signal.throwIfAborted()
    if (draft && !draft.current()) throw new DOMException('已离开演示应用。', 'AbortError')
  }
  const wait = async (ms: number) => {
    check()
    await delay(win, ms, signal)
    check()
  }
  const pointer = createHomeGuidePointer(doc, {
    runId, signal, initialPosition: options.entry.origin, wait, waitUntilPlaying: async () => check(),
  })
  const unregisterInteraction = observeHomeGuideUserActions(doc, stop, '.od-app-factory,#odyssey-right-workspace-panel')
  async function until<T>(read: () => T | undefined | Promise<T | undefined>, message: string, timeout = 8000): Promise<T> {
    const deadline = Date.now() + timeout
    for (;;) {
      check()
      const value = await read()
      if (value !== undefined) return value
      if (Date.now() >= deadline) throw Error(message)
      await wait(60)
    }
  }
  const visible = <T extends HTMLElement>(selector: string, root: ParentNode | null = doc) =>
    root && [...root.querySelectorAll<T>(selector)].find(node => node.getClientRects().length && !node.closest('[hidden],[inert],[aria-hidden=true]')) || undefined
  async function click(node: HTMLElement, action = () => node.click()) {
    await pointer.perform({ target: node, action: 'click', onClick: action })
  }
  async function rpc(action: string, fields: Record<string, unknown> = {}) {
    if (action !== 'dispose') check()
    const timeout = AbortSignal.timeout(action === 'dispose' ? 6000 : 15_000)
    const response = await win.fetch('/sherlock/home-guide/document-compare', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, sessionId, runId, ...fields }),
      signal: action === 'dispose' ? timeout : AbortSignal.any([signal, timeout]),
      keepalive: action === 'dispose',
    }).catch(error => {
      if (timeout.aborted) throw Error(action === 'accepted' ? '右侧对话未收到这条消息，请重试。' : '应用演示连接超时，请重试。')
      throw error
    })
    const result = await response.json()
    if (!response.ok || !result.ok) throw Error(result.message || '应用演示暂未就绪。')
  }
  const right = () => doc.querySelector<HTMLElement>('#odyssey-right-workspace-panel')
  const factory = () => doc.querySelector<HTMLElement>('.od-app-factory')!
  const composer = () => visible<HTMLTextAreaElement>(
    'textarea[data-odyssey-file-reference-session="' + sessionId + '"]:not(:disabled):not([readonly])', right())
  function write(input: HTMLInputElement | HTMLTextAreaElement, value: string, part: string) {
    const proto = input instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value)
    input.setSelectionRange(value.length, value.length)
    input.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: part }))
  }
  async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string, current = () => input.isConnected) {
    let before = input.value
    let written = ''
    for (const part of value.match(/.{1,3}/gsu) ?? []) {
      if (!current() || input.value !== before) throw Error('输入内容已变化，已停止演示。')
      written += part
      write(input, written, part)
      before = written
      if (written !== value) await wait(28)
    }
  }
  async function submit(turn: (typeof compareDemoTurns)[number]) {
    const input = await until(composer, '右侧应用对话输入框尚未就绪。')
    if (input.value.trim()) throw Error('右侧对话已有草稿，已停止演示。')
    await click(input, () => input.focus({ preventScroll: true }))
    await type(input, turn.prompt, () => composer() === input)
    await wait(350)
    await rpc('arm')
    const send = await until(() => composer()?.closest('.uV2eYG_root')?.querySelector<HTMLButtonElement>(
      'button.uV2eYG_primary:not(:disabled)') ?? undefined, '发送按钮尚未就绪。')
    await click(send)
    await rpc('accepted')
    await draft!.apply(turn.id, wait, () => rpc('report', { stage: turn.id }))
    await rpc('advance', { stage: turn.id })
    await rpc('flush')
  }
  const boardItem = (kind: 'frame' | 'input' | 'button', label: string) => [...factory().querySelectorAll<HTMLElement>(
    '.af-board-stage [data-kind="' + kind + '"][data-item]',
  )].find(node => node.textContent?.trim() === label && node.getClientRects().length)
  async function renamePrototypeItem(kind: 'input' | 'button', before: string, after: string) {
    const choice = await until(() => boardItem(kind, before), '原型里的「' + before + '」尚未就绪。')
    await click(choice, () => {
      const point = homeGuideTargetPoint(doc, choice, true)
      choice.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true, clientX: point.x, clientY: point.y }))
    })
    const input = await until(() => visible<HTMLTextAreaElement>('.af-board-editor', factory()), '原型文字编辑器尚未就绪。')
    await type(input, after)
    await wait(180)
    input.dispatchEvent(new win.KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'Enter',
    }))
    return until(() => boardItem(kind, after), '原型里的「' + after + '」未保存。')
  }
  async function adjustPrototype() {
    await renamePrototypeItem('input', '搜索两篇文档', compareReviewControls.search)
    const components = visible('[data-action="components"]', factory())
    if (components) await click(components)
    else {
      await click(await until(() => visible('[data-action="overflow"]', factory()), '原型画板工具尚未就绪。'))
      await click(await until(() => visible('.af-board-menu [data-action="components"]', factory()), '原型组件菜单尚未就绪。'))
    }
    await click(await until(() => visible('.af-board-menu [data-action="button"]', factory()), '原型按钮工具尚未就绪。'))
    const review = await until(() => boardItem('frame', '差异列表'), '差异列表原型尚未就绪。')
    const stage = review.closest<HTMLElement>('.af-board-stage')!
    const fire = (target: HTMLElement, type: string, x: number, y: number, buttons: number) => {
      target.dispatchEvent(new win.PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons,
      }))
    }
    const point = (x: number, y: number) => {
      const bounds = review.getBoundingClientRect()
      return { x: bounds.left + bounds.width * x, y: bounds.top + bounds.height * y }
    }
    try {
      await pointer.perform({ target: stage, fromTarget: stage, action: 'drag', hover: 'none',
        canvasPoints: { from: () => point(.08, .44), to: () => point(.92, .60) },
        onFrame({ x, y, phase }) {
          if (phase === 'pressed') fire(stage, 'pointerdown', x, y, 1)
          if (phase === 'dragging') fire(stage, 'pointermove', x, y, 1)
          if (phase === 'released') fire(stage, 'pointerup', x, y, 0)
        },
      })
    } finally {
      if (stage.dataset.gesture === 'draw') fire(stage, 'pointercancel', 0, 0, 0)
    }
    await renamePrototypeItem('button', '按钮', compareReviewControls.filter)
  }
  async function inspectPreview(checkLabel: string) {
    return until(async () => {
      const snapshot = await draft!.observe()
      return snapshot && (snapshot.text.includes(checkLabel) || snapshot.controls.some(item => item.label.includes(checkLabel))) ? snapshot : undefined
    }, '应用预览尚未显示' + checkLabel + '。')
  }
  async function openKnowledge() {
    const tab = () => visible<HTMLElement>('[role=tab][data-odyssey-panel-tab-id="sherlock-knowledge-library"]', right())
    if (tab()) await click(tab()!)
    else doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-library-open-tab'))
    const panel = await until(() => visible('[data-knowledge-panel-host]:not([data-knowledge-panel-file])', right()),
      '右侧知识库尚未打开。')
    const search = visible<HTMLInputElement>('input[type="search"], input[aria-label="搜索知识库文件"]', panel)
    if (search && search.value.trim() === '') {
      await click(search, () => search.focus())
      await type(search, '文档比对演示')
    }
    return panel
  }
  async function dropPdf(panel: HTMLElement, fileId: string, side: 'left' | 'right') {
    const row = await until(() => visible<HTMLElement>('[draggable=true][data-knowledge-file-id="' + fileId + '"]', panel),
      '知识库中的演示 PDF 尚未就绪。')
    const transfer = new win.DataTransfer()
    const fire = (target: HTMLElement, type: string) => target.dispatchEvent(new win.DragEvent(type, {
      dataTransfer: transfer, bubbles: true, cancelable: true,
    }))
    fire(row, 'dragstart')
    try {
      if (!transfer.types.includes(KNOWLEDGE_FILE_DRAG_TYPE)) throw Error('无法从知识库拖动此文件。')
      const zone = await until(() => visible<HTMLElement>('[data-document-compare-drop="' + side + '"]'),
        '文档比对文件放置区尚未就绪。')
      row.dataset.homeGuideFileSource = runId
      await pointer.perform({ target: zone, fromTarget: row, action: 'drag', hover: 'none',
        onFrame({ x, y, phase }) {
          if (phase === 'released') fire(zone, 'drop')
          if (phase !== 'dragging' || zone.hasAttribute('data-over')) return
          const { left, right, top, bottom } = zone.getBoundingClientRect()
          if (x >= left && x <= right && y >= top && y <= bottom) fire(zone, 'dragover')
        },
      })
    } finally {
      delete row.dataset.homeGuideFileSource
      fire(row, 'dragend')
    }
  }

  try {
    notifyModel('capture')
    if (options.entry.demoEntry) await closeExploreWithGuidePointer(doc, options.entry, pointer, check)
    else await options.entry.revealComposer()
    options.entry.handoff?.()
    check()
    const launcher = () => visible<HTMLButtonElement>('[data-home-app="app-factory"]')
    if (!launcher()) await options.home(signal)
    const plus = await until(launcher,
      '对话首页的创建应用入口尚未就绪。')
    await click(plus)
    sessionId = await until(() => doc.body.dataset.workspaceSurface === 'app-factory'
      ? doc.body.dataset.appFactoryChatSession : undefined, '新应用的对话尚未就绪。', 15_000)
    draft = options.bind(stop)
    notifyModel('attach')
    await rpc('prepare', { fresh: true, locale: 'zh' })
    prepared = true
    await submit(compareDemoTurns[0]!)
    await adjustPrototype()
    await submit(compareDemoTurns[1]!)
    await inspectPreview('差异列表')
    await wait(1650)
    await submit(compareDemoTurns[2]!)
    await inspectPreview('变更审阅')
    const files = await draft.sampleFiles()
    if (files.length !== 2) throw Error('演示 PDF 文件尚未准备好。')
    const panel = await openKnowledge()
    await dropPdf(panel, files[0]!.fileId, 'left')
    await inspectPreview(files[0]!.name)
    await wait(320)
    await dropPdf(panel, files[1]!.fileId, 'right')
    await inspectPreview(files[1]!.name)
    await inspectPreview('导出差异 CSV')
    await wait(2300)

    await click(await until(() => visible<HTMLButtonElement>('.af-publish-action', factory()), '发布按钮尚未就绪。'))
    const publish = await until(() => visible<HTMLDialogElement>('dialog.af-publish[open]', factory()), '发布对话框尚未就绪。')
    const name = publish.querySelector<HTMLInputElement>('input[name=name]')!
    await click(name, () => { name.focus(); name.select() })
    await type(name, '文档比对')
    await click(publish.querySelector<HTMLButtonElement>('[data-source="generate"]')!)
    const iconDescription = publish.querySelector<HTMLInputElement>('input[name=iconPrompt]')!
    await click(iconDescription, () => iconDescription.focus())
    await type(iconDescription, iconPrompt)
    const generate = publish.querySelector<HTMLButtonElement>('[data-action="generate"]')!
    await click(generate)
    await until(() => generate.textContent === '用 AI 重新绘制' && !generate.disabled ? true : undefined,
      '请确认图标生成结果后继续发布。', 24_000)
    await wait(550)
    await click(publish.querySelector<HTMLButtonElement>('[type=submit]')!)
    await until(() => draft!.published() ? true : undefined, '暂时未确认发布成功。')
    await wait(950)
  } finally {
    unregisterInteraction()
    pointer.dispose()
    if (prepared) await rpc('dispose').catch(() => {})
    notifyModel('release')
    draft?.close()
  }
}
