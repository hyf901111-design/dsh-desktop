import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { KNOWLEDGE_FILE_DRAG_TYPE, readKnowledgeDrag } from '../../shared/knowledge-drag'
import { MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT, MESSAGING_TEXT_LIMIT, type MessagingAttachment, type MessagingDraft, type MessagingMessage, type MessagingPerson } from '../../shared/messaging'
import { AttachmentCard, IconButton, imageMime, PersonRow, summary, type ReadAttachment } from './components'
import { MessagingIcon } from './icons'

const emoji = ['😀', '😊', '😂', '👍', '🙏', '🎉', '❤️', '👏', '🙌', '👌', '🤔', '👀', '💪', '✨', '✅', '🚀', '📌', '💡', '👋', '🙇']
const popovers = ['emoji', 'capture', 'mention'] as const
type Popover = typeof popovers[number]

export function Composer({ draft, people, group, busy, reply, change, send, choose, attach, attachKnowledge, paste, remove, preview, annotate, copyImage, capture, load, report }: {
  draft: MessagingDraft
  people: MessagingPerson[]
  group: boolean
  busy: boolean
  reply?: MessagingMessage
  change: (update: Partial<MessagingDraft>) => void
  send: () => void
  choose: () => void
  attach: (files: File[]) => void
  attachKnowledge: (fileId: string) => void
  paste: (files: File[]) => void
  remove: (id: string) => void
  preview: (file: MessagingAttachment) => void
  annotate: (file: MessagingAttachment) => void
  copyImage: (file: MessagingAttachment) => void
  capture: (recording: boolean) => void
  load: ReadAttachment
  report: (message: string) => void
}) {
  const text = useRef<HTMLTextAreaElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const cursor = useRef<number | undefined>(undefined)
  const [pop, setPop] = useState<Popover>()
  const [mention, setMention] = useState({ from: 0, to: 0, query: '', index: 0 })
  const [drag, setDrag] = useState(false)
  const peopleMatched = people.filter(person => person.name.toLowerCase().includes(mention.query.toLowerCase()))
  const full = draft.attachments.length >= MESSAGING_ATTACHMENT_COUNT
  const dropEnabled = !busy && !full

  useEffect(() => {
    if (!drag) return
    const doc = root.current?.ownerDocument
    const end = () => setDrag(false)
    doc?.addEventListener('dragend', end)
    return () => doc?.removeEventListener('dragend', end)
  }, [drag])
  const valid = !busy && (draft.text.trim().length > 0 || draft.attachments.length > 0)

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
    doc.addEventListener('pointerdown', dismiss, true)
    return () => doc.removeEventListener('pointerdown', dismiss, true)
  }, [pop])

  function update(value: string, index: number) {
    const mentions = draft.mentions.filter(id => {
      const person = people.find(entry => entry.id === id)
      return person && value.includes(`@${person.name}`)
    })
    change({ text: value, mentions })
    const token = group ? /(?:^|\s|[，。！？；：、])@([^\s@，。！？；：、]*)$/u.exec(value.slice(0, index)) : null
    const query = token?.[1]
    if (query !== undefined) {
      setMention({ from: index - 1 - query.length, to: index, query, index: 0 })
      setPop('mention')
    } else if (pop === 'mention') setPop(undefined)
  }

  function insert(value: string, from = text.current?.selectionStart ?? draft.text.length, to = text.current?.selectionEnd ?? from, id?: string) {
    const next = draft.text.slice(0, from) + value + draft.text.slice(to)
    if (next.length > MESSAGING_TEXT_LIMIT) { report('消息已达到字数上限'); return }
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
    if (next.length > MESSAGING_TEXT_LIMIT) return
    cursor.current = caret + leading.length + 1
    change({ text: next })
    setMention({ from: caret + leading.length, to: cursor.current, query: '', index: 0 })
    setPop('mention')
  }

  const selectMention = (person: MessagingPerson) => insert(`@${person.name} `, mention.from, mention.to, person.id)
  return <div className="im-composer" ref={root} data-drop={drag && dropEnabled}
    onDragOver={event => {
      const { types } = event.dataTransfer
      if (!types.includes('Files') && !types.includes(KNOWLEDGE_FILE_DRAG_TYPE)) return
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = dropEnabled ? 'copy' : 'none'
      setDrag(dropEnabled)
    }}
    onDragLeave={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrag(false)
    }}
    onDrop={event => {
      const transfer = event.dataTransfer
      const knowledge = transfer.types.includes(KNOWLEDGE_FILE_DRAG_TYPE)
      if (!knowledge && !transfer.types.includes('Files')) return
      event.preventDefault()
      event.stopPropagation()
      setDrag(false)
      if (!dropEnabled) return
      if (knowledge) {
        const file = readKnowledgeDrag(transfer)
        if (file) attachKnowledge(file.id)
        else report('无法读取拖入的知识库文件')
      } else if (transfer.files.length) {
        attach(Array.from(transfer.files))
      }
    }}>
    {drag && dropEnabled && <div className="im-drop-hint" aria-hidden="true">
      <MessagingIcon name="clip" /> 松开鼠标添加附件
    </div>}
    {!!draft.replyTo && <div className="im-reply-draft">
      <MessagingIcon name="reply" />
      <span>{reply ? `回复 ${reply.senderName} · ${summary(reply)}` : '回复消息'}</span>
      <IconButton icon="close" label="取消引用" onClick={() => change({ replyTo: undefined })} disabled={busy} />
    </div>}
    {!!draft.attachments.length && <div className="im-draft-files" aria-label="待发送附件">
      {draft.attachments.map(file => <div key={file.id} className="im-draft-file">
        <AttachmentCard attachment={file} load={load} compact open={() => preview(file)} />
        {imageMime.test(file.mime) && <div className="im-draft-image-tools" aria-label="草稿图片操作">
          <IconButton icon="zoom" label="查看图片" onClick={() => preview(file)} disabled={busy} />
          <IconButton icon="copy" label="复制图片" onClick={() => copyImage(file)} disabled={busy} />
          <IconButton icon="edit" label="标注图片" onClick={() => annotate(file)} disabled={busy} />
        </div>}
        <IconButton icon="close" label={`移除 ${file.name}`} onClick={() => remove(file.id)} disabled={busy} />
      </div>)}
    </div>}
    <div className="im-composer-line">
      <textarea ref={text} rows={1} maxLength={MESSAGING_TEXT_LIMIT} aria-label="输入消息" placeholder="输入消息…"
        value={draft.text} readOnly={busy} onChange={event => update(event.target.value, event.target.selectionStart)}
        onPaste={event => {
          if (busy || full) return
          const files = Array.from(event.clipboardData.files)
          if (files.length) {
            event.preventDefault()
            const accepted = files.filter(file => file.size <= MESSAGING_ATTACHMENT_LIMIT)
            if (!accepted.length) report('单个附件最大 20 MB')
            else paste(accepted.slice(0, MESSAGING_ATTACHMENT_COUNT - draft.attachments.length))
          }
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (pop && event.key === 'Escape') { event.preventDefault(); setPop(undefined); return }
          if (pop === 'mention' && peopleMatched.length) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setMention(previous => ({ ...previous, index: (previous.index + (event.key === 'ArrowUp' ? peopleMatched.length - 1 : 1)) % peopleMatched.length }))
              return
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              const person = peopleMatched[mention.index] ?? peopleMatched[0]
              if (person) selectMention(person)
              return
            }
          }
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            if (valid) { setPop(undefined); send() }
          }
        }} />
      <div className="im-composer-tools" role="group" aria-label="消息工具">
        <IconButton icon="smile" label="表情" aria-expanded={pop === 'emoji'} disabled={busy}
          onClick={() => setPop(pop === 'emoji' ? undefined : 'emoji')} />
        {group && <IconButton icon="at" label="提及群成员" aria-expanded={pop === 'mention'} disabled={busy} onClick={showMention} />}
        <IconButton icon="scissors" label="截图与录屏" className="im-capture-tools"
          disabled={busy || full} aria-expanded={pop === 'capture'} onClick={() => setPop(pop === 'capture' ? undefined : 'capture')}>
          <MessagingIcon name="down" />
        </IconButton>
        <IconButton icon="clip" label={full ? '最多添加 4 个附件' : '添加图片或文件'} disabled={busy || full} onClick={choose} />
        <IconButton icon="arrow" label="发送消息" className="im-send" disabled={!valid} onClick={() => { setPop(undefined); send() }} />
      </div>
    </div>
    {pop === 'emoji' && <div className="im-popover im-emojis" aria-label="表情">
      {emoji.map(item => <button key={item} type="button" aria-label={item} onClick={() => insert(item)}>{item}</button>)}
    </div>}
    {pop === 'capture' && <div className="im-popover im-capture-menu" aria-label="截图与录屏">
      <button type="button" onClick={() => { setPop(undefined); capture(false) }}><MessagingIcon name="scissors" />截图</button>
      <button type="button" onClick={() => { setPop(undefined); capture(true) }}><MessagingIcon name="recording" />录屏</button>
    </div>}
    {pop === 'mention' && <div className="im-popover im-mentions" aria-label="提及群成员">
      {peopleMatched.length ? peopleMatched.map((person, index) =>
        <PersonRow key={person.id} person={person} selected={index === mention.index} onClick={() => selectMention(person)} />
      ) : <span className="im-quiet">没有匹配的群成员</span>}
    </div>}
  </div>
}
