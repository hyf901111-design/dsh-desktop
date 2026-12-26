import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import { visibleReplyText } from '../../../packages/presentation-editor/overlay/reply-text.js'
import type { MessagingAttachment, MessagingMessage, MessagingPerson, MessagingPreview } from '../../shared/messaging'
import { isMessagingAssistant, isMessagingGroupAssistant } from '../../shared/messaging'
import { DEFAULT_ATHENA_PROFILE, type AthenaIdentity } from '../../shared/athena-profile'
import { DigitalAvatar } from './digital-avatar'
import { AssistantFace } from './assistant-face'
import { assistantImages } from './assistant-images'
import { useContactAvatar } from './contact-avatar'
import { MessagingIcon, type IconName } from './icons'

export type ReadAttachment = (id: string) => Promise<MessagingPreview>
export type ThumbnailSizes = Map<string, { width: number; height: number }>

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
export const videoMime = /^video\/(?:mp4|webm)$/i
export function messageText(message: MessagingMessage) {
  return isMessagingAssistant(message.senderId) || isMessagingGroupAssistant(message.senderId)
    ? visibleReplyText(message.text, true) : message.text
}

export function summary(message?: MessagingMessage) {
  if (!message) return ''
  if (message.recalled) return '已撤回一条消息'
  if (message.forwarded) return message.forwarded.title
  const file = message.attachments[0]
  return messageText(message).replace(/\s+/g, ' ').trim() || (file ? imageMime.test(file.mime) ? '[图片]' : `[文件] ${file.name}` : '')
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

export function Avatar({ name, group = false, self = false, image, athena = false, character = DEFAULT_ATHENA_PROFILE.character, personId, assistantOwnerId, appearance }: {
  name: string; group?: boolean; self?: boolean; image?: string; athena?: boolean; character?: string; personId?: string
  assistantOwnerId?: string | null; appearance?: AthenaIdentity['appearance']
}) {
  const remote = useContactAvatar(!group && !athena && !self && !image ? personId : undefined)
  if (athena && assistantOwnerId) return <DigitalAvatar person={{ id: assistantOwnerId, character, appearance }} />
  if (athena) {
    const artwork = assistantImages[character]
    const original = character === 'athena' || !artwork
    return <span className="im-avatar im-athena-avatar" aria-hidden="true" data-character={original ? 'athena' : character}>
      {original ? <span className="im-athena-face">
        <img src={assistantImages.athena} alt="" draggable={false} />
        <span className="im-athena-gaze im-athena-eye-left" />
        <span className="im-athena-gaze im-athena-eye-right" />
        <span className="im-athena-lid im-athena-eye-left" />
        <span className="im-athena-lid im-athena-eye-right" />
        <span className="im-athena-smile" />
      </span> : <AssistantFace character={character} artwork={artwork} />}
    </span>
  }
  const swatch = ['#5170a9', '#51866e', '#9c5887', '#976e51', '#6e62a0', '#527b97']
  const index = Array.from(name).reduce((value, char) => value + (char.codePointAt(0) ?? 0), 0) % swatch.length
  const artwork = image ?? remote.image
  return <span ref={remote.target} className="im-avatar" data-group={group} data-self={self}
    style={{ backgroundColor: swatch[index] }} aria-hidden="true">
    {group ? <MessagingIcon name="people" />
      : artwork ? <img src={artwork} alt="" draggable={false} /> : Array.from(name.trim())[0]?.toUpperCase() || '·'}
  </span>
}

function useMediaUrl(file: MessagingAttachment, load: ReadAttachment, mime: string, enabled: boolean, attempt = 0,
  managedSource?: (id: string) => Promise<string | undefined>) {
  const [state, setState] = useState<{ id: string; attempt: number; url?: string; failed?: boolean }>()
  useEffect(() => {
    if (!enabled) return
    let active = true
    let url: string | undefined
    const source = async () => {
      if (managedSource) return managedSource(file.id)
      const { bytes } = await load(file.id)
      if (active && bytes) {
        url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }))
        return url
      }
    }
    void source().then(sourceUrl => {
      if (!active) return
      setState({ id: file.id, attempt, url: sourceUrl, failed: !sourceUrl })
    }).catch(() => {
      if (active) setState({ id: file.id, attempt, failed: true })
    })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [enabled, file.id, load, mime, attempt, managedSource])
  return state?.id === file.id && state.attempt === attempt ? state : undefined
}

function FileArtwork({ attachment }: { attachment: MessagingAttachment }) {
  const kind = attachmentKind(attachment)
  return <span className="im-file-art" data-kind={kind}>
    {kind === 'PDF' ? 'PDF' : <MessagingIcon name={imageMime.test(attachment.mime) ? 'image' : 'document'} />}
  </span>
}

export function AttachmentCard({ attachment, load, open, thumbnail = true, compact = false, thumbnailSizes }: {
  attachment: MessagingAttachment; load: ReadAttachment; open: () => void; thumbnail?: boolean; compact?: boolean; thumbnailSizes?: ThumbnailSizes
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
  const size = wantsImage ? thumbnailSizes?.get(attachment.id) : undefined
  const imageStyle = size && {
    width: `min(${size.width}px, calc(var(--im-thumbnail-max-height) * ${size.width / size.height}))`,
    aspectRatio: `${size.width} / ${size.height}`
  }
  const showsThumbnail = wantsImage && (!!media?.url || !!size)
  return <button type="button" ref={target} className="im-file-card" title={attachment.name} data-attachment-id={attachment.id}
    aria-label={`预览 ${attachment.name}`} data-image={showsThumbnail} data-compact={compact} onClick={open}>
    {showsThumbnail
      ? media?.url ? <img src={media.url} alt={attachment.name} style={imageStyle} draggable={false} onLoad={event => {
          const { naturalWidth: width, naturalHeight: height } = event.currentTarget
          if (!thumbnailSizes || !width || !height || size) return
          // Keep geometry for recent images without retaining their decoded bytes.
          const oldest = thumbnailSizes.keys().next().value
          if (oldest && thumbnailSizes.size >= 1024) thumbnailSizes.delete(oldest)
          thumbnailSizes.set(attachment.id, { width, height })
        }} /> : <span className="im-thumbnail-placeholder" style={imageStyle} aria-hidden="true">
          <MessagingIcon name="image" />
        </span>
      : <><FileArtwork attachment={attachment} />
        <span className="im-file-label">
          <strong>{attachment.name}</strong>
          <small>{attachmentKind(attachment)} · {sizeLabel(attachment.size)}</small>
        </span>
        <MessagingIcon name="right" /></>}
  </button>
}

export function InlineVideoAttachment({ attachment, load, videoSource, open }: {
  attachment: MessagingAttachment; load: ReadAttachment; videoSource?: (id: string) => Promise<string | undefined>; open: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [failedAttempt, setFailedAttempt] = useState<number>()
  const playbackFailed = failedAttempt === attempt
  const media = useMediaUrl(attachment, load, attachment.mime, attempt > 0 && !playbackFailed, attempt, videoSource)
  const failed = playbackFailed || media?.failed
  const url = failed ? undefined : media?.url
  const player = useRef<HTMLVideoElement>(null)
  const keyboardActivation = useRef(false)
  useEffect(() => {
    const video = player.current
    if (!url || !video) return
    if (keyboardActivation.current && video.ownerDocument.activeElement === video.ownerDocument.body)
      video.focus({ preventScroll: true })
    return () => video.pause()
  }, [url])
  const play = (event: React.MouseEvent<HTMLButtonElement>) => {
    keyboardActivation.current = event.detail === 0
    setAttempt(current => current + 1)
  }

  return <div className="im-inline-video" data-attachment-id={attachment.id}>
    <div className="im-inline-video-stage">
      {url ? <video ref={player} src={url} controls controlsList="nodownload" playsInline autoPlay
        aria-label={attachment.name} onError={() => setFailedAttempt(attempt)} />
        : failed ? <div className="im-inline-video-error">
          <span role="status">视频暂时无法播放</span>
          <button type="button" aria-label={`重试播放 ${attachment.name}`} onClick={play}>重试播放</button>
        </div>
        : attempt > 0 ? <span role="status">正在加载视频…</span>
        : <IconButton className="im-inline-video-play" icon="play" label={`播放 ${attachment.name}`} onClick={play} />}
    </div>
    <div className="im-inline-video-caption">
      <span className="im-file-label" title={attachment.name}>
        <strong>{attachment.name}</strong>
        <small>{attachmentKind(attachment)} · {sizeLabel(attachment.size)}</small>
      </span>
      <IconButton icon="open" label={`在右侧打开 ${attachment.name}`} onClick={open} />
    </div>
  </div>
}

export function ContactAssistantButton({ identity, contactName, open }: { identity: AthenaIdentity & { ownerId?: string }; contactName?: string; open: () => void }) {
  const label = `与 ${identity.name} 聊天`
  const compact = contactName !== undefined
  return <button type="button" className={compact ? 'im-contact-assistant-shortcut' : 'im-profile-assistant'}
    aria-label={compact ? `${contactName}的主智能体` : label} aria-description={compact ? label : undefined}
    title={compact ? undefined : label} onClick={open}>
    <Avatar name={identity.name} athena character={identity.character} assistantOwnerId={identity.ownerId} appearance={identity.appearance} />
    {!compact && <><span><strong>{identity.name}</strong><small>主智能体</small></span><MessagingIcon name="chat" /></>}
  </button>
}

export function PersonRow({ person, detail, selected, disabled, onClick, assistant }: {
  person: MessagingPerson; detail?: string; selected?: boolean; disabled?: boolean; onClick: () => void
  assistant?: { identity: AthenaIdentity & { ownerId?: string }; open: () => void }
}) {
  const row = <button type="button" className="im-person-row" onClick={onClick} aria-pressed={selected} disabled={disabled}>
    <Avatar name={person.name} personId={person.id} athena={!!person.assistantOwnerId || isMessagingAssistant(person.id) || isMessagingGroupAssistant(person.id)}
      character={person.assistantCharacter} assistantOwnerId={person.assistantOwnerId} appearance={person.appearance} /><span>{person.name}</span>
    {detail && <small className="im-person-detail">{detail}</small>}
    {selected !== undefined && <span className="im-check">{selected && <MessagingIcon name="check" />}</span>}
  </button>
  return assistant ? <div className="im-contact-assistant-row">{row}
    <ContactAssistantButton identity={assistant.identity} contactName={person.name} open={assistant.open} />
  </div> : row
}

export function Modal({ name, dismiss, children, className = '', actions, heading, closeIcon = 'close' }: {
  name: string; dismiss: () => void; children: ReactNode; className?: string; actions?: ReactNode; heading?: ReactNode; closeIcon?: IconName
}) {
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
      <header>{heading ?? <strong>{name}</strong>}{actions}<IconButton label="关闭" icon={closeIcon} onClick={dismiss} /></header>
      {children}
    </div>
  </dialog>
}
