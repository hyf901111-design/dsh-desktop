import modules from '../../../build/brand/odyssey-b-plugin-18.svg?raw'
import board from '../../../build/brand/odyssey-app-research.svg?raw'
import notes from '../../../build/brand/odyssey-app-note.svg?raw'
import sheets from '../../../build/brand/odyssey-app-spreadsheet.svg?raw'
import book from '../../../build/brand/odyssey-knowledge-base.svg?raw'
import star from '../../../build/brand/figma-favorite-selected.svg?raw'
import folder from '../../../build/brand/odyssey-board-folder-closed-18.svg?raw'
import bell from '../../../build/brand/odyssey-b-notifications-20.svg?raw'
import styles from './publish-dialog.css?raw'
import { normalizeFactoryIcon } from './catalog'

export type FactoryPublishDetails = { name: string; description: string; icon: string }

// Drop design-tool metadata from these bundled path-only icons before storing them.
function libraryIcon(svg: string) {
  return 'data:image/svg+xml,' + encodeURIComponent(svg.replace(/\s(?:id|style|overflow|preserveAspectRatio)="[^"]*"/g, '').trim())
}
const library = [
  ['应用', modules], ['研究', board], ['笔记', notes], ['表格', sheets],
  ['知识库', book], ['星标', star], ['文件夹', folder], ['通知', bell]
].map(([label, svg]) => ({ label: label!, icon: libraryIcon(svg!) }))

export function defaultFactoryIcon() { return library[0]!.icon }

export function showFactoryPublish(
  host: HTMLElement, initial: FactoryPublishDetails,
  submit: (details: FactoryPublishDetails) => Promise<void>,
  generate: (description: string) => Promise<string>
): () => void {
  return showAppDetails(host, initial, details => submit(details), generate)
}

type ListingState = { listed: boolean; releaseNumber: number }

export function showFactoryManagement(
  host: HTMLElement, initial: FactoryPublishDetails, state: ListingState,
  save: (details: FactoryPublishDetails, listed: boolean) => Promise<void>,
  generate: (description: string) => Promise<string>
): () => void {
  return showAppDetails(host, initial, save, generate, state)
}

function showAppDetails(
  host: HTMLElement, initial: FactoryPublishDetails,
  submit: (details: FactoryPublishDetails, listed: boolean) => Promise<void>,
  generate: (description: string) => Promise<string>, listing?: ListingState
): () => void {
  const doc = host.ownerDocument
  const win = doc.defaultView!
  const previousFocus = doc.activeElement instanceof win.HTMLElement ? doc.activeElement : null
  const overlay = doc.createElement('div')
  overlay.className = 'af-publish-overlay'
  const originalPosition = host.style.position
  const needsPosition = !host.style.position && ['static', ''].includes(win.getComputedStyle(host).position)
  if (needsPosition) host.style.position = 'relative'
  const siblings = [...host.children].filter((node): node is HTMLElement =>
    node instanceof win.HTMLElement && !node.inert && node.tagName !== 'STYLE')
  siblings.forEach(node => { node.inert = true })
  const style = doc.createElement('style')
  style.textContent = styles
  const dialog = doc.createElement('dialog')
  dialog.className = 'af-publish'
  const title = listing ? '应用管理' : '发布应用'
  const action = listing ? '保存' : '发布'
  dialog.setAttribute('aria-label', title)
  dialog.innerHTML = `<form novalidate>
    <header class="af-details-heading"><h2>${title}</h2>${listing ? '<span class="af-release-version"></span>' : ''}</header>
    <div class="af-publish-identity"><div class="af-publish-avatar" aria-label="应用图标预览"><i></i></div>
    <label>应用名称<input name="name" required maxlength="128" autocomplete="off" placeholder="给应用起个名字"></label></div>
    <label>应用说明<textarea name="description" required maxlength="4096" rows="2" placeholder="这个应用可以做什么？"></textarea></label>
    <section aria-label="应用图标"><div class="af-publish-icons-heading"><h3>应用图标</h3>
      <div class="af-publish-source" role="group" aria-label="图标来源">
        <button type="button" data-source="library" aria-pressed="true">图标库</button><button type="button" data-source="generate" aria-pressed="false">AI 生成</button>
      </div></div><div class="af-publish-library" role="group" aria-label="图标库"></div>
      <div class="af-publish-generator" hidden><label>图标描述<input name="iconPrompt" maxlength="512" autocomplete="off" placeholder="描述想要的图形，例如一艘帆船"></label>
      <button type="button" data-action="generate">生成图标</button></div>
    </section>
    ${listing ? `<section class="af-listing-state">
      <div><h3>上架状态</h3><button type="button" role="switch" aria-label="上架状态" data-action="listing">
        <span></span><i aria-hidden="true"></i></button></div>
      <p hidden>下架后将移除首页、顶栏和侧栏入口，项目和应用数据会保留。</p>
    </section>` : ''}
    <p class="af-publish-error" role="alert" hidden></p>
    <footer><button type="button" data-action="cancel">取消</button><button class="af-publish-primary" type="submit">${action}</button></footer>
  </form>`
  const form = dialog.querySelector('form')!
  const name = form.elements.namedItem('name') as HTMLInputElement
  const description = form.elements.namedItem('description') as HTMLTextAreaElement
  const prompt = form.elements.namedItem('iconPrompt') as HTMLInputElement
  const preview = dialog.querySelector<HTMLElement>('.af-publish-avatar i')!
  const palette = dialog.querySelector<HTMLElement>('.af-publish-library')!
  const generator = dialog.querySelector<HTMLElement>('.af-publish-generator')!
  const generateButton = dialog.querySelector<HTMLButtonElement>('[data-action=generate]')!
  const publish = dialog.querySelector<HTMLButtonElement>('[type=submit]')!
  const cancel = dialog.querySelector<HTMLButtonElement>('[data-action=cancel]')!
  const error = dialog.querySelector<HTMLElement>('[role=alert]')!
  const sources = [...dialog.querySelectorAll<HTMLButtonElement>('[data-source]')]
  const listingSwitch = dialog.querySelector<HTMLButtonElement>('[data-action=listing]')
  let current = normalizeFactoryIcon(initial.icon, win) ?? defaultFactoryIcon()
  let listed = listing?.listed ?? true
  let generation = 0
  let generating = false
  let publishing = false
  let closed = false
  name.value = initial.name
  description.value = initial.description
  if (listing && listingSwitch) {
    const version = dialog.querySelector<HTMLElement>('.af-release-version')!
    version.textContent = 'v' + listing.releaseNumber
    version.title = '发布版本 ' + version.textContent
    const hint = dialog.querySelector<HTMLElement>('.af-listing-state p')!
    const syncListing = () => {
      listingSwitch.setAttribute('aria-checked', String(listed))
      listingSwitch.querySelector('span')!.textContent = listed ? '已上架' : '已下架'
      hint.hidden = listed || !listing.listed
    }
    listingSwitch.onclick = () => { listed = !listed; syncListing() }
    syncListing()
  }

  function message(text = '') {
    error.textContent = text
    error.hidden = !text
  }
  function setIcon(icon: string) {
    current = icon
    preview.style.maskImage = 'url("' + icon + '")'
    for (const [i, button] of [...palette.children].entries()) {
      button.setAttribute('aria-pressed', String(library[i]?.icon === current))
    }
  }
  for (const { label, icon } of library) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.title = label
    button.setAttribute('aria-label', label)
    const glyph = doc.createElement('i')
    glyph.style.maskImage = 'url("' + icon + '")'
    glyph.setAttribute('aria-hidden', 'true')
    button.append(glyph)
    button.onclick = () => { if (!publishing) { setIcon(icon); message() } }
    palette.append(button)
  }
  setIcon(current)
  function updateButtons() {
    publish.disabled = generating || publishing
    cancel.disabled = publishing
    generateButton.disabled = generating || publishing
    generateButton.textContent = generating ? '正在生成…' : '生成图标'
    if (listingSwitch) listingSwitch.disabled = publishing
    publish.textContent = publishing ? (listing ? '正在保存…' : '正在发布…') : action
    for (const control of [name, description, prompt, ...sources, ...palette.querySelectorAll('button')]) control.disabled = publishing
    form.setAttribute('aria-busy', String(publishing || generating))
  }
  function close() {
    if (closed) return
    closed = true
    generation++
    const restoreFocus = overlay.contains(doc.activeElement) || doc.activeElement === doc.body
    if (dialog.open) dialog.close()
    overlay.remove()
    siblings.forEach(node => { node.inert = false })
    if (needsPosition && host.style.position === 'relative') host.style.position = originalPosition
    if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
  }
  cancel.onclick = close
  dialog.addEventListener('cancel', event => { event.preventDefault(); if (!publishing) close() })
  overlay.addEventListener('click', event => { if (event.target === overlay && !publishing) close() })
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    if (!publishing) close()
  })
  sources.forEach(source => { source.onclick = () => {
    if (publishing) return
    const showGenerator = source.dataset.source === 'generate'
    palette.hidden = showGenerator
    generator.hidden = !showGenerator
    for (const button of sources) button.setAttribute('aria-pressed', String(button === source))
    if (!showGenerator) { generation++; generating = false; updateButtons() }
    if (showGenerator) prompt.focus()
    message()
  } })
  generateButton.onclick = async () => {
    if (generating || publishing) return
    const instruction = prompt.value.trim() || description.value.trim() || name.value.trim()
    if (!instruction) { message('请输入图标描述。'); prompt.focus(); return }
    const request = ++generation
    generating = true
    updateButtons()
    message()
    try {
      const result = (await generate(instruction)).trim()
      if (closed || request !== generation) return
      const icon = normalizeFactoryIcon(result.startsWith('<svg') ? 'data:image/svg+xml,' + encodeURIComponent(result) : result, win)
      if (!icon) throw new Error('生成的图标格式无效，请重试。')
      setIcon(icon)
    } catch (reason) {
      if (!closed && request === generation) message(reason instanceof Error ? reason.message : '生成图标失败，请重试。')
    } finally {
      if (!closed && request === generation) { generating = false; updateButtons() }
    }
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (publishing || generating || closed) return
    const title = name.value.trim()
    const summary = description.value.trim()
    if (!title || title.length > 128) { message('请输入 1 至 128 个字符的应用名称。'); name.focus(); return }
    if (!summary || summary.length > 4096) { message('请输入 1 至 4096 个字符的应用说明。'); description.focus(); return }
    publishing = true
    updateButtons()
    message()
    try {
      await submit({name: title, description: summary, icon: current}, listed)
      close()
    } catch (reason) {
      if (!closed) {
        publishing = false
        updateButtons()
        message(reason instanceof Error ? reason.message : action + '失败，请重试。')
        publish.focus()
      }
    }
  }
  overlay.append(style, dialog)
  host.append(overlay)
  dialog.show()
  name.focus()
  name.select()
  return close
}
