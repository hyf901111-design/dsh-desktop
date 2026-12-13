import { compareAnalysisTab, compareDemoTurns, compareDraftTitle, compareReviewControls } from '../../../packages/dsh-research-task-runtime/document-compare-guide-copy.js'
import { KNOWLEDGE_FILE_DRAG_TYPE } from '../../shared/knowledge-drag'
import { createHomeGuidePointer, homeGuideTargetPoint } from '../home-guide-pointer'
import { observeHomeGuideUserActions } from '../home-guide-user-actions'
import { closeExploreWithGuidePointer } from '../home-guide-explore-entry'
import { createHomeGuideTimeline, type GuideTimeline } from '../home-guide-timeline'
import type { HomeOperationActionContext } from '../home-operations'
import type { AppFactoryObservation } from './runtime'
import type { FactoryBoardData, FactoryBoardItem } from './board'
import type { FactoryAiResult } from '../../shared/app-factory-ai'
import { documentCompareIcon, documentCompareIconSvg } from './document-compare/branding'

const exampleChange = '修改 · 保留期限'
const analysisRecommendation = '执行建议：更新文档和日志的清理周期，核对临时权限到期设置，并将导出审批编号纳入审计记录。'
const sampleAnalysis = [
  '留存与权限：文档归档由 30 天延长至 90 天，操作日志由 180 天延长至 365 天，临时访问权限由 14 天缩短至 7 天。',
  '审计与应急：新稿要求批量导出记录用途和审批编号，同时删除了按季度汇总应急演练记录的要求。',
  analysisRecommendation,
].join('\n\n')
export const documentCompareDemoIconSvg = documentCompareIconSvg
export const documentCompareDemoIcon = documentCompareIcon

function delay(win: Window, milliseconds: number, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', cancel)
    const timer = win.setTimeout(() => { cleanup(); resolve() }, milliseconds)
    const cancel = () => { win.clearTimeout(timer); cleanup(); reject(signal.reason) }
    signal.addEventListener('abort', cancel, { once: true })
  })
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
    text('change-content', exampleChange, 394, 177, 122),
  ]
  const zoom = Math.min(1, Math.max(.42, (width - 24) / 550))
  const center = Math.max(0, (width - 550 * zoom) / 2)
  return { items: items.map(item => ({ ...item, x: center + item.x * zoom, y: 22 + item.y * zoom,
    width: item.width * zoom, height: item.height * zoom })), viewport: { x: 0, y: 0, zoom: 1 } }
}

type DemoDraft = {
  current(): boolean
  apply(turn: (typeof compareDemoTurns)[number]['id'], wait: (ms: number) => Promise<void>, report: () => Promise<void>): Promise<void>
  observe(includeControlPoints?: boolean): Promise<AppFactoryObservation | undefined>
  clickPreview(ref: string, analysis?: (signal: AbortSignal) => Promise<FactoryAiResult>): Promise<void>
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
  let timeline: GuideTimeline | undefined
  const notifyModel = (phase: 'capture' | 'attach' | 'release') =>
    doc.dispatchEvent(new win.CustomEvent('sherlock:document-compare-model', { detail: { phase, runId, sessionId } }))
  const check = () => {
    signal.throwIfAborted()
    if (draft && !draft.current()) throw new DOMException('已离开演示应用。', 'AbortError')
  }
  const wait = async (ms: number) => {
    check()
    if (timeline) await timeline.wait(ms, signal)
    else await delay(win, ms, signal)
    check()
  }
  const waitUntilPlaying = async () => {
    check()
    await timeline?.waitUntilPlaying()
    check()
  }
  const pointer = createHomeGuidePointer(doc, {
    runId, signal, initialPosition: options.entry.origin, wait, waitUntilPlaying,
  })
  let autoPaused = false
  const pauseByUser = () => {
    autoPaused = false
    timeline?.pause()
  }
  const unregisterInteraction = observeHomeGuideUserActions(doc, pauseByUser, '.od-app-factory,#odyssey-right-workspace-panel')
  async function until<T>(read: () => T | undefined | Promise<T | undefined>, message: string, timeout = 8000): Promise<T> {
    for (let remaining = timeout; ; remaining -= 60) {
      await waitUntilPlaying()
      const value = await read()
      if (value !== undefined) return value
      if (remaining <= 0) throw Error(message)
      await wait(60)
    }
  }
  const visible = <T extends HTMLElement>(selector: string, root: ParentNode | null = doc) =>
    root && [...root.querySelectorAll<T>(selector)].find(node => node.getClientRects().length &&
      !node.closest('[hidden],[inert],[aria-hidden=true]') && win.getComputedStyle(node).visibility === 'visible') || undefined
  async function click(node: HTMLElement, action = () => node.click()) {
    await pointer.perform({ target: node, action: 'click', onClick: action })
  }
  const entryPointer = { perform: (action: Parameters<typeof pointer.perform>[0]) =>
    pointer.perform({ ...action, approachMs: 840 }) }
  const clickEntry = (target: HTMLElement) => entryPointer.perform({ target, action: 'click', onClick: () => target.click() })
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
  async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string, {
    current = () => input.isConnected, onWrite, characterInterval,
  }: { current?(): boolean; onWrite?(value: string): void; characterInterval?: number } = {}) {
    let before = input.value
    let written = ''
    const parts = characterInterval ? Array.from(value) : value.match(/.{1,3}/gsu) ?? []
    for (const part of parts) {
      if (!current() || input.value !== before) throw Error('输入内容已变化，已停止演示。')
      written += part
      write(input, written, part)
      onWrite?.(written)
      before = written
      if (written !== value) await wait(characterInterval ?? 28)
    }
  }
  function submission(turn: (typeof compareDemoTurns)[number]) {
    let typed = '', sent = false, applied = false, advanced = false
    return async () => {
      if (!sent) {
        const chat = visible('[data-odyssey-panel-tab-id="sherlock-research-conversation"]', right())
        if (!composer() && chat) await click(chat)
        const input = await until(composer, '右侧应用对话输入框尚未就绪。')
        if (input.value.trim() && input.value !== typed) throw Error('请先清空右侧对话草稿，再继续播放。')
        if (input.value !== turn.prompt) {
          await click(input, () => input.focus({ preventScroll: true }))
          await type(input, turn.prompt, { current: () => composer() === input, onWrite: value => { typed = value } })
          await wait(350)
        }
        await rpc('arm')
        const send = await until(() => composer()?.closest('.uV2eYG_root')?.querySelector<HTMLButtonElement>(
          'button.uV2eYG_primary:not(:disabled)') ?? undefined, '发送按钮尚未就绪。')
        await click(send, () => {
          if (composer()?.value !== turn.prompt) throw Error('演示提示词已变化，请清空对话草稿后继续。')
          sent = true
          send.click()
        })
      }
      if (!applied) {
        await rpc('accepted')
        await waitUntilPlaying()
        await draft!.apply(turn.id, wait, () => rpc('report', { stage: turn.id }))
        applied = true
      }
      if (!advanced) {
        await rpc('advance', { stage: turn.id })
        advanced = true
      }
      await rpc('flush')
    }
  }
  const boardItem = (kind: 'frame' | 'input' | 'button' | 'text', label: string) => [...factory().querySelectorAll<HTMLElement>(
    '.af-board-stage [data-kind="' + kind + '"][data-item]',
  )].find(node => node.textContent?.trim() === label && node.getClientRects().length)
  async function renamePrototypeItem(choice: HTMLElement, after: string) {
    const isButton = choice.dataset.kind === 'button'
    if (!choice.hasAttribute('data-editing')) {
      await click(choice, () => {
        const point = homeGuideTargetPoint(doc, choice, true)
        choice.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true, clientX: point.x, clientY: point.y }))
      })
    }
    const input = await until(() => visible<HTMLTextAreaElement>('.af-board-editor', factory()), '原型文字编辑器尚未就绪。')
    if (isButton) await wait(280)
    await type(input, after, { characterInterval: isButton ? 165 : undefined })
    await wait(isButton ? 480 : 180)
    input.dispatchEvent(new win.KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'Enter',
    }))
    return until(() => boardItem(isButton ? 'button' : 'input', after), '原型里的「' + after + '」未保存。')
  }
  type BoardPoint = { x: number; y: number }
  async function dragOnPrototype(stage: HTMLElement, source: HTMLElement, gesture: 'move' | 'draw',
    canvasPoints: { from(): BoardPoint; to(): BoardPoint }) {
    const fire = (target: HTMLElement, type: string, x: number, y: number, buttons: number) => {
      target.dispatchEvent(new win.PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons,
      }))
    }
    let ownsGesture = false
    try {
      await pointer.perform({ target: stage, fromTarget: source, action: 'drag', hover: 'none', canvasPoints,
        onFrame({ x, y, phase }) {
          if (phase === 'pressed') {
            if (stage.dataset.gesture) throw Error('请结束画板上的当前操作，再继续播放。')
            fire(source, 'pointerdown', x, y, 1)
            ownsGesture = true
            if (stage.dataset.gesture !== gesture) throw Error('原型画板尚未就绪，请继续播放重试。')
          }
          if (phase === 'dragging') fire(stage, 'pointermove', x, y, 1)
          if (phase === 'released') { fire(stage, 'pointerup', x, y, 0); ownsGesture = false }
        },
      })
    } finally {
      if (ownsGesture && stage.dataset.gesture) fire(stage, 'pointercancel', 0, 0, 0)
    }
  }
  let filterButtonId: string | undefined
  async function adjustPrototype() {
    if (!boardItem('input', compareReviewControls.search)) {
      const search = await until(() => boardItem('input', '搜索两篇文档'), '原型搜索框尚未就绪。')
      await renamePrototypeItem(search, compareReviewControls.search)
    }
    if (boardItem('button', compareReviewControls.filter)) return
    const review = await until(() => boardItem('frame', '差异列表'), '差异列表原型尚未就绪。')
    const stage = review.closest<HTMLElement>('.af-board-stage')!
    const point = (x: number, y: number) => {
      const bounds = review.getBoundingClientRect()
      return { x: bounds.left + bounds.width * x, y: bounds.top + bounds.height * y }
    }
    const belowButton = () => {
      const example = boardItem('text', exampleChange)
      return example && example.getBoundingClientRect().top >= point(0, .62).y ? example : undefined
    }
    if (!belowButton()) {
      const example = await until(() => boardItem('text', exampleChange), '示例差异文字尚未就绪。')
      await dragOnPrototype(stage, example, 'move', {
        from: () => homeGuideTargetPoint(doc, example, true),
        to: () => ({ x: homeGuideTargetPoint(doc, example, true).x, y: point(0, .75).y }),
      })
      await until(belowButton, '示例差异文字尚未移到筛选按钮下方。')
    }
    let filter = filterButtonId ? visible<HTMLElement>('[data-item="' + filterButtonId + '"]', stage) : boardItem('button', '按钮')
    if (!filter) {
      const components = visible('[data-action="components"]', factory())
      if (components) await click(components)
      else {
        await click(await until(() => visible('[data-action="overflow"]', factory()), '原型画板工具尚未就绪。'))
        await click(await until(() => visible('.af-board-menu [data-action="components"]', factory()), '原型组件菜单尚未就绪。'))
      }
      await click(await until(() => visible('.af-board-menu [data-action="button"]', factory()), '原型按钮工具尚未就绪。'))
      await dragOnPrototype(stage, stage, 'draw', { from: () => point(.08, .44), to: () => point(.92, .60) })
      filter = await until(() => boardItem('button', '按钮'), '新插入的按钮尚未就绪。')
    }
    filterButtonId = filter.dataset.item
    await renamePrototypeItem(filter, compareReviewControls.filter)
  }
  async function inspectPreview(checkLabel: string, enabledControl = false) {
    return until(async () => {
      const snapshot = await draft!.observe()
      if (snapshot && ((!enabledControl && snapshot.text.includes(checkLabel)) ||
          snapshot.controls.some(item => item.label.includes(checkLabel)))) return snapshot
    }, '应用预览尚未显示' + checkLabel + '。')
  }
  async function openKnowledge() {
    const tab = () => visible<HTMLElement>('[role=tab][data-odyssey-panel-tab-id="sherlock-knowledge-library"]', right())
    const library = () => visible('[data-knowledge-panel-host]:not([data-knowledge-panel-file])', right())
    if (!library()) {
      const existing = tab()
      if (existing) await click(existing)
      else doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-library-open-tab'))
    }
    const panel = await until(library, '右侧知识库尚未打开。')
    const search = visible<HTMLInputElement>('input[type="search"], input[aria-label="搜索知识库文件"]', panel)
    if (search && search.value.trim() !== '文档比对演示') {
      await click(search, () => search.focus())
      await type(search, '文档比对演示')
    }
    return panel
  }
  async function dropPdf(panel: HTMLElement, fileId: string, side: 'left' | 'right') {
    const row = await until(() => visible<HTMLElement>('[draggable=true][data-knowledge-file-id="' + fileId + '"]',
      panel.isConnected ? panel : right()),
      '知识库中的演示 PDF 尚未就绪。')
    row.scrollIntoView({ block: 'nearest' })
    const transfer = new win.DataTransfer()
    const fire = (target: HTMLElement, type: string, x = 0, y = 0) => target.dispatchEvent(new win.DragEvent(type, {
      dataTransfer: transfer, bubbles: true, cancelable: true, clientX: x, clientY: y,
    }))
    const zoneSelector = '[data-document-compare-drop]'
    const targetSelector = '[data-document-compare-drop="' + side + '"]'
    const frame = await until(() => visible<HTMLIFrameElement>('.af-preview-frame iframe', factory()),
      '文档比对预览尚未就绪。')
    const landing = () => {
      const zone = visible<HTMLElement>(targetSelector)
      if (zone) return homeGuideTargetPoint(doc, zone, true)
      const bounds = frame.getBoundingClientRect()
      return { x: bounds.left + bounds.width * (side === 'left' ? .25 : .75), y: bounds.top + bounds.height * .55 }
    }
    let hovered: HTMLElement | undefined
    try {
      row.dataset.homeGuideFileSource = runId
      await pointer.perform({ target: frame, targetPoint: landing, fromTarget: row, action: 'drag', hover: 'none',
        onFrame({ x, y, phase }) {
          if (phase === 'pressed') {
            fire(row, 'dragstart', x, y)
            if (!transfer.types.includes(KNOWLEDGE_FILE_DRAG_TYPE)) throw Error('无法从知识库拖动此文件。')
          }
          if (phase !== 'dragging' && phase !== 'released') return
          const hit = doc.elementFromPoint(x, y)?.closest<HTMLElement>(zoneSelector) ?? undefined
          if (hit !== hovered) {
            if (hovered) fire(hovered, 'dragleave', x, y)
            if (hit) fire(hit, 'dragenter', x, y)
            hovered = hit
          }
          if (hit) fire(hit, 'dragover', x, y)
          if (phase === 'released') {
            if (!hit?.matches(targetSelector)) throw Error('文档比对文件放置区尚未就绪。')
            fire(hit, 'drop', x, y)
          }
        },
      })
    } finally {
      delete row.dataset.homeGuideFileSource
      fire(row, 'dragend')
    }
  }
  async function clickPreview(label: string, analysis?: (signal: AbortSignal) => Promise<FactoryAiResult>) {
    const control = await until(async () => (await draft!.observe(true))?.controls.find(item => item.label === label && item.point),
      '应用预览尚未显示「' + label + '」。')
    const frame = await until(() => visible<HTMLIFrameElement>('.af-preview-frame iframe', factory()), '文档比对预览尚未就绪。')
    const { x, y } = control.point!
    let activated: Promise<void> | undefined
    await pointer.perform({ target: frame, hover: 'none', action: 'click', targetPoint: () => {
      const bounds = frame.getBoundingClientRect()
      return { x: bounds.left + x * bounds.width, y: bounds.top + y * bounds.height }
    }, onClick() {
      activated = draft!.clickPreview(control.ref, analysis)
      void activated.catch(() => {})
    } })
    await activated
  }
  async function showAnalysis() {
    const snapshot = await draft!.observe()
    if (snapshot?.text.includes(analysisRecommendation)) return
    if (!snapshot?.controls.some(item => item.label === '总结全部差异')) await clickPreview(compareAnalysisTab)
    if (!(await draft!.observe())?.text.includes('正在解读差异…')) await clickPreview('总结全部差异', async analysisSignal => {
      await wait(1700)
      analysisSignal.throwIfAborted()
      return { text: sampleAnalysis, model: '文档比对演示', requestId: runId }
    })
    await until(async () => (await draft!.observe())?.text.includes(analysisRecommendation) ? true : undefined, '演示分析结果尚未显示。')
  }
  const publication = () => visible<HTMLDialogElement>('dialog.af-publish[open]', factory())
  async function publishApp() {
    if (draft!.published()) return
    if (!publication()) {
      await click(await until(() => visible<HTMLButtonElement>('.af-publish-action', factory()), '发布按钮尚未就绪。'))
    }
    const publish = await until(publication, '发布对话框尚未就绪。')
    await until(() => visible('.af-publish-avatar i', publish)?.style.maskImage.includes(documentCompareDemoIcon) ? true : undefined,
      '应用图标尚未就绪。')
    await wait(550)
    const submit = publish.querySelector<HTMLButtonElement>('[type=submit]')!
    if (!submit.disabled) await click(submit)
    await until(() => draft!.published() ? true : undefined, '暂时未确认发布成功。')
    await wait(950)
  }

  async function playScenes() {
    let files: Awaited<ReturnType<DemoDraft['sampleFiles']>> | undefined
    async function importSample(index: number, side: 'left' | 'right') {
      await inspectPreview(compareAnalysisTab, true)
      files ??= await draft!.sampleFiles()
      const file = files[index]
      if (!file) { files = undefined; throw Error('演示 PDF 文件尚未准备好。') }
      const panel = await openKnowledge()
      const inSlot = (preview?: AppFactoryObservation) => {
        const text = preview?.text ?? ''
        const left = text.indexOf('\n旧稿')
        const right = text.indexOf('\n新稿', left + 1)
        const name = text.indexOf(file.name, left + 1)
        return left >= 0 && right > left && (side === 'left' ? name > left && name < right : name > right)
      }
      if (!inSlot(await draft!.observe())) await dropPdf(panel, file.fileId, side)
      await until(async () => inSlot(await draft!.observe()) ? true : undefined, '尚未在对应栏看到「' + file.name + '」。', 12_000)
    }
    const scenes = [
      { id: 'prepare', hold: 0, run: async () => { prepared = true; await rpc('prepare', { fresh: true, locale: 'zh' }) } },
      { id: 'prototype', hold: 0, run: submission(compareDemoTurns[0]!) },
      { id: 'adjust', hold: 0, run: adjustPrototype },
      { id: 'generate', hold: 0, run: submission(compareDemoTurns[1]!) },
      { id: 'review', hold: 1650, run: async () => { await inspectPreview('差异列表') } },
      { id: 'revise', hold: 0, run: submission(compareDemoTurns[2]!) },
      { id: 'old-pdf', hold: 320, run: () => importSample(0, 'left') },
      { id: 'new-pdf', hold: 0, run: () => importSample(1, 'right') },
      { id: 'compare', hold: 650, run: async () => { await inspectPreview('导出差异 CSV', true) } },
      { id: 'analyse', hold: 3100, run: showAnalysis },
      { id: 'publish', hold: 0, run: publishApp },
    ]
    const root = factory()
    const playback = doc.createElement('button')
    playback.type = 'button'
    playback.className = 'odyssey-home-guide-resume'
    playback.dataset.compareDemoPlayback = ''
    const placeControl = () => {
      const slot = publication()?.querySelector('footer') ?? root.querySelector('.af-generation') ??
        root.querySelector('.af-tools') ?? root.querySelector('.af-header')
      if (slot && playback.parentElement !== slot)
        slot.insertBefore(playback, slot.querySelector('.af-publish-action, [type=submit]'))
    }
    const observer = new win.MutationObserver(placeControl)
    observer.observe(root, { childList: true })
    observer.observe(root.querySelector('.af-header')!, { childList: true })
    const visibility = () => {
      if (!timeline || signal.aborted || !draft?.current()) return
      if (doc.hidden || !doc.hasFocus()) {
        if (timeline.snapshot().phase !== 'playing') return
        autoPaused = true
        timeline.pause({ retryInterruptedStep: true })
      } else if (autoPaused) {
        autoPaused = false
        timeline.play()
      }
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat ||
          visible('dialog[open], [role=menu], .af-board-editor, .VOzbGW_overlay') ||
          timeline?.snapshot().phase !== 'playing') return
      event.preventDefault()
      pauseByUser()
    }
    doc.addEventListener('keydown', escape, true)
    doc.addEventListener('visibilitychange', visibility)
    win.addEventListener('blur', visibility)
    win.addEventListener('focus', visibility)
    let failureText = ''
    const status = root.querySelector<HTMLElement>('.af-status')!
    try {
      await new Promise<void>((resolve, reject) => {
        const abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort, { once: true })
        timeline = createHomeGuideTimeline({
          steps: scenes,
          run: id => scenes.find(scene => scene.id === id)!.run(),
          canRetryInterruptedStep: id => ['adjust', 'review', 'old-pdf', 'new-pdf', 'compare', 'analyse', 'publish'].includes(id),
          onChange({ phase }) {
            if (phase === 'completed') {
              signal.removeEventListener('abort', abort)
              resolve()
              return
            }
            if (phase === 'disposed') return
            const playing = phase === 'playing'
            if (!playing) pointer.hide()
            const label = playing ? '暂停演示' : '继续播放演示'
            if (playback.title !== label) {
              playback.title = label
              playback.setAttribute('aria-label', label)
              playback.innerHTML = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16"><path fill="currentColor" d="' +
                (playing ? 'M4 3h3v10H4zm5 0h3v10H9z' : 'M4 2.9a.7.7 0 0 1 1.06-.6l7.62 5.1a.72.72 0 0 1 0 1.2l-7.62 5.1a.7.7 0 0 1-1.06-.6z') +
                '"/></svg>'
            }
            placeControl()
          },
          onError(error) {
            if (signal.aborted || !draft?.current()) { abort(); return }
            failureText = error instanceof Error ? error.message : '演示已中断，请继续播放。'
            status.textContent = failureText
          },
        })
        playback.onclick = () => {
          const phase = timeline!.snapshot().phase
          if (phase === 'playing') pauseByUser()
          else {
            autoPaused = false
            if (status.textContent === failureText) status.textContent = ''
            if (phase === 'error') timeline!.retry()
            else timeline!.play({ retryInterruptedStep: true })
          }
        }
        if (signal.aborted) abort()
        else { timeline.play(); visibility() }
      })
    } finally {
      timeline?.dispose()
      observer.disconnect()
      playback.remove()
      doc.removeEventListener('keydown', escape, true)
      doc.removeEventListener('visibilitychange', visibility)
      win.removeEventListener('blur', visibility)
      win.removeEventListener('focus', visibility)
    }
  }

  try {
    notifyModel('capture')
    if (options.entry.demoEntry) await closeExploreWithGuidePointer(doc, options.entry, entryPointer, check)
    else await options.entry.revealComposer()
    options.entry.handoff?.()
    check()
    const settings = () => visible<HTMLElement>('.VOzbGW_overlay')
    if (settings()) {
      const back = await until(() => visible<HTMLButtonElement>('button.sherlock-settings-back', settings() ?? null),
        '设置页的返回应用按钮尚未就绪。')
      await clickEntry(back)
      await until(() => settings() ? undefined : true, '设置页尚未关闭。')
    }
    const launcher = () => visible<HTMLButtonElement>('[data-home-app="app-factory"]')
    const menuCreate = () => visible<HTMLButtonElement>('.st-menu[data-sidebar-more] [data-st-create-app]')
    const sidebarMore = visible<HTMLButtonElement>('[data-dsh-sidebar-root] button.st-more')
    let create = launcher()
    if (!create && sidebarMore) {
      if (!menuCreate()) await clickEntry(sidebarMore)
      create = await until(menuCreate, '侧栏更多菜单里的创建新应用尚未就绪。')
    }
    if (!create) {
      await options.home(signal)
      create = await until(launcher, '对话首页的创建应用入口尚未就绪。')
    }
    const previousProject = doc.body.dataset.appFactoryProject
    const previousSession = doc.body.dataset.appFactoryChatSession
    await clickEntry(create)
    sessionId = await until(() => {
      const { workspaceSurface, appFactoryProject, appFactoryChatSession } = doc.body.dataset
      if (workspaceSurface === 'app-factory' && appFactoryProject && appFactoryProject !== previousProject &&
          appFactoryChatSession !== previousSession) return appFactoryChatSession
    }, '新应用的对话尚未就绪。', 15_000)
    const expandedSidebar = () => visible<HTMLElement>('[data-dsh-sidebar-root][data-dsh-sidebar-wide=true]')
    const collapse = visible<HTMLButtonElement>('button.hHd-Xa_toggle:not(:disabled)', expandedSidebar() ?? null)
    if (collapse) {
      collapse.click()
      await until(() => expandedSidebar() ? undefined : true, '左侧栏尚未收起。')
    }
    draft = options.bind(stop)
    notifyModel('attach')
    await playScenes()
  } finally {
    unregisterInteraction()
    pointer.dispose()
    if (prepared) await rpc('dispose').catch(() => {})
    notifyModel('release')
    draft?.close()
  }
}
