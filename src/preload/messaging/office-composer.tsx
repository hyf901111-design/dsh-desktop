import React, { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { memberName, mentions } from '../../../packages/digital-efund/tools/address.mjs'
import type { Identity } from '../../../packages/digital-efund/src/identity'
import { officeMentionAt } from '../../shared/chat-behavior'
import type { GroupReview, GroupStatus } from '../../shared/digital-office'
import type { MessagingDraft } from '../../shared/messaging'
import { Composer } from './composer'

type View = {
  session: string
  text: string
  dark: boolean
  agents: Identity[]
  status?: GroupStatus
  review?: GroupReview
  inVenue: boolean
}
type Edit = (session: string, version: string, text: string, submit: boolean) => void
type Confirm = (review: GroupReview) => void

function GroupInput({ view, edit, confirm }: { view: View; edit: Edit; confirm: Confirm }) {
  const { session, text, agents, status, inVenue } = view
  const [draft, setDraft] = useState<MessagingDraft>({ conversationId: session, text, attachments: [], mentions: [] })
  const [error, report] = useState('')
  useLayoutEffect(() => {
    setDraft(saved => saved.text === text ? saved : { ...saved, text, mentions: [] })
    report('')
  }, [text])
  const people = agents.map(person => ({
    id: person.id, name: memberName(person, agents), assistantOwnerId: person.id,
    assistantCharacter: person.character, appearance: person.appearance,
  }))
  const ready = !!status && agents.some(person => person.mine)
  const aliases = new Map(agents.map(person => [person.id,
    person.owner + (person.mine ? ' 自己 我 我的分身 我的数字分身 自己的数字分身' : '')]))
  const reviewing = status?.phase === 'review'
  const address = mentions(draft.text, agents)
  const review = reviewing && view.review?.text === draft.text.trim() ? view.review : undefined
  const hint = error || status?.error || (review
    ? '请' + review.name + '回应。对方可见消息，使用你的模型额度。'
    : reviewing ? '请在场景中核对任务安排' : '')
  return <>
    {hint && <div className="im-office-hint" role="status">{hint}</div>}
    <Composer group textOnly draft={draft} people={people} maxLength={7600} report={report} mentionToken={officeMentionAt}
      mentionAliases={person => aliases.get(person.id) ?? ''}
      placeholder={!inVenue ? '进入场景后即可发消息' : !status ? '正在连接场景成员…' : !ready ? '这里暂时没有可联系的分身' : undefined}
      busy={!ready || !inVenue || status?.phase === 'busy'}
      sendDisabled={(reviewing && !review) || !address.body.trim() || !!(address.error && /[@＠]\s*$/.test(draft.text))}
      confirmSend={review ? () => confirm(review) : undefined}
      change={patch => {
        if (!ready || !inVenue) return
        const next = { ...draft, ...patch }
        setDraft(next)
        report('')
        edit(session, status.version, next.text, false)
      }}
      send={() => {
        if (!ready || !inVenue || reviewing) return
        if (address.error) return report(address.error)
        edit(session, status.version, draft.text, true)
      }} />
  </>
}

// The transcript iframe stays read-only. Only the client mounts the existing
// group composer and gives it the roster for the current room.
export function mountOfficeComposer(panel: HTMLElement, edit: Edit, confirm: Confirm, hidden: () => void) {
  const element = panel.ownerDocument.createElement('div')
  element.className = 'im-workspace im-office-composer'
  panel.append(element)
  const root = createRoot(element)
  const resize = new ResizeObserver(() => {
    if (!element.clientWidth || !element.clientHeight) hidden()
  })
  resize.observe(element)
  return {
    visible: () => element.isConnected && !!element.clientWidth && !!element.clientHeight,
    render(view: View) {
      element.dataset.dark = String(view.dark)
      root.render(<GroupInput key={view.session + '/' + (view.status?.version ?? '')} view={view} edit={edit} confirm={confirm} />)
    },
    dispose() { resize.disconnect(); root.unmount(); element.remove() },
  }
}
