import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import { mountSidebarPdfPreview } from '../../../scripts/lib/sidebar-pdf-preview.mjs'
import type { MessagingAttachment, MessagingMessage, MessagingPerson, MessagingPreview } from '../../shared/messaging'
import { MessagingIcon, type IconName } from './icons'

export type ReadAttachment = (id: string) => Promise<MessagingPreview>

export function timeLabel(value: number, date = false) {
  if (!value) return ''
  const at = new Date(value)
  const time = at.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const today = at.toDateString() === new Date().toDateString()
  if (!date && today) return time
  return today ? `今天 ${time}` : at.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) + (date ? ` ${time}` : '')
}

export function sizeLabel(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function attachmentKind(file: MessagingAttachment) {
  return file.mime === 'application/pdf' || /\.pdf$/i.test(file.name) ? 'PDF'
    : /\.(\w{1,5})$/.exec(file.name)?.[1]?.toUpperCase() || '文件'
}

// Only passive media is mounted from received bytes. Other files are saved through the OS dialog.
export const imageMime = /^image\/(?:png|jpeg|gif|webp|bmp|avif)$/i
const videoMime = /^video\/(?:mp4|webm|quicktime)$/i
const audioMime = /^audio\/(?:aac|mp4|mpeg|ogg|wav|webm)$/i
export function summary(message?: MessagingMessage) {
  if (!message) return ''
  const file = message.attachments[0]
  return message.text.replace(/\s+/g, ' ').trim() || (file ? imageMime.test(file.mime) ? '[图片]' : `[文件] ${file.name}` : '')
}

export function IconButton({ icon, label, children, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName
  label: string
  children?: ReactNode
}) {
  return <button {...props} type="button" className={`im-icon-button ${className}`} aria-label={label} title={label}>
    <MessagingIcon name={icon} />{children}
  </button>
}

export function Avatar({ name, group = false, self = false }: { name: string; group?: boolean; self?: boolean }) {
  const swatch = ['#51658c', '#526f62', '#825675', '#7e614c', '#666087', '#526d80']
  const index = Array.from(name).reduce((value, char) => value + (char.codePointAt(0) ?? 0), 0) % swatch.length
  return <span className="im-avatar" data-group={group} data-self={self}
    style={{ backgroundColor: swatch[index] }} aria-hidden="true">
    {group ? <MessagingIcon name="people" /> : Array.from(name.trim())[0]?.toUpperCase() || '·'}
  </span>
}

function useMediaUrl(file: MessagingAttachment, load: ReadAttachment, mime: string, enabled: boolean) {
  const [state, setState] = useState<{ id: string; url?: string; failed?: boolean }>()
  useEffect(() => {
    if (!enabled) return
    let active = true
    let url: string | undefined
    void load(file.id).then(({ bytes }) => {
      if (!active) return
      if (!bytes) { setState({ id: file.id, failed: true }); return }
      url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }))
      setState({ id: file.id, url })
    }).catch(() => {
      if (active) setState({ id: file.id, failed: true })
    })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [enabled, file.id, load, mime])
  return state?.id === file.id ? state : undefined
}

function FileArtwork({ attachment }: { attachment: MessagingAttachment }) {
  const kind = attachmentKind(attachment)
  return <span className="im-file-art" data-kind={kind}>
    {kind === 'PDF' ? 'PDF' : <MessagingIcon name={imageMime.test(attachment.mime) ? 'image' : 'document'} />}
  </span>
}

export function AttachmentCard({ attachment, load, open, thumbnail = true, compact = false }: {
  attachment: MessagingAttachment; load: ReadAttachment; open: () => void; thumbnail?: boolean; compact?: boolean
}) {
  const target = useRef<HTMLButtonElement>(null)
  const [seen, setSeen] = useState(false)
  const wantsImage = thumbnail && imageMime.test(attachment.mime)
  useEffect(() => {
    const node = target.current
    const Observer = node?.ownerDocument.defaultView?.IntersectionObserver
    if (!node || !wantsImage || seen) return
    if (!Observer) { setSeen(true); return }
    const observer = new Observer(entries => { if (entries.some(entry => entry.isIntersecting)) setSeen(true) }, { rootMargin: '160px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [seen, wantsImage])
  const media = useMediaUrl(attachment, load, attachment.mime, wantsImage && seen)
  return <button type="button" ref={target} className="im-file-card" title={attachment.name}
    aria-label={`预览 ${attachment.name}`} data-image={wantsImage && !!media?.url} data-compact={compact} onClick={open}>
    {wantsImage && media?.url
      ? <img src={media.url} alt={attachment.name} draggable={false} />
      : <><FileArtwork attachment={attachment} />
        <span className="im-file-label">
          <strong>{attachment.name}</strong>
          <small>{attachmentKind(attachment)} · {sizeLabel(attachment.size)}</small>
        </span>
        <MessagingIcon name="right" /></>}
  </button>
}

function PdfPreview({ url }: { url: string }) {
  const anchor = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(0)
  const [current, setCurrent] = useState(1)
  useEffect(() => {
    const node = anchor.current
    if (!node) return
    let active = true
    const win = node.ownerDocument.defaultView!
    const view = mountSidebarPdfPreview(node, url, async () => {
      const moduleUrl = new URL('/sherlock-pdfjs/pdf.min.js', win.location.href).href
      const library = await import(/* @vite-ignore */ moduleUrl)
      library.GlobalWorkerOptions.workerSrc = '/sherlock-pdfjs/pdf.worker.min.js'
      return library
    })
    void view.ready.then(() => { if (active) setCount(Number(node.dataset.pdfPageCount) || 0) })
    const onScroll = () => {
      const top = node.getBoundingClientRect().top
      const pages = [...node.querySelectorAll<HTMLElement>('[data-pdf-page]')]
      if (pages.length) setCurrent(Number(pages.find(page => page.getBoundingClientRect().bottom > top + 20)?.dataset.pdfPage || pages.length))
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    return () => { active = false; node.removeEventListener('scroll', onScroll); view.dispose() }
  }, [url])
  return <><div className="im-pdf-sheet" ref={anchor} />{count > 0 && <div className="im-pdf-count">{current} / {count}</div>}</>
}

export function FilePreview({ file, load, download, dismiss, open }: {
  file: MessagingAttachment; load: ReadAttachment; download: () => void; dismiss: () => void; open: () => void
}) {
  const pdf = attachmentKind(file) === 'PDF'
  const image = imageMime.test(file.mime)
  const video = videoMime.test(file.mime)
  const audio = audioMime.test(file.mime)
  const supported = pdf || image || video || audio
  const media = useMediaUrl(file, load, pdf ? 'application/pdf' : file.mime, supported)
  return <aside className="im-preview" aria-label="文件预览">
    <div className="im-preview-header">
      <strong title={file.name}>{file.name}</strong>
      <IconButton icon="download" label="保存文件" onClick={download} />
      <IconButton icon="close" label="关闭预览" onClick={dismiss} />
    </div>
    <div className="im-preview-meta">{attachmentKind(file)} · {sizeLabel(file.size)}</div>
    {supported && !media?.failed && !media?.url && <div className="im-preview-empty" role="status">正在加载预览…</div>}
    {media?.url && pdf && <PdfPreview url={media.url} />}
    {media?.url && image && <div className="im-preview-media"><img src={media.url} alt={file.name} /></div>}
    {media?.url && video && <div className="im-preview-media"><video src={media.url} controls /></div>}
    {media?.url && audio && <div className="im-preview-media"><audio src={media.url} controls /></div>}
    {(!supported || media?.failed) && <div className="im-preview-empty">
      <FileArtwork attachment={file} />
      <span>{supported ? '预览暂时不可用' : '此文件格式可通过本地应用查看'}</span>
      <button type="button" className="im-secondary" onClick={open}>打开文件</button>
    </div>}
  </aside>
}

export function PersonRow({ person, selected, onClick }: {
  person: MessagingPerson; selected?: boolean; onClick: () => void
}) {
  return <button type="button" className="im-person-row" onClick={onClick} aria-pressed={selected}>
    <Avatar name={person.name} /><span>{person.name}</span>
    {selected !== undefined && <span className="im-check">{selected && <MessagingIcon name="check" />}</span>}
  </button>
}

export function Modal({ name, dismiss, children, className = '' }: { name: string; dismiss: () => void; children: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (!node) return
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog ref={dialog} className={`im-dialog ${className}`} aria-label={name}
    onCancel={event => { event.preventDefault(); dismiss() }}
    onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
    <div className="im-dialog-body">
      <header><strong>{name}</strong><IconButton label="关闭" icon="close" onClick={dismiss} /></header>
      {children}
    </div>
  </dialog>
}
