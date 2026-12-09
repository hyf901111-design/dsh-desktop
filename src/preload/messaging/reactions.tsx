import React, { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { MESSAGING_REACTION_BATCH, type MessagingMessage, type MessagingReaction, type MessagingRequests } from '../../shared/messaging'
import { messagingEmojiNames } from '../../shared/messaging-emoji'
import { EmojiChoices } from './emoji-choices'

export type MessageReactionApi = {
  list: (messageIds: string[]) => Promise<MessagingRequests['list-reactions'][1]>
  set: (messageId: string, emoji: string, active: boolean) => Promise<MessagingRequests['set-reaction'][1]>
}

export function useMessageReactions(api: MessageReactionApi | undefined, messages: MessagingMessage[], visible: boolean,
  accountId: string | undefined, view: RefObject<HTMLDivElement | null>, report: ((error: string) => void) | undefined) {
  const [rows, setRows] = useState<Map<string, MessagingReaction[]>>(new Map())
  const [recent, setRecent] = useState<string[]>([])
  const [inView, setInView] = useState<string[]>([])
  const pending = useRef(new Set<string>())
  const revision = useRef(0)
  const eligible = messages.filter(message => message.status === 'sent' && !message.recalled).map(message => message.id)
  const eligibleKey = eligible.join(',')
  const visibleTargets = inView.length ? eligible.filter(id => inView.includes(id)) : eligible
  const targets = visibleTargets.slice(-MESSAGING_REACTION_BATCH).join(',')
  useEffect(() => {
    const scroller = view.current
    if (!api || !visible || !scroller) return
    const ids = new Set(eligibleKey.split(','))
    const near = new Set<string>()
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.messageId!
        if (entry.isIntersecting) near.add(id)
        else near.delete(id)
      }
      setInView([...near])
    }, { root: scroller, rootMargin: '180px 0px' })
    for (const node of scroller.querySelectorAll<HTMLElement>('[data-message-id]')) {
      if (node.dataset.messageId && ids.has(node.dataset.messageId)) observer.observe(node)
    }
    return () => observer.disconnect()
  }, [api, eligibleKey, view, visible])
  useEffect(() => {
    if (!api || !visible) return
    let cancelled = false
    let loading = false
    const refresh = async () => {
      if (loading || pending.current.size) return
      loading = true
      const started = revision.current
      try {
        const result = await api.list(targets ? targets.split(',') : [])
        if (cancelled || started !== revision.current) return
        setRows(previous => {
          const next = new Map(previous)
          for (const state of result.messages) next.set(state.id, state.reactions)
          return next
        })
        setRecent(result.recent)
      } catch {
        // The last received state remains available during a reconnect.
      } finally { loading = false }
    }
    const initial = window.setTimeout(() => void refresh(), 120)
    const timer = window.setInterval(() => { if (document.hasFocus()) void refresh() }, 5000)
    return () => { cancelled = true; window.clearTimeout(initial); window.clearInterval(timer) }
  }, [api, targets, visible])

  const toggle = async (id: string, emoji: string) => {
    if (!api || pending.current.has(id)) return
    const active = !rows.get(id)?.some(item => item.emoji === emoji && item.userId === accountId)
    pending.current.add(id)
    revision.current++
    try {
      const state = await api.set(id, emoji, active)
      setRows(previous => new Map(previous).set(id, state.reactions))
      setRecent(state.recent)
    } catch (error) {
      report?.(error instanceof Error ? error.message : '暂时无法添加表情回应。')
    } finally { pending.current.delete(id) }
  }
  return { rows, recent, toggle }
}

export function ReactionChips({ reactions, accountId, toggle }: {
  reactions: MessagingReaction[]; accountId?: string; toggle?: (emoji: string) => void
}) {
  const grouped = new Map<string, MessagingReaction[]>()
  for (const item of reactions) {
    const group = grouped.get(item.emoji) ?? []
    group.push(item)
    grouped.set(item.emoji, group)
  }
  return <div className="im-reaction-chips" role="group" aria-label="表情回应">
    {[...grouped].map(([emoji, members]) => {
      const mine = members.some(item => item.userId === accountId)
      const names = members.map(member => member.name)
      const label = `${messagingEmojiNames.get(emoji) ?? emoji} · ${names.join('、')}`
      const caption = names.length > 2 ? `${names.slice(0, 2).join('、')} +${names.length - 2}` : names.join('、')
      return <button key={emoji} type="button" className="im-reaction-chip"
        aria-label={label} title={label} aria-pressed={mine} disabled={!toggle} onClick={() => toggle?.(emoji)}>
        <span aria-hidden="true">{emoji}</span><span>{caption}</span>
      </button>
    })}
  </div>
}

export function MessageReactionPicker({ anchor, recent, dismiss, select }: {
  anchor: HTMLButtonElement; recent: string[]; dismiss: () => void; select: (emoji: string) => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const host = anchor.closest('.im-workspace')
  const doc = anchor.ownerDocument
  const win = doc.defaultView
  useLayoutEffect(() => {
    const body = panel.current
    if (!body || !host || !win) return
    const move = () => {
      const button = anchor.getBoundingClientRect()
      const bounds = host.getBoundingClientRect()
      if (button.bottom < bounds.top || button.top > bounds.bottom) { dismiss(); return }
      const above = button.top - bounds.top - 14
      const below = bounds.bottom - button.bottom - 14
      const opensUp = above >= 240 || above > below
      const width = Math.min(328, bounds.width - 16)
      body.style.width = `${width}px`
      body.style.maxHeight = `${Math.max(100, Math.min(352, opensUp ? above : below))}px`
      body.style.left = `${Math.max(8, Math.min(button.left - bounds.left, bounds.width - width - 8))}px`
      body.style.top = `${(opensUp ? button.top - 6 : button.bottom + 6) - bounds.top}px`
      body.dataset.up = String(opensUp)
    }
    move()
    body.focus({ preventScroll: true })
    const outside = (event: PointerEvent) => {
      const path = event.composedPath()
      if (!path.includes(body) && !path.includes(anchor)) dismiss()
    }
    const scroll = (event: Event) => { if (!event.composedPath().includes(body)) move() }
    doc.addEventListener('pointerdown', outside, true)
    doc.addEventListener('scroll', scroll, true)
    win.addEventListener('resize', move)
    return () => {
      doc.removeEventListener('pointerdown', outside, true)
      doc.removeEventListener('scroll', scroll, true)
      win.removeEventListener('resize', move)
    }
  }, [anchor, dismiss, doc, host, win])
  if (!host) return null
  return createPortal(<div ref={panel} className="im-reaction-picker" role="dialog" aria-label="表情回应" tabIndex={-1}
    onKeyDown={event => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      dismiss()
      anchor.focus({ preventScroll: true })
    }}>
    <EmojiChoices select={select} recent={recent} />
  </div>, host)
}
