import React, { Fragment, useLayoutEffect, useRef, type MouseEvent, type UIEvent } from 'react'
import type { MessagingAttachment, MessagingMessage, MessagingPerson } from '../../shared/messaging'
import { AttachmentCard, Avatar, IconButton, summary, timeLabel, type ReadAttachment } from './components'
import { MessagingIcon, type IconName } from './icons'

export type MessageAction = 'reply' | 'copy' | 'forward' | 'retry' | 'remove'
export function messageActions(message: MessagingMessage): { action: MessageAction; icon: IconName; label: string }[] {
  return [
    { action: 'reply', icon: 'reply', label: '回复' },
    ...(message.text ? [{ action: 'copy', icon: 'copy', label: '复制文字' } as const] : []),
    ...(message.status === 'sent' ? [{ action: 'forward', icon: 'forward', label: '转发' } as const] : []),
    ...(message.status === 'failed' ? [{ action: 'retry', icon: 'forward', label: '重新发送' } as const] : []),
    { action: 'remove', icon: 'trash', label: '删除本地消息' },
  ]
}

function timeSeparator(message: MessagingMessage, earlier?: MessagingMessage) {
  return !earlier || message.createdAt - earlier.createdAt >= 5 * 60 * 1000 ||
    new Date(earlier.createdAt).toDateString() !== new Date(message.createdAt).toDateString()
}

function RenderText({ message, people }: { message: MessagingMessage; people: MessagingPerson[] }) {
  const names = people.filter(person => message.mentions.includes(person.id)).map(person => `@${person.name}`)
  if (!names.length) return message.text
  names.sort((left, right) => right.length - left.length)
  const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pieces = message.text.split(new RegExp(`(${names.map(escape).join('|')})`, 'gu'))
  return pieces.map((part, index) => names.includes(part)
    ? <span key={index} className="im-mentioned">{part}</span> : <Fragment key={index}>{part}</Fragment>)
}

export function Messages({ messages, accountId, conversationId, people, canLoadEarlier, loadingEarlier,
  selectedMenu, load, preview, menu, perform, earlier }: {
  messages: MessagingMessage[]; accountId?: string; conversationId: string; people: MessagingPerson[];
  canLoadEarlier: boolean; loadingEarlier: boolean; selectedMenu?: string; load: ReadAttachment;
  preview: (file: MessagingAttachment) => void; menu: (message: MessagingMessage, event: MouseEvent<HTMLElement>) => void;
  perform: (message: MessagingMessage, action: MessageAction) => void; earlier: () => void
}) {
  const view = useRef<HTMLDivElement>(null)
  const previous = useRef({ conversationId: '', first: '', last: '', height: 0, top: 0 })
  const byId = new Map(messages.map(message => [message.id, message]))
  const first = messages[0]?.id ?? ''
  const lastMessage = messages.at(-1)
  const last = lastMessage?.id ?? ''

  useLayoutEffect(() => {
    const port = view.current
    if (!port) return
    const old = previous.current
    const nearEnd = old.height - old.top - port.clientHeight < 120
    if (old.conversationId !== conversationId || (old.last !== last && (nearEnd || lastMessage?.senderId === accountId))) {
      port.scrollTop = port.scrollHeight
    } else if (old.first && old.first !== first && old.last === last && messages.some(message => message.id === old.first)) {
      port.scrollTop = old.top + port.scrollHeight - old.height
    }
    previous.current = { conversationId, first, last, height: port.scrollHeight, top: port.scrollTop }
  }, [accountId, conversationId, first, last, lastMessage?.senderId, messages])

  function onScroll(event: UIEvent<HTMLDivElement>) {
    previous.current.top = event.currentTarget.scrollTop
    previous.current.height = event.currentTarget.scrollHeight
  }

  return <div className="im-messages-scroller" ref={view} onScroll={onScroll} role="region" aria-label="消息记录" tabIndex={0}>
    <div className="im-reading">
      {canLoadEarlier && <button type="button" className="im-more-messages" onClick={earlier} disabled={loadingEarlier}>
        {loadingEarlier ? '正在加载…' : '查看更早的消息'}
      </button>}
      {!messages.length && <div className="im-message-empty">发一条消息，开始对话</div>}
      {messages.map((message, index) => {
        const mine = message.senderId === accountId
        const quote = message.replyTo ? byId.get(message.replyTo) : undefined
        return <Fragment key={message.id}>
          {timeSeparator(message, messages[index - 1]) && <time className="im-time-divider" dateTime={new Date(message.createdAt).toISOString()}>
            {timeLabel(message.createdAt, true)}
          </time>}
          <article className="im-message" data-mine={mine} data-message-id={message.id} data-menu={selectedMenu === message.id}
            onContextMenu={event => {
              if (event.currentTarget.ownerDocument.getSelection()?.toString()) return
              event.preventDefault()
              menu(message, event)
            }}>
            <Avatar name={message.senderName} self={mine} />
            <div className="im-message-body">
              {!mine && <span className="im-sender">{message.senderName}</span>}
              <div className="im-bubble-stack">
                {message.attachments.map(file => <AttachmentCard key={file.id} attachment={file} load={load} open={() => preview(file)} />)}
                {(message.text || message.replyTo) && <div className="im-bubble">
                  {message.replyTo && <div className="im-quote">{quote ? `${quote.senderName} · ${summary(quote)}` : '引用消息'}</div>}
                  {message.text && <RenderText message={message} people={people} />}
                </div>}
                {mine && message.status !== 'sent' && <div className="im-message-status" data-failed={message.status === 'failed'}>
                  {message.status === 'queued' ? '发送中…' : <button type="button" onClick={() => perform(message, 'retry')}>发送失败 · 重试</button>}
                </div>}
                <div className="im-hover-actions" aria-label="消息操作">
                  <IconButton icon="reply" label="回复" onClick={() => perform(message, 'reply')} />
                  {message.text && <IconButton icon="copy" label="复制文字" onClick={() => perform(message, 'copy')} />}
                  {message.status === 'sent' && <IconButton icon="forward" label="转发" onClick={() => perform(message, 'forward')} />}
                  <IconButton icon="more" label="更多消息操作" aria-expanded={selectedMenu === message.id} onClick={event => menu(message, event)} />
                </div>
              </div>
            </div>
          </article>
        </Fragment>
      })}
    </div>
  </div>
}

export function ConversationFiles({ messages, load, preview, save, earlier, canLoadEarlier }: {
  messages: MessagingMessage[]; load: ReadAttachment; preview: (file: MessagingAttachment) => void; save: (file: MessagingAttachment) => void;
  earlier: () => void; canLoadEarlier: boolean
}) {
  const entries = [...messages].reverse().flatMap(message => message.attachments.map(attachment => ({ message, attachment })))
  return <div className="im-files-scroller">
    <section className="im-reading im-files" aria-label="会话文件">
      <div className="im-files-header"><span>文件名</span><span>发送人</span><span>发送时间</span><span /></div>
      {entries.map(({ message, attachment }) => <div key={`${message.id}:${attachment.id}`} className="im-file-row">
        <AttachmentCard attachment={attachment} load={load} thumbnail={false} open={() => preview(attachment)} />
        <span className="im-file-sender">{message.senderName}</span>
        <time dateTime={new Date(message.createdAt).toISOString()}>{timeLabel(message.createdAt, true)}</time>
        <IconButton icon="download" label={`保存 ${attachment.name}`} onClick={() => save(attachment)} />
      </div>)}
      {!entries.length && <div className="im-files-empty"><MessagingIcon name="document" /><span>暂无共享文件</span></div>}
      {canLoadEarlier && <button type="button" className="im-more-messages" onClick={earlier}>查看更多文件</button>}
    </section>
  </div>
}
