export type ArchiveFormat = 'pptx' | 'pdf'

export function openPresentationArchiveDialog(
  doc: Document, sessionName: string, save: (name: string, format: ArchiveFormat) => Promise<void>
) {
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  const t = (zh: string, en: string) => english ? en : zh
  const dialog = doc.createElement('dialog')
  dialog.className = 'presentation-archive-dialog'
  dialog.setAttribute('aria-labelledby', 'presentation-archive-heading')
  dialog.innerHTML = `<form>
    <h2 id="presentation-archive-heading">${t('保存至知识库', 'Save to Knowledge Base')}</h2>
    <label>${t('文件名', 'File name')}<input name="filename" type="text" autocomplete="off" required maxlength="250"></label>
    <label>${t('文件格式', 'File type')}<select name="format">
      <option value="pptx">${t('PowerPoint 演示文稿（.pptx）', 'PowerPoint presentation (.pptx)')}</option>
      <option value="pdf">${t('PDF 文档（.pdf）', 'PDF document (.pdf)')}</option>
    </select></label>
    <p>${t('文稿会自动保存在当前会话。再次使用相同名称和格式保存，会更新这份知识库副本。', 'The presentation is saved in the current session. Saving again with the same name and file type updates the Knowledge Base copy.')}</p>
    <div role="alert" hidden></div>
    <footer><button type="button">${t('取消', 'Cancel')}</button><button type="submit">${t('保存', 'Save')}</button></footer>
  </form>`
  const form = dialog.querySelector('form')!
  const name = dialog.querySelector('input')!
  const format = dialog.querySelector('select')!
  const error = dialog.querySelector<HTMLElement>('[role=alert]')!
  const cancel = dialog.querySelector<HTMLButtonElement>('[type=button]')!
  const submit = dialog.querySelector<HTMLButtonElement>('[type=submit]')!
  name.value = sessionName.replace(/\.(?:pptx?|pdf)$/iu, '').replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').trim() || t('新演示', 'New presentation')
  let busy = false
  const close = () => { if (dialog.open) dialog.close(); dialog.remove() }
  cancel.onclick = close
  dialog.addEventListener('cancel', event => { event.preventDefault(); if (!busy) close() })
  dialog.addEventListener('click', event => { if (event.target === dialog && !busy) close() })
  form.onsubmit = async event => {
    event.preventDefault()
    if (busy) return
    const filename = name.value.trim().replace(/\.(?:pptx?|pdf)$/iu, '').trim()
    if (!filename || /^[.]{1,2}$/u.test(filename) || /[\\/:*?"<>|\p{Cc}]/u.test(filename) || new TextEncoder().encode(filename).length > 235) {
      error.textContent = t('请输入有效的文件名，避免路径符号或过长的名称。', 'Enter a shorter file name without path characters.')
      error.hidden = false
      name.focus()
      return
    }
    busy = true
    error.hidden = true
    name.disabled = format.disabled = cancel.disabled = submit.disabled = true
    submit.textContent = t('正在保存…', 'Saving…')
    try {
      await save(filename, format.value as ArchiveFormat)
      close()
    } catch (reason) {
      error.textContent = String(reason instanceof Error ? reason.message : reason).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
      error.hidden = false
      name.disabled = format.disabled = cancel.disabled = submit.disabled = false
      submit.textContent = t('保存', 'Save')
      submit.focus()
    } finally { busy = false }
  }
  doc.body.append(dialog)
  dialog.showModal()
  name.focus()
  name.select()
  return close
}
