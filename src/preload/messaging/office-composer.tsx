import React, { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { memberName, mentions } from '../../../packages/digital-efund/tools/address.mjs'
import type { Identity } from '../../../packages/digital-efund/src/identity'
import { officeMentionAt } from '../../shared/chat-behavior'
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
  const aliases = new Map(agents.map(person => [person.id,
    person.owner + (person.mine ? ' 自己 我 我的分身 我的数字分身 自己的数字分身' : '')]))
  const address = mentions(draft.text, agents)
  const hint = error || status?.error
  return <>
    {hint && <div className="im-office-hint" role="status">{hint}</div>}
    <Composer group textOnly draft={draft} people={people} maxLength={7600} report={report} mentionToken={officeMentionAt}
      mentionAliases={person => aliases.get(person.id) ?? ''}
      placeholder={!inVenue ? '进入场景后即可发消息' : !status ? '正在连接场景成员…' : !ready ? '这里暂时没有可联系的分身' : undefined}
      busy={!ready || !inVenue || status?.phase === 'busy'}
      sendDisabled={!address.body.trim() || !!(address.error && /[@＠]\s*$/.test(draft.text))}
      change={patch => {
        if (!ready || !inVenue) return
        const next = { ...draft, ...patch }
        setDraft(next)
        report('')
        edit(session, status.version, next.text, false)
      }}
      send={() => {
        if (!ready || !inVenue || status.phase !== 'ready') return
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
    visible: () => element.isConnected && !!element.clientWidth && !!element.clientHeight,
    render(view: View) {
      element.dataset.dark = String(view.dark)
      root.render(<GroupInput key={view.session + '/' + (view.status?.version ?? '')} view={view} edit={edit} />)
    },
    dispose() { root.unmount(); element.remove() },
  }
}
