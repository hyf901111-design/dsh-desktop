import type { OfficeArchive } from '../../shared/digital-office'

// This view belongs to the native host, outside both the 3D scene and the
// conversation frame. It has no connection to the composer or voice queue.
export function mountOfficeArchive(header: HTMLElement, load: () => Promise<OfficeArchive>) {
  const doc = header.ownerDocument
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'office-archive-open'
  trigger.textContent = '旧版记录'
  trigger.hidden = true
  header.append(trigger)
  const css = doc.createElement('style')
  css.textContent = `
    .office-archive-open { order:2; -webkit-app-region:no-drag; font:inherit; font-size:13px; line-height:28px; border:0;
      color:var(--af-muted,inherit); background:transparent; padding:0 9px; border-radius:7px; cursor:pointer }
    .office-archive-open[hidden] { display:none }
    .office-archive-open:hover { background:var(--af-control,#8882) }
    dialog.office-archive { -webkit-app-region:no-drag; width:min(620px,88vw); max-height:min(76vh,780px);
      margin:auto; padding:22px; border:1px solid #8883; border-radius:16px; color:CanvasText; background:Canvas;
      box-shadow:0 16px 80px #0003; font-size:14px; line-height:1.6; overflow:auto; overscroll-behavior:contain }
    [data-odyssey-theme=dark] dialog.office-archive { color-scheme:dark }
    .office-archive::backdrop { background:#0d152657 }
    .office-archive h2 { font-size:17px; margin:0; font-weight:600 }
    .office-archive p { margin:4px 0 16px; font-size:13px; opacity:.72 }
    .office-archive button { float:right; color:inherit; font:inherit; border:0; border-radius:7px; padding:3px 12px;
      cursor:pointer; background:#8882 }
    .office-archive details { border-top:1px solid #8883; padding:11px 0; overflow-wrap:anywhere }
    .office-archive summary { cursor:pointer; font-weight:550 }
    .office-archive time { font-size:12px; opacity:.65; margin-left:10px; white-space:nowrap; font-weight:400 }
    .office-archive dt { font-size:12px; opacity:.7; margin:14px 0 2px }
    .office-archive dd { margin:0; white-space:pre-wrap; user-select:text }
  `
  doc.head.append(css)
  let current: HTMLDialogElement | undefined
  function close() {
    const dialog = current
    current = undefined
    dialog?.close()
    dialog?.remove()
  }
  trigger.onclick = async () => {
    if (trigger.hidden || current) return
    const dialog = current = doc.createElement('dialog')
    dialog.className = 'office-archive'
    dialog.setAttribute('aria-label','旧版记录')
    dialog.innerHTML = '<button type="button">关闭</button><h2>旧版记录</h2>' +
      '<p>这些记录没有场景标记，仅供查阅。三个场景的分身都不会引用它们。</p><div role="status">正在读取…</div>'
    dialog.querySelector('button')!.onclick = close
    dialog.onclose = () => { if (current === dialog) close() }
    doc.body.append(dialog)
    dialog.showModal()
    const status = dialog.querySelector('div')!
    try {
      const archive = await load()
      if (current !== dialog) return
      status.textContent = archive.length ? '' : '暂无旧版记录。'
      for (const row of archive) {
        const details = doc.createElement('details')
        const title = doc.createElement('summary')
        title.textContent = row.title
        const time = doc.createElement('time')
        time.textContent = new Date(row.updatedAt).toLocaleDateString('zh-CN')
        title.append(time)
        details.append(title)
        details.addEventListener('toggle', () => {
          if (!details.open || details.childElementCount > 1) return
          const lines = doc.createElement('dl')
          for (const {label,text} of row.lines) {
            const author = doc.createElement('dt'), body = doc.createElement('dd')
            author.textContent = label
            body.textContent = text
            lines.append(author,body)
          }
          details.append(lines)
        })
        dialog.append(details)
      }
    } catch {
      status.textContent = '暂时无法读取旧版记录，请重新打开。'
    }
  }
  return {
    show(visible: boolean) { trigger.hidden = !visible; if (!visible) close() },
    dispose() { close(); trigger.remove(); css.remove() },
  }
}
