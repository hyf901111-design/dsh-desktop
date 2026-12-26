import { mentionAt, moveMention } from '../../shared/chat-behavior'
import React, { useLayoutEffect, useRef, useState } from 'react'
import { refreshDraftMentions, MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT, MESSAGING_TEXT_LIMIT, type MessagingAttachment, type MessagingDraft, type MessagingMessage, type MessagingPerson } from '../../shared/messaging'
import { AttachmentCard, IconButton, imageMime, PersonRow, summary, type ReadAttachment } from './components'
import { MessagingIcon } from './icons'
import { StickerPicker, type StickerLibrary } from './sticker-picker'
import { EmojiChoices } from './emoji-choices'

const popovers = ['emoji', 'capture', 'mention'] as const
type Popover = typeof popovers[number]

type ComposerProps = {
  maxLength?: number
  placeholder?: string
  sendDisabled?: boolean
  confirmSend?: () => void
  mentionToken?: typeof mentionAt
  mentionAliases?: (person: MessagingPerson) => string
  draft: MessagingDraft
  people: MessagingPerson[]
  group: boolean
  textOnly?: boolean
  busy: boolean
  reply?: MessagingMessage
  change: (update: Partial<MessagingDraft>) => void
  send: () => void
  report: (message: string) => void
}
type ComposerMedia = {
  choose: () => void
  paste: (files: File[]) => void
  remove: (id: string) => void
  preview: (file: MessagingAttachment) => void
  annotate: (file: MessagingAttachment) => void
  copyImage: (file: MessagingAttachment) => void
  capture: (recording: boolean) => void
  load: ReadAttachment
  stickers: StickerLibrary
}

export function Composer(props: ComposerProps & (ComposerMedia | { textOnly: true })) {
  const { draft, people, group, textOnly, busy, reply, change, send, report, maxLength = MESSAGING_TEXT_LIMIT } = props
  const media = 'stickers' in props ? props : undefined
  const text = useRef<HTMLTextAreaElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const cursor = useRef<number | undefined>(undefined)
  const [pop, setPop] = useState<Popover>()
  const [mention, setMention] = useState({ from: 0, to: 0, query: '', index: 0 })
  const query = mention.query.toLowerCase()
  const peopleMatched = people.filter(person => person.name.toLowerCase().includes(query) ||
    props.mentionAliases?.(person).toLowerCase().includes(query))
  const mentionable = peopleMatched.filter(person => person.groupMentionEnabled !== false)
  const highlighted = mentionable[mention.index] ?? mentionable[0]
  useLayoutEffect(() => {
    if (busy) setPop(undefined)
    else if (pop === 'mention') root.current?.querySelector<HTMLElement>('.im-mentions [aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [highlighted?.id, pop, busy])
  const full = draft.attachments.length >= MESSAGING_ATTACHMENT_COUNT
  const valid = !busy && !props.sendDisabled && (draft.text.trim().length > 0 || draft.attachments.length > 0)

  useLayoutEffect(() => {
    const field = text.current
    if (!field) return
    const resize = () => {
      field.style.height = '0px'
      field.style.height = `${Math.min(field.scrollHeight, 148)}px`
    }
    resize()
    if (cursor.current !== undefined) {
      field.focus()
      field.setSelectionRange(cursor.current, cursor.current)
      cursor.current = undefined
    }
    const Observer = field.ownerDocument.defaultView?.ResizeObserver
    const observer = Observer && new Observer(entries => {
      const width = entries[0]?.contentRect.width
      if (width !== previous) { previous = width; resize() }
    })
    let previous: number | undefined = field.clientWidth
    observer?.observe(field)
    return () => observer?.disconnect()
  }, [draft.text])

  useLayoutEffect(() => {
    const doc = root.current?.ownerDocument
    if (!pop || !doc) return
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setPop(undefined)
    }
    // Pointer events inside the office scene and transcript iframes do
    // not bubble to the parent document.
    const blur = () => setPop(undefined)
    doc.addEventListener('pointerdown', dismiss, true)
    if (textOnly) doc.defaultView?.addEventListener('blur', blur)
    return () => {
      doc.removeEventListener('pointerdown', dismiss, true)
      doc.defaultView?.removeEventListener('blur', blur)
    }
  }, [pop, textOnly])

  const lastRoster = useRef({ id: draft.conversationId, people })
  useLayoutEffect(() => {
    const prior = lastRoster.current
    lastRoster.current = { id: draft.conversationId, people }
    if (!group || prior.id !== draft.conversationId || !draft.mentions.length) return
    const updated = refreshDraftMentions(draft, prior.people, people)
    if (updated !== draft.text) change({ text: updated })
  }, [group, draft, people, change])

  function update(value: string, index: number) {
    const mentions = draft.mentions.filter(id => {
      const person = people.find(entry => entry.id === id)
      return person && person.groupMentionEnabled !== false && value.includes(`@${person.name}`)
    })
    change({ text: value, mentions })
    const token = group ? (props.mentionToken ?? mentionAt)(value, index) : undefined
    if (token) {
      setMention(token)
      setPop('mention')
    } else if (pop === 'mention') setPop(undefined)
  }

  function insert(value: string, from = text.current?.selectionStart ?? draft.text.length, to = text.current?.selectionEnd ?? from, id?: string) {
    const next = draft.text.slice(0, from) + value + draft.text.slice(to)
    if (next.length > maxLength) { report('消息已达到字数上限'); return }
    cursor.current = from + value.length
    change({ text: next, mentions: id ? [...new Set([...draft.mentions, id])] : draft.mentions })
    setPop(undefined)
  }

  function showMention() {
    if (pop === 'mention') { setPop(undefined); return }
    const caret = text.current?.selectionStart ?? draft.text.length
    const leading = caret && !/\s/u.test(draft.text[caret - 1] ?? '') ? ' ' : ''
    const end = text.current?.selectionEnd ?? caret
    const next = draft.text.slice(0, caret) + leading + '@' + draft.text.slice(end)
    if (next.length > maxLength) return
    cursor.current = caret + leading.length + 1
    change({ text: next })
    setMention({ from: caret + leading.length, to: cursor.current, query: '', index: 0 })
    setPop('mention')
  }

  const selectMention = (person: MessagingPerson) => insert(`@${person.name} `, mention.from, mention.to, person.id)
  return <div className="im-composer" ref={root}>
    {!!draft.replyTo && <div className="im-reply-draft">
      <MessagingIcon name="reply" />
      <span>{reply ? `回复 ${reply.senderName} · ${summary(reply)}` : '回复消息'}</span>
      <IconButton icon="close" label="取消引用" onClick={() => change({ replyTo: undefined })} disabled={busy} />
    </div>}
    {media && !!draft.attachments.length && <div className="im-draft-files" aria-label="待发送附件">
      {draft.attachments.map(file => <div key={file.id} className="im-draft-file">
        <AttachmentCard attachment={file} load={media.load} compact open={() => media.preview(file)} />
        {imageMime.test(file.mime) && <div className="im-draft-image-tools" aria-label="草稿图片操作">
          <IconButton icon="zoom" label="查看图片" onClick={() => media.preview(file)} disabled={busy} />
          <IconButton icon="copy" label="复制图片" onClick={() => media.copyImage(file)} disabled={busy} />
          <IconButton icon="edit" label="标注图片" onClick={() => media.annotate(file)} disabled={busy} />
        </div>}
        <IconButton icon="close" label={`移除 ${file.name}`} onClick={() => media.remove(file.id)} disabled={busy} />
      </div>)}
    </div>}
    <div className="im-composer-line">
      <textarea ref={text} rows={1} maxLength={maxLength} aria-label="输入消息" placeholder={props.placeholder ?? "输入消息…"}
        value={draft.text} readOnly={busy} onChange={event => update(event.target.value, event.target.selectionStart)}
        onPaste={event => {
          if (!media || textOnly || busy || full) return
          const files = Array.from(event.clipboardData.files)
          if (files.length) {
            event.preventDefault()
            const accepted = files.filter(file => file.size <= MESSAGING_ATTACHMENT_LIMIT)
            if (!accepted.length) report('单个附件最大 20 MB')
            else media.paste(accepted.slice(0, MESSAGING_ATTACHMENT_COUNT - draft.attachments.length))
          }
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229 || busy) return
          if (event.key === 'Enter' && event.repeat && !event.shiftKey) { event.preventDefault(); return }
          if (pop && event.key === 'Escape') { event.preventDefault(); setPop(undefined); return }
          if (pop === 'mention' && peopleMatched.length) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              if (mentionable.length) setMention(previous => ({ ...previous,
                index: moveMention(highlighted ? mentionable.indexOf(highlighted) : 0, mentionable.length, event.key) }))
              return
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              if (highlighted) selectMention(highlighted)
              return
            }
          }
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            if (valid && !props.confirmSend) { setPop(undefined); send() }
          }
        }} />
      <div className="im-composer-tools" role="group" aria-label="消息工具">
        <IconButton icon="smile" label="表情" aria-expanded={pop === 'emoji'} disabled={busy}
          onClick={() => setPop(pop === 'emoji' ? undefined : 'emoji')} />
        {group && <IconButton icon="at" label="提及群成员" aria-expanded={pop === 'mention'} disabled={busy} onClick={showMention} />}
        {media && !textOnly && <><IconButton icon="scissors" label="截图与录屏" className="im-capture-tools"
          disabled={busy || full} aria-expanded={pop === 'capture'} onClick={() => setPop(pop === 'capture' ? undefined : 'capture')}>
          <MessagingIcon name="down" />
        </IconButton>
        <IconButton icon="clip" label={full ? '最多添加 4 个附件' : '添加图片或文件'} disabled={busy || full} onClick={media.choose} /></>}
        {props.confirmSend
          ? <button type="button" className="im-confirm-send" disabled={!valid} onClick={event => {
              if (event.isTrusted) { setPop(undefined); props.confirmSend?.() }
            }}>确认发送</button>
          : <IconButton icon="arrow" label="发送消息" className="im-send" disabled={!valid} onClick={() => { setPop(undefined); send() }} />}
      </div>
    </div>
    {pop === 'emoji' && (!media || textOnly ? <div className="im-popover im-emojis" aria-label="表情">
      <div className="im-sticker-scroll"><EmojiChoices select={item => insert(item)} disabled={busy} /></div>
    </div> : <StickerPicker busy={busy} insertEmoji={item => insert(item)} report={report}
      dismiss={() => setPop(undefined)} library={{ ...media.stickers, send: image => { setPop(undefined); media.stickers.send(image) } }} />)}
    {media && pop === 'capture' && <div className="im-popover im-capture-menu" aria-label="截图与录屏">
      <button type="button" onClick={() => { setPop(undefined); media.capture(false) }}><MessagingIcon name="scissors" />截图</button>
      <button type="button" onClick={() => { setPop(undefined); media.capture(true) }}><MessagingIcon name="recording" />录屏</button>
    </div>}
    {pop === 'mention' && <div className="im-popover im-mentions" aria-label="提及群成员">
      {peopleMatched.length ? peopleMatched.map(person =>
        <PersonRow key={person.id} person={person} selected={person === highlighted} disabled={person.groupMentionEnabled === false}
          detail={person.groupMentionEnabled === false ? '已关闭 @' : undefined} onClick={() => selectMention(person)} />
      ) : <span className="im-quiet">没有匹配的群成员</span>}
    </div>}
  </div>
}
