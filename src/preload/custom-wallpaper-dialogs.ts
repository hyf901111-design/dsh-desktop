import styles from './custom-wallpaper-dialogs.css?raw'
import closeIcon from './explore-assets/close.svg?inline'
import uploadIcon from './image-factory/assets/upload.svg?inline'
import { createCustomWallpaperSurface, prepareWallpaperArtwork, wallpaperReference } from './custom-wallpaper-renderer'
import type { HomeThemeController, HomeThemePreview } from './home-theme-controls'
import {
  customWallpaperEffects, customWallpaperNameLimit, customWallpaperPromptLimit,
  type CustomWallpaper, type CustomWallpaperEffect
} from '../shared/custom-home-wallpaper'

const maxUploadBytes = 20 * 1024 * 1024
const effects: Record<CustomWallpaperEffect, readonly [string, string]> = {
  drift: ['电影风格 · 缓慢漂移', 'Cinematic · Slow drift'],
  ascii: ['ASCII 字符拼图 · 循环光影', 'ASCII mosaic · Looping light'],
  glow: ['极光风格 · 柔和流光', 'Aurora · Soft glow'],
  ink: ['水墨晕染 · 墨色游走', 'Ink wash · Flowing ink'],
  neon: ['霓虹描边 · 沿线流光', 'Neon contours · Traveling light'],
  stardust: ['影像粒子 · 星尘漂流', 'Stardust · Floating particles']
}

export function customWallpaperDialogs(doc: Document, library: NonNullable<HomeThemeController['customWallpapers']>) {
  const win = doc.defaultView!
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const t = (zh: string, en: string) => english() ? en : zh
  const style = doc.createElement('style')
  style.textContent = styles
  doc.head.append(style)

  const button = (label: string, variant = '') => {
    const node = doc.createElement('button')
    node.type = 'button'
    node.textContent = label
    if (variant) node.dataset.variant = variant
    return node
  }
  const icon = (src: string) => {
    const image = doc.createElement('img')
    image.src = src
    image.alt = ''
    image.draggable = false
    return image
  }
  let dismiss: (() => void) | undefined
  const modal = (title: string, variant: string) => {
    dismiss?.()
    const dialog = doc.createElement('dialog')
    dialog.className = 'odyssey-custom-wallpaper-dialog'
    dialog.dataset.variant = variant
    dialog.setAttribute('aria-label', title)
    const head = doc.createElement('header'), heading = doc.createElement('h2')
    heading.textContent = title
    head.append(heading)
    dialog.append(head)
    doc.body.append(dialog)
    return { dialog, head }
  }

  function open(selected: (item: CustomWallpaper) => void) {
    const { dialog, head } = modal(t('添加自定义壁纸', 'Add custom wallpaper'), 'editor')
    const close = button('', 'close')
    close.setAttribute('aria-label', t('关闭', 'Close'))
    close.append(icon(closeIcon))
    head.append(close)

    const columns = doc.createElement('div'), fields = doc.createElement('div')
    columns.className = 'odyssey-custom-wallpaper-columns'
    fields.className = 'odyssey-custom-wallpaper-fields'
    const preview = doc.createElement('section')
    preview.className = 'odyssey-custom-wallpaper-stage'
    preview.setAttribute('aria-label', t('壁纸预览', 'Wallpaper preview'))
    const placeholder = doc.createElement('span')
    placeholder.textContent = t('壁纸预览', 'Wallpaper preview')
    const refImage = doc.createElement('img')
    refImage.alt = t('参考图', 'Reference image')
    refImage.hidden = true
    preview.append(placeholder, refImage)

    const file = doc.createElement('input')
    file.type = 'file'
    file.accept = 'image/png,image/jpeg,image/webp'
    file.hidden = true
    const upload = button('', 'upload')
    const uploadLabel = doc.createElement('span')
    const uploadText = t('上传参考图（可选）', 'Upload reference image (optional)')
    uploadLabel.textContent = uploadText
    upload.append(icon(uploadIcon), uploadLabel)
    upload.addEventListener('click', () => file.click())
    fields.append(upload, file)

    const field = (label: string, control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) => {
      const wrapper = doc.createElement('label')
      const caption = doc.createElement('span')
      caption.textContent = label
      wrapper.append(caption, control)
      fields.append(wrapper)
    }
    const name = doc.createElement('input')
    name.maxLength = customWallpaperNameLimit
    name.placeholder = t('我的壁纸', 'My wallpaper')
    field(t('壁纸名称', 'Wallpaper name'), name)
    const prompt = doc.createElement('textarea')
    prompt.maxLength = customWallpaperPromptLimit
    prompt.rows = 3
    prompt.placeholder = t('例如，保留山脉轮廓，改成低饱和的蓝紫色', 'For example, keep the mountain silhouettes in muted blue and violet')
    field(t('提示词', 'Prompt'), prompt)

    const preset = doc.createElement('select')
    for (const effect of customWallpaperEffects) {
      const option = doc.createElement('option')
      option.value = effect
      option.textContent = t(...effects[effect])
      preset.append(option)
    }
    field(t('风格与动效', 'Style and motion'), preset)
    const hint = doc.createElement('p')
    hint.className = 'odyssey-custom-wallpaper-hint'
    hint.id = 'odyssey-custom-wallpaper-cloud-hint'
    prompt.setAttribute('aria-describedby', hint.id)
    hint.textContent = t('可只填提示词，也可搭配参考图。生成时会使用 EWork 云端生图额度，有参考图时一并发送。留空提示词可在本机处理参考图。',
      'Use a prompt alone or add a reference. EWork uses image quota and receives the reference if provided. Leave the prompt blank to process a reference locally.')
    fields.append(hint)
    columns.append(preview, fields)

    const footer = doc.createElement('footer'), actions = doc.createElement('div')
    const status = doc.createElement('p')
    status.role = 'status'
    status.setAttribute('aria-atomic', 'true')
    const generate = button(t('生成预览', 'Generate preview'))
    const save = button(t('保存壁纸', 'Save wallpaper'), 'primary')
    actions.append(generate, save)
    footer.append(status, actions)
    dialog.append(columns, footer)

    let reference = '', operation: AbortController | undefined, saving = false, closed = false
    let readingReference = false
    let cached: { prompt: string; image: string } | undefined
    let artwork: Awaited<ReturnType<typeof prepareWallpaperArtwork>> | undefined
    let surface: HomeThemePreview | null = null, frame = 0, elapsed = 0, lastFrame = 0, fileRevision = 0
    const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
    const message = (text: string, error = false) => {
      status.textContent = text
      status.toggleAttribute('data-error', error)
    }
    const stage = (text: string) => {
      preview.setAttribute('aria-busy', 'true')
      status.dataset.loading = ''
      message(text)
    }
    const updateButtons = () => {
      const busy = !!operation || saving
      generate.disabled = busy || readingReference || (!reference && !prompt.value.trim())
      save.disabled = busy || !artwork || !name.value.trim()
      close.disabled = saving
      prompt.disabled = upload.disabled = preset.disabled = busy
    }
    const dark = () => doc.body.hasAttribute('data-ds-dark-theme')
    const render = () => surface?.render(elapsed, dark())
    const appearance = new win.MutationObserver(render)
    const tick = (now: number) => {
      frame = 0
      if (!surface || closed || reduced.matches || doc.hidden) return
      if (!lastFrame || now - lastFrame >= 1000 / 24) {
        if (lastFrame) elapsed += Math.min(.1, (now - lastFrame) / 1000)
        lastFrame = now
        render()
      }
      frame = win.requestAnimationFrame(tick)
    }
    const syncMotion = () => {
      win.cancelAnimationFrame(frame)
      frame = lastFrame = 0
      render()
      if (surface && !reduced.matches && !doc.hidden) frame = win.requestAnimationFrame(tick)
    }
    const resize = new win.ResizeObserver(() => {
      surface?.resize(preview.clientWidth, preview.clientHeight)
      render()
    })
    const clearPreview = () => {
      win.cancelAnimationFrame(frame)
      elapsed = 0
      surface?.dispose()
      surface?.canvas.remove()
      surface = null
      refImage.hidden = !reference
      placeholder.hidden = !!reference
    }
    const invalidate = () => {
      artwork = undefined
      clearPreview()
      message('')
      updateButtons()
    }
    const closeEditor = () => {
      if (closed) return
      closed = true
      operation?.abort()
      clearPreview()
      resize.disconnect()
      appearance.disconnect()
      doc.removeEventListener('visibilitychange', syncMotion)
      reduced.removeEventListener('change', syncMotion)
      if (dialog.open) dialog.close()
      dialog.remove()
      if (dismiss === closeEditor) dismiss = undefined
    }
    dismiss = closeEditor
    close.onclick = closeEditor
    dialog.addEventListener('cancel', event => { event.preventDefault(); if (!saving) closeEditor() })
    resize.observe(preview)
    appearance.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    doc.addEventListener('visibilitychange', syncMotion)
    reduced.addEventListener('change', syncMotion)
    name.oninput = updateButtons
    prompt.oninput = invalidate

    file.onchange = async () => {
      const picked = file.files?.[0]
      if (!picked) return
      file.value = ''
      const revision = ++fileRevision
      readingReference = false
      reference = ''
      cached = undefined
      refImage.removeAttribute('src')
      uploadLabel.textContent = uploadText
      upload.removeAttribute('title')
      invalidate()
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(picked.type) || picked.size > maxUploadBytes) {
        message(t('请上传不超过 20 MB 的 PNG、JPG 或 WebP 图片。', 'Choose a PNG, JPG, or WebP image up to 20 MB.'), true)
        return
      }
      readingReference = true
      updateButtons()
      try {
        const image = await wallpaperReference(doc, picked)
        if (closed || revision !== fileRevision) return
        reference = image
        refImage.src = image
        uploadLabel.textContent = picked.name
        upload.title = t('更换参考图', 'Replace reference image')
        if (!name.value.trim()) {
          const filename = picked.name.replace(/\.[^.]+$/, '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
          name.value = filename.slice(0, customWallpaperNameLimit) || t('我的壁纸', 'My wallpaper')
        }
        invalidate()
      } catch {
        if (!closed && revision === fileRevision)
          message(t('无法读取这张图片，请更换文件。', 'This image could not be read. Choose another file.'), true)
      } finally {
        if (!closed && revision === fileRevision) {
          readingReference = false
          updateButtons()
        }
      }
    }
    async function generatePreview() {
      const input = prompt.value.trim()
      if (closed || saving || operation || readingReference || (!input && !reference)) return
      const task = new win.AbortController()
      operation = task
      const effect = preset.value as CustomWallpaperEffect
      const cachedImage = cached?.prompt === input ? cached.image : undefined
      invalidate()
      try {
        let image = cachedImage ?? reference
        if (input && !cachedImage) {
          stage(t('正在云端生成壁纸…', 'Generating artwork in the cloud…'))
          image = await library.generate(reference ? { prompt: input, image: reference } : { prompt: input }, task.signal)
        }
        if (task.signal.aborted) return
        cached = { prompt: input, image }
        stage(t('正在合成壁纸动效…', 'Styling the wallpaper and applying motion…'))
        const draft = await prepareWallpaperArtwork(doc, image, effect)
        if (task.signal.aborted) return
        stage(t('正在渲染预览…', 'Rendering the preview…'))
        const next = createCustomWallpaperSurface(doc, draft.image, effect, 1700, draft.asciiLayout)
        surface = next
        if (next) next.resize(preview.clientWidth, preview.clientHeight)
        const drawn = await next?.ready
        if (task.signal.aborted) return
        if (!drawn || !next) throw Error(t('无法显示壁纸预览。', 'The wallpaper preview could not be displayed.'))
        artwork = draft
        if (!name.value.trim()) name.value = name.placeholder
        preview.append(next.canvas)
        refImage.hidden = placeholder.hidden = true
        syncMotion()
        message(t('预览已生成', 'Preview ready'))
      } catch (error) {
        if (!task.signal.aborted) {
          artwork = undefined
          clearPreview()
          message(input && !english() && error instanceof Error ? error.message :
            t('生成预览失败，请稍后重试。', 'Could not generate the preview. Check sign-in and image quota, then try again.'), true)
        }
      } finally {
        preview.removeAttribute('aria-busy')
        delete status.dataset.loading
        operation = undefined
        if (!closed) updateButtons()
      }
    }
    generate.onclick = generatePreview
    preset.onchange = () => {
      const input = prompt.value.trim()
      if ((!input && reference) || cached?.prompt === input) void generatePreview()
      else invalidate()
    }
    save.onclick = async () => {
      if (!artwork || !name.value.trim() || saving) return
      saving = true
      updateButtons()
      message(t('正在保存…', 'Saving…'))
      try {
        const item = await library.save({ ...artwork, name: name.value.trim() })
        if (!item) throw Error()
        if (!closed) { closeEditor(); selected(item) }
      } catch {
        if (!closed) message(t('壁纸保存失败，请重试。', 'Could not save the wallpaper. Try again.'), true)
      } finally {
        saving = false
        if (!closed) updateButtons()
      }
    }
    updateButtons()
    dialog.showModal()
    upload.focus({ preventScroll: true })
  }

  function confirmRemove(item: CustomWallpaper, removed: () => void) {
    const { dialog } = modal(t('删除壁纸', 'Delete wallpaper'), 'confirmation')
    const body = doc.createElement('p')
    body.textContent = t(`确定删除「${item.name}」？`, `Delete “${item.name}”?`)
    const footer = doc.createElement('footer'), actions = doc.createElement('div')
    const status = doc.createElement('p')
    status.role = 'status'
    status.dataset.error = ''
    const cancel = button(t('取消', 'Cancel')), remove = button(t('确认删除', 'Delete wallpaper'), 'danger')
    actions.append(cancel, remove)
    footer.append(status, actions)
    dialog.append(body, footer)
    let busy = false
    const close = () => {
      if (dialog.open) dialog.close()
      dialog.remove()
      if (dismiss === close) dismiss = undefined
    }
    dismiss = close
    cancel.onclick = close
    dialog.addEventListener('cancel', event => { event.preventDefault(); if (!busy) close() })
    remove.onclick = async () => {
      if (busy) return
      busy = cancel.disabled = remove.disabled = true
      status.textContent = ''
      try {
        if (!await library.remove(item.id)) throw Error()
        if (dialog.isConnected) { close(); removed() }
      } catch {
        status.textContent = t('删除失败，请重试。', 'Could not delete the wallpaper. Try again.')
      } finally { busy = cancel.disabled = remove.disabled = false }
    }
    dialog.showModal()
    cancel.focus({ preventScroll: true })
  }

  return { open, confirmRemove, close: () => dismiss?.(), dispose() { dismiss?.(); style.remove() } }
}
