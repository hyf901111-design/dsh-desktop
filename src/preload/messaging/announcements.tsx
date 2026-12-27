import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { talkLabels, talkTime, unreadTalks, type TalkAnnouncement, type TalkReceipt } from '../../shared/theater-talks'
import { timeLabel } from './components'

export function AnnouncementIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="im-icon">
      <path d="M17.7 2.8a1.5 1.5 0 0 0-1.55.06L9.3 7.1H5a3 3 0 0 0-3 3v2.8a3 3 0 0 0 3 3h.8l1.53 4.6a1.5 1.5 0 0 0 1.42 1.03h1.15a1.5 1.5 0 0 0 1.42-1.98l-1.06-3.08 5.9 3.67a1.5 1.5 0 0 0 2.3-1.27V4.13a1.5 1.5 0 0 0-.76-1.33ZM20 8a3.65 3.65 0 0 1 0 7Z" />
    </svg>
  )
}

export function AnnouncementRow({ talks }: { talks: TalkAnnouncement[] }) {
  const latest = talks[0]
  if (!latest) return null
  const count = unreadTalks(talks)
  const prefix = latest.kind === 'reserve' || latest.kind === 'publish' ? '方达剧院' : talkLabels[latest.kind]
  return (
    <span className="im-session-content">
      <span className="im-session-avatar" aria-hidden="true">
        <span className="im-avatar im-announcement-icon">
          <AnnouncementIcon />
        </span>
        {count > 0 && <span className="im-session-unread">{count > 99 ? '99+' : count}</span>}
      </span>
      <span className="im-session-text">
        <span className="im-assistant-name">
          <strong>公告</strong>
          <span className="im-system-tag">系统</span>
        </span>
        <small>
          {prefix} · {latest.title}
        </small>
      </span>
      <span className="im-session-meta">
        <time>{timeLabel(latest.updatedAt * 1000)}</time>
      </span>
    </span>
  )
}

export function AnnouncementFeed({
  talks,
  target,
  onRead,
}: {
  talks: TalkAnnouncement[]
  target?: { id?: number }
  onRead(items: TalkReceipt[]): Promise<void>
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const newest = talks[0]
  const unread = talks.filter((item) => item.unread).map(({ id, revision }) => ({ id, revision }))
  const signature = unread.map((item) => item.id + '/' + item.revision).join(',')
  const selected = useRef<typeof target>()
  const atEnd = useRef(true)
  useLayoutEffect(() => {
    const list = scroll.current
    if (!list) return
    const destination =
      target?.id && target !== selected.current
        ? list.querySelector<HTMLElement>(`[data-announcement="${target.id}"]`)
        : null
    if (destination) {
      list.scrollTop = destination.offsetTop - (list.clientHeight - destination.offsetHeight) / 2
    } else if (selected.current !== target || atEnd.current) {
      list.scrollTop = list.scrollHeight
    }
    selected.current = target
  }, [target, newest?.id, newest?.revision])
  useEffect(() => {
    if (!signature || !scroll.current) return
    const doc = scroll.current.ownerDocument
    const win = doc.defaultView!
    let busy = false
    const acknowledge = () => {
      if (busy || doc.hidden || !doc.hasFocus()) return
      busy = true
      void onRead(unread).finally(() => {
        busy = false
      })
    }
    acknowledge()
    win.addEventListener('focus', acknowledge)
    doc.addEventListener('visibilitychange', acknowledge)
    return () => {
      win.removeEventListener('focus', acknowledge)
      doc.removeEventListener('visibilitychange', acknowledge)
    }
  }, [signature, target])
  return (
    <div
      ref={scroll}
      className="im-announcements"
      role="log"
      aria-label="公告记录"
      onScroll={(event) => {
        const list = event.currentTarget
        atEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48
      }}
    >
      {talks
        .slice()
        .reverse()
        .map((talk) => (
          <article
            key={talk.id}
            data-announcement={talk.id}
            data-cancelled={talk.kind === 'withdraw'}
            data-target={talk.id === target?.id}
          >
            <time>{timeLabel(talk.updatedAt * 1000, true)}</time>
            <div className="im-talk">
              <div className="im-talk-source">
                <AnnouncementIcon />
                <span>方达剧院</span>
                <span>{talkLabels[talk.kind]}</span>
              </div>
              <h3>{talk.title}</h3>
              <div className="im-talk-time">
                {talkTime(talk)} <span>北京时间</span>
              </div>
              <div className="im-talk-speaker">主讲人　{talk.speaker}</div>
              <div className="im-talk-org">{talk.organization}</div>
            </div>
          </article>
        ))}
    </div>
  )
}
