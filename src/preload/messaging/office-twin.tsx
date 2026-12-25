import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MESSAGING_ATHENA } from '../../shared/messaging'
import type { OfficeSettings } from '../app-factory/digital-office'
import type { TwinSource } from '../explore-twin'
import { AssistantSettings } from './assistant-settings'
import { DigitalAvatar } from './digital-avatar'

// The button and the editor both live in the trusted client. The office
// document never sees the profile, its permissions, or the settings bridge.
function OfficeTwin({ doc, source, accountId, dark, current, saved }: {
  doc: Document; source: TwinSource; accountId: string; dark: boolean; current: () => boolean; saved: () => void
}) {
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const trigger = useRef<HTMLButtonElement>(null)
  const [editing, setEditing] = useState(false)
  const authorized = current() && snapshot?.accountId === accountId && !!snapshot.assistant
  useEffect(() => { if (!authorized) setEditing(false) }, [authorized])
  if (!authorized || !snapshot?.assistant) return null
  const person = { id: accountId, ...snapshot.assistant }
  function dismiss() {
    setEditing(false)
    doc.defaultView?.requestAnimationFrame(() => {
      if (current() && doc.activeElement === doc.body) trigger.current?.focus({ preventScroll: true })
    })
  }
  return <>
    <button ref={trigger} type="button" className="im-office-twin" data-dark={dark}
      aria-label="主智能体设置" aria-haspopup="dialog" aria-expanded={editing}
      onClick={() => { if (current() && source.getSnapshot()?.accountId === accountId) setEditing(true) }}>
      <DigitalAvatar person={person} />
      <span aria-hidden="true">
        <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="m8.2 2-.5 2a7 7 0 0 0-1.8 1l-2-.6-1.8 3.2 1.5 1.3a7 7 0 0 0 0 2.2l-1.5 1.3 1.8 3.2 2-.6a7 7 0 0 0 1.8 1l.5 2h3.6l.5-2a7 7 0 0 0 1.8-1l2 .6 1.8-3.2-1.5-1.3a7 7 0 0 0 0-2.2l1.5-1.3-1.8-3.2-2 .6a7 7 0 0 0-1.8-1l-.5-2z" />
          <circle cx="10" cy="10" r="2.8" />
        </svg>
      </span>
    </button>
    {editing && createPortal(<div className="im-workspace im-office-editor" data-dark={dark}>
      <AssistantSettings accountId={accountId} assistantId={MESSAGING_ATHENA} request={source.request}
        accountSync={snapshot.assistantAccountSync} primaryAssistantName={person.name}
        cloudKnowledgeAvailable={!!snapshot.directory?.cloudKnowledge}
        skillCatalog={snapshot.directory?.assistantSkillCatalog} dismiss={dismiss} saved={() => { dismiss(); saved() }} />
    </div>, doc.body)}
  </>
}

export function officeTwin(source: TwinSource): OfficeSettings {
  return (container, accountId, current, dark, saved) => {
    const mount = container.ownerDocument.createElement('div')
    mount.style.display = 'contents'
    container.append(mount)
    const root = createRoot(mount)
    const theme = (dark: boolean) => root.render(<OfficeTwin doc={mount.ownerDocument}
      current={current} saved={saved} source={source} accountId={accountId} dark={dark} />)
    theme(dark)
    return {
      theme,
      dispose() {
        root.unmount()
        mount.remove()
      },
    }
  }
}
