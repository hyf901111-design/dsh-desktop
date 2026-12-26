import React, { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { memberName, mentions } from '../../../packages/digital-efund/tools/address.mjs'
import type { Identity } from '../../../packages/digital-efund/src/identity'
import type { GroupStatus } from '../../shared/digital-office'
import type { MessagingDraft } from '../../shared/messaging'
import { Composer } from './composer'

type View = {
  session: string
  text: string
  dark: boolean
  agents: Identity[]
  status?: GroupStatus
  inVenue: boolean
}
type Edit = (session: string, version: string, text: string, submit: boolean) => void

function GroupInput({ view, edit }: { view: View; edit: Edit }) {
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
  const reviewing = status?.phase === 'review'
  const address = mentions(draft.text, agents)
  const hint = error || status?.error || (reviewing ? '请在场景中确认发送，或在这里修改消息' : '')
  return <>
    {hint && <div className="im-office-hint" role="status">{hint}</div>}
    <Composer group textOnly draft={draft} people={people} maxLength={7600} report={report}
      placeholder={!inVenue ? '进入场景后即可发消息' : !ready ? '正在连接场景成员…' : undefined}
      busy={!ready || !inVenue || status?.phase === 'busy'}
      sendDisabled={reviewing || !address.body.trim() || !!(address.error && /[@＠]\s*$/.test(draft.text))}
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
export function mountOfficeComposer(panel: HTMLElement, edit: Edit) {
  const element = panel.ownerDocument.createElement('div')
  element.className = 'im-workspace im-office-composer'
  panel.append(element)
  const root = createRoot(element)
  return {
    render(view: View) {
      element.dataset.dark = String(view.dark)
      root.render(<GroupInput key={view.session + '/' + (view.status?.version ?? '')} view={view} edit={edit} />)
    },
    dispose() { root.unmount(); element.remove() },
  }
}
