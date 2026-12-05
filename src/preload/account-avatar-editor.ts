import styles from './account-avatar-editor.css?raw'

const avatarSize = 256
const maxUploadBytes = 8 * 1024 * 1024
const imageTypes = ['image/png', 'image/jpeg']

export function showAccountAvatarEditor(
  doc: Document,
  file: File,
  options: { anchor: HTMLElement; save: (png: Uint8Array) => Promise<void>; onClose: () => void }
) {
  const view = doc.defaultView!
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  const t = (zh: string, en: string) => english ? en : zh
  const dialog = doc.createElement('dialog')
  dialog.className = 'sherlock-avatar-editor'
  dialog.dataset.uiPreserve = ''
  dialog.setAttribute('aria-labelledby', 'sherlock-avatar-editor-title')
  const style = doc.createElement('style')
  style.textContent = styles

  const title = doc.createElement('h2')
  title.id = 'sherlock-avatar-editor-title'
  title.textContent = t('调整头像', 'Adjust avatar')
  const hint = doc.createElement('p')
  hint.id = 'sherlock-avatar-editor-hint'
  hint.textContent = t('拖动图片调整位置，也可以用方向键微调。', 'Drag the image or use the arrow keys to adjust its position.')
  const composition = doc.createElement('div')
  composition.className = 'sherlock-avatar-composition'
  const frame = doc.createElement('div')
  frame.className = 'sherlock-avatar-frame'
  const image = doc.createElement('canvas')
  image.width = image.height = avatarSize
  image.tabIndex = 0
  image.setAttribute('aria-label', t('头像裁剪区域', 'Avatar crop area'))
  image.setAttribute('aria-describedby', hint.id)
  frame.append(image)
  const preview = doc.createElement('figure')
  preview.className = 'sherlock-avatar-preview'
  const thumbnail = doc.createElement('canvas')
  thumbnail.width = thumbnail.height = avatarSize
  thumbnail.setAttribute('role', 'img')
  thumbnail.setAttribute('aria-label', t('圆形头像预览', 'Circular avatar preview'))
  const caption = doc.createElement('figcaption')
  caption.textContent = t('预览', 'Preview')
  preview.append(thumbnail, caption)
  composition.append(frame, preview)

  const controls = doc.createElement('div')
  controls.className = 'sherlock-avatar-controls'
  const zoomLabel = doc.createElement('label')
  zoomLabel.textContent = t('缩放', 'Zoom')
  const zoom = doc.createElement('input')
  zoom.type = 'range'
  zoom.min = '100'
  zoom.max = '300'
  zoom.step = '1'
  zoom.value = '100'
  const scaleLabel = doc.createElement('output')
  scaleLabel.setAttribute('aria-hidden', 'true')
  scaleLabel.textContent = '100%'
  zoomLabel.append(zoom)
  const button = (text: string) => {
    const node = doc.createElement('button')
    node.type = 'button'
    node.textContent = text
    return node
  }
  const reset = button(t('重置', 'Reset'))
  controls.append(zoomLabel, scaleLabel, reset)
  const status = doc.createElement('p')
  status.className = 'sherlock-avatar-status'
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const replace = button(t('重新选图', 'Choose another image'))
  const cancel = button(t('取消', 'Cancel'))
  const save = button(t('保存头像', 'Save avatar'))
  save.className = 'sherlock-avatar-save'
  const picker = doc.createElement('input')
  picker.type = 'file'
  picker.accept = imageTypes.join(',')
  picker.hidden = true
  footer.append(replace, cancel, save, picker)
  dialog.append(title, composition, controls, hint, status, footer)

  const context = image.getContext('2d')!
  const previewContext = thumbnail.getContext('2d')!
  let bitmap: ImageBitmap | undefined
  let center = { x: 0, y: 0 }
  let pointer: { id: number; x: number; y: number } | undefined
  let loading = false
  let saving = false
  let closed = false
  const cropSide = (source: ImageBitmap) => Math.min(source.width, source.height) * 100 / Number(zoom.value)
  const clamp = (value: number, size: number, half: number) => Math.max(half, Math.min(size - half, value))

  function draw() {
    if (!bitmap) return
    const side = cropSide(bitmap)
    const half = side / 2
    center.x = clamp(center.x, bitmap.width, half)
    center.y = clamp(center.y, bitmap.height, half)
    context.clearRect(0, 0, avatarSize, avatarSize)
    context.drawImage(bitmap, center.x - half, center.y - half, side, side, 0, 0, avatarSize, avatarSize)
    previewContext.clearRect(0, 0, avatarSize, avatarSize)
    previewContext.drawImage(image, 0, 0)
    scaleLabel.value = `${zoom.value}%`
    zoom.setAttribute('aria-valuetext', scaleLabel.value)
  }

  function resetCrop() {
    if (!bitmap) return
    center = { x: bitmap.width / 2, y: bitmap.height / 2 }
    zoom.value = '100'
    draw()
  }

  function message(text: string, failed = false) {
    status.textContent = text
    status.toggleAttribute('data-error', failed)
  }

  function updateControls() {
    const locked = !bitmap || loading || saving
    zoom.disabled = reset.disabled = save.disabled = locked
    replace.disabled = loading || saving
    cancel.disabled = saving
    frame.toggleAttribute('data-ready', !locked)
    image.setAttribute('aria-disabled', String(locked))
  }

  async function load(selected: File) {
    if (loading || saving || closed) return
    loading = true
    updateControls()
    message(t('正在读取图片…', 'Loading image…'))
    try {
      if (!imageTypes.includes(selected.type) || selected.size > maxUploadBytes) {
        message(t('请选择不超过 8 MB 的 JPG 或 PNG 图片。', 'Choose a JPG or PNG image up to 8 MB.'), true)
        return
      }
      const next = await view.createImageBitmap(selected)
      if (closed) { next.close(); return }
      bitmap?.close()
      bitmap = next
      resetCrop()
      message('')
    } catch {
      if (!closed) message(t('无法读取这张图片，请换一张试试。', 'This image could not be opened. Try another one.'), true)
    } finally {
      loading = false
      if (!closed) updateControls()
    }
  }

  function move(dx: number, dy: number) {
    if (!bitmap || save.disabled) return
    const factor = cropSide(bitmap) / image.getBoundingClientRect().width
    center.x -= dx * factor
    center.y -= dy * factor
    draw()
  }

  image.onpointerdown = event => {
    if (event.button !== 0 || save.disabled || pointer) return
    image.focus({ preventScroll: true })
    image.setPointerCapture(event.pointerId)
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    frame.dataset.dragging = ''
  }
  image.onpointermove = event => {
    if (pointer?.id !== event.pointerId) return
    move(event.clientX - pointer.x, event.clientY - pointer.y)
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  image.onlostpointercapture = () => { pointer = undefined; delete frame.dataset.dragging }
  image.onkeydown = event => {
    const step = event.shiftKey ? 24 : 6
    switch (event.key) {
      case 'ArrowLeft': move(-step, 0); break
      case 'ArrowRight': move(step, 0); break
      case 'ArrowUp': move(0, -step); break
      case 'ArrowDown': move(0, step); break
      default: return
    }
    event.preventDefault()
  }
  zoom.oninput = draw
  reset.onclick = resetCrop
  replace.onclick = () => picker.click()
  picker.onchange = () => {
    const picked = picker.files?.[0]
    picker.value = ''
    if (picked) void load(picked)
  }

  function close() {
    if (closed) return
    closed = true
    bitmap?.close()
    dialog.close()
    dialog.remove()
    style.remove()
    if (options.anchor.isConnected && options.anchor.closest('dialog')?.open) options.anchor.focus({ preventScroll: true })
    options.onClose()
  }
  cancel.onclick = close
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    if (!saving) close()
  })
  dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation() })
  save.onclick = async () => {
    if (save.disabled) return
    saving = true
    updateControls()
    message(t('正在保存…', 'Saving…'))
    try {
      const png = await new Promise<Blob | null>(resolve => image.toBlob(resolve, 'image/png'))
      if (!png) throw Error('Avatar encoding failed')
      await options.save(new Uint8Array(await png.arrayBuffer()))
      close()
    } catch {
      if (!closed) {
        saving = false
        updateControls()
        message(t('头像保存失败，请重试。', 'Could not save the avatar. Try again.'), true)
      }
    }
  }

  doc.head.append(style)
  doc.body.append(dialog)
  dialog.showModal()
  image.focus({ preventScroll: true })
  void load(file)
  return close
}
