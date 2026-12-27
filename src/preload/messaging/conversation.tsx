import { groupMessage } from '../../shared/chat-behavior'
import { MESSAGING_ATHENA, isMessagingAssistant, isMessagingGroupAssistant, messagingConversationId, parseProactiveAgentMessage } from '../../shared/messaging'
import { directedGroupTasks } from '../../shared/group-assistant-addresses'
import { DEFAULT_ATHENA_PROFILE, type AthenaIdentity } from '../../shared/athena-profile'
import React, { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type UIEvent } from 'react'
import { createPortal } from 'react-dom'
import { EworkGalleryImage, EworkImageLightbox, IMAGE_PREVIEW_CSS } from '../../shared/image-lightbox.mjs'
import { canRecallMessagingMessage, messagingContactOrganizations, messagingOrganizations,
  type MessagingAttachment, type MessagingDirectory, type MessagingForwardedBundle, type MessagingForwardedChild,
  type MessagingGroupMemberNotice, type MessagingMessage, type MessagingPerson } from '../../shared/messaging'
import { AttachmentCard, Avatar, ContactAssistantButton, IconButton, InlineVideoAttachment, imageMime, messageText, Modal, summary, timeLabel, videoMime, type ReadAttachment, type ThumbnailSizes } from './components'
import { MessagingIcon, type IconName } from './icons'
import { MessageReactionPicker, ReactionChips, useMessageReactions, type MessageReactionApi } from './reactions'

export type MessageAction = 'reply' | 'copy' | 'copy-image' | 'forward' | 'retry' | 'recall' | 'remove' | 'reveal' | 'select'
export type MessageMenu = 'context' | 'more'
export type MessageAccountProfile = { id: string; username?: string; displayName?: string; image?: string }

type MessageActionItem = { action: MessageAction; icon: IconName; label: string; unavailable?: string }

export function messageAttachments(message: MessagingMessage, attachmentId?: string) {
  const targeted = attachmentId && message.attachments.find(file => file.id === attachmentId)
  const attachments = message.recalled ? [] : targeted ? [targeted] : message.attachments
  return { images: attachments.filter(file => imageMime.test(file.mime)),
    files: attachments.filter(file => !imageMime.test(file.mime)) }
}

export function messageActions(message: MessagingMessage, menu: MessageMenu, canSend: boolean, accountId: string | null, attachmentId?: string): MessageActionItem[] {
  const actions: MessageActionItem[] = []
  const { images, files } = messageAttachments(message, attachmentId)
  const copyImage: MessageActionItem = { action: 'copy-image', icon: 'copy', label: '复制' }
  if (menu === 'context' && !message.recalled) {
    if (canSend) actions.push({ action: 'reply', icon: 'reply', label: '回复' })
    if (message.text && !(attachmentId && images.length)) actions.push({ action: 'copy', icon: 'copy', label: '复制文字' })
    if (images.length) actions.push(copyImage)
    if (message.status === 'sent' && !message.groupPrivateResult) actions.push({ action: 'forward', icon: 'forward', label: '转发' })
    if (canSend && message.status === 'failed') actions.push({ action: 'retry', icon: 'retry', label: '重新发送' })
  }
  actions.push({ action: 'select', icon: 'multiSelect', label: '多选' })
  if (menu === 'more' && images.length) actions.push(copyImage)
  if (files.length) actions.push({ action: 'reveal', icon: 'folder', label: '打开文件所在文件夹' })
  const recallUnavailable = canRecallMessagingMessage(message, accountId) ? undefined
    : message.senderId !== accountId ? '只能撤回自己发送的消息' : '这条消息已无法撤回'
  actions.push({ action: 'recall', icon: 'recall', label: '撤回', unavailable: recallUnavailable })
  actions.push({ action: 'remove', icon: 'trash', label: '删除' })
  return actions
}

const imagePreviewRuntime = { react: React, portal: createPortal, css: IMAGE_PREVIEW_CSS }
const releaseImageUrl = (url: string) => URL.revokeObjectURL(url)

export type MessageReadingPosition = { messageId?: string; offset: number; top: number }

function readingPositionAt(port: HTMLElement): MessageReadingPosition {
  const viewportTop = port.getBoundingClientRect().top
  for (const message of port.querySelectorAll<HTMLElement>('[data-message-id]')) {
    const rect = message.getBoundingClientRect()
    if (rect.bottom > viewportTop) {
      return { messageId: message.dataset.messageId, offset: rect.top - viewportTop, top: port.scrollTop }
    }
  }
  return { offset: 0, top: port.scrollTop }
}

function restoreReadingPosition(port: HTMLElement, position: MessageReadingPosition) {
  const row = position.messageId && port.querySelector(`[data-message-id="${CSS.escape(position.messageId)}"]`)
  const top = row ? port.scrollTop + row.getBoundingClientRect().top - port.getBoundingClientRect().top - position.offset : position.top
  port.scrollTo({ top, behavior: 'instant' })
}

function RenderText({ message, people }: { message: MessagingMessage; people: MessagingPerson[] }) {
  const text = messageText(message)
  const names = people.filter(person => message.mentions.includes(person.id)).flatMap(person => [`@${person.name}`, `＠${person.name}`])
  if (!names.length) return text
  names.sort((left, right) => right.length - left.length)
  const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pieces = text.split(new RegExp(`(${names.map(escape).join('|')})`, 'gu'))
  return pieces.map((part, index) => names.includes(part)
    ? <span key={index} className="im-mentioned">{part}</span> : <Fragment key={index}>{part}</Fragment>)
}

function ForwardedCard({ bundle, attachments, opened, open }: {
  bundle: MessagingForwardedBundle; attachments: MessagingAttachment[]; opened: boolean; open: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  const count = `${bundle.messages.length} 条消息`
  return <button type="button" className="im-forwarded-card" aria-haspopup="dialog" aria-expanded={opened}
    aria-label={`${bundle.title}，${count}，查看记录`} onClick={open}>
    <strong className="im-forwarded-title">{bundle.title}</strong>
    <span className="im-forwarded-preview" aria-hidden="true">
      {bundle.messages.slice(0, 3).map((entry, index) => {
        const files = entry.attachmentIds.map(id => attachments.find(file => file.id === id)?.name).filter(Boolean)
        return <span className="im-forwarded-preview-row" key={index}>
          <strong>{entry.senderName}</strong>
          <span>{entry.text.trim() || files.join('、') || '附件不可用'}</span>
        </span>
      })}
    </span>
    <span className="im-forwarded-card-footer">
      <span>{count}</span><span>查看记录 <MessagingIcon name="right" /></span>
    </span>
  </button>
}

function ForwardedDetails({ bundle, children, attachments, load, preview, dismiss }: {
  bundle: MessagingForwardedBundle; attachments: MessagingAttachment[]; load: ReadAttachment;
  children?: MessagingForwardedChild[];
  preview: (file: MessagingAttachment, files: MessagingAttachment[]) => void; dismiss: () => void
}) {
  const [opened, setOpened] = useState<number>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (opened !== undefined || !trigger.current) return
    trigger.current.focus({ preventScroll: true })
    trigger.current = null
  }, [opened])
  const byId = new Map(attachments.map(file => [file.id, file]))
  const childrenByIndex = new Map(children?.map(child => [child.index, child]))
  const childRecord = opened === undefined ? undefined : childrenByIndex.get(opened)
  return <><Modal name={bundle.title} className="im-forwarded-dialog" dismiss={dismiss}>
    <ol className="im-forwarded-entries" aria-label="原始聊天记录" tabIndex={0}>
      {bundle.messages.map((entry, index) => {
        const createdAt = new Date(entry.createdAt)
        const files = entry.attachmentIds.flatMap(id => byId.get(id) ?? [])
        const child = childrenByIndex.get(index)
        return <li className="im-forwarded-entry" key={index}>
          <Avatar name={entry.senderName} />
          <div className="im-forwarded-detail">
            <div className="im-forwarded-meta">
              <strong>{entry.senderName}</strong>
              {Number.isFinite(createdAt.getTime()) && <time dateTime={createdAt.toISOString()}>{timeLabel(entry.createdAt, true)}</time>}
            </div>
            {child ? <ForwardedCard bundle={child.forwarded} attachments={files} opened={opened === index} open={event => {
              trigger.current = event.currentTarget
              setOpened(index)
            }} /> : <>
              {entry.text && <p className="im-forwarded-text">{entry.text}</p>}
              {files.map(file => <AttachmentCard key={file.id} attachment={file} load={load} thumbnail={false} open={() => preview(file, files)} />)}
              {files.length < entry.attachmentIds.length && <small className="im-forwarded-unavailable">附件不可用</small>}
            </>}
          </div>
        </li>
      })}
    </ol>
  </Modal>
    {childRecord && <ForwardedDetails bundle={childRecord.forwarded} children={childRecord.forwardedChildren}
      attachments={attachments} load={load} preview={preview} dismiss={() => setOpened(undefined)} />}
  </>
}

function MessageProfile({ name, self, image, athena, character, personId, assistantOwnerId, appearance, organization, username, anchor, dismiss, contactAssistant, contactChat }: {
  character?: string; personId: string; assistantOwnerId?: string | null; appearance?: AthenaIdentity['appearance'];
  name: string; self: boolean; image?: string; athena: boolean; organization?: string; username?: string;
  anchor: HTMLButtonElement; dismiss: () => void
  contactAssistant?: { identity: AthenaIdentity; open: () => void }; contactChat?: boolean
}) {
  const card = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const node = card.current
    const pane = anchor.closest<HTMLElement>('.im-messages-scroller')
    const win = anchor.ownerDocument.defaultView
    if (!node || !pane || !win) return
    const place = () => {
      const bounds = pane.getBoundingClientRect()
      const trigger = anchor.getBoundingClientRect()
      if (trigger.bottom <= bounds.top || trigger.top >= bounds.bottom) { node.hidePopover(); return }
      const gap = 8
      node.style.maxWidth = `${bounds.width - 2 * gap}px`
      const { width, height } = node.getBoundingClientRect()
      const left = trigger.left - gap - width
      const right = trigger.right + gap
      const fitsLeft = left >= bounds.left + gap
      const fitsRight = right + width <= bounds.right - gap
      const useLeft = fitsLeft && (self || !fitsRight)
      const x = useLeft ? left : right
      const y = fitsLeft || fitsRight ? trigger.top : trigger.bottom + gap
      node.style.left = `${Math.max(bounds.left + gap, Math.min(x, bounds.right - gap - width))}px`
      node.style.top = `${Math.max(bounds.top + gap, Math.min(y, bounds.bottom - gap - height))}px`
    }
    const closing = (event: Event) => { if ((event as ToggleEvent).newState === 'closed') dismiss() }
    node.addEventListener('beforetoggle', closing)
    node.popover = 'auto'
    node.showPopover()
    place()
    close.current?.focus({ preventScroll: true })
    const observer = new win.ResizeObserver(place)
    observer.observe(pane)
    observer.observe(node)
    pane.addEventListener('scroll', place, { passive: true })
    return () => {
      observer.disconnect()
      pane.removeEventListener('scroll', place)
      node.removeEventListener('beforetoggle', closing)
      node.hidePopover()
    }
  }, [anchor, dismiss, self])
  const closeCard = () => { dismiss(); anchor.focus({ preventScroll: true }) }
  return <div className="im-profile" ref={card} role="dialog" aria-label="用户资料"
    onKeyDown={event => {
      if (event.key !== 'Escape') return
      event.preventDefault(); event.stopPropagation(); closeCard()
    }}>
    <button type="button" className="im-profile-close" ref={close} aria-label="关闭用户资料" title="关闭" onClick={closeCard}>
      <MessagingIcon name="close" />
    </button>
    <Avatar name={name} self={self} image={image} athena={athena} character={character} personId={personId} assistantOwnerId={assistantOwnerId} appearance={appearance} />
    <div className="im-profile-person"><strong>{name}</strong>{self && <span>你</span>}</div>
    {athena && !contactChat && <p className="im-athena-description">{isMessagingGroupAssistant(personId) ? '在群聊中 @ 智能体或引用它的消息即可继续提问。'
      : '检索知识库、记忆和聊天记录，生成图片或视频，打开应用或新建文档。'}</p>}
    {(organization || username) && <dl>
      {organization && <div><dt>所属组织</dt><dd>{organization}</dd></div>}
      {username && <div><dt>用户名</dt><dd>{username}</dd></div>}
    </dl>}
    {contactAssistant && <ContactAssistantButton identity={contactAssistant.identity} open={() => { dismiss(); contactAssistant.open() }} />}
  </div>
}

export function Messages({ messages, accountId, reedit, conversationId, searchTarget, onSearchHandled, group, people, directory, accountProfile, active, canSend, canLoadEarlier, loadingEarlier,
  athenaPending = false, groupAssistantTyping, groupAssistantProgress, groupAssistantProgressById, assistant = DEFAULT_ATHENA_PROFILE, joinNotice, joinNotices, selectedMenu, selectedMessages, toggleMessage, load, preview, save, menu, perform, earlier, locateReply,
  loading = false, readingPosition, onReadingPosition, thumbnailSizes, reactionApi, report, previewGroupResult, openGroupPrivateChat, videoSource,
  contactChat, openContactAssistant }: {
  messages: MessagingMessage[]; accountId?: string; conversationId: string; group: boolean; people: MessagingPerson[];
  reedit?: (message: MessagingMessage) => (() => void) | undefined
  directory: MessagingDirectory | null; accountProfile?: MessageAccountProfile; active: boolean;
  athenaPending?: boolean; canSend: boolean; canLoadEarlier: boolean; loadingEarlier: boolean; selectedMenu?: string; load: ReadAttachment;
  groupAssistantTyping?: string[];
  groupAssistantProgress?: { assistantId: string; label: string };
  groupAssistantProgressById?: Record<string, string>;
  assistant?: AthenaIdentity & { ownerId?: string | null };
  joinNotice?: MessagingPerson[]; joinNotices?: MessagingGroupMemberNotice[];
  selectedMessages?: ReadonlySet<string>; toggleMessage: (id: string) => void;
  preview: (file: MessagingAttachment) => void; menu: (message: MessagingMessage, event: MouseEvent<HTMLElement>, attachmentId?: string) => void;
  save?: (file: MessagingAttachment) => void;
  perform: (message: MessagingMessage, action: MessageAction) => void; earlier: () => void
  locateReply: (id: string) => Promise<boolean>
  searchTarget?: { id: string }
  onSearchHandled?(): void
  loading?: boolean; readingPosition?: MessageReadingPosition; onReadingPosition?: (position: MessageReadingPosition | undefined) => void;
  thumbnailSizes?: ThumbnailSizes; reactionApi?: MessageReactionApi; report?: (error: string) => void
  previewGroupResult?: (message: MessagingMessage) => void
  openGroupPrivateChat?: (message: MessagingMessage, conversationId: string) => void
  videoSource?: (id: string) => Promise<string | undefined>
  contactChat?: boolean; openContactAssistant: (id: string) => void
}) {
  const view = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  // Escape restores focus to the menu trigger. Keep that keyboard path usable
  // without pinning the toolbar once the user goes back to the mouse.
  useEffect(() => {
    const pane = view.current
    if (!active || !pane) return
    const doc = pane.ownerDocument
    let toolbar: HTMLElement | undefined
    function release() {
      toolbar?.removeAttribute('data-keyboard')
      toolbar = undefined
      doc.removeEventListener('pointermove', release, true)
      doc.removeEventListener('pointerdown', release, true)
      doc.removeEventListener('wheel', release, true)
    }
    function show(event: Event) {
      if (!(event.target instanceof Element) || !event.target.matches(':focus-visible')) return
      const actions = event.target.closest<HTMLElement>('.im-hover-actions')
      if (!actions || actions === toolbar) return
      toolbar = actions
      actions.setAttribute('data-keyboard', '')
      doc.addEventListener('pointermove', release, true)
      doc.addEventListener('pointerdown', release, true)
      doc.addEventListener('wheel', release, { capture: true, passive: true })
    }
    pane.addEventListener('focusin', show)
    pane.addEventListener('keydown', show)
    pane.addEventListener('focusout', release)
    return () => {
      release()
      pane.removeEventListener('focusin', show)
      pane.removeEventListener('keydown', show)
      pane.removeEventListener('focusout', release)
    }
  }, [active])
  const preservedReading = useRef(readingPosition)
  const followLatest = useRef(!readingPosition)
  const [replyTarget, setReplyTarget] = useState<{ id: string }>()
  const [replyHighlight, setReplyHighlight] = useState<{ id: string }>()
  const replyRequest = useRef(0)
  const [forwardedId, setForwardedId] = useState<string>()
  const [reactionAnchor, setReactionAnchor] = useState<{ id: string; button: HTMLButtonElement }>()
  const dismissReactions = useCallback(() => setReactionAnchor(undefined), [])
  const reaction = useMessageReactions(reactionApi, messages, active, accountId, view, report)
  const forwardedTrigger = useRef<HTMLButtonElement | null>(null)
  const [imagePreview, setImagePreview] = useState<{ messageId: string; images: MessagingAttachment[]; index: number }>()
  const loadImage = useCallback(async (file: MessagingAttachment) => {
    const { bytes } = await load(file.id)
    if (!bytes) throw Error('图片暂时无法打开。')
    return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: file.mime }))
  }, [load])
  const [profile, setProfile] = useState<
    { messageId: string; anchor: HTMLButtonElement } | { person: MessagingPerson; noticeId?: string; anchor: HTMLButtonElement }
  >()
  const dismissProfile = React.useCallback(() => setProfile(undefined), [])
  const previous = useRef({ conversationId: '', first: '', last: '', height: 0, viewport: 0, top: 0, typing: '', active: false })
  const byId = new Map(messages.map(message => [message.id, message]))
  const replies = useMemo(() => {
    const related = new Map<string, MessagingMessage[]>()
    if (group) for (const message of messages) {
      if (!message.replyTo || message.recalled || !isMessagingGroupAssistant(message.senderId)) continue
      const siblings = related.get(message.replyTo) ?? []
      siblings.push(message)
      related.set(message.replyTo, siblings)
    }
    return related
  }, [group, messages])

  const emptyMessage = !canSend ? '暂无本机消息记录' : group ? '暂无消息' : '发一条消息，开始沟通'
  const emptyPeer = !messages.length && !group && !contactChat && people.find(person =>
    person.id !== accountId && messagingConversationId('direct', person.id) === conversationId)
  const joinedPeople = !canLoadEarlier && !loading ? joinNotice ?? [] : []
  const firstCreatedAt = messages[0]?.createdAt ?? 0
  const visibleNotices = loading ? [] : joinNotices?.filter(notice => !canLoadEarlier || notice.createdAt >= firstCreatedAt) ?? []
  const timeline = visibleNotices.length ? [...messages, ...visibleNotices].sort((left, right) =>
    left.createdAt - right.createdAt || Number('people' in left) - Number('people' in right)) : messages
  const activeProfile = active && profile?.anchor.isConnected ? profile : undefined
  const profileMessage = activeProfile && 'messageId' in activeProfile ? byId.get(activeProfile.messageId) : undefined
  const profilePerson = activeProfile && 'person' in activeProfile ? activeProfile.person : undefined
  const profilePersonId = profilePerson?.id ?? profileMessage?.senderId
  const contactAssistant = directory?.contactAssistants?.find(item => item.ownerId === profilePersonId)
  const author = profilePerson ?? people.find(person => person.id === profilePersonId)
  const groupAssistants = new Map(people.filter(person => person.assistantCharacter).map(person => [person.id, person]))
  function assistantAvatar(id: string) {
    const seat = groupAssistants.get(id)
    return group ? { character: seat?.assistantCharacter, assistantOwnerId: seat?.assistantOwnerId, appearance: seat?.appearance }
      : { character: assistant.character, assistantOwnerId: conversationId === MESSAGING_ATHENA ? accountId : assistant.ownerId,
          appearance: assistant.appearance }
  }
  const typingPeople = group ? people.filter(person => groupAssistantTyping?.includes(person.id))
    : athenaPending ? [{ id: conversationId, name: assistant.name, assistantCharacter: assistant.character }] : []
  const typing = typingPeople.map(person => person.id).join(',')
  const ownProfile = accountProfile?.id === accountId ? accountProfile : undefined
  const profileIsMine = !!profilePersonId && profilePersonId === accountId
  const profileName = (profileIsMine ? ownProfile?.displayName : undefined) || author?.name || profileMessage?.senderName || ''
  const username = profileIsMine && ownProfile?.username !== profileName ? ownProfile?.username : undefined
  const organizations = messagingOrganizations(directory)
  const profileContact = profilePersonId && directory?.contacts.find(person => person.id === profilePersonId)
  const profileOrganizations = profileIsMine ? organizations : profileContact ? messagingContactOrganizations(profileContact, organizations) : []
  const profileOrganization = profileOrganizations.map(organization => organization.name).join('、')
  const first = messages[0]?.id ?? ''
  const lastMessage = messages.at(-1)
  const last = lastMessage?.id ?? ''
  const selecting = selectedMessages !== undefined
  const reactionMessage = reactionAnchor && byId.get(reactionAnchor.id)
  const openReactions = active && canSend && !selecting && !selectedMenu && reactionAnchor?.button.isConnected &&
    reactionMessage && !reactionMessage.recalled ? reactionAnchor : undefined
  const forwardedMessage = forwardedId ? byId.get(forwardedId) : undefined
  const openedForward = active && !selecting && forwardedMessage?.forwarded && !forwardedMessage.recalled ? forwardedMessage : undefined
  const previewMessage = imagePreview && byId.get(imagePreview.messageId)
  const previewImage = active && !selecting && previewMessage && !previewMessage.recalled
    ? imagePreview?.images[imagePreview.index] : undefined
  const english = view.current?.ownerDocument.documentElement.dataset.odysseyLocale === 'en' ||
    view.current?.ownerDocument.documentElement.lang.startsWith('en')

  function openAttachment(file: MessagingAttachment, files: MessagingAttachment[], messageId: string) {
    if (!imageMime.test(file.mime)) {
      preview(file)
      return
    }
    const images = files.filter(file => imageMime.test(file.mime))
    setImagePreview({ messageId, images, index: images.indexOf(file) })
  }

  function stepImage(delta: number) {
    setImagePreview(current => {
      if (!current) return current
      const index = current.index + delta
      return index >= 0 && index < current.images.length ? { ...current, index } : current
    })
  }

  useEffect(() => {
    if (imagePreview && !previewImage) setImagePreview(undefined)
  }, [imagePreview, previewImage])

  useEffect(() => {
    if (active && !selecting) return
    dismissProfile()
    setForwardedId(undefined)
    replyRequest.current++
    setReplyTarget(undefined)
    setReplyHighlight(undefined)
  }, [active, dismissProfile, selecting])

  useLayoutEffect(() => {
    if (openedForward || !forwardedTrigger.current) return
    if (active && !selecting) forwardedTrigger.current.focus({ preventScroll: true })
    forwardedTrigger.current = null
  }, [active, openedForward, selecting])

  useLayoutEffect(() => {
    if (selecting) view.current?.querySelector<HTMLInputElement>('.im-select-message:checked')?.focus({ preventScroll: true })
  }, [selecting])

  useLayoutEffect(() => {
    const port = view.current
    if (!port) return
    const old = previous.current
    if (!active) {
      old.active = false
      return
    }
    const newMessage = old.last !== last
    const reopening = !old.active || old.conversationId !== conversationId
    if (old.conversationId && old.conversationId !== conversationId) preservedReading.current = readingPosition
    const saved = preservedReading.current
    if (reopening || (saved && !old.first && first)) {
      followLatest.current = !saved
      if (saved) restoreReadingPosition(port, saved)
      else port.scrollTo({ top: port.scrollHeight, behavior: 'instant' })
    } else if (newMessage && lastMessage?.senderId === accountId) {
      followLatest.current = true
      preservedReading.current = undefined
      if (saved) onReadingPosition?.(undefined)
      port.scrollTo({ top: port.scrollHeight, behavior: 'instant' })
    } else if (followLatest.current && (newMessage || old.typing !== typing)) {
      port.scrollTo({ top: port.scrollHeight, behavior: 'instant' })
    } else if (old.first && old.first !== first && old.last === last && messages.some(message => message.id === old.first)) {
      if (saved) restoreReadingPosition(port, saved)
      else port.scrollTo({ top: old.top + port.scrollHeight - old.height, behavior: 'instant' })
    }
    previous.current = { conversationId, first, last, height: port.scrollHeight, viewport: port.clientHeight,
      top: port.scrollTop, typing, active }
  }, [accountId, active, conversationId, first, last, lastMessage?.senderId, messages, onReadingPosition, readingPosition, typing])

  useLayoutEffect(() => {
    const port = view.current, inner = content.current
    const Observer = port?.ownerDocument.defaultView?.ResizeObserver
    if (!active || !port || !inner || !Observer) return
    const observer = new Observer(() => {
      // Thumbnails and the surrounding panes can lay out after the message list commits.
      if (followLatest.current) port.scrollTo({ top: port.scrollHeight, behavior: 'instant' })
      else if (preservedReading.current) restoreReadingPosition(port, preservedReading.current)
      previous.current.height = port.scrollHeight
      previous.current.viewport = port.clientHeight
      previous.current.top = port.scrollTop
    })
    observer.observe(port)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [active, conversationId])

  useLayoutEffect(() => {
    const port = view.current
    if (!replyTarget || !port || !active || selecting) return
    const target = port.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(replyTarget.id)}"]`)
    if (!target) return
    const row = target.getBoundingClientRect()
    const viewport = port.getBoundingClientRect()
    followLatest.current = false
    preservedReading.current = undefined
    target.focus({ preventScroll: true })
    port.scrollTo({
      top: port.scrollTop + row.top - viewport.top - Math.max(16, (viewport.height - row.height) / 2),
      behavior: port.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    })
    setReplyHighlight(replyTarget)
    setReplyTarget(undefined)
  }, [replyTarget, messages, active, selecting])

  useEffect(() => {
    if (!replyHighlight) return
    const timeout = window.setTimeout(() => setReplyHighlight(undefined), 1600)
    return () => window.clearTimeout(timeout)
  }, [replyHighlight])

  useEffect(() => {
    if (!active || !searchTarget || selecting || loading || loadingEarlier || !messages.length) return
    onSearchHandled?.()
    void jumpToReply(searchTarget.id)
  }, [searchTarget, active, selecting, loading, loadingEarlier, messages])

  async function jumpToReply(id: string) {
    const request = ++replyRequest.current
    if ((byId.has(id) || await locateReply(id)) && request === replyRequest.current) setReplyTarget({ id })
  }

  function onScroll(event: UIEvent<HTMLDivElement>) {
    if (!active) return
    const port = event.currentTarget, old = previous.current
    if (old.height === port.scrollHeight && old.viewport === port.clientHeight && old.top !== port.scrollTop) {
      followLatest.current = port.scrollHeight - port.clientHeight - port.scrollTop < 3
      preservedReading.current = followLatest.current ? undefined : readingPositionAt(port)
      onReadingPosition?.(preservedReading.current)
    }
    old.top = port.scrollTop
  }

  function renderGroupTask(message: MessagingMessage) {
    if (!group) return null
    // Historical messages and older servers may contain visible names but no
    // accepted mentions. Never infer a successful assignment from the text.
    let missed
    if (message.status === 'sent' && isMessagingGroupAssistant(message.senderId) &&
        /[@＠]/u.test(message.text) && !message.text.includes('未派单')) {
      const seats = people.filter(person => isMessagingGroupAssistant(person.id))
        .map(({ id, name }) => ({ id, name, key: id }))
      const tasks = directedGroupTasks(message.text, seats)
      const absent = seats.filter(item => tasks.has(item.id) && !message.mentions.includes(item.id))
      if (absent.length) missed = <div className="im-group-task" role="status">
        {absent.map(item => item.name).join('、')} 未派单，请在群里直接点名重试。
      </div>
    }
    if (!message.groupAssignments?.length) return missed ?? null
    const assignments = message.groupAssignments
    const reports = replies.get(message.id) ?? []
    const expected = assignments.map(({ assistantId }) => ({
      assistantId,
      name: people.find(person => person.id === assistantId)?.name,
      report: reports.find(report => report.senderId === assistantId && report.status === 'sent')
    }))
    const received = expected.filter(item => item.report)
    // A removed member can no longer report, but prior replies and deliveries remain valid.
    const room = directory?.rooms.find(item => item.id === message.roomId)
    const departed = room ? expected.filter(item => !item.report && !item.name).length : 0
    const leadGone = room && !people.some(item => item.id === message.senderId)
    const completed = received.filter(item => !item.report?.groupRunFailed).length
    const failed = received.length - completed + departed
    const allFailed = failed === expected.length
    const ready = received.length === expected.length
    const trigger = reports.find(report => report.status === 'sent' && report.groupContinuation)
    const final = trigger && replies.get(trigger.id)?.find(reply => reply.senderId === message.senderId)
    const phase = message.status === 'queued' ? '正在派单'
      : message.status === 'failed' ? '派单未完成'
        : final?.status === 'sent' && final.groupAssignments?.length ? '已追加分工'
        : allFailed ? '协作未完成'
          : final?.status === 'failed' ? '发送未完成'
            : final?.status === 'sent' ? final.groupRunFailed ? '汇总未完成'
              : final.attachments.length ? `${failed ? '部分完成' : '已交付'} · ${final.attachments.length} 个附件`
                : failed ? '部分完成 · 已汇总' : '已汇总'
              : final?.status === 'queued' ? '正在发送结果'
                : leadGone ? '派单智能体已退群' : departed ? '协作者已退群'
                : ready ? '已收齐回报 · 等待汇总' : '已派单 · 等待回报'
    return <div className="im-group-task" aria-label="协作进度">
      {missed}
      <div className="im-group-task-progress" role="status"><strong>{phase}</strong>
        {message.status === 'sent' && <small>{failed
          ? `完成 ${completed}/${expected.length} · 未完成 ${failed} 项`
          : `已回报 ${received.length}/${expected.length}`}</small>}</div>
      {received.length > 0 && <div className="im-group-task-reports" aria-label="协作者回报">
        {received.map(({ assistantId, name, report }) => <button type="button" key={assistantId} className="im-group-task-link"
          onClick={() => void jumpToReply(report!.id)}>
          {name || report!.senderName} · {report!.groupRunFailed ? '未完成' : '已回报'}
        </button>)}
      </div>}
      {final?.status === 'sent' && <button type="button" className="im-group-task-link" onClick={() => void jumpToReply(final.id)}>
        {final.groupAssignments?.length ? '查看追加分工' : final.attachments.length ? '定位附件' : allFailed ? '查看处理结果' : '查看汇总回复'}
      </button>}
    </div>
  }

  function renderMemberNotice(noticeId: string, joined: MessagingPerson[], reason?: MessagingGroupMemberNotice['reason']) {
    return <p key={noticeId} className="im-message-empty">
      {joined.map((entry, index) => {
        // Saved join events can predate the primary twin's derived name.
        const current = !reason && entry.assistantCharacter ? groupAssistants.get(entry.id) : undefined
        const person = current?.assistantOwnerId ? current : entry
        const open = !!activeProfile && 'noticeId' in activeProfile && activeProfile.noticeId === noticeId &&
          activeProfile.person.id === person.id
        return <Fragment key={person.id}>
          {index > 0 && '、'}
          <button type="button" className="im-join-person" aria-haspopup="dialog" aria-expanded={open}
            onClick={event => setProfile(open ? undefined : { person, noticeId, anchor: event.currentTarget })}>
            {person.name}
          </button>
        </Fragment>
      })}
      {' '}<span>{reason === 'removed' ? '已被移出群聊' : reason === 'deleted' ? '已被删除，退出群聊' : '加入群聊'}</span>
    </p>
  }

  return <div className="im-messages-scroller" ref={view} onScroll={onScroll} role="region" aria-label="消息记录" aria-busy={loading || undefined} tabIndex={0}>
    <div className="im-reading" ref={content}>
      {canLoadEarlier && <button type="button" className="im-more-messages" onClick={earlier} disabled={loadingEarlier}>
        {loadingEarlier ? '正在加载…' : '查看更早的消息'}
      </button>}
      {joinedPeople.length > 0 && renderMemberNotice('initial-join', joinedPeople)}
      {!loading && !timeline.length && !joinedPeople.length && !typing && <div className="im-message-empty">
        {emptyPeer && <button type="button" className="im-empty-peer" aria-label={`查看${emptyPeer.name}的资料`}
          aria-haspopup="dialog" aria-expanded={profilePerson?.id === emptyPeer.id}
          onClick={event => setProfile({ person: emptyPeer, anchor: event.currentTarget })}>
          <Avatar name={emptyPeer.name} personId={emptyPeer.id} /><span>{emptyPeer.name}</span>
        </button>}
        {emptyMessage}
      </div>}
      {timeline.map((entry, index) => {
        if ('people' in entry) return renderMemberNotice(entry.id, entry.people, entry.reason)
        const message = entry
        const mine = message.senderId === accountId
        const messageReactions = reaction.rows.get(message.id)
        const canReact = !!reactionApi && canSend && message.status === 'sent'
        const quote = message.replyTo ? byId.get(message.replyTo) : undefined
        const quoteText = quote ? `${quote.senderName} · ${summary(quote)}` : '引用消息'
        const highlighted = replyHighlight?.id === message.id
        const previousEntry = timeline[index - 1]
        const previousMessage = previousEntry && !('people' in previousEntry) ? previousEntry : undefined
        const { showTime, continued } = groupMessage(message, previousMessage)
        const parsedAgent = !message.recalled && message.text ? parseProactiveAgentMessage(message.text) : undefined
        const agentSender = parsedAgent?.agentName
        const displayMessage = agentSender ? { ...message, text: parsedAgent.body } : message
        const editAgain = message.recalled && mine && !selecting && reedit?.(message)
        const bubble = message.recalled ? <article className="im-message-recalled" data-message-id={message.id}
            data-reply-highlight={highlighted} tabIndex={-1}
            onContextMenu={event => { event.preventDefault(); menu(message, event) }}>
            <span>{mine ? '你' : message.senderName}撤回了一条消息</span>
            {editAgain && <button type="button" className="im-reedit" onClick={editAgain}>重新编辑</button>}
            <IconButton icon="more" label="更多消息操作" aria-haspopup="menu" aria-expanded={selectedMenu === message.id}
              onClick={event => menu(message, event)} />
          </article> :
          <article className="im-message" data-mine={mine} data-message-id={message.id} data-menu={selectedMenu === message.id || openReactions?.id === message.id}
            data-agent-sent={agentSender ? 'true' : undefined}
            data-reply-highlight={highlighted} tabIndex={-1}
            data-continued={continued} aria-label={continued ? `${mine ? '你' : message.senderName}的消息` : undefined}
            onContextMenu={event => {
              const attachmentId = event.target instanceof Element
                ? event.target.closest<HTMLElement>('[data-attachment-id]')?.dataset.attachmentId : undefined
              if (!attachmentId && event.currentTarget.ownerDocument.getSelection()?.toString()) return
              event.preventDefault()
              menu(message, event, attachmentId)
            }}>
            {!selecting && !continued && <button type="button" className="im-message-avatar" aria-haspopup="dialog"
              aria-expanded={profileMessage?.id === message.id}
              aria-label={mine ? '查看我的资料' : `查看${message.senderName}的资料`}
              onClick={event => setProfile(profileMessage?.id === message.id ? undefined : { messageId: message.id, anchor: event.currentTarget })}>
              <Avatar name={message.senderName} athena={isMessagingAssistant(message.senderId) || isMessagingGroupAssistant(message.senderId)}
                {...assistantAvatar(message.senderId)} personId={message.senderId}
                self={mine} image={mine ? ownProfile?.image : undefined} />
            </button>}
            <div className="im-message-body">
              {(group || contactChat) && !mine && !continued && <span className="im-sender" title={message.senderName}>{message.senderName}</span>}
              <div className="im-bubble-stack">
                {message.forwarded
                  ? <ForwardedCard bundle={message.forwarded} attachments={message.attachments}
                    opened={openedForward?.id === message.id} open={event => {
                      forwardedTrigger.current = event.currentTarget
                      setForwardedId(message.id)
                    }} />
                  : <>
                    {message.attachments.map(file => group && active && !selecting && videoMime.test(file.mime)
                      ? <InlineVideoAttachment key={file.id} attachment={file} load={load} videoSource={videoSource} open={() => preview(file)} />
                      : <AttachmentCard key={file.id} attachment={file} load={load} thumbnailSizes={thumbnailSizes}
                        open={() => openAttachment(file, message.attachments, message.id)} />)}
                    {(displayMessage.text || message.replyTo) && <div className="im-bubble">
                      {message.replyTo && <button type="button" className="im-quote"
                        aria-label={`定位引用消息：${quoteText}`} title={quoteText}
                        disabled={loadingEarlier && !quote} onClick={() => void jumpToReply(message.replyTo!)}>{quoteText}</button>}
                      {message.groupPrivateResult?.kind === 'directory' ? <div className="im-private-result-summary">
                        <strong>本机目录清单</strong>
                        <small>仅你可见 · 来自 {message.groupPrivateResult.roomName}</small>
                        <ul aria-label="目录摘要">{message.groupPrivateResult.directory.items.slice(0, 3).map(item =>
                          <li key={item.name} title={item.name}>{item.name}</li>)}</ul>
                      </div> : displayMessage.text && <RenderText message={displayMessage} people={people} />}
                      {!selecting && renderGroupTask(message)}
                      {message.groupPrivateResult && message.groupPrivateResult.kind !== 'directory' &&
                        <small className="im-private-result-source">仅你可见 · 来自 {message.groupPrivateResult.roomName}</small>}
                      {!selecting && message.groupPrivateResult && previewGroupResult && <button type="button"
                        className="im-secondary im-private-result-button" onClick={() => previewGroupResult(message)}>
                        {message.groupPrivateResult.kind === 'directory' ? '查看完整清单' : '查看结果'}</button>}
                      {!selecting && group && quote?.senderId === accountId &&
                        (message.text === '本轮操作结果已放到请求者与我的私聊。' || message.text.startsWith('截图已放到请求者与我的私聊')) &&
                        directory?.rooms.find(room => room.id === message.roomId)?.assistants
                          ?.filter(seat => seat.id === message.senderId && seat.ownerId === accountId)
                          .map(seat => <button type="button" key={seat.id} className="im-secondary im-private-result-button"
                            onClick={() => openGroupPrivateChat?.(message, seat.profileId)}>查看私聊结果</button>)}
                      {agentSender && <div className="im-agent-sent-badge"
                        title={mine ? `由你的智能体「${agentSender}」代为发送` : `由对方的智能体「${agentSender}」代为发送`}>
                        <span className="im-agent-sent-sparkle" aria-hidden="true">✦</span>
                        <span>{mine ? `由 ${agentSender} 代发` : `由对方智能体 · ${agentSender} 代发`}</span>
                      </div>}
                    </div>}
                  </>}
                {mine && message.status !== 'sent' && <div className="im-message-status" data-failed={message.status === 'failed'}>
                  {message.status === 'queued' ? '发送中…' : canSend
                    ? <button type="button" onClick={() => perform(message, 'retry')}>发送失败 · 重试</button> : '发送失败'}
                </div>}
                {!!messageReactions?.length && <ReactionChips reactions={messageReactions} accountId={accountId}
                  toggle={canReact ? emoji => void reaction.toggle(message.id, emoji) : undefined} />}
              </div>
            </div>
            <div className="im-hover-actions" role="group" aria-label="消息操作">
              {canReact && <IconButton icon="smile" label="表情回应" aria-haspopup="dialog" aria-expanded={openReactions?.id === message.id}
                onClick={event => setReactionAnchor(openReactions?.id === message.id ? undefined : { id: message.id, button: event.currentTarget })} />}
              {canSend && <IconButton icon="reply" label="回复" onClick={() => perform(message, 'reply')} />}
              {message.text && <IconButton icon="copy" label="复制文字" onClick={() => perform(message, 'copy')} />}
              {message.status === 'sent' && !message.groupPrivateResult && <IconButton icon="forward" label="转发" onClick={() => perform(message, 'forward')} />}
              <IconButton icon="more" label="更多消息操作" aria-haspopup="menu"
                aria-expanded={selectedMenu === message.id} onClick={event => menu(message, event)} />
            </div>
          </article>
        return <Fragment key={message.id}>
          {showTime && <time className="im-time-divider" dateTime={new Date(message.createdAt).toISOString()}>
            {timeLabel(message.createdAt, true)}
          </time>}
          {selecting ? <div className="im-selection-row" data-checked={selectedMessages.has(message.id)} data-continued={continued}>
            <label className="im-selection-target">
              <input type="checkbox" className="im-select-message" checked={selectedMessages.has(message.id)}
                aria-label={`选择${mine ? '我' : message.senderName}的消息：${summary(message).slice(0, 80)}`}
                onChange={() => toggleMessage(message.id)} />
            </label>
            <div className="im-selection-content" ref={node => { if (node) node.inert = true }}>{bubble}</div>
          </div> : bubble}
        </Fragment>
      })}
      {typingPeople.map(person => {
        const step = groupAssistantProgressById?.[person.id] ??
          (groupAssistantProgress?.assistantId === person.id ? groupAssistantProgress.label : undefined)
        return <div key={person.id} className="im-message im-athena-typing" role="status" aria-label={person.name + ' ' + (step ?? '正在回复')}>
          <span className="im-message-avatar"><Avatar name={person.name} athena {...assistantAvatar(person.id)} /></span>
          <div className="im-message-body">
            {group && <span className="im-sender">{person.name}</span>}
            <div className="im-bubble">
              <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
              {step && <small className="im-athena-step">{step}</small>}
            </div>
          </div>
        </div>
      })}
    </div>
    {openReactions && <MessageReactionPicker anchor={openReactions.button} recent={reaction.recent} dismiss={dismissReactions}
      select={emoji => { dismissReactions(); void reaction.toggle(openReactions.id, emoji) }} />}
    {openedForward?.forwarded && <ForwardedDetails bundle={openedForward.forwarded} children={openedForward.forwardedChildren}
      attachments={openedForward.attachments} load={load}
      preview={(file, files) => { setForwardedId(undefined); openAttachment(file, files, openedForward.id) }}
      dismiss={() => setForwardedId(undefined)} />}
    {previewImage && imagePreview && <EworkImageLightbox runtime={imagePreviewRuntime}
      labels={english ? { dialog: 'Image preview', close: 'Close' } : { dialog: '图片预览', close: '关闭' }}
      onClose={() => setImagePreview(undefined)} index={imagePreview.index} total={imagePreview.images.length}
      onPrevious={() => stepImage(-1)} onNext={() => stepImage(1)}
      onDownload={save && (() => save(previewImage))} downloadName={previewImage.name}>
      <EworkGalleryImage key={previewImage.id} attachment={previewImage} load={loadImage} release={releaseImageUrl}
        labels={english ? { image: 'Image', loading: 'Loading…', loadFailed: 'Retry image' }
          : { image: '图片', loading: '正在载入…', loadFailed: '重新载入图片' }} runtime={imagePreviewRuntime} />
    </EworkImageLightbox>}
    {!selecting && activeProfile && profilePersonId && <MessageProfile key={profileMessage?.id ?? profilePersonId} anchor={activeProfile.anchor} dismiss={dismissProfile}
      self={profileIsMine} athena={isMessagingAssistant(profilePersonId) || isMessagingGroupAssistant(profilePersonId)} name={profileName}
      image={profileIsMine ? ownProfile?.image : undefined} {...assistantAvatar(profilePersonId)} personId={profilePersonId}
      organization={profileOrganization} username={username} contactChat={contactChat}
      contactAssistant={contactAssistant && { identity: contactAssistant, open: () => openContactAssistant(contactAssistant.ownerId) }} />}
  </div>
}

export function ConversationFiles({ messages, load, preview, save, earlier, canLoadEarlier }: {
  messages: MessagingMessage[]; load: ReadAttachment; preview: (file: MessagingAttachment) => void; save: (file: MessagingAttachment) => void;
  earlier: () => void; canLoadEarlier: boolean
}) {
  const entries = [...messages].reverse().flatMap(message => message.attachments.map(attachment => ({ message, attachment })))
  return <div className="im-files-scroller">
    <section className="im-reading im-files" data-empty={!entries.length} aria-label="会话文件">
      {entries.length ? <>
        <div className="im-files-header"><span>文件名</span><span>发送人</span><span>发送时间</span><span /></div>
        {entries.map(({ message, attachment }) => <div key={`${message.id}:${attachment.id}`} className="im-file-row">
          <AttachmentCard attachment={attachment} load={load} thumbnail={false} open={() => preview(attachment)} />
          <span className="im-file-sender">{message.senderName}</span>
          <time dateTime={new Date(message.createdAt).toISOString()}>{timeLabel(message.createdAt, true)}</time>
          <IconButton icon="download" label={`保存 ${attachment.name}`} onClick={() => save(attachment)} />
        </div>)}
      </> : <div className="im-files-empty">
        <span className="im-files-empty-art" aria-hidden="true"><MessagingIcon name="plus" /></span>
        <strong>{canLoadEarlier ? '最近消息中暂无共享文件' : '暂无共享文件'}</strong>
        <p>会话里分享的图片和附件会显示在这里。</p>
      </div>}
      {canLoadEarlier && <button type="button" className="im-more-messages" onClick={earlier}>查看更多文件</button>}
    </section>
  </div>
}
