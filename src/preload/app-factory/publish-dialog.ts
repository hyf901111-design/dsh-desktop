import styles from './publish-dialog.css?raw'
import { getFactoryIconAssignments, normalizeFactoryIcon } from './catalog'
import { describedFactoryIcon } from './described-icon'
import { factoryIconLibrary } from './icon-library'
import { displayFactoryIcon } from './display-icon'

export const factoryDraftIconReady = 'odyssey:factory-draft-icon-ready'

export type FactoryPublishDetails = { name: string; description: string; icon: string }
type InitialDetails = FactoryPublishDetails & { id?: string }
type GenerateIcon = (description: string, signal: AbortSignal) => Promise<string>

export function defaultFactoryIcon() {
  const { otherIcons } = getFactoryIconAssignments()
  return factoryIconLibrary.find(entry => !otherIcons.has(entry.icon))?.icon ?? ''
}

export function showFactoryPublish(
  host: HTMLElement, initial: InitialDetails,
  submit: (details: FactoryPublishDetails) => Promise<void>,
  generate: GenerateIcon, reusableIcon?: string,
): () => void {
  return showAppDetails(host, initial, details => submit(details), generate, 'publish', reusableIcon)
}

type ListingState = { listed: boolean; releaseNumber: number }

export function showFactoryDraftDetails(
  host: HTMLElement, initial: InitialDetails,
  save: (details: FactoryPublishDetails) => Promise<void>,
  generate: GenerateIcon
): () => void {
  return showAppDetails(host, initial, details => save(details), generate, 'draft')
}

export function showFactoryManagement(
  host: HTMLElement, initial: InitialDetails, state: ListingState,
  save: (details: FactoryPublishDetails, listed: boolean) => Promise<void>,
  generate: GenerateIcon
): () => void {
  return showAppDetails(host, initial, save, generate, state)
}

function showAppDetails(
  host: HTMLElement, initial: InitialDetails,
  submit: (details: FactoryPublishDetails, listed: boolean) => Promise<void>,
  generate: GenerateIcon, mode: 'publish' | 'draft' | ListingState, reusableIcon?: string,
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
  const listing = typeof mode === 'object' ? mode : undefined
  const draft = mode === 'draft'
  const title = listing ? '应用管理' : draft ? '项目管理' : '发布应用'
  const action = mode === 'publish' ? '发布' : '保存'
  dialog.setAttribute('aria-label', title)
  dialog.innerHTML = `<form novalidate>
    <header class="af-details-heading"><h2>${title}</h2>${listing ? '<span class="af-release-version"></span>' : ''}</header>
    <div class="af-publish-identity"><div class="af-publish-avatar" aria-label="应用图标预览"><i></i></div>
    <label>应用名称<input name="name" required maxlength="128" autocomplete="off" placeholder="给应用起个名字"></label></div>
    <label>应用说明<textarea name="description" ${draft ? '' : 'required'} maxlength="4096" rows="2" placeholder="${draft ? '选填' : '这个应用可以做什么？'}"></textarea></label>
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
  const { ownIcon, otherIcons } = getFactoryIconAssignments(initial.id)
  const choices = factoryIconLibrary.filter(entry => !otherIcons.has(entry.icon))
  const initialIcon = normalizeFactoryIcon(initial.icon, win)
  const reusableGeneratedIcon = reusableIcon && normalizeFactoryIcon(reusableIcon, win)
  const savedIcon = draft || listing || initialIcon === ownIcon || initialIcon === reusableGeneratedIcon ? initialIcon : undefined
  const initialChoice = initialIcon && !otherIcons.has(displayFactoryIcon(initialIcon)) ? initialIcon : undefined
  let current = draft ? initialIcon ?? '' : savedIcon || initialChoice || choices[0]?.icon || ''
  const iconButtons = new Map<string, HTMLButtonElement>()
  let listed = listing?.listed ?? true
  let generation: AbortController | null = null
  let lastGeneratedDescription = ''
  let acceptedReusableIcon: string | undefined
  let publishing = false
  let pickedIcon = false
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
    iconButtons.get(displayFactoryIcon(current))?.setAttribute('aria-pressed', 'false')
    current = icon
    preview.hidden = !icon
    const artwork = displayFactoryIcon(icon)
    preview.style.maskImage = artwork ? 'url("' + artwork + '")' : ''
    iconButtons.get(artwork)?.setAttribute('aria-pressed', 'true')
  }
  function acceptDraftIcon(event: Event) {
    const { id, icon } = (event as CustomEvent<{id: string; icon: string}>).detail
    if (mode !== 'publish' || initialIcon || initial.id !== id || pickedIcon || generation || publishing) return
    if (!getFactoryIconAssignments(id).otherIcons.has(displayFactoryIcon(icon))) setIcon(icon)
  }
  host.addEventListener(factoryDraftIconReady, acceptDraftIcon)
  for (const { label, icon } of choices) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.title = label
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-pressed', 'false')
    const glyph = doc.createElement('i')
    glyph.style.maskImage = 'url("' + icon + '")'
    glyph.setAttribute('aria-hidden', 'true')
    button.append(glyph)
    button.onclick = () => { if (!publishing) { pickedIcon = true; setIcon(icon); message() } }
    iconButtons.set(icon, button)
    palette.append(button)
  }
  if (!choices.length) {
    const empty = doc.createElement('p')
    empty.textContent = '图标库中的图标已全部使用，可通过 AI 生成新图标。'
    palette.append(empty)
  }
  setIcon(current)
  const iconDescription = () => prompt.value.trim() || description.value.trim() || name.value.trim()
  function updateGenerateLabel() {
    const redraw = lastGeneratedDescription && iconDescription() === lastGeneratedDescription
    generateButton.textContent = generation ? '正在生成…' : redraw ? '用 AI 重新绘制' : '生成图标'
  }
  form.addEventListener('input', updateGenerateLabel)
  function updateButtons() {
    const generating = generation !== null
    publish.disabled = generating || publishing
    cancel.disabled = publishing
    generateButton.disabled = generating || publishing
    updateGenerateLabel()
    if (listingSwitch) listingSwitch.disabled = publishing
    publish.textContent = publishing ? (mode === 'publish' ? '正在发布…' : '正在保存…') : action
    for (const control of [name, description, prompt, ...sources, ...palette.querySelectorAll('button')]) control.disabled = publishing
    form.setAttribute('aria-busy', String(publishing || generating))
  }
  function close() {
    if (closed) return
    closed = true
    host.removeEventListener(factoryDraftIconReady, acceptDraftIcon)
    generation?.abort()
    generation = null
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
    if (!showGenerator) { generation?.abort(); generation = null; updateButtons() }
    if (showGenerator) prompt.focus()
    message()
  } })
  generateButton.onclick = async () => {
    if (generation || publishing) return
    const instruction = iconDescription()
    if (!instruction) { message('请输入图标描述。'); prompt.focus(); return }
    message()
    if (instruction !== lastGeneratedDescription) {
      const icon = describedFactoryIcon(instruction, getFactoryIconAssignments(initial.id).otherIcons)
      if (icon) {
        pickedIcon = true
        setIcon(icon)
        lastGeneratedDescription = instruction
        updateGenerateLabel()
        return
      }
    }
    const request = generation = new win.AbortController()
    updateButtons()
    try {
      const result = (await generate(instruction, request.signal)).trim()
      if (closed || request !== generation) return
      const icon = normalizeFactoryIcon(result.startsWith('<svg') ? 'data:image/svg+xml,' + encodeURIComponent(result) : result, win)
      if (!icon) throw new Error('生成的图标格式无效，请重试。')
      if (icon === reusableGeneratedIcon) acceptedReusableIcon = icon
      pickedIcon = true
      setIcon(icon)
      lastGeneratedDescription = instruction
    } catch (reason) {
      if (!closed && request === generation) message(reason instanceof Error ? reason.message : '生成图标失败，请重试。')
    } finally {
      if (!closed && request === generation) { generation = null; updateButtons() }
    }
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (publishing || generation || closed) return
    const title = name.value.trim()
    const summary = description.value.trim()
    if (!title || title.length > 128) { message('请输入 1 至 128 个字符的应用名称。'); name.focus(); return }
    if ((!draft && !summary) || summary.length > 4096) {
      message(draft ? '应用说明最多可填写 4096 个字符。' : '请输入 1 至 4096 个字符的应用说明。')
      description.focus()
      return
    }
    if (!draft && !current) {
      dialog.querySelector<HTMLButtonElement>('[data-source=generate]')!.click()
      message('请先生成一个应用图标。')
      return
    }
    if (current !== savedIcon && current !== acceptedReusableIcon && getFactoryIconAssignments(initial.id).otherIcons.has(displayFactoryIcon(current))) {
      message('这个图标已被其他应用使用，请选择其他图标。')
      return
    }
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
  if (!draft && !current) dialog.querySelector<HTMLButtonElement>('[data-source=generate]')!.click()
  name.focus()
  name.select()
  return close
}
