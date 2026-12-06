import { createHomeGuideTimeline } from '../home-guide-timeline'
import type { FactoryBoardData, FactoryBoardItem } from './board'
import { requestFactoryIcon } from './agent'
import { getFactoryIconAssignments } from './catalog'

export const documentCompareDemoName = '文档比对'
export const documentCompareDemoDescription = '并排比较 PDF、Word 和文本，定位新增、删除与修改，并使用当前账号的模型解读差异。'
const iconPrompt = '两个错开的文档轮廓，前页中间用一对短横线表现文本差异，圆角、单色、纯色填充，无文字、无渐变。'
const preparedIconMarks = [
  'M6 12h8v2H6zM6 17h5v2H6z',
  'M6 12h7v2H6zM8.5 16h2v2H13v2h-2.5v2h-2v-2H6v-2h2.5z',
  'M6 14h4v-2l4 3-4 3v-2H6zM6 20h8v2H6z',
]
const preparedIcon = (mark: string) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">' +
  '<path fill="#000" d="M11 2h9l5 5v12a3 3 0 0 1-3 3h-2v-3h2V8l-3-3h-8z"/>' +
  '<path fill="#000" fill-rule="evenodd" d="M5 6h10a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z' +
  mark + '"/></svg>'

export async function generateDocumentCompareDemoIcon(
  host: HTMLElement, projectId: string, description: string, signal: AbortSignal,
) {
  const generator = host.querySelector('.af-publish-generator')
  generator?.parentElement?.querySelector('.af-compare-demo-icon-note')?.remove()
  if (description !== iconPrompt) return requestFactoryIcon(host.ownerDocument, description, signal)
  try {
    return await requestFactoryIcon(host.ownerDocument, description, AbortSignal.any([signal, AbortSignal.timeout(18_000)]))
  } catch (error) {
    signal.throwIfAborted()
    const { otherIcons } = getFactoryIconAssignments(projectId)
    const svg = preparedIconMarks.map(preparedIcon).find(value => !otherIcons.has('data:image/svg+xml,' + encodeURIComponent(value)))
    if (!svg) throw error
    const notice = host.ownerDocument.createElement('p')
    notice.className = 'af-compare-demo-icon-note'
    notice.setAttribute('role', 'status')
    notice.textContent = '当前生成服务不可用或响应较慢，本次演示使用预生成的 AI 图标。'
    generator?.after(notice)
    return svg
  }
}

export const documentCompareDemoSteps = [
  { id: 'prompt', title: '输入需求', detail: '同一份制度的两个版本，先查清具体改了什么。', hold: 11_000,
    prompt: '为我创建一个叫「文档比对」的应用。左边放旧稿，右边放新稿，支持导入 PDF、Word 和文本。用颜色标出新增、删除和修改，点击右侧的差异就定位到原文。先生成可编辑的原型。' },
  { id: 'prototype', title: '查看生成的原型', detail: '应用工厂将需求整理成可编辑的画板。旧稿、新稿和差异列表都有各自的位置。', hold: 13_000 },
  { id: 'edit', title: '修改原型', detail: '把「仅看差异」加在顶部，便于快速复核多页制度。', hold: 14_000,
    prompt: '给原型加一个默认关闭的「仅看差异」开关，放在工具栏，左右文档和差异列表继续保留。' },
  { id: 'application', title: '生成完整应用', detail: '用两份虚构制度 PDF 验证，点击右侧差异能定位到对应原页。', hold: 18_000,
    prompt: '根据修改后的原型生成完整应用。PDF 多页连续显示，支持左右同步阅读和「仅看差异」。为差异列表加入 AI 解读，使用当前账号的模型能力。' },
  { id: 'icon', title: '用 AI 生成发布图标', detail: '在发布应用中选择「AI 生成」，描述图标并生成。', hold: 9_000, prompt: iconPrompt },
  { id: 'publish', title: '发布「文档比对」', detail: '在发布确认中打开应用，之后可从首页应用栏再次进入。', hold: 12_000 },
] as const

export function documentComparePrototype(width: number): FactoryBoardData {
  const frame = (id: string, text: string, x: number, y: number, width: number, height: number): FactoryBoardItem =>
    ({ id, kind: 'frame', text, x, y, width, height })
  const text = (id: string, value: string, x: number, y: number, width: number): FactoryBoardItem =>
    ({ id, kind: 'text', text: value, x, y, width, height: 40 })
  const items: FactoryBoardItem[] = [
    text('title', '文档比对', 20, 13, 145),
    frame('old', '旧稿', 20, 77, 165, 236),
    frame('new', '新稿', 199, 77, 165, 236),
    frame('changes', '差异列表', 378, 77, 155, 236),
    { id: 'old-import', kind: 'button', text: '导入旧稿', x: 42, y: 132, width: 122, height: 36 },
    { id: 'new-import', kind: 'button', text: '导入新稿', x: 220, y: 132, width: 122, height: 36 },
    text('old-content', '档案保留 30 天', 39, 196, 125),
    text('new-content', '档案保留 90 天', 218, 196, 125),
    text('change-content', '修改 · 保留期限', 394, 135, 122),
  ]
  const zoom = Math.min(1, Math.max(.42, (width - 24) / 550))
  return { items, viewport: { x: Math.max(0, (width - 550 * zoom) / 2), y: 22, zoom } }
}

const prototypeChange = [{ action: 'add', kind: 'checkbox', text: '仅看差异', checked: false,
  x: 199, y: 18, width: 145, height: 32 }]

export function mountDocumentCompareDemo(host: HTMLElement, flow: {
  current(): boolean
  createPrototype(): Promise<void>
  editPrototype(changes: unknown): Promise<void>
  createApplication(): Promise<void>
  reviewApplication(): Promise<boolean>
  openPublish(): Promise<void>
  isPublished(): boolean
  openPublished(): Promise<void>
  stop(): void
}) {
  const doc = host.ownerDocument
  const controller = new AbortController()
  const panel = doc.createElement('section')
  panel.className = 'af-compare-demo'
  panel.setAttribute('aria-label', '文档比对演示')
  const heading = doc.createElement('header')
  const status = doc.createElement('strong')
  status.setAttribute('aria-live', 'polite')
  const details = doc.createElement('p')
  const prompt = doc.createElement('blockquote')
  prompt.setAttribute('aria-label', '演示提示词')
  const controls = doc.createElement('div')
  controls.className = 'af-compare-demo-controls'
  function control(label: string, action: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.onclick = action
    controls.append(button)
    return button
  }
  const pause = control('暂停', () => {
    const { phase } = timeline.snapshot()
    if (phase === 'error') timeline.retry()
    else if (phase === 'playing') timeline.pause()
    else timeline.play()
  })
  const next = control('下一步', () => timeline.next())
  control('结束演示', flow.stop)
  heading.append(status, controls)
  panel.append(heading, details, prompt)
  host.append(panel)

  const ready = async () => {
    await timeline.waitUntilPlaying()
    controller.signal.throwIfAborted()
    if (!flow.current()) throw new DOMException('应用项目已切换。', 'AbortError')
  }
  const wait = async (ms: number) => {
    await timeline.wait(ms, controller.signal)
    await ready()
  }
  const find = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)
  async function until<T>(read: () => T | undefined | Promise<T | undefined>, message: string, time = 4000): Promise<T> {
    for (let remaining = time; remaining > 0; remaining -= 50) {
      await ready()
      const value = await read()
      await ready()
      if (value !== undefined) return value
      await wait(50)
    }
    throw Error(message)
  }
  const publishDialog = 'dialog.af-publish[open]'
  const timeline = createHomeGuideTimeline({
    steps: documentCompareDemoSteps,
    async run(id) {
      await ready()
      switch (id) {
        case 'prototype':
          await flow.createPrototype()
          break
        case 'edit':
          await wait(3200)
          await flow.editPrototype(prototypeChange)
          break
        case 'application':
          await wait(3200)
          await flow.createApplication()
          await until(async () => await flow.reviewApplication() || undefined, '示例 PDF 尚未就绪。')
          break
        case 'icon': {
          if (!find(publishDialog)) await flow.openPublish()
          const dialog = await until(() => find<HTMLDialogElement>(publishDialog) ?? undefined, '发布对话框未打开。')
          dialog.querySelector<HTMLButtonElement>('[data-source="generate"]')!.click()
          const input = dialog.querySelector<HTMLInputElement>('[name="iconPrompt"]')!
          input.value = iconPrompt
          input.dispatchEvent(new Event('input', { bubbles: true }))
          await wait(1000)
          const generate = dialog.querySelector<HTMLButtonElement>('[data-action="generate"]')!
          if (!generate.disabled) generate.click()
          await until(() => {
            if (!dialog.open) throw Error('发布对话框已关闭，可重试这一幕。')
            if (generate.disabled) return
            const error = dialog.querySelector<HTMLElement>('[role="alert"]:not([hidden])')?.textContent
            if (error) throw Error(error)
            if (generate.textContent === '用 AI 重新绘制') return true
          }, '图标还在生成，可重试或继续手动发布。', 65_000)
          break
        }
        case 'publish': {
          if (flow.isPublished()) break
          const submit = await until(() => find<HTMLButtonElement>(publishDialog + ' [type="submit"]') ?? undefined,
            '请先完成 AI 图标生成。')
          submit.click()
          await until(() => {
            const error = find<HTMLElement>(publishDialog + ' [role="alert"]:not([hidden])')?.textContent
            if (error) throw Error(error)
            if (flow.isPublished()) return true
          }, '暂时未确认发布成功，可重试。', 12_000)
          break
        }
      }
    },
    onChange({ phase, index, busy }) {
      if (phase === 'disposed') return
      const step = documentCompareDemoSteps[index]
      if (step) {
        status.textContent = step.title
        details.textContent = step.detail
        prompt.textContent = 'prompt' in step ? step.prompt : ''
      }
      prompt.hidden = !prompt.textContent
      pause.textContent = phase === 'error' ? '重试' : phase === 'playing' ? '暂停' : '继续'
      next.disabled = busy || phase === 'error'
      if (phase === 'completed') {
        status.textContent = '应用已发布'
        details.textContent = '从首页应用栏即可打开「文档比对」。'
        pause.hidden = next.hidden = true
        void flow.openPublished().catch(error => { details.textContent = String(error) })
      }
    },
    onError(error) {
      details.textContent = error instanceof Error ? error.message : String(error)
    },
  })
  timeline.play()
  return () => {
    controller.abort()
    timeline.dispose()
    panel.remove()
  }
}
